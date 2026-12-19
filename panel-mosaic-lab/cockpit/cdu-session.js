/* One shared FMC dataset, with separate CDU display/input state. Unified only. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.B737CduSession=api;})(typeof window==='undefined'?globalThis:window,function(){
 'use strict';
 const keys=Object.freeze(['active','pending','stagedRoute','routeActivated','routeActivationArmed','routeRevision','navFixEvidence','activeNavFixEvidence','verifiedAirwayEntries','verifiedToEntries','activeVerifiedAirwayEntries','activeVerifiedToEntries','navdbActive','navdbPending','navdbStage','stage5Pending','stage5Committed','stage5AwaitingExec','stage6BasePlanId','stage6Selections','stage6PendingPlan','stage6AwaitingExec','fmcNavDataBanks','fixInfo','lastHoldExit','originResetRevision','softwareException','userNav','posShiftDraft','posShiftApplied']);
 const copy=value=>JSON.parse(JSON.stringify(value));
 function extract(state){const shared={};for(const key of keys)if(Object.hasOwn(state,key))shared[key]=copy(state[key]);return shared;}
 function apply(state,shared){for(const key of keys){if(Object.hasOwn(shared,key))state[key]=copy(shared[key]);else delete state[key];}}
 function create(){
  const peers=new Map(),subscribers=new Set(),baselines=new WeakMap();let shared=null,revision=0,delivering=false;
  const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  function notify(){const value=copy(shared||{});for(const fn of [...subscribers])try{fn(value)}catch(_){/* Subscriber isolation */}}
  function deliver(peer){baselines.set(peer,copy(shared));peer.write(copy(shared));peer.refresh();}
  function attach(seat,peer){
   if(!['CAPT','FO'].includes(seat)||!peer||!['read','write','refresh'].every(k=>typeof peer[k]==='function'))throw Error('Invalid CDU session peer');
   if(shared===null)shared=extract(peer.read());
   peers.set(seat,peer);delivering=true;try{deliver(peer);}finally{delivering=false;}notify();
   return Object.freeze({
    publish(){
     if(peers.get(seat)!==peer||delivering)return;
     const local=extract(peer.read()),base=baselines.get(peer)||{},next=copy(shared);
     // Only changed domains may be submitted; a stale untouched domain cannot replace central state.
     for(const key of keys){
      if(equal(local[key],base[key]))continue;
      if(!equal(base[key],shared[key])&&!equal(local[key],shared[key])){
       // Conflicting transaction: resync instead of silently overwriting another seat.
       delivering=true;try{deliver(peer);}finally{delivering=false;}return;
      }
      if(Object.hasOwn(local,key))next[key]=copy(local[key]);else delete next[key];
     }
     if(equal(next,shared))return;
     shared=next;revision++;baselines.set(peer,copy(shared));
     delivering=true;try{for(const [other,p]of peers)if(other!==seat)deliver(p);}finally{delivering=false;}
     notify();
    },
    snapshot:()=>copy(shared),
    revision:()=>revision
   });
  }
  function completeHold(event){
   const k=event?.key;if(delivering||!/^HOLD_(?:[1-5]|PUB_[A-F0-9]{8})$/.test(k||'')||!shared?.routeActivated||typeof event.expected!=='string'||shared.active?.[k]!==event.expected)return false;
   let h;try{h=JSON.parse(event.expected);}catch(_){return false;}if(h.exit!==true||h.ident!==event.ident)return false;
   if(k.startsWith('HOLD_PUB_'))shared.active[k]=JSON.stringify({deleted:true});else delete shared.active[k];
   if(shared.pending)delete shared.pending[k];if(shared.stagedRoute)delete shared.stagedRoute[k];shared.routeRevision=(shared.routeRevision||0)+1;
   shared.lastHoldExit={key:k,ident:event.ident,revision:shared.routeRevision};revision++;
   delivering=true;try{for(const peer of peers.values())deliver(peer);}finally{delivering=false;}notify();return true;
  }
  function completeRta(event){
   const a=shared?.active,p=shared?.pending;
   if(delivering||!shared?.routeActivated||!a||!event?.wpt||!event?.time||a.RTA_WPT!==event.wpt||a.RTA_TIME!==event.time||a.ORIGIN!==event.origin||a.DEST!==event.dest||
    shared.routeRevision!==event.routeRevision||(globalThis.B737AvionicsFmcComputerV1?.planKey&&globalThis.B737AvionicsFmcComputerV1.planKey(shared)!==event.planKey))return false;
   a.RTA_PRIOR_WPT=a.RTA_WPT;a.RTA_PRIOR_TIME=a.RTA_TIME;delete a.RTA_WPT;delete a.RTA_TIME;
   if(p?.RTA_WPT===event.wpt){delete p.RTA_WPT;delete p.RTA_TIME;}
   if(p&&!Object.hasOwn(p,'RTA_WPT'))delete p.RTA_TIME;
   revision++;
   delivering=true;try{for(const peer of peers.values())deliver(peer);}finally{delivering=false;}
   notify();return true;
  }
  function reportSoftwareException(event){
   if(delivering||!shared)return false;
   const next=copy(shared);
   const sg=globalThis.B737CduSgRouteV1,ref=event?.kind==='MOD'?sg?.snapshot?.():null;
   const navModification=typeof sg?.erase==='function'&&!!ref?.modified&&ref.connected===true&&
    (ref.activeContext?.origin??ref.origin??'')===(next.active?.ORIGIN??'')&&
    (ref.activeContext?.destination??ref.destination)===next.active?.DEST;
   if(globalThis.B737FmcSoftwareExceptionV1?.apply(next,{...event,navModification})!==true)return false;
   shared=next;revision++;
   if(navModification)sg.erase();
   delivering=true;try{for(const peer of peers.values())deliver(peer);}finally{delivering=false;}
   notify();return true;
  }
  return Object.freeze({attach,completeHold,completeRta,reportSoftwareException,snapshot:()=>copy(shared||{}),revision:()=>revision,subscribe(fn){
    if(typeof fn!=='function')throw Error('SUBSCRIBER_REQUIRED');
    subscribers.add(fn);fn(copy(shared||{}));return ()=>subscribers.delete(fn);
   }});
 }
 return Object.freeze({create,extract,apply,keys});
});
