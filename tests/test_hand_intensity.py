"""Distance control keeps one current level and never replays lost camera input."""
import copy
import tempfile
import unittest

from app import Controller, DEFAULT, validate
from test_workflow import Clock, FakeTransport


class HandIntensityTests(unittest.TestCase):
    def setUp(self):
        scratch=tempfile.TemporaryDirectory()
        self.addCleanup(scratch.cleanup)
        self.clock=Clock()
        self.c=Controller(scratch.name,self.clock)
        self.transport=self.c.transport=FakeTransport()
        self.client='distance-test'
        self.c.apply(dict(copy.deepcopy(DEFAULT),mode='intensity',target='10',
                          intensity_min=0,intensity_max=100,close=.1,far=.9,alpha=1))

    def action(self,name,**data):
        return self.c.action(name,dict(revision=self.c.config_revision,epoch=self.c.output_epoch,**data),self.client)

    def feedback(self):
        self.c.receive('/eos/out/get/version',['3.3.10'])
        self.c.receive('/eos/out/show/name',['Distance test show'])

    def frame(self,distance=.5,hands=None,gesture='Open_Palm',**data):
        if hands is None:hands=[dict(confidence=.99),dict(confidence=.99)]
        self.action('heartbeat')
        if self.c.connected:self.c.receive('/eos/out/ping',[])
        return self.action('frame',source='camera',gesture=gesture,confidence=.99,
                           hands=hands,distance=distance,**data)

    def prepare(self):
        self.action('session_start')
        self.feedback()
        self.action('confirm_session',only_host=True,session_ok=True)
        self.action('camera_status',ready=True)
        self.frame()

    def complete_targets(self):
        for target in self.c.all_targets():
            self.clock.advance(2.1);self.feedback()
            self.action('test_target',id=target['id'])
            self.action('confirm_target',id=target['id'],worked=True)
        self.clock.advance(2.1);self.feedback();self.frame()

    def live(self):
        self.prepare();self.complete_targets()
        self.action('go_live')
        self.transport.sent.clear()

    def levels(self):
        return [args[0] for address,args in self.transport.sent if address=='/eos/chan/10/at']

    def settle(self,distance=.5):
        self.frame(distance)
        self.clock.advance(.31);self.frame(distance)

    def test_validates_finite_ranges_single_channel_and_injection(self):
        base=dict(copy.deepcopy(self.c.config))
        for change in (dict(intensity_min=-1),dict(intensity_max=101),dict(intensity_min=100),
                       dict(intensity_max=float('nan')),dict(intensity_min=True),dict(target_type='group'),
                       dict(target='10/thru/32'),dict(target='0')):
            with self.subTest(change=change),self.assertRaises(ValueError):validate(dict(base,**change))
        self.assertEqual(validate(base)['mode'],'intensity')

    def test_preview_is_typed_channel_level_without_console_write(self):
        self.prepare()
        self.transport.sent.clear()
        result=self.frame(.5)
        self.assertFalse(result['armed'])
        self.assertEqual(self.transport.sent,[])
        self.assertEqual(result['stage_preview']['input'],'Hand distance')
        self.assertEqual(result['stage_preview']['target'],dict(output_type='channel_level',channel=10,level=50.0))
        self.assertEqual(result['telemetry']['intensity']['status'],'preview')
        self.assertEqual(result['telemetry']['intensity']['level'],50)
        self.assertFalse(any(key.startswith('pose:') for key in self.c.practice_evidence))

    def test_rehearsal_only_never_connects_or_sends(self):
        self.action('start_rehearsal')
        self.action('camera_status',ready=True)
        result=self.frame(.9)
        self.assertEqual(self.transport.connections,[])
        self.assertEqual(self.transport.sent,[])
        self.assertEqual(result['stage_preview']['target']['level'],100)

    def test_clamping_reverse_and_configured_safe_range(self):
        self.c.config.update(intensity_min=10,intensity_max=70,reverse=True)
        self.prepare()
        for distance,expected in ((0,70),(.5,40),(3,10)):
            with self.subTest(distance=distance):
                self.frame(distance)
                self.assertEqual(self.c.telemetry['output'],expected)

    def test_live_requires_both_endpoint_tests_but_no_static_pose_practice(self):
        self.prepare()
        targets=self.c.all_targets()
        self.assertEqual([(t['channel'],t['level']) for t in targets],[(10,0),(10,100)])
        with self.assertRaisesRegex(ValueError,'needs a console test'):self.action('go_live')
        self.complete_targets()
        self.assertEqual(self.c.active_recognition(),set())
        self.action('go_live')
        self.assertTrue(self.c.armed)

    def test_go_live_needs_fresh_two_hands_but_accepts_any_hand_shape(self):
        self.live()
        self.frame(.5,gesture='Closed_Fist')
        self.assertEqual(self.levels(),[])
        self.clock.advance(.2);self.frame(.5,gesture='Closed_Fist')
        self.assertEqual(self.levels(),[])
        self.clock.advance(.11);self.frame(.5,gesture='Closed_Fist')
        self.assertEqual(self.levels(),[50])
        self.assertFalse(self.c.fresh_gesture_required)

    def test_rate_cap_latest_value_and_deadband(self):
        self.live();self.settle(.1)
        times=[self.clock()]
        previous=len(self.levels())
        for i in range(100):
            self.clock.advance(.02)
            self.frame(.9 if i%2 else .1)
            if len(self.levels())>previous:
                times.append(self.clock());previous=len(self.levels())
        self.assertLessEqual(len(times),11)
        self.assertTrue(all(b-a>=.2-1e-9 for a,b in zip(times,times[1:])))
        self.clock.advance(.21);self.frame(.5)
        n=len(self.levels())
        self.clock.advance(.21);self.frame(.501)
        self.assertEqual(len(self.levels()),n)
        self.assertEqual(self.c.telemetry['intensity']['status'],'steady')

    def test_lost_or_low_confidence_hand_holds_level_and_reacquires_fresh(self):
        self.live();self.settle(.5)
        for hands in ([],[dict(confidence=.99)],[dict(confidence=.99),dict(confidence=.1)]):
            self.clock.advance(.21);self.frame(.9,hands=hands)
            self.assertEqual(self.levels(),[50])
            self.assertEqual(self.c.telemetry['intensity']['status'],'waiting_hands')
        self.frame(.9)
        self.assertEqual(self.levels(),[50])
        self.clock.advance(.31);self.frame(.9)
        self.assertEqual(self.levels(),[50,100])
        self.assertFalse(self.c.pending)
        self.assertIsNone(self.c.owned)

    def test_smoothing_reaches_exact_zero_instead_of_leaving_a_glow(self):
        self.live();self.c.config['alpha']=.2;self.settle(.9)
        self.assertEqual(self.levels(),[100])
        self.clock.advance(.21);self.frame(.1)
        self.assertGreater(self.c.telemetry['output'],0)
        self.assertLess(self.c.telemetry['output'],100)
        for _ in range(35):
            self.clock.advance(.21);self.frame(.1)
        self.assertEqual(self.levels()[-1],0)
        n=len(self.levels())
        self.clock.advance(.21);self.frame(.1)
        self.assertEqual(len(self.levels()),n)

    def test_invalid_measurement_never_sends_and_resets_fresh_hands(self):
        self.live();self.settle()
        for value in (float('nan'),float('inf'),-1,5,True,'invalid'):
            with self.subTest(value=value),self.assertRaises(ValueError):self.frame(value)
            self.assertIsNone(self.c.intensity_hands_since)
        self.frame(None)
        self.assertEqual(self.levels(),[50])
        self.frame(.9)
        self.assertEqual(self.levels(),[50])
        self.clock.advance(.31);self.frame(.9)
        self.assertEqual(self.levels(),[50,100])

    def test_stale_frame_and_wrong_source_never_refresh_or_write(self):
        self.live();self.settle()
        before=self.c.camera_frame_time
        self.clock.advance(.3)
        payload=dict(revision=self.c.config_revision,epoch=self.c.output_epoch-1,
                     source='camera',gesture='None',confidence=0,hands=[dict(confidence=1)]*2,distance=.9)
        self.c.action('frame',payload,self.client)
        self.assertEqual(self.c.camera_frame_time,before)
        payload.update(epoch=self.c.output_epoch,source='demo')
        self.c.action('frame',payload,self.client)
        self.assertEqual(self.c.camera_frame_time,before)
        self.assertEqual(self.levels(),[50])

    def test_pause_no_release_or_blackout_and_old_frames_cannot_resume(self):
        self.live();self.settle()
        self.action('pause')
        self.transport.sent.clear()
        self.clock.advance(.31);self.frame(.1)
        self.assertEqual(self.transport.sent,[])
        self.assertEqual(self.c.last_intensity,50)
        self.assertFalse(self.c.armed)

    def test_console_failure_disarms_without_retry_journal(self):
        self.live();self.settle()
        self.transport.fail=True
        self.clock.advance(.21)
        with self.assertRaisesRegex(ValueError,'Connection failed'):self.frame(.9)
        self.assertFalse(self.c.armed)
        self.assertFalse(self.c.pending)
        self.assertEqual(self.c.last_intensity,50)

    def test_spoken_cue_takes_priority_and_no_old_distance_is_queued(self):
        self.live();self.settle(.5)
        self.clock.advance(.21)
        self.assertTrue(self.c.send_target(dict(output_type='cue',cue_list=1,cue='999',id='cue:1:999',command='Cue 999'),'speech'))
        self.frame(.9)
        self.assertEqual(self.c.telemetry['intensity']['status'],'cue_spacing')
        self.assertEqual(self.levels(),[50])
        self.clock.advance(2.1)
        self.frame(.1)
        self.assertEqual(self.levels(),[50])  # the stale stream must settle afresh
        self.clock.advance(.31);self.frame(.1)
        self.assertEqual(self.levels(),[50,0])

    def test_missing_calibration_and_speech_only_are_explained(self):
        self.c.config.update(close=None,far=None)
        self.prepare()
        result=self.frame()
        self.assertEqual(result['telemetry']['intensity']['status'],'calibration')
        self.assertTrue(any('hands close' in b['message'] for b in result['workflow']['blockers']))
        self.c.config['input_source']='speech'
        self.assertTrue(any('Camera or Camera + speech' in b['message'] for b in self.c.workflow_state()['blockers']))


if __name__=='__main__':unittest.main()
