import {chartSpecs,landingChart,selectPlate,lookupTraces} from './chart-map.mjs?v=128';
import {caption,formatValue,traceEquations,lookupLeadin,landingOperands,brakeEnergyStep,signedSum} from './walkthrough.mjs?v=102';
import {qrhTitle} from './qrh-titles.mjs?v=115';
import {printedFolio,printedFolioSource} from './printed-folios.mjs?v=131';
import {sourceHash} from './brake-cooling.mjs?v=128';

let atlasPromise,landingMapPromise,lookupMapPromise,serial=0;
const el=(tag,txt,cls)=>{const n=document.createElement(tag);if(txt)n.textContent=txt;if(cls)n.className=cls;return n};
const svgNS='http://www.w3.org/2000/svg';
function svgNode(tag,attrs){const n=document.createElementNS(svgNS,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);return n}
function markup(spec,crop) {
 const [l,t,r,b]=crop,svg=svgNode('svg',{viewBox:[l,t,r-l,b-t].join(' '),'aria-hidden':'true',class:'qrh-markup',preserveAspectRatio:'none'});
 const seen=new Set(),paths=new Set(),hits=new Map();
 const uid='qrh-arrow-'+(++serial);
 const defs=svgNode('defs',{}),marker=svgNode('marker',{id:uid,viewBox:'0 0 6 6',refX:4.7,refY:3,markerWidth:5,markerHeight:5,orient:'auto'});
 marker.append(svgNode('path',{d:'M0 0L6 3L0 6z',fill:'#a51f22'}));defs.append(marker);svg.append(defs);
 for(const m of spec.marks){
  for(const [x,y,width,height] of m.boxes){
   const key=[x,y,width,height].join();
   if(seen.has(key))continue;
   seen.add(key);
   const rect=svgNode('rect',{x,y,width,height,rx:0.8,class:'qrh-cell-hit'});
   hits.set(key,rect);svg.append(rect);
  }
  for(const points of [...(m.guides??[]),[m.from,m.target],[m.to,m.target]]){
   const key=points.flat().join();
   if(paths.has(key)||points.every(([x,y])=>x===points[0][0]&&y===points[0][1]))continue;
   paths.add(key);
   const end=points.at(-1),prev=points.at(-2),dx=end[0]-prev[0],dy=end[1]-prev[1],length=Math.hypot(dx,dy);
   // Stop before the printed number instead of drawing an arrowhead over it.
   if(length<8)continue;
   const inset=spec.terms?8:Math.abs(dx)>Math.abs(dy)?9:4.7;
   const ps=[...points.slice(0,-1),[end[0]-dx*inset/length,end[1]-dy*inset/length]];
   svg.append(svgNode('polyline',{points:ps.map(p=>p.join(',')).join(' '),class:'qrh-path','marker-end':'url(#'+uid+')'}));
  }
 }
 if(spec.terms)spec.terms.forEach((term,i)=>{const hit=hits.get(term.box.join());if(hit)hit.dataset.term=String(i)});
 return svg;
}
async function readAtlas(){
 const res=await fetch('./qrh-plates/index.json?v=102');
 if(!res.ok)throw new Error('Chart images are currently unavailable. Calculation results are unchanged.');
 const ob=await res.json();
 if(ob.version!=='102'||ob.sourceHash!==sourceHash)throw new Error('Chart image revision mismatch.');
 try{
  const response=await fetch('./qrh-extra/index.json?v=103');
  if(response.ok){
   const extra=await response.json();
   if(extra.version==='103'&&extra.sourceHash===sourceHash)
    for(const [p,styles] of Object.entries(extra.pages))ob.pages[p]={...ob.pages[p],...styles};
  }
 }catch{/* the original atlas stays readable if the supplement is unavailable */}
 return ob;
}
async function readCompressedMap(file){
 const res=await fetch('./'+file);
 if(!res.ok)throw new Error('Landing trace mapping unavailable');
 let buf=await res.arrayBuffer();
 if(new Uint8Array(buf)[0]===31)buf=await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
 return JSON.parse(new TextDecoder().decode(buf));
}
const splitBleed={401:431.9,402:431.7,403:431.9,426:208.2,427:278.8,445:450.5,446:443.5,447:454.2,
 575:431.9,576:431.7,577:431.9,621:406.6,622:424.6,623:406.9,675:408.5,676:429.6,
 677:408.2,732:258.1,733:424.3,734:415.4,735:426.2,791:433.3,792:433.2,793:433.3};
