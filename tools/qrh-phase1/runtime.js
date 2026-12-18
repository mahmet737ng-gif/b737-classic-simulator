/* Unified QRH Phase 1. Fictional briefs, owner-based baseline and observable cue only. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;if(root?.document)api.mount(root);})(typeof window==='undefined'?null:window,function(){
 'use strict';
 const ABOUT='QRH_PHASE_1';
 const airports=Object.freeze({OIMM:'31R',OIII:'29L',OISS:'29L',OIFM:'25R'});
 const pneu=(key,output,family)=>({owner:'pneumatic',command:{type:'SENSOR',key,value:true},read:output,family});
 const fire=(command,read)=>({owner:'fire',command,read});
 const fuel=(command,read)=>({owner:'fuel',command,read});
 const specs=Object.freeze({
  'qrh06-bleed-trip-off':pneu('bleed1Overlimit',s=>s?.lamps?.bleedTrip1),
  'qrh06-pack-trip-off-300-500':pneu('packLOverheat',s=>s?.lamps?.packTripL,'300/500'),
  'qrh06-pack-737-400':pneu('packLOverheat',s=>s?.lamps?.packTripL,'400'),
  'qrh06-duct-overheat':pneu('ductLOverheat',s=>s?.lamps?.ductOverheatL,'300/500'),
  'qrh06-wing-body-overheat-300-500':pneu('wingBodyLLeakDetected',s=>s?.lamps?.wingBodyOverheatL,'300/500'),
  'qrh06-wing-body-overheat-737-400':pneu('wingBodyLLeakDetected',s=>s?.lamps?.wingBodyOverheatL,'400'),
  'qrh06-zone-temp-737-400':pneu('zoneFwdOverheat',s=>s?.zoneTemp400?.FWD?.immediate,'400'),
  'qrh06-apu-fire':fire({type:'SET_FIRE',unit:'APU',active:true},s=>s?.apuFire),
  'qrh06-engine-fire-or-engine-severe-damage-or-separation':fire({type:'SET_FIRE',unit:'ENG1',active:true},s=>s?.engineFire?.ENG1),
  'qrh06-engine-fire-on-the-ground':fire({type:'SET_FIRE',unit:'ENG1',active:true},s=>s?.engineFire?.ENG1),
  'qrh06-engine-overheat':fire({type:'SET_OVERHEAT',unit:'ENG1',active:true},s=>s?.engineOverheat?.ENG1),
  'qrh06-apu-detection-inoperative':fire({type:'SET_APU_DETECTOR',healthy:false},s=>typeof s?.apuDetector==='boolean'?!s.apuDetector:undefined),
  'qrh06-wheel-well-fire':fire({type:'SET_WHEEL_FIRE',active:true},s=>s?.wheelWellFire),
  'qrh06-crossfeed-selector-inoperative':fuel({type:'CROSSFEED_FAILURE',active:true},s=>s?.valves?.crossfeed?.failed),
  'qrh06-fuel-pump-low-pressure':fuel({type:'PUMP_FAILURE',id:'fuel.main1FwdPump',active:true},s=>s?.pumps?.['fuel.main1FwdPump']?.failed)
 });
 const number=(x,lo,hi)=>typeof x==='number'&&Number.isFinite(x)&&x>=lo&&x<=hi;
 const familyOf=w=>w.B737AircraftProfileStore?.get?.()?.aircraftFamily==='B737-400'?'400':'300/500';
 function nativeCapability(w,subject){
  const id=typeof subject==='string'?subject:subject?.id;
  if(id==='qrh06-engine-fire-or-engine-severe-damage-or-separation'&&subject?.state?.nativeVariant!=='ENG1_FIRE')
   return {kind:'INSTRUCTOR_ONLY',reason:'اتصال فقط در نسخهٔ مشخصِ آتش‌سوزی موتور ۱ موجود است؛ جدایش یا صدمهٔ شدید خودکار نیست.'};
  if(subject?.state?.nativeCue===false)return {kind:'INSTRUCTOR_ONLY',reason:'مربی نشانهٔ این نسخه را تحویل می‌دهد.'};
  const s=specs[id];if(!s)return {kind:'INSTRUCTOR_ONLY',reason:'اتصال خودکار به سیستم شبیه‌ساز ندارد.'};
  if(s.family&&s.family!==familyOf(w))return {kind:'WRONG_FAMILY',reason:'این رخداد به مدل دیگری از ۷۳۷ کلاسیک تعلق دارد.'};
  const isn=w.B737ISNCockpitV1,fr=w.B737UnifiedFireLights;
  const pair=s.owner==='pneumatic'?[isn,isn?.getPneumaticOutput,isn?.sendPneumatic]:
    s.owner==='fuel'?[isn,isn?.getFuelSystem,isn?.fuelTrainerAction]:[fr,fr?.getState,fr?.dispatch];
  if(typeof pair[1]!=='function'||typeof pair[2]!=='function')return {kind:'OWNER_NOT_READY',reason:'هنوز اتصال به سیستم شبیه‌ساز تأیید نشده است.'};
  const get=()=>s.read(pair[1].call(pair[0]));
  const set=()=>pair[2].call(pair[0],{...s.command,...(s.owner==='fuel'?{instructor:true}:{})});
  return {kind:'NATIVE',get,set};
 }
 function activateCue(w,subject){
  if(isRoom(w))throw Error('این تمرین فقط در کابین محلی قابل اجراست.');
  const cap=nativeCapability(w,subject);
  if(cap.kind!=='NATIVE')return {kind:cap.kind};
  const before=cap.get();
  if(before!==false)throw Error(before===true?'این خطا از قبل فعال است. تمرین را با سیستم سالم شروع کن.':'وضعیت سالم سیستم قبل از رخداد تأیید نشد.');
  const res=cap.set();
  // Never synthesize a cue if the shared owner rejects it.
  if(res?.accepted===false||cap.get()!==true)throw Error('فعال شدن رخداد در سیستم شبیه‌ساز تأیید نشد.');
  return {kind:'NATIVE_CONFIRMED'};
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
      typeof x.briefingFa!=='string'||!/[\u0600-\u06ff]/.test(x.briefingFa)||typeof x.cueFa!=='string'||!x.state)throw Error('ردیف ناقص در کاتالوگ QRH.');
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
 function create(w){
  let ready=null,loading=false,used=false;
  async function load(item){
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
    ready={id:item.id,airport:p.config.airport,preset:p.config.preset};
    if(onLoad(item)){
     const result=cue(item);
     if(result.kind==='NATIVE_CONFIRMED')flight.pause(false);
     return {id:ready.id,...result};
    }
    return {id:ready.id,kind:'BASELINE_READY'};
   }finally{loading=false;}
  }
  function cue(item,{manualConfirmed=false}={}){
   if(isRoom(w))throw Error('این مرحله فقط برای کابین محلی است.');
   if(used)throw Error('رخداد این کابین قبلاً تحویل داده شده است.');
   const flight=w.B737UnifiedFlightScenarioV1;
   if(w.document.documentElement.dataset.unifiedWelcome!=='entered'||flight?.getDiagnostics?.()?.active!==true)
    throw Error('کابین محلی و وضعیت تمرین هنوز آماده نیستند.');
   if(ready?.id===item.id&&(flight.getState()?.icao!==ready.airport||flight.getState()?.preset!==ready.preset))ready=null;
   if(ready?.id!==item.id&&!manualConfirmed)throw Error('ابتدا وضعیت اولیه را بارگذاری یا دستی تأیید کن.');
   // Phrase-only cases expose the instructor cue and leave all systems unchanged.
   const result=activateCue(w,item);
   used=true;return result;
  }
  return {load,cue,prepared:id=>ready?.id===id,busy:()=>loading,used:()=>used};
 }
 function mount(w){
  const d=w.document,begin=()=>{
   const owner=d.querySelector('#flightScenarioDialog');
   if(!owner||d.getElementById('qrhPhase1Open'))return;
   const node=(tag,host,text)=>{const a=d.createElement(tag);if(text!=null)a.textContent=text;host.append(a);return a;};
   const open=node('button',owner,'QRH TRAINER · STEP 1');open.id='qrhPhase1Open';open.type='button';
   const q=node('dialog',d.body);q.id='qrhPhase1Dialog';q.dir='rtl';q.lang='fa';
   const top=node('header',q);node('h2',top,'سناریوی QRH · مرحلهٔ ۱');
   const close=node('button',top,'بستن');close.type='button';close.onclick=()=>q.close();
   node('p',q,'تمرین شبیه‌ساز؛ نه برای پرواز واقعی. این مرحله فقط شامل داستان، وضعیت اولیه و نشانهٔ شروع است.');
   const search=node('input',q);search.type='search';search.placeholder='عنوان، فصل یا شمارهٔ QRH';
   const select=node('select',q);select.setAttribute('aria-label','تمرین QRH');
   const title=node('h3',q),story=node('p',q),state=node('dl',q),route=node('p',q),cap=node('p',q);
   route.dir='auto';
   const action=node('div',q);action.className='qrh1-actions';
   const load=node('button',action,'بارگذاری وضعیت کابین');load.type='button';
   const manual=node('button',action,'وضعیت را دستی تنظیم کردم');manual.type='button';
   const cue=node('button',action,'شروع رخداد / مشاهدهٔ نشانه');cue.type='button';
   const status=node('p',q);status.setAttribute('role','status');
   const api=create(w);let cases=[],selected=null,manualConfirmed=false,pending=false;
   const fields={callsign:'شمارهٔ پرواز (تمرینی)',origin:'مبدأ',destination:'مقصد',fromFix:'نقطهٔ پشت سر',toFix:'نقطهٔ بعدی',altitudeFt:'ارتفاع (ft)',iasKt:'سرعت (KIAS)',headingDeg:'هدینگ',vsFpm:'سرعت عمودی (ft/min)',gear:'ارابهٔ فرود',flaps:'فلپ',apu:'APU',engines:'موتورها',autopilot:'اتوپایلوت',aircraft:'مدل هواپیما',pressureController:'سامانهٔ فشار کابین',mcpAltitudeFt:'ارتفاع انتخابی MCP (ft)',trainingRole:'نقش خدمه',otherRole:'نقش مربی'};
   function refresh(reset=false){
    if(reset){manualConfirmed=false;status.textContent='';}
    const x=selected,p=plan(x),n=nativeCapability(w,x),mismatch=profileMismatch(w,x);
    title.textContent=x?x.section+' · '+x.title:'تمرین مطابق جستجو نیست';title.dir='ltr';
    story.textContent=x?.briefingFa||'';
    state.replaceChildren();
    for(const [k,v] of Object.entries(fields)){
     if(x?.state?.[k]==null)continue;node('dt',state,v);node('dd',state,String(x.state[k])).dir='auto';
    }
    route.textContent=Array.isArray(x?.state?.routePlan)&&x.state.routePlan.length?'مسیر تمرینی: '+x.state.routePlan.map(j=>j.entry+' '+j.airway+' '+j.exit).join(' · '):'';
    cap.textContent=x?(p.kind==='INSTRUCTOR_ONLY'?'شروع دستی: '+p.reason:'وضعیت اولیه از مالک واقعی کابین خوانده می‌شود. مسیر نمایش‌داده‌شده در متن است و خودکار وارد FMC نمی‌شود.')+
     (x.state.groundReferenceOnly?' جایگاه دقیق زمینی از روی مرجع باند تأیید نمی‌شود.':'')+
     ' '+(n.kind==='NATIVE'?'مسیر تزریق در دسترس است؛ فعال شدن فقط پس از بازخوانی تأیید می‌شود.':n.reason):'';
    if(mismatch)cap.textContent+=' '+mismatch;
    load.textContent=onLoad(x)?'بارگذاری کابین و شروع سناریو':'بارگذاری وضعیت کابین';
    manual.textContent=onLoad(x)?'تأیید تنظیم دستی و شروع سناریو':'وضعیت را دستی تنظیم کردم';
    load.disabled=pending||!x||!!mismatch||p.kind==='INSTRUCTOR_ONLY'||api.used()||isRoom(w);
    manual.disabled=pending||!x||api.used()||isRoom(w);
    cue.disabled=pending||!x||(!api.prepared(x.id)&&!manualConfirmed)||api.used()||isRoom(w);
   }
   function filter(){
    const term=search.value.trim().toLocaleLowerCase(),found=cases.filter(x=>(x.title+' '+x.section+' '+x.chapter).toLocaleLowerCase().includes(term));
    select.replaceChildren();
    for(const x of found)node('option',select,x.section+' · '+x.title).value=x.id;
    selected=found.find(x=>x.id===selected?.id)||found[0];if(selected)select.value=selected.id;refresh(true);
   }
   search.oninput=filter;select.onchange=()=>{selected=cases.find(x=>x.id===select.value);refresh(true);};
   function showCue(result,x){status.textContent=(result.kind==='NATIVE_CONFIRMED'?'رخداد در سیستم شبیه‌سازی فعال و بازخوانی شد. ':'نشانهٔ مربی؛ بدون تغییر سیستم کابین. ')+x.cueFa;refresh();if(result.kind==='NATIVE_CONFIRMED'&&onLoad(x)){q.close();if(owner.open)owner.close();}}
   load.onclick=async()=>{if(!selected)return;const x=selected;manualConfirmed=false;pending=true;refresh();status.textContent='در انتظار بازخوانی وضعیت اولیهٔ کابین…';
    try{const result=await api.load(x);if(result.kind==='BASELINE_READY')status.textContent='وضعیت اولیه تأیید شد. کابین مکث دارد؛ رخداد هنوز فعال نشده است.';else showCue(result,x);}
    catch(e){status.textContent=e.message;}finally{pending=false;refresh();}};
   manual.onclick=()=>{manualConfirmed=true;refresh();
    if(onLoad(selected)){try{showCue(api.cue(selected,{manualConfirmed}),selected);}catch(e){status.textContent=e.message;}}
    else status.textContent='وضعیت اولیه با تأیید دستی مربی ثبت شد.';
   };
   cue.onclick=()=>{if(!selected)return;
    try{showCue(api.cue(selected,{manualConfirmed}),selected);}
    catch(e){status.textContent=e.message;}};
   open.onclick=async()=>{if(!q.open)q.showModal();if(cases.length||pending)return;
    pending=true;refresh();status.textContent='در حال دریافت فهرست تمرین‌ها…';
    try{const url=new URL('./qrh-phase1-catalog.json',d.baseURI);const catalogRev=d.querySelector('script[data-qrh-phase1]')?.dataset.qrhPhase1;if(catalogRev)url.searchParams.set('ghRelease',catalogRev);
     const r=await w.fetch(url,{credentials:'same-origin'});if(!r.ok)throw Error('دریافت فهرست تمرین‌ها ممکن نبود.');
     cases=validate(await r.json()).cases;filter();}
    catch(e){status.textContent=e.message;}finally{pending=false;refresh();}};
   w.addEventListener('b737:aircraft-profile-change',()=>{if(q.open)refresh();});
   w.B737QRHPhase1V1=Object.freeze({getCases:()=>cases.slice(),getCapability:id=>nativeCapability(w,cases.find(x=>x.id===id)||id).kind,plan});
  };
  if(d.readyState==='loading')d.addEventListener('DOMContentLoaded',begin,{once:true});else begin();
 }
 return Object.freeze({ABOUT,plan,validate,create,activateCue,nativeCapability,mount,specs,onLoad,profileMismatch});
});
