/* Hooks verified against main 3e823cd; no generic click sound, no changes to guard runtime. */
(function(w){'use strict';
 const doc=w.document, base=new URL('./',doc.currentScript.src), AC=w.AudioContext||w.webkitAudioContext;
 if(!AC||!w.B737NonPropulsionPlayerV1){doc.documentElement.dataset.nonpropulsionAudio='unsupported';return;}
 const context=new AC(),abort=new AbortController(),player=w.B737NonPropulsionPlayerV1.create({context,fetcher:u=>w.fetch(u,{signal:abort.signal}),base});
 const status={error:null,prepared:false};let manifest=[];
 const live=()=>!doc.getElementById('unifiedWelcome')||doc.getElementById('unifiedWelcome').hidden;
 const usable=()=>live()&&status.prepared&&!status.error&&context.state==='running';
 const timeout=w.setTimeout(()=>{if(!status.prepared){status.error='Audio preload timed out';abort.abort();doc.documentElement.dataset.nonpropulsionAudio='failed';}},20000);
 const preload=w.fetch(new URL('manifest.json',base),{signal:abort.signal}).then(r=>{if(!r.ok)throw Error('audio manifest '+r.status);return r.json();}).then(m=>{manifest=m.assets;return player.prepare(manifest);}).then(ok=>{if(status.error)return false;status.prepared=ok;if(!ok)status.error='Audio bank incomplete';doc.documentElement.dataset.nonpropulsionAudio=ok?'ready':'failed';return ok;}).catch(e=>{status.error=String(e);doc.documentElement.dataset.nonpropulsionAudio='failed';return false;}).finally(()=>w.clearTimeout(timeout));
 function unlock(){if(context.state==='suspended')context.resume().catch(e=>{console.warn('Audio unlock will retry on next pilot gesture',e);});}
 const play=(id,gain)=>usable()&&player.play(id,{gain:gain??.44});
 const loop=(id,key,gain)=>usable()&&player.loop(id,key,gain);
 const on=(event,fn)=>w.addEventListener(event,e=>fn(e.detail||{},e));
 const skip=d=>d.crewReplay===true||d.visualOnly===true||d.initial===true||/PRESET|SCENARIO|INITIAL|RESET|SYNC|RESTORE|AIRCRAFT_GENERAL_STATE|EXTERNAL|CREW_REPLAY/i.test(String(d.source||'')+' '+String(d.reason||'')+' '+String(d.method||''));
 const guards=new Map();const seen=new WeakSet();
 function guard(d){if(skip(d)||!d.id)return;const now={closed:d.closed,value:d.value};const prev=guards.get(d.id);guards.set(d.id,now);
  if(prev&&prev.closed===now.closed&&prev.value===now.value)return;
  const action=String(d.action||'').toLowerCase();if(action==='open'||(prev?.closed===true&&now.closed===false))play('guard_open');else if(action==='close'||(prev?.closed===false&&now.closed===true))play('guard_close');else if(d.previousValue!=null&&d.previousValue!==d.value)play('guarded_switch');}
 on('b737:guard-changed',guard);
 function toggle(d){if(skip(d))return;const id=String(d.id||d.control||'').toLowerCase();if(!id)return;const val=d.value??d.position??d.next??d.state;if(val===undefined)return;
  if(d.previous!==undefined&&d.previous===val)return;
  if(/fuel.*pump|pump.*fuel/.test(id))play('fuel_pump_switch');else if(/landing.*light|land.*light/.test(id))play('landing_light_switch');else play(/^(off|false|0)$/i.test(String(val))?'switch_off':'switch_on');}
 // The overhead owner publishes accepted events; parent postMessage is deliberately not replayed for a second sound.
 function bindFrame(frame){let cw;try{cw=frame.contentWindow;if(!cw||seen.has(cw.document))return;seen.add(cw.document);cw.document.addEventListener('pointerdown',unlock,true);cw.document.addEventListener('keydown',unlock,true);
  cw.addEventListener('b737:switch-change',e=>toggle(e.detail||{}));cw.addEventListener('b737:rotary-change',e=>{if(!skip(e.detail||{}))play('rotary');});
  // owner18 guard sends a mirrored parent event; do not bind it again in the child.
 }catch{}}
 function scan(){for(const f of doc.querySelectorAll('iframe')){if(!f.dataset.nonpropulsionAudioBound){f.dataset.nonpropulsionAudioBound='1';f.addEventListener('load',()=>bindFrame(f));}bindFrame(f);}}
 doc.addEventListener('pointerdown',unlock,true);doc.addEventListener('keydown',unlock,true);
 on('b737:cockpit-mounted',scan);if(doc.readyState==='loading')doc.addEventListener('DOMContentLoaded',scan,{once:true});else scan();
 const mo=new MutationObserver(records=>{if(records.some(r=>[...r.addedNodes].some(n=>n.nodeType===1&&(n.tagName==='IFRAME'||n.querySelector?.('iframe')))))scan();});mo.observe(doc.documentElement,{childList:true,subtree:true});
 on('b737:mcp-value-change',d=>{if(!skip(d)&&d.previous!==d.value)play('mcp_knob',.32);});
 on('b737:mcp-button-request',d=>{if(!skip(d))play('button');});
 on('b737:unified-vhf-frequency',d=>{if(d.part!=='external'&&Number.isFinite(d.direction)&&d.direction!==0)play('radio_knob',.35);});
 on('b737:sixpack-recall',d=>{if(!skip(d))play('recall');});
 on('b737:landing-gear-command',d=>{if(!skip(d))play('switch_on');});
 on('b737:landing-gear-indications',d=>{if(d.transit===true)loop('gear_travel','gear_travel',.24);else if(d.transit===false)player.stop('gear_travel');});
 let actualFlap=null,flapMotorTimer=0;on('b737:trailing-flaps',d=>{if(!Number.isFinite(d.position))return;if(actualFlap!==null&&Math.abs(d.position-actualFlap)>.0001&&!skip(d)){loop('flap_motor','flap_motor',.22);w.clearTimeout(flapMotorTimer);flapMotorTimer=w.setTimeout(()=>player.stop('flap_motor'),300);}actualFlap=d.position;});
 const tcasMap={'TRAFFIC TRAFFIC':'tcas_traffic','CLIMB CLIMB':'tcas_climb','DESCEND DESCEND':'tcas_descend','CLEAR OF CONFLICT':'tcas_clear'};
 function tcasClip(text){return tcasMap[String(text||'').toUpperCase().replace(/[^A-Z ]/g,' ').replace(/ +/g,' ').trim()]||null;}
 function cb(action){if(action==='PULL')return play('cb_pull');if(action==='PUSH')return play('cb_reset');return false;}
 function tcas(text){const id=tcasClip(text);if(!id||!player.has(id))return false;return play(id,.78);}
 on('b737:mcp-hardware-change',d=>{if(skip(d)||d.value===d.previous)return;const id=String(d.id||'');if(/(^|[-_])AT($|[-_])|AT_ARM/i.test(id))play('at_switch');else if(/FD/i.test(id))play('fd_switch');else if(d.kind==='wheel')play('mcp_knob',.32);else if(d.kind==='push')play('button');else if(d.kind!=='button')toggle(d);});
 let flap=0;on('b737:flap-ready',d=>{if(Number.isFinite(d.position))flap=d.position;});
 on('b737:flap-lever-command',d=>{if(!Number.isFinite(d.detent))return;if(!skip(d)&&d.detent!==flap)play(d.detent>flap?'flap_down':'flap_up');flap=d.detent;});
 on('b737:flap-lever-settled',d=>{if(!skip(d))play('flap_snap');});
 on('b737:parking-brake-state',d=>{if(!skip(d)&&d.source==='COCKPIT_LEVER'&&typeof d.engaged==='boolean')play(d.engaged?'park_set':'park_release');});
 let trimTimer=0,trimSource=null;function trimEnd(){if(!trimSource)return;player.stop('trim');play(trimSource==='MAIN_ELECTRIC'?'trim_fast_stop':'trim_stop',.35);trimSource=null;}
 on('b737:stabilizer-trim-position',d=>{if(skip(d)||!['MAIN_ELECTRIC','AUTOPILOT','MANUAL'].includes(d.source))return;trimSource=d.source;loop(d.source==='MAIN_ELECTRIC'?'trim_fast':'trim_slow','trim',.32);w.clearTimeout(trimTimer);trimTimer=w.setTimeout(trimEnd,110);});
 on('b737:nonpropulsion-trim-stop',()=>{w.clearTimeout(trimTimer);trimEnd();});
 // The remaining sources require an explicit confirmed state-owner connection. No invented sensor thresholds.
 const contractActive=new Set();
 function activateContract(ids){const list=manifest.filter(a=>a.owner==='contract'&&ids.includes(a.id));return player.prepare(list,['contract']).then(()=>{for(const a of list)contractActive.add(a.id);return list.map(a=>a.id);});}
 function command(d){if(skip(d)||!contractActive.has(d.id))return false;const a=manifest.find(x=>x.id===d.id);if(!a)return false;if(a.mode==='loop'){if(d.active===false)return player.stop(d.id);if(d.active===true)return loop(d.id,d.id,d.gain??.25);return false;}return d.confirmed===true?play(d.id,d.gain):false;}
 on('b737:nonpropulsion-audio',command);
 w.addEventListener('pagehide',()=>{abort.abort();mo.disconnect();player.stopAll();context.close().catch(()=>{});});
 w.B737NonPropulsionAudioV1=Object.freeze({preload,unlock,ready:()=>status.prepared&&!status.error&&player.ready(),failed:()=>!!status.error,armed:()=>context.state==='running',activateContract,command,tcas,cb,diagnostics:()=>({...player.diagnostics(),...status,contractActive:[...contractActive]})});
})(window);
