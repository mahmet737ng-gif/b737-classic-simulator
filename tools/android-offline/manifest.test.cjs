'use strict';
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),a=require('node:assert/strict'),t=require('node:test');
const {make,OUT,REQUIRED}=require('./manifest.cjs');
t.test('Android manifest covers qualified public runtime only and excludes its own previous version',()=>{
 const d=fs.mkdtempSync(path.join(os.tmpdir(),'qrh-android-manifest-test-'));
 try{
  for(const k of [...REQUIRED,'audio/engine.mp3','docs/unrelated.pdf','gateway/cache.json','android-app/app/signing-info.txt','test.js.test.js',OUT]){
   const f=path.join(d,k);fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,k);
  }
  const r=make(d,'a'.repeat(40));a.deepEqual(r.files.map(x=>x.path),['audio/engine.mp3',...REQUIRED.slice().sort()]);
  const json=JSON.parse(fs.readFileSync(path.join(d,OUT)));a.equal(json.schema,1);a.equal(json.revision,'a'.repeat(40));
  for(const x of json.files){a.equal(x.size,Buffer.byteLength(x.path));a.match(x.sha256,/^[a-f0-9]{64}$/);}
 }finally{fs.rmSync(d,{recursive:true,force:true});}
});
