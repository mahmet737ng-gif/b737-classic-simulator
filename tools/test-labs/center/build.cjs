'use strict';
const fs=require('node:fs'),path=require('node:path');
const {details,groups,excluded}=require('./catalog.cjs');
const dir='test-lab-center/';
const owner='panel-mosaic-lab/cockpit/index.html';
const inventory='panel-mosaic-lab/cockpit/unified-workspace-v1.js';
const welcomeOwner='panel-mosaic-lab/cockpit/unified-welcome-v1.js';
const mark='scenarios.append(trainerButton);';
const launch=`
    const testCenterLink=doc.createElement('a');
    testCenterLink.id='unifiedWelcomeTestCenter';testCenterLink.href='../../test-lab-center/';
    testCenterLink.target='_blank';testCenterLink.rel='noopener';testCenterLink.textContent='Open Test Lab Center';
    scenarios.append(testCenterLink);`;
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
 const categories=Object.entries(groups).sort(([a],[b])=>a.localeCompare(b,'en'));
 const chapters=categories.map(([id,label])=>{
  const items=rows.filter(r=>r.group===id).sort((a,b)=>a.title.localeCompare(b.title,'en'));
  const cards=items.map(r=>
   '<li data-alias="'+esc(r.alias)+'"><a class="lab" href="'+esc(r.href)+'"><span><strong>'+esc(r.title)+'</strong><span class="detail">'+esc(r.detail)+'</span></span><span class="arrow" aria-hidden="true">↗</span></a></li>').join('\n');
  const content=items.length?'<ul class="cards">'+cards+'</ul>':'<p class="unavailable">No standalone lab in this chapter yet.</p>';
  return `<details class="group" data-group="${id}" data-key="${esc(label)}"><summary><span class="chapter-number">CH ${id}</span><span class="group-title">${esc(label)}</span><span class="group-count" aria-label="${items.length} labs">${items.length}</span><span class="chevron" aria-hidden="true"></span></summary>${content}</details>`;
 }).join('\n');
 return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>B737 Classic | Test Lab Center</title><link rel="stylesheet" href="center.css?v=3"><script defer src="center.js?v=3"></script></head>
<body><main>
<header class="top">
 <img class="hero-art" src="cockpit-banner.jpg" alt="" width="1400" height="609" fetchpriority="high">
 <a class="home" href="../panel-mosaic-lab/cockpit/"><span aria-hidden="true">‹</span> Back to Welcome</a>
 <div class="hero-copy"><p class="brand"><span></span> B737 CLASSIC / UNIFIED TRAINING</p><h1>Test Lab Center</h1><p class="lead">Standalone practice, organized by FCOM chapter.</p><div class="hero-stats"><span><b>${rows.length}</b> stand-alone labs</span><span><b>${categories.length}</b> FCOM chapters</span></div></div>
</header>
<section class="directory" aria-labelledby="directory-title">
<h2 id="directory-title">FCOM Chapter Directory</h2>
<div id="lab-filters" class="filters" hidden>
 <label for="lab-search">Search labs<input id="lab-search" type="search" placeholder="Try CDU, cabin pressure, TCAS…" autocomplete="off"></label>
 <label for="lab-system">Chapter<select id="lab-system"><option value="">All chapters</option>${categories.map(([id,label])=>`<option value="${id}">${id} · ${esc(label)}</option>`).join('')}</select></label>
</div>
<div class="directory-tools"><p class="count" id="lab-count" role="status">${rows.length} labs</p><div id="lab-expand-tools" hidden><button type="button" id="lab-expand">Expand all</button><button type="button" id="lab-collapse">Collapse all</button></div></div>
<div id="lab-empty" hidden><p>No labs match this search.</p><button type="button" id="lab-reset">Clear filters</button></div>
<div class="chapter-list">${chapters}</div>
</section>
<footer>For simulator training only. Not approved for actual flight.</footer>
</main></body></html>\n`;
}
function patchWelcome(html){
 if(html.includes(stylesheet))return html;
 if(html.split('</head>').length!==2)throw Error('Welcome Test Center stylesheet owner changed');
 return html.replace('</head>',stylesheet+'\n</head>');
}
function patchLauncher(source){
 if(!source.includes("trainerButton.id='unifiedWelcomeQrhTrainer'")||source.split(mark).length!==2)throw Error('Welcome QRH launch anchor missing');
 if(source.includes("testCenterLink.id='unifiedWelcomeTestCenter'"))throw Error('Duplicate Welcome Test Center');
 const patched=source.replace(mark,mark+launch);new Function(patched);return patched;
}
function install({bytes,root,output}){
 const rows=targets(fs.readFileSync(path.join(root,inventory),'utf8'));
 if(output)for(const r of rows){
   const f=r.path.endsWith('/')?r.path+'index.html':r.path;
   if(!bytes.has(f)&&!fs.existsSync(path.join(output,f)))throw Error('Missing standalone Test Lab artifact: '+f);
 }
 bytes.set(owner,Buffer.from(patchWelcome(String(bytes.get(owner)))));
 bytes.set(welcomeOwner,Buffer.from(patchLauncher(String(bytes.get(welcomeOwner)))));
 bytes.set(dir+'index.html',Buffer.from(center(rows)));
 for(const asset of ['center.css','center.js','welcome-launch.css','cockpit-banner.jpg'])bytes.set(dir+asset,fs.readFileSync(path.join(__dirname,asset)));
 console.log('TEST LAB CENTER: '+rows.length+' public standalone targets');
}
module.exports={targets,center,patchWelcome,patchLauncher,install,launch,stylesheet};
