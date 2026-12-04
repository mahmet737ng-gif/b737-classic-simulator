'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const Core=require('../engine/systems/hydraulic-test-lab-core-v1.js');

test('Classic pump flow curves use source-backed rated anchor points',()=>{
 assert.equal(Core.pumpFlowGpm('EDP',1),22);
 assert.equal(Core.pumpFlowGpm('EDP',.5),11);
 assert.equal(Core.pumpFlowGpm('EMDP',1),6);
 assert.equal(Core.pumpFlowGpm('STANDBY',1),3);
 assert.equal(Core.pumpFlowGpm('EDP',0),0);
 assert.equal(Core.pumpFlowGpm('EDP',2),22);
 assert.throws(()=>Core.pumpFlowGpm('UNKNOWN',1),/Unknown hydraulic pump kind/);
});

test('Hydraulic horsepower curve follows flow x pressure / 1714',()=>{
 assert.ok(Math.abs(Core.hydraulicPowerHp(22,3000)-38.5064)<.01);
 assert.ok(Math.abs(Core.hydraulicPowerHp(6,2700)-9.4516)<.01);
 assert.ok(Math.abs(Core.hydraulicPowerHp(3,2700)-4.7258)<.01);
 assert.equal(Core.hydraulicPowerHp(0,3000),0);
});

test('LAN accumulator Boyle-law curve matches nominal 1000 psi precharge and 200 in3 oil-side capacity',()=>{
 const pre=Core.accumulatorAtPressure(1000);
 assert.equal(pre.oilVolumeIn3,0);
 assert.equal(pre.gasVolumeIn3,200);
 const nominal=Core.accumulatorAtPressure(3000);
 assert.ok(nominal.oilVolumeIn3>132&&nominal.oilVolumeIn3<134);
 assert.ok(nominal.gasVolumeIn3>66&&nominal.gasVolumeIn3<68);
 const max=Core.accumulatorAtPressure(3500);
 assert.ok(max.oilVolumeIn3>141&&max.oilVolumeIn3<144);
 assert.ok(max.oilVolumeIn3>nominal.oilVolumeIn3);
 const inverse=Core.accumulatorAtOilVolume(nominal.oilVolumeIn3);
 assert.ok(Math.abs(inverse.pressurePsi-3000)<.01);
 assert.equal(Core.ACCUMULATOR_CURVE.length,Core.CURVES.accumulatorPressureSamplesPsi.length);
});

test('Pump telemetry exposes source-backed flow and hydraulic power separately from pressure indication',()=>{
 const state=Core.loadPreset('healthy');
 const out=Core.evaluate(state);
 const a=out.pumps['hyd-eng-1'],b=out.pumps['hyd-elec-1'];
 assert.equal(a.ratedFlowGpm,22);
 assert.equal(a.flowGpm,22);
 assert.equal(a.ratedPressurePsi,3000);
 assert.ok(a.hydraulicPowerHp>38&&a.hydraulicPowerHp<39);
 assert.equal(b.ratedFlowGpm,6);
 assert.equal(b.flowGpm,6);
 assert.equal(b.ratedPressurePsi,2700);
 assert.ok(b.hydraulicPowerHp>9&&b.hydraulicPowerHp<10);
});

test('Training curves carry explicit limitations and source labels',()=>{
 assert.match(Core.CURVES.sourceAnchors.EDP.source,/Cockpit Companion/);
 assert.match(Core.CURVES.sourceAnchors.accumulator.source,/Lufthansa LAN ATA 32-40/);
 assert.ok(Core.CURVES.notes.some(x=>x.includes('not a measured aircraft pump map')));
 assert.ok(Core.CURVES.notes.some(x=>x.includes('Leak rates are training controls')));
});
