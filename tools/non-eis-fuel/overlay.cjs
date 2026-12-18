'use strict';
// SHI 7.10.16–17. Keep the existing ECU-counter bridge and EIS controls.
// 1000 ms continuous reset hold is the simulator's user-requested interaction.
const prefix='panel-mosaic-lab/cockpit/';
const sheet=prefix+'fuel-used-physical-ch7-v1.css';
const asset='../../shared-assets/toggle-switch-small/Small_Silver_5Positions.webp';
const css=`
/* Actual Conventional photo 1463×1075: outer socket center (626,104), Ø54 px.
   Wider invisible touch target; the original Small Silver sprite remains untouched. */
#fuelUsedPhysicalCh7[data-mode="CONVENTIONAL"] .fuel-used-conventional {
 left:42.78879%;top:9.67442%;width:4.51128%;height:8.18605%;z-index:1;
}
#fuelUsedConventionalSelector[data-photo="SMALL_SILVER_5_POSITIONS"] {
 position:relative;appearance:none;touch-action:none;user-select:none;overflow:visible;
 -webkit-tap-highlight-color:transparent;padding:0;margin:0;
}
#fuelUsedConventionalSelector[data-photo="SMALL_SILVER_5_POSITIONS"]::before {
 content:"";position:absolute;left:50%;top:50%;width:208.49%;height:156.37%;
 transform:translate(-50%,-50%);pointer-events:none;
 background-image:url("${asset}");background-size:500% 100%;
 background-position:25% 0;background-repeat:no-repeat;
}
#fuelUsedConventionalSelector[data-position="RESET"]::before{background-position:75% 0}
#fuelUsedConventionalSelector[data-position="USED"]::before{background-position:100% 0}
`;
const body=`  control.dataset.photo='SMALL_SILVER_5_POSITIONS';
  control.title='Fuel Flow: hold UP RESET for 1 second; CENTER RATE; hold DOWN USED';
  control.setAttribute('aria-label',control.title);
  control.dataset.position='RATE';
  let input=null,lastPosition='RATE',timer=null,holdStart=0;
  const HOLD_MS=1000;
  function cancelTimer(){
   if(timer!==null)win.clearTimeout(timer);
   timer=null;
  }
  function commitReset(){
   timer=null;
   if(!input||lastPosition!=='RESET'||root.dataset.mode!=='CONVENTIONAL')return;
   const pending=HOLD_MS-(win.performance.now()-holdStart);
   if(pending>0){timer=win.setTimeout(commitReset,Math.ceil(pending));return;}
   command('RESET_FUEL_USED');
  }
  function move(position){
   if(position===lastPosition)return;
   cancelTimer();
   lastPosition=position;control.dataset.position=position;
   command('FUEL_MODE',position==='RATE'?'RATE':'USED');
   if(position==='RESET'){
    holdStart=win.performance.now();timer=win.setTimeout(commitReset,HOLD_MS);
   }
  }
  function finish(){
   if(!input)return;
   input=null;move('RATE');
  }
  endConventional=finish;
  function target(e){
   const b=control.getBoundingClientRect(),at=(e.clientY-b.top)/b.height;
   if(e.clientX<b.left||e.clientX>b.left+b.width||at<0||at>1)return null;
   return at<.34?'RESET':at>.66?'USED':'RATE';
  }
  control.addEventListener('pointerdown',e=>{
   if(input||root.dataset.mode!=='CONVENTIONAL'||(e.pointerType==='mouse'&&e.button!==0))return;
   e.preventDefault();e.stopPropagation();
   const position=target(e);if(!position)return;
   input={pointer:e.pointerId};
   control.setPointerCapture?.(e.pointerId);move(position);
  });
  control.addEventListener('pointermove',e=>{
   if(input?.pointer!==e.pointerId)return;
   e.preventDefault();e.stopPropagation();
   const position=target(e);if(position)move(position);else finish();
  });
  for(const name of ['pointerup','pointercancel','lostpointercapture'])control.addEventListener(name,e=>{
   if(input?.pointer!==e.pointerId)return;
   e.stopPropagation();
   // If the timer was delayed by main-thread load but the same real hold
   // lasted a full second, commit on normal release; cancel is never reset.
   if(name==='pointerup'&&target(e)==='RESET'&&lastPosition==='RESET'&&timer!==null&&
      win.performance.now()-holdStart>=HOLD_MS){cancelTimer();commitReset();}
   finish();
  });
  const  keys={ArrowUp:'RESET',ArrowDown:'USED',' ':'USED'};
  control.addEventListener('keydown',e=>{
   if(e.key==='Escape'){finish();return;}
   if(!Object.hasOwn(keys,e.key)||root.dataset.mode!=='CONVENTIONAL')return;
   e.preventDefault();e.stopPropagation();
   if(input||e.repeat)return;
   input={key:e.key};move(keys[e.key]);
  });
  control.addEventListener('keyup',e=>{
   if(input?.key!==e.key)return;
   e.preventDefault();e.stopPropagation();
   if(lastPosition==='RESET'&&timer!==null&&win.performance.now()-holdStart>=HOLD_MS){cancelTimer();commitReset();}
   finish();
  });
  control.addEventListener('blur',finish);
  win.addEventListener('blur',finish);
  doc.addEventListener('visibilitychange',()=>{if(doc.hidden)finish();});
`;
function once(s,a,b){
 if(s.split(a).length!==2)throw Error('Missing/ambiguous Conventional fuel-flow selector anchor: '+a);
 return s.replace(a,b);
}
function display(s){
 s=once(s,'let showButton=null,resetButton=null,lastGeometry=null;','let showButton=null,resetButton=null,lastGeometry=null,endConventional=null;');
 const start=s.indexOf("  const label=doc.createElement('span');label.className='fuel-flow-indicator';");
 const end=s.indexOf('\n }\n function mount(){',start);
 if(start<0||end<0||!s.slice(start,end).includes("win.addEventListener('blur',release);"))throw Error('Missing original Conventional reset handler');
 s=s.slice(0,start)+body+s.slice(end);
 // The Conventional layout is a descriptor with version/matrix/metadata,
 // not just a numeric rectangle. The original Object.values guard rejected it;
 // EIS is still validated against exactly the same four numeric properties.
 s=once(s,'  if(!Object.values(rect).every(Number.isFinite))return false;',"  if(![rect.x,rect.y,rect.w,rect.h].every(Number.isFinite))return false;");
 s=once(s,'  root.dataset.mode=mode;',"  if(lastMode==='CONVENTIONAL'&&mode!=='CONVENTIONAL')endConventional?.();\n  root.dataset.mode=mode;");
 return s;
}
function install(bytes){
 let n=0;
 for(const [name,b] of bytes){
  if(!name.startsWith(prefix)||!name.endsWith('.js'))continue;
  const s=b.toString();
  if(!s.includes("const control=makeButton(conv,")||!s.includes("'fuelUsedConventionalSelector','fuel-flow-selector'"))continue;
  const out=display(s);new Function(out);bytes.set(name,Buffer.from(out));n++;
 }
 if(!n||!bytes.has(sheet))throw Error('Missing released fuel-flow selector assets');
 bytes.set(sheet,Buffer.from(bytes.get(sheet).toString()+'\n'+css));
 return n;
}
module.exports={install,display,sheet,asset};
