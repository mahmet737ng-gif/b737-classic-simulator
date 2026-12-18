'use strict';
const fs=require('node:fs'),vm=require('node:vm'),test=require('node:test'),a=require('node:assert/strict');
const src=fs.readFileSync(process.argv[2]||'panel-mosaic-lab/cockpit/unified-workspace-v1.js','utf8');
function boot({cold=false,airborne=false}={}){
 const byId={},ev={},foto=[],config={batterySwitch:!cold,standbySelector:'AUTO'},
  nodes={TRANSFER_1:{powered:!cold}},failed=new Set(),writes=[],tanksKg={main1:1200,center:100,main2:1210};
 const paint=[];
 const ctx=new Proxy({fillText:(x)=>paint.push(x),createRadialGradient:()=>({addColorStop(){}})},
  {get:(x,k)=>k in x?x[k]:()=>{}});
 class E{
  constructor(tag){this.tagName=tag;this.children=[];this.dataset={};this.handlers={};this.style={};this.value='';this.open=false;}
  set id(v){this._id=v;byId[v]=this;} get id(){return this._id;}
  append(n){n.parent=this;this.children.push(n);}
  querySelector(){return null;}
  closest(sel){return sel==='[data-service="fuel"]'?(this.dataset.service==='fuel'?this:this.parent?.closest(sel)):null;}
  addEventListener(n,f){(this.handlers[n]??=[]).push(f);}
  emit(n,detail={}){for(const f of this.handlers[n]??[])f(detail);}
  setAttribute(){}
  getContext(){return ctx;}
  getBoundingClientRect(){return {left:0,top:0,width:960,height:540};}
  setPointerCapture(){}
 }
 const dialog=new E('dialog');dialog.id='flightScenarioDialog';dialog.open=true;
 const doc={readyState:'complete',baseURI:'https://example.test/',getElementById:n=>byId[n]||null,createElement:n=>new E(n),querySelector:()=>null};
 const win={
  B737UnifiedFlightScenarioV1:{getState:()=>({airborne})},
  B737UnifiedBusFailureInjectionV1:{live:{isUnavailable:n=>failed.has(n)}},
  B737UnifiedElectricalLive:{snapshot:()=>({nodes})},
  B737ISNCockpitV1:{getElectricalState:()=>({config}),getFuelSystem:()=>({tanksKg}),
   fuelTrainerAction:x=>{writes.push(x);tanksKg[x.tank]=x.quantityKg;}},
  setInterval:()=>1,clearInterval(){},
  Image:class{set src(v){foto.push(v);this.onload();}},
  addEventListener:(n,f)=>{(ev[n]??=[]).push(f);},
  dispatchEvent:e=>{for(const f of ev[e.type]??[])f(e);}
 };
 class CustomEvent{constructor(type,options={}){Object.assign(this,options,{type});}}
 vm.runInNewContext(src,{window:win,document:doc,URL,CustomEvent,Date});
 const fold=byId.flightServices.children.find(n=>n.dataset.service==='fuel');
 const panel=byId.flightFuelCanvas;
 function find(node,phrase){if(node.tagName==='button'&&node.textContent.includes(phrase))return node;
  for(const child of node.children){const found=find(child,phrase);if(found)return found;}return null;}
 return {nodes,config,failed,writes,paint,foto,
  snap:()=>win.B737UnifiedGroundServicesV1.snapshot(),
  qtyState:()=>byId.flightFuelPowerState.textContent,
  status:()=>byId.flightFuelStatus.textContent,
  toggle:()=>{fold.open=!fold.open;fold.emit('toggle');},
  button:s=>find(fold,s).onclick(),
  hit:(x,y)=>panel.emit('pointerdown',{clientX:x,clientY:y}),
  release:()=>panel.emit('pointerup'),
  setAirborne:v=>{airborne=v;},
  electrical:(name='b737:electrical-distribution-changed')=>win.dispatchEvent(new CustomEvent(name))};
}
test('first opening uses actual aircraft power and does not change quantity',()=>{
 const b=boot();
 a.equal(b.snap().fuelDoorOpen,false);a.equal(b.foto.length,0);
 b.toggle();
 a.equal(b.snap().fuelDoorOpen,true);a.equal(b.snap().fuelPower,true);
 a.equal(b.qtyState(),'P15 POWER ON');a.equal(b.foto.length,2);
 a.ok(b.paint.includes('KG'));a.equal(b.writes.length,0);
 a.ok(Object.values(b.snap().valves).every(v=>!v));
});
test('cold and dark is read-only and BAT standby can restore powered displays',()=>{
 const b=boot({cold:true});b.toggle();
 a.match(b.qtyState(),/TRAINER PREVIEW ONLY: MAIN 1 1200 KG/);
 a.ok(!b.paint.includes('KG'));b.hit(339,160);a.match(b.status(),/power unavailable/);a.equal(b.writes.length,0);
 b.config.batterySwitch=true;b.config.standbySelector='BAT';
 b.nodes.AC_STANDBY={powered:true};b.nodes.DC_STANDBY={powered:true};
 b.electrical();a.equal(b.snap().fuelPower,true);a.ok(b.paint.includes('KG'));
 b.failed.add('acStandby');b.electrical('b737:bus-failure-injection-changed');
 a.equal(b.snap().fuelPower,false);
});
test('latched failure and closed door survive collapse; AUX bypasses only fault',()=>{
 const b=boot();b.toggle();b.button('SIMULATE DOOR');
 b.toggle();b.toggle();a.match(b.qtyState(),/DOOR SWITCH FAILURE/);
 b.hit(88,240);a.equal(b.snap().fuelPower,true);a.equal(b.writes.length,0);
 b.release();a.equal(b.snap().fuelPower,false);
 b.nodes.TRANSFER_1.powered=false;b.hit(88,240);a.equal(b.snap().fuelPower,false);
 b.release();b.button('OPEN REFUEL DOOR');a.equal(b.snap().fuelPower,false);
 b.nodes.TRANSFER_1.powered=true;b.electrical();a.equal(b.snap().fuelPower,true);
 b.button('CLOSE REFUEL DOOR');b.toggle();b.toggle();a.match(b.qtyState(),/DOOR CLOSED/);
 a.equal(b.writes.length,0);
});
test('only explicit powered valve actuation transfers; actual source loss stops it',()=>{
 const b=boot();b.toggle();b.hit(339,160);
 a.equal(b.writes.length,1);a.equal(b.writes[0].tank,'main2');
 b.failed.add('transfer1');b.electrical('b737:bus-failure-injection-changed');
 a.equal(b.snap().fuelPower,false);a.equal(b.snap().fuelRunning,false);a.match(b.status(),/supply lost/);
 a.equal(b.writes.length,1);
});
test('airborne cannot energize P15 or trigger ATA28 service',()=>{
 const b=boot({airborne:true});b.toggle();b.hit(339,160);
 a.equal(b.snap().fuelPower,false);a.equal(b.snap().fuelDoorOpen,false);
 a.match(b.qtyState(),/GROUND SERVICE ONLY/);a.equal(b.writes.length,0);
});
