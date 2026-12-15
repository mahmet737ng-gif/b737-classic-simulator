'use strict';
(function(win,doc){
 const protocol='B737-P2P-3',build=win.B737StandaloneRelease?.peerBuild||'local-p2p-v3',uid=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
 // Compress SDP locally; no signaling server or external QR service.
 const b64=bytes=>btoa(Array.from(bytes,b=>String.fromCharCode(b)).join('')).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
 const un64=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
 const pack=async value=>{
  const plain=new TextEncoder().encode(JSON.stringify(value));
  if(typeof CompressionStream==='function'){
   try{const stream=new Blob([plain]).stream().pipeThrough(new CompressionStream('deflate'));
    const bytes=new Uint8Array(await new Response(stream).arrayBuffer());
    if(bytes.length<plain.length)return 'U3Z.'+b64(bytes);
   }catch{}
  }
  return 'U3N.'+b64(plain);
 };
 const unpack=async input=>{
  const s=input.trim();if(s.length>150000)throw Error('Pairing code too large');
  if(!/^U3[ZN]\.[A-Za-z0-9_-]+$/.test(s)){
   return JSON.parse(decodeURIComponent(escape(atob(s))));
  }
  let bytes=un64(s.slice(4));
  if(s.startsWith('U3Z.')){
   if(typeof DecompressionStream!=='function')throw Error('Use an updated Chrome or Safari for compressed invitations');
   const reader=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate')).getReader();
   const chunks=[];let total=0;
   try{for(;;){const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>120000)throw Error('Decoded invitation too large');chunks.push(value);}}
   finally{await reader.cancel().catch(()=>{});}
   bytes=new Uint8Array(total);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.length;}
  }
  return JSON.parse(new TextDecoder().decode(bytes));
 };
 const config={iceServers:[{urls:'stun:stun.cloudflare.com:3478'},{urls:'stun:stun.l.google.com:19302'}]};
 // No TURN relay or third-party billing key is enabled. Never publish credentials.
 const MAX_PACKET=262144,CONTROL_LIMIT=524288,FLIGHT_LIMIT=65536,GRACE_MS=12000;
 let interrupted=false,disconnectTimer=null,statsTimer=null,metrics={controlSent:0,flightSent:0,flightDropped:0,interruptions:0,recoveries:0,bytesSent:0},selectedPair=null;
 let pc=null,control=null,telemetry=null,role=null,roomId=null,authority=null,feed=null,active=false,closed=false,serial=0,localClient=null,remoteClient=null,remoteHello=false,helloSent=false,localReady=false,remoteReady=false,feedOpened=false,flightSerial=0,generation=0,waiting=new Map(),backlog=[],rtt=null,started=false;
 const root=new URL('.',doc.baseURI);
 const signalBase=win.B737StandaloneRelease?.signalBase||'https://ata24-review-gateway-production.up.railway.app/api/p2p-signal/';
 let inviteId=null,hostKey=null,signalTimer=null,signalDeadline=0;
 const validInvite=v=>/^[A-Za-z0-9_-]{22}$/.test(v||'');
 async function signal(action,body){const res=await fetch(new URL(action,signalBase),{method:'POST',credentials:'omit',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(10000)});const result=await res.json();if(!res.ok)throw Error(result.error||'Signaling unavailable');return result;}
 function stopSignal(){clearTimeout(signalTimer);signalTimer=null;}
 function closeLobby(){if(largeQR.open)largeQR.close();if(dialog.open)dialog.close();}
 async function pollAnswer(){
  if(!inviteId||!hostKey||closed||active)return;
  if(Date.now()>signalDeadline){status('Invitation expired — leave/reset and create another.');return;}
  try{const result=await signal('poll',{id:inviteId,host:hostKey});if(result.answer){el('input').value=result.answer;await applyAnswer();void signal('close',{id:inviteId,host:hostKey}).catch(()=>{});return;}}
  catch(e){status('Automatic pairing: '+e.message+' — retrying');}
  if(!closed&&!active)signalTimer=setTimeout(pollAnswer,1500);
 }
 const dialog=doc.createElement('dialog');dialog.id='peerRoomDialog';
 dialog.style.cssText='width:min(740px,96vw);max-height:94vh;overflow:auto;background:#14202d;color:#e9f5ff;border:1px solid #5e7e99;border-radius:12px;padding:18px;box-sizing:border-box;font:14px system-ui';
 dialog.innerHTML='<h2 style="margin:0 0 8px">Private Room · P2P Direct</h2><p>Captain creates a room. FO scans the QR or opens the invitation link; the connection is automatic. Manual pairing is a fallback.</p><div style="display:flex;flex-wrap:wrap;gap:8px"><button data-p="host">1 · CREATE AS CAPTAIN</button><button data-p="join">2 · JOIN AS FO</button><button data-p="manual">MANUAL / OFFLINE SIGNALING</button></div><p><label>Received code<textarea data-p="input" rows="4" style="box-sizing:border-box;width:100%"></textarea></label></p><button data-p="answer">3 · CAPTAIN: APPLY ANSWER</button><p><label>Pairing code <span data-p="length"></span><textarea data-p="output" rows="2" readonly style="box-sizing:border-box;width:100%;font:12px monospace"></textarea></label></p><div data-p="qrbox" hidden style="background:#fff;color:#000;text-align:center;padding:12px;border-radius:8px;margin:10px 0"><div data-p="qr" style="display:flex;justify-content:center;overflow:auto"></div><p data-p="qrhint" style="margin:8px 0;color:#000;font-weight:600">Scan with the other device camera.</p><button data-p="expandqr" style="background:#111;color:#fff;padding:10px 18px;font:600 16px system-ui;border:0;border-radius:6px">LARGE QR / FULL SCREEN</button></div><button data-p="copy">COPY CODE</button> <button data-p="link">COPY PRIVATE LINK</button> <button data-p="showqr">SHOW QR</button> <button data-p="diag">DIAGNOSTICS</button><p role="status" data-p="status">Not connected. Start inside the cockpit on both devices.</p><pre data-p="stats" style="white-space:pre-wrap;overflow-wrap:anywhere"></pre><p><button data-p="close">CLOSE</button> <button data-p="leave">LEAVE / RESET</button></p><small>Captain and FO only. Direct-only; some networks cannot connect. Share private links only with your crew. Short interruptions pause the flight and recover if the same connection returns. If recovery fails, pair again.</small>';
 const el=k=>dialog.querySelector('[data-p="'+k+'"]'),status=s=>{el('status').textContent=s;};
 doc.body.append(dialog);
 function open(){if(!dialog.open)dialog.showModal();}
 doc.addEventListener('click',e=>{if(e.target.closest?.('[data-crew-open]')){e.preventDefault();e.stopImmediatePropagation();open();}},true);
 function wireEvent(name,value){
  if(name==='scenario'){const next=value.active?value.generation:0;if(next!==generation){generation=next;flightSerial=0;}}
  if(name==='flight'){if(value.generation!==generation||value.flightSerial<=flightSerial)return;flightSerial=value.flightSerial;}
  if(feedOpened){queueMicrotask(()=>feed.dispatchEvent(new MessageEvent(name,{data:JSON.stringify(value)})));}
  else{backlog.push([name,value]);if(backlog.length>1000)backlog.shift();}
 }
 function sendWire(packet,channel=control){
  if(channel?.readyState!=='open')throw Error('P2P channel not open');
  const raw=JSON.stringify(packet);
  if(raw.length>MAX_PACKET||channel.bufferedAmount>CONTROL_LIMIT)throw Error('P2P buffer limit');
  channel.send(raw);metrics.bytesSent+=new TextEncoder().encode(raw).length;
  if(channel===telemetry)metrics.flightSent++;else metrics.controlSent++;
 }
 function emit(name,value){
  wireEvent(name,value);
  if(name==='flight'){
   // Never put replaceable flight frames on the ordered control channel.
   // Losing one sample is preferable to delaying switches with stale data.
   if(!interrupted&&telemetry?.readyState==='open'&&telemetry.bufferedAmount<FLIGHT_LIMIT){
    try{sendWire({kind:'event',name,value},telemetry);}catch{metrics.flightDropped++;}
   }else metrics.flightDropped++;
  }else{
   // A command must never silently disappear after the authority has
   // accepted it. If the reliable transport cannot send, stop both seats.
   try{sendWire({kind:'event',name,value});}catch(error){fail('Reliable channel send failed — flight paused; pair again');throw error;}
  }
 }
 function fail(message){
  if(closed)return;closed=true;active=false;stopSignal();status(message);clearTimeout(disconnectTimer);clearInterval(statsTimer);
  for(const p of waiting.values()){clearTimeout(p.timer);p.reject(Error(message));}waiting.clear();
  try{pc?.close();}catch{}
  if(feed){feed.readyState=2;feed.dispatchEvent(new Event('error'));}
  win.B737UnifiedFlightScenarioV1?.pause?.(true);
 }
 async function sampleStats(){
  if(!pc||closed)return;
  try{
   const stats=await pc.getStats();let pair;
   stats.forEach(s=>{if(s.type==='transport'&&s.selectedCandidatePairId)pair=stats.get(s.selectedCandidatePairId);});
   if(!pair)stats.forEach(s=>{if(s.type==='candidate-pair'&&s.state==='succeeded'&&(s.nominated||s.selected))pair=s;});
   if(pair){rtt=Number.isFinite(pair.currentRoundTripTime)?Math.round(pair.currentRoundTripTime*1000):null;selectedPair={local:stats.get(pair.localCandidateId)?.candidateType||null,remote:stats.get(pair.remoteCandidateId)?.candidateType||null,protocol:stats.get(pair.localCandidateId)?.protocol||null};}
  }catch{}
 }
 function interruption(){
  if(!active||closed||interrupted)return;
  interrupted=true;metrics.interruptions++;status('Connection interrupted · flight paused · attempting recovery');
  if(feed){feed.readyState=0;feed.dispatchEvent(new Event('suspend'));}
  win.B737UnifiedFlightScenarioV1?.pause?.(true);
  disconnectTimer=setTimeout(()=>fail('Network recovery expired — pair again'),GRACE_MS);
 }
 function recovered(){
  if(!interrupted||closed||control?.readyState!=='open')return;
  clearTimeout(disconnectTimer);interrupted=false;metrics.recoveries++;
  status('Connection recovered · verify synchronization before resuming flight');
  if(feed){feed.readyState=1;feed.dispatchEvent(new Event('resume'));}
 }
 function activate(){
  if(started||!remoteHello||control?.readyState!=='open'||closed)return;
  started=true;active=true;
  if(role==='captain')authority=win.B737PeerAuthorityV2.createAuthority(roomId,emit);
  win.B737PeerRoomV2=Object.freeze({request,feed:createFeed,diagnostics:()=>({role,roomId,connection:pc.connectionState,ice:pc.iceConnectionState,control:control.readyState,telemetry:telemetry?.readyState,rttMs:rtt,selectedPair,waiting:waiting.size,interrupted,controlBufferedBytes:control?.bufferedAmount||0,flightBufferedBytes:telemetry?.bufferedAmount||0,...metrics})});
  statsTimer=setInterval(sampleStats,1000);void sampleStats();
  const url=new URL(win.location.href);url.searchParams.set('crewRoom',roomId);history.replaceState(history.state,'',url);
  const script=doc.createElement('script');script.src=new URL('peer-cockpit-v2.js?v='+build,root).href;script.onerror=()=>fail('Native cockpit adapter could not load');doc.head.append(script);
  status('P2P transport connected · mounting native cockpit adapters…');
 }
 function hello(){
  if(helloSent||control?.readyState!=='open')return;
  helloSent=true;sendWire({kind:'hello',protocol,build,roomId,role});
 }
 function acceptMessage(event,fromTelemetry=false){
  if(typeof event.data!=='string'||event.data.length>MAX_PACKET){fail('Invalid peer packet');return;}
  let msg;try{msg=JSON.parse(event.data);}catch{return;}
  if(!msg||typeof msg!=='object')return;
  if(fromTelemetry){if(role==='firstOfficer'&&active&&!interrupted&&msg.kind==='event'&&msg.name==='flight')wireEvent('flight',msg.value);return;}
  if(msg.kind==='hello'){
   if(msg.protocol!==protocol||msg.build!==build||msg.roomId!==roomId||msg.role===(role)||!['captain','firstOfficer'].includes(msg.role)){fail('Peer release or role mismatch');return;}
   remoteHello=true;hello();activate();return;
  }
  if(!active)return;
  if(msg.kind==='ready'){remoteReady=true;openFeedIfReady();return;}
  if(msg.kind==='request'&&role==='captain'){
   let body,error;
   try{
    if(!Number.isSafeInteger(msg.id)||!msg.data||typeof msg.action!=='string')throw Error('Invalid request');
    if(msg.action==='cockpit'){if(remoteClient&&remoteClient!==msg.data.client)throw Error('Remote seat already bound');remoteClient=msg.data.client;}
    if(msg.data.client!==remoteClient)throw Error('Wrong peer identity');
    body=authority.request('firstOfficer',msg.action,msg.data);
   }catch(e){error=e.message;}
   try{sendWire({kind:'response',id:msg.id,body,error});}catch(e){fail(e.message);}
  }else if(msg.kind==='response'&&role==='firstOfficer'){
   const p=waiting.get(msg.id);if(!p)return;waiting.delete(msg.id);clearTimeout(p.timer);if(msg.error)p.reject(Error(msg.error));else p.resolve(msg.body);
  }else if(msg.kind==='event'&&role==='firstOfficer'&&['command','snapshot','shared','scenario','flight'].includes(msg.name))wireEvent(msg.name,msg.value);
 }
 function request(action,data){
  if(!active||closed||interrupted)return Promise.reject(Error('P2P disconnected or recovering'));
  localClient=data.client;
  if(role==='captain'){try{return Promise.resolve(authority.request(role,action,data));}catch(e){return Promise.reject(e);}}
  if(waiting.size>=128)return Promise.reject(Error('P2P request limit'));
  return new Promise((resolve,reject)=>{
   const id=++serial,timer=setTimeout(()=>{waiting.delete(id);reject(Error('Peer response timed out'));fail('P2P command timeout — flight paused');},15000);
   waiting.set(id,{resolve,reject,timer});try{sendWire({kind:'request',id,action,data});}catch(e){waiting.delete(id);clearTimeout(timer);reject(e);fail(e.message);}
  });
 }
 async function openFeedIfReady(){
  if(!localReady||!remoteReady||feedOpened||closed)return;
  feedOpened=true;
  try{
   const data=await request('cockpit',{roomId,client:localClient});
   feed.dispatchEvent(new MessageEvent('roster',{data:JSON.stringify(data)}));
   if(data.scenario?.active)feed.dispatchEvent(new MessageEvent('scenario',{data:JSON.stringify(data.scenario)}));
   feed.dispatchEvent(new MessageEvent('shared',{data:JSON.stringify(data.shared)}));
   if(data.flight){generation=data.flight.generation;flightSerial=Math.max(flightSerial,data.flight.flightSerial);feed.dispatchEvent(new MessageEvent('flight',{data:JSON.stringify(data.flight)}));}
   const events=backlog;backlog=[];
   for(const [name,value] of events)if(name!=='command'||value.sequence>data.shared.sequence)feed.dispatchEvent(new MessageEvent(name,{data:JSON.stringify(value)}));
   feed.dispatchEvent(new Event('open'));
   status('P2P CONNECTED · '+(role==='captain'?'Captain / authority':'First Officer')+' · Cockpit ready.');stopSignal();closeLobby();
  }catch(e){fail(e.message);}
 }
 function createFeed(){
  if(feed)throw Error('P2P feed already attached');
  feed=new EventTarget();feed.readyState=1;
  setTimeout(()=>{localReady=true;try{sendWire({kind:'ready'});openFeedIfReady();}catch(e){fail(e.message);}},0);
  return feed;
 }
 function attach(ch){
  if(ch.label==='control'){control=ch;ch.addEventListener('open',()=>{hello();activate();});ch.addEventListener('message',acceptMessage);ch.addEventListener('close',()=>fail('P2P disconnected — flight paused'));ch.addEventListener('error',()=>fail('P2P data channel failed'));}
  else if(ch.label==='flight'){telemetry=ch;ch.addEventListener('message',e=>acceptMessage(e,true));}
  else ch.close();
 }
 function make(which,id){
  if(pc)throw Error('Leave / reset before creating another session');
  if(!win.RTCPeerConnection)throw Error('WebRTC unavailable in this browser');
  role=which;roomId=id;pc=new RTCPeerConnection(config);
  pc.addEventListener('datachannel',e=>attach(e.channel));
  pc.addEventListener('connectionstatechange',()=>{if(pc.connectionState==='disconnected')interruption();else if(pc.connectionState==='connected')recovered();else if(['failed','closed'].includes(pc.connectionState))fail('P2P connection failed — pair again or try another network.');});
  if(which==='captain'){attach(pc.createDataChannel('control',{ordered:true}));attach(pc.createDataChannel('flight',{ordered:false,maxRetransmits:0}));}
 }
 async function gather(){
  if(pc.iceGatheringState==='complete')return;
  await new Promise(resolve=>{const done=()=>{clearTimeout(timer);pc.removeEventListener('icegatheringstatechange',check);resolve();},check=()=>{if(pc.iceGatheringState==='complete')done();},timer=setTimeout(done,12000);pc.addEventListener('icegatheringstatechange',check);});
 }
 function privateURL(value){
  const u=new URL(location.href);u.searchParams.delete('crewRoom');u.hash=validInvite(value)?'join='+value:'peer='+encodeURIComponent(value);return u.href;
 }
 const largeQR=doc.createElement('dialog');
 largeQR.id='peerLargeQR';
 largeQR.setAttribute('aria-label','Large invitation QR code');
 largeQR.style.cssText='width:100%;height:100%;max-width:100%;max-height:100%;margin:0;padding:12px;box-sizing:border-box;border:0;background:#fff;color:#000;overflow:auto;text-align:center';
 largeQR.innerHTML='<div style="display:flex;flex-direction:column;align-items:center;justify-content:center;min-height:100%;gap:8px"><strong style="font:700 20px system-ui;color:#000">SCAN TO CONNECT</strong><div data-large-qr style="display:flex;justify-content:center;width:100%"></div><button data-close-qr style="background:#111;color:#fff;border:0;border-radius:6px;padding:12px 24px;font:600 16px system-ui">CLOSE QR</button></div>';
 doc.body.append(largeQR);
 let qrModel=null;
 function renderQR(target,large=false){
  if(!qrModel)return;
  const modules=qrModel.getModuleCount(),total=modules+8;
  // Integral module sizes keep edges sharp even on high-DPI screens.
  const available=large?Math.min(win.innerWidth-32,win.innerHeight-110,1000):Math.min(win.innerWidth-64,660);
  const cssCell=Math.max(1,Math.floor(available/total)),scale=Math.max(1,Math.ceil(win.devicePixelRatio||1)),cell=cssCell*scale;
  const canvas=doc.createElement('canvas');
  canvas.width=canvas.height=total*cell;
  canvas.style.cssText='width:'+(total*cssCell)+'px;height:'+(total*cssCell)+'px;flex:none;image-rendering:pixelated;background:#fff';
  canvas.setAttribute('role','img');canvas.setAttribute('aria-label','Scannable private room invitation');
  const ctx=canvas.getContext('2d',{alpha:false});ctx.imageSmoothingEnabled=false;ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.fillStyle='#000';
  for(let y=0;y<modules;y++)for(let x=0;x<modules;x++)if(qrModel.isDark(y,x))ctx.fillRect((x+4)*cell,(y+4)*cell,cell,cell);
  target.replaceChildren(canvas);
 }
 function expandQR(){
  if(!qrModel)return;
  renderQR(largeQR.querySelector('[data-large-qr]'),true);
  if(!largeQR.open)largeQR.showModal();
 }
 largeQR.querySelector('[data-close-qr]').onclick=()=>largeQR.close();
 win.addEventListener('resize',()=>{if(qrModel){renderQR(el('qr'));if(largeQR.open)renderQR(largeQR.querySelector('[data-large-qr]'),true);}});
 function showQR(){
  const value=el('output').value;if(!value)return status('Create an offer or answer first.');
  qrModel=null;el('qrbox').hidden=false;el('qr').replaceChildren();el('qrhint').textContent='Scan with the other device camera. Share only with your crew.';
  if(typeof win.qrcode!=='function'){el('qrhint').textContent='QR generator unavailable. Copy the private link instead.';return;}
  try{
   const qr=win.qrcode(0,'M');qr.addData(privateURL(value),'Byte');qr.make();
   qrModel=qr;renderQR(el('qr'));
  }catch{el('qrhint').textContent='Invitation exceeds QR capacity. Copy the private link instead.';}
 }
 async function code(type){
  const value=await pack({protocol,build,roomId,type,sdp:pc.localDescription.sdp});
  el('output').value=value;el('length').textContent='('+value.length+' characters)';showQR();
 }
 async function parse(type){let raw=el('input').value.trim();if(/^https?:\/\//i.test(raw)){const u=new URL(raw);if(!u.hash.startsWith('#peer='))throw Error('Invalid invitation link');raw=decodeURIComponent(u.hash.slice(6));}const v=await unpack(raw);if(v.protocol!==protocol||v.build!==build||v.type!==type||! /^[a-f0-9]{32}$/.test(v.roomId)||typeof v.sdp!=='string'||v.sdp.length>100000)throw Error('Invalid '+type+' code or different release');return v;}
 async function busy(fn){try{for(const k of ['host','join','answer','manual'])el(k).disabled=true;await fn();}catch(e){status(e.message);}finally{for(const k of ['host','join','answer','manual'])el(k).disabled=false;}}
 async function createRoom(auto){
  make('captain',uid());status('Gathering ICE candidates…');await pc.setLocalDescription(await pc.createOffer());await gather();await code('offer');
  if(auto)try{const created=await signal('create',{offer:el('output').value});if(!validInvite(created.id)||!validInvite(created.host))throw Error('Invalid invitation');inviteId=created.id;hostKey=created.host;signalDeadline=Date.now()+300000;el('output').value=inviteId;el('length').textContent='(22 characters · expires in 5 minutes)';showQR();status('Scan QR · waiting for FO · no answer copying');void pollAnswer();return;}catch(e){status('Automatic signaling unavailable: '+e.message+' · use manual QR/code.');return;}
  status('Manual fallback: scan offer QR, return ANSWER.');
 }
 async function joinRoom(id){
  if(id){if(!validInvite(id))throw Error('Invalid invitation ID');const found=await signal('offer',{id});el('input').value=found.offer;}
  const v=await parse('offer');make('firstOfficer',v.roomId);status('Creating answer…');await pc.setRemoteDescription({type:'offer',sdp:v.sdp});await pc.setLocalDescription(await pc.createAnswer());await gather();await code('answer');
  if(id){try{await signal('answer',{id,answer:el('output').value});status('Answer sent automatically · connecting…');return;}catch(e){status('Automatic answer failed: '+e.message+' · manual answer available.');return;}}
  status('Manual fallback: send ANSWER link or code to Captain.');
 }
 async function applyAnswer(){const v=await parse('answer');if(role!=='captain'||v.roomId!==roomId)throw Error('Answer does not match this room');await pc.setRemoteDescription({type:'answer',sdp:v.sdp});status('Connecting…');}
 el('host').onclick=()=>busy(()=>createRoom(true));
 el('manual').onclick=()=>busy(()=>createRoom(false));
 el('join').onclick=()=>busy(()=>{const raw=el('input').value.trim();let id=validInvite(raw)?raw:null;if(raw.startsWith('https://')||raw.startsWith('http://')){const u=new URL(raw);if(u.hash.startsWith('#join='))id=u.hash.slice(6);}return joinRoom(id);});
 el('answer').onclick=()=>busy(applyAnswer);
 el('copy').onclick=async()=>{try{await navigator.clipboard.writeText(el('output').value);status('Code copied.');}catch{el('output').select();status('Select and copy the code manually.');}};
 el('link').onclick=async()=>{const value=el('output').value;if(!value)return status('Create an offer or answer first.');try{await navigator.clipboard.writeText(privateURL(value));status('Private link copied. Share only with the intended crew member.');}catch{el('output').select();status('Clipboard unavailable; copy and send the code manually.');}};
 // Invitation data stays in the URL fragment (not a server query or log).
 const invitation=new URL(location.href).hash;
 if(invitation.startsWith('#join=')){const id=invitation.slice(6);const u=new URL(location.href);u.hash='';history.replaceState(history.state,'',u);open();if(validInvite(id))void busy(()=>joinRoom(id));else status('Invalid room invitation');}
 else if(invitation.startsWith('#peer=')){try{if(invitation.length>150000)throw Error('Invitation too large');el('input').value=decodeURIComponent(invitation.slice(6));open();status('Private pairing code received. Join as FO or apply answer as Captain.');}catch(e){status(e.message);}finally{const u=new URL(location.href);u.hash='';history.replaceState(history.state,'',u);}}
 el('showqr').onclick=()=>{showQR();expandQR();};
 el('expandqr').onclick=expandQR;
 el('close').onclick=()=>dialog.close();el('leave').onclick=()=>{fail('Room ended');const u=new URL(location.href);u.searchParams.delete('crewRoom');location.replace(u.href);};
 el('diag').onclick=async()=>{const d=win.B737CrewDiagnosticsV1?.report?.()||{};let pair=null;try{const stats=await pc?.getStats();stats?.forEach(s=>{if(s.type==='candidate-pair'&&s.state==='succeeded'&&(s.nominated||s.selected))pair=s;});if(pair&&Number.isFinite(pair.currentRoundTripTime))rtt=Math.round(pair.currentRoundTripTime*1000);}catch{}el('stats').textContent=JSON.stringify({...win.B737PeerRoomV2?.diagnostics(),rttMs:rtt,cockpit:d},null,2);};
})(window,document);
