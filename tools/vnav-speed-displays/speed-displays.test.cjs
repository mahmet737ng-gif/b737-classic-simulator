'use strict';
const fs=require('node:fs'),vm=require('node:vm');
const assert=require('node:assert/strict'),test=require('node:test');
const {sourcePath,install}=require('./overlay.cjs');
const model=require('../../engine/efis/classic-speed-tape-engine-v1.js');
const tape=require('../../panel-mosaic-lab/cockpit/eadi-speed-tape-v1.js');
const mode=(target,options={})=>({schema:'B737_MCP_AFDS_OUTPUT_V1',power:true,
 modes:{vertical:'VNAV'},togaActive:false, fmcGuidance:{vertical:true,targetKt:target},
 speedDisplayMode:'IAS',values:{speed:220},displayBlank:{speed:true},...options});
test('CAS source rejects stale non-coupled, unpowered, and TOGA guidance',()=>{
 assert.equal(model.vnavCommandCasKt(mode(291)),291);
 assert.equal(model.vnavCommandCasKt(mode(250,{modes:{vertical:'LVL_CHG'}})),null);
 assert.equal(model.vnavCommandCasKt(mode(250,{power:false})),null);
 assert.equal(model.vnavCommandCasKt(mode(250,{togaActive:true})),null);
 assert.equal(model.vnavCommandCasKt(mode(250,{fmcGuidance:{vertical:false,targetKt:250}})),null);
 assert.equal(model.vnavCommandCasKt(mode(.62)),null);
});
test('real MCP mode events drive both tapes; FMC number is drawn only off scale; MCP resumes',()=>{
 let actual=mode(240);
 const handlers={},seats=['CAPT','FO'];
 tape.bind({B737ClassicSpeedTapeEngineV1:model,
  B737McpAFDSBridgeV1:{getOutput:()=>actual},B737UnifiedEADIStage1:{registerLayer:()=>()=>{}},
  addEventListener:(event,fn)=>(handlers[event]||=[]).push(fn)});
 const send=(event,detail)=>{for(const fn of handlers[event]||[])fn({detail});};
 const actualCas=208;
 for(const seat of seats)tape.observe(seat,{type:'TRAINING_CAS',origin:'TRAINING_SCENARIO',casKt:actualCas,timeMs:1});
 for(const [command,position] of [[165,'BELOW'],[166,'ON_TAPE'],[240,'ON_TAPE'],
                                  [250,'ON_TAPE'],[251,'ABOVE'],[291,'ABOVE']]){
  actual=mode(command);send('b737:mcp-afds-state',actual);
  for(const seat of seats){
   const view=tape.getView(seat);
   assert.equal(view.casKt,actualCas);
   assert.deepEqual(view.command,{source:'FMC',speedKt:command});
   assert.equal(view.commandedPosition,position);
   for(const reference of [false,true]){
    const values=[],bugStrokes=[];
    const ctx=new Proxy({},{
     get(o,key){return key in o?o[key]:()=>{};},set(o,key,val){o[key]=val;return true;}
    });
    ctx.fillText=(v,x,y)=>values.push({v,x,y,color:ctx.fillStyle});
    ctx.stroke=()=>{if([tape.COLOR.magenta,'#ee43e7'].includes(ctx.strokeStyle))bugStrokes.push(ctx.strokeStyle);};
    tape.draw(ctx,view,{reference,glyph:{canvas:(_ctx,v,x,y,_size,color)=>values.push({v,x,y,color})}});
    const marker=values.filter(x=>String(x.v)===String(command)&&x.color===tape.COLOR.magenta);
    assert.equal(marker.length,position==='ON_TAPE'?0:1);
    assert.equal(bugStrokes.length,position==='ON_TAPE'?(reference?1:2):0);
    if(marker.length)assert.equal(marker[0].y,position==='ABOVE'?tape.TAPE.top+13:tape.TAPE.bottom-14);
    assert.ok(values.every(x=>!String(x.v).startsWith('TRN')));
   }
  }
 }
 actual=mode(291,{modes:{vertical:'LVL_CHG'},displayBlank:{speed:false}});
 send('b737:mcp-afds-state',actual);
 for(const seat of seats)assert.deepEqual(tape.getView(seat).command,{source:'MCP',speedKt:220});
});
const runAnalog=source=>{
 let actual=mode(250),capture={},networkMcp={powered:true,speedBlank:true,selectedSpeedKt:220,speedDisplayMode:'IAS'};
 let power=true;
 const host={querySelectorAll:()=>[]};
 const handlers={};
 const window={
  addEventListener:(name,fn)=>handlers[name]=fn,
  B737PhotoGauges:{geometry:{},defaults:{},calibratedSpeed:()=>270,createGauge:(_host,_kind,{label})=>({
   canvas:{parentNode:host,dataset:{},style:{},setAttribute:()=>{}},
   render:x=>capture[label]=x
  })},
  B737AirspeedPointersModel:{},
  B737PhotoGaugeRegistrationV1:{kinds:['airspeed'],modeOf:()=> 'CONVENTIONAL',get:()=>({piece:'fo-owner'}),selector:()=>'.asi',
   rectangle:()=>({left:0,top:0,widthPct:100,heightPct:100,clip:{top:0,right:0,bottom:0,left:0}})},
  B737UnifiedBusConsumerLiveV1:{getBus:()=>({powered:power})},
  B737UnifiedAvionicsNetworkV1:{getSnapshot:()=>({'mcp.state':{quality:'VALID',value:networkMcp}})},
  B737ClassicSpeedTapeEngineV1:model,
  B737McpAFDSBridgeV1:{getOutput:()=>actual}
 };
 const document={readyState:'complete',addEventListener:()=>{},querySelector:selector=>selector==='.asi'?host:null};
 vm.runInNewContext(source,{window,document,requestAnimationFrame:fn=>fn()});
 const verify=expected=>{
  for(const seat of ['captain','firstOfficer'])
   assert.deepEqual(Array.from(capture[seat+' airspeed'].orangeBugs),[expected,expected]);
 };
 verify(250);
 actual=mode(291);
 handlers['b737:mcp-afds-state']();verify(291);
 actual=mode(291,{modes:{vertical:'LVL_CHG'},displayBlank:{speed:false}});
 networkMcp={...networkMcp,speedBlank:false};
 handlers['b737:mcp-afds-state']();verify(220);
 networkMcp={...networkMcp,speedDisplayMode:'MACH',selectedMachHundredths:74};
 handlers['b737:mcp-afds-state']();verify(270);
 actual=mode(291);networkMcp={...networkMcp,speedBlank:true};
 power=false;
 handlers['b737:mcp-afds-state']();verify(null);
};
test('both analog bugs follow target, revert to MCP IAS/Mach, and respect power',()=>{
 runAnalog(fs.readFileSync(require('node:path').join(__dirname,'../..',sourcePath),'utf8'));
});
test('post-ColdDark Pages overlay preserves pinned code and standalone current owner',()=>{
 const canonical=fs.readFileSync(require('node:path').join(__dirname,'../..',sourcePath),'utf8');
 // Recreate the pinned instrument owner around only the anchors of this overlay.
 const legacy=canonical.replace(/^      const vnavTarget=.*\n.*getOutput.*\n/m,'')
  .replace('const selectedCas=vnavTarget??(mcp','const selectedCas=mcp')
  .replace("mcp.speedDisplayMode==='IAS'?mcp.selectedSpeedKt:null):null);","mcp.speedDisplayMode==='IAS'?mcp.selectedSpeedKt:null):null;")
  .replace('orangeBugs:Number.isFinite(selectedCas)&&(vnavTarget===null||asiPowered)?','orangeBugs:Number.isFinite(selectedCas)?');
 const prefix='/* PINNED MOBILE/COLD & DARK */\n/* ./instrument-lab/unified.js?v=pinned */\ntry{\n';
 const tail='\n}catch(error){queueMicrotask(()=>{throw error});}\n/* unrelated */';
 const bundle='panel-mosaic-lab/cockpit/desktop-bundle-aa.js';
 const bytes=new Map([[bundle,Buffer.from(prefix+legacy+tail)],[sourcePath,Buffer.from(canonical)]]);
 install(bytes);
 const shipped=String(bytes.get(bundle));
 assert.ok(shipped.startsWith(prefix)&&shipped.endsWith(tail));
 assert.equal(String(bytes.get(sourcePath)),canonical);
 runAnalog(shipped);
});
