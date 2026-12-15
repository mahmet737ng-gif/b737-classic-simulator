'use strict';
const {randomBytes,timingSafeEqual}=require('node:crypto');
function createSignalHandler({origin='https://mahmet737ng-gif.github.io',now=Date.now,ttl=300000,maxRooms=128}={}){
 const rooms=new Map(),creates=new Map(),token=()=>randomBytes(16).toString('base64url');
 const valid=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{22}$/.test(x);
 const packet=x=>typeof x==='string'&&x.length<=24000&&/^U3[ZN]\.[A-Za-z0-9_-]+$/.test(x);
 const same=(a,b)=>valid(a)&&valid(b)&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
 function clean(){for(const [k,v] of rooms)if(v.until<=now())rooms.delete(k);for(const [k,v] of creates)if(v.until<=now())creates.delete(k);}
 function json(res,status,data){res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(data));}
 async function body(req){let size=0,chunks=[];for await(const chunk of req){size+=chunk.length;if(size>26000)throw Error('Too large');chunks.push(chunk);}return JSON.parse(Buffer.concat(chunks).toString('utf8'));}
 return async function signal(req,res,url){
  const prefix='/api/p2p-signal/';if(!url.pathname.startsWith(prefix))return false;
  if(req.headers.origin!==origin){json(res,403,{error:'Origin denied'});return true;}
  res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Vary','Origin');res.setHeader('Access-Control-Allow-Methods','POST, OPTIONS');res.setHeader('Access-Control-Allow-Headers','Content-Type');
  if(req.method==='OPTIONS'){res.writeHead(204);res.end();return true;}
  if(req.method!=='POST'||!/^application\/json(?:;|$)/i.test(req.headers['content-type']||'')){json(res,405,{error:'POST JSON required'});return true;}
  clean();let data;try{data=await body(req);}catch(e){if(!res.destroyed)json(res,400,{error:'Invalid request'});return true;}
  if(!data||typeof data!=='object'||Array.isArray(data)){json(res,400,{error:'Invalid request'});return true;}
  const action=url.pathname.slice(prefix.length);
  if(action==='create'){
   if(!packet(data.offer)){json(res,400,{error:'Invalid offer'});return true;}
   const ip=String(req.headers['x-forwarded-for']||req.socket.remoteAddress||'unknown').split(',').pop().trim().slice(0,80),bucket=creates.get(ip)||{count:0,until:now()+60000};
   if(bucket.count>=8||rooms.size>=maxRooms||creates.size>=1024&&!creates.has(ip)){json(res,429,{error:'Invitation capacity reached'});return true;}
   bucket.count++;creates.set(ip,bucket);let id;do{id=token();}while(rooms.has(id));
   const host=token();rooms.set(id,{host,offer:data.offer,answer:null,until:now()+ttl});json(res,201,{id,host});return true;
  }
  const room=valid(data.id)&&rooms.get(data.id);
  if(!room){json(res,404,{error:'Invitation expired or not found'});return true;}
  if(action==='offer'){if(room.answer){json(res,409,{error:'Invitation already used'});return true;}json(res,200,{offer:room.offer});return true;}
  if(action==='answer'){if(room.answer||!packet(data.answer)){json(res,409,{error:'Invitation used or invalid answer'});return true;}room.answer=data.answer;room.offer=null;json(res,200,{ok:true});return true;}
  if(action==='poll'){if(!same(data.host,room.host)){json(res,403,{error:'Host credential required'});return true;}json(res,200,{answer:room.answer});return true;}
  if(action==='close'){if(!same(data.host,room.host)){json(res,403,{error:'Host credential required'});return true;}rooms.delete(data.id);json(res,200,{ok:true});return true;}
  json(res,404,{error:'Unknown action'});return true;
 };
}
module.exports={createSignalHandler};
