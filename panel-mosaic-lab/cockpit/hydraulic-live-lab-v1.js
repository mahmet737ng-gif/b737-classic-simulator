/* HYD-LAB-UI-0001
 * Independent FCOM-oriented system lab: one native OH17 photo panel,
 * independently animated actual engine hydraulic dial photo layers,
 * genuine switch event routing and 61+ explicit selectable failures.
 * No top-level cockpit visual edit, and no claimed production ECU authority.
 */
(function(){'use strict';
 const Core=window.B737ClassicHydraulicLabCoreV1;
 const Cal=window.B737HydraulicGaugeCalibrationV2;
 if(!Core||!Cal)return;
 const OH={x:1231,y:1818,w:425,h:283};
 const PHOTO_ENGINE='../../panel-mosaic-lab/assets/locked/2026-10-23/B737_Engine_Standby_Instruments_Blank.png';
 const PHOTO_BRAKE='./assets/B737_Right_Main_Instruments_GPWS_TERRAIN_LEFT_V3.png';
 const NEEDLES=Object.freeze([
  {id:'A',title:'HYD SYSTEM A · PRESS',photo:PHOTO_ENGINE,face:'eng.hyd_pressure.a'},
  {id:'B',title:'HYD SYSTEM B · PRESS',photo:PHOTO_ENGINE,face:'eng.hyd_pressure.b'},
  {id:'BRAKE',title:'BRAKE ACCUMULATOR · PRESS',photo:PHOTO_BRAKE,face:'fo.hyd_brake_pressure'}
 ]);
 const CATEGORY=[
  {name:'NORMAL',title:'NORMAL OPERATIONS'},
  {name:'ABNORMAL',title:'ABNORMAL PROCEDURES'},
  {name:'EMERGENCY',title:'EMERGENCY / COMBINED FAILURES'},
  {name:'PUMPS',title:'PUMP FAILURES · INDIVIDUAL / OVERHEAT'},
  {name:'POWER',title:'ELECTRICAL POWER / RESERVOIR AIR'},
  {name:'SYSTEM',title:'HYD A/B PRESSURE, LEAKS, QUANTITY'},
  {name:'STANDBY',title:'STANDBY HYDRAULICS'},
  {name:'BRAKES',title:'BRAKES & ACCUMULATOR'},
  {name:'FLIGHT_CONTROLS',title:'FLIGHT CONTROL HYDRAULIC USERS'},
  {name:'SENSORS',title:'INDICATORS / TRANSDUCERS'},
  {name:'WARNINGS',title:'LOW PRESS / OVERHEAT / MASTER CAUTION'}
 ];
 let dialog=null,frame=null,frameDoc=null,ready=false,timer=null,lastAt=0;
 let model=Core.loadPreset('healthy'),output=Core.evaluate(model),preset='healthy';
 let lampTest=false,bound=false,pauseSync=false,lastReason='All systems healthy';
 const $=id=>dialog?.querySelector('#'+id);
 const safe=(x)=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 function after(actions){
  for(const action of actions){model=Core.command(model,action);}
  output=Core.evaluate(model);render();
 }
 function nativeSwitch(id,next){
  if(!ready)return false;
  const win=frame?.contentWindow,api=win?.B737OverheadToggles;
  const current=api?.getState?.()?.[id];
  if(!api||!Core.PUMP[id]||current===undefined)return false;
  if(current!==next){
   const button=frameDoc?.getElementById('toggle-'+id);
   if(!button)return false;
   button.click();
  }
  return api.getState()[id]===next;
 }
 function syncAll(){
  if(!ready)return;
  pauseSync=true;
  try{for(const [id,v] of Object.entries(model.switches))nativeSwitch(id,v);}
  finally{pauseSync=false;}
 }
 function inject(id){
  const active=model.faults.includes(id);
  model=Core.command(model,{type:active?'CLEAR':'INJECT',id});
  preset='manual';
  lastReason=(active?'Cleared ':'Injected ')+(Core.getFault(id)?.label||id);
  output=Core.evaluate(model);render();
 }
 function choosePreset(id){
  const s=Core.PRESETS.find(p=>p.id===id);
  if(!s)return false;
  model=Core.loadPreset(id);preset=id;lastReason=s.label;
  const panel=window.B737UnifiedFireLights?.getState?.();
  if(panel)for(const n of [1,2])model.env['fireHandle'+n]=panel.handles['ENG'+n].pulled;
  if(id==='a-lost'||id==='b-lost'||id==='dual-lost'){
   model=Core.step(model,30); // leak scenario settles close to zero system pressure
  }else if(id==='dual-ac-loss')model=Core.step(model,8);
  else if(id==='engine-out1'||id==='engine-out2')model=Core.step(model,8);
  else if(id==='brake-accum'){
   model=Core.command(model,{type:'INJECT',id:'B_RAPID_LEAK'});
   model=Core.step(model,14);
  }
  output=Core.evaluate(model);
  syncAll();render();return true;
 }
 function mark(){
  if(!dialog)return;
  for(const b of dialog.querySelectorAll('[data-hyd-preset]'))
   b.setAttribute('aria-pressed',String(b.dataset.hydPreset===preset));
  for(const b of dialog.querySelectorAll('[data-hyd-fault]'))
   b.setAttribute('aria-pressed',String(model.faults.includes(b.dataset.hydFault)));
 }
 function special(){
  const status=$('hydLiveStatus');
  if(status)status.textContent='MODEL: TRAINING ONLY · '+lastReason+' · t='+Math.floor(model.time)+'s'+
    ' · ACTIVE FAULTS '+model.faults.length+' · Master '+(output.alerts.masterCaution?'CAUTION':'NO CAUTION');
  const sel=$('hydSelectedInfo');
  if(sel)sel.textContent='Selected preset: '+preset+' · faults can be combined by clicking several failure buttons. Click an active failure again to clear only that fault.';
  $('hydFaultList')?.replaceChildren(...model.faults.map(id=>{
   const row=document.createElement('button');row.type='button';row.className='hyd-fault-chip';
   row.textContent=(Core.getFault(id)?.label||id)+' ×';row.title='Clear this fault';row.onclick=()=>inject(id);return row;
  }));
 }
 function makeNeedleLayer(def){
  // Crop exactly one approved source-image gauge per card. Both engine
  // gauges are physically in a dual face, but each has a separate pivot.
  const g=Cal.gauge(def.id),v=g.viewport,p=Cal.local(def.id);
  const wrap=document.createElement('div');wrap.className='hyd-native-wrap';
  Object.assign(wrap.style,{width:v.w+'px',height:v.h+'px'});
  const img=document.createElement('div');img.className='hyd-native-image';
  Object.assign(img.style,{
   width:v.w+'px',height:v.h+'px',
   backgroundImage:'url("'+new URL(def.photo,document.baseURI).href+'")',
   backgroundSize:g.native.w+'px '+g.native.h+'px',
   backgroundPosition:(-v.x)+'px '+(-v.y)+'px'
  });
  wrap.append(img);
  const ns='http://www.w3.org/2000/svg';
  const svg=document.createElementNS(ns,'svg');svg.classList.add('hyd-native-needle');
  svg.setAttribute('viewBox','0 0 '+v.w+' '+v.h);
  svg.setAttribute('aria-hidden','true');
  const rotor=document.createElementNS(ns,'g');rotor.dataset.hydRotor=def.id;
  rotor.style.transformBox='view-box';
  rotor.style.transformOrigin=p.x+'px '+p.y+'px';
  rotor.style.transition='transform 170ms linear';
  // Photo-matched ivory tapered metal pointer; entire original face,
  // numbers, tick marks and bezel stay exactly as the source bitmap.
  const needle=document.createElementNS(ns,'path');
  needle.setAttribute('d',
   'M '+(p.x-2.5)+' '+(p.y+7)+
   ' L '+(p.x-2.0)+' '+(p.y-12)+
   ' L '+(p.x-.8)+' '+(p.y-g.needleLength)+
   ' L '+(p.x+.8)+' '+(p.y-g.needleLength)+
   ' L '+(p.x+2.0)+' '+(p.y-12)+
   ' L '+(p.x+2.5)+' '+(p.y+7)+' Z');
  needle.setAttribute('fill','#eae7d9');
  needle.setAttribute('stroke','#343a41');
  needle.setAttribute('stroke-width','.45');
  const hub=document.createElementNS(ns,'circle');
  hub.setAttribute('cx',p.x);hub.setAttribute('cy',p.y);hub.setAttribute('r',def.id==='BRAKE'?'4.1':'3.2');
  hub.setAttribute('fill','#10171a');hub.setAttribute('stroke','#b4b2a2');
  hub.setAttribute('stroke-width','1');
  rotor.append(needle,hub);svg.append(rotor);wrap.append(svg);
  const q=Cal.qtyLocal(def.id);
  if(q){
   const qty=document.createElement('span');qty.className='hyd-quantity-native';
   qty.dataset.hydQtyWindow='';
   qty.setAttribute('aria-label',def.id+' hydraulic quantity in original digital window');
   Object.assign(qty.style,{left:(q.x-21)+'px',top:(q.y-10)+'px',width:'42px',height:'20px'});
   wrap.append(qty);
  }
  return wrap;
 }
 function pressureAngle(psi){return Cal.angle('A',psi);}
 function brakeAngle(psi){return Cal.angle('BRAKE',psi);}
 function renderGauge(def,out){
  const card=$('hydGauge'+def.id);
  if(!card)return;
  const value=out.indications[def.face];
  const reading=card.querySelector('[data-hyd-reading]');
  if(reading)reading.textContent=value===null?'SENSOR FAIL / NO DATA':value+' PSI';
  const qty=card.querySelector('[data-hyd-qty]');
  if(qty){
   const q=out.indications['eng.hyd_qty.'+def.id.toLowerCase()];
   qty.textContent=q===null?'QTY SENSOR FAIL':q+' % FULL';
   const windowFace=card.querySelector('[data-hyd-qty-window]');
   if(windowFace)windowFace.textContent=q===null?'---':String(q);
  }
  const rotor=card.querySelector('[data-hyd-rotor]');
  if(rotor){
   const angle=Cal.angle(def.id,value);
   const center=Cal.local(def.id);
   // Path starts pointing to 12 o'clock. A, B and brake are each
   // calibrated in their own five-point clockwise source-photo frame.
   if(angle===null){
    rotor.style.opacity='0'; // cannot invent indication for failed sensor
   }else{
    const rotation='rotate('+angle.toFixed(3)+' '+center.x+' '+center.y+')';
    rotor.setAttribute('transform',rotation);
    rotor.style.transform='rotate('+angle.toFixed(3)+'deg)';
    rotor.style.opacity='1';
    rotor.dataset.angleDeg=angle.toFixed(3);
    rotor.dataset.psi=String(value);
   }
  }
  card.dataset.degraded=String(value===null);
 }
 function photoIndicators(){
  const host=$('hydGauges');host.replaceChildren();
  for(const def of NEEDLES){
   const card=document.createElement('article');card.className='hyd-instrument';
   card.id='hydGauge'+def.id;card.innerHTML='<strong>'+safe(def.title)+'</strong>';
   card.append(makeNeedleLayer(def));
   const output=document.createElement('output');output.dataset.hydReading='';
   card.append(output);
   if(def.id!=='BRAKE'){
    const qty=document.createElement('small');qty.dataset.hydQty='';
    card.append(qty);
   }
   const note=document.createElement('small');note.className='hyd-gauge-note';note.textContent='Original dial photo · 0–4 calibrated detents · training-only geometry';
   card.append(note);host.append(card);
  }
 }
 function build(){
  dialog=document.createElement('dialog');dialog.id='hydraulicLiveLabV1';dialog.className='hydlab-dialog';dialog.dir='ltr';
  dialog.innerHTML='<header class="hydlab-head"><div><strong>OH17 · HYDRAULICS · LIVE SYSTEM TEST LAB</strong><small>737-300/400/500 · ATA 29 · same original overhead / engine / main instruments · standalone system physics</small></div>'+
    '<button id="hydClose" type="button" aria-label="Close">×</button></header>'+
    '<div class="hydlab-layout"><section class="hydlab-left"><div class="hydlab-viewport" id="hydLiveCrop"><div class="hydlab-photo" id="hydLiveCanvas"><iframe id="hydOriginalStage" title="Original live OH17 hydraulic pumps panel" loading="eager"></iframe></div></div>'+
    '<p class="hydlab-note">Original OH17 metal controls are LIVE. The four physical switches control the hydraulic engine below. All six original annunciator faces reflect that engine. No original bitmap, locked guarded switch or main cockpit state is overwritten.</p>'+
    '<div class="hydlab-indicators"><div class="hydlab-statusbar" id="hydLiveStatus"></div><div class="hydlab-quick" id="hydStatusNumbers"></div><div class="hydlab-sixpack" id="hydLiveSixPack"></div>'+
    '<h3>ENGINE INSTRUMENTS & BRAKE PRESSURE · ORIGINAL PHOTO</h3><div class="hydlab-gauges" id="hydGauges"></div>'+
    '<h3>FLIGHT CONTROL / STANDBY HYD · OH07</h3><div class="hydlab-oh07-group"><div class="hydlab-oh07-source" id="hydOH07Photo" aria-label="Original OH07 flight control hydraulic annunciator photo"></div><div id="hydStandbyLamps" class="hydlab-standby"></div></div>'+
    '<h3>SYSTEM USERS / INTERDEPENDENCIES · LIVE TRAINING MODEL</h3><div id="hydDownstream" class="hydlab-dependents"></div>'+
    '<h3>TRAINING CURVES · SOURCE ANCHORS + APPROXIMATIONS</h3><div id="hydTrainingCurves" class="hydlab-curves"></div>'+
    '<div class="hydlab-tools"><button type="button" id="hydBrake">BRAKE APPLICATION ×1</button>'+
    '<button type="button" id="hydStep">ADVANCE +15 s</button><button type="button" id="hydLampTest">LAMP TEST</button>'+
    '<button type="button" id="hydAck">MASTER CAUTION ACK</button><button type="button" id="hydRecall">RECALL</button>'+
    '<button type="button" id="hydReset">RESET TO NORMAL</button></div>'+
    '<p class="hydlab-note" id="hydModelCaveat">Trainer pressure dynamics are approximate; A/B pressure and quantities use a common model. Brake accumulator pressure is independent. No numeric reading is invented from an unavailable aircraft data source.</p>'+
    '</div></section><aside class="hydlab-right">'+
    '<h3>READY-MADE SCENARIOS · SELECT ANY ONE</h3><div id="hydPresetList"></div>'+
    '<p id="hydSelectedInfo" class="hydlab-note"></p>'+
    '<h3>ALL HYDRAULIC FAILURES · MULTI-SELECT INJECTION</h3><div id="hydFailureList"></div>'+
    '<h3>ACTIVE FAILURES · CLICK TO CLEAR</h3><div class="hydlab-active" id="hydFaultList"></div>'+
    '<h3>MANUAL INPUTS</h3><div class="hydlab-env" id="hydEnvironment"></div>'+
    '<p class="hydlab-note">NORMAL / ABNORMAL / EMERGENCY training model. FCOM Chapter 13 reference parameters: 3000 psi nominal, 3500 psi maximum, and separate A/B/standby pumps. Timing, leak severity and caution thresholds are simulator estimates, NOT flight data.</p>'+
    '</aside></div>';
  document.body.append(dialog);
  frame=$('hydOriginalStage');frame.style.cssText='position:absolute;left:-'+OH.x+'px;top:-'+OH.y+
    'px;width:2220px;height:3312px;border:0;max-width:none;max-height:none;display:block';
  frame.addEventListener('load',connect);
  $('hydClose').onclick=()=>dialog.close();
  dialog.addEventListener('click',e=>{if(e.target===dialog)dialog.close();});
  dialog.addEventListener('close',()=>{
   disconnect();model=Core.loadPreset('healthy');preset='healthy';frame.removeAttribute('src');
  });
  photoIndicators();buildControls();buildFailureList();
  $('hydOH07Photo').style.backgroundImage='url("'+new URL('../../panel-mosaic-lab/assets/locked/2026-10-23/OH07-08-FLIGHT-NAV-c82458314584.png',document.baseURI).href+'")';
  $('hydBrake').onclick=()=>after([{type:'BRAKE',count:1}]);
  $('hydStep').onclick=()=>{model=Core.step(model,15);output=Core.evaluate(model);render();};
  $('hydLampTest').onclick=()=>{lampTest=!lampTest;render();};
  $('hydAck').onclick=()=>after([{type:'ACK'}]);
  $('hydRecall').onclick=()=>after([{type:'RECALL'}]);
  $('hydReset').onclick=()=>choosePreset('healthy');
  window.addEventListener('resize',crop);
 }
 function makeButton(info,parent,attribute){
  const b=document.createElement('button');b.type='button';
  b.setAttribute(attribute,info.id);b.setAttribute('aria-pressed','false');
  b.textContent=info.label;parent.append(b);return b;
 }
 function buildFailureList(){
  const pHost=$('hydPresetList'),fHost=$('hydFailureList');
  pHost.replaceChildren();fHost.replaceChildren();
  for(const cat of CATEGORY.slice(0,3)){
   const header=document.createElement('h4');header.textContent=cat.title;pHost.append(header);
   const list=document.createElement('div');list.className='hydlab-preset-grid';
   for(const s of Core.PRESETS.filter(p=>p.category===cat.name)){
    const b=makeButton(s,list,'data-hyd-preset');b.onclick=()=>choosePreset(s.id);
   }pHost.append(list);
  }
  for(const cat of CATEGORY.slice(3)){
   const header=document.createElement('h4');header.textContent=cat.title;fHost.append(header);
   const list=document.createElement('div');list.className='hydlab-fault-grid';
   for(const f of Core.FAULTS.filter(x=>x.category===cat.name)){
    const b=makeButton(f,list,'data-hyd-fault');b.onclick=()=>inject(f.id);
   }fHost.append(list);
  }
 }
 function buildControls(){
  const div=$('hydEnvironment');div.replaceChildren();
  const specs=[['eng1','ENGINE 1 RUNNING'],['eng2','ENGINE 2 RUNNING'],['ac1','AC BUS 1 AVAILABLE'],
   ['ac2','AC BUS 2 AVAILABLE'],['onGround','ON GROUND'],
   ['standbySelected','STANDBY RUD SELECTED'],['alternateFlapsArmed','ALT FLAPS ARM'],
   ['gearUpSelected','GEAR UP SELECTED'],['gearNotUpLocked','GEAR NOT UP/LOCKED'],
   ['fireHandle1','ENG 1 FIRE HANDLE PULLED'],['fireHandle2','ENG 2 FIRE HANDLE PULLED']];
  for(const [key,label] of specs){
   const row=document.createElement('label');
   const input=document.createElement('input');input.type='checkbox';input.dataset.hydEnv=key;
   input.onchange=()=>after([{type:'SET_ENV',id:key,value:input.checked}]);
   row.append(input,document.createTextNode(label));div.append(row);
  }
  const flaps=document.createElement('div');flaps.className='hydlab-flaps';
  for(const value of [0,5,15]){
   const b=document.createElement('button');b.type='button';b.dataset.hydFlaps=String(value);
   b.textContent='FLAPS '+value;b.onclick=()=>{
    model=Core.command(model,{type:'SET_ENV',id:'flapsDeg',value});
    lastReason='Manual flap configuration: '+value;output=Core.evaluate(model);render();
   };flaps.append(b);
  }
  div.append(flaps);
 }
 function renderPhotoLamps(){
  const doc=frameDoc;if(!ready||!doc?.head)return;
  let s=doc.getElementById('hydLabOriginalLampOverrideV1');
  if(!s){s=doc.createElement('style');s.id='hydLabOriginalLampOverrideV1';doc.head.append(s);}
  const ids=['hyd-eng-1','hyd-eng-2','hyd-elec-1','hyd-elec-2','hyd-elec-1-overheat','hyd-elec-2-overheat'];
  const css=[];
  for(const id of ids){
   const on=lampTest||output.lamps[id]===true,selector='.mounted-light[data-light="'+id+'"]';
   css.push(selector+' img.light-face{opacity:0!important;}');
   css.push(selector+' img.light-face[data-frame="'+(on?'ON':'OFF')+'"]{opacity:1!important;}');
  }
  s.textContent=css.join('\n');
 }
 function render(){
  if(!dialog||!dialog.open)return;
  const out=output;
  renderPhotoLamps();mark();special();
  const stats=$('hydStatusNumbers');
  if(stats){
   const vals=[
    ['SYSTEM A',out.pressurePsi.A+' psi'],['QTY A',out.quantityPct.A+' %'],
    ['SYSTEM B',out.pressurePsi.B+' psi'],['QTY B',out.quantityPct.B+' %'],
    ['STANDBY',out.pressurePsi.STBY+' psi'],['BRAKE ACCUM',out.pressurePsi.BRAKE+' psi'],
    ['BRAKES',out.brakes.mode.replaceAll('_',' ')]
   ];
   stats.replaceChildren(...vals.map(([k,v])=>{
    const n=document.createElement('div');n.className='hyd-stat';
    const l=document.createElement('small');l.textContent=k;
    const val=document.createElement('strong');val.textContent=v;n.append(l,val);return n;
   }));
  }
  const sp=$('hydLiveSixPack');
  if(sp){
   if(!sp.querySelector('[data-hyd-six-legend]')){
    sp.replaceChildren();
    const header=document.createElement('span');header.textContent='FIRST OFFICER SIX-PACK · ORIGINAL ANNUNCIATOR STYLE';sp.append(header);
    const pieces=document.createElement('div');pieces.className='hydlab-sixpack-physical';
    const glass=document.querySelector('.b737-sp-legend[data-sixpack="FO.HYD"]')?.cloneNode(true)||
      document.createElement('span');
    glass.classList.add('b737-sp-legend');glass.dataset.hydSixLegend='true';
    glass.dataset.on='false';glass.textContent='HYD';
    const caution=document.querySelector('.b737-sp-master.caution[data-sixpack="FO.MASTER CAUTION"]')?.cloneNode(true)||
      document.createElement('span');
    caution.classList.add('b737-sp-master','caution');caution.dataset.hydSixCaution='true';
    caution.dataset.on='false';caution.setAttribute('aria-hidden','true');
    if(!caution.textContent)caution.textContent='MASTER CAUTION';
    pieces.append(glass,caution);sp.append(pieces);
    const detail=document.createElement('small');detail.dataset.hydSixStatus='true';sp.append(detail);
   }
   const six=sp.querySelector('[data-hyd-six-legend]'),master=sp.querySelector('[data-hyd-six-caution]');
   if(six)six.dataset.on=String(out.alerts.sixPackHyd||lampTest);
   if(master)master.dataset.on=String(out.alerts.masterCaution||lampTest);
   const detail=sp.querySelector('[data-hyd-six-status]');
   if(detail)detail.textContent='HYD '+(out.alerts.sixPackHyd?'AMBER ON':'OFF')+
    ' · MASTER CAUTION '+(out.alerts.masterCaution?'ON':'OFF')+
    ' · RECALL '+(out.alerts.recallHyd?'HYD':'CLEAR')+
    ' · '+out.alerts.masterCautionAuthority;
  }
  for(const def of NEEDLES)renderGauge(def,out);
  const standby=$('hydStandbyLamps');if(standby){
   standby.replaceChildren();
   for(const id of ['flight-pressure-a','flight-pressure-b','stby-pressure','stby-quantity','stby-rudder']){
    const n=document.createElement('span');n.dataset.on=String(out.lamps[id]||lampTest);
    n.textContent=id.toUpperCase().replaceAll('-',' ')+' · '+(out.lamps[id]?'ON':'OFF');standby.append(n);
   }
  }
  const consumers=$('hydDownstream');
  if(consumers&&out.capabilities){
   const cap=out.capabilities;
   const descriptions=[
    ['FLIGHT CONTROLS · A',cap.flightControls.A],
    ['FLIGHT CONTROLS · B',cap.flightControls.B],
    ['MANUAL REVERSION',cap.flightControls.manualReversion],
    ['AUTOPILOT A',cap.autopilot.A],['AUTOPILOT B',cap.autopilot.B],
    ['NORMAL LANDING GEAR',cap.gearNormal],
    ['NOSEWHEEL STEERING',cap.nosewheelSteering],
    ['YAW DAMPER HYD',cap.yawDamper],
    ['BRAKE ANTISKID',cap.antiskid],
    ['ALTERNATE FLAPS',cap.alternateFlaps],
    ['THRUST REVERSER 1',cap.reverser1],['THRUST REVERSER 2',cap.reverser2],
    ['PTU AVAILABLE',cap.ptu.available],['PTU ACTIVE',cap.ptu.active],
    ['LGTU AVAILABLE',cap.lgtu.available],['LGTU ACTIVE',cap.lgtu.active],
    ['SYS A FLUID OVERHEAT',cap.fluidOverheat.A],
    ['SYS B FLUID OVERHEAT',cap.fluidOverheat.B]
   ];
   consumers.replaceChildren(...descriptions.map(([name,value])=>{
    const el=document.createElement('span');el.textContent=name+' · '+(value?'YES':'NO');
    el.dataset.ok=String(value);return el;
   }));
  }
  const curveHost=$('hydTrainingCurves');
  if(curveHost){
   const speed=Core.CURVES.pumpSpeedFractions;
   const pumpSeries=[
    {name:'EDP',kind:'EDP',color:'#39a6ff'},
    {name:'EMDP',kind:'EMDP',color:'#e4b04d'},
    {name:'STANDBY',kind:'STANDBY',color:'#57c785'}
   ];
   const pumpPoints=pumpSeries.map(series=>speed.map((x,i)=>{
    const y=Core.pumpFlowGpm(series.kind,x);
    return (38+x*510)+','+(142-y/22*112);
   }).join(' '));
   const acc=Core.ACCUMULATOR_CURVE;
   const accPoints=acc.map(p=>{
    const x=(p.pressurePsi-1000)/(3500-1000);
    const y=p.oilVolumeIn3/200;
    return (38+x*510)+','+(142-y*112);
   }).join(' ');
   const pumpRows=Object.values(out.pumps).map(p=>
    '<tr><td>'+safe(p.id.replace('hyd-','').toUpperCase())+'</td><td>'+p.flowGpm.toFixed(2)+'</td><td>'+p.pressurePsi.toFixed(0)+'</td><td>'+p.hydraulicPowerHp.toFixed(2)+'</td></tr>'
   ).join('');
   const accNow=Core.accumulatorAtPressure(out.pressurePsi.BRAKE);
   curveHost.innerHTML=
    '<div class="hyd-curve-grid">'+
     '<section><strong>PUMP FLOW · NORMALIZED DRIVE</strong>'+
      '<svg viewBox="0 0 570 175" role="img" aria-label="Educational pump flow curves">'+
       '<path d="M38 18V142H548" fill="none" stroke="#91a4b7" stroke-width="1"/>'+
       '<path d="M38 86H548M38 30H548" stroke="#667788" opacity=".3" stroke-dasharray="3 4"/>'+
       pumpSeries.map((s,i)=>'<polyline points="'+pumpPoints[i]+'" fill="none" stroke="'+s.color+'" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>').join('')+
       '<text x="38" y="160" fill="currentColor" font-size="10">0%</text><text x="515" y="160" fill="currentColor" font-size="10">100%</text>'+
       '<text x="8" y="22" fill="currentColor" font-size="10">22</text><text x="8" y="145" fill="currentColor" font-size="10">0</text>'+
       '<text x="230" y="173" fill="currentColor" font-size="10">NORMALIZED DRIVE</text></svg>'+
      '<small>EDP 22 · EMDP 6 · Standby 3 US gpm at the source-backed rated point. Straight-line interpolation is training-only.</small>'+
     '</section>'+
     '<section><strong>ACCUMULATOR · OIL VOLUME / PRESSURE</strong>'+
      '<svg viewBox="0 0 570 175" role="img" aria-label="Educational accumulator pressure volume curve">'+
       '<path d="M38 18V142H548" fill="none" stroke="#91a4b7" stroke-width="1"/>'+
       '<path d="M38 86H548M38 30H548" stroke="#667788" opacity=".3" stroke-dasharray="3 4"/>'+
       '<polyline points="'+accPoints+'" fill="none" stroke="#57c785" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>'+
       '<circle cx="'+(38+(out.pressurePsi.BRAKE-1000)/2500*510)+'" cy="'+(142-accNow.oilVolumeIn3/200*112)+'" r="5" fill="#e4b04d"/>'+
       '<text x="38" y="160" fill="currentColor" font-size="10">1000 PSI</text><text x="490" y="160" fill="currentColor" font-size="10">3500 PSI</text>'+
       '<text x="8" y="22" fill="currentColor" font-size="10">200</text><text x="8" y="145" fill="currentColor" font-size="10">0</text>'+
       '<text x="235" y="173" fill="currentColor" font-size="10">PRESSURE · OIL VOLUME IN³</text></svg>'+
      '<small>Current accumulator estimate: '+accNow.oilVolumeIn3.toFixed(1)+' in³ oil · '+accNow.gasVolumeIn3.toFixed(1)+' in³ nitrogen volume.</small>'+
     '</section></div>'+
     '<table class="hyd-curve-table"><thead><tr><th>PUMP</th><th>FLOW GPM</th><th>OUT PSI</th><th>HYD HP</th></tr></thead><tbody>'+pumpRows+'</tbody></table>'+
     '<small class="hyd-curve-disclaimer">TRAINING MODEL ONLY · pump intermediate points and accumulator Boyle-law curve are educational approximations; source anchors are identified in ATA29_TRAINING_CURVE_MODEL_V1.md.</small>';
  }
  for(const input of dialog.querySelectorAll('[data-hyd-env]'))input.checked=!!model.env[input.dataset.hydEnv];
  for(const b of dialog.querySelectorAll('[data-hyd-flaps]'))
   b.setAttribute('aria-pressed',String(Number(b.dataset.hydFlaps)===model.env.flapsDeg));
  $('hydLampTest').setAttribute('aria-pressed',String(lampTest));
 }
 function crop(){
  const box=$('hydLiveCrop'),canvas=$('hydLiveCanvas');
  if(!box||!canvas)return;
  const w=Math.min(box.clientWidth,750);
  const scale=Math.min(w/OH.w,2);
  const rendered=Math.max(1,scale);
  box.style.height=(OH.h*rendered)+'px';
  canvas.style.width=OH.w+'px';canvas.style.height=OH.h+'px';
  canvas.style.transform='scale('+rendered+')';
 }
 function connect(){
  if(!dialog?.open)return false;
  let win,doc;
  try{win=frame?.contentWindow;doc=frame?.contentDocument;}catch{return false;}
  if(!win?.B737OverheadToggles?.getState||!win?.B737OverheadLights?.getState||
   !doc?.querySelector('#atlasAbsolute .atlas-piece[data-key="OH17"]'))return false;
  if(ready&&frameDoc===doc)return true;
  ready=true;frameDoc=doc;bound=true;
  win.addEventListener('b737:switch-change',e=>{
   if(pauseSync||!Core.PUMP[e.detail?.id]||!['ON','OFF'].includes(e.detail.next))return;
   model=Core.command(model,{type:'SET_SWITCH',id:e.detail.id,value:e.detail.next});
   preset='manual';lastReason='Physical OH17: '+e.detail.id+' '+e.detail.next;output=Core.evaluate(model);render();
  });
  syncAll();render();return true;
 }
 function disconnect(){
  ready=false;frameDoc=null;bound=false;lampTest=false;
  if(timer!==null){clearInterval(timer);timer=null;}
 }
 function tick(){
  if(!dialog?.open)return;
  if(!ready)connect();
  const now=performance.now(),elapsed=Math.max(0,Math.min(.35,(now-lastAt)/1000));lastAt=now;
  if(elapsed>0){
   model=Core.step(model,elapsed);output=Core.evaluate(model);render();
  }
 }
 function open(){
  if(!dialog)build();
  if(dialog.open)return true;
  choosePreset('healthy');
  dialog.showModal();
  const url=new URL(document.getElementById('overheadFrame')?.getAttribute('src')||
    './overhead-stage.html',document.baseURI);
  url.searchParams.set('hydTestLab','1');frame.src=url.href;
  crop();lastAt=performance.now();
  timer=setInterval(tick,125);
  output=Core.evaluate(model);render();
  return true;
 }
 window.addEventListener('b737:ata26-panel-state',e=>{
  const state=e.detail.state;
  const actions=[1,2].filter(n=>model.env['fireHandle'+n]!==state.handles['ENG'+n].pulled)
   .map(n=>({type:'SET_ENV',id:'fireHandle'+n,value:state.handles['ENG'+n].pulled}));
  if(actions.length)after(actions);
 });
 window.B737HydraulicLabV1=Object.freeze({
  open,getState:()=>Core.clone(model),getOutput:()=>output,
  presets:Core.PRESETS,faults:Core.FAULTS,choosePreset,inject,
  command:c=>{model=Core.command(model,c);output=Core.evaluate(model);render();return output;},
  simulate:seconds=>{model=Core.step(model,seconds);output=Core.evaluate(model);render();return output;},
  pressureAngle,brakeAngle,getGaugeCalibration:id=>Cal.gauge(id),version:'HYD-LAB-UI-0003'
 });
})();
