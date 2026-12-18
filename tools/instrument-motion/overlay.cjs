'use strict';
// Patch only the presentation paths in the older pinned Pages owners;
// notably keep receiver power qualification and ADC Mach behavior unchanged.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const cockpit='panel-mosaic-lab/cockpit/';
function exact(s,a,b){
 if(s.indexOf(a)<0||s.indexOf(a)!==s.lastIndexOf(a))throw Error('Missing/ambiguous instrument motion anchor: '+a);
 return s.replace(a,()=>b);
}
function section(s,a,b){
 const i=s.indexOf(a),j=s.indexOf(b,i+a.length);
 if(i<0||j<0)throw Error('Missing instrument motion section: '+a);
 return s.slice(i,j);
}
function eadi(s,current){
 s=exact(s,' let refreshScheduled=false;',' let refreshScheduled=false;\n const dirtySeats=new Set();');
 const start='  const originalSpeedView=',end='  let speedView=';
 s=exact(s,section(s,start,end),section(current,'  const tape=root.B737UnifiedSpeedTapeV1;',end));
 s=exact(s,section(s,'  if(smoothIas&&originalSpeedView?.casKt!=null){','  // Lower red stall-speed'),'');
 s=exact(s,section(s,'  const smoothIas=','  const tape=root.'),'');
 s=exact(s,section(s,' function scheduleLive(){'," root.addEventListener('b737:avionics-data'"),
  section(current,' function scheduleLive(selected){'," root.addEventListener('b737:avionics-data'"));
 return exact(s,'iasKt:smoothIas?smooth.iasKt:numeric(adc?.iasKt)??numeric(adc?.casKt),',
  'iasKt:numeric(adc?.iasKt)??numeric(adc?.casKt),');
}
function photo(s,current){
 s=exact(s,'  let standby, queued=false;\n',section(current,'  let standby, queued=false,','  function change'));
 s=exact(s,'    lastMode=mode;','    if(lastMode!==mode)resetMotion();\n    lastMode=mode;');
 s=exact(s,'    requestAnimationFrame(()=>{\n      queued=false;','    requestAnimationFrame(now=>{\n      queued=false;\n      const snap=document.hidden||window.B737UnifiedFlightScenarioV1?.getDiagnostics?.()?.paused===true;');
 s=exact(s,section(s,"        gauges.get(station+':airspeed')?.render(state);","        gauges.get(station+':rmi')"),
  section(current,"        projectMotion(station+':airspeed'","        gauges.get(station+':rmi')"));
 return exact(s,'  // Owner F/O image and mode transforms mount in an animation frame.',
  section(current,"  for(const event of ['b737:flight-scenario-loaded','b737:flight-scenario-stopped','b737:flight-scenario-paused'])","  // Owner F/O image")+
  '  // Owner F/O image and mode transforms mount in an animation frame.');
}
function install({bytes,root}){
 for(const [mod,apply] of [['eadi-lab-unified-v2.js',eadi],['instrument-lab/unified.js',photo]]){
  const current=fs.readFileSync(path.join(root,cockpit+mod),'utf8');
  const marker='/* ./'+mod+'?',header=' */\ntry{\n',footer='\n}catch(error){queueMicrotask(()=>{throw error});}';
  let count=0;
  if(bytes.has(cockpit+mod)){
   const existing=String(bytes.get(cockpit+mod));
   const next=existing.includes(mod.startsWith('eadi')?'tape?.getRenderView':'function paintMoving(')?existing:apply(existing,current);
   new vm.Script(next,{filename:mod});bytes.set(cockpit+mod,Buffer.from(next));count++;
  }
  for(const [file,b] of bytes){
   if(!/desktop-bundle-[a-f0-9]+\.js$/.test(file))continue;
   const source=String(b),i=source.indexOf(marker);
   if(i<0)continue;
   if(i!==source.lastIndexOf(marker))throw Error('Duplicate motion owner '+mod);
   const p=source.indexOf(header,i),start=p+header.length,end=source.indexOf(footer,start);
   if(p<0||end<0)throw Error('Missing motion owner boundary '+mod);
   const next=apply(source.slice(start,end),current);new vm.Script(next,{filename:mod});
   bytes.set(file,Buffer.from(source.slice(0,start)+next+source.slice(end)));count++;
  }
  if(!count)throw Error('No pinned motion owner: '+mod);
 }
}
module.exports={install,eadi,photo};
