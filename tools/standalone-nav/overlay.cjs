'use strict';
// Hand the standalone trainer an isolated instance of the *same* patched
// terminal/enroute route store. Never run the containing cockpit bundle.
const fs=require('node:fs'),path=require('node:path');
const prefix='cdu-standalone-v6/',su='engine/fmc/desktop-bundle-5633b67f183051c5.js';
const moduleRx=/\/\* \.\/cdu-sg-route-state-v1\.js\?[^\n]*\*\/\ntry\{\n([\s\S]*?)(?=\n\}catch\(error\))/g;
const marker=' if(!root||!root.parent||root.parent===root)return;';
const cockpit='panel-mosaic-lab/cockpit/';
const displayBundle='efis-display-lab/desktop-bundle-d98e6f1d2a33c62b.js';
const ehsiBundle=cockpit+'desktop-bundle-e95cafe23edf160f.js';
const panel=cockpit+'efis-pedestal-raster-v1.js',panelCss=cockpit+'efis-pedestal-raster-v1.css';
function once(s,key,replacement){
 if(s.split(key).length!==2)throw Error('Standalone Unified mount marker changed: '+key.slice(0,100));
 return s.replace(key,replacement);
}
function sharedPanels(bytes,root,html){
 const actual=String(bytes.get(ehsiBundle)||'');
 const aperture=actual.match(/const CAPT=\{parent:'\[data-piece="captain"\]',box:\[([\d.,]+)\],photo:\[([\d.,]+)\]\}/);
 if(!aperture||!String(bytes.get(displayBundle)).includes('EFISClassicEHSIV2'))throw Error('Missing published Unified EHSI renderer or CAPT aperture');
 const [x,y,w,h]=aperture[1].split(',').map(Number),[pw,ph]=aperture[2].split(',').map(Number);
 const assembly=JSON.parse(fs.readFileSync(path.join(root,cockpit,'assembly.json'),'utf8'));
 const placement=assembly.regions.find(x=>x.id==='main')?.placements.find(x=>x.id==='captain');
 const photo=placement&&assembly.assets[placement.asset];
 if(!photo?.sha256||placement.w!==pw||Math.abs(placement.h-ph)>.01)throw Error('Unified captain photo/registration mismatch');
 const asset=cockpit+'performance/'+photo.sha256.slice(0,20)+'-q96-1536.webp';
 if(!bytes.has(asset)&&!fs.existsSync(path.join(root,asset)))throw Error('Missing Unified captain photo derivative');
 const box=[x-13,y-13,w+26,h+26],p=(n,d)=>(n/d*100).toFixed(6)+'%';
 const photoCss=`aspect-ratio:${box[2]}/${box[3]}`;
 const artCss=`left:${p(-box[0],box[2])};top:${p(-box[1],box[3])};width:${p(pw,box[2])};height:${p(ph,box[3])}`;
 const htmlSource=fs.readFileSync(path.join(root,cockpit,'index.html'),'utf8');
 const glass=htmlSource.match(/\.unified-ehsi-glass\{[^}]+\}\s*\.unified-ehsi-glass svg\{[^}]+\}/)?.[0];
 if(!glass)throw Error('Missing canonical Unified EHSI glass style');
 // Reuse the production EFIS controller and its unchanged photo/knobs.
 // Mount just one CAPT face in standalone; cockpit keeps its own two seats.
 const old=String(bytes.get(panel)||'');
 const efis=once(old,'function mount(){',`function mount(){
 const standalone=root.parent===root&&document.getElementById('efis-control-panel');
 if(standalone?.hasAttribute('data-unified-panel')){
  if(!standalone.querySelector('.uefis-face')){physicalPanel('CAPT',standalone);emit('CAPT','mount');}
  return true;
 }`);
 new Function(efis);bytes.set(panel,Buffer.from(efis));
 if(!bytes.has(panelCss))bytes.set(panelCss,fs.readFileSync(path.join(root,panelCss)));
 const start=html.indexOf('<div class="ehsi-panel" id="ehsi-anchor"'),end=html.indexOf('<aside class="sidebar"',start);
 if(start<0||end<0||!html.slice(start,end).includes('id="efis-control-panel"'))throw Error('Standalone legacy assemblies changed');
 html=html.slice(0,start)+`<section class="instrument-column" id="region-main" aria-label="Captain EHSI">
 <div id="standalone-unified-ehsi" style="${photoCss}"><div class="region-native">
 <div data-piece="captain" style="${artCss}"><img class="standalone-captain-photo" src="../${asset}" alt="" draggable="false"></div>
 </div></div></section>
 <section class="efis-assembly" aria-label="Captain EFIS Control Panel"><div id="efis-control-panel" data-unified-panel></div></section>
 </div>
`+html.slice(end);
 html=once(html,'<link rel="stylesheet" href="ehsi/photo-panel.css">',`<link rel="stylesheet" href="../${panelCss}"><style>${glass}</style>`);
 for(const file of ['ehsi/ehsi-engine.js','ehsi/photo-panel.js','nav-map-overlay.js','stage5-map.js'])html=once(html,`<script src="${file}"></script>`,'');
 return html;
}
function install({bytes,root}){
 const selector=prefix+'cdu-sg-selector-v1.js';
 const matches=[...String(bytes.get(su)).matchAll(moduleRx)];
 if(matches.length!==1||!matches[0][1].includes('stageDirectTo'))throw Error('Published standalone AIRAC route owner missing');
 const actor=matches[0][1],source=String(bytes.get(selector));
 if(source.split(marker).length!==2)throw Error('Published CDU stand-alone selector owner drift');
 const patch=source.replace(marker, " if(root?.parent===root&&root.document.getElementById('standalone-flight-controls'))root.B737StandaloneSgFactoryV1=factory;\n"+marker);
 new Function(actor);new Function(patch);
 bytes.set(selector,Buffer.from(patch));
 bytes.set(prefix+'standalone-sg-route-state-v1.js',Buffer.from(actor));
 for(const name of ['standalone-nav-v1.js','standalone-flight-controls-v1.js','standalone-flight-controls-v1.css','standalone-layout-v1.js','standalone-layout-v1.css','standalone-unified-efis-v1.js','standalone-sim-v1.js']){
  bytes.set(prefix+name,fs.readFileSync(path.join(root,prefix+name)));
 }
 for(const file of ['sg-source-geometry-v1.js','sg-procedure-trajectory-v1.js']){
  const name='engine/fmc/'+file;
  if(!bytes.has(name))bytes.set(name,fs.readFileSync(path.join(root,name)));
 }
 const flightLibs=[
  'engine/flight/flight-control-laws-v1.js','engine/flight/classic-low-speed-envelope-v1.js','engine/flight/altitude-capture-training-v1.js',
  'engine/afds/mcp-fcom-ch4-numeric-v1.js','engine/afds/classic-speed-limit-ch4-v1.js','engine/afds/mcp-mode-core-v1.js',
  'engine/flight/flight-scenario-core-v1.js','engine/efis/wmm2025-magnetic-model-v1.js','engine/afds/fcc-flight-guidance-v1.js','engine/afds/autothrottle-speed-servo-v1.js',
  'engine/integration/isn-engine-start-dynamics-v1.js','engine/fmc/trajectory-performance-v2.js','engine/fmc/trajectory-predictor-v1.js'
 ];
 for(const file of flightLibs)if(!bytes.has(file))bytes.set(file,fs.readFileSync(path.join(root,file)));
 // Mount training-only scripts exclusively on the emitted standalone entry.
 // The embedded CDU guard continues to compare the original shared mounts.
 const entry=prefix+'index.html',raw=fs.readFileSync(path.join(root,entry),'utf8');
 const html=sharedPanels(bytes,root,raw);
 if(html.split('</body>').length!==2||!html.includes('id="standalone-flight-controls"')||
    html.includes('src="standalone-flight-controls-v1.js"'))throw Error('Standalone training shell mount drift');
 const tags=['standalone-sg-route-state-v1.js', '../engine/fmc/sg-procedure-trajectory-v1.js', '../engine/fmc/sg-source-geometry-v1.js', '../engine/afds/fmc-training-guidance-v1.js', '../engine/fmc/iran-navdata-client-v2.js', 'standalone-nav-v1.js', 'standalone-unified-efis-v1.js', '../'+displayBundle, '../'+ehsiBundle, '../'+cockpit+'detent-hit-geometry-v1.js', '../'+panel, ...flightLibs.map(p=>'../'+p), 'standalone-sim-v1.js', 'standalone-flight-controls-v1.js', 'standalone-layout-v1.js'].map(src=>'<script src="'+src+'" defer></script>').join('');
 bytes.set(entry,Buffer.from(html.replace('</body>',tags+'</body>')));

}
module.exports={install,sharedPanels};
