/* Yaw damper indicator face in the original P2 panorama's empty aperture.
 * The photographed bezel, index and placard stay intact.
 * No yaw-damper actuator feedback is available to this frontend. A neutral
 * pointer would assert a measured deflection, so only the fixed scale is drawn. */
(function(win){
 'use strict';
 if(!win?.document)return;
 const d=win.document,ns='http://www.w3.org/2000/svg',ROOT=d.documentElement;
 const id='b737ConventionalYawDamperV1', styleId='b737ConventionalYawDamperStyleV1';
 const native={width:1463,height:1075,cx:796,cy:162,rx:41,ry:38};
 function elt(host,n,attrs){
  const node=d.createElementNS(ns,n);
  for(const [key,val] of Object.entries(attrs))node.setAttribute(key,String(val));
  host.append(node);return node;
 }
 function initStyle(){
  if(d.getElementById(styleId))return;
  const css=d.createElement('style');css.id=styleId;
  css.textContent='html[data-engine-indication="CONVENTIONAL"] #b737YawDamperIndicator,'+
   'html[data-engine-indication="CONVENTIONAL"] #b737YawDamperGroundTest{display:none!important}';
  d.head.append(css);
 }
 function mount(){
  initStyle();
  if(ROOT.dataset.engineIndication!=='CONVENTIONAL')return false;
  const owner=win.B737EngineIndicationModeV1,layout=owner?.layout?.(),host=owner?.wrap?.();
  if(!host||layout?.sourceWidth!==native.width||layout.sourceHeight!==native.height||typeof layout.cssMatrix!=='string')return false;
  let face=host.querySelector('#'+id);
  if(!face){
   face=elt(host,'svg',{id,viewBox:'0 0 1463 1075',preserveAspectRatio:'none',
    'data-photo-x':native.cx,'data-photo-y':native.cy,'data-yaw-feedback':'UNAVAILABLE',
    role:'img','aria-label':'Yaw damper fixed scale; actuator position unavailable'});
   Object.assign(face.style,{position:'absolute',left:'0',top:'0',width:'1463px',height:'1075px',
    transformOrigin:'0 0',pointerEvents:'none',zIndex:'9'});
   const g=elt(face,'g',{transform:'translate(796 162)'});
   elt(g,'ellipse',{cx:0,cy:0,rx:41,ry:38,fill:'#161914'});
   elt(g,'rect',{x:-29,y:-9,width:58,height:18,rx:4,fill:'#222621',stroke:'#878577','stroke-width':1.2});
   // The three stationary reference marks frame the horizontal pointer slot.
   // They are not a zero position indication and never move.
   for(const x of [-21,0,21]){
    elt(g,'path',{d:`M ${x} -16 v 5 M ${x} 11 v 5`,stroke:'#dbd8cb','stroke-width':x===0?2.3:1.55});
   }
  }
  if(face.style.transform!==layout.cssMatrix)face.style.transform=layout.cssMatrix;
  return true;
 }
 for(const event of ['b737:cockpit-mounted','b737:engine-indication-view'])win.addEventListener(event,mount);
 if(d.readyState==='loading')d.addEventListener('DOMContentLoaded',mount,{once:true});else mount();
 win.B737ConventionalYawDamperFaceV1=Object.freeze({mount,registration:Object.freeze(native)});
})(typeof window==='undefined'?null:window);
