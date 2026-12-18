/* Trainer standby pneumatic combination instrument. SHI FCOM 10.10.18–19
 * and 10.20.9: alternate static and No.2 auxiliary pitot, not the main ADCs.
 * Today the scenario is the ideal simulated source, not a sensor calibration. */
(function(w){
'use strict';
const STD=1013.25,MIN=800,MAX=1100,H=145442.16,P=5.2558797,T=36089.24,K=20805.7;
const PRESS=STD*(1-T/H)**P,INHG=33.8638866667;
const SITE=Object.freeze({sw:3942,sh:3591,x:3451,y:670,width:505,height:546,knob:[3459,1151,86,86]});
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
// The instrument-lab has the calibrated Classic standby photograph and
// separate spindle, pressure knob, flags and tape sprites. Mount its glass
// inside the original Captain-panel bezel, not over the cabinet hardware.
const artwork=new URL('./instrument-lab/standby/',d.currentScript.src);
const asset=name=>new URL(name+'.png',artwork).href;
const face=(tag,attrs='',body='')=>'<'+tag+' '+attrs+'>'+body+'</'+tag+'>';
const photo=(name,x,y,width,height,cls='')=>'<image class="'+cls+'" href="'+asset(name)+'" x="'+x+'" y="'+y+'" width="'+width+'" height="'+height+'"/>';
const tick=(x,y,x2,y2,stroke)=>'<path d="M'+x+' '+y+'L'+x2+' '+y2+'" stroke-width="'+stroke+'"/>';
const speeds=[0,...Array.from({length:40},(_,i)=>60+i*10)];
function tapeX(n){return n<=60?n*68/60:68+(n-60)*4.2;}
const ticks=speeds.map(n=>{
 const x=tapeX(n),major=n<=220?n%20===0:n===250||n%50===0;
 return tick(x,major?54:78,x,106,major?5:3)+
 (major?face('text','x="'+x+'" y="46" class="sbpa-speed-number"',String(n)):'');
}).join('');
const digits=[379,446,504,547,589].map((x,i)=>{
 const y=i===1?258:288, height=i===1?116:57, step=i===1?70:57;
 return '<clipPath id="sbpaCol'+i+'"><rect x="'+(x-22)+'" y="'+y+'" width="44" height="'+height+'"/></clipPath>'+
 '<g clip-path="url(#sbpaCol'+i+')"><g data-sbpa-drum="'+i+'" data-step="'+step+'">'+
 [-1,0,1].map(n=>face('text','x="'+x+'" y="'+(336+n*step)+'" class="sbpa-digit"','0')).join('')+'</g></g>';
}).join('');
function svg(){
 return '<svg viewBox="77 66 921 920" preserveAspectRatio="none" aria-hidden="true"><defs>'+
 '<clipPath id="sbpaGlass"><ellipse cx="527" cy="521" rx="450" ry="454"/></clipPath>'+
 '<clipPath id="sbpaTape"><rect x="295" y="735" width="438" height="106"/></clipPath>'+
 '<linearGradient id="sbpaDrumWell" x1="0" x2="0" y1="0" y2="1"><stop stop-color="#111212"/><stop offset=".38" stop-color="#292927"/><stop offset=".73" stop-color="#252524"/><stop offset="1" stop-color="#111212"/></linearGradient>'+
 '<linearGradient id="sbpaSteelSide"><stop stop-color="#000" stop-opacity=".58"/><stop offset=".10" stop-color="#000" stop-opacity=".1"/><stop offset=".9" stop-color="#000" stop-opacity=".1"/><stop offset="1" stop-color="#000" stop-opacity=".58"/></linearGradient>'+
 '<radialGradient id="sbpaGlassTone" cx=".28" cy=".18" r=".83"><stop stop-color="#b2b9bc" stop-opacity=".12"/><stop offset=".62" stop-color="#9d8e7a" stop-opacity=".02"/><stop offset="1" stop-color="#000" stop-opacity=".25"/></radialGradient>'+
 '</defs><g clip-path="url(#sbpaGlass)">'+
 photo('face',0,0,1081,1067,'sbpa-stock-face')+
 // This is the one worn/absent legend on the repo-native photo.
 '<text x="321" y="315" class="sbpa-figure">8</text>'+
 '<path d="M356 287h62v-25h59v25h129v60H477v25h-59v-25h-62z" fill="url(#sbpaDrumWell)"/>'+
 digits+photo('alt-stripes',357,289,49,53,'sbpa-stripe')+
 '<text class="sbpa-neg" x="380" y="327">NEG</text><text class="sbpa-unknown" x="482" y="328">––––</text>'+
 '<g class="sbpa-needle">'+photo('needle',475,166,56,360)+'</g>'+
 '<rect x="170" y="527" width="139" height="54" fill="url(#sbpaDrumWell)"/>'+
 '<rect x="725" y="527" width="146" height="54" fill="url(#sbpaDrumWell)"/>'+
 '<text x="240" y="567" class="sbpa-pressure sbpa-mb">1013</text><text x="799" y="567" class="sbpa-pressure sbpa-in">2992</text>'+
 '<g clip-path="url(#sbpaTape)"><rect x="295" y="735" width="438" height="106" fill="url(#sbpaDrumWell)"/>'+
 '<g class="sbpa-ticks sbpa-scale">'+photo('ias-stripes',-68,7,69,97)+ticks+'</g><text class="sbpa-s-unknown" x="518" y="809">–––</text>'+
 '<rect x="295" y="735" width="438" height="106" fill="url(#sbpaSteelSide)"/></g>'+
 '<ellipse cx="527" cy="521" rx="439" ry="446" fill="url(#sbpaGlassTone)"/>'+
 '</g></svg>';
}
const css=`
#region-main .sbpa-face{position:absolute;box-sizing:border-box;pointer-events:none;z-index:5}
.sbpa-face svg{width:100%;height:100%;display:block;overflow:hidden}
.sbpa-scale{fill:none;stroke:#e1e1dc;stroke-linecap:butt}
.sbpa-face text{font-family:"Arial Narrow",Arial,sans-serif;stroke:none;fill:#dcdcd5;text-anchor:middle;font-weight:600}
.sbpa-figure{font-style:italic;font-size:48px}
.sbpa-pressure,.sbpa-digit,.sbpa-speed-number{font-variant-numeric:tabular-nums;font-size:43px;letter-spacing:1.6px}
.sbpa-speed-number{font-size:41px;font-weight:500;letter-spacing:1px}
.sbpa-digit{font-size:52px;font-weight:550;letter-spacing:0}
.sbpa-face .sbpa-neg{fill:#e36455;font-size:22px;visibility:hidden}
.sbpa-unknown,.sbpa-s-unknown{font-size:42px;visibility:hidden}
.sbpa-face[data-alt-valid="false"] :is([data-sbpa-drum],.sbpa-needle,.sbpa-stripe){visibility:hidden}
.sbpa-face[data-alt-valid="false"] .sbpa-unknown,.sbpa-face[data-ias-valid="false"] .sbpa-s-unknown{visibility:visible}
.sbpa-face[data-ias-valid="false"] .sbpa-ticks{visibility:hidden}
.sbpa-face[data-stripes="false"] .sbpa-stripe{visibility:hidden}
.sbpa-face[data-negative="true"] .sbpa-neg{visibility:visible}
#region-main .sbpa-knob{position:absolute;z-index:6;border:0;border-radius:50%;touch-action:none;cursor:grab;
 padding:0;background:transparent center/contain no-repeat;transform:rotate(var(--sbpa-turn,0deg));filter:drop-shadow(0 .6px .6px #050403ab)}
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
 glass.querySelector('.sbpa-mb').textContent=m.mb;glass.querySelector('.sbpa-in').textContent=m.inHg.replace('.','');
 knob.style.setProperty('--sbpa-turn',((m.qnh-STD)*11%360)+'deg');
 knob.setAttribute('aria-valuenow',m.mb);knob.setAttribute('aria-valuetext',m.mb+' hPa / '+m.inHg+' inHg');
 if(m.pointer!==null){
  glass.querySelector('.sbpa-needle').setAttribute('transform','rotate('+m.pointer+' 503 381)');
  const drums=glass.querySelectorAll('[data-sbpa-drum]'),value=Math.abs(m.altitudeFt);
  const frames=w.B737MechanicalNumberWheelsV1?.framesTwenty?.(value,5);
  for(const [i,node] of drums.entries()){
   const f=frames?.[i];
   let glyphs=f?[f.next,f.digit,f.previous]:[0,String(Math.floor(value/20)*20).padStart(5,'0')[i],0];
   if(i===0&&(m.stripe||m.negative))glyphs=['','',''];
   for(const [j,glyph] of [...node.children].entries()){const t=String(glyphs[j]);if(glyph.textContent!==t)glyph.textContent=t;}
   node.setAttribute('transform','translate(0 '+((f?.fraction??0)*Number(node.dataset.step))+')');
  }
 }
 if(m.iasKt!==null)glass.querySelector('.sbpa-ticks').setAttribute('transform','translate('+(518-tapeX(m.iasKt))+' 735)');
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
  knob=d.createElement('button');knob.type='button';knob.className='sbpa-knob';knob.title='Standby BARO';knob.style.backgroundImage='url('+JSON.stringify(asset('baro-knob'))+')';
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
