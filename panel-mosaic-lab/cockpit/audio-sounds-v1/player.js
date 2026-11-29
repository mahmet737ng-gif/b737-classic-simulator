/* Non-propulsion audio only. No engine/APU API, gain, source or asset changes. */
(function(root){'use strict';
 const api={create};if(typeof module==='object'&&module.exports)module.exports=api;
 if(root.document)root.B737NonPropulsionPlayerV1=api;
 function create({context,fetcher,base,clock=()=>performance.now()}){
  const buffers=new Map(),assets=new Map(),loops=new Map(),pending=new Map();
  const stats={played:0,dropped:0,failed:[],maxDispatchMs:0};let ready=false;
  function load(asset){if(buffers.has(asset.id))return Promise.resolve();if(pending.has(asset.id))return pending.get(asset.id);
   const job=(async()=>{const r=await fetcher(new URL(asset.file,base).href);if(!r.ok)throw Error(asset.id+' HTTP '+r.status);const b=await context.decodeAudioData(await r.arrayBuffer());buffers.set(asset.id,b);})().catch(e=>{stats.failed.push(String(e));throw e;}).finally(()=>pending.delete(asset.id));pending.set(asset.id,job);return job;}
  async function prepare(list,owners=['adapter']){for(const a of list)assets.set(a.id,a);const selected=list.filter(a=>owners.includes(a.owner));for(let i=0;i<selected.length;i+=5)await Promise.all(selected.slice(i,i+5).map(load));ready=[...assets.values()].filter(a=>a.owner==='adapter').every(a=>buffers.has(a.id));return ready;}
  const master=context.createGain();master.gain.value=.70;master.connect(context.destination);
  function start(id,{loop=false,gain=.40,key=id}={}){const t=clock(),buffer=buffers.get(id);if(!buffer||context.state!=='running'){stats.dropped++;return false;}if(loop&&loops.get(key)?.id===id)return true;if(loop)stop(key);
   const node=context.createBufferSource(),amp=context.createGain();node.buffer=buffer;node.loop=loop;amp.gain.value=Math.min(1,Math.max(0,gain));node.connect(amp);amp.connect(master);const handle={id,node,amp};if(loop)loops.set(key,handle);
   node.onended=()=>{try{node.disconnect();amp.disconnect();}catch{}if(loops.get(key)===handle)loops.delete(key);};node.start(0);stats.played++;stats.maxDispatchMs=Math.max(stats.maxDispatchMs,clock()-t);return true;}
  function stop(key){const h=loops.get(key);if(!h)return false;loops.delete(key);try{const t=context.currentTime;h.amp.gain.cancelScheduledValues(t);h.amp.gain.setValueAtTime(h.amp.gain.value,t);h.amp.gain.linearRampToValueAtTime(0,t+.008);h.node.stop(t+.008);}catch{}return true;}
  function stopAll(){for(const key of [...loops.keys()])stop(key);}
  return Object.freeze({prepare,play:(id,opts)=>start(id,opts),loop:(id,key,gain)=>start(id,{loop:true,key,gain}),stop,stopAll,ready:()=>ready,has:id=>buffers.has(id),diagnostics:()=>({...stats,failed:[...stats.failed],decoded:buffers.size,loops:[...loops.keys()],context:context.state,ready})});
 }
})(globalThis);
