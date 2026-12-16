import {chartSpecs,landingChart} from './chart-map.mjs?v=098';
import {sourceHash} from './brake-cooling.mjs?v=097';

let documentPromise, pdfjsPromise, landingMapPromise, selection=0;
async function readLandingMap(){
 const res=await fetch("./landing-map.json.gz?v=098");if(!res.ok)throw new Error("Cannot load landing chart mapping");
 let buf=await res.arrayBuffer();if(new Uint8Array(buf)[0]===31)buf=await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
 return JSON.parse(new TextDecoder().decode(buf));
}
const el=(tag,txt,cls)=>{const n=document.createElement(tag);if(txt)n.textContent=txt;if(cls)n.className=cls;return n};
const svgNS='http://www.w3.org/2000/svg';
function svgNode(tag,attrs){const n=document.createElementNS(svgNS,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);return n}
function markup(spec,crop) {
 const [l,t,r,b]=crop,svg=svgNode('svg',{viewBox:[l,t,r-l,b-t].join(' '),'aria-hidden':'true',class:'qrh-markup'});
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
async function loadPDF(file) {
 const bytes=await file.arrayBuffer();
 const signature=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
 if(Array.from(signature).map(x=>x.toString(16).padStart(2,'0')).join('')!==sourceHash)
  throw new Error('This is not the matching FLYSEPEHRAN QRH Rev.06 PDF. Select the same source revision used by Calculator.');
 pdfjsPromise??=import('./pdf-renderer/pdf.min.mjs');
 let lib;
 try{lib=await pdfjsPromise}catch(e){pdfjsPromise=undefined;throw new Error('PDF viewer could not load. Refresh Calculator and try again.',{cause:e})}
 lib.GlobalWorkerOptions.workerSrc=new URL('./pdf-renderer/pdf.worker.min.mjs',import.meta.url).href;
 const task=lib.getDocument({data:bytes,isEvalSupported:false,useWasm:false,enableXfa:false,isOffscreenCanvasSupported:false});
 return task.promise;
}
async function draw(slot,doc,spec){
 if(!slot.isConnected)return;
 const page=await doc.getPage(spec.page);
 const original=page.getViewport({scale:1});
 const crop=spec.crop??[0,0,original.width,original.height];
 const [l,t,r,b]=crop,actualW=r-l,actualH=b-t;
 if(l<0||t<0||r>original.width+1||b>original.height+1)throw new Error('The chart geometry does not match the source page.');
 const scale=Math.min(3,1750/Math.max(actualW,actualH));
 const vw=page.getViewport({scale});
 const sheet=el('div',null,'qrh-sheet');
 sheet.style.setProperty('--sheet-ratio',actualW+' / '+actualH);
 const canvas=el('canvas');
 canvas.width=Math.ceil(actualW*scale);canvas.height=Math.ceil(actualH*scale);
 canvas.setAttribute('role','img');
 canvas.setAttribute('aria-label','Original QRH PDF page '+spec.page+(spec.marks?' with source cells and lookup lines':''));
 await page.render({canvasContext:canvas.getContext('2d',{alpha:false}),viewport:vw,transform:[1,0,0,1,-l*scale,-t*scale]}).promise;
 if(!slot.isConnected)return;
 sheet.append(canvas);if(spec.marks)sheet.append(markup(spec,crop));
 const frame=el('div',null,'qrh-scroll');frame.tabIndex=0;
 frame.setAttribute('role','region');frame.setAttribute('aria-label','Scroll original QRH chart');
 frame.append(sheet);
 const zoom=el('button','Zoom in','qrh-zoom');zoom.type='button';
 zoom.setAttribute('aria-pressed','false');
 zoom.onclick=()=>{const active=frame.classList.toggle('zoom');zoom.textContent=active?'Fit chart':'Zoom in';zoom.setAttribute('aria-pressed',String(active));if(!active)frame.scrollLeft=0};
 const legend=spec.marks?el('p',[...new Set(spec.marks.map(m=>m.label))].join('   •   '),'qrh-legend'):el('p','Original page. A cell-by-cell overlay is not calibrated for this chart.','qrh-legend');
 slot.replaceChildren(...(spec.input?[el('p',spec.input,'qrh-legend')]:[]),zoom,frame,legend);
 if(spec.value)slot.append(el('strong',spec.value,'qrh-answer'));
}
export function createOriginalChart(data,context){
 const specs=chartSpecs(data),section=el('section',null,'qrh-original');
 section.id='original-chart';
 section.append(el('h3','Trace on Original QRH'));
 if(!specs.length){section.append(el('p','No verified QRH page for this output.'));return section}
 const intro=el('p','Choose the matching QRH Rev.06 PDF. The file stays in this browser; nothing is uploaded.');
 const label=el('label','Open QRH PDF');
 label.className='qrh-upload';
 const input=el('input');input.type='file';input.accept='application/pdf,.pdf';label.append(input);
 const status=el('p');status.setAttribute('role','status');
 const container=el('div',null,'qrh-pages');
 section.append(intro,label,status,container);
 async function render(promise,mySelection){
  if(!promise)return;
  status.textContent='Checking the QRH PDF…';
  let doc;
  try{doc=await promise}catch(e){if(mySelection===selection&&status.isConnected){status.textContent=e.message;container.replaceChildren()}return}
  if(mySelection!==selection||!status.isConnected)return;
  let finalSpecs=specs;
  if(data.terms_ft&&data.id){
   landingMapPromise??=readLandingMap();
   try{
    const map=await landingMapPromise;
    if(mySelection!==selection||!status.isConnected)return;
    const spec=landingChart(map,data,context?.inputs);
    if(spec)finalSpecs=[spec];
   }catch{landingMapPromise=undefined;}
  }
  const slots=finalSpecs.map((spec,i)=>{
   const article=el('article');
   const h=el('h4',spec.title+' · PDF '+spec.page);
   const slot=el('div',null,'qrh-chart-slot');
   article.append(h,slot);
   if(!spec.marks){
    const show=el('button','Show original page','qrh-zoom');show.type='button';
    show.onclick=()=>{show.disabled=true;draw(slot,doc,spec).catch(e=>{slot.textContent=e.message})};slot.append(show);
   }
   if(spec.marks)slot.append(el('p','Loading original chart…'));
   return {article,slot,spec,i};
  });
  container.replaceChildren(...slots.map(s=>s.article));
  status.textContent=finalSpecs.some(s=>s.marks)?'Red lines trace the selected cells. Yellow boxes mark the printed values.':'Original pages are available below. No cell overlay is available for this calculation yet.';
  for(const {slot,spec} of slots){
   if(mySelection!==selection||!status.isConnected)return;
   if(spec.marks)try{await draw(slot,doc,spec)}catch(e){if(slot.isConnected)slot.textContent=e.message}
  }
 }
 input.onchange=()=>{
  const file=input.files?.[0];if(!file)return;
  input.value='';
  const previous=documentPromise;
  if(previous)previous.then(doc=>doc.destroy()).catch(()=>{});
  container.replaceChildren();
  const mySelection=++selection;
  documentPromise=loadPDF(file);
  render(documentPromise,mySelection);
 };
 // Called while constructing the result; defer until section is in the page.
 queueMicrotask(()=>{if(section.isConnected&&documentPromise)render(documentPromise,selection)});
 return section;
}
