"""Hand distance can switch groups of channels on and off in ordered steps."""
import copy
import tempfile
import unittest

from app import Controller, DEFAULT, step_fill, validate
from test_workflow import Clock, FakeTransport

STEPS=[[9,10],[7,8,11,12],[5,6]]


class HandStepTests(unittest.TestCase):
    def setUp(self):
        scratch=tempfile.TemporaryDirectory()
        self.addCleanup(scratch.cleanup)
        self.clock=Clock();self.picture=.2
        self.c=Controller(scratch.name,self.clock)
        self.transport=self.c.transport=FakeTransport()
        self.client='step-test'
        self.c.apply(dict(copy.deepcopy(DEFAULT),mode='intensity',distance_steps=STEPS,distance_unit='shoulder',
                          intensity_min=0,intensity_max=100,close=.1,far=.9,alpha=1))

    def action(self,name,**data):
        return self.c.action(name,dict(revision=self.c.config_revision,epoch=self.c.output_epoch,**data),self.client)

    def feedback(self):
        self.c.receive('/eos/out/get/version',['3.3.10'])
        self.c.receive('/eos/out/show/name',['Step test show'])

    def frame(self,distance=.5,hands=None):
        if hands is None:hands=[dict(confidence=.99),dict(confidence=.99)]
        self.action('heartbeat')
        if self.c.connected:self.c.receive('/eos/out/ping',[])
        return self.action('frame',source='camera',gesture='None',confidence=0,hands=hands,distance=self.picture,body_distance=distance)

    def live(self):
        self.action('session_start');self.feedback()
        self.action('confirm_session',only_host=True,session_ok=True)
        self.action('camera_status',ready=True);self.frame(.1)
        for target in self.c.all_targets():
            self.clock.advance(2.1);self.feedback()
            self.action('test_target',id=target['id'])
            self.action('confirm_target',id=target['id'],worked=True)
        self.clock.advance(2.1);self.feedback();self.frame(.1)
        self.action('go_live')
        self.transport.sent.clear()

    def run_for(self,seconds,distance,hands=None):
        for _ in range(round(seconds/.1)):
            self.clock.advance(.1);self.frame(distance,hands);self.c.tick()

    def writes(self):
        return [(int(address.split('/')[3]),args[0]) for address,args in self.transport.sent
                if address.startswith('/eos/chan/') and address.endswith('/at')]

    def level(self,channel):
        return next((value for target,value in reversed(self.writes()) if target==channel),None)

    def at(self,fill):
        """The hand distance that fills this many of the three test steps."""
        return .1+.8*(.06+.88*fill/3)

    def test_fill_follows_the_hands_continuously_with_easy_ends(self):
        self.assertEqual([step_fill(n,3) for n in (0,.05,.95,1)],[0,0,3,3])
        self.assertAlmostEqual(step_fill(.5,3),1.5)
        self.assertAlmostEqual(step_fill(.06+.88/3,3),1)

    def test_a_step_rises_in_proportion_to_the_hands(self):
        self.live();self.run_for(1.2,self.at(1.5))
        self.assertEqual(self.level(9),100);self.assertAlmostEqual(self.level(7),50,delta=1.5)
        self.assertEqual(self.level(5),0)
        self.transport.sent.clear();self.run_for(.6,self.at(1.5)+.004)
        self.assertEqual(self.writes(),[],'hand jitter does not make the light shimmer')

    def test_steps_reject_repeated_or_malformed_channels(self):
        for bad in ([[9,9]],[[9],[9]],[[]],[[0]],'9 10',[[1]]*13):
            with self.assertRaises(ValueError):validate(dict(copy.deepcopy(DEFAULT),distance_steps=bad))
        self.assertEqual(validate(dict(copy.deepcopy(DEFAULT),distance_steps=[['4'],[6]]))['distance_steps'],[[4],[6]])

    def test_console_checks_cover_all_on_and_all_off(self):
        looks=[target for target in self.c.all_targets() if target['output_type']=='channel_look']
        self.assertEqual(len(looks),2)
        self.assertEqual({row['level'] for row in looks[0]['channels']},{100})
        self.assertEqual({row['level'] for row in looks[1]['channels']},{0})

    def test_opening_hands_fades_steps_on_from_the_first_group(self):
        self.live()
        self.run_for(.6,.1)
        self.assertEqual({level for _,level in self.writes()},{0},'closed hands only confirm the off state')
        self.transport.sent.clear()
        self.run_for(.6,self.at(1))
        self.assertAlmostEqual(self.c.step_goal,1)
        self.assertEqual({channel for channel,_ in self.writes()},{9,10})
        ramp=[level for channel,level in self.writes() if channel==9]
        self.assertGreater(len(ramp),2,'each step fades rather than jumping')
        self.assertEqual(ramp,sorted(ramp));self.assertEqual(ramp[-1],100)
        self.run_for(1,.9)
        for channel in (9,10,7,8,11,12,5,6):self.assertEqual(self.level(channel),100)
        self.assertLessEqual(max(level for _,level in self.writes()),100)

    def test_closing_hands_fades_steps_off_in_reverse_order(self):
        self.live();self.run_for(1.2,.9);self.transport.sent.clear()
        self.run_for(.8,self.at(2))
        self.assertAlmostEqual(self.c.step_goal,2)
        self.assertEqual({channel for channel,_ in self.writes()},{5,6})
        self.assertEqual(self.level(5),0)
        self.run_for(1.2,.1)
        for channel in (9,10,7,8,11,12):self.assertEqual(self.level(channel),0)

    def test_reverse_lights_steps_as_hands_close(self):
        self.c.apply(dict(self.c.config,reverse=True))
        self.live();self.run_for(1.2,.1)
        for channel in (9,10,7,8,11,12,5,6):self.assertEqual(self.level(channel),100)

    def test_lost_hand_finishes_the_current_fade_and_then_holds(self):
        self.live();self.run_for(.6,.45)
        one=[dict(confidence=.99)]
        self.run_for(.6,None,one);self.c.tick()
        self.assertEqual(self.level(9),100,'the step already chosen completes')
        self.transport.sent.clear()
        self.run_for(1,None,one)
        self.assertEqual(self.writes(),[],'a missing hand never changes the lights')

    def test_spacing_is_read_in_shoulder_widths_not_picture_size(self):
        self.live();self.run_for(1.2,.9)
        self.assertEqual(self.c.step_goal,3,'the picture-relative value of .2 is ignored')
        self.c.apply(dict(self.c.config,close=1,far=4))
        self.assertEqual(self.c.config['far'],4)
        with self.assertRaises(ValueError):validate(dict(self.c.config,far=13))
        with self.assertRaises(ValueError):validate(dict(self.c.config,distance_unit='frame',far=4.5))

    def joined(self,seconds):
        for _ in range(round(seconds*10)):
            self.clock.advance(.1);self.action('heartbeat')
            if self.c.connected:self.c.receive('/eos/out/ping',[])
            self.action('frame',source='camera',gesture='None',confidence=0,hands=[dict(confidence=.5)],
                        distance=None,body_distance=None,hands_joined=True)
            self.c.tick()

    def test_touching_hands_turn_every_step_off(self):
        self.live();self.run_for(1.2,.9);self.assertEqual(self.c.step_goal,3)
        self.run_for(.5,.3)
        self.joined(1.5)
        self.assertEqual(self.c.step_goal,0,'one visible hand where the pair closed means hands together')
        self.assertTrue(all(level==0 for level in self.c.step_levels.values()))

    def test_one_hand_far_from_closed_is_still_a_lost_hand(self):
        self.live();self.run_for(1.2,.9)
        self.joined(1.5)
        self.assertEqual(self.c.step_goal,3,'the pair was wide apart, so nothing changes')

    def test_a_blink_does_not_restart_the_reading(self):
        self.live();self.run_for(1.2,.9)
        self.run_for(.2,None);self.run_for(.1,.1)
        self.assertIsNotNone(self.c.step_on)
        self.assertLess(self.c.clock()-self.c.intensity_hands_since,3)
        self.assertGreater(self.c.clock()-self.c.intensity_hands_since,.3,'no fresh settle wait after two lost frames')

    def test_missing_shoulders_hold_the_lights(self):
        self.live();self.run_for(1.2,.9);self.transport.sent.clear()
        self.run_for(1,None)
        self.assertEqual(self.writes(),[])
        self.assertIn('shoulders',self.c.telemetry['intensity']['reason'])

    def test_older_picture_based_positions_keep_working(self):
        self.c.apply(dict(self.c.config,distance_unit='frame',close=.1,far=.6))
        self.c.intensity_ready(calibration=True)
        self.picture=.6;self.live();self.run_for(1.2,None)
        self.assertEqual(self.c.step_goal,3,'no shoulders needed for the older positions')

    def test_styled_steps_send_colour_once_then_fade_to_their_own_level(self):
        from stage_looks import breath_steps
        breath=breath_steps(6)
        self.c.apply(dict(self.c.config,distance_steps=breath['steps'],distance_step_styles=breath['styles']))
        self.live();self.run_for(2.5,.9)
        sent=self.transport.sent
        self.assertEqual(self.c.step_levels[9],85);self.assertEqual(self.c.step_levels[17],38)
        self.assertEqual(breath['steps'][0],[17,18],'the first step is at the back wall');self.assertEqual(breath['steps'][-1],[9,10])
        home=[(m[0],list(m[1])) for m in sent if m[0] in ('/eos/chan/6/at','/eos/chan/5/at')]
        self.assertEqual(home,[('/eos/chan/6/at',[80.0])],'the performer light comes up once')
        colours=[m for m in sent if m[0]=='/eos/chan/9/color/rgb']
        self.assertEqual(len(colours),1,'colour goes out once per rise, not on every fade tick')
        first_level=next(i for i,m in enumerate(sent) if m[0]=='/eos/chan/9/at' and m[1][0]>0)
        self.assertLess(sent.index(colours[0]),first_level,'colour is set before the light rises')
        zooms={m[0]:list(m[1]) for m in sent if 'zoom' in m[0]}
        self.assertEqual((zooms['/eos/chan/17/param/zoom'],zooms['/eos/chan/18/param/zoom']),([20.0],[20.0]),'each stepped light gets the one show Zoom')
        self.run_for(2.5,.1);self.transport.sent.clear();self.run_for(2.5,.9)
        self.assertEqual([m for m in self.transport.sent if 'color' in m[0] or 'zoom' in m[0]],[],'nothing changed, so no colour or Zoom is repeated')
        with self.assertRaises(ValueError):validate(dict(self.c.config,distance_step_styles=breath['styles'][:2]))

    def test_lost_console_link_reconnects_and_resumes_the_confirmed_session(self):
        self.live();self.run_for(.6,.9)
        self.transport.fail=True
        with self.assertRaisesRegex(ValueError,'Connection failed'):self.run_for(.3,self.at(2))
        self.assertFalse(self.c.connected);self.assertFalse(self.c.armed)
        self.assertEqual(self.c.transport.connections,[{'host':'169.254.44.253','port':3032,'framing':'length'}])
        self.transport.fail=False;self.transport.sent.clear()
        for _ in range(30):self.clock.advance(.1);self.action('heartbeat');self.c.tick()
        self.assertTrue(self.c.connected,'the bridge reconnects by itself')
        self.assertEqual(len(self.c.transport.connections),2)
        self.assertFalse(self.c.session_confirmed,'not before the desk names its show')
        self.feedback()
        self.assertTrue(self.c.session_confirmed);self.assertFalse(self.c.armed,'going live stays a deliberate click')
        self.assertEqual(self.writes(),[],'reconnecting sends no light changes')
        self.frame(.9);self.assertEqual(self.c.workflow_state()['blockers'],[])
        self.action('go_live');self.assertTrue(self.c.armed)

    def test_a_different_show_after_reconnect_needs_a_new_confirmation(self):
        self.live();self.transport.fail=True
        with self.assertRaisesRegex(ValueError,'Connection failed'):self.run_for(.3,.9)
        self.transport.fail=False
        for _ in range(30):self.clock.advance(.1);self.action('heartbeat');self.c.tick()
        self.c.receive('/eos/out/get/version',['3.3.10']);self.c.receive('/eos/out/show/name',['Another show'])
        self.assertFalse(self.c.session_confirmed)

    def test_a_look_holds_over_hand_distance_until_the_hands_move(self):
        self.live();self.run_for(1.2,self.at(1))
        look=dict(id='look',output_type='channel_look',command='Look',channels=[
            dict(channel=9,level=40,zoom=20,color='#ff0000'),dict(channel=20,level=70,zoom=20,color='#ff0000'),dict(channel=7,level=0)])
        self.clock.advance(2.1);self.assertTrue(self.c.send_target(look,'speech'))
        self.transport.sent.clear()
        self.run_for(3,self.at(1)+.004)
        self.assertEqual(self.writes(),[],'still hands leave the look alone')
        self.run_for(1.5,self.at(2))
        self.assertEqual(self.level(20),0,'a light outside the pattern is cleared')
        self.assertEqual((self.level(9),self.level(7),self.level(5)),(100,100,0),'the pattern is rebuilt from scratch')

    def test_performer_light_comes_on_at_go_live_without_any_gesture(self):
        config=dict(copy.deepcopy(self.c.config),mode='cue')
        self.c.apply(config)
        self.live();self.clock.advance(.1);self.action('heartbeat');self.c.receive('/eos/out/ping',[]);self.c.tick()
        sent=[(m[0],list(m[1])) for m in self.transport.sent]
        self.assertEqual([m for m in sent if m[0].endswith('/at')],[('/eos/chan/6/at',[80.0])])
        self.assertIn(('/eos/chan/6/param/zoom',[30.0]),sent)
        self.transport.sent.clear()
        for _ in range(20):self.clock.advance(.1);self.action('heartbeat');self.c.receive('/eos/out/ping',[]);self.c.tick()
        self.assertEqual(self.transport.sent,[],'sent once, not repeated')

    def test_zoom_is_sent_only_when_it_changes(self):
        self.live()
        look=lambda zoom:dict(channels=[dict(channel=9,level=50,zoom=zoom,color='#ffffff')])
        zooms=lambda:[list(m[1]) for m in self.transport.sent if m[0]=='/eos/chan/9/param/zoom']
        self.c.write_channel_settings(look(30));self.c.write_channel_settings(look(30))
        self.assertEqual(zooms(),[[30.0]],'the same Zoom is not repeated')
        self.assertEqual(len([m for m in self.transport.sent if m[0]=='/eos/chan/9/at']),2,'levels still go out')
        self.c.write_channel_settings(look(45));self.assertEqual(zooms(),[[30.0],[45.0]])
        self.c.stop('test');self.c.write_channel_settings(look(45))
        self.assertEqual(zooms()[-1],[45.0]);self.assertEqual(len(zooms()),3,'sent afresh after a pause')

    def test_pause_stops_the_fade_and_preview_never_writes(self):
        self.live();self.run_for(.6,.9)
        self.assertTrue(self.writes())
        self.action('pause');self.transport.sent.clear()
        self.run_for(1,.9);self.c.tick()
        self.assertEqual(self.writes(),[])
        self.assertEqual(len(self.c.stage_preview['target']['channels']),8)


if __name__=='__main__':
    unittest.main()
