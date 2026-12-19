/* FCOM Chapter 11.43, PDF 1769–1771. One non-ACARS training arrangement.
 * Text-derived layout; original illustration/effectivity not certified.
 * Existing CDU core owns pending/active transactions and EXEC. */
(function(root,factory){const api=factory(root);if(typeof module==='object'&&module.exports)module.exports=api;if(root)root.CDU_CH11_PERFORMANCE_PAGES=api;})(typeof globalThis==='object'?globalThis:null,function(root){
 'use strict';
 const keys=['TRANS_LVL','DESC_TAI','DESC_ISA','QNH',...Array.from({length:3},(_,i)=>['DESC_ALT'+(i+1),'DESC_WIND'+(i+1)]).flat()];
 const finite=Number.isFinite, has=(x,k)=>Object.hasOwn(x||{},k);
 const entered=(s,k)=>s.pending?.[k]??s.active?.[k]??'';
 const pair=(labelL='',valueL='',labelR='',valueR='')=>({labelL,valueL,labelR,valueR});
 // Training arrangement based on the FCOM conventional two-IRS/RADIO
 // example. GPS and dual FMC layouts are not inferred from that figure.
 const shiftKeys={LSK_L2:'IRS_L',LSK_R2:'IRS_R',LSK_R3:'RADIO'};
 const fmcShift=s=>s.fmcOnGroundVerified===false?s.fmcPageInputs?.positionShift??null:null;
 const displayShift=data=>data?String(Math.round(data.bearingDeg)%360).padStart(3,'0')+'°/'+
  (data.distanceNm<10?data.distanceNm.toFixed(1):String(Math.round(data.distanceNm)))+'NM':'';
 function positionShiftView(s){
  const live=fmcShift(s),draft=s.posShiftDraft,show=live?.shifts;
  const frozen=key=>draft&&live?draft.display?.[key]:show?.[key];
  const left=displayShift(frozen('IRS_L')),right=displayShift(frozen('IRS_R')),radio=displayShift(frozen('RADIO'));
  const rnp=s.fmcPageInputs?.navigationAccuracy;
  const anp=live&&finite(rnp?.rnpNm)&&finite(rnp?.anpNm)?rnp.rnpNm.toFixed(2)+'/'+rnp.anpNm.toFixed(2)+'NM':'';
  return {title:'POS SHIFT',number:3,count:3,rows:[
   pair(),
   {...pair('IRS-L',left?(draft?.key==='IRS_L'?'':'<')+left:'','IRS-R',right?right+(draft?.key==='IRS_R'?'':'>'):''),
     centerLabel:live?.selectedIrs?'IRS ('+live.selectedIrs+')':'',reverseL:!!left&&draft?.key==='IRS_L',reverseR:!!right&&draft?.key==='IRS_R'},
   {...pair('RNP/ACTUAL',anp,'RADIO',radio?radio+(draft?.key==='RADIO'?'':'>'):''),
     reverseR:!!radio&&draft?.key==='RADIO'},
   {...pair(),fullLabel:!draft&&live?.appliedId&&live.appliedId===s.posShiftApplied?.id?
     '-----UPDATE COMPLETE----':'------------------------'},
   pair('','','',live?'NAV STATUS>':''),
   pair('','<INDEX','',draft&&live?'CANCEL>':'')
  ]};
 }
 function positionShiftInvoke(s,pages,key,core){
  const live=fmcShift(s),draft=s.posShiftDraft;
  if(key==='EXEC'&&draft){
   // The new route transaction may coexist in another CDU. Do not silently
   // execute its changes, or a stale position update, with this EXEC.
   if(Object.keys(s.pending??{}).length||Object.keys(s.stagedRoute??{}).length){core.addMessage(s,'KEY INACTIVE');return true;}
   delete s.posShiftDraft;
   const source=live?.shifts?.[draft.key];
   if(!source||live.referenceSource!==draft.referenceSource||live.originResetRevision!==draft.originResetRevision||
      draft.elapsedSec!==null&&(!finite(live.elapsedSec)||live.elapsedSec<draft.elapsedSec)){
    core.addMessage(s,'KEY INACTIVE');return true;
   }
   s.posShiftApplied={...draft.offset,id:draft.id,key:draft.key,referenceSource:draft.referenceSource,
    elapsedSec:draft.elapsedSec,originResetRevision:draft.originResetRevision};
   s.message='';return true;
  }
  if(s.page!=='POS_SHIFT'||!/^LSK_[LR][1-6]$/.test(key))return false;
  if(key==='LSK_L6'){core.choose(s,pages,'INDEX');return true;}
  if(key==='LSK_R5'&&live){core.choose(s,pages,'NAV_STATUS');return true;}
  if(key==='LSK_R6'&&draft){delete s.posShiftDraft;s.message='';return true;}
  const which=shiftKeys[key],target=live?.shifts?.[which];
  if(draft||!target||s.scratch||Object.keys(s.pending??{}).length||Object.keys(s.stagedRoute??{}).length){
   core.addMessage(s,'KEY INACTIVE');return true;
  }
  s.posShiftDraft={id:which+':'+Date.now(),key:which,offset:{...target.offset},
   referenceSource:live.referenceSource,elapsedSec:live.elapsedSec,originResetRevision:live.originResetRevision,
   display:Object.fromEntries(Object.entries(live.shifts).map(([system,data])=>[system,{bearingDeg:data.bearingDeg,distanceNm:data.distanceNm}]))};
  s.message='';return true;
 }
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
 function stamp(p){return p&&finite(p.distanceNm)&&p.distanceNm>=0?
   [p.eta,p.distanceNm<=999?Math.round(p.distanceNm)+'NM':null].filter(Boolean).join('/') :'';}
 function targetDisplay(s,p,phase,manual){
  const f=s.fmcPageInputs??{},g=f.guidance;
  const matches=g?.effectiveSpeedPhase===phase||(phase==='CRUISE'&&g?.effectiveSpeedPhase==='LEVEL'&&f.flightPhase?.phase==='CRUISE');
  const r=f.rta, rtaSpeed=matches&&f.routeMatches===true&&f.flightPhase?.onGround===false&&s.active?.RTA_WPT&&
   r?.wpt===s.active.RTA_WPT&&r?.time===s.active.RTA_TIME&&!Object.keys(s.pending||{}).length?root?.CDU_CH11_PROGRESS_V2?.rtaSpeed(r):'';
  if(rtaSpeed)return rtaSpeed;
  if(!Object.keys(s.pending||{}).length&&f.routeMatches===true&&matches&&finite(g?.effectiveTargetKt)&&g.effectiveTargetKt>=100&&g.effectiveTargetKt<=340)
   return finite(g.effectiveTargetMach)&&g.effectiveTargetMach>=.2&&g.effectiveTargetMach<=.82?
    g.effectiveTargetMach.toFixed(3).replace(/^0/,''):whole(g.effectiveTargetKt);
  const advisory=f.trainingPerformance;
  const qualifiedAdvisory=advisory?.quality==='UNABLE'&&advisory.advisory===true&&
   f.routeMatches===true&&advisory.origin===s.active?.ORIGIN&&advisory.dest===s.active?.DEST&&
   advisory.routeRevision===(s.routeRevision??0)&&!Object.keys(s.pending||{}).length;
  const source=p??(qualifiedAdvisory?advisory:null),planned=source?.phaseTargets?.[phase];
  const phaseSpeed=source?.phaseSpeeds?.[phase];
  return manual||(planned?.mode==='MACH'&&finite(planned.mach)?planned.mach.toFixed(3).replace(/^0/,''):finite(phaseSpeed)?whole(phaseSpeed):'');
 }
 const actualFailedSide=s=>['LT','RT'].includes(s.fmcPageInputs?.engineOut?.actualSide)?s.fmcPageInputs.engineOut.actualSide:null;
 const engineOutPrompt=s=>actualFailedSide(s)?actualFailedSide(s)+' ENG OUT>':'ENG OUT>';
 function constraintRecord(p){
  return p?.waypoints?.find(w=>/^([0-9]{2,3}|-{2,4})\/([0-9]{3,5}|FL[0-9]{2,3})[AB]?$/.test(w.constraint||''))??null;
 }
 const desFields=['DES_SPEED','DES_REST','DES_WPT_ALT','DES_MODE','DES_NOW'];
 const desToken=s=>[s.active?.ORIGIN,s.active?.DEST,s.originResetRevision??0].join('/');
 function desBase(s){return Object.keys(s.pending||{}).every(k=>desFields.includes(k))?validForecast({...s,pending:{}}):null;}
 function canDesNow(s){const p=desBase(s),f=s.fmcPageInputs||{},phase=f.flightPhase?.phase??p?.guidance?.phase,l=f.sequence?.remainingLegs?.[0];const speedOnly=entered(s,'DES_MODE')==='SPEED'&&f.routeMatches===true&&phase==='CRUISE'&&l?.type==='FIX'&&finite(l.lat)&&finite(l.lon)&&!l.holdKey;return s.routeActivated===true&&!!s.active?.ORIGIN&&!!s.active?.DEST&&!['DESCENT','APPROACH','GO_AROUND','TAKEOFF','PREFLIGHT','CLIMB'].includes(phase)&&(p?.guidance?.phase==='CRUISE'||speedOnly)&&s.active.DES_NOW!==desToken(s);}
 function desView(s){
  const p=validForecast(s),v=p?.guidance,f=s.fmcPageInputs||{},phase=f.flightPhase?.phase??v?.phase;
  const active=phase==='DESCENT'||phase==='APPROACH',mod=desFields.some(k=>has(s.pending,k));
  const next=constraintRecord(p),speed=entered(s,'DES_SPEED'),rest=entered(s,'DES_REST')||'250/10000';
  const dev=active&&finite(v?.verticalDeviationFt)?Math.round(Math.abs(v.verticalDeviationFt))+(v.verticalDeviationFt>=0?'HI':'LO'):'';
  const override=s.desBearingReference??'', [id,h]=override.split('/');const candidates=override?p?.waypoints?.filter(w=>w.ident===id)||[]:[];
  const w=override?(candidates.length===1?candidates[0]:null):next,alt=override?altitude(h):next?altitude((next.constraint||'').split('/')[1].replace(/[AB]$/,'')):null;
  const ref=w&&alt!==null?w.ident+'/'+(alt>=18000?fl(alt):String(alt)):'';
  const gs=f.motion?.gsKt,vs=f.motion?.verticalSpeedFpm,now=f.airData?.pressureAltitudeFt;
  const angle=finite(gs)&&gs>0&&finite(vs)?Math.atan2(-vs,gs*6076.11549/60)*180/Math.PI:null;
  const own=f.position,rad=Math.PI/180;
  const direct=w&&[own?.latitudeDeg,own?.longitudeDeg,w.lat,w.lon].every(finite)?2*3440.065*Math.asin(Math.min(1,Math.sqrt(Math.sin((w.lat-own.latitudeDeg)*rad/2)**2+Math.cos(own.latitudeDeg*rad)*Math.cos(w.lat*rad)*Math.sin((w.lon-own.longitudeDeg)*rad/2)**2))):null;
  // Old isolated fixtures lack coordinates; on a live CDU never substitute along-route distance for direct bearing.
  const nm=direct??(own===undefined?w?.distanceNm:null);
  const bearing=finite(nm)&&nm>0&&finite(now)&&alt!==null?Math.atan2(now-alt,nm*6076.11549)*180/Math.PI:null;
  const req=finite(bearing)&&finite(gs)&&gs>0?Math.tan(bearing*Math.PI/180)*gs*6076.11549/60:null;
  const angles=[angle,bearing].map(x=>finite(x)?x.toFixed(1):'---').concat(finite(req)?whole(req):'----').join(' ');
  const target=active&&next?next:p?.topOfDescent;
  const title=(mod?'MOD ':active?'ACT ':'')+(speed?(/^\./.test(speed)?'M'+speed:speed+'KT'):'ECON')+(entered(s,'DES_MODE')==='SPEED'?' SPD DES':' PATH DES');
  const rows=[
   pair('E/D ALT',whole(p?.endOfDescent?.altitudeFt),active&&next?'AT '+next.ident:'',active&&next?next.constraint:''),
   {...pair(!speed&&(p?.descentSpeedSchedule??f.trainingPerformance?.descentSpeedSchedule)?.quality==='TRAINING_ESTIMATE'?'TGT SPD EST':'TGT SPD',targetDisplay(s,p,'DESCENT',speed),target?'TO '+(active&&next?next.ident:'T/D'):'',stamp(target)),
    reverseL:active&&!mod&&!!targetDisplay(s,p,'DESCENT',speed)},
   pair('SPD REST',rest,'WPT/ALT',ref||'-----/-----'),
   pair(active?'VERT DEV':'',dev,ref?'FPA V/B V/S':'',ref?angles:''),
   pair('',speed?'<ECON':'','',s.routeActivated===true?(entered(s,'DES_MODE')==='SPEED'?(desBase(s)?.complete?'PATH>':''):'SPEED>'):''),
   pair('','<FORECAST','',mod?'ERASE>':canDesNow(s)?'DES NOW>':s.routeActivated===true?'RTA>':'')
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
  const target=targetDisplay(s,p,'CRUISE',manual);
  const targetLabel=!manual&&mode!=='LRC'&&p?.economyCruise?.displayLabel==='ECON CRZ SIM EST'?'TGT SPD EST':'TGT SPD';
  const t=s.fmcPageInputs?.turbulenceReference;
  const turb=t?.source==='QRH_REV06_CALCULATOR'&&finite(t.n1Pct)?
   t.n1Pct.toFixed(1)+'/'+t.n1Pct.toFixed(1)+'%':'';
  const oe=s.fmcPageInputs?.trainingPerformance,side=actualFailedSide(s);
  const oeiFuel=side&&s.fmcPageInputs?.routeMatches===true&&!Object.keys(s.pending||{}).length&&
   oe?.quality==='QRH_OEI_ADVISORY'&&oe.actualFailedSide===side&&oe.complete===true?oe.fuelAtDestinationKg:null;
  const fuel=finite(oeiFuel)?oeiFuel:p?.complete===false?null:step?.fuelAtDestinationKg??p?.fuelAtDestinationKg;
  const point=step&&finite(step.distanceNm)?step.distanceNm<.05&&step.savingsPct>0?'NOW':stamp(step):'';
  const savings=step&&finite(step.savingsPct)?Math.abs(step.savingsPct).toFixed(1)+'%':'';
  const climbPoint=!active&&finite(p?.topOfClimb?.distanceNm)&&p.topOfClimb.distanceNm>0?stamp(p.topOfClimb):'';
  const opt=finite(p?.optimumAltitudeFt)||finite(p?.maximumOperatingAltitudeFt)?'FL'+shortFL(p?.optimumAltitudeFt)+'/'+shortFL(p?.maximumOperatingAltitudeFt):'';
  const rows=[
   {...pair('CRZ ALT',alt,eligible?'STEP':'',eligible?entered(s,'CRZ_STEP')||'-----':''),centerLabel:'OPT/MAX',centerValue:opt},
   {...pair(targetLabel,target,step?'STEP POINT':'TO T/D',step?point:stamp(p?.topOfDescent)),reverseL:active&&!mod&&!!target},
   pair('TURB N1',turb,est?'EST WIND':'ACTUAL WIND',wd(w)),
   pair('FUEL AT '+(s.active?.DEST||'DEST'),finite(fuel)?(step?'W/STEP ':'')+(fuel/1000).toFixed(1):'',step?(step.savingsPct>=0?'SAVINGS':'PENALTY'):climbPoint?'TO T/C':'',step?savings:climbPoint),
   pair('',label==='ECON'?'<LRC':'<ECON','',engineOutPrompt(s)),
   pair('',mod?'<ERASE':'','','RTA>')
  ];return {title:(mod?'MOD ':active?'ACT ':'')+label+' CRZ',number:1,count:1,rows};
 }
 function engineOutView(s){
  const data=s.fmcPageInputs?.engineOut,side=s.engineOutSide,chosen=side==='LT'||side==='RT',climb=s.engineOutReturn==='CLB';
  const r=chosen?data?.options?.[side]:null,cruise=!climb&&s.engineOutSchedule==='LRC',p=r?.continuousPoint;
  const speed=cruise?r?.lrc?.speedKt:r?.drift?.speedKt??p?.driftSpeedKt,n1=r?.mct?.n1Pct??p?.mctN1Pct;
  const max=(cruise?r?.capability?.maxAltitudeFt??p?.instantaneous100FpmAltitudeFt:r?.drift?.levelOffAltitudeFt??p?.plannedLevelOffFt)??r?.alternateCeiling?.altitudeFt;
  const title=chosen?'MOD ENG OUT '+(climb?'CLB':'CRZ'):climb?'CLB':'CRZ';
  const rows=[
   pair('CRZ ALT',s.active?.CRZ_ALT??'',chosen?(r?.alternateCeiling&&!r?.drift?'MAX ALT REF':'MAX ALT'):'',finite(max)?fl(Math.round(max/100)*100):''),
   pair(chosen?(cruise?'LRC SPD':'TGT SPD'):'',finite(speed)?whole(speed)+'KT':'',climb&&chosen?'N1':'',climb&&finite(n1)?n1.toFixed(1)+'%':''),
   pair(!climb&&chosen?(finite(r?.mct?.n1Pct)?'CON N1':'CON N1 EST'):'',!climb&&finite(n1)?n1.toFixed(1):'','',''),
   {...pair('','<LT ENG OUT','','RT ENG OUT>'),reverseL:side==='LT',reverseR:side==='RT'},
   pair('',chosen&&!climb&&cruise?'<ECON':'','',''),
   pair('',chosen&&!climb&&!cruise?'<LRC':'','','ERASE>')
  ];
  return {title,number:1,count:1,rows};
 }
 // FCOM 11.43.27–28: current calculated gross weight; local trial weight;
 // crew-selected VREF is a retained reference, not a continuously changing prediction.
 function approachData(s){
  const r=s.fmcPageInputs?.approachReference;if(!r||!finite(r.massKg))return null;
  const manual=s.approachTrialWeight;
  if(!finite(manual))return r;
  const q=(root?.parent??root)?.B737QrhNormalV1;
  return {...r,massKg:manual,speeds:Object.fromEntries([15,30,40].map(f=>[f,q?.vref?.(r.variant,manual,f)??null]))};
 }
 function approachView(s){
  const r=approachData(s),selected=Number(s.active?.VREF_SELECTED_FLAPS),selectedKt=Number(s.active?.VREF_SELECTED_KT);
  const speed=f=>selected===f&&finite(selectedKt)&&selectedKt>0?whole(selectedKt):whole(r?.speeds?.[f]?.speedKt);
  const ga=r?.gaN1?.n1Pct,nav=s.fmcPageInputs?.approachNavigation;
  const row=(f,labelL,valueL)=>({...pair(labelL,valueL,'FLAPS '+f+' VREF',speed(f)),smallR:selected!==f&&!!speed(f)});
  return {title:'APPROACH REF',number:1,count:1,rows:[
   row(15,'GROSS WT',r?(r.massKg/1000).toFixed(1):'□□□□□'),
   row(30,'GA N1',finite(ga)?ga.toFixed(1)+'/'+ga.toFixed(1)+'%':''),
   row(40,nav?.runwayLabel??'',nav?.lengthText??''),
   pair(nav?.ilsLabel??'',nav?.ilsText??'','FRONT CRS',nav?.frontCourse??''),
   pair('','<INDEX','',''),pair()
  ]};
 }
 function approachInvoke(s,pages,key,core){
  const input=String(s.scratch||'').trim().toUpperCase(),clear=()=>{s.scratch='';s.message='';return true;},invalid=()=>{core.addMessage(s,'INVALID ENTRY');return true;};
  if(key==='LSK_L1'){
   if(!input){const r=approachData(s);if(r)s.scratch=(r.massKg/1000).toFixed(1);return true;}
   if(input==='DELETE'){delete s.approachTrialWeight;return clear();}
   if(!/^\d{2,3}\.\d$/.test(input)||Number(input)<25||Number(input)>85)return invalid();
   s.approachTrialWeight=Number(input)*1000;return clear();
  }
  if(/^LSK_R[123]$/.test(key)){
   const flap=[15,30,40][Number(key.at(-1))-1],selected=Number(s.active?.VREF_SELECTED_FLAPS)===flap,r=approachData(s),computed=r?.speeds?.[flap]?.speedKt;
   if(!input){const speed=selected?Number(s.active.VREF_SELECTED_KT):computed;if(finite(speed)&&speed>0)s.scratch=String(Math.round(speed));else core.addMessage(s,'VREF UNAVAILABLE');return true;}
   if(input==='DELETE'){if(selected){delete s.active.VREF_SELECTED_FLAPS;delete s.active.VREF_SELECTED_KT;}return clear();}
   if(!/^\d{3}$/.test(input)||Number(input)<100||Number(input)>250)return invalid();
   s.active.VREF_SELECTED_FLAPS=String(flap);s.active.VREF_SELECTED_KT=String(Number(input));return clear();
  }
  if(key==='LSK_L5'){delete s.approachTrialWeight;core.choose(s,pages,'INDEX');return true;}
  if(['LSK_L2','LSK_L3','LSK_L4','LSK_R4'].includes(key)){
   if(input){core.addMessage(s,'KEY INACTIVE');return true;}
   const v=approachView(s).rows[Number(key.at(-1))-1][key[4]==='L'?'valueL':'valueR'];if(v)s.scratch=v;return true;
  }
  core.addMessage(s,'KEY INACTIVE');return true;
 }
 const climbKeys=['CLB_MODE','CLB_SPEED','CLB_REST','CRZ_ALT'];
 function climbMode(s){return entered(s,'CLB_MODE')||'ECON';}
 function climbView(s){
  const mode=climbMode(s),manual=entered(s,'CLB_SPEED'),mod=climbKeys.some(k=>has(s.pending,k));
  const ref=s.fmcPageInputs?.climbReference,p=validForecast(s),selected=mode==='MAX_RATE'||mode==='MAX_ANGLE';
  const phase=s.fmcPageInputs?.flightPhase?.phase;
  const modeTitle=manual?(/^\./.test(manual)?'M'+manual:manual+'KT'):selected?mode.replace('_',' '):'ECON';
  const previewSafe=!Object.keys(s.pending||{}).some(k=>['GW_CG','ZFW','FUEL','CLB_REST','CLB_MIN','CLB_MAX','ORIGIN'].includes(k));
  const target=targetDisplay(s,selected?null:p,'CLIMB',manual)||(selected&&previewSafe&&ref?.quality==='TRAINING_ESTIMATE'?whole(mode==='MAX_RATE'?ref.maxRateKt:ref.maxAngleKt):'');
  const source=s.fmcPageInputs?.trainingPerformance?.climbSpeedSchedule;
  const targetLabel=selected||!manual&&source?.quality==='TRAINING_ESTIMATE'?'TGT SPD EST':'TGT SPD';
  const limit=s.fmcPageInputs?.normalLimits?.CLB?.n1Pct;
  return {title:(mod?'MOD ':phase==='CLIMB'?'ACT ':'')+modeTitle+' CLB',number:1,count:1,rows:[
   {...pair('CRZ ALT',entered(s,'CRZ_ALT'),targetLabel,target),reverseR:phase==='CLIMB'&&!mod&&!!target},
   pair('SPD REST',entered(s,'CLB_REST')||'250/10000','TO T/C',stamp(p?.topOfClimb)),
   pair('CLB THRUST',finite(limit)?limit.toFixed(1)+'%':'','',''),
   pair('','','',engineOutPrompt(s)),
   pair('',mode==='MAX_RATE'?'<ECON':'<MAX RATE','',mode==='MAX_ANGLE'?'ECON>':'MAX ANGLE>'),
   pair('',mod?'<ERASE':'<INDEX','','CRZ>')
  ]};
 }
 function navBridge(){return (root?.parent??root)?.B737CduSgBridgeV1;}
 function coordText(value,lat){if(!finite(value))return '';const x=Math.abs(value),deg=Math.floor(x),minutes=(x-deg)*60;return (lat?(value<0?'S':'N'):(value<0?'W':'E'))+String(deg).padStart(lat?2:3,'0')+'°'+minutes.toFixed(1).padStart(4,'0');}
 function navView(s){
  const r=s.refNavSelection,rows=Array.from({length:6},()=>pair());
  if(!r){rows[0]=pair('WPT IDENT','-----','NAVAID IDENT','-----');const b=root?.B737FmcUserNavV1?.bank(s);rows[1]=pair('AIRPORT IDENT','----','',b&&(b.TEMP.length||b.SUPP.length)?'SUMMARY>':'');rows[5]=pair('','<INDEX','','NAV OPTIONS>');}
  else if(r.kind==='RUNWAY'){
   rows[0]=pair('RUNWAY IDENT',r.ident,'','');rows[1]=pair('AIRPORT IDENT',r.airport||'□□□□','', '');
   rows[2]=pair('LATITUDE',coordText(r.lat,true),'LONGITUDE',coordText(r.lon,false));
   rows[3]=pair('','','ELEVATION',finite(r.elevationFt)?whole(r.elevationFt)+'FT':'');
   rows[4]=pair('','','LENGTH',finite(r.lengthFt)?whole(r.lengthFt)+'FT '+whole(r.lengthFt*.3048)+'M':'');rows[5]=pair('','<INDEX','','');
  }else if(r.kind==='AIRPORT'){
   rows[0]=pair('RUNWAY IDENT','-----','','');rows[1]=pair('AIRPORT IDENT',r.ident,'','');
   rows[2]=pair('LATITUDE',coordText(r.lat,true),'LONGITUDE',coordText(r.lon,false));rows[3]=pair('','','ELEVATION',finite(r.elevationFt)?whole(r.elevationFt)+'FT':'');
   rows[5]=pair('','<INDEX','','');
  }else if(r.kind==='NAVAID'){
   rows[0]=pair('','','NAVAID IDENT',r.ident);rows[1]=pair('','','CLASS',r.class??'');
   rows[2]=pair('LATITUDE',coordText(r.lat,true),'LONGITUDE',coordText(r.lon,false));
   rows[3]=pair('FREQ',finite(r.frequencyMHz)?r.frequencyMHz.toFixed(2):'','ELEVATION',finite(r.elevationFt)?whole(r.elevationFt)+'FT':'');
   const mag=navBridge()?.magneticVariation?.(r);rows[4]=pair('MAG VAR',finite(mag)?(mag<0?'W ':'E ')+whole(Math.abs(mag))+'°':'','','');rows[5]=pair('','<INDEX','','');
  }else{
   rows[0]=pair('WPT IDENT',r.ident,'','');rows[1]=pair('LATITUDE',coordText(r.lat,true),'LONGITUDE',coordText(r.lon,false));
   const mag=navBridge()?.magneticVariation?.(r);rows[2]=pair('MAG VAR',finite(mag)?(mag<0?'W ':'E ')+whole(Math.abs(mag))+'°':'','','');
   rows[3]=pair('REF IDENT','','RADIAL/DIST','');rows[4]=pair('','<INDEX','','');
  }
  return {title:'REF NAV DATA',number:1,count:1,rows};
 }
 function navInvoke(s,pages,key,core){
  const r=s.refNavSelection,input=String(s.scratch||'').trim().toUpperCase(),clear=()=>{s.scratch='';s.message='';return true;},invalid=m=>{core.addMessage(s,m);return true;};
  if(key==='LSK_L6'||key==='LSK_L5'&&r?.kind==='WAYPOINT'){delete s.refNavSelection;core.choose(s,pages,'INDEX');return true;}
  if(!r&&key==='LSK_R6'){core.choose(s,pages,'NAV_OPTIONS');return true;}
  let kind=null,airport=null;
  if(!r){kind=key==='LSK_L1'?'WAYPOINT':key==='LSK_R1'?'NAVAID':key==='LSK_L2'?'AIRPORT':null;}
  else if(r.kind==='RUNWAY'||r.kind==='AIRPORT'){if(key==='LSK_L1'){kind='RUNWAY';airport=r.airport;}else if(key==='LSK_L2'){kind=r.kind==='RUNWAY'?'RUNWAY_AIRPORT':'AIRPORT';}}
  else if(r.kind==='WAYPOINT'&&key==='LSK_L1')kind='WAYPOINT';
  else if(r.kind==='NAVAID'&&key==='LSK_R1')kind='NAVAID';
  if(!input){const row=navView(s).rows[Number(key.at(-1))-1],v=row?.[key[4]==='L'?'valueL':'valueR'];if(v&&!/^[-□]+$/.test(v))s.scratch=v;return true;}
  if(!kind)return invalid('KEY INACTIVE');
  if(input==='DELETE'){delete s.refNavSelection;return clear();}
  const api=navBridge();if(!api?.lookupReference)return invalid('NAV DATA UNAVAILABLE');
  if(kind==='WAYPOINT'&&/^RW\d{1,2}[LRC]?$/.test(input)){kind='RUNWAY';airport=null;}
  const result=kind==='RUNWAY_AIRPORT'?api.lookupReference('RUNWAY',r.ident,input):api.lookupReference(kind,input,airport);
  if(result?.status==='ENTER_AIRPORT'){s.refNavSelection={kind:'RUNWAY',ident:input,airport:''};return clear();}
  if(result?.status!=='FOUND')return invalid(result?.status==='AMBIGUOUS'?'SELECT DESIRED WPT':result?.status==='UNAVAILABLE'?'NAV DATA UNAVAILABLE':'NOT IN DATA BASE');
  s.refNavSelection=result;return clear();
 }
 function view(s){
  const userNav=root?.B737FmcUserNavV1?.view(s);if(userNav)return userNav;
  if(s.page==='NAV_DATA')return navView(s);
  if(s.page==='POS_SHIFT')return positionShiftView(s);
  if(['CLB','CLB_MAX_RATE','CLB_MAX_ANGLE'].includes(s.page))return climbView(s);
  if(s.page==='APP_REF')return approachView(s);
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
 function speedEntry(s,k,shown,core){
  const input=String(s.scratch||'').trim().toUpperCase();
  if(!input){s.scratch=entered(s,k)||shown||'';return true;}
  if(input==='DELETE'){put(s,k,'');s.scratch='';s.message='';return true;}
  const m=/^(?:(\d{3})(?:\/(\.\d{2,3}))?|(\.\d{2,3}))$/.exec(input);
  const cas=m?.[1]?Number(m[1]):null,mach=m?.[2]||m?.[3];
  if(!m||cas!==null&&(cas<100||cas>340)||mach&&(Number(mach)<.2||Number(mach)>.82)){core.addMessage(s,'INVALID ENTRY');return false;}
  put(s,k,input);s.scratch='';s.message='';return true;
 }
 function restrictionEntry(s,k,core){
  const input=String(s.scratch||'').trim().toUpperCase();
  if(!input){s.scratch=entered(s,k)||'250/10000';return true;}
  if(input==='DELETE'){put(s,k,'');s.scratch='';s.message='';return true;}
  const m=/^(\d{3})\/(FL\d{2,3}|\d{3,5})$/.exec(input),h=m?altitude(m[2]):null;
  if(!m||+m[1]<100||+m[1]>340||h===null||h<=0){core.addMessage(s,'INVALID ENTRY');return true;}
  put(s,k,m[1]+'/'+h);s.scratch='';s.message='';return true;
 }
 function invoke(s,pages,key,core){
  const api=navBridge();
  if(root?.B737FmcUserNavV1?.invoke(s,pages,key,core,{
    lookup:(kind,id)=>api?.lookupPermanentReference?.(kind,id)??api?.lookupReference?.(kind,id),
    variation:p=>api?.magneticVariation?.(p),
    reference:id=>{
     const x=api?.lookupReference?.('WAYPOINT',id);
     const y=x?.status==='FOUND'?x:api?.lookupReference?.('NAVAID',id);
     return y?.status==='FOUND'?{...y,magvar:api?.magneticVariation?.(y)??y.magvar}:null;
    }
  }))return true;
  if(s.page==='NAV_DATA'&&/^LSK_[LR][1-6]$/.test(key))return navInvoke(s,pages,key,core);
  if(positionShiftInvoke(s,pages,key,core))return true;
  if(['CLB','CLB_MAX_RATE','CLB_MAX_ANGLE'].includes(s.page)&&/^LSK_[LR][1-6]$/.test(key)){
   const input=String(s.scratch||'').trim().toUpperCase();
   const clear=()=>{s.scratch='';s.message='';return true;};
   if(key==='LSK_L1'){if(!input){s.scratch=entered(s,'CRZ_ALT');return true;}const h=altitude(input);if(h===null||h<1000||h%100){core.addMessage(s,'INVALID ENTRY');return true;}put(s,'CRZ_ALT',fl(h));return clear();}
   if(key==='LSK_R1'){if(speedEntry(s,'CLB_SPEED',climbView(s).rows[0].valueR,core)&&input)put(s,'CLB_MODE','');return true;}
   if(key==='LSK_L2')return restrictionEntry(s,'CLB_REST',core);
   if(key==='LSK_R4'){delete s.engineOutSide;delete s.engineOutSchedule;s.engineOutReturn='CLB';core.choose(s,pages,'ENG_OUT');return true;}
   if(key==='LSK_L5'||key==='LSK_R5'){
    const requested=key==='LSK_L5'?'MAX_RATE':'MAX_ANGLE';
    put(s,'CLB_MODE',climbMode(s)===requested?'':requested);put(s,'CLB_SPEED','');return clear();
   }
   if(key==='LSK_L6'){if(climbKeys.some(k=>has(s.pending,k))){for(const k of climbKeys)delete s.pending[k];return clear();}core.choose(s,pages,'INDEX');return true;}
   if(key==='LSK_R6'){core.choose(s,pages,'CRZ');return true;}
   core.addMessage(s,'KEY INACTIVE');return true;
  }
  if(s.page==='APP_REF'&&/^LSK_[LR][1-6]$/.test(key))return approachInvoke(s,pages,key,core);
  // Validate both transactions before the shared CDU core commits them.
  if(key==='EXEC'){
   if(has(s.pending,'DES_NOW')&&(!canDesNow(s)||s.pending.DES_NOW!==desToken(s))){core.addMessage(s,'DES NOW UNAVAILABLE');return true;}
   if(has(s.pending,'RTA_WPT')||has(s.pending,'RTA_TIME')){
    const w=entered(s,'RTA_WPT'),t=entered(s,'RTA_TIME');
    if(w&&!t||!w&&t){core.addMessage(s,'INVALID ENTRY');return true;}
   }
   if(keys.some(k=>has(s.pending,k)))return !normalize(s,core);
  }
  if(s.page==='ENG_OUT'&&/^LSK_[LR][1-6]$/.test(key)){
   if(key==='LSK_L4'||key==='LSK_R4'){s.engineOutSide=key==='LSK_L4'?'LT':'RT';s.engineOutSchedule='DRIFT';s.scratch='';s.message='';return true;}
   if(key==='LSK_L5'&&s.engineOutSide&&s.engineOutReturn!=='CLB'){s.engineOutSchedule='DRIFT';return true;}
   if(key==='LSK_L6'&&s.engineOutSide&&s.engineOutReturn!=='CLB'){s.engineOutSchedule='LRC';return true;}
   if(key==='LSK_R6'){const target=s.engineOutReturn==='CLB'?'CLB':'CRZ';delete s.engineOutSide;delete s.engineOutSchedule;delete s.engineOutReturn;core.choose(s,pages,target);return true;}
   core.addMessage(s,'KEY INACTIVE');return true;
  }
  if(['CRZ','CRZ_LRC'].includes(s.page)&&/^LSK_[LR][1-6]$/.test(key)){
   const input=String(s.scratch||'').trim().toUpperCase(),clear=()=>{s.scratch='';s.message='';return true;},invalid=()=>{core.addMessage(s,'INVALID ENTRY');return true;};
   if(key==='LSK_L1'){if(!input){s.scratch=entered(s,'CRZ_ALT');return true;}const h=altitude(input);if(h===null||h<1000||h%100)return invalid();put(s,'CRZ_ALT',fl(h));return clear();}
   if(key==='LSK_L2'){if(speedEntry(s,'CRZ_SPEED',crzView(s).rows[1].valueL,core)&&input)put(s,'CRZ_MODE','');return true;}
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
   if(key==='LSK_R5'){delete s.engineOutSide;delete s.engineOutSchedule;s.engineOutReturn='CRZ';core.choose(s,pages,'ENG_OUT');return true;}
   if(key==='LSK_R6'){core.choose(s,pages,'PROG2');s.subpage=2;return true;}
   if(key==='LSK_L6'){for(const k of cruiseKeys)delete s.pending[k];return clear();}
   core.addMessage(s,'KEY INACTIVE');return true;
  }
  if(s.page==='DES'&&/^LSK_[LR][1-6]$/.test(key)){
   const input=String(s.scratch||'').trim().toUpperCase();
   if(key==='LSK_L2'){speedEntry(s,'DES_SPEED',desView(s).rows[1].valueL,core);return true;}
   if(key==='LSK_L3')return restrictionEntry(s,'DES_REST',core);
   if(key==='LSK_L5'){put(s,'DES_SPEED','');s.scratch='';s.message='';return true;}
   if(key==='LSK_R5'){const p=desBase(s),speed=entered(s,'DES_MODE')==='SPEED';if(!s.routeActivated||speed&&!p?.complete){core.addMessage(s,'KEY INACTIVE');return true;}put(s,'DES_MODE',speed?'':'SPEED');s.scratch='';s.message='';return true;}
   if(key==='LSK_L6'){core.choose(s,pages,'DES_FORECAST');return true;}
   if(key==='LSK_R3'){
    if(!input){s.scratch=s.desBearingReference||desView(s).rows[2].valueR.replace('-----/-----','');return true;}
    if(input==='DELETE'){delete s.desBearingReference;s.scratch='';s.message='';return true;}
    const m=/^([A-Z0-9]{1,6})\/(FL\d{2,3}|\d{3,5})$/.exec(input),p=Object.keys(s.pending||{}).every(k=>['DES_SPEED','DES_REST','DES_WPT_ALT'].includes(k))?validForecast({...s,pending:{}}):null;
    if(!m||altitude(m[2])===null||p?.waypoints?.filter(w=>w.ident===m[1]).length!==1){core.addMessage(s,'INVALID ENTRY');return true;}
    s.desBearingReference=input;s.scratch='';s.message='';return true;
   }
   if(key==='LSK_R6'){
    const fields=desFields;if(fields.some(k=>has(s.pending,k))){for(const k of fields)delete s.pending[k];s.scratch='';s.message='';return true;}
    if(canDesNow(s)){put(s,'DES_NOW',desToken(s));s.scratch='';s.message='';return true;}
    if(s.routeActivated===true){core.choose(s,pages,'PROG2');s.subpage=2;return true;}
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
