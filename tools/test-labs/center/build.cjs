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
const topics=[
 {id:'deck',title:'Flight deck',note:'Procedures, displays and navigation',groups:['cockpit','instruments','nav','autoflight'],icon:'M3 16a9 9 0 0 1 18 0M12 16l4-5M6 16H3m9-7V6m6 10h3M3 20h18'},
 {id:'systems',title:'Aircraft systems',note:'Power, air, engines and flight controls',groups:['power','air','engines','controls'],icon:'M13 2 4 14h7l-1 8 10-12h-7l1-8z'},
 {id:'safety',title:'Safety & diagnostics',note:'Alerts, protection and equipment benches',groups:['warning','fire','benches'],icon:'M12 3 3 7v5c0 4 3.8 7 9 9 5.2-2 9-5 9-9V7l-9-4Zm0 5v5m0 3h.01'}
];
const searchArt='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 4 4" stroke-linecap="round"/></svg>';
const heroArt=`<svg class="hero-art" viewBox="0 0 430 245" fill="none" aria-hidden="true">
 <rect x="14" y="12" width="402" height="220" rx="18" stroke="#88adc4" opacity=".3"/>
 <path d="M37 24h356M37 220h356M26 42v158m378-158v158" stroke="#83a6bc" opacity=".24" stroke-dasharray="3 7"/>
 <g stroke="#559bb1"><path d="M99 171a116 116 0 0 1 232 0m-202 0a86 86 0 0 1 172 0m-142 0a56 56 0 0 1 112 0M215 44v151m-119-24h238" opacity=".46" stroke-dasharray="4 6"/>
 <path d="M95 170a120 120 0 0 1 240 0M117 103l11 6m25-43 7 10m55-26v13m62 3-7 11m43 25-11 7" opacity=".86"/></g>
 <path d="M159 156h34l33-52 37 15 41-45" stroke="#e797e0" stroke-width="2.5" stroke-linejoin="round"/>
 <g fill="#e797e0"><circle cx="193" cy="156" r="4"/><circle cx="226" cy="104" r="4"/><circle cx="263" cy="119" r="4"/><circle cx="304" cy="74" r="4"/></g>
 <path d="m215 177 6 15-6-3-6 3z" fill="#d9faff" stroke="#d9faff"/>
 <g fill="#8ec6d5" font-family="monospace" font-size="10" letter-spacing="2"><text x="35" y="46">MAP</text><text x="346" y="46">SYSTEMS</text><text x="35" y="207">B737</text><text x="352" y="207">TRAIN</text></g>
 <circle cx="30" cy="31" r="2" fill="#8ec6d5"/><circle cx="400" cy="31" r="2" fill="#8ec6d5"/><circle cx="30" cy="215" r="2" fill="#8ec6d5"/><circle cx="400" cy="215" r="2" fill="#8ec6d5"/>
</svg>`;
function center(rows){
 const categories=Object.entries(groups).filter(([id])=>rows.some(r=>r.group===id));
 const classified=topics.flatMap(t=>t.groups);
 if(new Set(classified).size!==classified.length||categories.some(([id])=>!classified.includes(id)))throw Error('Missing or repeated Test Lab topic column');
 const columns=topics.map(t=>{
  const sections=t.groups.filter(id=>categories.some(([key])=>key===id)).map((id,i)=>{
   const items=rows.filter(r=>r.group===id).sort((a,b)=>a.title.localeCompare(b.title,'en'));
   const cards=items.map(r=>
    '<li data-alias="'+esc(r.alias)+'"><a class="lab" href="'+esc(r.href)+'"><span><strong>'+esc(r.title)+'</strong><span class="detail">'+esc(r.detail)+'</span></span><span class="arrow" aria-hidden="true"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12l8-8M6 4h6v6"/></svg></span></a></li>').join('\n');
   return `<details class="group" data-group="${id}" data-key="${esc(groups[id])}"${i===0?' open':''}><summary><span class="group-title">${esc(groups[id])}</span><span class="group-count" aria-label="${items.length} labs">${items.length}</span><span class="chevron" aria-hidden="true"></span></summary><ul class="cards">${cards}</ul></details>`;
  }).join('\n');
  return `<section class="topic" data-topic="${t.id}" aria-labelledby="topic-${t.id}"><header class="topic-head"><span class="topic-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${t.icon}"/></svg></span><div><h2 id="topic-${t.id}">${esc(t.title)}</h2><p>${esc(t.note)}</p></div></header>${sections}</section>`;
 }).join('\n');
 return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>B737 Classic | Test Lab Center</title><link rel="stylesheet" href="center.css?v=2"><script defer src="center.js?v=2"></script></head>
<body><main>
<header class="top">
 <a class="home" href="../panel-mosaic-lab/cockpit/"><span aria-hidden="true">‹</span> Back to Welcome</a>
 <div class="hero-copy"><p class="brand"><span></span> B737 CLASSIC / UNIFIED TRAINING</p><h1>Test Lab Center</h1><p class="lead">Practice one system at a time without starting a flight or opening the full cockpit.</p><div class="hero-stats"><span><b>${rows.length}</b> stand-alone labs</span><span><b>${categories.length}</b> system groups</span></div></div>
 ${heroArt}
</header>
<section class="directory" aria-label="Test Lab Directory">
<div id="lab-filters" class="filters" hidden>
 <label for="lab-search">Search labs<span class="search-wrap">${searchArt}<input id="lab-search" type="search" placeholder="Try CDU, cabin pressure, TCAS…" autocomplete="off"></span></label>
 <label for="lab-system">System<select id="lab-system"><option value="">All systems</option>${categories.map(([id,label])=>`<option value="${id}">${esc(label)}</option>`).join('')}</select></label>
</div>
<div class="directory-tools"><p class="count" id="lab-count" role="status">${rows.length} labs</p><div id="lab-expand-tools" hidden><button type="button" id="lab-expand">Expand all</button><button type="button" id="lab-collapse">Collapse all</button></div></div>
<div id="lab-empty" hidden><p>No labs match this search.</p><button type="button" id="lab-reset">Clear filters</button></div>
<div class="topic-grid">${columns}</div>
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
 for(const asset of ['center.css','center.js','welcome-launch.css'])bytes.set(dir+asset,fs.readFileSync(path.join(__dirname,asset)));
 console.log('TEST LAB CENTER: '+rows.length+' public standalone targets');
}
module.exports={targets,center,patchWelcome,patchLauncher,install,launch,stylesheet};
