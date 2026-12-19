'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {bind,resolve,irsRouting}=require('../../panel-mosaic-lab/cockpit/unified-efis-sources-v1.js');
const R=(quality,value)=>({quality,value});
const u=(h,vs)=>({powered:true,phase:'NAV_READY',attitudeValid:true,pitchDeg:2,rollDeg:3,headingDeg:h,verticalSpeedFpm:vs,positionValid:true,lat:36,lon:59,magneticVariationDeg:2});
const base={'irs.left':R('VALID',u(90,500)),'irs.right':R('VALID',u(120,-800)),
 'electrical.buses':R('VALID',{bus:{battery:true,electronic1:true,electronic2:true}}),
 'airdata.adc1':R('VALID',{casKt:123}),'airdata.adc2':R('VALID',{casKt:234}),
 'fmc.computed':R('VALID',{operational:true,position:{quality:'VALID',latitudeDeg:35,longitudeDeg:60}})};
test('an IRS source never follows an individual choice of SG and FCC inputs are cross-connected',()=>{
 const x=irsRouting(base);
 assert.equal(x.captain.side,'L');assert.equal(x.firstOfficer.side,'R');
 assert.equal(x.fccA.pitch.side,'L');assert.equal(x.fccA.roll.side,'R');
 assert.equal(x.fccB.pitch.side,'R');assert.equal(x.fccB.roll.side,'L');
 assert.equal(x.weatherRadar.side,'L');
 assert.equal(x.autothrottle.verticalSpeedFpm,500);
 assert.equal(irsRouting({...base,'irs.left':R('STALE',u(90,500))}).autothrottle.side,'R');
 for(const detent of ['BOTH ON L','BOTH ON R']){
  const y=irsRouting(base,{'irs-transfer':detent}),side=detent.at(-1);
  assert.equal(y.instrumentSwitch,true);
  for(const z of [y.sg1,y.sg2,y.weatherRadar,y.autothrottle,y.fccA.pitch,y.fccA.roll,y.fccB.pitch,y.fccB.roll])assert.equal(z.side,side);
 }
});
test('switch shares only IRS; SG, ADC, VHF and FMC records retain their owners',()=>{
 const onR={'irs-transfer':'BOTH ON R'};
 for(const seat of ['CAPT','FO']){
  const src=resolve(base,seat,onR,{1:true,2:true});
  assert.equal(src.irs,2);assert.equal(src.heading,118);
  assert.equal(src.sg,seat==='CAPT'?1:2);
  assert.equal(src.vhf,src.sg);
  assert.equal(src.adc.casKt,seat==='CAPT'?123:234);
  assert.deepEqual(src.mapPosition,{lat:35,lon:60,source:'FMC'});
 }
 const fault={'irs.right':R('STALE',u(120,-800))};
 const src=resolve({...base,...fault},'CAPT',onR,{1:true,2:true});
 assert.equal(src.heading,null);assert.equal(src.attitude,false);
 assert.equal(irsRouting({...base,...fault},onR).autothrottle,null);
});
test('real overhead event contract: moving IRS does NOT fire A/P disconnect; only EFI does',()=>{
 const win=new EventTarget();
 const signals=structuredClone(base);
 win.B737UnifiedAvionicsNetworkV1={getSnapshot:()=>signals,getSignalView:name=>signals[name]};
 const q=bind(win),detach=[],routes=[];
 win.addEventListener('b737:efis-transfer-ap-disconnect',()=>detach.push(true));
 win.addEventListener('b737:irs-transfer-routing',e=>routes.push(e.detail));
 const select=detail=>win.dispatchEvent(new CustomEvent('b737:efis-overhead-selectors',{detail}));
 signals['electrical.buses'].value.bus.battery=false;
 select({'irs-transfer':'BOTH ON R'});assert.equal(q.getIrsRouting().detent,'NORMAL');assert.equal(routes.length,0);
 signals['electrical.buses'].value.bus.battery=true;
 win.dispatchEvent(new Event('b737:bus-consumer-snapshot'));
 assert.equal(q.project('CAPT').irs,2);assert.equal(q.project('FO').heading,118);
 assert.equal(detach.length,0);assert.equal(routes.length,1);assert.equal(routes[0].instrumentSwitch,true);
 select({'irs-transfer':'NORMAL'});assert.equal(q.getIrsRouting().instrumentSwitch,false);assert.equal(detach.length,0);
 select({'efi-transfer':'BOTH ON 2'});assert.equal(q.project('CAPT').irs,2);
 assert.equal(q.projectDirect('CAPT').irs,1);assert.equal(q.getIrsRouting().instrumentSwitch,true);assert.equal(detach.length,1);
 select({'vhf-nav':'BOTH ON 2'});assert.equal(detach.length,1);
 select({'efi-transfer':'NORMAL'});assert.equal(detach.length,2);
});
