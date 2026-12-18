'use strict';
// Preserve only one receiver owner, in both standalone and pinned Pages builds.
const fs=require('node:fs'),path=require('node:path');
const prefix='panel-mosaic-lab/cockpit/';
const units=[
 ['engine/flight/iran-radio-navaids-v1.js','../../engine/flight/iran-radio-navaids-v1.js','IRAN-RADIONAV-TRAINING-'],
 ['engine/flight/training-radio-position-v1.js','../../engine/flight/training-radio-position-v1.js',null],
 [prefix+'iran-radio-nav-unified-v1.js','./iran-radio-nav-unified-v1.js','IRAN-RADIONAV-UNIFIED-']
];
const esc=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
function install({bytes,root}){
 const entry=prefix+'index.html';let html=bytes.get(entry)?.toString();
 if(!html||html.split('</head>').length!==2)throw Error('Missing Unified Pages entry for radio position');
 let tags='';
 for(const [rel,url,token] of units){
  const filename=path.basename(rel);
  for(const [name,body] of bytes){
   if(!token||!/desktop-bundle-[a-f0-9]+\.js$/.test(name))continue;
   const source=String(body);
   if(!source.includes(token))continue;
   const re=new RegExp('(/\\* [^\\n]*'+esc(filename)+'[^\\n]* \\*/\\ntry\\{\\n)([\\s\\S]*?)(\\n\\}catch\\(error\\))','g');
   const found=[...source.matchAll(re)].filter(m=>m[2].includes(token));
   if(found.length!==1)throw Error('Unknown bundled radio position owner '+name+' / '+filename);
   bytes.set(name,Buffer.from(source.replace(found[0][0],found[0][1]+'/* Replaced by canonical Pages radio module. */'+found[0][3])));
  }
  const b=fs.readFileSync(path.join(root,rel));new Function(b.toString('utf8'));bytes.set(rel,b);
  html=html.replace(new RegExp('<script\\b[^>]*\\bsrc="[^"]*'+esc(filename)+'(?:\\?[^"]*)?"[^>]*><\\/script>','g'),'');
  tags+='<script src="'+url+'?v=TRAINING-RADIO-POS-1" defer></script>';
 }
 bytes.set(entry,Buffer.from(html.replace('</head>',tags+'</head>')));
}
module.exports={install};
