'use strict';
const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require(process.env.PEER_PLAYWRIGHT_PATH||'playwright');
const mqttMode=!!process.env.UNIFIED_MQTT_BUNDLE;
const publicMode=process.env.UNIFIED_PUBLIC_SIGNAL==='1';
const directMqtt=process.env.UNIFIED_DIRECT_MQTT==='1';
const adapter=`(async()=>{const p=window.B737PeerRoomV2,d=p.diagnostics(),id=d.client;window.testPeer={events:[],ready:false,call:(action,data={})=>p.request(action,{roomId:d.roomId,client:id,...data})};await testPeer.call('cockpit');const f=p.feed();for(const n of ['roster','command','flight','scenario','shared'])f.addEventListener(n,e=>testPeer.events.push({name:n,data:JSON.parse(e.data)}));f.addEventListener('open',()=>testPeer.ready=true);})().catch(e=>window.testError=e.message);`;
const server=http.createServer((req,res)=>{const file=new URL(req.url,'http://127.0.0.1').pathname.slice(1);res.setHeader('Cache-Control','no-store');
 if(file==='peer-cockpit-v4.js'){res.setHeader('Content-Type','application/javascript');return res.end(adapter);}
 if(file==='vendor/mqtt-5.10.4.min.js'){res.setHeader('Content-Type','application/javascript');return res.end(fs.readFileSync(process.env.UNIFIED_MQTT_BUNDLE));}
 if(file==='peerjs.js'){res.setHeader('Content-Type','application/javascript');return res.end(fs.readFileSync(process.env.UNIFIED_PEERJS_BUNDLE));}
 if(file==='qrcode.js'){res.setHeader('Content-Type','application/javascript');return res.end(fs.readFileSync(path.join(__dirname,'../../panel-mosaic-lab/cockpit/vendor/qrcode-generator-2.0.4.js')));}
 if(['peer-authority-v4.js','peer-room-v4.js','peer-mqtt-signal-v4.js'].includes(file)){res.setHeader('Content-Type','application/javascript');return res.end(fs.readFileSync(path.join(__dirname,file)));}
 res.setHeader('Content-Type','text/html');res.end('<!doctype html><button data-crew-open>Room</button><script>'+(publicMode?'':mqttMode?'window.B737RoomMqttTestBrokers=["ws://127.0.0.1:1/mqtt","ws://"+location.host+"/mqtt"];window.B737PrivateRoomTestSignal={host:"127.0.0.1",port:1,secure:false};':'window.B737PrivateRoomTestSignal={host:"127.0.0.1",port:9000,path:"/unified-test",secure:false,config:{iceServers:[]}};')+(mqttMode&&!directMqtt?'window.RTCPeerConnection=class{constructor(){throw Error("WebRTC disabled for relay regression")}};':directMqtt?'window.B737RoomDirectMqttTest=true;':'')+'window.B737AircraftProfileStore={get:()=>({family:"B737-400"}),set:p=>window.hostProfile=p};window.addEventListener("b737:crew-enter",()=>window.crewEntered=true);</script><script src="/qrcode.js" defer></script><script src="/peerjs.js" defer></script><script src="/peer-authority-v4.js" defer></script><script src="/peer-room-v4.js" defer></script>');});
