/* Thrust quadrant, registered in pixels of the installed 800 × 1000 photo. */
(function(win){
'use strict';
const doc=win.document;
const STOPS=[0,25,50,75,100], NAMES=['idle','quarter','mid','three-quarter','full'];
const CENTER=(322+437)/2, SEAM=-4;
const FULL=184, IDLE=652;
const WHITE_WIDTH=137;
const positions={1:0,2:0}, controls=new Map();
// Owner-approved idle photos are the only forward artwork. Coordinates below
// track the photographed TO/GA button and the independent reverse lever.
const PHOTO={
 1:{scale:.782,gripX:.484,togaX:.717,reverseX:.729},
 2:{scale:.783,gripX:.515,togaX:.282,reverseX:.284}
};
// Rearward hinge movement projects vertically in this overhead image.
// Keep the original numbered grip flat and preserve all other photo pixels.
const REVERSE_CUT=.318, REVERSE_CAP=.174, REVERSE_STRETCH=1.69;
const REVERSE_LIFT=(REVERSE_CUT-REVERSE_CAP)*(REVERSE_STRETCH-1);
const clamp=n=>Math.max(0,Math.min(100,n));
const closest=n=>Math.round(n/25);
let layer,ready=false,mounting=false;
function box(el,x,y,w,h){
 Object.assign(el.style,{left:x/8+'%',top:y/10+'%',width:w/8+'%',height:h/10+'%'});
}
function paint(engine){
 const c=controls.get(engine);if(!c)return;
 const pct=positions[engine],pose=c.pose,info=PHOTO[engine];
 const gripY=IDLE+(FULL-IDLE)*pct/100,width=WHITE_WIDTH/info.scale;
 // Both supplied source photos are 953 × 1650. Register on the native
 // dimensions, not on the rounded dimensions of a preview derivative.
 const height=width*1650/953;
 const gripX=CENTER+(engine===1?-1:1)*(WHITE_WIDTH+SEAM)/2;
 const left=gripX-width*info.gripX,top=gripY-height*.884;
 box(pose,left,top,width,height);
 const buttonX=left+width*info.togaX,buttonY=top+height*.690,btnSize=width*.134;
 box(c.toga,buttonX-btnSize*.78,buttonY-btnSize*.78,btnSize*1.56,btnSize*1.56);
 if(pct>0)c.reverseSelected=false;
 const lifted=c.reverseSelected;
 pose.classList.toggle('throttle-reverse-base',lifted);
 c.raised.hidden=c.stem.hidden=!lifted;
 if(lifted){
  box(c.raised,left,top,width,height);
  box(c.stem,left,top,width,height);
 }
 // The active target follows the numbered grip; its horizontal line stays fixed.
 const handleX=left+width*info.reverseX;
 const handleY=top+height*(.10-(lifted?REVERSE_LIFT:0));
 box(c.reverse,handleX-30,handleY-21,60,42);
 c.reverse.setAttribute('aria-pressed',String(lifted));
 c.reverse.disabled=pct>0;
 c.reverse.title=pct>0?'Reverse lever is available at idle':'Reverse lever '+engine+' (visual only)';
 const hitWidth=WHITE_WIDTH+SEAM/2;
 const hitLeft=engine===1?CENTER-hitWidth:CENTER;
 box(c.hit,hitLeft,gripY-24,hitWidth,48);
 c.hit.dataset.position=String(pct);c.hit.setAttribute('aria-valuenow',String(pct));
 c.hit.setAttribute('aria-valuetext',pct+' percent');
 if(c.select)c.select.value=STOPS.includes(pct)?String(pct):'';
}
function apply(engine,value,source){
 if(![1,2].includes(engine)||!Number.isFinite(value))return false;
 const pct=Math.round(clamp(value)*10)/10;positions[engine]=pct;paint(engine);
 if(source==='user')doc.dispatchEvent(new CustomEvent('b737:throttle-position',{
  detail:{engine,percent:pct,stage:NAMES[closest(pct)],source:'PEDESTAL'}}));
 return true;
}
function addControls(engine,pose){
 const hit=doc.createElement('div'),toga=doc.createElement('button'),reverse=doc.createElement('button');
 const raised=pose.cloneNode(false),stem=pose.cloneNode(false);
 raised.className='throttle-reverse-piece';
 raised.style.transform='translateY('+(-REVERSE_LIFT*100)+'%)';
 stem.className='throttle-reverse-stem';
 stem.style.transformOrigin='center '+REVERSE_CUT*100+'%';
 stem.style.transform='scaleY('+REVERSE_STRETCH+')';
 raised.hidden=stem.hidden=true;
 reverse.type='button';reverse.className='throttle-reverse-push';reverse.dataset.engine=String(engine);
 reverse.setAttribute('aria-label','Reverse lever '+engine+' (visual only)');
 reverse.addEventListener('pointerdown',e=>e.stopPropagation());
 reverse.addEventListener('click',e=>{
  e.preventDefault();e.stopPropagation();
  if(positions[engine]>0)return;
  const c=controls.get(engine);c.reverseSelected=!c.reverseSelected;paint(engine);
 });
 hit.className='throttle-sprite-hit';hit.tabIndex=0;hit.setAttribute('role','slider');
 hit.setAttribute('aria-label','Engine '+engine+' thrust lever');
 hit.setAttribute('aria-valuemin','0');hit.setAttribute('aria-valuemax','100');hit.setAttribute('aria-orientation','vertical');
 let drag=null;
 hit.onpointerdown=e=>{
  if(e.button!==0||drag)return;
  e.preventDefault();e.stopPropagation();const height=layer.getBoundingClientRect().height;
  if(height<=0)return;
  drag={id:e.pointerId,y:e.clientY,pct:positions[engine],travel:height*(IDLE-FULL)/1000};
  hit.setPointerCapture(e.pointerId);
 };
 hit.onpointermove=e=>{
  if(e.pointerId!==drag?.id)return;
  e.preventDefault();e.stopPropagation();
  apply(engine,drag.pct+(drag.y-e.clientY)*100/drag.travel,'user');
 };
 hit.onpointerup=hit.onpointercancel=hit.onlostpointercapture=e=>{if(e.pointerId===drag?.id)drag=null;};
 hit.onkeydown=e=>{
  const pct=positions[engine],value={Home:0,End:100,ArrowUp:pct+1,ArrowDown:pct-1,PageUp:pct+10,PageDown:pct-10}[e.key];
  if(value===undefined)return;e.preventDefault();e.stopPropagation();apply(engine,value,'user');
 };
 toga.type='button';toga.className='throttle-toga-push';toga.dataset.engine=String(engine);
 toga.setAttribute('aria-label','Press TO/GA switch on throttle '+engine);toga.title='TO/GA '+engine;
 toga.addEventListener('pointerdown',e=>e.stopPropagation());
 toga.addEventListener('click',e=>{
  e.preventDefault();e.stopPropagation();
  win.dispatchEvent(new CustomEvent('b737:toga-request',{detail:{source:'THROTTLE_'+engine,engine}}));
 });
 layer.append(pose,stem,raised,hit,toga,reverse);controls.set(engine,{pose,raised,stem,hit,toga,reverse,reverseSelected:false});
}
function buildSelectors(){
 const bar=doc.querySelector('.toolbar .tools:last-child')||doc.querySelector('.toolbar');
 if(!bar||doc.getElementById('throttle-position-controls'))return;
 const holder=doc.createElement('div');holder.id='throttle-position-controls';holder.className='throttle-position-controls';holder.dir='ltr';
 for(const [engine,c] of controls){
  const label=doc.createElement('label'),select=doc.createElement('select');label.className='throttle-position-group';
  label.append('THR '+engine);select.setAttribute('aria-label','Engine '+engine+' throttle position');
  for(const pct of STOPS)select.add(new Option(pct===0?'IDLE':pct===100?'FULL':pct+'%',String(pct)));
  const continuous=new Option('—','');continuous.hidden=true;select.add(continuous);
  select.onchange=()=>apply(engine,Number(select.value),'user');label.append(select);holder.append(label);c.select=select;
 }
 bar.append(holder);
}
async function load(engine){
 const img=new Image();img.alt='';img.draggable=false;img.decoding='async';img.className='throttle-state-sprite';
 const source='../assets/throttle-levers/engine-'+engine+'-idle.png';
 if(win.B737ImageLoader?.assignPreview)win.B737ImageLoader.assignPreview(img,source,384);
 else img.src=source;
 try{await img.decode();return img;}
 catch{
  if(!win.B737ImageLoader?.assignPreview)return null;
  img.src=source;
  try{await img.decode();return img;}catch{return null;}
 }
}
async function mount(){
 if(ready||mounting)return;
 const native=doc.querySelector('#region-pedestal .region-native'),plate=native?.querySelector('[data-piece="throttle-quadrant"]');
 if(!plate)return;mounting=true;
 try{
  const sets=await Promise.all([1,2].map(load));
  if(sets.some(img=>!img)){native.dataset.throttleMount='missing-assets';return;}
  layer=doc.createElement('div');layer.className='throttle-quadrant-layer';
  const cover=doc.createElement('div');cover.className='throttle-plastic-cover';
  box(cover,346,170,67,515);layer.append(cover);plate.append(layer);
  sets.forEach((img,i)=>addControls(i+1,img));
  buildSelectors();paint(1);paint(2);ready=true;
  native.dataset.throttleMount='ready';native.dataset.throttleMissingAssets=String(sets.filter(img=>!img).length);
  native.dispatchEvent(new CustomEvent('b737:throttle-sprites-ready',{bubbles:true,detail:{engines:2,positions:STOPS.slice()}}));
 }finally{mounting=false;}
}
doc.addEventListener('b737:throttle-state',e=>apply(e.detail?.engine,e.detail?.percent,'sim'));
win.addEventListener('b737:manual-engine-throttle',e=>apply(e.detail?.engine,e.detail?.percent,'sim'));
win.addEventListener('b737:cockpit-mounted',mount);
win.addEventListener('load',mount,{once:true});queueMicrotask(mount);
for(const ms of [500,1800,5000])setTimeout(mount,ms);
win.B737ThrottlePositions=Object.freeze({get:engine=>positions[engine],set:(engine,pct)=>apply(engine,Number(pct),'user'),
 mounted:()=>ready,positions:STOPS,geometry:()=>({centers:{1:CENTER-WHITE_WIDTH/2,2:CENTER+WHITE_WIDTH/2},sourceWidth:800,gripWidthNative:WHITE_WIDTH-1,fullY:FULL,idleY:IDLE,hasAddedTogaFace:false})});
})(window);
