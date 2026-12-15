'use strict';
// MQTT is ONLY a rendezvous transport. SDP is authenticated/encrypted with
// the invitation secret; all cockpit traffic stays on native WebRTC channels.
(function(win){
 const defaults=['wss://mqtt.eclipseprojects.io:443/mqtt','wss://broker.emqx.io:8084/mqtt','wss://broker.hivemq.com:8884/mqtt','wss://test.mosquitto.org:8081/mqtt'];
 const enc=new TextEncoder(),dec=new TextDecoder(),uid=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
 const b64=bytes=>btoa(Array.from(bytes,x=>String.fromCharCode(x)).join(''));
 const un64=s=>Uint8Array.from(atob(s),x=>x.charCodeAt(0));
 const hex=bytes=>Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
 const digest=x=>crypto.subtle.digest('SHA-256',enc.encode(x));
 const validPeer=x=>typeof x==='string'&&/^(unified737-)?[a-f0-9]{32}$/.test(x);
 const validId=x=>typeof x==='string'&&/^[a-f0-9]{32}$/.test(x);
 class Events{
  constructor(){this.handlers=new Map();}
  on(name,fn){if(!this.handlers.has(name))this.handlers.set(name,[]);this.handlers.get(name).push(fn);return this;}
  emit(name,...args){for(const f of this.handlers.get(name)||[])try{f(...args);}catch(e){console.error('Room transport event',name,e);}}
 }
 function gather(pc){
  if(pc.iceGatheringState==='complete')return Promise.resolve();
  return new Promise(resolve=>{let timer;const done=()=>{clearTimeout(timer);pc.removeEventListener('icegatheringstatechange',check);resolve();},check=()=>{if(pc.iceGatheringState==='complete')done();};timer=setTimeout(done,5500);pc.addEventListener('icegatheringstatechange',check);});
 }
 class Connection extends Events{
  constructor(owner,remote,id,label,outgoing){
   super();this.owner=owner;this.peer=remote;this.id=id;this.label=label;this.open=false;this.closed=false;this.outgoing=outgoing;this.offer=null;this.answer=null;this.answering=false;this.applying=false;this.localCandidates=[];this.remoteCandidates=new Map();this.candidateChain=Promise.resolve();this.lastPhase='ice-new';
   this.pc=new RTCPeerConnection(owner.config);
   this.pc.onicecandidate=e=>{if(e.candidate&&!this.closed){const candidate=e.candidate.toJSON();if(this.localCandidates.length<64)this.localCandidates.push(candidate);if(this.pc.localDescription)void this.signal('candidate',null,[candidate]).catch(()=>{});}};
   this.pc.oniceconnectionstatechange=()=>{this.lastPhase='ice-'+this.pc.iceConnectionState;this.emit('progress',this.lastPhase);};
   this.pc.onconnectionstatechange=()=>{if(this.pc.connectionState==='failed')this.fail(Error('Direct WebRTC link failed (network/NAT)'));else if(this.pc.connectionState==='closed')this.close();};
   this.pc.ondatachannel=e=>{if(outgoing||this.dataChannel||e.channel.label!==label){e.channel.close();return;}this.attach(e.channel);};
   if(outgoing)this.attach(this.pc.createDataChannel(label,label==='flight'?{ordered:false,maxRetransmits:0}:{ordered:true}));
   this.timer=setTimeout(()=>{if(!this.open)this.fail(Error('WebRTC negotiation timed out'));},28000);
  }
  attach(ch){
   this.dataChannel=ch;
   ch.onopen=()=>{if(this.closed)return;this.open=true;clearTimeout(this.timer);clearInterval(this.retry);this.emit('open');};
   ch.onmessage=e=>{if(this.closed||typeof e.data!=='string'||e.data.length>256000)return;try{this.emit('data',JSON.parse(e.data));}catch{}};
   ch.onclose=()=>this.close();ch.onerror=()=>this.fail(Error('WebRTC data channel error'));
  }
  send(data){if(!this.open||this.closed)throw Error('Connection not open');this.dataChannel.send(JSON.stringify(data));}
  async signal(kind,sdp,candidates=this.localCandidates){await this.owner.publish({from:this.owner.id,to:this.peer,id:this.id,label:this.label,kind,sdp,candidates,at:Date.now()});}
  progress(phase){this.lastPhase=phase;this.emit('progress',phase);}
  async applyCandidates(list){
   for(const c of list||[]){const key=JSON.stringify(c);if(!this.remoteCandidates.has(key)&&this.remoteCandidates.size<128)this.remoteCandidates.set(key,{candidate:c,applied:false});}
   if(!this.pc.remoteDescription)return;
   this.candidateChain=this.candidateChain.then(async()=>{for(const entry of this.remoteCandidates.values()){if(entry.applied||this.closed)continue;entry.applied=true;try{await this.pc.addIceCandidate(entry.candidate);}catch(e){this.emit('progress','ice-candidate-rejected');}}});await this.candidateChain;
  }
  async negotiate(){
   try{this.progress('sending-offer');await this.pc.setLocalDescription(await this.pc.createOffer());if(this.closed)return;this.offer=this.pc.localDescription.sdp;await this.signal('offer',this.offer);
    this.retry=setInterval(()=>{if(!this.closed&&!this.open)void this.signal('offer',this.offer).catch(()=>{});},1100);
   }catch(e){this.fail(e);}
  }
  async receive(msg){
   if(this.closed)return;
   if(msg.kind==='candidate'){await this.applyCandidates(msg.candidates);return;}
   if(msg.kind==='offer'&&!this.outgoing){
    await this.applyCandidates(msg.candidates);
    if(this.answer){await this.signal('answer',this.answer);return;}
    if(this.answering)return;this.answering=true;
    try{this.progress('received-offer');await this.pc.setRemoteDescription({type:'offer',sdp:msg.sdp});await this.applyCandidates([]);await this.pc.setLocalDescription(await this.pc.createAnswer());if(this.closed)return;this.answer=this.pc.localDescription.sdp;await this.signal('answer',this.answer);this.progress('sent-answer');this.retry=setInterval(()=>{if(!this.closed&&!this.open)void this.signal('answer',this.answer).catch(()=>{});},1100);}
    catch(e){this.fail(e);}
   }else if(msg.kind==='answer'&&this.outgoing){
    await this.applyCandidates(msg.candidates);
    if(this.pc.remoteDescription||this.applying)return;
    this.applying=true;try{this.progress('received-answer');await this.pc.setRemoteDescription({type:'answer',sdp:msg.sdp});await this.applyCandidates([]);}catch(e){this.fail(e);}finally{this.applying=false;}
   }
  }
  fail(e){if(this.closed)return;this.emit('error',e);this.close();}
  close(){if(this.closed)return;this.closed=true;this.open=false;clearTimeout(this.timer);clearInterval(this.retry);try{this.dataChannel?.close();this.pc.close();}catch{}this.owner.connections.delete(this.id);this.emit('close');}
 }
 // A virtual channel over encrypted WebSocket/MQTT. Control is ordered,
 // acknowledged by the recipient, deduplicated and bounded; flight is latest-only.
 class RelayConnection extends Events{
  constructor(owner,remote,id,label,outgoing){
   super();this.owner=owner;this.peer=remote;this.id=id;this.label=label;this.outgoing=outgoing;this.open=false;this.closed=false;this.tx=0;this.rx=0;this.pending=new Map();this.inbox=new Map();this.bufferSize=0;this.lastSeen=performance.now();this.lastPing=0;
   this.timer=setInterval(()=>this.tick(),400);
   if(outgoing){this.deadline=performance.now()+12000;queueMicrotask(()=>this.signal('relay-open').catch(()=>{}));}
  }
  signal(kind,extra={}){return this.owner.publish({from:this.owner.id,to:this.peer,id:this.id,label:this.label,kind,...extra});}
  setOpen(){if(this.closed||this.open)return;this.open=true;this.lastSeen=performance.now();this.emit('open');}
  tick(){
   if(this.closed)return;const now=performance.now();
   if(!this.open){if(this.outgoing&&now>this.deadline){this.fail(Error('Host did not answer encrypted relay handshake'));return;}if(this.outgoing)void this.signal('relay-open').catch(()=>{});return;}
   if(now-this.lastSeen>15000){this.fail(Error('Encrypted relay heartbeat timed out'));return;}
   if(now-this.lastPing>4000){this.lastPing=now;void this.signal('relay-ping').catch(()=>{});}
   for(const [seq,p] of this.pending){if(now-p.first>12000){this.fail(Error('Reliable relay acknowledgement timed out'));return;}if(now-p.last>=650){p.last=now;void this.signal('relay-data',{seq,data:p.data}).catch(()=>{});}}
  }
  send(data){
   if(!this.open||this.closed)throw Error('Relay channel not open');
   const bytes=enc.encode(JSON.stringify(data)).length;if(bytes>256000)throw Error('Relay packet too large');
   if(this.label==='flight'){void this.signal('relay-flight',{seq:++this.tx,data}).catch(()=>{});return;}
   if(this.pending.size>=128||this.bufferSize+bytes>524288)throw Error('Reliable relay queue full');
   const seq=++this.tx,now=performance.now();this.pending.set(seq,{data,bytes,first:now,last:now});this.bufferSize+=bytes;
   void this.signal('relay-data',{seq,data}).catch(()=>{});
  }
  async receive(m){
   if(this.closed)return;this.lastSeen=performance.now();
   if(m.kind==='relay-open'&&!this.outgoing){this.setOpen();await this.signal('relay-accept');return;}
   if(m.kind==='relay-accept'&&this.outgoing){this.setOpen();return;}
   if(m.kind==='relay-close'){this.close(false);return;}
   if(!this.open)return;
   if(m.kind==='relay-ping'){await this.signal('relay-pong');return;}
   if(m.kind==='relay-pong')return;
   if(m.kind==='relay-ack'&&this.label==='control'){
    const p=this.pending.get(m.seq);if(p){this.pending.delete(m.seq);this.bufferSize-=p.bytes;}return;
   }
   if(m.kind==='relay-flight'&&this.label==='flight'){if(m.seq>this.rx){this.rx=m.seq;this.emit('data',m.data);}return;}
   if(m.kind==='relay-data'&&this.label==='control'){
    if(m.seq<=this.rx){await this.signal('relay-ack',{seq:m.seq});return;}
    if(m.seq>this.rx+128)return;
    if(!this.inbox.has(m.seq))this.inbox.set(m.seq,m.data);
    while(this.inbox.has(this.rx+1)){const n=++this.rx,value=this.inbox.get(n);this.inbox.delete(n);this.emit('data',value);void this.signal('relay-ack',{seq:n}).catch(()=>{});}
   }
  }
  fail(e){if(this.closed)return;this.emit('error',e);this.close();}
  close(notify=true){if(this.closed)return;this.closed=true;this.open=false;clearInterval(this.timer);if(notify)void this.signal('relay-close').catch(()=>{});this.pending.clear();this.inbox.clear();this.bufferSize=0;this.owner.connections.delete(this.id);this.emit('close');}
 }
 class EncryptedRoomPeer extends Events{
  constructor(id,{roomId,secret,config,urls=defaults,relay=false}){
   super();this.id=id||uid();this.config=config;this.relay=relay;this.roomId=roomId;this.secret=secret;this.urls=urls;this.clients=[];this.online=new Set();this.connections=new Map();this.destroyed=false;this.disconnected=true;this.opened=false;this.endedIds=new Map();
   void this.start().catch(e=>{if(!this.destroyed)this.emit('error',e);});
  }
  async start(){
   if(!win.mqtt?.connect||!crypto.subtle)throw Error('Encrypted signaling is unavailable');
   const [key,topic]=await Promise.all([digest('unified-'+(this.relay?'relay':'sdp')+'-key-v1:'+this.roomId+':'+this.secret),digest('unified-'+(this.relay?'relay':'sdp')+'-topic-v1:'+this.roomId+':'+this.secret)]);
   this.key=await crypto.subtle.importKey('raw',key,{name:'AES-GCM'},false,['encrypt','decrypt']);this.topic='unified737/'+(this.relay?'relay':'sdp')+'/v1/'+hex(topic);
   if(this.destroyed)return;
   for(const url of this.urls){
    let c;try{c=win.mqtt.connect(url,{clientId:'u'+uid().slice(0,20),protocolVersion:4,clean:true,keepalive:25,reconnectPeriod:2500,connectTimeout:7000,resubscribe:false,queueQoSZero:false});}catch{continue;}
    this.clients.push(c);
    c.on('connect',()=>{if(this.destroyed)return;c.subscribe(this.topic,{qos:0},(err,granted)=>{
     if(err||!granted?.length||granted[0].qos===128||this.destroyed||!c.connected)return;
     this.online.add(c);this.disconnected=false;if(!this.opened){this.opened=true;this.emit('open',this.id);}
    });});
    const offline=()=>{this.online.delete(c);if(!this.online.size&&!this.disconnected){this.disconnected=true;this.emit('disconnected');}};
    c.on('close',offline);c.on('offline',offline);c.on('error',()=>{});
    c.on('message',(topic,payload)=>{if(topic===this.topic&&payload.length<400000)void this.receive(payload.toString()).catch(()=>{});});
   }
   if(!this.clients.length)throw Error('No signaling endpoints available');
  }
  async publish(msg){
   if(this.destroyed)throw Error('Session closed');
   const iv=crypto.getRandomValues(new Uint8Array(12)),body=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode(this.topic)},this.key,enc.encode(JSON.stringify(msg)));
   const packet=JSON.stringify({v:1,i:b64(iv),c:b64(new Uint8Array(body))});
   for(const client of this.online)if(client.connected)client.publish(this.topic,packet,{qos:0,retain:false});
  }
  async receive(raw){
   if(this.destroyed||!this.key)return;
   const packet=JSON.parse(raw);if(packet.v!==1||typeof packet.i!=='string'||typeof packet.c!=='string')return;
   const iv=un64(packet.i);if(iv.length!==12)return;
   const clear=await crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData:enc.encode(this.topic)},this.key,un64(packet.c));
   const m=JSON.parse(dec.decode(clear));
   if(this.relay){await this.receiveRelay(m);return;}
   if(this.destroyed||m.to!==this.id||!validPeer(m.from)||m.from===this.id||!validId(m.id)||!['control','flight'].includes(m.label)||!['offer','answer','candidate'].includes(m.kind)||(m.kind!=='candidate'&&(typeof m.sdp!=='string'||m.sdp.length>100000))||!Array.isArray(m.candidates)||m.candidates.length>64||m.candidates.some(c=>!c||typeof c.candidate!=='string'||c.candidate.length>2048||!(c.sdpMid===null||typeof c.sdpMid==='string')||!(c.sdpMLineIndex===null||Number.isInteger(c.sdpMLineIndex))))return;
   let conn=this.connections.get(m.id);
   if(!conn){
    if(m.kind!=='offer'||this.connections.size>=72||this.endedIds.has(m.id))return;
    if(this.id.startsWith('unified737-')?m.label!=='control':m.label!=='flight'||m.from!=='unified737-'+this.roomId)return;
    conn=new Connection(this,m.from,m.id,m.label,false);this.track(conn);this.emit('connection',conn);
   }
   if(conn.peer===m.from&&conn.label===m.label)await conn.receive(m);
  }
  async receiveRelay(m){
   if(this.destroyed||!m||m.to!==this.id||!validPeer(m.from)||m.from===this.id||!validId(m.id)||!['control','flight'].includes(m.label)||!['relay-open','relay-accept','relay-close','relay-ping','relay-pong','relay-ack','relay-data','relay-flight'].includes(m.kind))return;
   if(['relay-ack','relay-data','relay-flight'].includes(m.kind)&&(!Number.isSafeInteger(m.seq)||m.seq<1))return;
   if(['relay-data','relay-flight'].includes(m.kind)&&(!m.data||typeof m.data!=='object'||enc.encode(JSON.stringify(m.data)).length>256000))return;
   let conn=this.connections.get(m.id);
   if(!conn){
    if(m.kind!=='relay-open'||this.connections.size>=72||this.endedIds.has(m.id))return;
    if(this.id.startsWith('unified737-')?m.label!=='control':m.label!=='flight'||m.from!=='unified737-'+this.roomId)return;
    conn=new RelayConnection(this,m.from,m.id,m.label,false);this.track(conn);this.emit('connection',conn);
   }
   if(conn.peer===m.from&&conn.label===m.label)await conn.receive(m);
  }
  track(conn){this.connections.set(conn.id,conn);conn.on('close',()=>{this.endedIds.set(conn.id,Date.now());if(this.endedIds.size>512)this.endedIds.delete(this.endedIds.keys().next().value);});}
  connect(remote,opts){if(this.destroyed||!validPeer(remote))throw Error('Invalid destination');const c=this.relay?new RelayConnection(this,remote,uid(),opts.label,true):new Connection(this,remote,uid(),opts.label,true);this.track(c);if(!this.relay)void c.negotiate();return c;}
  reconnect(){/* MQTT clients automatically reconnect and resubscribe. */}
  destroy(){if(this.destroyed)return;this.destroyed=true;for(const c of [...this.connections.values()])c.close();for(const c of this.clients)try{c.end(true);}catch{}this.online.clear();this.disconnected=true;}
 }
 win.B737EncryptedRoomPeer=EncryptedRoomPeer;
})(window);
