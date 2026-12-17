/* One shared FMC dataset, with separate CDU display/input state. Unified only. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.B737CduSession=api;})(typeof window==='undefined'?globalThis:window,function(){
 'use strict';
 const keys=Object.freeze(['active','pending','stagedRoute','routeActivated','routeActivationArmed','routeRevision','navFixEvidence','activeNavFixEvidence','verifiedAirwayEntries','verifiedToEntries','navdbActive','navdbPending','navdbStage','stage5Pending','stage5Committed','stage5AwaitingExec','stage6BasePlanId','stage6Selections','stage6PendingPlan','stage6AwaitingExec','fmcNavDataBanks']);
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
   peers.set(seat,peer);deliver(peer);notify();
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
  return Object.freeze({attach,snapshot:()=>copy(shared||{}),revision:()=>revision,subscribe(fn){
    if(typeof fn!=='function')throw Error('SUBSCRIBER_REQUIRED');
    subscribers.add(fn);fn(copy(shared||{}));return ()=>subscribers.delete(fn);
   }});
 }
 return Object.freeze({create,extract,apply,keys});
});
