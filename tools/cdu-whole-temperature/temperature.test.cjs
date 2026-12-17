'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const fs=require('node:fs');
const vm=require('node:vm');
const {execFileSync}=require('node:child_process');
const {asset,install,formatCduCelsius}=require('./overlay.cjs');

test('CDU formats live Celsius as an integer, independent of flight calculations',()=>{
 assert.equal(formatCduCelsius(15.5),'+15°C');
 assert.equal(formatCduCelsius(-12.9),'-12°C');
 assert.equal(formatCduCelsius(-.8),'+0°C');
 assert.equal(formatCduCelsius(null),'----');
 assert.equal(formatCduCelsius(NaN),'----');
});

test('pinned N1 LIMIT renderer changes only formatting; manual decimal entry stays invalid',()=>{
 const source=process.env.CDU_PINNED_SOURCE?fs.readFileSync(process.env.CDU_PINNED_SOURCE):
  execFileSync('git',['show','159b868108df49f598c8c1ab620c610ad0f845e2:runtime/fast-unified/'+asset]);
 const files=new Map([[asset,source]]);
 install(files);
 const context={module:{exports:{}}};
 vm.runInNewContext(files.get(asset).toString(),context);
 const core=context.module.exports;
 const state=core.makeState('N1_LIMIT');
 const input={oatC:15.5,takeoffN1:91.76};
 assert.equal(core.n1Rows(state,input).rows[0].valueL,'----/+15°C');
 assert.equal(core.n1Rows(state,input).rows[0].valueR,'91.8/91.8');
 assert.equal(input.oatC,15.5);
 assert.equal(core.validate('TEMP','15.5'),false);
 assert.equal(core.validate('TEMP','15'),true);
 state.active.OAT='14';state.active.SEL_TEMP='38';
 assert.equal(core.n1Rows(state,input).rows[0].valueL,'+38°C/+14°C');
});
