/* Unified B737 Classic avionics data network v1 — independent source ownership.
 * Signal exchange / evidence only. Not certified ARINC wiring; never commands actuators.
 * One producer per topic, many read-only consumers, monotonic revisions, TTL and trace.
 */
(function(root,factory){'use strict';const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;if(root)root.B737AvionicsDataNetworkV1=api;})(typeof globalThis!=='undefined'?globalThis:null,function(){
 'use strict';
 const CATALOG=Object.freeze({
  'electrical.buses':{owner:'ELECTRICAL',ttl:1500},
  'electrical.fmcFeeds':{owner:'FMC_FEEDS',ttl:1500},
  'irs.left':{owner:'IRS',ttl:2000},'irs.right':{owner:'IRS',ttl:2000},
  'airdata.adc1':{owner:'ADC',ttl:2000},'airdata.adc2':{owner:'ADC',ttl:2000},
  'navigation.gps1':{owner:'GPS',ttl:3000},'navigation.gps2':{owner:'GPS',ttl:3000},
  'navigation.vor1':{owner:'VHF_NAV',ttl:4000},'navigation.vor2':{owner:'VHF_NAV',ttl:4000},
  'navigation.adf1':{owner:'ADF',ttl:4000},'navigation.adf2':{owner:'ADF',ttl:4000},
  'navigation.dme1':{owner:'DME',ttl:4000},'navigation.dme2':{owner:'DME',ttl:4000},
  'fuel.quantity':{owner:'FUEL',ttl:3000},'fuel.pumps':{owner:'FUEL',ttl:2000},
  'flightcontext.state':{owner:'FLIGHT_CONTEXT',ttl:2000},
  'apu.state':{owner:'APU',ttl:2000},
  'hydraulics.state':{owner:'HYDRAULICS',ttl:3000},
  'propulsion.engine1':{owner:'ENGINE',ttl:2000},'propulsion.engine2':{owner:'ENGINE',ttl:2000},
  'pneumatics.state':{owner:'PNEUMATICS',ttl:3000},
  'antiice.state':{owner:'ANTIICE',ttl:3000},
  'aircraft.airground':{owner:'AIRGROUND',ttl:2000},
  'environment.tat':{owner:'TAT',ttl:3000},
  'clock.utc':{owner:'CLOCK',ttl:2500},
  'crew.flightplan':{owner:'CDU',ttl:60000},
  'aircraft.profile':{owner:'PROFILE',ttl:60000},
  'mcp.state':{owner:'MCP',ttl:2000},
  'afds.state':{owner:'AFDS',ttl:2000},
  'autothrottle.state':{owner:'AUTOTHROTTLE',ttl:2000},
  'navigation.database':{owner:'NAVDB',ttl:86400000},
  'performance.database':{owner:'PERFDB',ttl:86400000},
  'navigation.ils1':{owner:'ILS',ttl:2000},'navigation.ils2':{owner:'ILS',ttl:2000},
  'airdata.radioAltitude1':{owner:'RADIO_ALTIMETER',ttl:2000},'airdata.radioAltitude2':{owner:'RADIO_ALTIMETER',ttl:2000},
  'afds.director1':{owner:'FCC',ttl:1500},'afds.director2':{owner:'FCC',ttl:1500},
  'fmc.guidance':{owner:'FCC',ttl:2000},
  'datalink.acars':{owner:'ACARS',ttl:60000},
  'cb.observations':{owner:'CB',ttl:3000},
  'fmc.computed':{owner:'FMC',ttl:2000}
 });
 const QUALITIES=Object.freeze(['VALID','UNKNOWN','INVALID']);
 const ORIGINS=Object.freeze(['LIVE_SYSTEM','SIMULATOR_TELEMETRY','TRAINING_SCENARIO','CREW_ENTRY','REFERENCE_DATABASE','UNVERIFIED']);
 const copy=v=>v===undefined?undefined:JSON.parse(JSON.stringify(v));
 const isObject=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
 const number=(x,min,max)=>typeof x==='number'&&Number.isFinite(x)&&x>=min&&x<=max;
 function validate(topic,value){
  if(!isObject(value))throw Error('SIGNAL_PAYLOAD_MUST_BE_OBJECT_'+topic);
  const n=(key,lo,hi)=>{if(value[key]!==undefined&&value[key]!==null&&!number(value[key],lo,hi))throw Error('SIGNAL_RANGE_'+topic+'.'+key)};
  if(/^airdata\.adc/.test(topic)){n('pressureAltitudeFt',-2000,70000);n('casKt',0,600);n('tasKt',0,850);n('mach',0,1.5);n('tatC',-100,100);n('satC',-100,80);}
  if(/^navigation\.gps|^irs\./.test(topic)){n('lat',-90,90);n('lon',-180,180);n('gsKt',0,850);n('trackDeg',0,360);}
  if(/^navigation\.ils/.test(topic)){n('localizerDots',-10,10);n('glideslopeDots',-10,10);n('tunedFrequencyMHz',108.1,111.95);}
  if(/^airdata\.radioAltitude/.test(topic))n('heightFt',-20,5000);
  if(/^afds\.director/.test(topic)){n('pitchDeg',-90,90);n('rollDeg',-180,180);}
  if(/^navigation\.dme/.test(topic))n('distanceNm',0,500);
  if(/^navigation\.(vor|adf)/.test(topic))n('bearingDeg',0,360);
  if(/^navigation\.adf/.test(topic)&&value.bearingReference!==undefined&&
     !['TRUE','MAGNETIC','RELATIVE'].includes(value.bearingReference))throw Error('SIGNAL_ADF_REFERENCE_'+topic);
  if(topic==='fuel.quantity'){n('totalKg',0,50000);n('totalLb',0,110000);}
  if(/^propulsion\.engine/.test(topic)){n('n1Percent',0,125);n('n2Percent',0,125);n('egtC',-100,1200);n('fuelFlowKgHr',0,10000);}
  if(topic==='environment.tat')n('tatC',-100,100);
 }
 function createNetwork({now=()=>Date.now(),onError=null}={}){
  const state=new Map(),owners=new Set(),listeners=new Map(),trace=[],errors=[];
  let revision=0;
  function error(item){errors.push(item);if(errors.length>32)errors.shift();if(typeof onError==='function')onError(item);}
  function expired(topic,stored,stamp){
   return stored.quality==='VALID'&&stamp-stored.receivedAtMs>CATALOG[topic].ttl;
  }
  function read(topic){
   if(!Object.hasOwn(CATALOG,topic))throw Error('UNKNOWN_TOPIC_'+topic);
   const stored=state.get(topic);
   if(!stored)return {topic,owner:CATALOG[topic].owner,quality:'UNKNOWN',origin:'UNVERIFIED',value:null,revision:0,receivedAtMs:null,reason:'NO_SOURCE_CONNECTED'};
   const stale=expired(topic,stored,now());
   // The fingerprint contains the entire payload again as JSON; keep it
   // internal rather than copying and dropping it on every signal read.
   return {topic,owner:stored.owner,quality:stale?'STALE':stored.quality,
    origin:stored.origin,value:copy(stored.value),revision:stored.revision,
    receivedAtMs:stored.receivedAtMs,reason:stale?'TIME_TO_LIVE_EXCEEDED':copy(stored.reason)};
  }
  // Opt-in immutable view for hot in-process observers. Keep read() and
  // subscriptions copy-on-read for legacy mutable callers.
  function freezeView(value){
   if(value&&typeof value==='object'&&!Object.isFrozen(value)){
    for(const child of Object.values(value))freezeView(child);
    Object.freeze(value);
   }
   return value;
  }
  const unseenViews=new Map();
  function viewAt(topic,stamp){
   if(!Object.hasOwn(CATALOG,topic))throw Error('UNKNOWN_TOPIC_'+topic);
   const item=state.get(topic);
   if(!item){
    if(!unseenViews.has(topic))unseenViews.set(topic,Object.freeze(read(topic)));
    return unseenViews.get(topic);
   }
   if(!item.viewReady){
    item.viewValue=freezeView(copy(item.value));item.viewReason=freezeView(copy(item.reason));
    item.viewReady=true;
   }
   const stale=expired(topic,item,stamp),quality=stale?'STALE':item.quality;
   if(item.view?.quality===quality&&item.view.receivedAtMs===item.receivedAtMs)return item.view;
   item.view=Object.freeze({topic,owner:item.owner,quality,origin:item.origin,
    value:item.viewValue,revision:item.revision,receivedAtMs:item.receivedAtMs,
    reason:stale?'TIME_TO_LIVE_EXCEEDED':item.viewReason});
   return item.view;
  }
  function readView(topic){return viewAt(topic,now());}
  // Preserve the shipping immutable full-view API for cockpit consumers
  // that display the complete bus, with the same references per revision.
  function displaySnapshot(){
   const stamp=now(),out={};
   for(const topic of Object.keys(CATALOG))out[topic]=viewAt(topic,stamp);
   return Object.freeze(out);
  }
  function producer(owner){
   if(!/^[A-Z][A-Z_0-9]{1,32}$/.test(owner))throw Error('INVALID_OWNER');
   if(owners.has(owner))throw Error('DUPLICATE_OWNER_'+owner);
   const topics=Object.keys(CATALOG).filter(k=>CATALOG[k].owner===owner);
   if(!topics.length)throw Error('UNREGISTERED_OWNER_'+owner);
   owners.add(owner);
   return Object.freeze({owner,topics:[...topics],publish(topic,value,{quality='VALID',origin='LIVE_SYSTEM',reason=null}={}){
    if(!topics.includes(topic))throw Error('TOPIC_NOT_OWNED_'+owner+':'+topic);
    if(!QUALITIES.includes(quality)||!ORIGINS.includes(origin))throw Error('INVALID_SIGNAL_METADATA');
    if(quality==='VALID'&&origin==='UNVERIFIED')throw Error('UNVERIFIED_CANNOT_BE_VALID');
    if(quality==='VALID')validate(topic,value);
    else if(value!==null&&value!==undefined)validate(topic,value);
    const old=state.get(topic);
    const fingerprint=JSON.stringify([quality,origin,value??null,reason]);
    const stamp=now();
    if(!Number.isFinite(stamp)||stamp<0)throw Error('INVALID_CLOCK');
    // An air-data sample that becomes valid again after expiry must
    // notify the subscribed instruments, even if its IAS is unchanged.
    // Keep deduplication for healthy same-value heartbeats.
    const reacquiredAdc=old&&(topic==='airdata.adc1'||topic==='airdata.adc2')&&expired(topic,old,stamp);
    if(old&&old.fingerprint===fingerprint&&!reacquiredAdc){
     old.receivedAtMs=stamp;
     return read(topic);
    }
    revision++;
    // Parse the normalized, already encoded DTO only for a new revision.
    // Same-value heartbeats need neither a round-trip copy nor emit.
    const normalized=JSON.parse(fingerprint);
    const next={topic,owner,quality,origin,value:normalized[2],revision,receivedAtMs:stamp,reason:normalized[3],fingerprint};
    state.set(topic,next);
    const record=read(topic);
    trace.push({topic,owner,quality,revision,receivedAtMs:stamp});
    if(trace.length>256)trace.shift();
    for(const key of [topic,'*'])for(const listener of [...(listeners.get(key)||[])])try{listener(copy(record));}catch(e){error({topic,consumerError:String(e?.message||e),revision});}
    return record;
   }});
  }
  function subscribe(topic,fn,{replay=true}={}){
   if(topic!=='*'&&!Object.hasOwn(CATALOG,topic))throw Error('UNKNOWN_TOPIC_'+topic);
   if(typeof fn!=='function')throw Error('SUBSCRIBER_REQUIRED');
   if(!listeners.has(topic))listeners.set(topic,new Set());
   listeners.get(topic).add(fn);
   if(replay){const snapshot=topic==='*'?Object.keys(CATALOG).map(read):[read(topic)];
    for(const item of snapshot)try{fn(copy(item));}catch(e){error({topic,consumerError:String(e?.message||e),revision});}}
   return ()=>listeners.get(topic)?.delete(fn);
  }
  function snapshot(){return Object.fromEntries(Object.keys(CATALOG).map(topic=>[topic,read(topic)]));}
  function audit(){
   let valid=0,stale=0;
   const invalid=[],unavailable=[],topics=Object.keys(CATALOG),stamp=now();
   for(const topic of topics){
    const sample=state.get(topic);
    if(!sample||sample.quality==='UNKNOWN')unavailable.push(topic);
    else if(expired(topic,sample,stamp))stale++;
    else if(sample.quality==='VALID')valid++;
    else if(sample.quality==='INVALID')invalid.push(topic);
   }
   return {schema:'B737_AVIONICS_NETWORK_V1',revision,totalTopics:topics.length,
    valid,stale,unavailable,invalid,owners:[...owners],errors:copy(errors),trace:copy(trace)};
  }
  return Object.freeze({producer,read,readView,subscribe,snapshot,displaySnapshot,audit,topics:()=>Object.keys(CATALOG),getRevision:()=>revision});
 }
 return Object.freeze({CATALOG,QUALITIES,ORIGINS,createNetwork});
});
