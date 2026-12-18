'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const wheels=require('../../../engine/instruments/mechanical-number-wheels-v1.js');
const source=fs.readFileSync(path.join(__dirname,'gauges.js'),'utf8');
class Node{
 constructor(tag){this.tagName=tag;this.attrs=new Map();this.children=[];this.textContent='';}
 append(...nodes){for(const node of nodes){node.parentNode?.children.splice(node.parentNode.children.indexOf(node),1);this.children.push(node);node.parentNode=this;}}
 prepend(n){this.append(n);this.children.unshift(this.children.pop());}
 setAttribute(k,v){this.attrs.set(k,String(v));}
 getAttribute(k){return this.attrs.get(k)??null;}
 hasAttribute(k){return this.attrs.has(k);}
 find(fn){return [this,...this.children.flatMap(n=>n.find(()=>true))].filter(fn);}
}
function mount(kind){
 const document={baseURI:'https://test.invalid/instrument-lab/',getElementById:()=>null,createElementNS:(_,tag)=>new Node(tag)};
 const window={B737MechanicalNumberWheelsV1:wheels},context={document,window,URL};
 vm.runInNewContext(source,context);
 const root=new Node('host'),owner=window.B737PhotoGauges,g=owner.createGauge(root,kind);
 return {root,owner,g};
}
const phase=n=>Number(n.getAttribute('transform').match(/translate\(0 (.+)\)/)[1]);
test('real photo instrument markup shares one last-two-digit strip at 20 ft per step on both cockpit instruments',()=>{
 for(const kind of ['altimeter','standby']){
  const {root,owner,g}=mount(kind);
  const height=alt=>g.render({...owner.defaults,altitude:alt,standbyAltitude:alt,qnh:1013.25,standbyQnh:1013.25});
  const get=digits=>root.find(n=>n.getAttribute('data-rolling-count')===String(digits))[0];
  const labelled=n=>n.find(x=>x.getAttribute('data-altitude-wheel-pair')==='true')[0];
  for(const [alt,expected] of [[1201,'00'],[1221,'20'],[1241,'40'],[1261,'60'],[1281,'80'],[1301,'00'],[1281,'80'],[1261,'60'],[11381,'80']]){
   height(alt);const container=get(alt>=10000?5:4),p=labelled(container);
   assert.equal(container.getAttribute('display'),'inline');
   assert.equal(p.children.length,6,'both digits are children of the same translating SVG group');
   assert.equal(p.children[1].textContent+p.children[4].textContent,expected);
   assert.equal(p.children[1].getAttribute('y'),p.children[4].getAttribute('y'));
   assert.ok(phase(p)>0);
  }
  height(1279);const four=get(4),p=labelled(four),before=phase(p),h=four.find(n=>n.getAttribute('data-rolling-column')==='1')[0];
  assert.equal(phase(h),0,'hundreds do not move ahead of the final 20 ft');
  height(1290);assert.ok(phase(h)>0,'hundreds carry within final 20 ft');
  assert.ok(phase(p)<before,'the pair moves as a single unit across the 80 row');
  const mid=phase(p);height(1285);assert.ok(phase(p)<mid,'descent reverses the pair immediately');
 }
});

test('photo ASI drives the wheel using the qualified visual IAS but retains ADC faults and raw Mach input',()=>{
 const js=fs.readFileSync(path.join(__dirname,'unified.js'),'utf8');
 const start=js.indexOf('  function projectMotion('),end=js.indexOf('  function change',start);
 assert.ok(start>=0&&end>start);
 let render,visual=149;
 const gauge={render:(...a)=>render=a};
 const globals={window:{B737UnifiedSpeedTapeV1:{
  createDisplayTrack:()=>({update:n=>({value:n,moving:false})}),
  presentationCasSample:(_adc,frame)=>frame.iasKt
 },B737UnifiedFlightScenarioV1:{getDisplayState:()=>({iasKt:visual})}},
 gauges:new Map([['captain:airspeed',gauge]]),motion:new Map(),motionQueued:false};
 const project=vm.runInNewContext(js.slice(start,end)+';projectMotion',globals);
 const adc={quality:'VALID',value:{casKt:146,powered:true,valid:true}};
 project('captain:airspeed',{ias:145,airDataOff:false},'ias',false,100,adc);
 assert.equal(render[0].ias,146,'raw ADC is preserved for the panel data');
 assert.equal(render[2].ias,149,'only the displayed needle and numeric drum use the visual sample');
 visual=200;
 project('captain:airspeed',{ias:146,airDataOff:false},'ias',false,101,{...adc,quality:'INVALID'});
 assert.equal(render[0].airDataOff,true);
 assert.equal(render[2].ias,146,'do not consume scenario IAS when the ADC is invalid');
 project('captain:airspeed',{ias:146,airDataOff:true},'ias',true,102,adc);
 assert.equal(render[2].airDataOff,true,'do not animate an unpowered or failed instrument');
 assert.equal(render[2].ias,146);
});
