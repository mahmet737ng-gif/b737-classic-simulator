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
