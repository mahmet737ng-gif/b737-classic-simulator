/* SHI FCOM 13.10.2: Conventional dual System A/B pressure indication.
 * SHI FCOM 14.10.7: separate brake accumulator gauge. Original F/O
 * photograph has printed faces (no baked-in needles); draw only pointers. */
(function(root,factory){
 'use strict';
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 if(root?.document)api.install(root);
})(typeof window==='object'?window:globalThis,function(){
 'use strict';
 const SVG='http://www.w3.org/2000/svg';
 const FACES=Object.freeze({
  BRAKE:{center:[82,541],bearing:[116,184,271,352,430]},
  SYS:{center:[82,672],bearing:[115,184,271,352,430]}
 });
 const POINTERS=Object.freeze({
  BRAKE:{face:'BRAKE',length:45,width:2.4,color:'#ece7d8'},
  A:{face:'SYS',length:46,width:2.2,color:'#ece7d8'},
  B:{face:'SYS',length:36,width:2.2,color:'#cdd3d5'}
 });
 function angle(psi,face){
  if(!Number.isFinite(psi)||!FACES[face])return null;
  const n=Math.max(0,Math.min(4,psi/1000)),i=Math.min(3,Math.floor(n)),ticks=FACES[face].bearing;
  return ticks[i]+(ticks[i+1]-ticks[i])*(n-i);
 }
 function install(win){
  const doc=win.document;
  let svg=null,tracks=null,queued=false,observer=null;
  const make=(tag,attrs,parent)=>{
   const node=doc.createElementNS(SVG,tag);
   for(const [k,v] of Object.entries(attrs))node.setAttribute(k,String(v));
   if(parent)parent.append(node);
   return node;
  };
  function mount(host){
   if(svg?.parentNode===host)return;
   svg?.remove();
   svg=make('svg',{id:'conventionalHydraulicPressurePointers',viewBox:'0 0 1286 1223',
    role:'img','aria-label':'System A and B hydraulic pressure and brake accumulator pressure'},host);
   Object.assign(svg.style,{position:'absolute',inset:'0',width:'100%',height:'100%',
    pointerEvents:'none',zIndex:'58'});
   tracks={};
   for(const [id,p] of Object.entries(POINTERS)){
    const [x,y]=FACES[p.face].center;
    const g=make('g',{'data-hydraulic-photo-pointer':id,visibility:'hidden'},svg);
    make('path',{d:`M ${x-p.width} ${y+7} L ${x-.9} ${y-p.length+3} L ${x} ${y-p.length} L ${x+.9} ${y-p.length+3} L ${x+p.width} ${y+7} Z`,
     fill:p.color,stroke:'#151717','stroke-width':.85},g);
    const title=make('title',{},g);
    tracks[id]={g,title,previous:undefined};
   }
   for(const [key,def] of Object.entries(FACES)){
    make('circle',{cx:def.center[0],cy:def.center[1],r:3.1,fill:'#242322',stroke:'#9a948a','stroke-width':.65,'data-hydraulic-pivot-photo':key},svg);
   }
  }
  function paint(){
   queued=false;
   const mode=doc.documentElement.dataset.engineIndication;
   if(mode!=='CONVENTIONAL'){if(svg)svg.style.display='none';return;}
   const host=doc.getElementById('fo-owner-panel-v1');
   if(!host){
    const native=doc.querySelector('#region-main .region-native');
    if(native&&!observer&&win.MutationObserver){
     observer=new win.MutationObserver(()=>{if(doc.getElementById('fo-owner-panel-v1'))schedule();});
     observer.observe(native,{childList:true});
    }
    return;
   }
   observer?.disconnect();observer=null;
   mount(host);if(svg.style.display==='none')svg.style.display='';
   const numbers=win.B737HydraulicNeedleSourceV1?.get?.()||{};
   for(const [id,p] of Object.entries(POINTERS)){
    const needle=tracks[id],raw=numbers[id],psi=Number.isFinite(raw)?Math.round(raw):null;
    if(needle.previous===psi)continue;
    needle.previous=psi;
    const value=angle(psi,p.face);
    needle.g.setAttribute('visibility',value===null?'hidden':'visible');
    needle.g.dataset.pressurePsi=value===null?'':String(psi);
    if(value!==null)needle.g.setAttribute('transform',`rotate(${value} ${FACES[p.face].center.join(' ')})`);
    needle.title.textContent=(id==='BRAKE'?'Brake accumulator':'System '+id)+(value===null?' unavailable':': '+psi+' PSI');
   }
  }
  function schedule(){if(!queued){queued=true;win.requestAnimationFrame(paint);}}
  win.addEventListener('b737:engine-indication-view',schedule);
  win.addEventListener('b737:cockpit-mounted',schedule);
  win.addEventListener('b737:hydraulic-needle-projection',schedule);
  if(doc.readyState==='loading')doc.addEventListener('DOMContentLoaded',schedule,{once:true});else schedule();
  win.B737ConventionalHydraulicPressureV2=Object.freeze({update:schedule});
  return win.B737ConventionalHydraulicPressureV2;
 }
 return Object.freeze({FACES,POINTERS,angle,install});
});
