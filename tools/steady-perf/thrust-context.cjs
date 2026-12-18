'use strict';
// The existing ECU owns these values. Collect only the scalar fields needed
// for thrust context instead of cloning its complete snapshot several times.
function replace(s,a,b){if(s.split(a).length!==2)throw Error('Missing steady thrust context: '+a.slice(0,100));return s.replace(a,()=>b);}
function patchEngineStation(s){
 if(s.includes('getAircraftEnvironment:()=>{'))return s;
 const marker='getStartState:()=>chain.get(),getECUState:()=>ecu.get(),';
 return replace(s,marker,marker+`
   getAircraftEnvironment:()=>{const {pressureAltitudeFt,oatC,iasKt,onGround}=ecu.aircraft;
    return {pressureAltitudeFt,oatC,iasKt,onGround};},`);
}
function patchPerformance(s){
 const full='root.B737ISNCockpitV1?.getECUState?.()?.aircraft';
 const signal='const r=root.B737UnifiedAvionicsNetworkV1?.getSignal?.(key);';
 s=replace(s,' function liveContext(){',` function ecuEnvironment(){
  const engine=root.B737ISNCockpitV1;
  return engine?.getAircraftEnvironment?.()??engine?.getECUState?.()?.aircraft;
 }
 function liveContext(){`);
 if(s.split(full).length!==4)throw Error('Unexpected ECU performance snapshot call count');
 s=s.replaceAll(full,'ecuEnvironment()');
 return replace(s,signal,`const network=root.B737UnifiedAvionicsNetworkV1;
   const r=network?.getSignalView?.(key)??network?.getSignal?.(key);`);
}
function install(bytes){
 for(const [path,update] of [['panel-mosaic-lab/cockpit/isn-cockpit.js',patchEngineStation],['engine/performance/performance-engine-v07.js',patchPerformance]]){
  const next=update(String(bytes.get(path)));
  new Function(next);bytes.set(path,Buffer.from(next));
 }
}
module.exports={install,patchEngineStation,patchPerformance};