let broker,wss;if(mqttMode&&!publicMode){broker=require('aedes')();const ws=require('ws');wss=new ws.WebSocketServer({server,path:'/mqtt'});wss.on('connection',socket=>broker.handle(ws.createWebSocketStream(socket)));}
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port+'/';const browser=await chromium.launch({headless:true});try{
 const page=async()=>{const c=await browser.newContext();const p=await c.newPage();p.on('pageerror',e=>console.error('PAGE',e.message));return p;};
 const ready=p=>p.waitForFunction(()=>window.testPeer?.ready===true,null,{timeout:publicMode?60000:35000});
 const host=await page();await host.goto(base);await host.locator('[data-crew-open]').click();await host.locator('[data-p=role]').selectOption('captain');await host.locator('[data-p=primary]').click();await ready(host);
 const copy=host.locator('[data-p=copy]');await copy.waitFor({state:'visible'});const invite=await copy.getAttribute('data-invite');assert.match(invite,/#room=[a-f0-9]{32}\.[a-f0-9]{32}(?:\.[mr])?$/);if(mqttMode&&!publicMode)assert.equal(await host.evaluate(()=>B737PeerRoomV2.diagnostics().transport),directMqtt?'mqtt':'relay');
 assert.ok(await host.locator('[data-p=qr] canvas').isVisible());assert.equal(await host.locator('textarea').count(),0);
 async function join(role){const p=await page();await p.goto(invite);await p.locator('[data-p=role]').selectOption(role);const begin=Date.now();await p.locator('[data-p=primary]').click();await ready(p);await p.waitForFunction(()=>!document.querySelector('#peerRoomDialog').open);assert.equal(await p.evaluate(()=>window.crewEntered),true);console.log('JOIN '+role+' '+(Date.now()-begin)+'ms '+JSON.stringify(await p.evaluate(()=>B737PrivateRoomJoinDiagnostics().trace)));assert.equal(await p.evaluate(()=>window.hostProfile.family),'B737-400');return p;}
 const fo=await join('firstOfficer');await fo.locator('[data-peer-start]').click();await host.waitForFunction(()=>B737PeerRoomV2.diagnostics().started);
 const call=(p,action,data)=>p.evaluate(({action,data})=>testPeer.call(action,data),{action,data});
 if(publicMode){const r=await call(fo,'command',{commands:[{requestId:'public-smoke-0001',command:{type:'toggle',id:'test-switch',value:'ON'}}]});assert.equal(r.results[0].sequence,1);await host.waitForFunction(()=>testPeer.events.some(e=>e.name==='command'&&e.data.id==='test-switch'));console.log('PASS PUBLIC ROOM TRANSPORT: '+await host.evaluate(()=>B737PeerRoomV2.diagnostics().transport));await host.locator('[data-peer-room]').click();host.once('dialog',d=>d.accept());await host.locator('[data-p=end]').click();await fo.waitForFunction(()=>B737PeerRoomV2.diagnostics().active===false);return;}
 for(let i=0;i<100;i++){const r=await call(i%2?fo:host,'command',{commands:[{requestId:'browser-'+String(i).padStart(8,'0'),command:{type:'toggle',id:'test-switch',value:i%2?'ON':'OFF'}}]});assert.equal(r.results[0].sequence,i+1);}
 for(const p of [host,fo])await p.waitForFunction(()=>testPeer.events.filter(e=>e.name==='command').length===100);
 const inst=await join('instructor'),obs=await join('observer'),obs2=await join('observer');
 assert.equal(await copy.getAttribute('data-invite'),invite);
 for(const p of [inst,obs,obs2]){assert.equal(await p.evaluate(()=>B737PeerRoomV2.diagnostics().started),true);assert.equal(await p.evaluate(()=>testPeer.events.filter(e=>e.name==='shared').at(-1).data.overhead.toggles['test-switch']),'ON');}
 const fault=await call(inst,'command',{commands:[{requestId:'fault-00000001',command:{type:'failure',id:'electrical.test',value:true}}]});assert.ok(fault.results[0].sequence);
 for(const p of [host,fo,obs,obs2])await p.waitForFunction(()=>testPeer.events.some(e=>e.name==='command'&&e.data.type==='failure'));
 await assert.rejects(call(obs,'command',{commands:[{requestId:'readonly-00001',command:{type:'toggle',id:'test-switch',value:'OFF'}}]}),/read only/);
 await host.waitForFunction(()=>B737PeerRoomV2.diagnostics().telemetry>=4);
 await call(host,'flight',{state:{altitudeFt:12345,iasKt:240},paused:false});for(const p of [fo,inst,obs,obs2])await p.waitForFunction(()=>testPeer.events.some(e=>e.name==='flight'&&e.data.state.altitudeFt===12345));
 await host.locator('[data-peer-room]').click();host.once('dialog',d=>d.accept());await host.locator('[data-p=end]').click();
 for(const p of [fo,inst,obs,obs2])await p.waitForFunction(()=>B737PeerRoomV2.diagnostics().active===false);
 console.log('PASS V4 room transport: role-only QR join, start, 100 ordered controls, same invitation for instructor and observers, profile and late shared state, independent telemetry, close.');
 }finally{await browser.close();wss?.close();broker?.close();server.close();}})().catch(e=>{console.error(e);wss?.close();broker?.close();server.close();process.exitCode=1;});
