'use strict';
// Actual Chromium/WebRTC integration, no Railway, no TURN, no simulator assets.
const {chromium}=require(process.env.PEER_PLAYWRIGHT_PATH||'playwright');
const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const adapter=`(async()=>{const p=window.B737PeerRoomV2,id='test-'+p.diagnostics().role+'-client';window.testPeer={events:[],ready:false,call:(action,data={})=>p.request(action,{roomId:p.diagnostics().roomId,client:id,...data})};await testPeer.call('cockpit');const f=p.feed();for(const n of ['roster','command','flight','scenario','shared'])f.addEventListener(n,e=>testPeer.events.push({name:n,data:JSON.parse(e.data)}));f.addEventListener('open',()=>testPeer.ready=true);})().catch(e=>window.testError=e.message);`;
const server=http.createServer((req,res)=>{const u=new URL(req.url,'http://127.0.0.1');const file=u.pathname.slice(1);if(file==='vendor/qrcode-generator-2.0.4.js'){res.writeHead(200,{'Content-Type':'application/javascript'});return res.end(fs.readFileSync(path.join(__dirname,'../../panel-mosaic-lab/cockpit/vendor/qrcode-generator-2.0.4.js')));}if(file==='peer-cockpit-v2.js'){res.writeHead(200,{'Content-Type':'application/javascript'});return res.end(adapter);}if(['peer-authority-v2.js','peer-room-v2.js'].includes(file)){res.writeHead(200,{'Content-Type':'application/javascript'});return res.end(fs.readFileSync(path.join(__dirname,file)));}res.writeHead(200,{'Content-Type':'text/html'});res.end('<!doctype html><button data-crew-open>Room</button><script src="/vendor/qrcode-generator-2.0.4.js" defer></script><script src="/peer-authority-v2.js" defer></script><script src="/peer-room-v2.js" defer></script>');});
(async()=>{let browser;try{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const base='http://127.0.0.1:'+server.address().port+'/';
 browser=await chromium.launch({headless:true,args:['--disable-features=WebRtcHideLocalIpsWithMdns']});const c=await browser.newContext(),f=await browser.newContext(),cp=await c.newPage(),fp=await f.newPage();
 await cp.goto(base);await cp.locator('[data-crew-open]').click();await cp.locator('[data-p=host]').click();await cp.waitForFunction(()=>document.querySelector('[data-p=output]').value.length>0,null,{timeout:30000});const offer=await cp.locator('[data-p=output]').inputValue();assert.match(offer,/^U3Z\./);await cp.locator('[data-p=qr] canvas').waitFor({state:'visible'});assert.ok(offer.length<3000);await cp.locator('[data-p=expandqr]').click();const large=cp.locator('#peerLargeQR canvas');await large.waitFor({state:'visible'});const bounds=await large.boundingBox();assert.ok(bounds.width>=450,'QR must be large on desktop');assert.equal(bounds.width,bounds.height);const colors=await large.evaluate(c=>{const ctx=c.getContext('2d'),d=ctx.getImageData(0,0,c.width,c.height).data;let black=0,white=0,other=0;for(let i=0;i<d.length;i+=4){if(d[i]===0&&d[i+1]===0&&d[i+2]===0&&d[i+3]===255)black++;else if(d[i]===255&&d[i+1]===255&&d[i+2]===255&&d[i+3]===255)white++;else other++;}return {black,white,other};});assert.ok(colors.black>0&&colors.white>0);assert.equal(colors.other,0);await cp.locator('[data-close-qr]').click();console.log('QR_LARGE_CLEAR_PASS width='+bounds.width+' black/white only');
 await fp.goto(base+'#peer='+encodeURIComponent(offer));await fp.locator('[data-p=join]').click();await fp.waitForFunction(()=>document.querySelector('[data-p=output]').value.length>0,null,{timeout:30000});const answer=await fp.locator('[data-p=output]').inputValue();assert.match(answer,/^U3Z\./);await fp.locator('[data-p=qr] canvas').waitFor({state:'visible'});console.log('QR_COMPRESSED_OFFER_CHARS='+offer.length+' ANSWER_CHARS='+answer.length);
 assert.equal(await fp.evaluate(()=>location.hash),'');await cp.locator('[data-p=input]').fill(answer);await cp.locator('[data-p=answer]').click();
 for(const page of [cp,fp])await page.waitForFunction(()=>window.testPeer?.ready===true,null,{timeout:30000});
 const call=(page,action,data)=>page.evaluate(({action,data})=>testPeer.call(action,data),{action,data});
 const cmd=(page,n,value)=>call(page,'command',{commands:[{requestId:'test-command-'+n,command:{type:'toggle',id:'battery',value}}]});
 let results=[];for(let i=0;i<100;i++){const result=await cmd(i%2?fp:cp,i,i%2?'ON':'OFF');results.push(result.results[0].sequence);}assert.deepEqual(results,Array.from({length:100},(_,i)=>i+1));
 for(const page of [cp,fp])await page.waitForFunction(()=>testPeer.events.filter(e=>e.name==='command').length===100);
 const state=await call(fp,'cockpit',{});assert.equal(state.shared.overhead.toggles.battery,'ON');
 // Exercise real simultaneous traffic from both seats, including changes
 // to the same switch. Captain's assigned sequence is the only order.
 const burst=await Promise.all([cp,fp].map((page,seat)=>call(page,'command',{commands:Array.from({length:24},(_,n)=>({requestId:'burst-seat-'+seat+'-'+n,command:{type:'toggle',id:'battery',value:(seat+n)%2?'ON':'OFF'}}))})));
 const seq=burst.flatMap(b=>b.results.map(x=>x.sequence)).sort((a,b)=>a-b);
 assert.deepEqual(seq,Array.from({length:48},(_,n)=>101+n));
 for(const page of [cp,fp])await page.waitForFunction(()=>testPeer.events.filter(e=>e.name==='command').length===148);
 const views=await Promise.all([cp,fp].map(page=>page.evaluate(()=>testPeer.events.filter(e=>e.name==='command').map(e=>[e.data.sequence,e.data.value]))));
 assert.deepEqual(views[0],views[1]);assert.equal((await call(fp,'cockpit',{})).shared.overhead.toggles.battery,views[0].at(-1)[1]);
 await cp.waitForFunction(()=>B737PeerRoomV2.diagnostics().telemetry==='open');
 for(let i=0;i<25;i++)await call(cp,'flight',{state:{altitudeFt:1000+i,iasKt:150},paused:false});
 await fp.waitForFunction(()=>testPeer.events.some(e=>e.name==='flight'&&e.data.state.altitudeFt>=1000));
 const d=await cp.evaluate(()=>B737PeerRoomV2.diagnostics());assert.ok(d.flightSent>0);assert.ok(d.controlSent>0);
 console.log('P2P_BROWSER_PASS: 100 alternating plus 48 simultaneous ordered switch commands, invite fragment, two independent Chromium contexts and separate flight data channel; local synthetic cockpit only. '+JSON.stringify(d));
 }finally{await browser?.close();server.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
