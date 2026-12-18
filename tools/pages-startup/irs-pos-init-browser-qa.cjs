'use strict';
const assert=require('node:assert/strict');
async function verifyIrsPosEntry(page){
 await page.waitForFunction(()=>window.B737IRSTrainerUnified?.pressISDU&&['CAPT','FO'].every(s=>document.getElementById('cduFrame'+s)?.contentWindow?.B737CDUIRSAdapterV1?.syncEnteredPosition));
 const snapshot=()=>page.evaluate(()=>{
  const t=window.B737IRSTrainerUnified,network=window.B737UnifiedAvionicsNetworkV1,raw=t.getCoreState(),irs=t.getState();
  const cdu=['CAPT','FO'].map(seat=>{
   const w=document.getElementById('cduFrame'+seat).contentWindow,s=w.eval('state');w.updateStage5View();
   const pairs=w.document.querySelectorAll('#fmc-lines .fmc-pairline');
   return {seat,entry:s.irsPositionDisplay,src:s.active.IRS_POS??null,scratch:s.scratch,msg:s.message,headingL:pairs[2]?.querySelector('.fmc-left')?.textContent??null,headingR:pairs[4]?.querySelector('.fmc-left')?.textContent??null,entryGs:pairs[3]?.querySelector('.fmc-right')?.textContent??null,fromL:pairs[3]?.querySelector('.fmc-left')?.textContent??null,fromR:pairs[5]?.querySelector('.fmc-left')?.textContent??null,screen:w.document.querySelector('#fmc-lines')?.textContent};
  });
  return {cdu,units:['L','R'].map((side,i)=>{const u=irs.units[side],signal=network.getSignal(i?'irs.right':'irs.left')?.value;
   return {mode:u.mode,phase:u.phase,pos:u.position,entrySource:raw.units[side].entrySource,init:raw.units[side].initialized,
    signal:signal?{positionValid:signal.positionValid,lat:signal.lat,lon:signal.lon,phase:signal.phase}:null};
  })};
 });
 const setPages=pageName=>page.evaluate(name=>{
  for(const seat of ['CAPT','FO']){const w=document.getElementById('cduFrame'+seat).contentWindow;
   const s=w.eval('state');w.CDU_ENGINE.choose(s,w.CDU_PAGES,name);s.scratch='';w.updateStage5View();}
 },pageName);
 const resetAlign=()=>page.evaluate(()=>{
  const t=window.B737IRSTrainerUnified;t.setPowerMode('BENCH');t.stopMotion();
  for(const s of ['L','R'])t.setMode(s,'OFF');
  for(const s of ['L','R'])t.setMode(s,'ALIGN');
 });
 const invalid=x=>x.units.every(u=>u.mode==='ALIGN'&&!u.pos&&u.signal?.positionValid===false&&u.signal.lat===null&&u.signal.lon===null);
 await resetAlign();
 await page.waitForFunction(()=>['irs.left','irs.right'].every(k=>{const x=window.B737UnifiedAvionicsNetworkV1.getSignal(k)?.value;return x?.mode==='ALIGN'&&x.positionValid===false&&x.lat===null&&x.lon===null;}));
 await setPages('POS_REF');
 const blank=await snapshot();assert.ok(blank.cdu.every(x=>x.fromL==='-----'&&x.fromR==='-----'));
 await setPages('POS_INIT');
 await page.evaluate(()=>window.B737UnifiedFlightLocationV1.choose({lat:36.23,lon:59.64,icao:'OIMM',source:'FLIGHT_PHASE_SELECTION'}));
 const before=await snapshot();assert.ok(invalid(before));assert.ok(before.cdu.every(x=>x.entry==='□□□□'&&x.src===null&&x.screen.includes('□□□□')),JSON.stringify(before));
 await page.evaluate(()=>{
  const w=document.getElementById('cduFrameCAPT').contentWindow;w.B737CDUIRSAdapterV1.handleKey('LSK_R4');
 });
 const noCopy=await snapshot();assert.equal(noCopy.cdu[0].scratch,'');assert.equal(noCopy.cdu[0].msg,'ENTER IRS POS');
 await page.evaluate(()=>{
  const w=document.getElementById('cduFrameCAPT').contentWindow,s=w.eval('state');
  // Simulated cockpit's actual CDU key handler, not a direct state write to IRS.
  s.scratch='N35395 E051254';w.B737CDUIRSAdapterV1.handleKey('LSK_R4');
 });
 const fmc=await snapshot();assert.ok(invalid(fmc));assert.ok(fmc.units.every(u=>u.init&&u.entrySource==='FMC'));
 assert.ok(fmc.cdu.every(x=>x.entry==='N3539.5 E05125.4'));
 await setPages('POS_REF');const entryRef=await snapshot();
 assert.ok(invalid(entryRef));
 assert.ok(entryRef.cdu.every(x=>x.fromL==='N3539.5 E05125.4'&&x.fromR==='N3539.5 E05125.4'&&x.headingL==='IRS L ENTRY'&&x.headingR==='IRS R ENTRY'&&x.entryGs===''),JSON.stringify(entryRef));
 await resetAlign();await setPages('POS_INIT');
 await page.evaluate(()=>{const t=window.B737IRSTrainerUnified;for(const k of ['2',...'36141','ENT'])t.pressISDU(k);});
 const half=await snapshot();assert.ok(half.cdu.every(x=>x.entry==='□□□□'&&x.src===null));assert.ok(half.units.every(u=>!u.init));
 await page.evaluate(()=>{const t=window.B737IRSTrainerUnified;for(const k of ['6',...'059387','ENT'])t.pressISDU(k);});
 const isdu=await snapshot();assert.ok(invalid(isdu));assert.ok(isdu.units.every(u=>u.init&&u.entrySource==='ISDU'));
 assert.ok(isdu.cdu.every(x=>x.entry==='N3614.1 E05938.7'));
 await setPages('POS_REF');const isduRef=await snapshot();
 assert.ok(invalid(isduRef)&&isduRef.cdu.every(x=>x.headingL==='IRS L ENTRY'&&x.fromL==='N3614.1 E05938.7'));
 await setPages('POS_INIT');
 await page.evaluate(()=>{
  const t=window.B737IRSTrainerUnified,k=window.B737IRSTrainerCoreV1;
  for(const side of ['L','R'])t.setMode(side,'NAV');
  const p='N36141 E059387';t.setFmcPosition(p,k.trainingAlignmentReference(k.parseFmcPosition(p),315));
 });
 await page.waitForFunction(()=>['irs.left','irs.right'].every(k=>{const x=window.B737UnifiedAvionicsNetworkV1.getSignal(k)?.value;return x?.mode==='NAV'&&x.phase==='NAV_READY'&&x.positionValid===true;}));
 const nav=await snapshot();assert.ok(nav.cdu.every(x=>x.entry===''&&x.src===null));
 await setPages('POS_REF');const valid=await snapshot();
 assert.ok(valid.cdu.every(x=>x.fromL==='N3614.1 E05938.7'&&x.fromR==='N3614.1 E05938.7'&&x.headingL==='IRS L'&&x.headingR==='IRS R'));
 console.log('LIVE_UNIFIED_IRS_POS_INIT '+JSON.stringify({seats:valid.cdu.map(x=>x.seat),alignBlankBeforeCrewEntry:true,alignCrewEntryLabeled:true,halfISDUBlocked:true,fmc:fmc.units.map(x=>x.entrySource),isdu:isdu.units.map(x=>x.entrySource),navPositionResumes:true}));
}
module.exports={verifyIrsPosEntry};
