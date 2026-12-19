'use strict';
const fs=require('node:fs'),path=require('node:path');
const {details,groups,excluded}=require('./catalog.cjs');
const dir='test-lab-center/';
const owner='panel-mosaic-lab/cockpit/index.html';
const inventory='panel-mosaic-lab/cockpit/unified-workspace-v1.js';
const markup='  <div class="welcome-test-center"><a id="unifiedWelcomeTestCenter" href="../../test-lab-center/" target="_blank" rel="noopener">Open Test Lab Center</a></div>';
const stylesheet='<link rel="stylesheet" href="../../test-lab-center/welcome-launch.css">';
const esc=x=>String(x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
function targets(s){
 const table=s.match(/\n const LABS=\[\n([\s\S]*?)\n \];/)?.[1];
 if(!table)throw Error('Missing Test Labs workspace inventory');
 const urls=[...table.matchAll(/\[\d+,'[^']+','([^']+)'\]/g)].map(x=>x[1]);
 if(new Set(urls).size!==urls.length||urls.length!==Object.keys(details).length+Object.keys(excluded).length)throw Error('Test Lab inventory drift; explicitly classify additions and removals');
 const cockpit=new URL('https://static.invalid/project/panel-mosaic-lab/cockpit/');
 const result=[];
 for(const raw of urls){
  if(Object.hasOwn(excluded,raw))continue;
  const x=details[raw];
  if(!x||!Object.hasOwn(groups,x.group))throw Error('Unclassified Test Lab: '+raw);
  const u=new URL(x.destination??raw,cockpit);
  if(u.origin!==cockpit.origin||!u.pathname.startsWith('/project/'))throw Error('Test Lab outside project: '+raw);
  result.push({...x,source:raw,path:u.pathname.slice('/project/'.length),href:'../'+u.pathname.slice('/project/'.length)+u.search+u.hash});
 }
 if(new Set(result.map(x=>x.href)).size!==result.length)throw Error('Duplicate Test Lab destinations');
 return result;
}
function center(rows){
 const categories=Object.entries(groups).filter(([id])=>rows.some(r=>r.group===id));
 const blocks=categories.map(([id,label])=>{
  const cards=rows.filter(r=>r.group===id).sort((a,b)=>a.title.localeCompare(b.title,'en')).map(r=>
   '<li data-alias="'+esc(r.alias)+'"><a class="lab" href="'+esc(r.href)+'"><span><strong>'+esc(r.title)+'</strong><span class="detail">'+esc(r.detail)+'</span></span><span class="arrow" aria-hidden="true">›</span></a></li>').join('\n');
  return `<section class="group" data-group="${id}" data-key="${esc(label)}" aria-labelledby="group-${id}"><h2 id="group-${id}">${esc(label)}</h2><ul class="cards">${cards}</ul></section>`;
 }).join('\n');
 return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>B737 Classic | Test Lab Center</title><link rel="stylesheet" href="center.css"><script defer src="center.js"></script></head>
<body><main>
<header class="top"><div><p class="brand">B737 CLASSIC · UNIFIED</p><h1>Test Lab Center</h1><p class="lead">Practice individual systems and instruments without starting a flight or opening the full cockpit.</p></div><a class="home" href="../panel-mosaic-lab/cockpit/">Back to Welcome</a></header>
<div id="lab-filters" class="filters" hidden><label>Search labs<input id="lab-search" type="search" placeholder="CDU, cabin pressure, TCAS…" autocomplete="off"></label>
<label>System<select id="lab-system"><option value="">All systems</option>${categories.map(([id,label])=>`<option value="${id}">${esc(label)}</option>`).join('')}</select></label></div>
<p class="count" id="lab-count" role="status">${rows.length} labs</p><p id="lab-empty" hidden>No labs match this search. Try another term or choose All systems.</p>
${blocks}
<footer>Some procedures and tools need the running cockpit and remain under Test Labs there. For simulator training only. Not approved for actual flight.</footer>
</main></body></html>\n`;
}
function patchWelcome(html){
 if(html.includes('id="unifiedWelcomeTestCenter"')){
  if(!html.includes(markup)||!html.includes(stylesheet))throw Error('Unexpected existing Welcome Test Center');
  return html;
 }
 const mark='  <div id="unifiedWelcomeSetup" class="welcome-setup" hidden>';
 if(html.split(mark).length!==2||html.split('</head>').length!==2)throw Error('Welcome Test Center owner changed');
 return html.replace(mark,markup+'\n'+mark).replace('</head>',stylesheet+'\n</head>');
}
function install({bytes,root,output}){
 const rows=targets(fs.readFileSync(path.join(root,inventory),'utf8'));
 if(output)for(const r of rows){
   const f=r.path.endsWith('/')?r.path+'index.html':r.path;
   if(!bytes.has(f)&&!fs.existsSync(path.join(output,f)))throw Error('Missing standalone Test Lab artifact: '+f);
 }
 bytes.set(owner,Buffer.from(patchWelcome(String(bytes.get(owner)))));
 bytes.set(dir+'index.html',Buffer.from(center(rows)));
 for(const asset of ['center.css','center.js','welcome-launch.css'])bytes.set(dir+asset,fs.readFileSync(path.join(__dirname,asset)));
 console.log('TEST LAB CENTER: '+rows.length+' public standalone targets');
}
module.exports={targets,center,patchWelcome,install,markup,stylesheet};
