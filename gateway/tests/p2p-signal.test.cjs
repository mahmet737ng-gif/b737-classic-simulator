'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),http=require('node:http'),{createSignalHandler}=require('../p2p-signal.js');
test('ephemeral single-use invite; wrong origin/host, TTL, capacity and automatic answer',async t=>{
 let time=0;const origin='https://mahmet737ng-gif.github.io',handle=createSignalHandler({origin,now:()=>time,ttl:1000,maxRooms:1});
 const server=http.createServer((req,res)=>handle(req,res,new URL(req.url,'http://localhost')).catch(()=>{res.writeHead(500);res.end();}));
 await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>server.close());const base='http://127.0.0.1:'+server.address().port+'/api/p2p-signal/';
 async function call(action,data,o=origin){const res=await fetch(base+action,{method:'POST',headers:{Origin:o,'Content-Type':'application/json'},body:JSON.stringify(data)});return [res.status,await res.json()];}
 const offer='U3Z.ABC',answer='U3Z.DEF';assert.equal((await call('create',{offer},'https://evil.invalid'))[0],403);
 const [status,room]=await call('create',{offer});assert.equal(status,201);assert.match(room.id,/^[A-Za-z0-9_-]{22}$/);assert.notEqual(room.id,room.host);
 assert.equal((await call('create',{offer}))[0],429);assert.deepEqual(await call('offer',{id:room.id}),[200,{offer}]);assert.equal((await call('poll',{id:room.id,host:room.id}))[0],403);
 assert.deepEqual(await call('poll',{id:room.id,host:room.host}),[200,{answer:null}]);assert.equal((await call('answer',{id:room.id,answer}))[0],200);assert.equal((await call('answer',{id:room.id,answer}))[0],409);
 assert.deepEqual(await call('poll',{id:room.id,host:room.host}),[200,{answer}]);assert.equal((await call('close',{id:room.id,host:room.host}))[0],200);assert.equal((await call('offer',{id:room.id}))[0],404);
 const [,next]=await call('create',{offer});time=1001;assert.equal((await call('offer',{id:next.id}))[0],404);
});
