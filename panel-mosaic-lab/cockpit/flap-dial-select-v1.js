/* Unified trainer convenience: command the existing flap lever from the
 * numbers on its indicator. The gauge and its feedback remain read-only. */
(function(root,factory){
 'use strict';
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 if(root?.document)api.install(root);
})(typeof window==='object'?window:globalThis,function(){
 'use strict';
 const NS='http://www.w3.org/2000/svg';
 const modelSelector='.flap-needle-overlay';
 const layerSelector='[data-unified-flap-dial-detents]';
 const RAD=Math.PI/180;
 const point=(r,a)=>[250+r*Math.cos((a-180)*RAD),250+r*Math.sin((a-180)*RAD)].map(x=>x.toFixed(2)).join(' ');
 // The approved needle stop angles are measured on both photographed faces.
 // Bisect them so the printed graduations and neighboring labels don't overlap.
 function wedges(stops){
  return stops.map(({value,angle},i)=>{
   const a=i===0?angle-19:(stops[i-1].angle+angle)/2;
   const b=i===stops.length-1?angle+13:(angle+stops[i+1].angle)/2;
   return {value,angle,a,b,path:`M ${point(238,a)} A 238 238 0 0 1 ${point(238,b)} L ${point(91,b)} A 91 91 0 0 0 ${point(91,a)} Z`};
  });
 }
 // Treat a long pointer drag as a camera gesture, not a detent selection.
 function canTap(press,button,x,y){
  return !!press&&!press.cancelled&&press.button===button&&
   Math.hypot(x-press.x,y-press.y)<=9;
 }
 function controller({lever,gatedTarget,defer,timer,clear}){
  let target=null,step=null,issuing=false,watch=null,epoch=0;
  function cancel(){
   if(watch!==null)clear(watch);
   watch=null;target=null;step=null;epoch++;
  }
  function next(){
   const ctl=lever();
   if(target===null||!ctl?.ready?.()||ctl.position===target){cancel();return false;}
   const nextStop=gatedTarget(ctl.position,target);
   if(nextStop===ctl.position){cancel();return false;}
   step=nextStop;
   // Send each gate as a real separate lever request. Do not write a flap
   // position or simulate completion of the lever's movement.
   watch=timer(cancel,1800);
   let ok=false;
   issuing=true;
   try{ok=ctl.request(nextStop)===true;}finally{issuing=false;if(!ok)cancel();}
   return ok;
  }
  return {
   select(value){
    const ctl=lever();
    if(target!==null||!ctl?.ready?.()||!ctl.positions?.includes(value)||ctl.position===value)return false;
    target=value;return next();
   },
   onCommand(){if(!issuing)cancel();},
   onSettled(data){
    if(target===null)return;
    if(data?.crewReplay===true||data?.detent!==step||data?.requested!==step||step===target){cancel();return;}
    if(watch!==null)clear(watch);watch=null;
    const token=epoch;defer(()=>{if(token===epoch)next();});
   },
   getState:()=>({target,step})
  };
 }
 function install(win){
  if(win.B737UnifiedFlapDialSelectV1)return win.B737UnifiedFlapDialSelectV1;
  const doc=win.document;
  let observer=null,press=null,consumedTouch=null;
  const lever=()=>win.B737FlapVisualTest;
  const c=controller({lever,gatedTarget:(a,b)=>win.B737FlapLeverModel.gatedTarget(a,b),
   defer:fn=>win.queueMicrotask(fn),timer:(fn,ms)=>win.setTimeout(fn,ms),clear:i=>win.clearTimeout(i)});
  const clearPress=()=>{press=null;};
  function select(e,target){
   if(doc.documentElement.dataset.unifiedWelcome!=='entered')return;
   e.preventDefault();e.stopPropagation();
   c.select(target);
  }
  function onClick(e,target,button){
   const accepted=e.type==='keydown'||e.detail===0||canTap(press,button,e.clientX,e.clientY);
   clearPress();
   if(accepted)select(e,target);
  }
  function mount(){
   const svg=doc.querySelector('#region-main '+modelSelector);
   const stops=win.B737FlapNeedlesModel?.stops;
   if(!svg||!stops?.length)return false;
   // Conventional lamp rectangles can extend over the bottom of the dial.
   // Preserve the lamp faces and artwork; only the dial's own transparent
   // sectors receive clicks, and only inside the gauge's measured glass.
   svg.style.zIndex=doc.documentElement.dataset.engineIndication==='CONVENTIONAL'?'65':'';
   if(svg.querySelector(layerSelector))return true;
   const group=doc.createElementNS(NS,'g');
   group.setAttribute('data-unified-flap-dial-detents','');
   group.setAttribute('role','group');
   group.setAttribute('aria-label','Flap lever shortcuts');
   for(const w of wedges(stops)){
    const path=doc.createElementNS(NS,'path');
    path.setAttribute('d',w.path);
    path.setAttribute('data-flap-dial-detent',String(w.value));
    path.setAttribute('fill','transparent');
    path.setAttribute('role','button');path.setAttribute('tabindex','0');
    path.setAttribute('aria-label',w.value===0?'Select flaps UP':'Select flaps '+w.value);
    path.style.pointerEvents='all';path.style.cursor='pointer';
    path.addEventListener('focus',()=>path.setAttribute('fill','rgba(255,255,255,.16)'));
    path.addEventListener('blur',()=>path.setAttribute('fill','transparent'));
    path.addEventListener('pointerdown',e=>{
     if(e.pointerType!=='mouse'||e.button!==0||!e.isPrimary)return;
     press={button:path,value:w.value,pointerId:e.pointerId,x:e.clientX,y:e.clientY,cancelled:false};
    });
    path.addEventListener('click',e=>onClick(e,w.value,path));
    path.addEventListener('keydown',e=>{
     if(e.key==='Enter'||e.key===' '){e.preventDefault();onClick(e,w.value,path);}
    });
    group.append(path);
   }
   svg.append(group);
   if(observer){observer.disconnect();observer=null;}
   return true;
  }
  function start(){
   if(mount()||observer||!win.MutationObserver)return;
   const root=doc.querySelector('#region-main');
   if(!root)return;
   observer=new win.MutationObserver(mount);
   observer.observe(root,{childList:true,subtree:true});
  }
  win.addEventListener('pointermove',e=>{
   if(press?.pointerId===e.pointerId&&!canTap(press,press.button,e.clientX,e.clientY))press.cancelled=true;
  },{capture:true,passive:true});
  win.addEventListener('pointerdown',e=>{
   consumedTouch=null;
   if(press&&press.pointerId!==e.pointerId)press.cancelled=true;
   if(e.pointerType==='mouse'||!e.isPrimary||e.button!==0)return;
   // On a small dial Chromium can snap event.target to the adjacent SVG
   // control. The original contact coordinates still identify the real tick.
   const hit=doc.elementFromPoint(e.clientX,e.clientY);
   const dial=hit?.closest?.(layerSelector);
   if(!dial||!hit.hasAttribute('data-flap-dial-detent'))return;
   press={button:hit,value:Number(hit.dataset.flapDialDetent),pointerId:e.pointerId,
    x:e.clientX,y:e.clientY,cancelled:false};
  },{capture:true,passive:true});
  // The touchscreen camera can capture release on the panel, suppressing
  // a synthetic DOM click. Use the same clean tap and hit check at release.
  win.addEventListener('pointerup',e=>{
   if(e.pointerType==='mouse'||press?.pointerId!==e.pointerId)return;
   const candidate=press;
   clearPress();
   const under=doc.elementFromPoint(e.clientX,e.clientY);
   if(canTap(candidate,under,e.clientX,e.clientY)&&doc.documentElement.dataset.unifiedWelcome==='entered'){
    consumedTouch={x:e.clientX,y:e.clientY};
    select(e,candidate.value);
   }
  },true);
  win.addEventListener('click',e=>{
   if(!consumedTouch||e.detail===0)return;
   if(Math.hypot(e.clientX-consumedTouch.x,e.clientY-consumedTouch.y)<=12){
    e.preventDefault();e.stopImmediatePropagation();
   }
   consumedTouch=null;
  },true);
  win.addEventListener('pointercancel',clearPress,{capture:true,passive:true});
  doc.addEventListener('b737:flap-lever-command',()=>c.onCommand());
  doc.addEventListener('b737:flap-lever-settled',e=>c.onSettled(e.detail));
  for(const name of ['b737:cockpit-mounted','b737:engine-indication-view'])win.addEventListener(name,start);
  if(doc.readyState==='loading')doc.addEventListener('DOMContentLoaded',start,{once:true});else start();
  return win.B737UnifiedFlapDialSelectV1=Object.freeze({getState:c.getState});
 }
 return Object.freeze({wedges,canTap,controller,install});
});
