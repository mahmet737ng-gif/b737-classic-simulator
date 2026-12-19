/* SHI 737 Classic FCOM 11.41.17–29, three-page PROGRESS effectivity. */
(function(root,make){const api=make();if(typeof module==='object'&&module.exports)module.exports=api;else root.CDU_CH11_PROGRESS_V2=api;})(typeof window==='undefined'?globalThis:window,function(){
 'use strict';
 const finite=Number.isFinite, own=(o,k)=>Object.hasOwn(o??{},k), pad=(x,n=2)=>String(x).padStart(n,'0');
 const pair=(labelL='',valueL='',labelR='',valueR='',extra={})=>({labelL,valueL,labelR,valueR,...extra});
 const text=(x)=>x??'';
 const rnd=x=>finite(x)?String(Math.round(x)):'';
 const fuel=x=>finite(x)&&x>=0?(x/1000).toFixed(1):'';
 const utc=(x,seconds=false)=>{if(!finite(x))return '';const d=new Date(x);return Number.isNaN(d.getTime())?'':pad(d.getUTCHours())+pad(d.getUTCMinutes())+(seconds?':'+pad(d.getUTCSeconds()):'')+'Z';};
 const eta=(r,key='eta')=>utc(r?.[key+'Ms'])||(/^\d{4}Z$/.test(r?.[key]??'')?r[key]:'');
 const track=x=>finite(x)?pad((Math.round(x)%360+360)%360,3)+'°':'';
 const arrival=s=>s.fmcPageInputs??{};
 const normal=f=>f.trainingPerformance?.quality==='TRAINING_ESTIMATE'?f.trainingPerformance:f.predictions?.quality==='VALID'?f.predictions:null;
 const flightTitle=s=>s.active?.FLIGHT?'FLT '+s.active.FLIGHT+' PROGRESS':'PROGRESS';
 const digits=x=>{const m=/^(\d\d)(\d\d)(?:(\d\d)|\.(\d))?$/.exec(x??'');return m&&+m[1]<24&&+m[2]<60&&+(m[3]??0)<60?m[1]+m[2]+(m[3]??pad(+(m[4]??0)*6)):null;};
 const rtaTime=x=>{const y=digits(x);return y?y.slice(0,4)+':'+y.slice(4)+'Z':'';};
 const read=(s,k)=>own(s.pending,k)?s.pending[k]:s.active?.[k]??'';
 const draftRta=s=>own(s.pending,'RTA_WPT')||own(s.pending,'RTA_TIME');
 const routeEdit=/^(?:ORIGIN|DEST|CO_ROUTE|FLIGHT|RUNWAY|SID|STAR|APP|WPT\d+(?:_CONSTRAINT)?|(?:VIA|TO)\d+|LEG_CONSTRAINT_[A-Z0-9_]+|HOLD_(?:[1-5]|PUB_[A-F0-9]{8})|DIRECT(?:_TO)?(?:_|$))/;
 const routeModified=(s,h)=>h.routeDraft?.(s)===true||h.modified(s)&&
  Object.entries({...s.stagedRoute,...s.pending}).some(([k,v])=>routeEdit.test(k)&&v!==s.active?.[k]);
 function combine(forecast,geometry){
  if(!forecast||!geometry)return forecast??geometry??{};
  if(forecast.ident!==geometry.ident||finite(forecast.index)&&finite(geometry.index)&&forecast.index!==geometry.index)return forecast;
  return {...geometry,...forecast,distanceNm:forecast.distanceNm??geometry.distanceNm,courseTrueDeg:forecast.courseTrueDeg??geometry.courseTrueDeg};
 }
 const cell=(value,start,end,align='left',reverse=false)=>({text:text(value),start,end,align,reverse});
 function columns(labels,values,rev=false){
  const grid=(a,v)=>[cell(a[0],0,7,'left',v),cell(a[1],7,13,'right'),cell(a[2],13,19,'right'),cell(a[3],19,24,'right')];
  return pair(labels[0],values[0],'','',{progressColumns:{labels:grid(labels,false),values:grid(values,rev)}});
 }
 // FCOM PROGRESS 1: the fourth row is the RTE airport, not a waypoint
 // returned by the trajectory solver. Each estimate must belong to it.
 function destinationRow(s,f,helpers,mod,p,g){
  const raw=mod?read(s,'DEST'):s.active?.DEST;
  const dest=/^[A-Z0-9]{3,4}$/.test(raw??'')?raw:'';
  const accepts=entry=>dest&&entry?.ident===dest?entry:null;
  const belongs=entry=>entry&&(!own(entry,'origin')||entry.origin===(s.active?.ORIGIN??''))&&
   (!own(entry,'dest')||entry.dest===dest)&&(!own(entry,'routeRevision')||entry.routeRevision===(s.routeRevision??0));
  let forecast=null,geometry=null;
  if(dest&&s.routeActivated===true&&f.routeMatches!==false){
   if(mod){
    const d=f.progressMod;
    if(d?.key&&d.key===helpers.modKey?.(s)&&d.origin===read(s,'ORIGIN')&&d.dest===dest&&
      d.routeRevision===(s.routeRevision??0))forecast=accepts(d.destination);
   }else{
    if(belongs(p)&&p.complete!==false&&p.progressTerminalVerified!==false)forecast=accepts(p.destination);
    if(belongs(g)&&g.complete!==false)geometry=accepts(g.destination);
   }
  }
  // The geometry supplies distance only, never timestamps or fuel. Keep
  // independent valid columns when only one estimator is qualified.
  const dtg=finite(forecast?.distanceNm)&&forecast.distanceNm>=0?forecast.distanceNm:
   finite(geometry?.distanceNm)&&geometry.distanceNm>=0?geometry.distanceNm:null;
  return columns([mod?'MOD':'','','',''],[dest,rnd(dtg),eta(forecast),fuel(forecast?.fuelKg)]);
 }
 function one(s,helpers,rows){
  const f=arrival(s),q=helpers.sequence(s),mod=routeModified(s,helpers),p=normal(f),g=f.guidance?.routeProgress;
  // Only the destination row reflects a pending route modification.
  const live=f.guidance?.simulatorCoupled===true?f.guidance.activeLeg:null;
  const advisory=f.progressEstimate;
  const from=q?.lastPassed??f.sequence?.lastPassed??{},a=combine(p?.active??advisory?.active,g?.active??live),n=combine(p?.next??advisory?.next,g?.next);
  const alt=from.altitudeFt,altText=finite(alt)?alt>=(p?.transitionAltitudeFt??18000)?'FL'+pad(Math.round(alt/100),3):rnd(Math.round(alt/10)*10):'';
  const values=(x,fallback='')=>[x.ident??fallback,rnd(x.distanceNm),eta(x),fuel(x.fuelKg)];
  rows[0]=columns(['FROM','ALT','ATA','FUEL'],[from.ident,altText,eta(from,'ata'),fuel(from.fuelKg)]);
  rows[1]=columns([track(a.courseTrueDeg)+(finite(a.courseTrueDeg)?'T':''),'DTG','ETA','FUEL'],values(a),!!a.ident);
  rows[2]=columns([track(n.courseTrueDeg)+(finite(n.courseTrueDeg)?'T':''),'','',''],values(n));
  rows[3]=destinationRow(s,f,helpers,mod,p,g);
  const phase=f.flightPhase?.verticalPhase??p?.guidance?.phase,star=p?.stepForecast;
  let m=null,label='';
  if(f.flightPhase?.onGround!==true&&phase==='CLIMB'){m=p?.topOfClimb;label='TO T/C';}
  else if(f.flightPhase?.onGround!==true&&phase==='CRUISE'){const step=!!s.active?.CRZ_STEP;m=step?(star?.quality==='TRAINING_ESTIMATE'?star:null):p?.topOfDescent;label=step?'TO STEP POINT':'TO T/D';}
  else if(f.guidance?.descent===true&&finite(f.guidance.vnavDeviationFt)){m=p?.endOfDescent;label='TO E/D';}
  rows[4]=pair(m?label:'',m?[eta(m),finite(m.distanceNm)?rnd(m.distanceNm)+'NM':''].filter(Boolean).join('/ '):'','FUEL QTY',f.fuel?.quality==='VALID'?fuel(f.fuel.totalKg):'');
  const radio=f.radioUpdate, irs=f.irsReference==='L'||f.irsReference==='R'?'IRS('+f.irsReference+')':'';
  const radioLabel=(r)=>r?.usedForPosition===true&&['DME','VOR/DME','VOR/VOR','LOC'].includes(r.mode)?r.mode:'';
  const radioValue=(r)=>r?.quality==='VALID'&&/^[A-Z0-9]{1,5}$/.test(r.ident)&&['A','M','P'].includes(r.tuning)&&finite(r.frequencyMHz)?r.ident+' '+r.tuning+r.frequencyMHz.toFixed(2):'';
  const wind=f.motion,hasWind=finite(wind?.windFromDeg)&&wind.windFromDeg>=0&&wind.windFromDeg<=360&&finite(wind.windKt)&&wind.windKt>=0;
  rows[5]=hasWind?pair('WIND',track(wind.windFromDeg)+'/ '+rnd(wind.windKt)+'KT'):
   pair(radioLabel(radio?.left),radioValue(radio?.left),radioLabel(radio?.right),radioValue(radio?.right),{centerLabel:irs});
 }
 function diagnostics(f,rows){
  const a=f.airData,valid=a?.quality==='VALID',m=f.motion,g=f.guidance;
  const wind=finite(m?.windFromDeg)&&finite(m?.windKt)&&m.windKt>=0;
  if(wind&&finite(m.trueTrackDeg)){
   const angle=(m.windFromDeg-m.trueTrackDeg)*Math.PI/180,along=m.windKt*Math.cos(angle),cross=m.windKt*Math.sin(angle);
   rows[0]=pair(along<-.5?'TAILWIND':'HEADWIND',rnd(Math.abs(along))+'KT','CROSSWIND',(Math.abs(cross)<.5?'':cross>0?'R ':'L ')+rnd(Math.abs(cross))+'KT');
  }else rows[0]=pair('HEADWIND','','CROSSWIND','');
  const sat=valid?a.satC:null,pa=valid?a.pressureAltitudeFt:null;
  const isa=finite(pa)?15-.0019812*Math.min(pa,36089):null;
  const c=x=>(Math.round(x)>0?'+':'')+rnd(x)+'°C';
  rows[1]=pair('WIND',wind?track(m.windFromDeg)+'/ '+rnd(m.windKt):'','SAT/ISA DEV',finite(sat)?c(sat)+(finite(isa)?' / '+c(sat-isa):''):'');
  const x=g?.activeLeg?.crossTrackNm,v=g?.vnavDeviationFt;
  rows[2]=pair('XTK ERROR',finite(x)&&Math.abs(x)<=99.9?(Math.abs(x)<.05?'':x>0?'L ':'R ')+Math.abs(x).toFixed(1)+'NM':'','VERT DEV',g?.descent===true&&finite(v)?rnd(Math.abs(v))+(v<-.5?' LO':v>.5?' HI':''):'');
  rows[3]=pair('','','TAS',valid&&finite(a.tasKt)?rnd(a.tasKt)+'KT':'');
 }
 function candidates(s,helpers){const q=helpers.sequence(s);return (q?.remainingLegs??helpers.visibleLegs({...s,pending:{},stagedRoute:{}})).filter(l=>!l.gap&&!l.conditional&&(!l.type||l.type==='FIX'));}
 function eligible(s,h,id){return s.routeActivated===true&&!!id&&(candidates(s,h).filter(l=>l.ident===id).length===1||s.active?.DEST===id&&!candidates(s,h).some(l=>l.ident===id));}
 function record(f,s,id){
  const p=normal(f);
  if(!p||f.routeMatches===false||(own(p,'origin')&&p.origin!==(s.active?.ORIGIN??''))||
   (own(p,'dest')&&p.dest!==s.active?.DEST)||(own(p,'routeRevision')&&p.routeRevision!==(s.routeRevision??0)))return null;
  const xs=(p.waypoints??[]).filter(l=>l.ident===id);
  return xs.length===1?xs[0]:xs.length===0&&p.destination?.ident===id?p.destination:null;
 }
 const wholeLabel=(row,label)=>({...row,progressColumns:{labels:[cell(label,0,24)],values:[
  cell(row.valueL,0,12),cell(row.valueR,12,24,'right')]}});
 const rtaSpeed=r=>finite(r?.holdKt)?rnd(r.holdKt)+'/HOLD':finite(r?.targetKt)?rnd(r.targetKt)+(finite(r.targetMach)?'/'+r.targetMach.toFixed(3).replace(/^0/,''):''):'';
 function rta(s,h,rows){
  const f=arrival(s),draft=draftRta(s),chosen=read(s,'RTA_WPT'),w=eligible(s,h,chosen)?chosen:'',t=w?read(s,'RTA_TIME'):'';
  const prior=s.active?.RTA_PRIOR_WPT,showPrior=!w&&!draft&&eligible(s,h,prior)&&!!digits(s.active?.RTA_PRIOR_TIME);
  const rec=w?record(f,s,w):null,r=!draft&&f.routeMatches!==false&&f.rta?.wpt===w&&digits(f.rta?.time)===digits(t)?f.rta:null;
  const ground=f.flightPhase?.onGround;
  rows[0]=pair('RTA WPT',w||(!draft&&s.routeActivated?'------':''),w?'RTA':'',rtaTime(t));
  rows[5]=wholeLabel(pair('','<LIMITS','',showPrior?'PRIOR RTA>':''),'-'.repeat(24));
  if(w){
   const err=r?.errorSec,message=r?.status==='ON TIME'?'ON TIME':finite(err)?(err<0?'EARLY':'LATE')+' '+pad(Math.floor(Math.min(3599,Math.abs(Math.round(err)))/60))+':'+pad(Math.min(3599,Math.abs(Math.round(err)))%60):'';
   const sp=rtaSpeed(r);
   rows[1]=pair(ground===false?'RTA SPD':'',ground===false?sp:'','TIME ERROR',message);
   rows[2]=pair(ground===true?'RECMD T/O':ground===false?'SPD REST':'',ground===true?utc(r?.recommendedTakeoffMs,true):ground===false?text(r?.speedRestriction):'','GMT',utc(f.clockUtcMs,true));
   const dtg=r?.distanceNm??rec?.distanceNm;
   rows[3]=wholeLabel(pair('DIST',finite(dtg)&&dtg>=0?rnd(dtg)+'NM':'','ETA',utc(r?.etaMs??rec?.etaMs,true)||eta(rec)),('DIST----TO '+w).padEnd(17,' ')+'----ETA');
   if(typeof ground==='boolean')rows[4]=wholeLabel(pair('FIRST',utc(r?.windowFirstMs,true),'LAST',utc(r?.windowLastMs,true)),ground?'FIRST--T/O WINDOW---LAST':'FIRST--RTA WINDOW---LAST');
  }
  return (draft?'MOD ':w?'ACT ':'')+'RTA PROGRESS';
 }
 function view(s,h){
  const number=s.page==='PROG'?1:s.subpage===3?3:2,rows=Array.from({length:6},()=>pair());
  let title=flightTitle(s);if(number===1)one(s,h,rows);else if(number===3)diagnostics(arrival(s),rows);else title=rta(s,h,rows);
  return {title,number,count:3,rows};
 }
 function invoke(s,pages,key,core,h){
  if(key==='EXEC'&&draftRta(s)){
   const w=read(s,'RTA_WPT'),t=read(s,'RTA_TIME');if(w&&!eligible(s,h,w)){core.addMessage(s,'NOT IN FLIGHT PLAN');return true;}
   if(w&&!digits(t)||!w&&t){core.addMessage(s,'INVALID ENTRY');return true;}return false;
  }
  if(s.page==='PERF_LIMITS'&&key==='LSK_R6'){core.choose(s,pages,'PROG2');s.subpage=2;return true;}
  if(s.page!=='PROG'&&s.page!=='PROG2'||!/^LSK_[LR][1-6]$/.test(key))return false;
  if(s.page!=='PROG2'||s.subpage===3){core.addMessage(s,'KEY INACTIVE');return true;}
  const input=String(s.scratch??'').trim(),w=read(s,'RTA_WPT'),p=s.pending;
  const clear=()=>{s.scratch='';s.message='';return true;},get=(value)=>{s.scratch=value||'';return true;};
  if(key==='LSK_L6'){core.choose(s,pages,'PERF_LIMITS');s.subpage=2;return true;}
  if(key==='LSK_R6'&&!w&&!draftRta(s)&&eligible(s,h,s.active?.RTA_PRIOR_WPT)&&digits(s.active?.RTA_PRIOR_TIME)){
   p.RTA_WPT=s.active.RTA_PRIOR_WPT;p.RTA_TIME=s.active.RTA_PRIOR_TIME;return clear();
  }
  if(key==='LSK_L1'){
   if(!input)return get(w);
   if(input==='DELETE'&&(w||draftRta(s))){
    if(s.active.RTA_WPT&&digits(s.active.RTA_TIME)){p.RTA_PRIOR_WPT=s.active.RTA_WPT;p.RTA_PRIOR_TIME=s.active.RTA_TIME;}
    p.RTA_WPT='';p.RTA_TIME='';return clear();
   }
   if(!eligible(s,h,input)){core.addMessage(s,input==='DELETE'?'INVALID DELETE':'NOT IN FLIGHT PLAN');return true;}
   const rec=record(arrival(s),s,input);if(!p.RTA_WPT&&s.active.RTA_WPT&&digits(s.active.RTA_TIME)){p.RTA_PRIOR_WPT=s.active.RTA_WPT;p.RTA_PRIOR_TIME=s.active.RTA_TIME;}p.RTA_WPT=input;p.RTA_TIME=finite(rec?.etaMs)?utc(rec.etaMs,true).replace(/[:Z]/g,''):digits(eta(rec).replace('Z',''))||'';return clear();
  }
  if(key==='LSK_R1'&&w){
   if(!eligible(s,h,w)){core.addMessage(s,'NOT IN FLIGHT PLAN');return true;}
   if(!input)return get(read(s,'RTA_TIME'));
   const t=digits(input);if(!t){core.addMessage(s,'INVALID ENTRY');return true;}p.RTA_TIME=t;return clear();
  }
  core.addMessage(s,'KEY INACTIVE');return true;
 }
 return Object.freeze({view,invoke,digits,rtaSpeed});
});
