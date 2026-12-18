/* FCOM Chapter 11.43, PDF 1769–1771. One non-ACARS training arrangement.
 * Text-derived layout; original illustration/effectivity not certified.
 * Existing CDU core owns pending/active transactions and EXEC. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;if(root)root.CDU_CH11_PERFORMANCE_PAGES=api;})(typeof globalThis==='object'?globalThis:null,function(){
 'use strict';
 const keys=['TRANS_LVL','DESC_TAI','DESC_ISA','QNH',...Array.from({length:3},(_,i)=>['DESC_ALT'+(i+1),'DESC_WIND'+(i+1)]).flat()];
 const finite=Number.isFinite, has=(x,k)=>Object.hasOwn(x||{},k);
 const entered=(s,k)=>s.pending?.[k]??s.active?.[k]??'';
 const pair=(labelL='',valueL='',labelR='',valueR='')=>({labelL,valueL,labelR,valueR});
 function altitude(v){const m=/^(FL)?(\d{2,5})$/.exec(String(v));if(!m)return null;const n=Number(m[2])*(m[1]||m[2].length<=3?100:1);return n>=0&&n<=37000?n:null;}
 function wind(v){const m=/^(\d{1,3})\/(\d{1,3})$/.exec(String(v));return m&&+m[1]<=360&&+m[2]<=250?{from:+m[1]%360,kt:+m[2]}:null;}
 const fl=n=>n===null?'':n%100===0?'FL'+String(n/100).padStart(3,'0'):String(n);
 const wd=w=>w?String(w.from).padStart(3,'0')+'°/'+String(w.kt).padStart(2,'0'):'';
 function validForecast(s){
  const p=s.fmcPageInputs?.trainingPerformance;
  if(s.routeActivated!==true||p?.quality!=='TRAINING_ESTIMATE'||p.origin!==s.active?.ORIGIN||p.dest!==s.active?.DEST||p.routeRevision!==(s.routeRevision??0)||Object.keys(s.pending||{}).length)return null;
  return p;
 }
 const whole=n=>finite(n)?String(Math.round(n)):'';
 function stamp(p){return p&&finite(p.distanceNm)?[p.eta,Math.round(p.distanceNm)+'NM'].filter(Boolean).join('/') :'';}
 function constraintRecord(p){
  return p?.waypoints?.find(w=>/^([0-9]{2,3}|-{2,4})\/([0-9]{3,5}|FL[0-9]{2,3})[AB]?$/.test(w.constraint||''))??null;
 }
 function desView(s){
  const p=validForecast(s),v=p?.guidance,f=s.fmcPageInputs||{},phase=f.flightPhase?.phase??v?.phase;
  const active=phase==='DESCENT'||phase==='APPROACH',mod=['DES_SPEED','DES_REST','DES_WPT_ALT'].some(k=>has(s.pending,k));
  const next=constraintRecord(p),speed=entered(s,'DES_SPEED'),rest=entered(s,'DES_REST')||'250/10000';
  const dev=active&&finite(v?.verticalDeviationFt)?Math.round(Math.abs(v.verticalDeviationFt))+(v.verticalDeviationFt>=0?'HI':'LO'):'';
  const override=entered(s,'DES_WPT_ALT'),[id,h]=override.split('/');const candidates=override?p?.waypoints?.filter(w=>w.ident===id)||[]:[];
  const w=override?(candidates.length===1?candidates[0]:null):next,alt=override?altitude(h):next?altitude((next.constraint||'').split('/')[1].replace(/[AB]$/,'')):null;
  const ref=w&&alt!==null?w.ident+'/'+(alt>=18000?fl(alt):String(alt)):'';
  const gs=f.motion?.gsKt,vs=f.motion?.verticalSpeedFpm,now=f.airData?.pressureAltitudeFt;
  const angle=finite(gs)&&gs>0&&finite(vs)?Math.atan2(-vs,gs*6076.11549/60)*180/Math.PI:null;
  const bearing=w&&finite(w.distanceNm)&&w.distanceNm>0&&finite(now)&&alt!==null?Math.atan2(now-alt,w.distanceNm*6076.11549)*180/Math.PI:null;
  const req=finite(bearing)&&finite(gs)&&gs>0?Math.tan(bearing*Math.PI/180)*gs*6076.11549/60:null;
  const angles=[angle,bearing].map(x=>finite(x)?x.toFixed(1):'---').concat(finite(req)?whole(req):'----').join(' ');
  const target=active&&next?next:p?.topOfDescent;
  const title=(mod?'MOD ':active?'ACT ':'')+(speed?(/^\./.test(speed)?'M'+speed:speed+'KT'):'ECON')+' PATH DES';
  const rows=[
   pair('E/D ALT',whole(p?.endOfDescent?.altitudeFt),active&&next?'AT '+next.ident:'',active&&next?next.constraint:''),
   pair('TGT SPD',speed||(finite(p?.phaseSpeeds?.DESCENT)?whole(p.phaseSpeeds.DESCENT):''),target?'TO '+(active&&next?next.ident:'T/D'):'',stamp(target)),
   pair('SPD REST',rest,'WPT/ALT',ref||'-----/-----'),
   pair(active?'VERT DEV':'',dev,ref?'FPA V/B V/S':'',ref?angles:''),
   pair('',speed?'<ECON':'','',''),
   pair('','<FORECAST','',mod?'ERASE>':active&&f.rta?'RTA>':'')
  ];
  return {title,number:1,count:1,rows};
 }
 const cruiseKeys=['CRZ_ALT','CRZ_SPEED','CRZ_MODE','CRZ_STEP','CRZ_STEP_WIND'];
 function stepEligible(s){
  const p=s.fmcPageInputs?.trainingPerformance,phase=s.fmcPageInputs?.flightPhase?.phase??p?.guidance?.phase;
  return s.routeActivated===true&&p?.quality==='TRAINING_ESTIMATE'&&p.origin===s.active?.ORIGIN&&p.dest===s.active?.DEST&&p.routeRevision===(s.routeRevision??0)&&phase==='CRUISE'&&finite(p.topOfDescent?.distanceNm)&&p.topOfDescent.distanceNm>=100&&!s.active.RTA_WPT;
 }
 const shortFL=n=>finite(n)?String(Math.round(n/100)).padStart(3,'0'):'---';
 function crzView(s){
  const p=validForecast(s),mod=cruiseKeys.some(k=>has(s.pending,k)),eligible=stepEligible(s),step=eligible?p?.stepForecast:null;
  const mode=entered(s,'CRZ_MODE'),manual=entered(s,'CRZ_SPEED'),label=manual?(/^\./.test(manual)?'M'+manual:manual+'KT'):mode==='LRC'?'LRC':'ECON';
  const active=(s.fmcPageInputs?.flightPhase?.phase??p?.guidance?.phase)==='CRUISE',alt=entered(s,'CRZ_ALT');
  const actual=s.fmcPageInputs?.motion,est=wind(entered(s,'CRZ_STEP_WIND')),w=est||((finite(actual?.windFromDeg)&&finite(actual?.windKt))?{from:actual.windFromDeg,kt:actual.windKt}:null);
  const target=manual||(finite(p?.phaseSpeeds?.CRUISE)?whole(p.phaseSpeeds.CRUISE):'');
  const fuel=p?.complete===false?null:step?.fuelAtDestinationKg??p?.fuelAtDestinationKg;
  const point=step&&finite(step.distanceNm)?step.distanceNm<.05&&step.savingsPct>0?'NOW':stamp(step):'';
  const savings=step&&finite(step.savingsPct)?Math.abs(step.savingsPct).toFixed(1)+'%':'';
  const opt=finite(p?.optimumAltitudeFt)||finite(p?.maximumOperatingAltitudeFt)?'FL'+shortFL(p?.optimumAltitudeFt)+'/'+shortFL(p?.maximumOperatingAltitudeFt):'';
  const rows=[
   {...pair('CRZ ALT',alt,eligible?'STEP':'',eligible?entered(s,'CRZ_STEP')||'-----':''),centerLabel:'OPT/MAX',centerValue:opt},
   pair('TGT SPD',target,step?'STEP POINT':'TO T/D',step?point:stamp(p?.topOfDescent)),
   pair('TURB N1','',est?'EST WIND':'ACTUAL WIND',wd(w)),
   pair('FUEL AT '+(s.active?.DEST||'DEST'),finite(fuel)?(step?'W/STEP ':'')+(fuel/1000).toFixed(1):'',step?(step.savingsPct>=0?'SAVINGS':'PENALTY'):'',savings),
   pair('',label==='ECON'?'<LRC':'<ECON','','ENG OUT>'),
   pair('',mod?'<ERASE':'','','RTA>')
  ];return {title:(mod?'MOD ':active?'ACT ':'')+label+' CRZ',number:1,count:1,rows};
 }
 function engineOutView(s){
  const data=s.fmcPageInputs?.engineOut,side=s.engineOutSide,chosen=side==='LT'||side==='RT';
  const r=chosen?data?.options?.[side]:null,cruise=s.engineOutSchedule==='LRC';
  const p=r?.continuousPoint;
  const speed=cruise?r?.lrc?.speedKt??p?.driftSpeedKt:r?.drift?.speedKt??p?.driftSpeedKt,n1=r?.mct?.n1Pct??p?.mctN1Pct;
  const max=cruise?r?.capability?.maxAltitudeFt??p?.instantaneous100FpmAltitudeFt:r?.drift?.levelOffAltitudeFt??p?.plannedLevelOffFt;
  const trip=data?.actualSide===side?data.routePrediction?.trip:null;
  const title=chosen?'MOD ENG OUT CRZ':'CRZ';
  const rows=[
   pair('CRZ ALT',entered(s,'CRZ_ALT'),chosen?'MAX ALT':'',finite(max)?fl(max):''),
   pair(chosen?(cruise?'LRC SPD':'TGT SPD'):'',finite(speed)?whole(speed)+'KT':'',chosen&&r?.phase?'':'',''),
   pair(chosen?(finite(r?.mct?.n1Pct)?'CON N1':'CON N1 EST'):'',finite(n1)?n1.toFixed(1):'','',''),
   {...pair('','<LT ENG OUT','','RT ENG OUT>'),reverseL:side==='LT',reverseR:side==='RT'},
   pair('',chosen&&cruise?'<ECON':'','',''),
   pair('',chosen&&!cruise?'<LRC':'','','ERASE>')
  ];
  return {title,number:1,count:1,rows};
 }
 function approachData(s){
  const r=s.fmcPageInputs?.approachReference;
  if(!r||!finite(r.massKg))return null;
  const manual=entered(s,'LANDING_WEIGHT');
  if(manual&&(!/^\d{2,3}(?:\.\d+)?$/.test(manual)||Math.abs(Number(manual)*1000-r.massKg)>1))return null;
  return r;
 }
 function approachView(s){
  const r=approachData(s),manual=entered(s,'LANDING_WEIGHT');
  const speed=f=>entered(s,'VREF'+f)||whole(r?.speeds?.[f]?.speedKt);
  return {title:'APPROACH REF',number:1,count:1,rows:[
   pair('GROSS WT',manual||(r?(r.massKg/1000).toFixed(1):''),'FLAPS 15 VREF',speed(15)),
   pair('GA N1',finite(r?.gaN1?.n1Pct)?r.gaN1.n1Pct.toFixed(1):'','FLAPS 30 VREF',speed(30)),
   pair('RUNWAY',entered(s,'APP_RUNWAY'),'FLAPS 40 VREF',speed(40)),
   pair('ILS FREQ','NOT AVAILABLE','FRONT CRS',entered(s,'APP_CRS')),
   pair('','<INDEX','',''),pair()
  ]};
 }
 const climbKeys=['CLB_MODE','CLB_SPEED','CLB_REST','CRZ_ALT'];
 function climbMode(s){return entered(s,'CLB_MODE')||'ECON';}
 function climbView(s){
  const mode=climbMode(s),manual=entered(s,'CLB_SPEED'),mod=climbKeys.some(k=>has(s.pending,k));
  const ref=s.fmcPageInputs?.climbReference,p=validForecast(s),selected=mode==='MAX_RATE'||mode==='MAX_ANGLE';
  const phase=s.fmcPageInputs?.flightPhase?.phase;
  const modeTitle=manual?(/^\./.test(manual)?'M'+manual:manual+'KT'):selected?mode.replace('_',' '):'ECON';
  const previewSafe=!Object.keys(s.pending||{}).some(k=>['GW_CG','ZFW','FUEL','CLB_REST','CLB_MIN','CLB_MAX','ORIGIN'].includes(k));
  const target=manual||(selected&&previewSafe&&ref?.quality==='TRAINING_ESTIMATE'?whole(mode==='MAX_RATE'?ref.maxRateKt:ref.maxAngleKt):whole(p?.phaseSpeeds?.CLIMB));
  const limit=s.fmcPageInputs?.normalLimits?.CLB?.n1Pct;
  return {title:(mod?'MOD ':phase==='CLIMB'?'ACT ':'')+modeTitle+' CLB',number:1,count:1,rows:[
   pair('CRZ ALT',entered(s,'CRZ_ALT'),selected?'TGT SPD EST':'TGT SPD',target),
   pair('SPD REST',entered(s,'CLB_REST')||'250/10000','TO T/C',stamp(p?.topOfClimb)),
   pair('CLB THRUST',finite(limit)?limit.toFixed(1)+'%':'','',''),
   pair(),
   pair('',mode==='MAX_RATE'?'<ECON':'<MAX RATE','',mode==='MAX_ANGLE'?'ECON>':'MAX ANGLE>'),
   pair('',mod?'<ERASE':'<INDEX','','CRZ>')
  ]};
 }
 function view(s){
  if(['CLB','CLB_MAX_RATE','CLB_MAX_ANGLE'].includes(s.page))return climbView(s);
  if(s.page==='APP_REF'&&approachData(s))return approachView(s);
  if(s.page==='ENG_OUT')return engineOutView(s);
  if(['CRZ','CRZ_LRC'].includes(s.page))return crzView(s);
  if(s.page==='DES')return desView(s);
  if(s.page!=='DES_FORECAST')return null;
  const mod=keys.some(k=>has(s.pending,k)&&s.pending[k]!==s.active?.[k]);
  const p=validForecast(s);
  const rate=p?.quality==='TRAINING_ESTIMATE'&&finite(p.cabinDescentRateFpm)?Math.round(p.cabinDescentRateFpm)+'FPM':'';
  return {title:(mod?'MOD ':'')+'DES FORECASTS',number:1,count:1,rows:[
   pair('TRANS LVL',entered(s,'TRANS_LVL')||'FL180','TAI ON/OFF',entered(s,'DESC_TAI')||'-----/-----'),
   pair('CABIN RATE',rate,'DEV/QNH',(entered(s,'DESC_ISA')||'---')+'/'+(entered(s,'QNH')||'------')),
   ...[1,2,3].map((n,i)=>pair(i===0?'ALT':'',entered(s,'DESC_ALT'+n)||'-----',i===0?'WIND DIR/SPD':'',wd(wind(entered(s,'DESC_WIND'+n)))||'---°/---')),
   pair('','<DES','',mod?'ERASE>':'')
  ]};
 }
 function put(s,k,v){if(String(s.active?.[k]??'')===v)delete s.pending[k];else s.pending[k]=v;}
 function normalize(s,core){
  const rows=[];
  for(let n=1;n<=3;n++){const a=entered(s,'DESC_ALT'+n),w=entered(s,'DESC_WIND'+n);if(!a&&!w)continue;
   const h=altitude(a),v=wind(w);if(h===null||!v){core.addMessage(s,'ENTER ALT/WIND');return false;}rows.push({h,v});}
  if(new Set(rows.map(r=>r.h)).size!==rows.length){core.addMessage(s,'DUPLICATE ALT');return false;}
  rows.sort((a,b)=>b.h-a.h);
  for(let n=1;n<=3;n++){const r=rows[n-1];put(s,'DESC_ALT'+n,r?fl(r.h):'');put(s,'DESC_WIND'+n,r?String(r.v.from).padStart(3,'0')+'/'+r.v.kt:'');}
  return true;
 }
 function invoke(s,pages,key,core){
  if(['CLB','CLB_MAX_RATE','CLB_MAX_ANGLE'].includes(s.page)&&/^LSK_[LR][1-6]$/.test(key)){
   const input=String(s.scratch||'').trim().toUpperCase();
   const clear=()=>{s.scratch='';s.message='';return true;};
   if(key==='LSK_L1'){core.field(s,{field:'CRZ_ALT',format:'FL'});return true;}
   if(key==='LSK_R1'){if(!input){s.scratch=climbView(s).rows[0].valueR;return true;}core.field(s,{field:'CLB_SPEED',format:'IASMACH'});if(input&&!s.scratch&&!s.message)put(s,'CLB_MODE','');return true;}
   if(key==='LSK_L2'){core.field(s,{field:'CLB_REST',format:'CONSTRAINT'});return true;}
   if(key==='LSK_L5'||key==='LSK_R5'){
    const requested=key==='LSK_L5'?'MAX_RATE':'MAX_ANGLE';
    put(s,'CLB_MODE',climbMode(s)===requested?'':requested);put(s,'CLB_SPEED','');return clear();
   }
   if(key==='LSK_L6'){if(climbKeys.some(k=>has(s.pending,k))){for(const k of climbKeys)delete s.pending[k];return clear();}core.choose(s,pages,'INDEX');return true;}
   if(key==='LSK_R6'){core.choose(s,pages,'CRZ');return true;}
   core.addMessage(s,'KEY INACTIVE');return true;
  }
  if(s.page==='APP_REF'&&/^LSK_R[123]$/.test(key)&&!String(s.scratch||'').trim()){
   const flap=[15,30,40][Number(key.at(-1))-1],r=approachData(s),speed=r?.speeds?.[flap]?.speedKt;
   if(!entered(s,'VREF'+flap)&&finite(speed)){s.scratch=String(Math.round(speed));s.message='';return true;}
  }
  // EXEC validation applies even after leaving the forecast page.
  if(key==='EXEC'&&keys.some(k=>has(s.pending,k)))return !normalize(s,core);
  if(s.page==='ENG_OUT'&&/^LSK_[LR][1-6]$/.test(key)){
   if(key==='LSK_L4'||key==='LSK_R4'){s.engineOutSide=key==='LSK_L4'?'LT':'RT';s.engineOutSchedule='DRIFT';s.scratch='';s.message='';return true;}
   if(key==='LSK_L5'&&s.engineOutSide){s.engineOutSchedule='DRIFT';return true;}
   if(key==='LSK_L6'&&s.engineOutSide){s.engineOutSchedule='LRC';return true;}
   if(key==='LSK_R6'){delete s.engineOutSide;delete s.engineOutSchedule;core.choose(s,pages,'CRZ');return true;}
   core.addMessage(s,'KEY INACTIVE');return true;
  }
  if(['CRZ','CRZ_LRC'].includes(s.page)&&/^LSK_[LR][1-6]$/.test(key)){
   const input=String(s.scratch||'').trim().toUpperCase(),clear=()=>{s.scratch='';s.message='';return true;},invalid=()=>{core.addMessage(s,'INVALID ENTRY');return true;};
   if(key==='LSK_L1'){if(!input){s.scratch=entered(s,'CRZ_ALT');return true;}const h=altitude(input);if(h===null||h<1000||h%100)return invalid();put(s,'CRZ_ALT',fl(h));return clear();}
   if(key==='LSK_L2'){core.field(s,{field:'CRZ_SPEED',format:'IASMACH'});if(input&&!s.scratch&&!s.message)put(s,'CRZ_MODE','');return true;}
   if(key==='LSK_R1'){
    if(input==='DELETE'){put(s,'CRZ_STEP','');return clear();}
    if(!stepEligible(s)){core.addMessage(s,'KEY INACTIVE');return true;}
    if(!input){s.scratch=entered(s,'CRZ_STEP');return true;}
    const h=altitude(input),current=altitude(entered(s,'CRZ_ALT'));if(h===null||current===null||h<=current||h%100)return invalid();
    put(s,'CRZ_STEP',fl(h));return clear();
   }
   if(key==='LSK_R3'){
    if(input==='DELETE'){put(s,'CRZ_STEP_WIND','');return clear();}
    if(!input){s.scratch=entered(s,'CRZ_STEP_WIND')||crzView(s).rows[2].valueR.replace('°','');return true;}
    const w=wind(input);if(!w)return invalid();put(s,'CRZ_STEP_WIND',String(w.from).padStart(3,'0')+'/'+w.kt);return clear();
   }
   if(key==='LSK_L5'){const econ=!entered(s,'CRZ_SPEED')&&entered(s,'CRZ_MODE')!=='LRC';put(s,'CRZ_SPEED','');put(s,'CRZ_MODE',econ?'LRC':'');return clear();}
   if(key==='LSK_R5'){delete s.engineOutSide;delete s.engineOutSchedule;core.choose(s,pages,'ENG_OUT');return true;}
   if(key==='LSK_R6'){core.choose(s,pages,'PROG2');s.subpage=2;return true;}
   if(key==='LSK_L6'){for(const k of cruiseKeys)delete s.pending[k];return clear();}
   core.addMessage(s,'KEY INACTIVE');return true;
  }
  if(s.page==='DES'&&/^LSK_[LR][1-6]$/.test(key)){
   const input=String(s.scratch||'').trim().toUpperCase();
   if(key==='LSK_L2'){core.field(s,{field:'DES_SPEED',format:'IASMACH'});return true;}
   if(key==='LSK_L3'){core.field(s,{field:'DES_REST',format:'CONSTRAINT'});return true;}
   if(key==='LSK_L5'){put(s,'DES_SPEED','');s.scratch='';s.message='';return true;}
   if(key==='LSK_L6'){core.choose(s,pages,'DES_FORECAST');return true;}
   if(key==='LSK_R3'){
    if(!input){s.scratch=entered(s,'DES_WPT_ALT')||desView(s).rows[2].valueR.replace('-----/-----','');return true;}
    if(input==='DELETE'){put(s,'DES_WPT_ALT','');s.scratch='';s.message='';return true;}
    const m=/^([A-Z0-9]{1,6})\/(FL\d{2,3}|\d{3,5})$/.exec(input),p=Object.keys(s.pending||{}).every(k=>['DES_SPEED','DES_REST','DES_WPT_ALT'].includes(k))?validForecast({...s,pending:{}}):null;
    if(!m||altitude(m[2])===null||p?.waypoints?.filter(w=>w.ident===m[1]).length!==1){core.addMessage(s,'INVALID ENTRY');return true;}
    put(s,'DES_WPT_ALT',input);s.scratch='';s.message='';return true;
   }
   if(key==='LSK_R6'){
    const fields=['DES_SPEED','DES_REST','DES_WPT_ALT'];if(fields.some(k=>has(s.pending,k))){for(const k of fields)delete s.pending[k];s.scratch='';s.message='';return true;}
    if(s.fmcPageInputs?.rta){core.choose(s,pages,'PROG2');s.subpage=2;return true;}
   }
   core.addMessage(s,'KEY INACTIVE');return true;
  }
  if(s.page!=='DES_FORECAST'||!/^LSK_[LR][1-6]$/.test(key))return false;
  const input=String(s.scratch||'').trim().toUpperCase(),row=Number(key.at(-1)),left=key[4]==='L';
  if(key==='LSK_L6'){core.choose(s,pages,'DES');return true;}
  if(key==='LSK_R6'){for(const k of keys)delete s.pending[k];s.scratch='';s.message='';core.choose(s,pages,'DES');return true;}
  let k,value;
  const invalid=()=>{core.addMessage(s,'INVALID ENTRY');return true;};
  if(left&&row===1){k='TRANS_LVL';const n=altitude(input);if(n!==null&&n%100===0)value=fl(n);}
  else if(!left&&row===1){k='DESC_TAI';const p=input.split('/');if(p.length===2&&altitude(p[0])!==null&&altitude(p[1])!==null)value=fl(altitude(p[0]))+'/'+fl(altitude(p[1]));}
  else if(!left&&row===2){
   if(!input){s.scratch=[entered(s,'DESC_ISA'),entered(s,'QNH')].filter(Boolean).join('/');return true;}
   if(input==='DELETE'){put(s,'DESC_ISA','');put(s,'QNH','');s.scratch='';s.message='';return true;}
   const p=input.split('/');if(p.length!==2)return invalid();
   let [dev,q]=p;let patch={};
   if(dev){const m=/^([+-]?\d{1,2})([CF])?$/.exec(dev);if(!m)return invalid();const n=+m[1];if(Math.abs(n)>99)return invalid();patch.DESC_ISA=(n>=0?'+':'')+n+(m[2]||'C');}
   if(q){if(!(/^[0-9]{3,4}$/.test(q)&&+q>=800&&+q<=1100||/^\d{2}\.\d{2}$/.test(q)&&+q>=23&&+q<=33))return invalid();patch.QNH=q;}
   if(!Object.keys(patch).length)return invalid();for(const [f,v]of Object.entries(patch))put(s,f,v);
   s.scratch='';s.message='';return true;
  }
  else if(row>=3&&row<=5){k=(left?'DESC_ALT':'DESC_WIND')+(row-2);if(left){const n=altitude(input);if(n!==null)value=fl(n);}else{const w=wind(input);if(w)value=String(w.from).padStart(3,'0')+'/'+w.kt;}}
  else {core.addMessage(s,'KEY INACTIVE');return true;}
  if(!input){s.scratch=entered(s,k);return true;}
  if(input==='DELETE'){
   if(row>=3&&row<=5){put(s,'DESC_ALT'+(row-2),'');put(s,'DESC_WIND'+(row-2),'');}else put(s,k,'');
   s.scratch='';s.message='';return true;
  }
  if(value===undefined)return invalid();
  put(s,k,value);s.scratch='';s.message='';return true;
 }
 function routeWindKey(s,id){
  const a=s.active||{};
  return /^[A-Z]{4}$/.test(a.ORIGIN||'')&&/^[A-Z]{4}$/.test(a.DEST||'')&&/^[A-Z0-9._-]{1,24}$/.test(id||'')?'CRZ_WIND_AT_'+a.ORIGIN+'_'+a.DEST+'_'+id:null;
 }
 function windModification(s){return Object.keys(s.pending||{}).some(k=>k.startsWith('CRZ_WIND_AT_'));}
 function routeWind(s,all,leg,record){
  if(!leg?.ident||!record||!['CRUISE'].includes(record.phase??record.flightPhase)||all.filter(x=>x.ident===leg.ident).length!==1)return null;
  const key=routeWindKey(s,leg.ident);if(!key)return null;
  const current=s.pending?.[key]??s.active?.[key]??'';
  const i=all.indexOf(leg);let from=null;
  for(let j=0;j<=i;j++){const k=routeWindKey(s,all[j]?.ident);if(k&&all.filter(x=>x.ident===all[j].ident).length===1){const w=wind(s.pending?.[k]??s.active?.[k]);if(w)from=w;}}
  const fallback=wind(s.active?.CRZ_WIND)||{from:0,kt:0};
  const predicted=finite(record.forecastWindFromDeg)&&finite(record.forecastWindKt)?{from:record.forecastWindFromDeg,kt:record.forecastWindKt}:null;
  const w=from||(windModification(s)?fallback:predicted||fallback);
  return {key,current,text:wd(w),manual:!!wind(current)};
 }
 function routeWindEdit(s,all,leg,record,core){
  const v=routeWind(s,all,leg,record),p=s.fmcPageInputs?.trainingPerformance;
  const good=s.routeActivated===true&&p?.quality==='TRAINING_ESTIMATE'&&p.origin===s.active?.ORIGIN&&p.dest===s.active?.DEST&&p.routeRevision===(s.routeRevision??0)&&!Object.keys(s.pending||{}).some(k=>!k.startsWith('CRZ_WIND_AT_'));
  if(!good||!v){core.addMessage(s,'KEY INACTIVE');return true;}
  const input=String(s.scratch||'').trim();
  if(!input){s.scratch=v.current||v.text.replace('°','');return true;}
  if(input==='DELETE'){put(s,v.key,'');s.scratch='';s.message='';return true;}
  const w=wind(input);if(!w){core.addMessage(s,'INVALID ENTRY');return true;}
  put(s,v.key,String(w.from).padStart(3,'0')+'/'+w.kt);s.scratch='';s.message='';return true;
 }
 return Object.freeze({view,invoke,altitude,wind,normalize,routeWindKey,routeWind,routeWindEdit,windModification});
});
