/* Unified cockpit wheel routing (display navigation only).
 * Distinguishes line/pixel/page wheel deltas. No effect on cockpit controls.
 */
(function(root,factory){
 'use strict';
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 if(root)root.B737WheelPanModelV1=api;
})(typeof globalThis==='object'?globalThis:null,function(){
 'use strict';
 function normalize(payload,viewport){
  if(!payload||!Number.isFinite(payload.deltaX)||!Number.isFinite(payload.deltaY))return null;
  const mode=payload.deltaMode===1?1:payload.deltaMode===2?2:0;
  const factor=mode===1?16:mode===2?Math.max(1,Number(viewport?.height)||600):1;
  let x=payload.deltaX*factor,y=payload.deltaY*factor;
  if(payload.shiftKey&&x===0){x=y;y=0;}
  if(!Number.isFinite(x)||!Number.isFinite(y))return null;
  return {x,y};
 }
 function zoomFactor(delta,mode){
  if(!Number.isFinite(delta))return 1;
  const pixels=delta*(mode===1?40:mode===2?120:1);
  return Math.pow(1.12,-Math.max(-3,Math.min(3,pixels/120)));
 }
 function pan(viewport,payload){
  const p=normalize(payload,{height:viewport?.clientHeight});
  if(!p||!viewport)return false;
  viewport.scrollLeft+=p.x;
  viewport.scrollTop+=p.y;
  return true;
 }

 // RAF-coalesced visual pan. Keep the original synchronous pan() API for
 // compatibility with standalone embedded panels and existing test fixtures.
 function createController(viewport,{requestFrame=null,cancelFrame=null,ease=0.82}={}){
  const raf=requestFrame||(typeof requestAnimationFrame==='function'?requestAnimationFrame:null);
  const caf=cancelFrame||(typeof cancelAnimationFrame==='function'?cancelAnimationFrame:null);
  if(!viewport)throw Error('Wheel viewport required');
  if(!Number.isFinite(ease)||ease<=0||ease>1)throw Error('Invalid smoothing factor');
  let goalX=0,goalY=0,ticket=null,running=false,sumX=0,sumY=0,carryX=0,carryY=0;
  function bound(value,extent,visible){
   return Math.max(0,Math.min(value,Number.isFinite(extent)&&Number.isFinite(visible)?Math.max(0,extent-visible):Infinity));
  }
  function cancel(){
   if(ticket!==null&&caf)caf(ticket);
   ticket=null;running=false;sumX=sumY=carryX=carryY=0;
  }
  function frame(){
   ticket=null;if(!running)return;
   if(ease===1){
    const x=viewport.scrollLeft,y=viewport.scrollTop;
    const maxW=viewport.scrollWidth,viewW=viewport.clientWidth;
    const maxH=viewport.scrollHeight,viewH=viewport.clientHeight;
    const targetX=bound(x+sumX+carryX,maxW,viewW),targetY=bound(y+sumY+carryY,maxH,viewH);
    const left=bound(Math.round(targetX),maxW,viewW),top=bound(Math.round(targetY),maxH,viewH);
    carryX=targetX-left;carryY=targetY-top;
    sumX=sumY=0;running=false;
    if(left!==x||top!==y){
     if(viewport.scrollTo)viewport.scrollTo(left,top);
     else{viewport.scrollLeft=left;viewport.scrollTop=top;}
    }
    return;
   }
   const dx=goalX-viewport.scrollLeft,dy=goalY-viewport.scrollTop;
   if(Math.abs(dx)<0.5&&Math.abs(dy)<0.5){
    viewport.scrollLeft=goalX;viewport.scrollTop=goalY;running=false;return;
   }
   viewport.scrollLeft+=dx*ease;viewport.scrollTop+=dy*ease;
   ticket=raf(frame);
  }
  function enqueue(payload){
   const delta=normalize(payload,{height:payload?.deltaMode===2?viewport.clientHeight:undefined});
   if(!delta)return false;
   if(!raf||!caf)return pan(viewport,payload);
   if(ease===1){
    sumX+=delta.x;sumY+=delta.y;running=true;
    if(ticket===null)ticket=raf(frame);
    return true;
   }
   if(!running){goalX=viewport.scrollLeft;goalY=viewport.scrollTop;running=true;}
   goalX=bound(goalX+delta.x,viewport.scrollWidth,viewport.clientWidth);
   goalY=bound(goalY+delta.y,viewport.scrollHeight,viewport.clientHeight);
   if(ticket===null)ticket=raf(frame);
   return true;
  }
  return Object.freeze({pan:enqueue,cancel,active:()=>running});
 }
 return Object.freeze({normalize,zoomFactor,pan,createController});
});
