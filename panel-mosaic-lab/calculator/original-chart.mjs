import {chartSpecs,landingChart,selectPlate,lookupTraces} from './chart-map.mjs?v=099';
import {sourceHash} from './brake-cooling.mjs?v=097';

let atlasPromise,landingMapPromise,lookupMapPromise;
const el=(tag,txt,cls)=>{const n=document.createElement(tag);if(txt)n.textContent=txt;if(cls)n.className=cls;return n};
const svgNS='http://www.w3.org/2000/svg';
function svgNode(tag,attrs){const n=document.createElementNS(svgNS,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);return n}
function markup(spec,crop) {
 const [l,t,r,b]=crop,svg=svgNode('svg',{viewBox:[l,t,r-l,b-t].join(' '),'aria-hidden':'true',class:'qrh-markup',preserveAspectRatio:'none'});
 const seen=new Set(),paths=new Set();
 for(const m of spec.marks){
  for(const [x,y,width,height] of m.boxes){
   const key=[x,y,width,height].join();
   if(seen.has(key))continue;
   seen.add(key);svg.append(svgNode('rect',{x,y,width,height,rx:0.8,class:'qrh-cell-hit'}));
  }
  const {from,to,target}=m;
  for(const points of [[from,target],[to,target]]){
   const key=points.flat().join();
   if(paths.has(key))continue;
   paths.add(key);
   const [[x1,y1],[x2,y2]]=points;
   svg.append(svgNode('line',{x1,y1,x2,y2,class:'qrh-path'}));
  }
  svg.append(svgNode('circle',{cx:target[0]+5.5,cy:target[1]-2.75,r:1.55,class:'qrh-dot'}));
 }
 return svg;
}
async function readAtlas(){
 const res=await fetch('./qrh-plates/index.json?v=099');
 if(!res.ok)throw new Error('Chart images are currently unavailable. Calculation results are unchanged.');
 const ob=await res.json();
 if(ob.version!=='099'||ob.sourceHash!==sourceHash)throw new Error('Chart image revision mismatch.');
 return ob;
}
async function readCompressedMap(file){
 const res=await fetch('./'+file);
 if(!res.ok)throw new Error('Landing trace mapping unavailable');
 let buf=await res.arrayBuffer();
 if(new Uint8Array(buf)[0]===31)buf=await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
 return JSON.parse(new TextDecoder().decode(buf));
}
function sheet(asset,spec,alt,onError){
 const [l,t,r,b]=asset.box;
 const box=el('div',null,'qrh-sheet');
 box.style.setProperty('--sheet-ratio',(r-l)+' / '+(b-t));
 const img=el('img');
 img.width=asset.pixels[0];img.height=asset.pixels[1];
 img.decoding='async';img.loading='lazy';img.alt=alt;
 img.onerror=()=>{box.replaceChildren(el('p','Image unavailable. See Calculation details for the source page.'));onError?.()};
 img.src='./qrh-plates/'+asset.file+'?v=099';
 box.append(img);if(spec?.marks)box.append(markup(spec,asset.box));
 return box;
}
function draw(slot,spec,{plate,header}) {
 const frame=el('div',null,'qrh-scroll');frame.tabIndex=0;
 frame.setAttribute('role','region');frame.setAttribute('aria-label','Scroll original QRH chart');
 const zoom=el('button','Zoom in','qrh-zoom');zoom.type='button';
 zoom.setAttribute('aria-pressed','false');
 zoom.onclick=()=>{const active=frame.classList.toggle('zoom');zoom.textContent=active?'Fit chart':'Zoom in';zoom.setAttribute('aria-pressed',String(active));if(!active)frame.scrollLeft=0};
 if(header)frame.append(sheet(header,null,'Original chart columns'));
 frame.append(sheet(plate,spec,'Original QRH chart on PDF page '+spec.page,()=>{zoom.hidden=true}));
 const legend=spec.marks?el('p',[...new Set(spec.marks.map(m=>m.label))].join('   •   '),'qrh-legend'):el('p','Original chart. This source does not have a calibrated cell trace yet.','qrh-legend');
 slot.append(...(spec.input?[el('p',spec.input,'qrh-legend')]:[]),zoom,frame,legend);
 if(spec.value)slot.append(el('strong',spec.value,'qrh-answer'));
}
export function createOriginalChart(data,context){
 const section=el('section',null,'qrh-original');
 section.id='original-chart';
 section.append(el('h3','Trace on Original QRH'));
 const status=el('p','Loading the matching chart images…');status.setAttribute('role','status');
 const container=el('div',null,'qrh-pages');
 section.append(status,container);
 async function render(){
  let specs=chartSpecs(data),atlas;
  if(!specs.length){status.textContent='No verified QRH chart for this output.';return}
  atlasPromise??=readAtlas();
  try{atlas=await atlasPromise}catch(e){atlasPromise=undefined;status.textContent=e.message;return}
  if(!section.isConnected)return;
  if(data.terms_ft&&data.id){
   landingMapPromise??=readCompressedMap("landing-map.json.gz?v=098");
   try{
    const map=await landingMapPromise;
    if(!section.isConnected)return;
    const spec=landingChart(map,data,context?.inputs);
    if(spec)specs=[spec];
   }catch{landingMapPromise=undefined}
  }
  if(lookupTraces(data).some(t=>/^(n1_|vref_|gear_capability$|oei_driftdown$)/.test(t.name))){
   lookupMapPromise??=readCompressedMap("lookup-anchors.json.gz?v=099");
   try{const map=await lookupMapPromise;if(!section.isConnected)return;specs=chartSpecs(data,map)}catch{lookupMapPromise=undefined}
  }
  const op=context?.operation??'';
  const surface=data.surface??'';
  const seen=new Set();let marked=0;
  for(const spec of specs){
   const selection=selectPlate(atlas,spec,op,surface);
   const key=selection?.plate?.file??('unavailable-'+spec.page);
   if(seen.has(key))continue;seen.add(key);
   const card=el('article');
   card.append(el('h4',spec.title+' · PDF '+spec.page));
   if(selection){
    if(spec.marks)marked++;
    draw(card,spec,selection);
   }else card.append(el('p','No matching chart image for this page.'));
   container.append(card);
  }
  status.textContent=marked?'Red lines trace the selected cells. Yellow boxes mark the printed values.':'Showing the original source images. No calibrated cell trace for this calculation yet.';
 }
 queueMicrotask(()=>{if(section.isConnected)void render()});
 return section;
}
