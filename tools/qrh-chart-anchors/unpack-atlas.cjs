'use strict';
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const os=require('node:os');
const {execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'../..');
const output=path.join(root,'web-dist/panel-mosaic-lab/calculator/qrh-plates');
const files=fs.readdirSync(path.join(__dirname,'atlas-parts')).filter(p=>/^part-\d{3}$/.test(p)).sort();
if(!files.length||files.some((p,i)=>p!=='part-'+String(i).padStart(3,'0')))throw new Error('Chart archive parts missing or out of sequence');
const bytes=Buffer.concat(files.map(p=>fs.readFileSync(path.join(__dirname,'atlas-parts',p))));
const digest=crypto.createHash('sha256').update(bytes).digest('hex');
if(digest!==fs.readFileSync(path.join(__dirname,'atlas-archive.sha256'),'utf8').trim())throw new Error('Chart archive hash mismatch');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'qrh-plates-'));
try{
 const z=path.join(tmp,'charts.zip');fs.writeFileSync(z,bytes);
 const entries=execFileSync('unzip',['-Z1',z],{encoding:'utf8'}).trim().split('\n');
 if(entries.some(p=>!(p==='index.json'||/^\d{3}-[a-z0-9-]+\.webp$/.test(p)))||new Set(entries).size!==entries.length)throw new Error('Unexpected public atlas asset');
 fs.mkdirSync(output,{recursive:true});execFileSync('unzip',['-q','-o',z,'-d',output]);
 const m=JSON.parse(fs.readFileSync(path.join(output,'index.json')));
 const wanted=Object.values(m.pages).flatMap(p=>Object.values(p)).map(x=>x.file);
 if(m.version!=='099'||wanted.length!==entries.length-1||wanted.some(p=>!entries.includes(p))||new Set(wanted).size!==wanted.length)throw new Error('Source chart index incomplete');
 console.log('QRH plates:',Object.keys(m.pages).length,'pages',wanted.length,'individual images');
}finally{fs.rmSync(tmp,{recursive:true,force:true})}
