import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DISTANCE_PATTERNS, formatSteps, handDistancePreview, mountHandDistance, parseSteps} from '../web/hand-distance.mjs';

const config={mode:'intensity',target_type:'chan',target:'10',intensity_min:10,intensity_max:90,
  close:.1,far:.6,reverse:false,hand_confidence:.8,input_source:'camera'};
const hands=[{confidence:.95},{confidence:.96}];
const frame=distance=>({hands,distance,body_distance:distance});
assert.equal(handDistancePreview(config,frame(0)).level,10);
assert(Math.abs(handDistancePreview(config,frame(.35)).level-50)<1e-8);
assert.equal(handDistancePreview(config,frame(1)).level,90);
assert.equal(handDistancePreview({...config,reverse:true},frame(.1)).level,90);
for(const distance of [null,undefined,NaN,Infinity,-1,5,'0.35'])assert(!handDistancePreview(config,frame(distance)).ready);
for(const badHands of [[],[hands[0]],[hands[0],{confidence:.7}],[hands[0],{confidence:NaN}]]){
  assert(!handDistancePreview(config,{hands:badHands,distance:.3}).ready);
}
for(const patch of [{close:null},{far:.1},{far:.105},{intensity_min:-1},{intensity_max:101},{intensity_min:90},{intensity_max:NaN}]){
  assert(!handDistancePreview({...config,...patch},frame(.3)).ready);
}

const stepped={...config,distance_unit:'shoulder',distance_steps:[[9,10],[7,8,11,12],[5,6]]};
assert.equal(handDistancePreview(stepped,{hands:[hands[0]],distance:null,body_distance:null,hands_joined:true}).steps,0,'touching hands read as fully closed');
assert.equal(handDistancePreview({...stepped,reverse:true},{hands:[hands[0]],distance:null,body_distance:null,hands_joined:true}).steps,3);
assert(!handDistancePreview(stepped,{hands:[hands[0]],distance:null,body_distance:null}).ready,'one hand alone is still a lost hand');
const body=value=>({hands,distance:.01,body_distance:value});
assert.equal(handDistancePreview({...stepped,distance_unit:'frame'},{hands,distance:1,body_distance:null}).steps,3,'older picture-based positions keep working');
assert.match(handDistancePreview(stepped,{hands,distance:.36,body_distance:null}).reason,/both shoulders/);
assert.equal(handDistancePreview({...stepped,close:1,far:4},body(4)).steps,3,'spacing may exceed one picture width in shoulder units');
assert(!handDistancePreview({...stepped,close:1,far:4},body(13)).ready);
assert.deepEqual([0,.2,.25,.36,.5,.6,1].map(distance=>handDistancePreview(stepped,body(distance)).steps),[0,0,0,1,2,3,3]);
assert(Math.abs(handDistancePreview(stepped,body(.36)).fill-1.568)<.01,'the fill is continuous between steps');
assert.equal(handDistancePreview({...stepped,reverse:true},body(.1)).steps,3,'closing hands can add lights instead');
assert.equal(handDistancePreview(config,frame(.35)).steps,undefined);
assert.deepEqual(parseSteps('9 10 | 7 8, 11/12\n5'),[[9,10],[7,8,11,12],[5]]);
assert.equal(formatSteps(DISTANCE_PATTERNS.line),'4 | 6 | 8 | 10');
assert.deepEqual(parseSteps(formatSteps(DISTANCE_PATTERNS.centre)),DISTANCE_PATTERNS.centre);
for(const bad of ['','9 9','9 | 9','0','1.5','x','1 2 3 4 5 6 7 8 9'])assert.throws(()=>parseSteps(bad));

