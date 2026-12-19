/* POS INIT LSK 5L projection only. Both CDU seats share one lazy minute timer. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.B737CDUPosInitUtcV1=api;})(typeof globalThis==='undefined'?this:globalThis,function(){
 'use strict';
 const MINUTE=60000,SETTLE_MS=1350,EMPTY='----Z --/--',KEY='B737CduPosInitUtcMinuteOwnerV1';
 function format(epochMs){
  if(!Number.isFinite(epochMs))return EMPTY;
  const d=new Date(epochMs),dd=n=>String(n).padStart(2,'0');
  if(!Number.isFinite(d.getTime()))return EMPTY;
  return dd(d.getUTCHours())+dd(d.getUTCMinutes())+'Z '+dd(d.getUTCMonth()+1)+'/'+dd(d.getUTCDate());
 }
 function create({now,read,setTimer,clearTimer}){
  let timer=null,lastMinute=null,value=EMPTY;
  const listeners=new Set();
  function sample(){
   const minute=Math.floor(now()/MINUTE);
   if(minute===lastMinute)return;
   lastMinute=minute;
   const next=format(read());if(next===value)return;
   value=next;for(const listener of listeners)listener(value);
  }
  function arm(){
   if(timer!==null||!listeners.size)return;
   const n=now(),due=(Math.floor(n/MINUTE)+1)*MINUTE+SETTLE_MS;
   timer=setTimer(()=>{timer=null;try{sample();}finally{arm();}},Math.max(1,due-n));
  }
  return Object.freeze({
   peek:()=>value,
   subscribe(listener){
    if(typeof listener!=='function')throw TypeError('Clock listener expected.');
    if(!listeners.size)sample();
    listeners.add(listener);listener(value);arm();
    return ()=>{listeners.delete(listener);if(!listeners.size&&timer!==null){clearTimer(timer);timer=null;}};
   }
  });
 }
 function readOwner(host){
  const bus=host.B737UnifiedAvionicsNetworkV1;
  const signal=bus?.getSignalView?.('clock.utc')??bus?.getSignal?.('clock.utc');
  if(signal?.quality!=='VALID'||signal.origin!=='LIVE_SYSTEM')return null;
  return signal.value?.epochMs;
 }
 function shared(host){
  if(!host[KEY])Object.defineProperty(host,KEY,{value:create({now:()=>host.Date.now(),read:()=>readOwner(host),
   setTimer:(cb,ms)=>host.setTimeout(cb,ms),clearTimer:id=>host.clearTimeout(id)}),configurable:true});
  return host[KEY];
 }
 function peek(host){return host?.[KEY]?.peek()??EMPTY;}
 return Object.freeze({format,create,shared,peek,EMPTY});
});
/* Unified CDU 4R -> independent IRS core; additive content adapter.
 * Does not edit approved CDU photo, hotspot sizes, original engine or typography.
 * Shared FMC POS INIT state synchronizes through existing CAPT/FO CDU sessions.
 */
