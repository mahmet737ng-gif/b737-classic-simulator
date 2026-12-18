'use strict';

function exact(source,from,to){
 if(source.split(from).length!==2)throw Error('Simulation-rate release seam changed: '+from.slice(0,125));
 return source.replace(from,()=>to);
}

// This is elapsed simulation time, never an animation multiplier or a change
// to the browser clock. Keep existing substeps, input interlocks and crew sync.
function cockpitRate(state,requested,room){
 return state===true&&room!==true&&[1,2,4].includes(requested)?requested:1;
}

function install(bytes){
 const path=[...bytes].find(([name,data])=>name.startsWith('engine/afds/')&&data.includes('function labClock(){')&&data.includes('function getDisplayState(){'))?.[0];
 if(!path)throw Error('Flight simulation clock bundle not found');
 let a=bytes.get(path).toString('utf8');
 a=exact(a,' let labRate=1;',` let labRate=1,selectedRate=1;
 ${cockpitRate.toString()}
 function sharedRoom(){
  return crewFollower||new URLSearchParams(win.location?.search||'').has('crewRoom');
 }
 function canSetRate(){return active&&!!state&&!sharedRoom();}
 function getRate(){return cockpitRate(active&&!!state,selectedRate,sharedRoom());}
 function signalRate(){
  win.dispatchEvent(new CustomEvent('b737:simulation-rate',{detail:{rate:getRate()}}));
 }
 function setRate(rate){
  if(![1,2,4].includes(rate))throw RangeError('INVALID SIMULATION RATE');
  if(rate!==1&&!canSetRate())throw Error('SIMULATION RATE UNAVAILABLE');
  if(labRate===1&&selectedRate===rate)return getRate();
  labRate=1;selectedRate=rate;lastTick=performance.now();signalRate();
  return getRate();
 }`);
 a=exact(a,`  const enabled=win.__UnifiedCduLab===true&&!crewFollower&&active&&!!state&&labRate>1;
  return {enabled,requested:enabled?labRate:1,effective:enabled?(pause?0:effectiveLabRate(state,labRate)):1,paused:!!pause};`,`  const standalone=win.__UnifiedCduLab===true&&!sharedRoom()&&active&&!!state&&labRate>1;
  const requested=standalone?labRate:getRate();
  const enabled=requested>1;
  return {enabled,requested,effective:enabled?(pause?0:effectiveLabRate(state,requested)):1,paused:!!pause};`);
 a=exact(a,'active=false;pause=false;state=null;lastTick=0;previouslyCoupled=false;labRate=1;',
  'active=false;pause=false;state=null;lastTick=0;previouslyCoupled=false;labRate=1;selectedRate=1;signalRate();');
 a=exact(a,'   state=next;\n   resetScenarioPresentation();','   state=next;labRate=1;selectedRate=1;\n   resetScenarioPresentation();');
 a=exact(a,"   active=true;pause=preset==='FINAL_10';previouslyCoupled=false;lastTick=performance.now();lastPublish=0;",
  "   active=true;pause=preset==='FINAL_10';previouslyCoupled=false;lastTick=performance.now();lastPublish=0;signalRate();");
 a=exact(a,'  loadScenario:(config,options={})=>{labRate=1;','  getRate,setRate,canSetRate,\n  loadScenario:(config,options={})=>{labRate=1;selectedRate=1;');
 a=exact(a,"   active=true;pause=config.holdStart===true||state.preset==='FINAL_10';previouslyCoupled=false;lastTick=performance.now();",
  "   active=true;pause=config.holdStart===true||state.preset==='FINAL_10';previouslyCoupled=false;lastTick=performance.now();signalRate();");
 a=exact(a,'  crewFollower:value=>{crewFollower=value===true;lastTick=performance.now();},',
  '  crewFollower:value=>{crewFollower=value===true;if(sharedRoom())selectedRate=1;lastTick=performance.now();signalRate();},');
 a=exact(a,'const dt=lastTick?Math.min((doc.hidden||labClock().effective>1) ? .3 : .8,Math.max(0,(now-lastTick)/1000)):0;',
  'const dt=lastTick?Math.min((doc.hidden||labClock().requested>4) ? .3 : getRate()>1 ? 1.5 : .8,Math.max(0,(now-lastTick)/1000)):0;');
 a=exact(a,'  getDiagnostics:()=>({active,paused:pause,labRun:labClock(),','  getDiagnostics:()=>({active,paused:pause,simulationRate:getRate(),labRun:labClock(),');
 bytes.set(path,Buffer.from(a));

 const ecu='panel-mosaic-lab/cockpit/isn-cockpit.js';
 let e=bytes.get(ecu).toString('utf8');
 e=exact(e,'  const now=performance.now(),elapsed=Math.max(0,Math.min(500,now-lastTime));lastTime=now;',
  '  const now=performance.now(),lab=window.B737UnifiedFlightScenarioV1?.getLabRunClock?.();\n  const publicFast=lab?.enabled&&lab.requested<=4;\n  const wallCap=publicFast?(document.hidden?300:1500):500;\n  const elapsed=Math.max(0,Math.min(wallCap,now-lastTime));lastTime=now;');
 e=exact(e,'  const lab=window.__UnifiedCduLab===true?window.B737UnifiedFlightScenarioV1?.getLabRunClock?.():null;\n  const simElapsed=lab?.enabled?Math.min(300,elapsed)*lab.effective:elapsed;',
  '  const simElapsed=lab?.enabled?(publicFast?elapsed:Math.min(300,elapsed))*lab.effective:elapsed;');
 e=exact(e,'  const observations=ecu.advance(simElapsed);','  if(simElapsed===0)return;\n  const observations=ecu.advance(simElapsed);');
 bytes.set(ecu,Buffer.from(e));
}

module.exports={install,cockpitRate};
