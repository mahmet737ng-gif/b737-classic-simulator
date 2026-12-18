/* B737 Classic Standby Horizon. Boeing 737 Classic FCOM 10.10.9–10,
 * SHI FCOM 10.20.9. Independent gyro representation for the trainer. */
(function(w){
'use strict';
const SPIN=60000,SETTLE=180000;
const banks=[-60,-45,-30,-20,-10,0,10,20,30,45,60];
const degree=(n,max)=>Number.isFinite(n)&&Math.abs(n)<=max;
function readAttitude(sample){
 if(sample?.schema!=='B737_FLIGHT_SCENARIO_STATE_V1'||!degree(sample.pitchDeg,90)||!degree(sample.bankDeg,180))return null;
 return {pitch:sample.pitchDeg,roll:sample.bankDeg};
}
function project(s,now){
 const ms=s.since===null?0:Math.max(0,now-s.since),caged=s.power===true&&s.held;
 const attended=degree(s.pitch,90)&&degree(s.roll,180);
 const live=s.power===true&&ms>=SPIN&&attended;
 const parked=degree(s.lastPitch,90)&&degree(s.lastRoll,180);
 return {ms,caged,warmed:ms>=SETTLE,reliable:live&&ms>=SETTLE&&!caged,
  // This is a mechanical ball. Removing power invalidates the indication,
  // not its rendering; retain the last tracked pose behind the GYRO flag.
  gyroFlag:!live||caged,visible:live||caged,
  pitch:caged?0:live?s.pitch:parked?s.lastPitch:0,
  roll:caged?0:live?s.roll:parked?s.lastRoll:0};
}
if(typeof module==='object'&&module.exports){module.exports={project,readAttitude,banks,SPIN,SETTLE};return;}
const d=w.document,s={power:null,since:null,held:false,pitch:null,roll:null,lastPitch:null,lastRoll:null};
const modes=[
 ['#region-main .texture-piece[data-piece="engine"]',1235,1274,[46,450,198,200],[329,690,43]],
 ['#region-main .conventional-engine-photo-wrap-v1',1463,1075,[53,374,189,188],[250,562,20]]
];
const homes=new Map(),pct=(v,span)=>v/span*100+'%';
const pad=(node,x,y,ww,hh,sw,sh)=>Object.assign(node.style,{left:pct(x,sw),top:pct(y,sh),width:pct(ww,sw),height:pct(hh,sh)});
const polar=(a,r)=>[100+r*Math.sin(a*Math.PI/180),100-r*Math.cos(a*Math.PI/180)];
const scale=banks.map(a=>'<path d="M'+polar(a,97).join(' ')+'L'+polar(a,a%30===0?88:92).join(' ')+'" stroke-width="'+(a===0?3:2)+'"/>').join('');
const ladder=Array.from({length:36},(_,i)=>(i-18+(i>=18?1:0))*5).map(a=>{
 const y=-a*2.65,major=a%10===0,span=a%20===0?52:major?39:19;
 return '<path d="M'+(-span)+' '+y+'Q0 '+(y+Math.sign(y)*Math.min(12,Math.abs(y)*.12))+' '+span+' '+y+'" stroke-width="'+(major?2:1.55)+'"/>'+
 (major?[-span-11,span+11].map(x=>'<text x="'+x+'" y="'+(y+3.4)+'">'+Math.abs(a)+'</text>').join(''):'');
}).join('');
function face(){
 return '<svg viewBox="0 0 200 200" aria-hidden="true" focusable="false"><defs>'+
 '<linearGradient id="SAISky" x2="0" y2="1"><stop offset="0" stop-color="#5194af"/><stop offset="1" stop-color="#b5d9de"/></linearGradient>'+
 '<linearGradient id="SAIGround" x2="0" y2="1"><stop offset="0" stop-color="#382d23"/><stop offset="1" stop-color="#64503b"/></linearGradient>'+
 '<radialGradient id="SAIGlass"><stop offset=".68" stop-opacity="0"/><stop offset="1" stop-opacity=".48"/></radialGradient></defs>'+
 '<g class="sai-visor"><g class="sai-bank"><g class="sai-pitch">'+
 '<rect x="-530" y="-530" width="1060" height="530" fill="url(#SAISky)"/>'+
 '<rect x="-530" y="0" width="1060" height="530" fill="url(#SAIGround)"/>'+
 '<path d="M-530 0H530" stroke="#f8f6df" stroke-width="2.7"/>'+
 '<g class="sai-ladder">'+ladder+'</g></g></g></g>'+
 '<circle cx="100" cy="100" r="100" fill="url(#SAIGlass)"/>'+
 '<g class="sai-rim">'+scale+'</g><g class="sai-index"><path d="M100 27L94 17H106Z" fill="#e9e9df"/></g>'+
 '<g class="sai-aircraft"><path d="M44 100H73L84 111M156 100H127L116 111M99 100h2"/>'+
 '<path class="sai-aircraft-light" d="M44 99H73L84 110M156 99H127L116 110M99 99h2"/></g>'+
 '<g class="sai-flag" transform="translate(127 38)"><rect x="-2" y="-2" width="43" height="20" rx="1" fill="#9c201b"/><text x="19.5" y="12">GYRO</text></g></svg>';
}
const css=`
.sai-face,.sai-knob{position:absolute;box-sizing:border-box}
.sai-face{border-radius:50%;overflow:hidden;pointer-events:none;z-index:5;background:#141211}
.sai-face svg{width:100%;height:100%;display:block}
.sai-rim,.sai-ladder{fill:none;stroke:#e6e3d6;stroke-linecap:round}
.sai-ladder text,.sai-flag text{stroke:none;fill:#f4f4e9;font:700 11px Arial,sans-serif;text-anchor:middle}
.sai-aircraft{stroke:#3a2616;stroke-width:7;fill:none;stroke-linecap:round;stroke-linejoin:round}
.sai-aircraft-light{stroke:#d9b670;stroke-width:4}
.sai-face[data-attitude="false"] .sai-visor{opacity:.64}
.sai-face[data-attitude="false"] .sai-index{visibility:hidden}
.sai-face[data-flag="false"] .sai-flag{visibility:hidden}
/* EIS retains the photographed outer bank graduation; only Non-EIS needs internal ticks. */
.texture-piece[data-piece="engine"] .sai-rim{display:none}
#region-main .sai-knob{pointer-events:auto;border-radius:50%;padding:0;cursor:grab;touch-action:none;z-index:6;appearance:none}
#region-main .sai-knob:is(button,:hover,:active,:focus){background:transparent!important;border:0!important;box-shadow:none!important}
#region-main .sai-knob[aria-pressed="true"]{cursor:grabbing;box-shadow:inset 0 0 0 1px #c9c4a680!important}
#region-main .sai-knob:focus-visible{outline:2px solid #e8ba6e}
.pan-mode #region-main .sai-knob,.reference-mode #region-main .sai-knob{pointer-events:none}
html[data-engine-indication="CONVENTIONAL"] .texture-piece[data-piece="engine"] :is(.sai-knob,.sai-face){display:none}
.reference-mode .sai-face{display:none}
`;
const sheet=d.createElement('style');sheet.textContent=css;d.head.append(sheet);
let timer=0,painted='',mountPending=false;
function render(){
 const p=project(s,w.performance.now());
 if(p.visible&&!p.caged){s.lastPitch=p.pitch;s.lastRoll=p.roll;}
 const key=[s.held,p.visible,p.gyroFlag,p.reliable,p.warmed,p.pitch.toFixed(2),p.roll.toFixed(2)].join(',');
 if(key===painted)return;painted=key;
 for(const v of homes.values()){
  v.face.dataset.attitude=String(p.visible);v.face.dataset.valid=String(p.reliable);
  v.face.dataset.warmed=String(p.warmed);v.face.dataset.flag=String(p.gyroFlag);
  v.face.setAttribute('aria-label',p.gyroFlag?'Standby attitude indicator, GYRO flag, unreliable':'Standby attitude indicator');
  v.bank.setAttribute('transform','translate(100 100) rotate('+(-p.roll)+')');
  v.pitch.setAttribute('transform','translate(0 '+(p.pitch*2.65)+')');
  v.index.setAttribute('transform','rotate('+(-p.roll)+' 100 100)');
  v.knob.setAttribute('aria-pressed',String(s.held));
 }
}
function release(){if(s.held){s.held=false;render();}}
function updatePower(power){
 if(power===s.power)return;
 s.power=power;s.since=power===true?w.performance.now():null;
 if(power!==true)s.held=false;
 if(timer){w.clearInterval(timer);timer=0;}
 if(power===true)timer=w.setInterval(()=>{
  render();if(s.since!==null&&w.performance.now()-s.since>=SETTLE){w.clearInterval(timer);timer=0;}
 },500);
 render();
}
function readPower(){const b=w.B737ISNCockpitV1?.getState?.()?.state?.electrical?.bus?.battery;
 updatePower(b===true?true:b===false?false:null);}
function observe(sample){
 const a=readAttitude(sample);
 s.pitch=a?.pitch??null;s.roll=a?.roll??null;
 render();
}
function mount(){
 for(const [selector,sw,sh,dial,button] of modes){
  const home=d.querySelector(selector);if(!home||homes.get(selector)?.home===home)continue;
  const display=d.createElement('div');display.className='sai-face';display.setAttribute('role','img');
  display.setAttribute('aria-label','Standby attitude indicator');
  display.innerHTML=face().replace(/SAI(Sky|Ground|Glass)/g,m=>m+sw);pad(display,...dial,sw,sh);
  const knob=d.createElement('button');knob.type='button';knob.className='sai-knob';
  knob.title='Pull to cage standby gyro';knob.setAttribute('aria-label','Standby gyro: pull and hold to cage');
  const [x,y,r]=button;pad(knob,x-r,y-r,2*r,2*r,sw,sh);
  const hold=e=>{if(s.power!==true)return;e.preventDefault();e.stopPropagation();s.held=true;render();};
  knob.addEventListener('pointerdown',e=>{if(e.button!==0)return;hold(e);if(s.held)knob.setPointerCapture?.(e.pointerId);});
  for(const name of ['pointerup','pointercancel','lostpointercapture','blur'])knob.addEventListener(name,release);
  knob.addEventListener('keydown',e=>{if(!e.repeat&&(e.key===' '||e.key==='Enter'))hold(e);});
  knob.addEventListener('keyup',e=>{if(e.key===' '||e.key==='Enter'){e.preventDefault();release();}});
  if(sw===1463)home.removeAttribute('aria-hidden'); // source img remains decorative
  home.append(display,knob);homes.set(selector,{home,face:display,bank:display.querySelector('.sai-bank'),
   index:display.querySelector('.sai-index'),pitch:display.querySelector('.sai-pitch'),knob});painted='';
 }
 render();
}
function refreshMount(){if(mountPending)return;mountPending=true;w.requestAnimationFrame(()=>{mountPending=false;mount();});}
for(const event of ['b737:cockpit-mounted','b737:engine-indication-view','b737:aircraft-profile-change'])w.addEventListener(event,refreshMount);
w.addEventListener('blur',release);
let lastFrame=0;
w.addEventListener('b737:flight-presentation-frame',e=>{lastFrame=w.performance.now();observe(e.detail?.frame);});
w.addEventListener('b737:flight-scenario-state',e=>{if(!lastFrame||w.performance.now()-lastFrame>250)observe(e.detail);});
w.addEventListener('b737:flight-scenario-stopped',()=>{lastFrame=0;observe(null);});
let wired=false;
function wirePower(){
 if(wired)return;const network=w.B737UnifiedAvionicsNetworkV1;if(!network?.subscribe)return;
 network.subscribe('electrical.buses',record=>{
  const battery=record?.quality==='VALID'?record.value?.bus?.battery:null;
  updatePower(battery===true?true:battery===false?false:null);
 });wired=true;
}
w.addEventListener('b737:electrical-owner-ready',()=>{wirePower();if(!wired)readPower();});
w.addEventListener('b737:electrical-v7-state',()=>{if(!wired)readPower();});
w.addEventListener('b737:cockpit-mounted',wirePower);
w.B737StandbyAttitudeV1=Object.freeze({getState:()=>({...project(s,w.performance.now()),power:s.power}),mount});
refreshMount();wirePower();if(!wired)readPower();
const scene=w.B737UnifiedFlightScenarioV1;
if(scene?.getDiagnostics?.()?.active===true)observe(scene.getState?.());
})(typeof window==='object'?window:globalThis);