(function(){
'use strict';
if(typeof state==='undefined'||typeof update!=='function'||typeof send!=='function')return;
if(!new URLSearchParams(location.search).get('seat'))return;
const original=send,originalUpdate=update;
const irsPolicy=window.B737IrsPosInitPolicyV1;
function syncEnteredPosition(){
 const t=parentIRS(),snap=t?.getState?.(),raw=t?.getCoreState?.();
 const evidence=irsPolicy?.evidence(snap,raw)??{required:false,reference:null};
 const reference=evidence.reference?fmt(evidence.reference).join(' '):'';
 const display=evidence.required?'□□□□':reference;
 const changed=(state.active.IRS_POS||'')!==reference||state.irsPositionRequired!==evidence.required||state.irsPositionDisplay!==display;
 // state.active holds a crew entry, not the current coordinates of any IRU.
 if(reference)state.active.IRS_POS=reference;else delete state.active.IRS_POS;
 delete state.pending.IRS_POS;
 state.irsPositionRequired=evidence.required;state.irsPositionDisplay=display;
 return changed;
}
function parentIRS(){try{return parent.B737IRSTrainerUnified||null}catch{return null}}
function inputFormat(raw){
 const s=String(raw||'').trim().toUpperCase().replace(/[\s./]+/g,'');
 const match=s.match(/^([NS]\d{5})([EW]\d{6})$/);
 if(!match)throw Error('INVALID IRS POSITION · NDDMMm EDDDMMm');
 return match[1]+' '+match[2];
}
function fmt(p){
 if(!p||!Number.isFinite(p.lat)||!Number.isFinite(p.lon))return ['-----','-----'];
 const f=(num,deg)=>{
  const c=num<0?(deg===2?'S':'W'):(deg===2?'N':'E');
  let x=Math.abs(num),d=Math.floor(x),m=Math.round((x-d)*600);
  if(m===600){d++;m=0;}
  return c+String(d).padStart(deg,'0')+String(Math.floor(m/10)).padStart(2,'0')+'.'+m%10;
 };
 return [f(p.lat,2),f(p.lon,3)];
}
function syncPosInitEvidence(){
 const trainer=parentIRS();
 const snap=trainer?.getState?.(),raw=trainer?.getCoreState?.();
 if(!snap?.units)return false;
 const stateUnits={};
 for(const side of ['L','R']){
  const u=snap.units[side],r=raw?.units?.[side];
  if(!u)continue;
  stateUnits[side]={mode:u.mode||'OFF',powered:u.powered===true,
   positionEntered:!!irsPolicy?.crewEntry(r)};
 }
 const previous=JSON.stringify(state.preflightEvidence?.irs||{});
 state.preflightEvidence={...(state.preflightEvidence||{}),irs:stateUnits};
 return previous!==JSON.stringify(stateUnits);
}
function patchPositionPages(){
 const trainer=parentIRS();if(!trainer)return;
 const b=document.getElementById('fmc-lines'),snapshot=trainer.getState();
 if(!b||!snapshot)return;
 const pairs=[...b.querySelectorAll('.fmc-pairline')];
 const paint=(idx,left,right)=>{if(!pairs[idx])return;
  const l=pairs[idx].querySelector('.fmc-left'),r=pairs[idx].querySelector('.fmc-right');
  if(l)l.textContent=left;if(r)r.textContent=right;
 };
 if(state.page==='POS_REF'&&pairs.length>=12){
  const raw=trainer.getCoreState?.();
  function drawIrs(side,idx){
   const u=snapshot.units?.[side];
   const nav=irsPolicy?.navPosition(u);
   const entered=nav?null:irsPolicy?.alignmentReference(u,raw?.units?.[side]);
   const valid=nav||entered;
   const gs=nav&&Number.isFinite(u.gsKt)?u.gsKt.toFixed(1)+'KT':entered?'':'-----';
   paint(idx,'IRS '+side+(entered?' ENTRY':''),entered?'':'GS');
   paint(idx+1,valid?fmt(valid).join(' '):'-----',gs);
  }
  const p=state.fmcPageInputs?.position;
  const fmc=p?.quality==='VALID'&&irsPolicy?.validPosition({lat:p.latitudeDeg,lon:p.longitudeDeg})?fmt({lat:p.latitudeDeg,lon:p.longitudeDeg}).join(' '):'-----';
  paint(0,'FMC POS','GS');paint(1,fmc,'-----');
  drawIrs('L',2);drawIrs('R',4);
  paint(6,'GPS L','');paint(7,'-----','');
  paint(8,'GPS R','');paint(9,'-----','');
  paint(10,'RADIO','');paint(11,'-----','');
 }
}
// CDU scratchpad indications follow the actual L/R IRS core faults.
// The CDU artwork is not touched; preserve unrelated FMC crew messages.
let irsOwnedMessage='';
const IRS_MESSAGES=new Set(['IRS MOTION','ENTER IRS POS','VERIFY POSITION']);
function syncIrsAlerts(snapshot){
 const units=[snapshot?.units?.L,snapshot?.units?.R].filter(Boolean);
 const find=code=>units.find(u=>u.alignStatusCode===code);
 const desired=find(3)?'IRS MOTION':
   (find(4)||find(8)||find(12))?'ENTER IRS POS':
   units.some(u=>u.cduMessage==='VERIFY POSITION')?'VERIFY POSITION':null;
 if(desired){
  if(state.message&&state.message!==irsOwnedMessage&&!IRS_MESSAGES.has(state.message))return false;
  if(state.message===desired){irsOwnedMessage=desired;return false;}
  state.message=desired;irsOwnedMessage=desired;return true;
 }
 if(irsOwnedMessage&&state.message===irsOwnedMessage){
  state.message='';irsOwnedMessage='';return true;
 }
 irsOwnedMessage='';return false;
}
update=function(){syncPosInitEvidence();syncEnteredPosition();originalUpdate();patchPositionPages();};
const posUtc=window.B737CDUPosInitUtcV1;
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
 syncPosUtc();
send=function(key){
 const normalized=String(key).replace(/^CDU_(?:CAPT|FO)_/,'');
 if(state.page==='POS_INIT'&&normalized==='LSK_R4'){
  try{
   if(!state.scratch){syncEnteredPosition();if(state.active.IRS_POS)state.scratch=state.active.IRS_POS;else state.message=state.irsPositionRequired?'ENTER IRS POS':'KEY INACTIVE';update();return;}
   const input=inputFormat(state.scratch);
   const t=parentIRS();if(!t)throw Error('IRS TRAINER NOT READY');
   const result=t.setFmcPosition(input);
   const raw=t.getCoreState?.();
   const accepted=(result?.sides??[]).some(id=>irsPolicy?.crewEntry(raw?.units?.[id])&&raw.units[id].entrySource==='FMC');
   if(!result?.ok||!accepted)throw Error('ENTER IRS POS');
   // LSK 4R commits without CDU EXEC; the accepted entry belongs to the IRU.
   state.scratch='';state.message='';
  }catch(e){state.message=String(e.message||e).slice(0,32);}
  update();return;
 }
 return original(key);
};
const previousRender=parentIRS()?.getState?.();
let lastSig='';
setInterval(()=>{
 const t=parentIRS(),data=t?.getState?.();if(!data)return;
 const alertChanged=syncIrsAlerts(data);
 if(['POS_REF','POS_INIT'].includes(state.page)){
  const signature=JSON.stringify({L:data.units.L,R:data.units.R,last:data.lastCDUSource});
  if(signature!==lastSig){lastSig=signature;if(state.page==='POS_INIT'&&(syncPosInitEvidence()||syncEnteredPosition()))update();else patchPositionPages();}
 }
 if(alertChanged)update();
},1100);
try{parent.addEventListener('b737:flight-location-reference',()=>{
 if(state.page==='POS_REF')patchPositionPages();
});}catch(_){/* CDU iframe on a different origin cannot read the parent */ }
window.B737CDUIRSAdapterV1=Object.freeze({inputFormat,patchPositionPages,syncIrsAlerts,syncPosInitEvidence,syncEnteredPosition});
})();
