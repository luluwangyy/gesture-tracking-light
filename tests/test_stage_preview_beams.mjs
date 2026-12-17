import assert from 'node:assert/strict';
import {createStagePreview} from '../web/stage-preview.mjs';

class Element {
  constructor(tag='div') {
    this.tag=tag;this.children=[];this.attributes={};this.style={};this.value='';
    this.textContent='';this.hidden=false;this.listeners=new Map();
    this.classList={add:name=>this.attributes.class=[this.attributes.class,name].filter(Boolean).join(' ')};
  }
  set className(value){this.attributes.class=value;}
  setAttribute(name,value){this.attributes[name]=String(value);}
  append(...nodes){for(const node of nodes)this.children.push(...(node.tag==='#fragment'?node.children:[node]));}
  prepend(node){this.children.unshift(node);}
  replaceChildren(...nodes){this.children=[];this.append(...nodes);}
  add(node){this.append(node);}
  addEventListener(name,handler){this.listeners.set(name,handler);}
  matches(selector){return selector.startsWith('.')?(this.attributes.class||'').split(' ').includes(selector.slice(1)):this.tag===selector;}
  querySelectorAll(selector){return this.children.flatMap(child=>[...(child.matches(selector)?[child]:[]),...child.querySelectorAll(selector)]);}
  querySelector(selector){return this.querySelectorAll(selector)[0];}
}

const root=new Element();
for(const name of ['view','selection','fixture-detail','map-note','input','swatch','output','message','controls','plot']){
  const element=new Element();element.className='stage-preview-'+name;root.append(element);
}
const breakdown=new Element('details');breakdown.className='stage-preview-breakdown';
breakdown.append(new Element('summary'),new Element('dl'));root.append(breakdown);
const svg=new Element('svg');root.append(svg);
const view=root.querySelector('.stage-preview-view');view.value='height';
globalThis.document={createElement:tag=>new Element(tag),createElementNS:(_,tag)=>new Element(tag),createDocumentFragment:()=>new Element('#fragment')};
globalThis.Option=class extends Element{constructor(text,value){super('option');this.textContent=text;this.value=value;}};
globalThis.fetch=async()=>({ok:true,json:async()=>({coordinateSystem:{roomWidth:20,roomDepth:10},
  fixtures:[{channel:'10',x:1,y:2,z:5,beamRole:'downlight'}]})});
const preview=createStagePreview(root);
await new Promise(resolve=>setImmediate(resolve));
assert.match(root.querySelector('.stage-preview-map-note').textContent,/1 fixtures/,'fixture layout loads before rendering');

const render=target=>preview.render({source:'camera',input:'Two-hand intensity',target});
const target=level=>({output_type:'channel_level',channel:10,level});
const beams=()=>svg.querySelectorAll('.stage-preview-beam');
const footprints=()=>svg.querySelectorAll('.stage-preview-beam-footprint');
const message=()=>root.querySelector('.stage-preview-message').textContent;
render(target(10));
assert.equal(beams().length,1,'a level-only target draws a visible reference beam');
const geometry=beams()[0].attributes.points;
assert.equal(Number(beams()[0].attributes.opacity),.1);
assert.equal(footprints()[0].attributes.fill,'#ffffff');
assert.match(message(),/white reference beam.*approximate.*actual color and zoom are unknown/);
render(target(90));
assert.equal(Number(beams()[0].attributes.opacity),.9,'brightness responds to the requested intensity');
assert.equal(beams()[0].attributes.points,geometry,'intensity changes never alter beam width');
assert.equal(root.querySelector('.stage-preview-swatch').hidden,true,'a white schematic beam does not claim the fixture color is white');

render(target(0));
assert.equal(beams().length,0,'zero intensity removes the reference beam');
assert.equal(footprints().length,0);
assert.match(message(),/Beam off at 0%/);

render({output_type:'channel_level',channel:10,level:null,zoom:80});
assert.equal(Number(beams()[0].attributes.opacity),.7,'Zoom-only previews preserve the reference brightness');
assert.notEqual(beams()[0].attributes.points,geometry,'Zoom retains its beam-width effect');
assert.equal(footprints()[0].attributes.fill,'#dedede');
assert.match(message(),/Beam width and aim are approximate/);

render({output_type:'channel_level',channel:10,level:null,color:'#ff5500'});
assert.equal(footprints()[0].attributes.fill,'#ff5500','mapped color keeps its beam tint');
assert.equal(Number(beams()[0].attributes.opacity),.7);
assert.match(message(),/Color shown at a reference beam width/);

render({output_type:'channel_look',channels:[{channel:10,level:10}]});
assert.equal(Number(beams()[0].attributes.opacity),.24+.76*.1,'existing look brightness is unchanged');
assert.equal(footprints()[0].attributes.fill,'#dedede');

render(target(25));view.value='plan';view.listeners.get('change')();
assert.equal(beams().length,0,'floor plan only draws a footprint');
assert.equal(Number(footprints()[0].attributes['fill-opacity']),.42*.25);
render({output_type:'cue',cue_list:1,cue:'999'});
assert.equal(footprints().length,0,'cue-only events never invent fixture values');
assert.match(message(),/Fixture levels for this cue are unavailable/);
console.log('Stage preview intensity beam tests passed.');
