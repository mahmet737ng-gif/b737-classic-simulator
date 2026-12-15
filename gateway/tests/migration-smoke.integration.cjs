'use strict';
// Deliberately isolated CI only. Never run against production.
const assert=require('node:assert/strict'),crypto=require('node:crypto'),{spawn}=require('node:child_process'),path=require('node:path');
const {Pool}=require('pg'),Nav=require('../iran-navdata-v2.js');
const {setTimeout:delay}=require('node:timers/promises');
const BASE='http://127.0.0.1:3100';
const db='postgresql://ci:fixture-only@127.0.0.1:5432/unified_migration_test';
assert.equal(process.env.DATABASE_URL,db,'Refuse to run smoke test against any other database');
const secret=()=>crypto.randomBytes(20).toString('hex');
const ownerPass=secret(),guestPass=secret();
function verifier(pass){const salt=crypto.randomBytes(16).toString('hex');return 'scrypt:'+salt+':'+crypto.scryptSync(pass,salt,64).toString('hex');}
async function request(route,cookie='',options={}){
 const response=await fetch(BASE+route,{...options,redirect:'manual',signal:options.signal||AbortSignal.timeout(15000),
  headers:{...(cookie?{Cookie:cookie}:{}),...(options.headers||{})}});
 return response;
}
async function login(username,password,expected='/'){
 const response=await request('/api/login','',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({username,password})});
 assert.equal(response.status,303);assert.equal(response.headers.get('location'),expected);
 const cookie=response.headers.getSetCookie().map(x=>x.split(';')[0]).join('; ');
 if(expected==='/')assert.match(cookie,/ata24_session=/);else assert.ok(!cookie.includes('ata24_session='));
 return cookie;
}
async function post(route,cookie,body,code=200){
 const r=await request('/api/crew/'+route,cookie,{method:'POST',headers:{Origin:BASE,'Content-Type':'application/json'},body:JSON.stringify(body)});
 assert.equal(r.status,code,'Crew '+route+' HTTP '+r.status);return r.json();
}
async function seed(){
 const pool=new Pool({connectionString:db});
 try{
  const nav=Nav.create(pool);await nav.initialize();
  const pts=[{airway:'A1',sequence:1,ident:'AAA',lat:32,lon:51},{airway:'A1',sequence:2,ident:'BBB',lat:33,lon:51}];
  const airports=Object.fromEntries(['OIII','OIFM','OIMM','OISS'].map(icao=>[icao,{icao,version:'AIRAC 2611',runways:Object.fromEntries(['11L','11R','29L','29R'].map(r=>[r,{lat:32,lon:51,alt:1000}])),procedures:[{kind:'SID',name:'TEST1A',runway:'29L',legs:[{Name:'AAA',Type:'Normal',Latitude:'32',Longitude:'51'}]}],approaches:[]}]));
  await nav.importData({schema:Nav.SCHEMA,cycle:Nav.CYCLE,training_only:true,procedures:{airports},enroute:{metadata:{cycle:Nav.CYCLE},fixes:pts,navaids:[pts[0]],airports:[{icao:'OIII',lat:32,lon:51}],airways:pts,airway_segments:[{airway:'A1',points:pts}],airway_edges:[{airway:'A1'}]}});
 }finally{await pool.end();}
}
async function main(){
 await seed();
 const child=spawn(process.execPath,['server.js'],{cwd:path.join(__dirname,'..'),env:{...process.env,PORT:'3100',NODE_ENV:'test',CREW_ORIGIN:'http://127.0.0.1',LAB_USER:'ci-reviewer',LAB_PASSWORD_SCRYPT:verifier(guestPass),LAB_TAREGH_PASSWORD_SCRYPT:verifier(ownerPass),LAB_ADDITIONAL_USERS_JSON:'{}'},stdio:['ignore','pipe','pipe']});
 let output='';for(const stream of [child.stdout,child.stderr])stream.on('data',d=>{output=(output+d.toString()).slice(-8000);});
 const subscriptions=[];
 try{
  let ready=false;
  for(let i=0;i<60;i++){if(child.exitCode!==null)break;try{const r=await request('/healthz');if(r.ok){ready=true;break;}}catch{}await delay(500);}
  assert.ok(ready,'Gateway health check did not start');
  const unauth=await request('/panel-mosaic-lab/unified/');assert.equal(unauth.status,303);assert.match(unauth.headers.get('location'),/login/);
  assert.equal((await request('/api/iran-navdata/status')).status,401);
  await login('ci-reviewer','invalid-fixture','/login?e=invalid');
  const captain=await login('Taregh',ownerPass),fo=await login('ci-reviewer',guestPass);
  assert.equal((await request('/user-panel/',captain)).status,200);
  assert.equal((await request('/user-panel/',fo)).status,403);
  assert.deepEqual(await (await request('/api/user-panel/access',captain)).json(),{owner:true});
  assert.deepEqual(await (await request('/api/user-panel/access',fo)).json(),{owner:false});
  assert.equal((await request('/panel-mosaic-lab/unified/',captain)).status,200);
  const navStatus=await request('/api/iran-navdata/status',fo);assert.equal(navStatus.status,200);assert.equal((await navStatus.json()).cycle,Nav.CYCLE);
  const airport=await request('/api/iran-navdata/airport?icao=OIII',fo);assert.equal(airport.status,200);
  const airway=await request('/api/iran-navdata/airway?via=A1&from=AAA&to=BBB',fo);assert.equal(airway.status,200);assert.deepEqual((await airway.json()).points.map(x=>x.ident),['AAA','BBB']);
  console.log('PASS isolated login, owner-only User Panel, authenticated cockpit and synthetic PostgreSQL navdata');
  const room=await post('create',captain,{role:'captain'});assert.equal(room.role,'captain');assert.ok(room.roomId&&room.roomInvite);
  const joined=await post('join',fo,{roomId:room.roomId,invite:room.roomInvite,role:'firstOfficer'});assert.equal(joined.role,'firstOfficer');
  const common={roomId:room.roomId};
  async function subscribe(cookie){
   const controller=new AbortController();subscriptions.push(controller);
   const r=await request('/api/crew/events?room='+encodeURIComponent(room.roomId)+'&cockpit=1',cookie,{signal:controller.signal});
   assert.equal(r.status,200);return r.body.getReader();
  }
  async function observed(reader,seq){
   let buf='';const decoder=new TextDecoder();
   for(let i=0;i<100;i++){const {done,value}=await reader.read();assert.equal(done,false);buf+=decoder.decode(value,{stream:true});
    const frames=buf.split(/\r?\n\r?\n/);buf=frames.pop();
    for(const frame of frames){if(!frame.includes('event: command'))continue;const line=frame.split('\n').find(x=>x.startsWith('data:'));if(line&&JSON.parse(line.slice(5)).sequence===seq)return;}
   }
   throw Error('Command not received over SSE');
  }
  const capReader=await subscribe(captain),foReader=await subscribe(fo);
  const timeout=setTimeout(()=>subscriptions.forEach(x=>x.abort()),15000);
  try{
   const first=await post('command',captain,{...common,client:'captain-fixture-01',command:{type:'toggle',id:'battery-master',value:'ON'}});
   const capState=await post('cockpit',fo,common);assert.equal(capState.shared.overhead.toggles['battery-master'],'ON');
   await observed(foReader,first.sequence);
   const second=await post('command',fo,{...common,client:'firstofficer-fixture-01',command:{type:'mcpValue',id:'heading',value:123}});
   const foState=await post('cockpit',captain,common);assert.ok(foState.shared.controls.some(x=>x.type==='mcpValue'&&x.id==='heading'&&x.value===123));
   await observed(capReader,second.sequence);
  }finally{clearTimeout(timeout);}
  console.log('PASS two independent authenticated clients, room invite, CAPT/FO seats, bidirectional Overhead/MCP and real SSE delivery');
 }catch(e){console.error(output);throw e;}
 finally{subscriptions.forEach(x=>x.abort());child.kill('SIGTERM');}
}
main().catch(e=>{console.error(e.stack);process.exitCode=1;});
