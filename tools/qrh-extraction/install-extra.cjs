'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto'),{execFileSync}=require('node:child_process');
const dir=path.join(__dirname,'extra-parts');
const names=fs.readdirSync(dir).filter(x=>/^part-\d{3}$/.test(x)).sort();
if(!names.length||names.some((f,i)=>f!=='part-'+String(i).padStart(3,'0')))throw Error('QRH supplement parts missing');
const bytes=Buffer.concat(names.map(n=>fs.readFileSync(path.join(dir,n))));
if(crypto.createHash('sha256').update(bytes).digest('hex')!==fs.readFileSync(path.join(__dirname,'extra.sha256'),'utf8').trim())throw Error('QRH supplement digest mismatch');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'qrh-supplement-'));
try{
 const z=path.join(tmp,'supplement.zip');fs.writeFileSync(z,bytes);
 const entries=execFileSync('unzip',['-Z1',z],{encoding:'utf8'}).trim().split('\n');
 if(new Set(entries).size!==entries.length||entries.some(n=>n!=='index.json'&&!/^\d{3}-[a-z-]+\.webp$/.test(n)))throw Error('Unexpected QRH asset name');
 const m=JSON.parse(execFileSync('unzip',['-p',z,'index.json']));
 const pages=Object.entries(m.pages);
 if(m.version!=='103'||m.sourceHash!=='47a1b08adaa55d36f8f6ebe1a00d85b14128f467109a0b943a9138ef2f270b3b'||pages.some(([p])=>Number(p)<363||Number(p)>811||(Number(p)>=466&&Number(p)<=537)))throw Error('QRH supplement revision or scope mismatch');
 const wanted=pages.flatMap(([p,by])=>Object.values(by).map(a=>{if(!a.file.startsWith(p+'-')||a.folder!=='qrh-extra')throw Error('QRH image page mismatch');return a.file}));
 if(wanted.length!==entries.length-1||new Set(wanted).size!==wanted.length||wanted.some(f=>!entries.includes(f)))throw Error('QRH supplement manifest mismatch');
 const out=path.resolve(__dirname,'../../web-dist/panel-mosaic-lab/calculator/qrh-extra');
 fs.rmSync(out,{force:true,recursive:true});fs.mkdirSync(out,{recursive:true});
 execFileSync('unzip',['-q','-o',z,'-d',out]);
 // Only the relevant printed LRC rule excerpts supplement the original
 // atlas; the private QRH PDF is never a Pages asset.
 const sourceNotes=path.join(__dirname,'lrc-notes');
 const notes=JSON.parse(fs.readFileSync(path.join(sourceNotes,'index.json'),'utf8'));
 const notePages=['419','463','593','639','693','751','809'];
 if(notes.version!=='103'||notes.sourceHash!==m.sourceHash||
  JSON.stringify(Object.keys(notes.pages).sort())!==JSON.stringify(notePages))throw Error('LRC notes scope mismatch');
 for(const p of notePages){
  const n=notes.pages[p],a=n['lrc-apu'];
  if(Object.keys(n).length!==1||a.file!==p+'-lrc-apu.webp'||a.folder!=='qrh-extra'||m.pages[p]?.['lrc-apu'])
   throw Error('LRC source note plate mismatch: '+p);
  fs.copyFileSync(path.join(sourceNotes,a.file),path.join(out,a.file));
  m.pages[p]={...m.pages[p],...n};
 }
 fs.writeFileSync(path.join(out,'index.json'),JSON.stringify(m));

 console.log('Verified QRH extra pages:',pages.length,'crops:',wanted.length);
}finally{fs.rmSync(tmp,{force:true,recursive:true})}

// The same Pages preparation step packages the original QRH startup tables.
execFileSync(process.execPath,[path.join(__dirname,'../build-calculator-startup.mjs'),path.resolve(__dirname,'../../web-dist/panel-mosaic-lab/calculator')],{stdio:'inherit'});