function sheet(asset,spec,alt,onError){
 const [l,t,r,b]=asset.box;
 const split=splitBleed[spec?.page];
 const splitView=split&&/^bleed_/.test(spec?.name??'')?[split-1,b]:split&&/^n1_/.test(spec?.name??'')?[t,split-1]:null;
 const request=spec?.viewY??splitView;
 const limits=request?[Math.max(t,request[0]),Math.min(b,request[1])]:[t,b];
 const [top,bottom]=spec?.marks?.some(m=>m.boxes.some(([,y,,h])=>y<limits[0]||y+h>limits[1]))?[t,b]:limits;
 const view=bottom>top?[l,top,r,bottom]:asset.box;
 const box=el('div',null,'qrh-sheet');
 const h=view[3]-view[1];
 box.style.setProperty('--sheet-ratio',(r-l)+' / '+h);
 if(h<b-t)box.style.overflow='hidden';
 const img=el('img');
 img.width=asset.pixels[0];img.height=asset.pixels[1];
 img.decoding='async';img.alt=alt;
 img.onerror=()=>{box.replaceChildren(el('p','Image unavailable. See Calculation details for the source page.'));onError?.()};
 img.src='./'+(asset.folder==='qrh-extra'?'qrh-extra':'qrh-plates')+'/'+asset.file+(asset.folder==='qrh-extra'?'?v=103':'?v=102');
 if(h<b-t){img.style.top=100*(t-view[1])/h+'%';img.style.bottom='auto';img.style.height=100*(b-t)/h+'%';}
 box.append(img);if(spec?.marks)box.append(markup(spec,view));
 return box;
}
function draw(slot,spec,{plate,header},folio) {
 const frame=el('div',null,'qrh-scroll');frame.tabIndex=0;
 frame.setAttribute('role','region');frame.setAttribute('aria-label','Scroll original QRH chart');
 const zoom=el('button','Zoom in','qrh-zoom');zoom.type='button';
 zoom.setAttribute('aria-pressed','false');
 zoom.onclick=()=>{const active=frame.classList.toggle('zoom');zoom.textContent=active?'Fit chart':'Zoom in';zoom.setAttribute('aria-pressed',String(active));if(!active)frame.scrollLeft=0};
 if(header)frame.append(sheet(header,null,'Original chart columns'));
 frame.append(sheet(plate,spec,'Original QRH chart on PDF page '+spec.page+(folio?', printed folio '+folio:''),()=>{zoom.hidden=true}));
 const lead=lookupLeadin(spec.trace,spec.page);
 const legend=spec.marks&&!spec.terms?el('p',[...new Set(spec.marks.map(m=>m.label))].join('   •   '),'qrh-legend'):!spec.marks?el('p','Original chart only: the source cells have not been mapped for this step.','qrh-legend qrh-unmapped'):null;
 if(spec.text)slot.append(el('p',spec.text,'qrh-lead'));
 if(spec.input)slot.append(el('p',spec.input,'qrh-lead'));
 if(lead)slot.append(el('p',lead,'qrh-lead'));
 if(spec.trace?.node?.kind==='cell' && /^(gear|diversion)_/.test(spec.name))
  slot.append(el('p',spec.trace.fields.map((k,i)=>caption(k)+': '+formatValue(spec.trace.node.values[i])).join('  ·  '),'qrh-lead'));
 slot.append(zoom,frame);
 if(legend)slot.append(legend);
 if(spec.missingCells)slot.append(el('p','Some required source cells could not be verified and are not highlighted.','qrh-legend qrh-unmapped'));
 if(spec.value&&!spec.terms&&spec.name!=='brake_cooling_a')slot.append(el('strong',spec.value,'qrh-answer'));
 return frame;
}
function equation(title,lines){
 const block=el('div',null,'qrh-work');
 if(title)block.append(el('h5',title));
 for(const line of lines)block.append(el('p',line,'p-equation'));
 return block;
}
function attachLandingTerms(card,spec,frame,ctx){
 const controls=el('div',null,'qrh-terms');
 controls.setAttribute('role','group');
 controls.setAttribute('aria-label','Landing calculation steps');
 const detail=el('p',null,'qrh-term-detail');detail.setAttribute('aria-live','polite');
 const operands=landingOperands(ctx.landing,ctx.inputs);
 const btns=[];
 let current=-1;
 const pick=(idx,scroll)=>{
  const prior=frame.querySelector('.qrh-active-cell');
  prior?.classList.remove('qrh-active-cell');
  if(current>=0)btns[current].setAttribute('aria-pressed','false');
  current=idx;
  btns[idx].setAttribute('aria-pressed','true');
  const hit=frame.querySelector('[data-term="'+idx+'"]');
  hit?.classList.add('qrh-active-cell');
  const term=spec.terms[idx];
  detail.textContent=caption(term.id)+': '+operands[term.id]+(term.id==='reference'?' → ':' = ')+formatValue(term.value)+' ft';
  if(scroll&&hit&&frame.classList.contains('zoom')){
   const fr=frame.getBoundingClientRect(),hr=hit.getBoundingClientRect();
   frame.scrollLeft+=hr.left-fr.left-(fr.width-hr.width)/2;
  }
 };
 for(const [idx,term] of spec.terms.entries()){
  const b=el('button',(idx+1)+'. '+caption(term.id)+' · '+(idx&&term.value>0?'+':'')+formatValue(term.value)+' ft','qrh-term');
  b.type='button';b.setAttribute('aria-pressed','false');b.onclick=()=>pick(idx,true);btns.push(b);controls.append(b);
 }
 card.append(controls,detail,el('p','Select a correction to locate its printed cell on the original chart.','qrh-legend'));
 pick(0,false);
}
const isCooling=name=>name==='brake_cooling_a'||name==='brake_cooling_b';
export function createOriginalChart(data,context,{intro,outcome,pre=[],post=[],onReady}={}){
 const section=el('section',null,'qrh-original qrh-walkthrough');
 section.id='original-chart';
 section.setAttribute('aria-label','QRH calculation walkthrough');
 section.hidden=true;
 const status=el('p','Preparing your QRH walkthrough…','qrh-progress');status.setAttribute('role','status');
 const container=el('div',null,'qrh-pages');
 section.append(status,...(intro?[intro]:[]),container,...(outcome?[outcome]:[]));
 let requested=false,number=0;
 function addCard(title,page,folio){
  const card=el('article',null,'p-step qrh-step');
  const heading=el('div',null,'p-step-title');
  heading.append(el('span',String(++number),'p-index'),el('h4',title));
  if(page) {
   const source=el('span','PDF '+page+(folio?' · ':''),'qrh-source-page');
   if(folio){
    const label=el('span',folio,'qrh-printed-folio');
    source.title=printedFolioSource.title+' · printed folio '+folio;
    source.append(label);
   }
   heading.append(source);
  }
  card.append(heading);container.append(card);return card;
 }
 function addMath({title,lines}){
  const card=addCard(title);
  card.append(equation('',lines));
 }
 async function render(){
  let specs=chartSpecs(data),atlas;
  if(specs.length){
   atlasPromise??=readAtlas();
   try{atlas=await atlasPromise}catch{atlasPromise=undefined}
  }
  if(!section.isConnected)return;
  if(atlas&&data.terms_ft&&data.id){
   landingMapPromise??=readCompressedMap("landing-map.json.gz?v=102");
   try{
    const map=await landingMapPromise;
    if(!section.isConnected)return;
    const spec=landingChart(map,data,context?.inputs);
    if(spec)specs=[spec];
   }catch{landingMapPromise=undefined}
  }
  if(atlas&&lookupTraces(data).length&&specs.some(s=>s.trace&&!s.marks?.length)){
   lookupMapPromise??=readCompressedMap("lookup-anchors.json.gz?v=128");
   try{const map=await lookupMapPromise;if(!section.isConnected)return;specs=chartSpecs(data,map)}catch{lookupMapPromise=undefined}
  }
  const op=context?.operation??'';
  const surface=data.surface??'';
  let energyPending=op==='brake'&&Number.isFinite(data.total_million_ft_lb);
  const worked=new Set(),seen=new Set();let marked=0,unmapped=0;
  pre.forEach(addMath);
  for(const [i,spec] of specs.entries()){
   if(isCooling(spec.name)&&energyPending){addMath(brakeEnergyStep(data,context.inputs));energyPending=false}
   const selection=selectPlate(atlas,spec,op,surface);
   const key=[spec.name??'',selection?.plate?.file??spec.page].join('|');
   if(seen.has(key))continue;seen.add(key);
   const qrh=qrhTitle(spec.name??'',context?.variant);
   const title=(spec.blocked?spec.title:spec.name==='landing'?
    qrhTitle(op,context?.variant)?.heading??spec.title:
    /^drift_(fuel_only|time_only)$/.test(spec.name)?spec.title:
    qrh?.detail??qrh?.heading??spec.title).replace(/^\d+\. /,'');
   const folio=printedFolio(spec.page,atlas?.sourceHash);
   const card=addCard(title,spec.page,folio);
   if(selection){
    if(spec.marks)marked++;if(!spec.marks||spec.missingCells)unmapped++;
    const frame=draw(card,spec,selection,folio);
    if(spec.terms)attachLandingTerms(card,spec,frame,context);
   }else{
    unmapped++;
    card.append(el('p','No matching image is available for this calculation step.','qrh-unmapped'));
   }
   if(spec.name==='brake_taxi_note'&&energyPending){
    const step=brakeEnergyStep(data,context.inputs);
    card.append(equation('',step.lines));energyPending=false;
   }
   const next=specs[i+1];
   const allowed=!isCooling(spec.name)||data.status==='TRAINING_INTERPOLATION';
   if(spec.trace&&allowed&&!worked.has(spec.trace)&&next?.trace!==spec.trace){
    const steps=traceEquations(spec.trace);
    steps.forEach(x=>isCooling(spec.name)?addMath({...x,title:'Interpolate between the printed cooling times (training only)'}):card.append(equation(x.title,x.lines)));
    worked.add(spec.trace);
   }
  }
  if(energyPending)addMath(brakeEnergyStep(data,context.inputs));
  if(data.terms_ft&&!specs.some(s=>s.terms)&&context?.landing){
   const operands=landingOperands(context.landing,context.inputs);
   addMath({title:'Read the reference and apply each correction',lines:Object.entries(data.terms_ft).filter(([id,v])=>id==='reference'||v!==0).map(([id,v])=>caption(id)+': '+operands[id]+' → '+formatValue(v)+' ft')});
  }
  post.forEach(addMath);
  await Promise.allSettled([...container.querySelectorAll('img')].map(img=>img.decode()));
  if(!section.isConnected)return;
  status.textContent=marked
   ?'Follow the numbered steps. Yellow boxes mark the printed cells; red arrows show the lookup path.'+(unmapped?' Some steps show the source without an arrow.':'')
   :specs.length?'Source shown where available. No verified cell positions for this result; see the calculation steps below.'
   :'This result has no verified QRH chart image. See the calculation steps below.';
  section.removeAttribute('aria-busy');
  onReady?.();
 }
 section.openWalkthrough=()=>{
  section.hidden=false;
  if(requested)return;
  requested=true;section.setAttribute('aria-busy','true');
  void render().catch(()=>{
   status.textContent='The chart walkthrough could not load. The calculation result is unchanged; see Calculation details.';
   section.removeAttribute('aria-busy');onReady?.();
  });
 };
 return section;
}
