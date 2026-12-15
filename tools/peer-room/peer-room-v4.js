'use strict';
(function(win,doc){
 const protocol='B737-P2P-4',build=win.B737StandaloneRelease?.peerBuild||'local-p2p-v4';
 const uid=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
 const roles={captain:'Captain',firstOfficer:'First Officer',instructor:'Instructor',observer:'Observer'};
 const root=new URL('.',doc.baseURI),MAX_PACKET=256000,CONTROL_LIMIT=524288,FLIGHT_LIMIT=32768;
 const valid=x=>typeof x==='string'&&/^[a-f0-9]{32}$/.test(x);
 const config={iceServers:[{urls:'stun:stun.cloudflare.com:3478'},{urls:'stun:stun.l.google.com:19302'}]};
 const signalOptions={config,debug:0,...(win.B737PrivateRoomTestSignal||{})};
 const peerId=id=>'unified737-'+id;
 let peer=null,host=false,role=null,roomId=null,secret=null,invitation=null,authority=null,control=null,telemetry=null,feed=null,localClient=null,active=false,ended=false,opened=false,started=false,serial=0,backlog=[],waiting=new Map(),members=new Map(),reservations=new Map(),lastRoster=null,lastFlight=0,generation=0,creating=false,joining=false,qrModel=null;
 let metrics={controlSent:0,flightSent:0,flightDropped:0},transport=null;const trace=[];let attemptAt=0;function mark(phase){trace.push({phase,ms:Math.round(performance.now()-attemptAt)});if(trace.length>80)trace.shift();}function phase(text){mark(text);status(text);}
 const dialog=doc.createElement('dialog');
 dialog.id='peerRoomDialog';dialog.style.cssText='width:min(560px,94vw);max-height:92vh;overflow:auto;background:#14202d;color:#e9f5ff;border:1px solid #5e7e99;border-radius:12px;padding:20px;box-sizing:border-box;font:16px system-ui';
 dialog.innerHTML='<h2 style="margin:0 0 16px">Private Room</h2><div data-p="choose"><label for="peerRoleV4">Select your role</label><select id="peerRoleV4" data-p="role" style="display:block;width:100%;padding:12px;margin:8px 0 14px;font:inherit"><option value="">Select your role</option><option value="captain">Captain</option><option value="firstOfficer">First Officer</option><option value="instructor">Instructor</option><option value="observer">Observer</option></select><button data-p="primary" style="width:100%;padding:13px;font:600 16px system-ui">Create Session</button></div><div data-p="invite" hidden><p>Scan to join · Valid until the host ends this session.</p><div data-p="qr" style="background:white;padding:8px;text-align:center;border-radius:8px"></div><p><button data-p="copy">Copy invitation link</button> <button data-p="expand">Full-screen QR</button></p></div><p data-p="roster" hidden></p><p role="status" data-p="status" aria-live="polite"></p><div style="display:flex;gap:8px;flex-wrap:wrap"><button data-p="close">Close</button><button data-p="trace">Save connection report</button><button data-p="end" hidden>End Session</button></div>';
 doc.body.append(dialog);
 const el=k=>dialog.querySelector('[data-p="'+k+'"]'),status=s=>{el('status').textContent=s;};
 const bar=doc.createElement('div');bar.id='peerSessionBar';bar.hidden=true;bar.style.cssText='position:fixed;top:6px;right:6px;z-index:10010;background:#14202d;color:#fff;padding:6px 9px;border:1px solid #5e7e99;border-radius:6px;font:12px system-ui';
 bar.innerHTML='<span data-peer-state></span> <button data-peer-room>Room</button> <button data-peer-start hidden>Start Session</button>';doc.body.append(bar);
 const large=doc.createElement('dialog');large.id='peerLargeQR';large.style.cssText='width:100%;height:100%;max-width:100%;max-height:100%;margin:0;border:0;background:#fff;color:#000;text-align:center;padding:10px;box-sizing:border-box';
 large.innerHTML='<div style="display:flex;flex-direction:column;align-items:center;justify-content:center;height:100%;gap:10px"><strong>SCAN TO JOIN PRIVATE ROOM</strong><div data-qr-full></div><button data-close-full>Close QR</button></div>';doc.body.append(large);
 function open(){if(!dialog.open)dialog.showModal();if(!active&&!ended&&(!invitation||['m','r'].includes(invitation[2]))&&!win.B737PrivateRoomTestSignal)void ensureMqtt().catch(()=>{});}
 function close(){if(large.open)large.close();if(dialog.open)dialog.close();}
 doc.addEventListener('click',e=>{if(e.target.closest?.('[data-crew-open]')){e.preventDefault();e.stopImmediatePropagation();open();}},true);
 bar.querySelector('[data-peer-room]').onclick=open;el('close').onclick=close;large.querySelector('[data-close-full]').onclick=()=>large.close();
 function link(){const u=new URL(win.location.href);u.searchParams.delete('crewRoom');u.hash='room='+roomId+'.'+secret+(transport==='relay'?'.r':transport==='mqtt'?'.m':'');return u.href;}
 function drawQR(target,full=false){if(!qrModel)return;const n=qrModel.getModuleCount(),total=n+8,available=full?Math.min(win.innerWidth-32,win.innerHeight-100,900):Math.min(win.innerWidth-84,470),size=Math.max(1,Math.floor(available/total)),cell=size*Math.ceil(win.devicePixelRatio||1),c=doc.createElement('canvas');c.width=c.height=total*cell;c.style.cssText='width:'+total*size+'px;height:'+total*size+'px;max-width:100%;image-rendering:pixelated';c.setAttribute('aria-label','Private room invitation QR');const ctx=c.getContext('2d',{alpha:false});ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);ctx.fillStyle='#000';for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(qrModel.isDark(y,x))ctx.fillRect((x+4)*cell,(y+4)*cell,cell,cell);target.replaceChildren(c);}
 function showQR(){el('invite').hidden=false;el('copy').dataset.invite=link();if(typeof win.qrcode!=='function'){status('QR unavailable. Use Copy invitation link.');return;}qrModel=win.qrcode(0,'M');qrModel.addData(link(),'Byte');qrModel.make();drawQR(el('qr'));}
 el('copy').onclick=async()=>{try{await navigator.clipboard.writeText(link());status('Invitation copied.');}catch{status('Clipboard unavailable. Open full-screen QR and scan it.');}};
 el('expand').onclick=()=>{if(!qrModel)return;drawQR(large.querySelector('[data-qr-full]'),true);if(!large.open)large.showModal();};
 win.addEventListener('resize',()=>{if(qrModel){drawQR(el('qr'));if(large.open)drawQR(large.querySelector('[data-qr-full]'),true);}});
 function renderRoster(data){
  lastRoster=data;started=!!data.started;const counts=data.counts||{};const total=Object.values(counts).reduce((a,b)=>a+b,0);
  el('roster').hidden=false;el('roster').textContent=Object.entries(roles).map(([k,label])=>label+': '+(counts[k]||0)).join(' · ');
  bar.hidden=false;bar.querySelector('[data-peer-state]').textContent=roles[role]+' · '+(started?'Session active':'Waiting / ready')+' · '+total+' connected';
  const start=bar.querySelector('[data-peer-start]');start.hidden=started||role==='observer'||total<2;
 }
 function wire(name,value){
  if(name==='roster')renderRoster(value);
  if(name==='scenario'){const next=value.active?value.generation:0;if(next!==generation){generation=next;lastFlight=0;}}
  if(name==='flight'){if(value.generation!==generation||value.flightSerial<=lastFlight)return;lastFlight=value.flightSerial;}
  if(opened){queueMicrotask(()=>feed.dispatchEvent(new MessageEvent(name,{data:JSON.stringify(value)})));}
  else if(backlog.length<2000)backlog.push([name,value]);
  else shutdown('Synchronization backlog exceeded.');
 }
 function send(conn,msg,flight=false){
  if(!conn?.open)throw Error('Connection not open');
  if(JSON.stringify(msg).length>MAX_PACKET)throw Error('Packet too large');
  const buffered=conn.dataChannel?.bufferedAmount??conn.bufferSize??0;
  if(buffered>(flight?FLIGHT_LIMIT:CONTROL_LIMIT))throw Error('Connection busy');
  conn.send(msg);if(flight)metrics.flightSent++;else metrics.controlSent++;
 }
 function rosterAll(){if(!authority||!localClient)return;wire('roster',authority.get(role,localClient));for(const m of members.values())if(m.client){try{send(m.conn,{kind:'event',name:'roster',value:authority.get(m.role,m.client)});}catch{drop(m);}}}
 function drop(m){
  if(m.dropped)return;m.dropped=true;if(members.get(m.conn.peer)===m)members.delete(m.conn.peer);if(reservations.get(m.role)===m)reservations.delete(m.role);
  if(m.client)authority.drop(m.client);try{m.flight?.close();m.conn.close();}catch{}
  if(['captain','firstOfficer'].includes(m.role)&&started){win.B737UnifiedFlightScenarioV1?.pause?.(true);status('Pilot disconnected. Session remains open; rejoin using the same QR.');}
  rosterAll();
 }
 let lastRelayFlightAt=-Infinity;
 function emit(name,value){
  wire(name,value);
  if(name==='flight'&&transport==='relay'){const now=performance.now();if(now-lastRelayFlightAt<200){metrics.flightDropped++;return;}lastRelayFlightAt=now;}
  for(const m of [...members.values()]){
   if(!m.client)continue;
   if(name==='flight'){try{send(m.flight,{kind:'event',name,value},true);}catch{metrics.flightDropped++;}}
   else try{send(m.conn,{kind:'event',name,value});}catch{drop(m);}
  }
 }
 function shutdown(message){
  if(ended)return;ended=true;active=false;status(message);bar.hidden=true;
  for(const p of waiting.values()){clearTimeout(p.timer);p.reject(Error(message));}waiting.clear();
  if(feed){feed.readyState=2;feed.dispatchEvent(new Event('error'));}
  win.B737UnifiedFlightScenarioV1?.pause?.(true);
  try{peer?.destroy();}catch{}
 }
 function profile(){try{return win.B737AircraftProfileStore?.get?.()||JSON.parse(win.localStorage.getItem('b737classic.aircraft-profile.v1')||'null');}catch{return null;}}
 function hostRequest(action,data){const result=authority.request(role,action,data);if(action==='cockpit'||action==='startSession')rosterAll();return result;}
 function request(action,data){
  if(!active||ended)return Promise.reject(Error('Session not connected'));
  if(!localClient)localClient=data.client;
  if(data.client!==localClient||data.roomId!==roomId)return Promise.reject(Error('Invalid local session'));
  if(host){try{return Promise.resolve(hostRequest(action,data));}catch(e){return Promise.reject(e);}}
  if(waiting.size>=128)return Promise.reject(Error('Command queue full'));
  return new Promise((resolve,reject)=>{const id=++serial,timer=setTimeout(()=>{waiting.delete(id);reject(Error('Host response timed out'));shutdown('Connection timed out. Reopen the invitation to rejoin.');},10000);waiting.set(id,{resolve,reject,timer});try{send(control,{kind:'request',id,action,data});}catch(e){clearTimeout(timer);waiting.delete(id);reject(e);shutdown(e.message);}});
 }
 function createFeed(){
  if(feed)throw Error('Feed already attached');feed=new EventTarget();feed.readyState=0;
  setTimeout(async()=>{try{
   const data=await request('cockpit',{roomId,client:localClient});renderRoster(data);
   feed.dispatchEvent(new MessageEvent('roster',{data:JSON.stringify(data)}));
   if(data.scenario?.active)feed.dispatchEvent(new MessageEvent('scenario',{data:JSON.stringify(data.scenario)}));
   generation=data.scenario?.generation||0;lastFlight=0;
   feed.dispatchEvent(new MessageEvent('shared',{data:JSON.stringify(data.shared)}));
   if(data.flight){lastFlight=data.flight.flightSerial;feed.dispatchEvent(new MessageEvent('flight',{data:JSON.stringify(data.flight)}));}
   const pending=backlog;backlog=[];opened=true;
   for(const [name,value] of pending){if(name==='command'&&value.sequence<=data.shared.sequence)continue;if(name==='flight'&&(value.generation!==generation||value.flightSerial<=lastFlight))continue;if(name==='roster')continue;if(name==='snapshot'&&value.sequence<=data.shared.sequence)continue;if(name==='shared'&&value.sequence<=data.shared.sequence)continue;if(name==='scenario'&&value.active&&value.generation<=(data.scenario?.generation||0))continue;feed.dispatchEvent(new MessageEvent(name,{data:JSON.stringify(value)}));}
   feed.readyState=1;feed.dispatchEvent(new Event('open'));
   if(lastRoster)renderRoster(lastRoster);mark('shared state received');if(!host){win.dispatchEvent(new Event('b737:crew-enter'));close();}
  }catch(e){shutdown(e.message);}},0);return feed;
 }
 function mount(){
  if(active)return;active=true;
  const url=new URL(win.location.href);url.searchParams.set('crewRoom',roomId);if(host)url.hash='';win.history.replaceState(win.history.state,'',url);
  win.B737PeerRoomV2=Object.freeze({request,feed:createFeed,diagnostics:()=>({role,roomId,host,active,started,transport,client:localClient,joinTrace:trace.slice(),connected:host?members.size:control?.open?1:0,control:host?'open':control?.open?'open':'closed',telemetry:host?[...members.values()].filter(m=>m.flight?.open).length:telemetry?.open?'open':'closed',waiting:waiting.size,...metrics})});
  const script=doc.createElement('script');script.src=new URL('peer-cockpit-v4.js?v='+build,root).href;script.onerror=()=>shutdown('Cockpit adapter unavailable.');doc.head.append(script);
 }
 function acceptConnection(conn){
  if(ended||conn.label!=='control'||members.has(conn.peer)||members.size>=32){conn.close();return;}
  const m={conn,role:null,client:null,flight:null,dropped:false};let authenticated=false;
  const deadline=setTimeout(()=>{if(!authenticated)drop(m);},32000);
  conn.on('data',msg=>{
   if(!msg||typeof msg!=='object'||JSON.stringify(msg).length>MAX_PACKET){drop(m);return;}
   if(!authenticated){
    if(msg.kind!=='hello'||msg.protocol!==protocol||msg.build!==build||msg.secret!==secret||!Object.hasOwn(roles,msg.role)||!localClient){try{send(conn,{kind:'reject',reason:'Session unavailable, invitation invalid or simulator versions differ.'});}finally{setTimeout(()=>drop(m),200);}return;}
    if(msg.role!=='observer'&&(reservations.has(msg.role)||!authority.isAvailable(msg.role,''))){try{send(conn,{kind:'reject',reason:'That seat is occupied. Select another role.'});}finally{setTimeout(()=>drop(m),200);}return;}
    if(members.has(conn.peer)||members.size>=32){drop(m);return;}
    authenticated=true;clearTimeout(deadline);m.role=msg.role;members.set(conn.peer,m);if(m.role!=='observer')reservations.set(m.role,m);
    try{send(conn,{kind:'accept',protocol,build,roomId,profile:profile(),role:m.role});}catch{drop(m);return;}
    try{m.flight=peer.connect(conn.peer,{label:'flight',serialization:'json',reliable:false});m.flight.on('error',()=>{m.flight=null;});}catch{}
    return;
   }
   if(msg.kind!=='request'||!Number.isSafeInteger(msg.id)||typeof msg.action!=='string'||!msg.data)return;
   let body,error;
   try{
    if(msg.action==='cockpit'){if(m.client&&m.client!==msg.data.client)throw Error('Seat identity mismatch');if(msg.data.client===localClient||[...members.values()].some(x=>x!==m&&x.client===msg.data.client))throw Error('Client identity already in use');body=authority.request(m.role,msg.action,msg.data);m.client=msg.data.client;}
    else{if(!m.client||m.client!==msg.data.client)throw Error('Seat identity mismatch');body=authority.request(m.role,msg.action,msg.data);}
   }catch(e){error=e.message;}
   try{send(conn,{kind:'response',id:msg.id,body,error});}catch{drop(m);return;}
   if(!error&&(msg.action==='cockpit'||msg.action==='startSession')){rosterAll();if(msg.action==='cockpit'&&members.size===1)close();}
  });
  conn.on('close',()=>{clearTimeout(deadline);drop(m);});conn.on('error',()=>{clearTimeout(deadline);drop(m);});
 }
 function signalingEvents(p){
  p.on('disconnected',()=>{if(!ended){status('Signaling disconnected · existing cockpit links remain active; reconnecting…');setTimeout(()=>{if(!ended&&p.disconnected&&!p.destroyed)try{p.reconnect();}catch{}},1500);}});
  p.on('error',e=>{if(!active){status('Unable to connect: '+(e.type||e.message));creating=joining=false;el('primary').disabled=false;try{p.destroy();}catch{}if(peer===p)peer=null;}else status('Connection service: '+(e.type||e.message));});
 }
 let mqttLoading;
 function loadRoomScript(file){return new Promise((resolve,reject)=>{const script=doc.createElement('script');script.src=new URL(file+'?v='+build,root).href;const timer=setTimeout(()=>{script.remove();reject(Error('Loading '+file+' timed out'));},8000);script.onload=()=>{clearTimeout(timer);resolve();};script.onerror=()=>{clearTimeout(timer);script.remove();reject(Error('Could not load '+file));};doc.head.append(script);});}
 async function ensureMqtt(){if(win.mqtt?.connect&&win.B737EncryptedRoomPeer)return;if(!mqttLoading)mqttLoading=(async()=>{if(!win.mqtt?.connect)await loadRoomScript('vendor/mqtt-5.10.4.min.js');if(!win.B737EncryptedRoomPeer)await loadRoomScript('peer-mqtt-signal-v4.js');})().catch(e=>{mqttLoading=null;throw e;});return mqttLoading;}
 async function openProvider(id,kind){if(kind==='mqtt'||kind==='relay')await ensureMqtt();return new Promise((resolve,reject)=>{let p;try{if(kind==='mqtt'||kind==='relay'){if(!win.B737EncryptedRoomPeer)throw Error('Alternate signaling library unavailable');p=new win.B737EncryptedRoomPeer(id,{roomId,secret,config:win.B737RoomMqttTestBrokers?{iceServers:[]}:config,urls:win.B737RoomMqttTestBrokers,relay:kind==='relay'});}else{if(typeof win.Peer!=='function')throw Error('Signaling library unavailable');p=id?new win.Peer(id,{host:'0.peerjs.com',port:443,secure:true,...signalOptions}):new win.Peer({host:'0.peerjs.com',port:443,secure:true,...signalOptions});}}catch(e){reject(e);return;}let settled=false;const done=(error)=>{if(settled)return;settled=true;clearTimeout(timer);if(error){try{p.destroy();}catch{}reject(error);}else{transport=kind;peer=p;signalingEvents(p);resolve(p);}};const timer=setTimeout(()=>done(Error(kind!=='peerjs'?'Encrypted relay service did not respond':'PeerJS Cloud did not respond')),kind!=='peerjs'?8500:12000);p.on('open',()=>done());p.on('error',e=>done(e instanceof Error?e:Error(String(e?.message||e))));});}
 async function readyPeer(id){if(!id)return openProvider(undefined,invitation?.[2]==='r'?'relay':invitation?.[2]==='m'?'mqtt':'peerjs');if(win.B737PrivateRoomTestSignal&&!win.B737RoomMqttTestBrokers)return openProvider(id,'peerjs');try{status('Creating session · connecting to encrypted rendezvous…');return await openProvider(id,win.B737RoomDirectMqttTest?'mqtt':'relay');}catch(first){status('Trying backup signaling…');try{return await openProvider(id,'peerjs');}catch(second){throw Error('Both signaling routes unavailable ('+first.message+'; '+second.message+'). Check network access and retry.');}}}
 async function create(){
  if(creating||active)return;const selected=el('role').value;if(!roles[selected]){status('Select your role.');return;}creating=true;attemptAt=performance.now();trace.length=0;el('primary').disabled=true;phase('Creating session…');
  try{host=true;role=selected;roomId=uid();secret=uid();const p=await readyPeer(peerId(roomId));localClient=uid();authority=win.B737PeerAuthorityV4.createAuthority(roomId,emit,Date.now,{hostRole:role,hostClient:localClient});authority.request(role,'cockpit',{roomId,client:localClient});p.on('connection',acceptConnection);mount();mark('host registered');el('choose').hidden=true;el('end').hidden=false;showQR();phase('Session created. Share this QR or invitation link.');}
  catch(e){status('Create Session failed: '+e.message);try{peer?.destroy();}catch{}peer=null;host=false;}finally{creating=false;el('primary').disabled=false;}
 }
 function guestMessage(msg){
  if(!msg||typeof msg!=='object'||JSON.stringify(msg).length>MAX_PACKET)return;
  if(msg.kind==='reject'){status(msg.reason);joining=false;el('primary').disabled=false;try{control.close();peer.destroy();}catch{}peer=null;return;}
  if(msg.kind==='accept'&&!active){
   if(msg.protocol!==protocol||msg.build!==build||msg.roomId!==roomId||msg.role!==role){shutdown('Invalid session handshake.');return;}
   try{if(msg.profile){win.localStorage.setItem('b737classic.aircraft-profile.v1',JSON.stringify(msg.profile));win.B737AircraftProfileStore?.set?.(msg.profile);}}catch(e){shutdown('Unable to apply host aircraft profile: '+e.message);return;}
   joining=false;el('choose').hidden=true;el('end').hidden=false;el('end').textContent='Leave Session';mount();phase('Connected · synchronizing cockpit…');return;
  }
  if(!active)return;
  if(msg.kind==='response'){const p=waiting.get(msg.id);if(!p)return;waiting.delete(msg.id);clearTimeout(p.timer);if(msg.error)p.reject(Error(msg.error));else p.resolve(msg.body);}
  else if(msg.kind==='event'&&['command','snapshot','shared','scenario','roster'].includes(msg.name))wire(msg.name,msg.value);
  else if(msg.kind==='ended')shutdown('Host ended the session.');
 }
 async function join(){
  if(joining||active)return;const selected=el('role').value;if(!roles[selected]){status('Select your role.');return;}if(!invitation){status('Invalid invitation.');return;}
  joining=true;attemptAt=performance.now();trace.length=0;el('primary').disabled=true;phase('Connecting to invitation service…');host=false;role=selected;localClient=uid();[roomId,secret]=invitation;
  try{const p=await readyPeer();phase(transport==='relay'?'Finding host · encrypted relay…':'Finding host · negotiating secure connection…');p.on('connection',conn=>{if(conn.peer!==peerId(roomId)||conn.label!=='flight'){conn.close();return;}telemetry=conn;conn.on('data',msg=>{if(active&&msg?.kind==='event'&&msg.name==='flight')wire('flight',msg.value);});});control=p.connect(peerId(roomId),{label:'control',serialization:'json',reliable:true});
   const timeout=setTimeout(()=>{if(!active&&joining){phase(transport==='relay'?'Host did not respond on relay. Keep host tab open and retry.':'Host not reachable. Direct network path may be blocked. Retry Join.');joining=false;el('primary').disabled=false;p.destroy();peer=null;}},35000);
   control.on('progress',v=>{mark(v);if(joining&&!active){if(v==='received-answer')status('Host found · establishing data channel…');else if(v==='ice-checking')status('Checking network path to host…');}});
   control.on('open',()=>{phase('Data channel open · requesting cockpit…');try{send(control,{kind:'hello',protocol,build,secret,role});}catch(e){status(e.message);}});
   control.on('data',msg=>{if(msg?.kind==='accept'||msg?.kind==='reject')clearTimeout(timeout);guestMessage(msg);});
   control.on('close',()=>{clearTimeout(timeout);if(active&&!ended)shutdown('Disconnected. The same invitation can be used to rejoin.');else if(joining){joining=false;el('primary').disabled=false;status('Connection closed. Retry Join.');try{p.destroy();}catch{}peer=null;}});
   control.on('error',e=>{if(active)shutdown(e.message);else{clearTimeout(timeout);joining=false;el('primary').disabled=false;phase('Join failed: '+(e.message||e.type||'network error'));try{p.destroy();}catch{}if(peer===p)peer=null;}});
  }catch(e){joining=false;el('primary').disabled=false;status('Join failed: '+e.message);try{peer?.destroy();}catch{}peer=null;}
 }
 bar.querySelector('[data-peer-start]').onclick=async()=>{try{await request('startSession',{roomId,client:localClient});close();}catch(e){status(e.message);open();}};
 el('primary').onclick=()=>invitation?join():create();
 el('end').onclick=async()=>{if(host){if(!win.confirm('End the session for all crew?'))return;el('end').disabled=true;for(const m of members.values())try{send(m.conn,{kind:'ended'});}catch{}if(transport==='relay'){const until=performance.now()+1500;while(performance.now()<until&&[...members.values()].some(m=>m.conn.bufferSize>0))await new Promise(r=>setTimeout(r,50));}}shutdown(host?'Session ended.':'Left session.');const url=new URL(win.location.href);url.searchParams.delete('crewRoom');url.hash='';win.location.replace(url.href);};
 win.addEventListener('pagehide',()=>{try{peer?.destroy();}catch{}});
 const h=new URL(win.location.href).hash;
 if(h.startsWith('#room=')){const parts=h.slice(6).split('.');if((parts.length===2||parts.length===3&&['m','r'].includes(parts[2]))&&valid(parts[0])&&valid(parts[1])){invitation=parts;el('primary').textContent='Join';status('Choose your role to join this session.');open();}else{status('Invalid invitation.');open();}}
 win.B737PrivateRoomJoinDiagnostics=()=>({release:build,transport,active,joining,host,role,trace:trace.slice(),online:navigator.onLine,elapsedMs:attemptAt?Math.round(performance.now()-attemptAt):0,lastStatus:el('status').textContent});
 el('trace').onclick=()=>{const blob=new Blob([JSON.stringify(win.B737PrivateRoomJoinDiagnostics(),null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=doc.createElement('a');a.href=url;a.download='unified-private-room-join.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
})(window,document);
