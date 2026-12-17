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
 // The source archive is a historical excerpt bundle; publish only the active calculator scope.
 const m=JSON.parse(execFileSync('unzip',['-p',z,'index.json'],{maxBuffer:4<<20}));
 const assetNames=pages=>Object.values(pages).flatMap(p=>Object.values(p)).map(x=>x.file);
 const all=assetNames(m.pages),entrySet=new Set(entries);
 if(m.version!=='099'||all.length!==entries.length-1||all.some(p=>!entrySet.has(p))||new Set(all).size!==all.length)throw new Error('Source chart index incomplete');
 // QRH Rev.06 PDF pages 466–537 form the -400 section; preserve original page numbers.
 const excluded=p=>Number(p)>=466&&Number(p)<=537;
 m.pages=Object.fromEntries(Object.entries(m.pages).filter(([page])=>!excluded(page)));
 m.version='102';
 const wanted=assetNames(m.pages);
 if(wanted.some(f=>excluded(f.split('-')[0])))throw new Error('Excluded variant chart leaked');
 fs.rmSync(output,{recursive:true,force:true});fs.mkdirSync(output,{recursive:true});
 execFileSync('unzip',['-q','-o',z,'*.webp','-x',...all.filter(f=>!wanted.includes(f)),'-d',output]);
 fs.writeFileSync(path.join(output,'index.json'),JSON.stringify(m));
 const actual=fs.readdirSync(output);
 if(actual.length!==wanted.length+1||wanted.some(f=>!fs.existsSync(path.join(output,f))))throw new Error('Published atlas differs from filtered manifest');
 console.log('QRH plates:',Object.keys(m.pages).length,'pages',wanted.length,'individual images');
}finally{fs.rmSync(tmp,{recursive:true,force:true})}
