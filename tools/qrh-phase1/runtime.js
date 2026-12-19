/* Unified QRH Phase 1. Fictional briefs, owner-based baseline and observable cue only. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;if(root?.document)api.mount(root);})(typeof window==='undefined'?null:window,function(){
 'use strict';
 const ABOUT='QRH_PHASE_1';
 const airports=Object.freeze({OIMM:'31R',OIII:'29L',OISS:'29L',OIFM:'25R'});
 const modules=typeof module==='object'&&module.exports?
   ['./fault-pneumatic.js','./fault-fuel.js','./fault-electrical.js','./fault-pressure.js'].map(x=>require(x)):null;
 const number=(x,lo,hi)=>typeof x==='number'&&Number.isFinite(x)&&x>=lo&&x<=hi;
 function nativeCapability(w,subject){
  const id=typeof subject==='string'?subject:subject?.id;
  if(subject?.state?.nativeCue===false)return {kind:'INSTRUCTOR_ONLY',reason:'No component injection is qualified for this version.'};
  const providers=modules||[w.B737QRHPneumaticFaults,w.B737QRHFuelFaults,w.B737QRHElectricalFaults,w.B737QRHPressureFaultsV1];
  for(const provider of providers){
   if(provider?.supports(id))return provider.capability(w,subject);
  }
  return {kind:'INSTRUCTOR_ONLY',reason:'No qualified live component model is attached to this exercise.'};
 }
 function activateCue(w,subject,launch={}){
  if(isRoom(w))throw Error('این تمرین فقط در کابین محلی قابل اجراست.');
  const cap=nativeCapability(w,subject);
  if(cap.kind!=='NATIVE')return {kind:cap.kind,reason:cap.reason};
  const before=cap.get();
  if(before!==false)throw Error(before===true?'این خطا از قبل فعال است. تمرین را با سیستم سالم شروع کن.':'شرایط سالم قطعه و سیستم‌های وابسته قبل از شروع تأیید نشد.');
  const res=cap.set();
  if(res?.accepted===false)throw Error('سیستم شبیه‌ساز فرمان خرابی را نپذیرفت.');
  launch.onCommitted?.();
  const kind=cap.latent?'NATIVE_ARMED':'NATIVE_CONFIRMED';
  if(cap.get()===true)return {kind};
  if(!cap.waitMs)throw Error('فرمان ارسال شد ولی اثر خرابی تأیید نشد. برای تلاش دوباره کابین تازه باز کن.');
  launch.resume?.();
  return (async()=>{
   const started=Date.now();
   do{
    await new Promise(resolve=>w.setTimeout(resolve,150));
    if(isRoom(w)||launch.stillValid&&!launch.stillValid())throw Error('وضعیت تمرین هنگام بازخوانی عوض شد.');
    if(cap.get()===true)return {kind};
   }while(Date.now()-started<cap.waitMs);
   throw Error('فرمان ارسال شد ولی اثر فیزیکی در زمان انتظار تأیید نشد. برای تلاش دوباره کابین تازه باز کن.');
  })();
 }
 function isRoom(w){return new URLSearchParams(w.location?.search||'').has('crewRoom')||/^#room=/.test(w.location?.hash||'');}
 function plan(item){
  const s=item?.state||{},origin=s.origin;
  const phase=String(item?.phase||'').toUpperCase();
  if(s.requiresManualQualification===true)return {kind:'INSTRUCTOR_ONLY',reason:'این وضعیت به تنظیم و تأیید جداگانهٔ مربی نیاز دارد.'};
  if(!Object.hasOwn(airports,origin))return {kind:'INSTRUCTOR_ONLY',reason:'این فرودگاه در بارگذار فعلی موقعیت اولیه تأیید نشده است.'};
  const airport=origin,runway=/^(?:0[1-9]|[12][0-9]|3[0-6])[LRC]?$/.test(s.runway||'')?s.runway:airports[origin];
  // Auto-loading a different start than the brief is worse than requiring setup.
  const gate={airport,runway},configured=item?.startKind||s.startKind;
  if(configured==='COLD_DARK'&&s.airborne===false&&s.engines==='BOTH_OFF'&&s.apu==='OFF')return {kind:'GROUND',config:{...gate,preset:'COLD_DARK'}};
  if(configured==='READY_FOR_START'&&s.airborne===false&&s.engines==='BOTH_OFF'&&s.apu==='RUNNING'&&Number(s.flaps)===0)return {kind:'GROUND',config:{...gate,preset:'READY_FOR_START'}};
  if(configured==='READY_FOR_TAKEOFF'&&s.airborne===false&&s.engines==='BOTH_RUNNING'&&s.apu==='OFF'&&s.autothrottle==='ARMED'&&Number(s.flaps)===5)return {kind:'GROUND',config:{...gate,preset:'READY_FOR_TAKEOFF'}};
  const v=s.vsFpm==null?0:s.vsFpm;
  const vertical=phase==='CLIMB'?number(v,200,3000):phase==='DESCENT'?number(v,-3000,-200):v===0;
  const mcpTargetFt=v===0?s.altitudeFt:s.mcpAltitudeFt;
  const selectedAltValid=v===0||number(mcpTargetFt,1000,37000)&&Math.sign(mcpTargetFt-s.altitudeFt)===Math.sign(v)&&Math.abs(mcpTargetFt-s.altitudeFt)>=1000;
  if((['CLEAN_CRUISE','CLEAN_CLIMB','CLEAN_DESCENT'].includes(configured)||(!configured&&['CRUISE','CLIMB','DESCENT'].includes(phase)))&&s.airborne===true&&vertical&&selectedAltValid&&
     s.engines==='BOTH_RUNNING'&&s.apu==='OFF'&&s.autopilot==='CMD'&&s.autothrottle==='ARMED'&&
     number(s.lat,-90,90)&&number(s.lon,-180,180)&&number(s.altitudeFt,5000,37000)&&
     number(s.iasKt,150,350)&&number(s.headingDeg,0,360)&&
     ['UP','RETRACTED'].includes(String(s.gear).toUpperCase())&&Number(s.flaps)===0){
   return {kind:'AIRBORNE',mcpTargetFt,config:{...gate,preset:'MANUAL',airborne:true,holdStart:true,
    lat:s.lat,lon:s.lon,altitudeFt:s.altitudeFt,headingDeg:s.headingDeg,speedKt:s.iasKt,vsFpm:v,...(number(s.massKg,30000,75000)?{massKg:s.massKg}:{})}};
  }
  return {kind:'INSTRUCTOR_ONLY',reason:'آرایش دقیق این مرحله نیاز به تنظیم و تأیید مربی دارد.'};
 }
 const onLoad=x=>x?.state?.startTrigger==='ON_LOAD';
 function validate(data){
  if(!data||typeof data.schema!=='string'||!Array.isArray(data.cases)||data.cases.length!==140)throw Error('کاتالوگ ۱۴۰ تمرین معتبر نیست.');
  const ids=new Set();
  for(const x of data.cases){
   if(!x||!/^qrh06-[a-z0-9-]+$/.test(x.id)||ids.has(x.id)||!x.title||!x.section||!x.chapter||
      typeof x.briefingFa!=='string'||!/[\u0600-\u06ff]/.test(x.briefingFa)||typeof x.cueFa!=='string'||!x.state||data.faultDesignVersion===1&&(!x.failure?.source||!x.failure?.upstream||!x.failure?.downstream||!x.failure?.kind))throw Error('ردیف ناقص در کاتالوگ QRH.');
   ids.add(x.id);
  }
  return data;
 }
 function profileMismatch(w,item){
  const current=w.B737AircraftProfileStore?.get?.(),s=item?.state;
  if(!s||!current)return '';
  const required=/^737-(?:300|400|500)(?:W)?$/i.test(s.aircraft||'')?s.aircraft.toUpperCase():null;
  if(required&&current.aircraftModel?.toUpperCase()!==required)return 'ابتدا مدل هواپیما را مطابق متن سناریو انتخاب کن: '+required+'.';
  if(['CPCS','DCPCS'].includes(s.pressureController)&&current.pressurization!==s.pressureController)
   return 'ابتدا سامانهٔ فشار کابین را مطابق متن سناریو انتخاب کن: '+s.pressureController+'.';
  return '';
 }
 function create(w,{routeOwner=null,requireRoute=false}={}){
  let ready=null,loading=false,used=false;
  async function prepareRoute(item){
   if(!routeOwner?.prepare)throw Error('The CDU route loader is unavailable.');
   return routeOwner.prepare(w,item);
  }
  async function load(item,{cockpitOnly=false,preparedRoute=null}={}){
   if(isRoom(w))throw Error('این مرحله فقط برای کابین محلی است.');
   const p=plan(item);if(p.kind==='INSTRUCTOR_ONLY')throw Error(p.reason);
   const mismatch=profileMismatch(w,item);if(mismatch)throw Error(mismatch);
   const flight=w.B737UnifiedFlightScenarioV1,power=w.B737PoweredGeneralPresetsV1;
   if(loading)throw Error('یک بارگذاری در جریان است.');
   if(!flight?.loadScenario||!flight?.pause||!flight?.getState||!power?.getStatus)throw Error('بارگذار کابین هنوز آماده نیست.');
   if(p.kind==='AIRBORNE'&&!power.applyCruise||p.kind==='GROUND'&&p.config.preset!=='COLD_DARK'&&!power.apply)throw Error('مالک تنظیمات کابین آماده نیست.');
   // No experiment can quietly replace another cockpit flight/failure.
   if(w.document.documentElement.dataset.unifiedWelcome!=='entered')throw Error('ابتدا از صفحهٔ خوش‌آمد وارد کابین محلی شو.');
   if(used)throw Error('این کابین یک رخداد تمرینی تحویل گرفته؛ برای تمرین بعد کابین تازه باز کن.');
   loading=true;ready=null;
   try{
    const routePlan=requireRoute&&!cockpitOnly?(preparedRoute||await prepareRoute(item)):null;
    if(routePlan)routeOwner.assertEmpty?.(w);
    const before=power.getStatus();
    const s=flight.loadScenario(p.config);flight.pause(true);
    if(!s||s.preset!==p.config.preset||s.icao!==p.config.airport||s.airborne!==(p.kind==='AIRBORNE'))throw Error('وضعیت اولیه از شبیه‌ساز تأیید نشد.');
    if(p.kind==='AIRBORNE')power.applyCruise(s,{qrhPhase1:true,verticalSpeedFpm:p.config.vsFpm,targetAltitudeFt:p.mcpTargetFt});
    else if(p.config.preset!=='COLD_DARK')power.apply(s);
    const started=Date.now();
    const cold=p.config.preset==='COLD_DARK';
    for(;;){
     if(isRoom(w)||flight.getState()?.icao!==p.config.airport||flight.getState()?.preset!==p.config.preset)throw Error('بارگذاری تمرین جابه‌جا شد.');
     const st=cold?w.B737ColdDarkGeneralPresetV1?.getStatus?.():power.getStatus();
     if(cold&&st?.settled===true||!cold&&st!==before&&st?.state===p.config.preset&&st?.settled&&st?.coreReady)break;
     if(!cold&&st!==before&&st?.timedOut&&!st?.coreReady||Date.now()-started>35000)throw Error('تأیید وضعیت کابین کامل نشد. هیچ خطایی فعال نشده است.');
     await new Promise(resolve=>w.setTimeout(resolve,200));
    }
    const current=flight.getState();
    if(p.kind==='AIRBORNE'&&(!number(current?.lat,-90,90)||Math.abs(current.lat-p.config.lat)>.04||
     Math.abs(current.lon-p.config.lon)>.04||Math.abs(current.altitudeFt-p.config.altitudeFt)>300||
     Math.abs(current.iasKt-p.config.speedKt)>15||Math.abs(current.vsFpm-p.config.vsFpm)>150))throw Error('بازخوانی موقعیت، ارتفاع یا سرعت با سناریو مطابق نیست.');
    ready={id:item.id,item,airport:p.config.airport,preset:p.config.preset,route:null,routePlan,cockpitOnly};
    if(routePlan&&cold)return {id:ready.id,kind:'BASELINE_COLD'};
    if(routePlan){ready.route=await routeOwner.load(w,item,routePlan);if(!ready.route)throw Error('CDU route was not confirmed. No fault was triggered.');}
    if(onLoad(item)){
     const result=await cue(item);
     return {id:ready.id,route:ready.route,...result};
    }
    return {id:ready.id,kind:'BASELINE_READY',route:ready.route};
   }finally{loading=false;}
  }
  async function loadManualRoute(item,preparedRoute){
   if(used||loading)throw Error('Start a fresh cockpit to load a different exercise route.');
   if(isRoom(w))throw Error('The QRH route loader is local only.');
   const pendingRoute=preparedRoute||ready?.routePlan||await prepareRoute(item);
   const flight=w.B737UnifiedFlightScenarioV1,current=flight?.getState?.();
   if(flight?.getDiagnostics?.()?.active!==true||!current)throw Error('Set up the stated flight phase before loading its CDU route.');
   if((current.icao||current.airport)!==item.state.origin||current.airborne!==item.state.airborne)
    throw Error('Cockpit airport or air/ground state differs from the briefing.');
   if(current.airborne&&(!number(current.altitudeFt,0,42000)||Math.abs(current.altitudeFt-item.state.altitudeFt)>400||
      !number(current.iasKt,0,450)||Math.abs(current.iasKt-item.state.iasKt)>20))
    throw Error('Cockpit altitude or speed differs from the briefing.');
   if(current.airborne&&number(item.state.lat,-90,90)&&number(item.state.lon,-180,180)&&
     (!number(current.lat,-90,90)||!number(current.lon,-180,180)||Math.hypot((current.lat-item.state.lat)*60,(current.lon-item.state.lon)*45)>3))
    throw Error('Cockpit position differs from the stated airborne start.');
   const route=await routeOwner.load(w,item,pendingRoute);
   if(!route)throw Error('CDU route was not confirmed.');
   ready={id:item.id,item,airport:current.icao,preset:current.preset,route,routePlan:pendingRoute,cockpitOnly:false};
   return route;
  }
  function cue(item,{manualConfirmed=false,cockpitOnly=false}={}){
   if(isRoom(w))throw Error('این مرحله فقط برای کابین محلی است.');
   if(used)throw Error('رخداد این کابین قبلاً تحویل داده شده است.');
   const flight=w.B737UnifiedFlightScenarioV1;
   if(w.document.documentElement.dataset.unifiedWelcome!=='entered'||flight?.getDiagnostics?.()?.active!==true)
    throw Error('کابین محلی و وضعیت تمرین هنوز آماده نیستند.');
   if(ready?.id===item.id&&(flight.getState()?.icao!==ready.airport||flight.getState()?.preset!==ready.preset))ready=null;
   if(ready?.item!==item&&!manualConfirmed)throw Error('ابتدا وضعیت اولیه را بارگذاری یا دستی تأیید کن.');
   if(requireRoute&&!cockpitOnly&&!(ready?.item===item&&ready.cockpitOnly)){
    if(ready?.item!==item||!ready.route)throw Error('Load and verify the CDU route before starting this exercise.');
    if(routeOwner.confirm&&!routeOwner.confirm(w,item,ready.route))throw Error('The active CDU route no longer matches the briefing.');
   }
   const expected=flight.getState();
   let resumed=false;
   const resume=()=>{if(!resumed){resumed=true;flight.pause(false);}};
   const out=activateCue(w,item,{onCommitted:()=>{used=true;},resume,stillValid:()=>{
    const now=flight.getState();return flight.getDiagnostics?.()?.active===true&&now?.icao===expected?.icao&&now?.preset===expected?.preset;
   }});
   const finish=result=>{
    if(result.kind==='NATIVE_CONFIRMED'||result.kind==='NATIVE_ARMED'){used=true;resume();}
    else if(result.kind==='INSTRUCTOR_ONLY')used=true;
    return result;
   };
   return typeof out?.then==='function'?out.then(finish):finish(out);
  }
  return {load,loadManualRoute,cue,route:id=>ready?.id===id?ready.route:null,prepared:id=>!!id&&ready?.id===id,hasPrepared:()=>!!ready,busy:()=>loading,used:()=>used};
 }
 const RPL_KEY='unified.qrh.rpl.v1';
 const rplTypes=Object.freeze({B733:'737-300',B734:'737-400',B735:'737-500'});
 const lockedCruise=new Set(['qrh06-emergency-descent','qrh06-passenger-oxygen-on','qrh06-cabin-altitude-warning-or-rapid-depressurization']);
 function validateRpl(bank){
  const validDate=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x);
  const airport=x=>typeof x==='string'&&/^O[A-Z]{3}$/.test(x);
  const nav=x=>typeof x==='string'&&/^[A-Z0-9]{2,5}$/.test(x);
  const airway=x=>typeof x==='string'&&/^(?:[A-Z]\d{1,3}|DCT)$/.test(x);
  const speed=x=>typeof x==='string'&&/^N\d{4}$/.test(x)&&number(+x.slice(1),200,550);
  const level=x=>typeof x==='string'&&/^F\d{3}$/.test(x)&&number(+x.slice(1),50,370);
  const proc=x=>typeof x==='string'&&/^[A-Z0-9]{3,8}$/.test(x);
  const validPoint=x=>Array.isArray(x)&&x.length===2&&number(x[0],20,45)&&number(x[1],40,70);
  const samePoint=(a,b)=>Math.abs(a[0]-b[0])<.015&&Math.abs(a[1]-b[1])<.015;
  if(bank?.schema!=='unified-qrh-rpl-v1'||!Array.isArray(bank.rows)||!bank.rows.length||bank.rows.length>500||
   !/^[A-Za-z0-9 .-]{1,24}$/.test(bank.source?.serial||'')||!validDate(bank.source?.validFrom)||!validDate(bank.source?.validUntil))
   throw Error('Invalid RPL bank.');
  const ids=new Set();
  for(const r of bank.rows){
   const toks=typeof r?.route==='string'?r.route.split(' '):[];
   if(!r||!/^RPL[A-Z0-9-]{1,34}$/.test(r.id)||ids.has(r.id)||!Number.isInteger(r.pdfPage)||r.pdfPage<2||
    !Number.isInteger(r.tableRow)||r.tableRow<1||!/^SHI\d{4}$/.test(r.callsign)||!Object.hasOwn(rplTypes,r.aircraft)||
    !airport(r.origin)||!airport(r.destination)||r.origin===r.destination||!speed(r.speed)||!level(r.level)||!proc(r.sid)||!proc(r.star)||
    !Array.isArray(r.segments)||!r.segments.length||r.segments.length>20||toks.length!==r.segments.length*2+1||
    !Array.isArray(r.legs)||r.legs.length>120)throw Error('Invalid flight row.');
   ids.add(r.id);
   let v=r.speed,f=r.level,offset=0;
   for(let j=0;j<r.segments.length;j++){
    const s=r.segments[j],parts=toks[2*j].split('/'),exit=toks[2*j+2].split('/')[0];
    if(parts.length>2||parts[1]&&!/^(N\d{4})(F\d{3})$/.test(parts[1]))throw Error('Invalid RPL step.');
    if(parts[1]){v=parts[1].slice(0,5);f=parts[1].slice(5);}
    if(!s||!nav(s.entry)||!nav(s.exit)||!airway(s.airway)||s.entry!==parts[0]||s.exit!==exit||s.airway!==toks[2*j+1]||
      !speed(s.speed)||!level(s.level)||s.speed!==v||s.level!==f)throw Error('Invalid RPL segment.');
    if(!r.legs.length)continue;
    let curr=s.entry;
    do{
     const l=r.legs[offset],prev=r.legs[offset-1];
     if(!l||l.from!==curr||!nav(l.to)||l.to===l.from||l.airway!==s.airway||l.speed!==v||l.level!==f||
      !validPoint(l.a)||!validPoint(l.b)||samePoint(l.a,l.b)||prev&&!samePoint(prev.b,l.a))throw Error('Invalid route geometry.');
     curr=l.to;offset++;
    }while(curr!==s.exit);
   }
   if(offset!==r.legs.length)throw Error('Unused RPL geometry.');
  }
  return bank;
 }
 function casForTas(tas,feet){
  const theta=1-0.00000687535*feet,delta=theta**5.2561;
  const mach=tas/(661.479*Math.sqrt(theta));
  const qc=delta*((1+.2*mach*mach)**3.5-1);
  return Math.round(661.479*Math.sqrt(5*((1+qc)**(2/7)-1)));
 }
 const rad=Math.PI/180;
 function midpoint(a,b){
  const p1=a[0]*rad,p2=b[0]*rad,d=(b[1]-a[1])*rad;
  const x=Math.cos(p2)*Math.cos(d),y=Math.cos(p2)*Math.sin(d);
  return [Math.atan2(Math.sin(p1)+Math.sin(p2),Math.hypot(Math.cos(p1)+x,y))/rad,a[1]+Math.atan2(y,Math.cos(p1)+x)/rad];
 }
 function track(a,b){
  const p1=a[0]*rad,p2=b[0]*rad,d=(b[1]-a[1])*rad;
  return (Math.atan2(Math.sin(d)*Math.cos(p2),Math.cos(p1)*Math.sin(p2)-Math.sin(p1)*Math.cos(p2)*Math.cos(d))/rad+360)%360;
 }
 function rplCandidates(item,bank){
  if(!item||!bank)return [];
  const s=item.state,base=plan(item);
  const relocate=item.phase==='CRUISE'&&base.kind==='AIRBORNE'&&s.positionKind==='ENROUTE'&&s.windKt===0&&
   s.weather==='CLEAR_BASELINE'&&!lockedCruise.has(item.id);
  const sameGround=s.airborne===false;
  const unique=new Set(),out=[];
  for(const r of bank.rows){
   if(rplTypes[r.aircraft]!==s.aircraft?.replace(/W$/,'')||!relocate&&(r.origin!==s.origin||!sameGround&&r.destination!==s.destination))continue;
   if(relocate&&(!r.legs.length||!Object.hasOwn(airports,r.origin)))continue;
   const legs=r.legs.filter((l,i)=>i>0&&i<r.legs.length-1&&+l.level.slice(1)>=280&&+l.level.slice(1)<=350&&
    number(casForTas(+l.speed.slice(1),+l.level.slice(1)*100),220,320));
   if(relocate&&!legs.length)continue;
   const dedup=[r.callsign,r.aircraft,r.origin,r.destination,r.sid,r.route,r.star,r.speed,r.level].join('|');
   if(unique.has(dedup))continue;unique.add(dedup);out.push({r,legs,relocate});
  }
  return out;
 }
 function assignRpl(item,pool,rng=Math.random,previous){
  const other=pool.filter(x=>x.r.id!==previous);
  const draw=a=>a[Math.min(a.length-1,Math.floor(rng()*a.length))];
  const choice=draw(other.length?other:pool);if(!choice)return item;
  const {r,legs,relocate}=choice,s={...item.state};
  if(relocate){
   const l=draw(legs),a=midpoint(l.a,l.b),altitudeFt=+l.level.slice(1)*100;
   Object.assign(s,{lat:a[0],lon:a[1],headingDeg:track(a,l.b),altitudeFt,mcpAltitudeFt:altitudeFt,iasKt:casForTas(+l.speed.slice(1),altitudeFt),
    fromFix:l.from,toFix:l.to,airway:l.airway,origin:r.origin,airport:r.origin,runway:airports[r.origin]});
  }
  Object.assign(s,{callsign:r.callsign, destination:r.destination, routePlan:r.segments});
  return {...item,state:s,rpl:{row:r,relocate,activeLeg:relocate?legs.find(l=>l.from===s.fromFix&&l.to===s.toFix&&l.airway===s.airway):null},briefingFa:`پرواز تمرینی ${r.callsign} از ${r.origin} به ${r.destination}. ${relocate?`در کروز، روی ${s.airway} بین ${s.fromFix} و ${s.toFix} هستید. `:''}شما PF هستید و مربی نقش PM یا منبع گزارش را دارد. ${item.cueFa} اولین واکنش شما چیست؟`};
 }
 function trainingIdentity(item){
  if(!item||item.rpl)return item;
  const old=String(item.state?.callsign||''),match=/^SHI\s*(\d{4})$/.exec(old);
  if(!match)return item;
  const callsign='SIM'+match[1];
  return {...item,state:{...item.state,callsign},briefingFa:String(item.briefingFa).replaceAll(old,callsign)};
 }
 async function enterThroughWelcome(w,{timeoutMs=65000}={}){
  const d=w.document,stage=d.documentElement.dataset;
  if(stage.unifiedWelcome==='entered')return;
  if(stage.unifiedWelcome!=='active'||isRoom(w))throw Error('QRH exercise entry is available in the local cockpit only.');
  const start=d.getElementById('unifiedWelcomeStart'),normal=d.querySelector('#unifiedWelcomeScenarios input[name="welcomeScenario"][value="NONE"]');
  if(!start||start.hidden||!normal)throw Error('The welcome screen is still preparing its flight controls.');
  const invalid=[...(d.getElementById('unifiedWelcomeFlight')?.querySelectorAll('input, select')||[])]
   .find(el=>!el.closest('[hidden]')&&!el.checkValidity());
  if(invalid)throw Error('Check the invalid value under Flight Phase on the welcome screen.');
  // A QRH selection supersedes any other welcome failure preset. The
  // existing START owner still runs its own panel, audio and readiness gates.
  if(!normal.checked)normal.click();
  const error=d.getElementById('unifiedWelcomeError');
  if(start.disabled)throw Error('The welcome screen is already starting a flight or is not ready.');
  start.click();
  const begun=Date.now();
  while(stage.unifiedWelcome!=='entered'){
   if(isRoom(w))throw Error('The local exercise was not started because a crew session opened.');
   if(error&&!error.hidden&&error.textContent)throw Error('Could not enter the cockpit: '+error.textContent);
   if(Date.now()-begun>=timeoutMs)throw Error('Cockpit entry has not finished. No QRH failure was triggered.');
   await new Promise(resolve=>w.setTimeout(resolve,125));
  }
 }
 function mount(w){
  const d=w.document,begin=()=>{
   const owner=d.querySelector('#flightScenarioDialog');
   if(!owner||d.getElementById('qrhPhase1Open'))return;
   const node=(tag,host,text)=>{const a=d.createElement(tag);if(text!=null)a.textContent=text;host.append(a);return a;};
   const open=node('button',owner,'QRH TRAINER · STEP 1');open.id='qrhPhase1Open';open.type='button';
   const q=node('dialog',d.body);q.id='qrhPhase1Dialog';q.dir='rtl';q.lang='fa';q.setAttribute('aria-labelledby','qrhPhase1Heading');
   const top=node('header',q);node('h2',top,'سناریوی QRH · مرحلهٔ ۱').id='qrhPhase1Heading';
   const close=node('button',top,'بستن');close.type='button';close.onclick=()=>q.close();
   node('p',q,'تمرین شبیه‌ساز؛ نه برای پرواز واقعی. این مرحله فقط شامل داستان، وضعیت اولیه و نشانهٔ شروع است.');
   const search=node('input',q);search.type='search';search.placeholder='عنوان، فصل یا شمارهٔ QRH';
   const select=node('select',q);select.setAttribute('aria-label','تمرین QRH');
   const title=node('h3',q),story=node('p',q),state=node('dl',q),route=node('p',q),cap=node('p',q);
   route.dir='auto';
   const briefing=node('section',q);briefing.id='qrhFullBriefing';briefing.lang='en';briefing.dir='ltr';
   q.insertBefore(briefing,title);
   node('h3',briefing,'Flight briefing');
   const briefFlight=node('p',briefing),briefRoute=node('p',briefing),briefProcedures=node('dl',briefing),briefReadback=node('p',briefing);
   briefReadback.setAttribute('aria-live','polite');
   const briefStory=node('p',briefing);briefStory.lang='fa';briefStory.dir='rtl';
   const briefEvent=node('p',briefing);
   node('h4',briefing,'What to practise');
   const briefTasks=node('ol',briefing),briefGoal=node('p',briefing),briefRef=node('p',briefing);
   const setup=node('details',q);setup.lang='en';setup.dir='ltr';
   q.insertBefore(setup,state);node('summary',setup,'Cockpit starting values');setup.append(state);

   const failure=node('details',q);failure.dir='ltr';failure.lang='en';
   node('summary',failure,'Failure model · component and effects');
   const faultState=node('p',failure),faultDesign=node('dl',failure),faultMechanism=node('p',failure),faultLimits=node('p',failure);

   const rplTools=node('details',q);rplTools.dir='ltr';rplTools.lang='en';
   node('summary',rplTools,'RPL · local flight bank');
   node('p',rplTools,'Historical training reference. Import your bank once per browser. The file stays in this browser.');
   const input=node('input',rplTools);input.type='file';input.accept='.json,application/json';input.setAttribute('aria-label','Import local RPL bank');
   const reroll=node('button',rplTools,'Randomize flight');reroll.type='button';
   const clear=node('button',rplTools,'Remove local bank');clear.type='button';
   const source=node('p',rplTools);source.setAttribute('aria-live','polite');
   const planDetail=node('p',rplTools);const rplError=node('p',rplTools);rplError.setAttribute('role','status');
   const action=node('div',q);action.className='qrh1-actions';
   const load=node('button',action,'بارگذاری وضعیت کابین');load.type='button';
   const manual=node('button',action,'وضعیت را دستی تنظیم کردم');manual.type='button';
   const cue=node('button',action,'Start exercise');cue.type='button';
   const fallback=node('details',q);fallback.lang='en';fallback.dir='ltr';
   node('summary',fallback,'Instructor mode without CDU route');
   node('p',fallback,'Only use this if you intend to run a systems exercise without a loaded CDU flight plan.');
   const localOnly=node('button',fallback,'Load cockpit only');localOnly.type='button';
   const status=node('p',q);status.setAttribute('role','status');
   const routeOwner=w.B737QRHBriefingRouteV1,lesson=w.B737QRHBriefingV1;
   const api=create(w,{routeOwner,requireRoute:true});let cases=[],baseItem=null,selected=null,manualConfirmed=false,pending=false,bank=null;
   let inspectedItem=null,preparedRoute=null,routeInfo=null,routeMessage='';const choices=new Map();
   function inspectRoute(x){
    inspectedItem=x;preparedRoute=null;routeInfo=null;routeMessage=x?'Checking AIRAC data…':'';
    if(!x)return;
    if(!routeOwner?.prepare){routeMessage='CDU route loader unavailable.';return;}
    Promise.resolve().then(()=>routeOwner.prepare(w,x)).then(result=>{
     if(inspectedItem!==x)return;
     preparedRoute=result;routeMessage='Validated plan; not yet loaded in the CDU.';refresh();
    },error=>{if(inspectedItem!==x)return;routeMessage=String(error?.message||'No qualified CDU route.');refresh();});
   }
   try{const saved=w.localStorage.getItem(RPL_KEY);if(saved)bank=validateRpl(JSON.parse(saved));}catch(_){}
   function choose(base,again=false){
    const previous=again?selected?.rpl?.row.id:null;
    baseItem=base;selected=!again&&choices.has(base?.id)?choices.get(base.id):trainingIdentity(assignRpl(base,rplCandidates(base,bank),Math.random,previous));if(base)choices.set(base.id,selected);if(inspectedItem!==selected)inspectRoute(selected);
   }
   input.onchange=async()=>{
    const f=input.files?.[0];if(!f)return;
    try{
     if(f.size>1500000)throw Error('RPL file too large.');
     const parsed=validateRpl(JSON.parse(await f.text()));
     if(pending||api.used()||api.hasPrepared())throw Error('Start a fresh cockpit to change a loaded flight.');
     bank=parsed;choices.clear();let note='';
     try{w.localStorage.setItem(RPL_KEY,JSON.stringify(bank));}catch(_){note='Imported for this session only.';}
     choose(baseItem);refresh(true);rplError.textContent=note;
    }catch(e){rplError.textContent=e.message;}finally{input.value='';}
   };
   reroll.onclick=()=>{if(reroll.disabled)return;choose(baseItem,true);refresh(true);};
   clear.onclick=()=>{if(clear.disabled)return;bank=null;choices.clear();try{w.localStorage.removeItem(RPL_KEY);}catch(_){}choose(baseItem);refresh(true);};
   const fields={callsign:'شمارهٔ پرواز (تمرینی)',origin:'مبدأ',destination:'مقصد',fromFix:'نقطهٔ پشت سر',toFix:'نقطهٔ بعدی',altitudeFt:'ارتفاع (ft)',iasKt:'سرعت (KIAS)',headingDeg:'هدینگ',vsFpm:'سرعت عمودی (ft/min)',gear:'ارابهٔ فرود',flaps:'فلپ',apu:'APU',engines:'موتورها',autopilot:'اتوپایلوت',aircraft:'مدل هواپیما',pressureController:'سامانهٔ فشار کابین',mcpAltitudeFt:'ارتفاع انتخابی MCP (ft)',trainingRole:'نقش خدمه',otherRole:'نقش مربی'};
   function refresh(reset=false){
    if(reset){manualConfirmed=false;status.textContent='';}
    const x=selected,p=plan(x),n=nativeCapability(w,x),mismatch=profileMismatch(w,x);
    const pool=rplCandidates(baseItem,bank),r=x?.rpl?.row,locked=pending||api.used()||api.hasPrepared();
    select.disabled=pending;search.disabled=pending;input.disabled=locked;clear.disabled=locked||!bank;reroll.disabled=locked||pool.length<2;
    source.textContent=bank?`RPL ${bank.source.serial} · ${bank.source.validFrom} to ${bank.source.validUntil} · ${bank.rows.length} rows`:'No local RPL bank imported.';
    planDetail.textContent=r?`${r.callsign} · ${r.origin} → ${r.destination} · ${r.sid} / ${r.route} / ${r.star} · Initial filed ${r.speed} TAS / ${r.level} · PDF p.${r.pdfPage}, row ${r.tableRow}. ${x.rpl.relocate?`Active leg ${x.rpl.activeLeg.from} → ${x.rpl.activeLeg.to}: ${x.rpl.activeLeg.speed} TAS / ${x.rpl.activeLeg.level}. KIAS uses ISA conversion.`:'Filed context only; the exercise keeps its own cockpit start.'}`:bank&&x?'No matching RPL flight for this exercise. Original scenario retained.':'';
    const bl=lesson?.build(x),qRoute=routeInfo||preparedRoute;
    briefing.hidden=!bl;
    title.textContent=x?x.section+' · '+x.title:'تمرین مطابق جستجو نیست';title.dir='ltr';
    q.insertBefore(title,briefing);story.hidden=true;route.hidden=true;
    briefFlight.textContent=bl?.narrative||'';
    briefRoute.textContent=bl?.route?'Enroute: '+bl.route:'Enroute: not available in the briefing.';
    briefReadback.textContent=routeMessage;
    briefStory.textContent=bl?.story||'';
    briefEvent.textContent=bl?'Trigger: '+bl.event+'.':'';
    briefTasks.replaceChildren(...(bl?.tasks||[]).map(t=>{const el=d.createElement('li');el.textContent=t;return el;}));
    briefGoal.textContent=bl?'Success looks like: '+bl.outcome:'';
    briefRef.textContent=bl?.reference||'';
    briefProcedures.replaceChildren();
    function proc(x){return typeof x==='string'?x:x?.ident||x?.name||null;}
    for(const [k,v] of [['SID',proc(qRoute?.sid)||(bl?.filedSid?bl.filedSid+' (filed, not verified)':'Not verified')],
      ['STAR',proc(qRoute?.star)||(bl?.filedStar?bl.filedStar+' (filed, not verified)':'Not verified')],['Approach',proc(qRoute?.approach||qRoute?.app)||'Not verified']]){
      node('dt',briefProcedures,k);node('dd',briefProcedures,v);
    }
    const warnings=qRoute?.warnings;
    if(bl&&Array.isArray(warnings)&&warnings.length)briefReadback.textContent+=' '+warnings.filter(s=>typeof s==='string').join(' ');
    state.replaceChildren();
    for(const [k,v] of Object.entries(fields)){
     if(x?.state?.[k]==null)continue;node('dt',state,v);node('dd',state,String(x.state[k])).dir='auto';
    }
    route.textContent=Array.isArray(x?.state?.routePlan)&&x.state.routePlan.length?'مسیر تمرینی: '+x.state.routePlan.map(j=>j.entry+' '+j.airway+' '+j.exit).join(' · '):'';
    cap.textContent=x?(p.kind==='INSTRUCTOR_ONLY'?'شروع دستی: '+p.reason:'وضعیت اولیه از مالک واقعی کابین خوانده می‌شود. بارگذاری مسیر CDU جداگانه بازخوانی می‌شود.')+
     (x.state.groundReferenceOnly?' جایگاه دقیق زمینی از روی مرجع باند تأیید نمی‌شود.':'')+
     ' '+(n.kind==='NATIVE'?'مسیر تزریق در دسترس است؛ فعال شدن فقط پس از بازخوانی تأیید می‌شود.':n.reason):'';
    if(mismatch)cap.textContent+=' '+mismatch;
    failure.hidden=!x?.failure;
    faultDesign.replaceChildren();
    faultState.textContent=n.kind==='NATIVE'?(n.latent?'Component modeled · visible after crew actuation':'Component modeled · downstream state verified at activation'):
      n.kind==='INSTRUCTOR_ONLY'?'Design only · no live injection':n.kind==='OWNER_NOT_READY'?'Modeled owner not ready':n.reason;
    for(const [label,value] of [['Scenario type',x?.failure?.kind],['Where it starts',x?.failure?.source],
      ['Inputs and controlling systems',x?.failure?.upstream],['Affected systems and expected effects',x?.failure?.downstream]]){
     if(value){node('dt',faultDesign,label);node('dd',faultDesign,value);}
    }
    faultMechanism.textContent=typeof n.describe==='string'?n.describe:
     [n.describe?.mechanism,n.describe?.effects].flat().filter(Boolean).join(' ');
    faultLimits.textContent=[n.describe?.limits,n.kind==='INSTRUCTOR_ONLY'?n.reason:null].flat().filter(Boolean).join(' ');

    load.textContent='Load briefing flight';
    manual.textContent='Load CDU route after manual setup';
    load.disabled=pending||!x||!!mismatch||p.kind==='INSTRUCTOR_ONLY'||api.used()||isRoom(w);
    manual.disabled=pending||!x||!!mismatch||api.used()||isRoom(w)||d.documentElement.dataset.unifiedWelcome!=='entered';
    localOnly.disabled=load.disabled;
    cue.disabled=pending||!x||!api.route(x.id)||api.used()||isRoom(w);
   }
   function filter(){
    const term=search.value.trim().toLocaleLowerCase(),found=cases.filter(x=>(x.title+' '+x.section+' '+x.chapter).toLocaleLowerCase().includes(term));
    select.replaceChildren();
    for(const x of found)node('option',select,x.section+' · '+x.title).value=x.id;
    const next=found.find(x=>x.id===baseItem?.id)||found[0];if(next!==baseItem)choose(next);if(selected)select.value=selected.id;refresh(true);
   }
   search.oninput=filter;select.onchange=()=>{choose(cases.find(x=>x.id===select.value));refresh(true);};
   function showCue(result,x){
    const live=result.kind==='NATIVE_CONFIRMED'||result.kind==='NATIVE_ARMED';
    status.textContent=result.kind==='NATIVE_ARMED'?'Component fault armed; response appears when the crew operates the affected component.':
      result.kind==='NATIVE_CONFIRMED'?'Component fault and downstream effects verified.':
      result.kind==='INSTRUCTOR_ONLY'?'Instructor cue only; no system fault was injected. '+x.cueFa:result.reason;
    refresh();if(live&&onLoad(x)){q.close();if(owner.open)owner.close();}
   }
   function showRoute(x,value){routeInfo=value;routeMessage=value?'Active CDU route verified: '+x.state.callsign+' · '+x.state.origin+' → '+x.state.destination+'.':routeMessage;}
   async function loadBrief(cockpitOnly=false){
    if(!selected||pending)return;const x=selected;manualConfirmed=false;pending=true;refresh();status.textContent='Checking cockpit and CDU readiness…';
    try{
     let route=preparedRoute;
     if(d.documentElement.dataset.unifiedWelcome==='active'){
      w.B737NonPropulsionAudioV1?.unlock?.();
      if(!cockpitOnly&&!route)route=await routeOwner.prepare(w,x);
      if(!cockpitOnly)routeOwner.assertEmpty?.(w);
      status.textContent='Opening the cockpit for the selected QRH flight…';
      await enterThroughWelcome(w);
     }
     status.textContent='Setting the scenario and checking the CDU…';
     const result=await api.load(x,{cockpitOnly,preparedRoute:route});
     if(result.route)showRoute(x,result.route);
     if(result.kind==='BASELINE_COLD')status.textContent='Cold & Dark is loaded. Power the CDU, then use Load CDU route after manual setup; the event has not started.';
     else if(result.kind==='BASELINE_READY')status.textContent=cockpitOnly?'Cockpit loaded without a CDU route.':'Cockpit and CDU route verified. Start the exercise when ready.';
     else showCue(result,x);
    }catch(e){status.textContent=e.message;}finally{pending=false;refresh();}
   }
   load.onclick=()=>loadBrief(false);localOnly.onclick=()=>loadBrief(true);
   async function runCue(x){
    pending=true;refresh();try{showCue(await api.cue(x,{manualConfirmed}),x);}catch(e){status.textContent=e.message;}
    finally{pending=false;refresh();}
   }
   manual.onclick=async()=>{
    if(!selected)return;const x=selected;pending=true;refresh();status.textContent='Checking the manually configured cockpit and CDU…';
    try{showRoute(x,await api.loadManualRoute(x,preparedRoute));manualConfirmed=true;status.textContent='Cockpit and CDU route verified. Start the exercise when ready.';}
    catch(e){status.textContent=e.message;}finally{pending=false;refresh();}
   };
   cue.onclick=()=>{if(selected)runCue(selected);};
   const openBriefing=async()=>{if(!q.open)q.showModal();if(cases.length||pending)return;
    pending=true;refresh();status.textContent='در حال دریافت فهرست تمرین‌ها…';
    try{const url=new URL('./qrh-phase1-catalog.json',d.baseURI);const catalogRev=d.querySelector('script[data-qrh-phase1]')?.dataset.qrhPhase1;if(catalogRev)url.searchParams.set('ghRelease',catalogRev);
     const r=await w.fetch(url,{credentials:'same-origin'});if(!r.ok)throw Error('دریافت فهرست تمرین‌ها ممکن نبود.');
     cases=validate(await r.json()).cases;filter();}
    catch(e){status.textContent=e.message;}finally{pending=false;refresh();}};
   open.onclick=openBriefing;
   w.addEventListener('b737:qrh-welcome-open',()=>{if(d.documentElement.dataset.unifiedWelcome==='active')void openBriefing();});
   w.addEventListener('b737:aircraft-profile-change',()=>{if(q.open)refresh();});
   w.B737QRHPhase1V1=Object.freeze({getCases:()=>cases.slice(),getCapability:id=>nativeCapability(w,cases.find(x=>x.id===id)||id).kind,plan});
  };
  if(d.readyState==='loading')d.addEventListener('DOMContentLoaded',begin,{once:true});else begin();
 }
 return Object.freeze({ABOUT,plan,validate,create,activateCue,nativeCapability,mount,onLoad,profileMismatch,enterThroughWelcome,trainingIdentity,validateRpl,assignRpl,rplCandidates,casForTas});
});
