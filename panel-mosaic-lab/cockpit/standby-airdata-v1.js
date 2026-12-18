/* Trainer standby pneumatic combination instrument. SHI FCOM 10.10.18–19
 * and 10.20.9: alternate static and No.2 auxiliary pitot, not the main ADCs.
 * Today the scenario is the ideal simulated source, not a sensor calibration. */
(function(w){
'use strict';
const STD=1013.25,MIN=800,MAX=1100,H=145442.16,P=5.2558797,T=36089.24,K=20805.7;
const PRESS=STD*(1-T/H)**P,INHG=33.8638866667;
const SITE=Object.freeze({sw:3942,sh:3591,x:3451,y:670,width:540,height:546,knob:[3459,1151,86,86]});
const cap=(x,a,b)=>Math.max(a,Math.min(b,x)),ok=Number.isFinite;
function dialRect({x=0,y=0,width,height},rect=[SITE.x,SITE.y,SITE.width,SITE.height]){
 const [a,b,c,d]=rect;return {x:x+width*a/SITE.sw,y:y+height*b/SITE.sh,width:width*c/SITE.sw,height:height*d/SITE.sh};
}
function indicated(pressureFt,qnh){
 if(!ok(pressureFt)||pressureFt< -2500||pressureFt>62000||!ok(qnh)||qnh<MIN||qnh>MAX)return null;
 if(qnh===STD)return pressureFt;
 const ambient=pressureFt<=T?STD*(1-pressureFt/H)**P:PRESS*Math.exp(-(pressureFt-T)/K);
 const scaled=ambient*STD/qnh;
 return scaled>=PRESS?H*(1-(scaled/STD)**(1/P)):T+K*Math.log(PRESS/scaled);
}
function input(frame){
 if(frame?.schema!=='B737_FLIGHT_SCENARIO_STATE_V1')return null;
 const alt=frame.altitudeFt,ias=frame.iasKt;
 return {pressureFt:ok(alt)?alt:null,iasKt:ok(ias)&&ias>=0&&ias<=450?ias:null,source:'SIMULATED_STANDBY_PITOT_STATIC'};
}
const wrap=(n,m)=>((n%m)+m)%m;
function view(data,qnh){
 const alt=indicated(data?.pressureFt,qnh);
 const altitudeFt=alt===null?null:cap(alt,-1000,50000);
 const ias=ok(data?.iasKt)&&data.iasKt>=0&&data.iasKt<=450?data.iasKt:null;
 return {qnh,mb:String(Math.round(qnh)),inHg:(qnh/INHG).toFixed(2),altitudeFt,iasKt:ias,
  negative:altitudeFt!==null&&altitudeFt<0,stripe:altitudeFt!==null&&altitudeFt>=0&&altitudeFt<10000,
  pointer:altitudeFt===null?null:wrap(altitudeFt,1000)*.36,source:data?.source??'NO_STANDBY_DATA'};
}
if(typeof module==='object'&&module.exports){module.exports={STD,MIN,MAX,SITE,dialRect,indicated,input,view};return;}
const d=w.document,s={qnh:STD,latest:null,display:null,bench:null,lastSmooth:-Infinity};
let glass,knob,home,parent,queued=0,repaint=false,previous='';
const face=(tag,attrs='',body='')=>'<'+tag+' '+attrs+'>'+body+'</'+tag+'>';
const tick=(x,y,x2,y2,stroke)=>'<path d="M'+x+' '+y+'L'+x2+' '+y2+'" stroke-width="'+stroke+'"/>';
const polar=(a,r)=>[120+Math.sin(a*Math.PI/180)*r,82-Math.cos(a*Math.PI/180)*r];
const altMarks=Array.from({length:50},(_,i)=>{
 const a=i*7.2,major=i%5===0,outer=polar(a,61),inner=polar(a,major?54:57),p=polar(a,52);
 return tick(...outer,...inner,major?1.85:1.04)+(major?face('text','x="'+p[0]+'" y="'+(p[1]+4)+'" class="sbpa-figure"',String(i/5)):'');
}).join('');
const speeds=Array.from({length:44},(_,i)=>i*10).filter(n=>n===0||n>=40);
function tapeX(n){return n<=40?n*1.35:54+(n-40)*2.12;}
const ticks=speeds.map(n=>{
 const x=tapeX(n),major=n%20===0;
 return tick(x,major?31:37,x,43,major?1.8:1.2)+(major?face('text','x="'+x+'" y="25" class="sbpa-speed-number"',String(n)):'');
}).join('');
const digits=Array.from({length:5},(_,i)=>{
 const x=87+i*16.5;
 return '<clipPath id="sbpaCol'+i+'"><rect x="'+(x-8)+'" y="46" width="16" height="23"/></clipPath>'+
 '<g clip-path="url(#sbpaCol'+i+')"><g data-sbpa-drum="'+i+'">'+[-1,0,1].map(n=>face('text','x="'+x+'" y="'+(63+n*20)+'" class="sbpa-digit"','0')).join('')+'</g></g>';
}).join('');
function svg(){
 return '<svg viewBox="0 0 240 240" aria-hidden="true"><defs>'+
 '<radialGradient id="sbpaGlow" cx=".49" cy=".29" r=".75"><stop stop-color="#343331"/><stop offset="1" stop-color="#141414"/></radialGradient>'+
 '<linearGradient id="sbpaInset" x2="0" y2="1"><stop stop-color="#090909"/><stop offset="1" stop-color="#202223"/></linearGradient>'+
 '<clipPath id="sbpaGlass"><ellipse cx="120" cy="120" rx="119" ry="118"/></clipPath>'+
 '<clipPath id="sbpaTape"><rect x="61" y="159" width="119" height="48" rx="1"/></clipPath>'+
 '<linearGradient id="sbpaTapeFade"><stop stop-color="#000"/><stop offset=".14" stop-color="#fff"/><stop offset=".86" stop-color="#fff"/><stop offset="1" stop-color="#000"/></linearGradient>'+
 '<mask id="sbpaTapeFadeMask" maskUnits="userSpaceOnUse" x="61" y="157" width="119" height="51"><rect x="61" y="157" width="119" height="51" fill="url(#sbpaTapeFade)"/></mask>'+
 '<pattern id="sbpaStripes" patternUnits="userSpaceOnUse" width="5" height="5" patternTransform="rotate(33)"><rect width="2.25" height="5" fill="#ddd8bd"/></pattern>'+
 '</defs><g clip-path="url(#sbpaGlass)"><ellipse cx="120" cy="120" rx="120" ry="120" fill="url(#sbpaGlow)" stroke="#0f1010" stroke-width="4"/>'+
 '<g class="sbpa-scale">'+altMarks+'</g>'+
 '<path d="M116 37h8l-4 6z" fill="#eee9d9"/>'+
 '<text x="120" y="105" class="sbpa-alt">ALT</text><text x="120" y="116" class="sbpa-small">100 FEET</text>'+
 '<path d="M74 46h24v-3h14v3h54v23h-54v3H98v-3H74z" fill="url(#sbpaInset)" stroke="#e4dfcb" stroke-width="1.25"/>'+
 digits+'<rect class="sbpa-stripe" x="76" y="48" width="17" height="19" fill="url(#sbpaStripes)"/>'+
 '<text class="sbpa-neg" x="83" y="61">NEG</text><text class="sbpa-unknown" x="120" y="62">–––––</text>'+
 '<g class="sbpa-needle"><path d="M120 18l3.25 14-1.6 67H118.4l-1.65-67Z" fill="#eeecdc" stroke="#1b1915" stroke-width=".8"/><circle cx="120" cy="82" r="6.3" fill="#403931" stroke="#1a1918" stroke-width="1.1"/><circle cx="120" cy="82" r="2.4" fill="#8b887b"/></g>'+
 '<text x="44" y="114" class="sbpa-small">MB</text><text x="196" y="114" class="sbpa-small">IN HG</text>'+
 '<rect x="24" y="118" width="40" height="19" rx="1.2" fill="url(#sbpaInset)" stroke="#bdbbad" stroke-width=".8"/>'+
 '<rect x="176" y="118" width="40" height="19" rx="1.2" fill="url(#sbpaInset)" stroke="#bdbbad" stroke-width=".8"/>'+
 '<text x="44" y="132" class="sbpa-pressure sbpa-mb">1013</text><text x="196" y="132" class="sbpa-pressure sbpa-in">29.92</text>'+
 '<path d="M25 151h190" stroke="#e9e3cb" stroke-width="1.65"/>'+
 '<rect x="60" y="158" width="120" height="50" rx="1.5" fill="url(#sbpaInset)" stroke="#6b685e" stroke-width="1.25"/>'+
 '<g clip-path="url(#sbpaTape)"><g mask="url(#sbpaTapeFadeMask)"><g class="sbpa-ticks sbpa-scale">'+ticks+'</g></g><text class="sbpa-s-unknown" x="120" y="188">---</text></g>'+
 '<path d="M120 204l-5 15h10Z" fill="#f3eddb"/><text x="89" y="223" class="sbpa-alt">IAS</text><text x="152" y="223" class="sbpa-small">KNOTS</text>'+
 '</g></svg>';
}
const css=`
#region-main .sbpa-face{position:absolute;box-sizing:border-box;pointer-events:none;z-index:5}
.sbpa-face svg{width:100%;height:100%;display:block;overflow:hidden}
.sbpa-scale{fill:none;stroke:#e6e3d6;stroke-linecap:round}
.sbpa-face text{font-family:Arial,sans-serif;stroke:none;fill:#f4f0e2;text-anchor:middle;font-weight:650}
.sbpa-face .sbpa-figure,.sbpa-alt{font-size:12px}
.sbpa-pressure,.sbpa-digit,.sbpa-speed-number{font-variant-numeric:tabular-nums;font-size:13px;font-weight:700}
.sbpa-digit{font-size:15px}
.sbpa-small{font-size:7.5px;letter-spacing:.35px}
.sbpa-face .sbpa-neg{fill:#fc645b;font-size:7px;visibility:hidden}
.sbpa-unknown,.sbpa-s-unknown{font-size:12px;visibility:hidden}
.sbpa-face[data-alt-valid="false"] :is([data-sbpa-drum],.sbpa-needle,.sbpa-stripe){visibility:hidden}
.sbpa-face[data-alt-valid="false"] .sbpa-unknown,.sbpa-face[data-ias-valid="false"] .sbpa-s-unknown{visibility:visible}
.sbpa-face[data-ias-valid="false"] .sbpa-ticks{visibility:hidden}
.sbpa-face[data-stripes="false"] .sbpa-stripe{visibility:hidden}
.sbpa-face[data-negative="true"] .sbpa-neg{visibility:visible}
#region-main .sbpa-knob{position:absolute;z-index:6;border:0;border-radius:50%;overflow:hidden;touch-action:none;cursor:grab;
 padding:0;background:radial-gradient(circle at 34% 26%,#76716a 0 10%,#3f3c37 28%,#2b2a28 58%,#1d1b19 88%);box-shadow:0 1px 2px #1a1713a0,inset 0 0 0 1px #34312c}
.sbpa-knob:after{content:'';position:absolute;left:48%;top:7%;width:7%;height:24%;background:#c9c4a4b8;border-radius:1px;transform-origin:50% 179%;transform:rotate(var(--sbpa-turn,0deg))}
.sbpa-knob:active{cursor:grabbing!important}.sbpa-knob:focus-visible{outline:2px solid #e8ba6e}
.pan-mode #region-main .sbpa-knob,.reference-mode #region-main .sbpa-knob{pointer-events:none}
.reference-mode .sbpa-face,.reference-mode .sbpa-knob{display:none}`;
const style=d.createElement('style');style.textContent=css;d.head.append(style);
const place=(node,r)=>Object.assign(node.style,{left:r.x+'px',top:r.y+'px',width:r.width+'px',height:r.height+'px'});
function paint(){
 queued=0;if(!glass?.isConnected)return;
 const m=view(s.display,s.qnh),sig=[m.mb,m.inHg,m.altitudeFt,m.iasKt,m.source].join('|');
 if(sig===previous)return;previous=sig;
 glass.dataset.altValid=String(m.altitudeFt!==null);glass.dataset.iasValid=String(m.iasKt!==null);
 glass.dataset.stripes=String(m.stripe);glass.dataset.negative=String(m.negative);
 glass.dataset.source=m.source;
 glass.setAttribute('aria-label','Standby altimeter and airspeed; '+(m.altitudeFt===null?'altitude unavailable':Math.round(m.altitudeFt)+' feet')+
  ', '+(m.iasKt===null?'airspeed unavailable':Math.round(m.iasKt)+' knots')+', '+m.mb+' hectopascals, '+m.inHg+' inches mercury');
 glass.querySelector('.sbpa-mb').textContent=m.mb;glass.querySelector('.sbpa-in').textContent=m.inHg;
 knob.style.setProperty('--sbpa-turn',((m.qnh-STD)*11%360)+'deg');
 knob.setAttribute('aria-valuenow',m.mb);knob.setAttribute('aria-valuetext',m.mb+' hPa / '+m.inHg+' inHg');
 if(m.pointer!==null){
  glass.querySelector('.sbpa-needle').setAttribute('transform','rotate('+m.pointer+' 120 82)');
  const drums=glass.querySelectorAll('[data-sbpa-drum]'),value=Math.abs(m.altitudeFt);
  const frames=w.B737MechanicalNumberWheelsV1?.framesTwenty?.(value,5);
  for(const [i,node] of drums.entries()){
   const f=frames?.[i];
   let glyphs=f?[f.next,f.digit,f.previous]:[0,String(Math.floor(value/20)*20).padStart(5,'0')[i],0];
   if(i===0&&(m.stripe||m.negative))glyphs=['','',''];
   for(const [j,glyph] of [...node.children].entries()){const t=String(glyphs[j]);if(glyph.textContent!==t)glyph.textContent=t;}
   node.setAttribute('transform','translate(0 '+((f?.fraction??0)*20)+')');
  }
 }
 if(m.iasKt!==null)glass.querySelector('.sbpa-ticks').setAttribute('transform','translate('+(120-tapeX(m.iasKt))+' 163)');
}
function schedule(){if(!queued)queued=w.requestAnimationFrame(paint);}
function setQnh(n){
 if(!ok(n))return s.qnh;
 s.qnh=cap(Math.round(n*100)/100,MIN,MAX);schedule();return s.qnh;
}
function mount(){
 parent=d.querySelector('#region-main .region-native');
 home=parent?.querySelector('.texture-piece[data-piece="captain"]');
 if(!home||!parent)return false;
 const st=home.style,base={x:parseFloat(st.left),y:parseFloat(st.top),width:parseFloat(st.width),height:parseFloat(st.height)};
 if(!Object.values(base).every(ok)||base.width<=0||base.height<=0)return false;
 if(!glass?.isConnected||glass.parentNode!==parent){
  glass?.remove();knob?.remove();glass=d.createElement('div');glass.className='sbpa-face';glass.dataset.standbyAirdata='combined';
  glass.setAttribute('role','img');glass.innerHTML=svg();
  knob=d.createElement('button');knob.type='button';knob.className='sbpa-knob';knob.title='Standby BARO';
  knob.setAttribute('role','slider');knob.setAttribute('aria-label','Standby BARO');knob.setAttribute('aria-valuemin',String(MIN));knob.setAttribute('aria-valuemax',String(MAX));
  let drag=null;
  knob.addEventListener('keydown',e=>{
   const sign=['ArrowUp','ArrowRight'].includes(e.key)?1:['ArrowDown','ArrowLeft'].includes(e.key)?-1:0;
   if(!sign)return;e.preventDefault();e.stopPropagation();setQnh(s.qnh+sign*(e.shiftKey?10:1));
  });
  knob.addEventListener('wheel',e=>{e.preventDefault();e.stopPropagation();if(e.deltaY)setQnh(s.qnh-Math.sign(e.deltaY));},{passive:false});
  knob.addEventListener('pointerdown',e=>{if(e.button!==0)return;e.stopPropagation();drag={id:e.pointerId,x:e.clientX,y:e.clientY,d:0};knob.setPointerCapture?.(e.pointerId);});
  knob.addEventListener('pointermove',e=>{
   if(drag?.id!==e.pointerId)return;e.preventDefault();e.stopPropagation();
   const x=e.clientX-drag.x,y=drag.y-e.clientY;drag.d+=Math.abs(x)>Math.abs(y)?x:y;drag.x=e.clientX;drag.y=e.clientY;
   const steps=Math.trunc(drag.d/7);if(steps){drag.d-=steps*7;setQnh(s.qnh+steps);}
  });
  for(const name of ['pointerup','pointercancel','lostpointercapture'])knob.addEventListener(name,()=>{drag=null;});
  knob.addEventListener('click',e=>e.stopPropagation());
  parent.append(glass,knob);previous='';
 }
 place(glass,dialRect(base));place(knob,dialRect(base,SITE.knob));schedule();return true;
}
function requestMount(){if(!repaint){repaint=true;w.requestAnimationFrame(()=>{repaint=false;mount();});}}
function accept(frame,reset=false){
 s.latest=input(frame);
 if(reset||!s.latest)s.lastSmooth=-Infinity;
 if(w.performance.now()-s.lastSmooth>170||!s.latest||s.latest.pressureFt===null||s.latest.iasKt===null){
  s.display=s.latest??s.bench;schedule();
 }
}
for(const event of ['b737:cockpit-mounted','b737:engine-indication-view','b737:aircraft-profile-change'])w.addEventListener(event,requestMount);
w.addEventListener('b737:flight-scenario-state',e=>accept(e.detail));
w.addEventListener('b737:flight-scenario-loaded',()=>accept(w.B737UnifiedFlightScenarioV1?.getState?.(),true));
w.addEventListener('b737:flight-scenario-stopped',()=>accept(null,true));
// Apply only display interpolation; the pressure-setting calculation and
// diagnostics retain the actual current simulated source sample.
w.addEventListener('b737:flight-presentation-frame',e=>{
 const v=input(e.detail?.frame);
 if(s.latest?.pressureFt===null||s.latest?.iasKt===null||!s.latest||!v)return;
 s.lastSmooth=w.performance.now();s.display=v;schedule();
});
let wired=false;
function wire(){
 const bus=w.B737UnifiedAvionicsNetworkV1;if(wired||!bus?.subscribe)return;
 wired=true;
 bus.subscribe('flightcontext.state',record=>{
  const v=record?.quality==='VALID'&&record.origin==='TRAINING_SCENARIO'?record.value:null;
  // A stale scenario echo is not the independent pre-scenario bench source.
  s.bench=v?.source==='ISN13_18_TRAINING_FLIGHT_CONDITIONS_NOT_ADC'?
   input({schema:'B737_FLIGHT_SCENARIO_STATE_V1',altitudeFt:v.pressureAltitudeFt,iasKt:v.iasKt}):null;
  if(!s.latest){s.display=s.bench;schedule();}
 });
}
w.addEventListener('b737:cockpit-mounted',wire);
wire();
w.B737StandbyAirdataV1=Object.freeze({mount,setQnh,getState:()=>view(s.latest??s.bench,s.qnh)});
requestMount();
if(w.B737UnifiedFlightScenarioV1?.getDiagnostics?.()?.active===true)accept(w.B737UnifiedFlightScenarioV1?.getState?.());
})(typeof window==='object'?window:globalThis);
