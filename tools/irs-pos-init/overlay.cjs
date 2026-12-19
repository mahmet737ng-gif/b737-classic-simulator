'use strict';
// Preserve the late deployed ARP, seat routing, and scenario transaction.
const fs=require('node:fs'),path=require('node:path');
const adapter='panel-mosaic-lab/cockpit/cdu-irs-adapter-v1.js',policy='engine/ch11/irs-pos-init-policy-v1.js';
const renderer='cdu-standalone-v6/app.js',stage='panel-mosaic-lab/cockpit/cdu-stage.html',clock='panel-mosaic-lab/cockpit/cdu-pos-init-minute-clock-v1.js';
const bridge='panel-mosaic-lab/cockpit/flight-phase-position-bridge-v1.js',bundle='engine/afds/desktop-bundle-041e2850eaa0172a.js';
const mount='<script src="../engine/ch11/irs-pos-init-policy-v1.js?v=IRS-POS-ENTRY-01"></script><script src="../panel-mosaic-lab/cockpit/cdu-pos-init-minute-clock-v1.js?v=POS-INIT-UTC-01"></script>';
function once(s,a,b){if(s.split(a).length!==2)throw Error('IRS CDU marker '+a);return s.replace(a,()=>b);}
function posRefOverlay(s){
 const old=`  const L=snapshot.units.L,R=snapshot.units.R;
  const position=u=>irsPolicy?.navPosition(u)?fmt(irsPolicy.navPosition(u)).join(' '):'-----';
  const speed=u=>irsPolicy?.navPosition(u)&&Number.isFinite(u.gsKt)?u.gsKt.toFixed(1)+'KT':'-----';`;
 const next=`  const raw=trainer.getCoreState?.();
  function drawIrs(side,idx){
   const u=snapshot.units?.[side];
   const nav=irsPolicy?.navPosition(u);
   const entered=nav?null:irsPolicy?.alignmentReference(u,raw?.units?.[side]);
   const valid=nav||entered;
   const gs=nav&&Number.isFinite(u.gsKt)?u.gsKt.toFixed(1)+'KT':entered?'':'-----';
   paint(idx,'IRS '+side+(entered?' ENTRY':''),entered?'':'GS');
   paint(idx+1,valid?fmt(valid).join(' '):'-----',gs);
  }`;
 s=once(s,old,next);
 return once(s,`  paint(2,'IRS L','GS');paint(3,position(L),speed(L));
  paint(4,'IRS R','GS');paint(5,position(R),speed(R));`,"  drawIrs('L',2);drawIrs('R',4);");
}
function adapterOverlay(s,canonical){
 const shared=canonical.match(/const irsPolicy=window\.B737IrsPosInitPolicyV1;\nfunction syncEnteredPosition\(\)\{[\s\S]*?\n\}/)?.[0];
 if(!shared)throw Error('Missing canonical IRS initialization projection');
 const existing=s.match(/function sharedPosition\(\)\{[^\n]*\}[\s\S]*?\n\}(?=\nfunction parentIRS)/)?.[0];
 if(!existing)throw Error('Missing pinned IRS initialization producer');
 s=once(s,existing,shared);
 s=once(s,'positionEntered:!!r?.enteredPosition','positionEntered:!!irsPolicy?.crewEntry(r)');
 s=once(s,"const position=u=>u?.positionValid&&u.position?fmt(u.position).join(' '):'-----';","const position=u=>irsPolicy?.navPosition(u)?fmt(irsPolicy.navPosition(u)).join(' '):'-----';");
 s=once(s,"const speed=u=>u?.positionValid&&Number.isFinite(u.gsKt)?u.gsKt.toFixed(1)+'KT':'-----';","const speed=u=>irsPolicy?.navPosition(u)&&Number.isFinite(u.gsKt)?u.gsKt.toFixed(1)+'KT':'-----';");
 const fake=s.match(/  const trainingRef=[^\n]*\n[^\n]*\n[^\n]*(?=\n  paint\(2,)/)?.[0];
 if(!fake)throw Error('Missing source-only training location override');
 const real=canonical.match(/  const p=state.fmcPageInputs\?\.position;[\s\S]*?(?=\n  drawIrs\('L',2\);)/)?.[0];
 if(!real)throw Error('Missing qualified FMC position readout');
 s=once(s,fake,real);
 s=once(s,"if(state.irsPositionDisplay||state.active.IRS_POS){state.scratch=state.irsPositionDisplay||state.active.IRS_POS;state.message='';}\n   else state.message='ENTER IRS POS';",
   "if(state.active.IRS_POS){state.scratch=state.active.IRS_POS;state.message='';}\n   else state.message=state.irsPositionRequired?'ENTER IRS POS':'KEY INACTIVE';");
 s=once(s,'accepted=(result.sides||[]).filter(s=>matches(raw?.units?.[s]?.enteredPosition));',
   "accepted=(result.sides||[]).filter(s=>raw?.units?.[s]?.entrySource==='FMC'&&matches(irsPolicy?.crewEntry(raw.units[s])));");
 s=once(s,"accepted=['L','R'].filter(s=>snap?.units?.[s]?.powered===true&&snap.units[s].mode==='NAV'&&snap.units[s].positionValid===true&&matches(raw?.units?.[s]?.enteredPosition));",
   "accepted=['L','R'].filter(s=>irsPolicy?.navPosition(snap?.units?.[s])&&matches(irsPolicy.crewEntry(raw?.units?.[s])));");
 return installMinutePaint(posRefOverlay(s));
}
function installMinutePaint(s){
 const a='window.updateStage5View=update;';
 const b=`const posUtc=window.B737CDUPosInitUtcV1;
 let stopPosUtc=null;
 function paintPosUtc(text){
  if(state.page!=='POS_INIT')return;
  const value=document.querySelector('#fmc-lines [data-pos-init-utc]');
  if(value&&value.textContent!==text)value.textContent=text;
 }
 function detachPosUtc(){if(stopPosUtc){stopPosUtc();stopPosUtc=null;}}
 function syncPosUtc(){
  if(!posUtc)return;
  if(state.page!=='POS_INIT'){detachPosUtc();return;}
  if(!stopPosUtc)stopPosUtc=posUtc.shared(parent).subscribe(paintPosUtc);
  else paintPosUtc(posUtc.peek(parent));
 }
 const updateBeforePosUtc=update;
 update=function(){updateBeforePosUtc();syncPosUtc();};
 window.updateStage5View=update;
 window.addEventListener('pagehide',detachPosUtc);
 syncPosUtc();`;
 return once(s,a,b);
}
function renderOverlay(s){
 s=once(s,"valueR=state.irsPositionDisplay||state.active.IRS_POS||preflight.irsPositionPrompt(sources)||(state.fmcOnGroundVerified!==false?'□□□□':'');",
  "valueR=typeof state.irsPositionDisplay==='string'?state.irsPositionDisplay:preflight.irsPositionPrompt(sources);");
 return installMinuteFields(s);
}
function installMinuteFields(s){
 s=s.replace("if(state.page==='POS_INIT'&&(row===2||row===4))valueLine.querySelector('.fmc-right')?.style.setProperty('width','76%','important');","if(state.page==='POS_INIT'&&row===2)valueLine.querySelector('.fmc-right')?.style.setProperty('width','76%','important');");
 s=once(s,'valueL=preflight.clock(sources);',"valueL=window.B737CDUPosInitUtcV1?.peek(parent)??preflight.clock(sources);");
 return once(s,'   const valueLine=makePairRow(valueTop,valueL,valueR);',`   const valueLine=makePairRow(valueTop,valueL,valueR);
   if(state.page==='POS_INIT'&&row===4&&valueR&&state.irsPositionRequired!==true){
    const value=valueLine.querySelector('.fmc-right');
    if(value){value.dataset.posInitIrs='entry';value.style.setProperty('width','100%','important');}
   }
   if(state.page==='POS_INIT'&&row===5)valueLine.querySelector('.fmc-left')?.setAttribute('data-pos-init-utc','true');`);
}
function mountOverlay(s){
 const m=s.match(/<script src="\.\.\/panel-mosaic-lab\/cockpit\/cdu-irs-adapter-v1\.js[^"]*"[^>]*><\/script>/)?.[0];
 if(!m)throw Error('Missing pinned IRS CDU adapter mount');
 return once(s,m,mount+m);
}
function referenceOverlay(s,source){
 const old=s.match(/\/\* Additive Unified FLT PHASE -> IRS initialization bridge\.[\s\S]*?\n\}\)\(window\);/)?.[0];
 if(!old||!old.includes('trainer.setFmcPosition'))throw Error('Missing scenario-to-IRS write owner');
 const result=once(s,old,source.trimEnd());new Function(result);return result;
}
function install({bytes,root}){
 const canonical=fs.readFileSync(path.join(root,adapter),'utf8'),code=fs.readFileSync(path.join(root,policy),'utf8');
 new Function(code);bytes.set(policy,Buffer.from(code));
 const minute=fs.readFileSync(path.join(root,clock));new Function(minute.toString());bytes.set(clock,minute);
 const pin=adapterOverlay(String(bytes.get(adapter)),canonical),app=renderOverlay(String(bytes.get(renderer)));
 new Function(pin);new Function(app);
 bytes.set(adapter,Buffer.from(pin));bytes.set(renderer,Buffer.from(app));
 bytes.set(stage,Buffer.from(mountOverlay(String(bytes.get(stage)))));
 const reference=fs.readFileSync(path.join(root,bridge),'utf8');
 bytes.set(bundle,Buffer.from(referenceOverlay(String(bytes.get(bundle)),reference)));
 if(bytes.has(bridge))bytes.set(bridge,Buffer.from(reference));
}
module.exports={install,adapterOverlay,posRefOverlay,renderOverlay,mountOverlay,referenceOverlay,installMinutePaint,installMinuteFields};
