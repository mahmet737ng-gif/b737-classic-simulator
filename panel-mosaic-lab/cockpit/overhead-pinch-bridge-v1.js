/* TOUCH-CAMERA-0001: embedded overhead touch input in stable screen coordinates. */
(function(){
 'use strict';
 if(window.parent===window)return;
 const root=document.getElementById('viewport');
 if(!root)return;
 const send=(kind,p={})=>window.parent.postMessage({type:'b737:cockpit-overhead',kind,...p},location.origin);
 const controls='button,input,select,textarea,a,[contenteditable],[role="button"],[role="switch"],[role="slider"],[data-control],.mounted-toggle,.mounted-rotary,.rg-detent-hit,.guard-node,.mounted-light,.oh14-lever-hit,.oh14-top-hinge-lid,.oh14-emergency-exit-physical,.aircon400-knob,.oh22-dcpcs-altitude-knob';
 let pan=null,ids=null,blocked=false;
 const prevent=e=>{if(e.cancelable)e.preventDefault();};
 const find=(touches,id)=>Array.from(touches).find(t=>t.identifier===id);
 const position=t=>({x:t.screenX,y:t.screenY});
 function point(touches){
  const a=find(touches,ids[0]),b=find(touches,ids[1]);
  if(!a||!b)return null;
  return {distance:Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY),
   x:(a.clientX+b.clientX)/2,y:(a.clientY+b.clientY)/2,
   screenX:(a.screenX+b.screenX)/2,screenY:(a.screenY+b.screenY)/2,
   screenDistance:Math.hypot(a.screenX-b.screenX,a.screenY-b.screenY)};
 }
 // The parent already keeps the latest packet and paints once per frame;
 // a second frame queue here would add a full frame of touch latency.
 function sample(kind,point){if(point)send(kind,point);}
 // Do not hand a second touch to the electrical/mechanical controls.
 const pointers=new Set();
 root.addEventListener('pointerdown',e=>{
  if(e.pointerType!=='touch')return;
  pointers.add(e.pointerId);
  if(pointers.size>=2){prevent(e);e.stopImmediatePropagation();}
 },true);
 root.addEventListener('pointermove',e=>{
  if(e.pointerType==='touch'&&blocked){prevent(e);e.stopImmediatePropagation();}
 },true);
 for(const type of ['pointerup','pointercancel'])document.addEventListener(type,e=>pointers.delete(e.pointerId),true);
 root.addEventListener('touchstart',e=>{
  if(e.touches.length>=2){
   if(!ids){
    if(pan){send('touch-pan-end');pan=null;}
    ids=[e.touches[0].identifier,e.touches[1].identifier];
    send('pinch-start',point(e.touches));
   }
   blocked=true;prevent(e);e.stopImmediatePropagation();
  }else if(!blocked&&!e.target.closest?.(controls)){
   const t=e.touches[0];
   if(t)pan={id:t.identifier,...position(t),moved:false};
  }
 },{capture:true,passive:false});
 root.addEventListener('touchmove',e=>{
  if(ids)sample('pinch-move',point(e.touches));
  else if(pan&&!blocked){
   const t=find(e.touches,pan.id);
   if(t){
    if(!pan.moved&&Math.hypot(t.screenX-pan.x,t.screenY-pan.y)>5){
     pan.moved=true;send('touch-pan-start',{x:pan.x,y:pan.y});
    }
    if(pan.moved)sample('touch-pan-move',position(t));
    prevent(e);
   }
  }
  if(blocked){prevent(e);e.stopImmediatePropagation();}
 },{capture:true,passive:false});
 function end(e){
  if(ids&&!point(e.touches)){
   const final=e.type==='touchend'&&point([...e.touches,...e.changedTouches]);
   send('pinch-end',final||{});ids=null;
  }
  if(pan&&!find(e.touches,pan.id)){
   const t=e.type==='touchend'&&find(e.changedTouches,pan.id);
   if(pan.moved){send('touch-pan-end',t?position(t):{});prevent(e);}
   pan=null;
  }
  if(blocked)prevent(e);
  if(e.touches.length===0){blocked=false;pointers.clear();}
 }
 for(const type of ['touchend','touchcancel'])root.addEventListener(type,end,{capture:true,passive:false});
 window.addEventListener('blur',()=>{
  if(ids)send('pinch-end');
  if(pan?.moved)send('touch-pan-end');
  ids=null;pan=null;blocked=false;pointers.clear();
 });
})();
