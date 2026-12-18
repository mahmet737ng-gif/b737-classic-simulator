'use strict';
const assert=require('node:assert/strict'),test=require('node:test');
const fs=require('node:fs'),path=require('node:path');
const m=require('../../panel-mosaic-lab/cockpit/standby-airdata-v1.js');
const {install,tag,modulePath}=require('./overlay.cjs');
const root=path.resolve(__dirname,'../..');
test('one independent barometer drives hPa and inHg, retaining scale and range',()=>{
 const s={pressureFt:10000,iasKt:240,source:'TRAINING'};
 const v=m.view(s,m.STD);assert.equal(v.mb,'1013');assert.equal(v.inHg,'29.92');
 assert.ok(Math.abs(v.altitudeFt-10000)<1e-8);
 assert.equal(v.iasKt,240);
 const high=m.view(s,1025);assert.equal(high.mb,'1025');assert.equal(high.inHg,'30.27');
 assert.ok(high.altitudeFt>v.altitudeFt+250);assert.equal(high.iasKt,240);
 assert.ok(Math.abs(m.indicated(45000,m.STD)-45000)<1e-8);
 assert.equal(m.view({pressureFt:-1450},m.STD).altitudeFt,-1000);
 assert.equal(m.view({pressureFt:53000},m.STD).altitudeFt,50000);
});
test('hundred-foot pointer, negative flag, stripe, and invalid input stay independent',()=>{
 assert.equal(Math.round(m.view({pressureFt:12340,iasKt:0},m.STD).pointer),122);
 assert.equal(m.view({pressureFt:-200},m.STD).negative,true);
 assert.equal(m.view({pressureFt:9999},m.STD).stripe,true);
 assert.equal(m.view({pressureFt:10000},m.STD).stripe,false);
 assert.equal(m.input({schema:'B737_ADC',casKt:245}),null);
 assert.equal(m.view({pressureFt:4000,iasKt:NaN},m.STD).iasKt,null);
 assert.equal(m.view({pressureFt:NaN,iasKt:170},m.STD).altitudeFt,null);
 assert.equal(m.view(null,m.STD).iasKt,null);
 assert.equal(m.input({schema:'B737_FLIGHT_SCENARIO_STATE_V1',altitudeFt:0,iasKt:0}).iasKt,0);
});
test('absolute photo registration is right of CAPT altimeter and clear of SAI',()=>{
 const r=m.dialRect({x:35,y:166,width:726,height:661.3561643835617});
 assert.ok(r.x>=669&&r.x<=674);assert.ok(r.y>=287&&r.y<=293);
 assert.ok(r.x+r.width<777);assert.ok(r.y+r.height<398);
 const k=m.dialRect({x:35,y:166,width:726,height:661.35},m.SITE.knob);
 assert.ok(k.y>r.y+r.height*.8);
});
test('direct Unified and pinned Pages install exactly the same new module',()=>{
 const entry='panel-mosaic-lab/cockpit/index.html',bytes=new Map([[entry,Buffer.from('<html><head></head></html>')]]);
 install({bytes,root});
 assert.ok(String(bytes.get(entry)).includes(tag));
 assert.deepEqual(bytes.get(modulePath),fs.readFileSync(path.join(root,modulePath)));
 assert.ok(fs.readFileSync(path.join(root,entry),'utf8').includes(tag));
});