class Element {
  constructor(){this.textContent='';this.disabled=false;this.hidden=false;this._value='';}
  set value(value){this._value=String(value);}get value(){return this._value;}
}
const html=readFileSync(new URL('../web/index.html',import.meta.url),'utf8');
const nodes=new Map([...html.matchAll(/id="([^"]+)"/g)].map(match=>[match[1],new Element()]));
const el=id=>{assert(nodes.has(id),`Missing ${id}`);return nodes.get(id);};
const root=el('handDistanceControl');root.ownerDocument={getElementById:el};
const state={owner:'browser',armed:false,config:structuredClone({...config,distance_unit:'shoulder',distance_steps:[[9,10],[7,8]]}),telemetry:{}};
const lineStyles=DISTANCE_PATTERNS.line.map(()=>({level:80,zoom:24,color:'#fff3e0'}));
state.patterns={breath:{steps:[[9,10],[11,12]],styles:[{level:85,zoom:40,color:'#fff3e0'},{level:72,zoom:48,color:'#ffe2bd'}]},row:{steps:DISTANCE_PATTERNS.line,styles:lineStyles}};state.clear_zone=[1,2,3,4,5,6,7,8];
const writes=[],calibrations=[],messages=[],ticks=[],labels=[];let edits=0;
const ui=mountHandDistance(root,{getState:()=>state,client:'browser',
  configure:async patch=>{writes.push(patch);Object.assign(state.config,patch);ui.onState(state);},
  calibrate:async name=>{labels.push(el('distanceClose').textContent+'|'+el('distanceFar').textContent);calibrations.push(name);},onEdited:()=>{edits++;},notify:message=>messages.push(message),
  countdown:2,delay:async()=>{ticks.push(el('distanceClose').textContent+'|'+el('distanceFar').textContent);}});
ui.onState(state);assert(!root.hidden);assert.equal(el('distanceChannel').value,'10');
assert.equal(el('distanceSteps').value,'9 10 | 7 8');assert.equal(el('distancePattern').value,'custom');assert.equal(el('distanceDirectionSelect').value,'open');
ui.onFrame(frame(.35));assert.equal(el('distanceLevel').textContent,'1 of 2');
assert.match(el('distanceStatus').textContent,/Preview only/);assert.equal(writes.length,0,'preview never writes configuration or hardware');
ui.onFrame({hands:[hands[0]],distance:null});assert.equal(el('distanceLevel').textContent,'—');
assert.match(el('distanceStatus').textContent,/last light level stays/);
state.telemetry.intensity={steps_on:2,steps_total:2,reason:'Hand-distance step sent to Eos.'};state.armed=true;
ui.onFrame(frame(.35));ui.onState(state);assert.equal(el('distanceLevel').textContent,'1 of 2','the count follows the camera at once, without waiting for the bridge');assert.match(el('distanceStatus').textContent,/step sent to Eos/);
el('distanceMax').value='70';el('distanceMax').oninput();el('distanceMax').oninput();
assert.equal(edits,1,'pause only once for one editing session');assert(ui.hasEdits());
el('cameraMode').value='cue';await el('cameraMode').onchange();
assert.equal(writes.length,0,'a mode change cannot discard an unsaved range');assert(ui.hasEdits());
await el('distanceClose').onclick();assert.equal(calibrations.length,0,'unsaved changes prevent calibration');
state.config.intensity_max=100;ui.onState(state);assert.equal(el('distanceMax').value,'70','polling does not erase a draft');
await el('saveDistance').onclick();assert.equal(writes.length,1);assert.equal(state.config.intensity_max,70);assert(!ui.hasEdits());
assert.deepEqual(writes[0].distance_steps,[[9,10],[7,8]]);assert.equal(writes[0].reverse,false);
el('distancePattern').value='row';await el('distancePattern').onchange();assert.equal(el('distanceSteps').value,'4 | 6 | 8 | 10');
assert.deepEqual(writes[1].distance_steps,DISTANCE_PATTERNS.line,'a menu choice saves at once');assert(!ui.hasEdits());
el('distanceDirectionSelect').value='close';await el('distanceDirectionSelect').onchange();
assert.equal(writes.length,3);assert.equal(writes[2].reverse,true);assert.match(el('distanceDirection').textContent,/Closing your hands adds lights/);
el('distanceSteps').value='9 9';el('distanceSteps').oninput();await el('saveDistance').onclick();assert.equal(writes.length,3,'a repeated channel never reaches the bridge');
el('distanceSteps').value='4 | 6 | 8 | 10';el('distanceSteps').oninput();assert.equal(el('distancePattern').value,'custom','typed steps are a custom pattern');await el('saveDistance').onclick();writes.length=1;
for(const [id,bad] of [['distanceChannel','0'],['distanceChannel','1.5'],['distanceMin',''],['distanceMax','101']]){
  ui.onState(state);el(id).value=bad;el(id).oninput();await el('saveDistance').onclick();assert.equal(writes.length,1,'invalid values never reach the bridge');
  el('distanceChannel').value='10';el('distanceMin').value='10';el('distanceMax').value='70';
}
await el('saveDistance').onclick();await el('distanceClose').onclick();await el('distanceFar').onclick();
assert.deepEqual(calibrations,['close','far']);
assert.equal(ticks.length,4,'each position is read after its countdown');
assert.match(ticks[0],/^Hold hands close · 2\|/);assert.match(ticks[3],/\|Hold hands wide · 1$/);
assert.equal(el('distanceClose').textContent,ticks[2].split('|')[0],'the button label returns after capture');
state.owner='other-browser';ui.onState(state);assert(el('cameraMode').disabled);assert(el('distanceClose').disabled);
state.owner='browser';state.config.mode='cue';ui.onState(state);assert(root.hidden);
el('cameraMode').value='intensity';await el('cameraMode').onchange();
assert.equal(state.config.mode,'intensity');assert.equal(writes.at(-1).target,'10');
assert.deepEqual(writes.at(-1).distance_steps,DISTANCE_PATTERNS.line,'switching back keeps the saved pattern');
assert(writes.every(patch=>!('armed' in patch)),'mode/range controls never arm output');
el('distancePattern').value='breath';await el('distancePattern').onchange();
assert.deepEqual(writes.at(-1).distance_steps,[[9,10],[11,12]]);assert.deepEqual(writes.at(-1).distance_step_styles,state.patterns.breath.styles,'Breath saves its colours with its steps');assert(el('distanceZoneHint').hidden);
ui.onState(state);assert.equal(el('distancePattern').value,'breath');assert.match(el('distanceTargetLabel').textContent,/warmer and dimmer/);
el('distanceSteps').value='5 6 | 9 10';el('distanceSteps').oninput();assert.equal(el('distancePattern').value,'custom');await el('saveDistance').onclick();
assert.deepEqual(writes.at(-1).distance_step_styles,[],'typed steps carry no colours');ui.onState(state);
assert.match(el('distanceZoneHint').textContent,/lights 5, 6/,'a pattern on the performer is called out');
console.log('Hand-distance UI and mapping tests passed.');
