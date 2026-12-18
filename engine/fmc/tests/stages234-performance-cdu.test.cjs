'use strict';
const assert=require('node:assert/strict'),test=require('node:test');
require('../../../gateway/runtime/fast-unified/engine/performance/climb-tables-v05.js');
const p=require('../trajectory-performance-v2'),t=require('../trajectory-predictor-v1'),g=require('../../afds/fmc-training-guidance-v1'),c=require('../../../cdu-standalone-v6/engine/ch11-performance-pages-v1');
test('native FPPM climb and FCOM source anchor',()=>{const x=p.make({model:'737-400',rating:22000,weightKg:60000,isa:0});assert.equal(x.native,true);assert.ok(x.climbAirNm(37000)>x.climbAirNm(36000));assert.equal(p.make({model:'737-300',rating:22000}).lrc(31000,50000).fuelFlowPerEngineKgHr,1150);});
test('executed descent temperature difference and shared APP REF',()=>{assert.equal(g.perfInputs({ZFW:'45',FUEL:'5',CI:'40',RESERVES:'2',CRZ_ALT:'FL310',DESC_ISA:'+18F'},5000).descentIsa,10);const s={page:'APP_REF',active:{},pending:{},scratch:'',fmcPageInputs:{approachReference:{massKg:50000,speeds:{30:{speedKt:135}}}}};assert.equal(c.view(s).rows[1].valueR,'135');assert.equal(c.invoke(s,{},'LSK_R2',{}),true);assert.equal(s.scratch,'135');s.pending.LANDING_WEIGHT='51';assert.equal(c.view(s),null);});
