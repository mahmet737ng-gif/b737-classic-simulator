'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {loadingPercent}=require('./overlay.cjs');

const all=Object.fromEntries(['mainPhotos','mainInstruments','mcp','electrical','cdu','throttle','forward','aft','pedestal'].map(k=>[k,true]));
test('readiness advances only when real checks complete',()=>{
 assert.equal(loadingPercent(),10); // bootstrap code is executing
 assert.equal(loadingPercent({checks:{mainPhotos:true}}),20);
 assert.equal(loadingPercent({checks:{mainPhotos:true},setup:true}),30);
 assert.equal(loadingPercent({checks:{...all,electrical:false},setup:true}),80);
 assert.equal(loadingPercent({checks:all,setup:true,stable:true}),99);
});
test('launch numerator adds the observed physical and scenario gates, reserving 100% for actual entry',()=>{
 const setup={checks:all,setup:true,stable:true,launch:true};
 assert.equal(loadingPercent(setup),80);
 assert.equal(loadingPercent({...setup,scenario:true}),86);
 assert.equal(loadingPercent({...setup,scenario:true,faces:true}),93);
});
test('loading overlay leaves original welcome art visible and keeps the ring small and centered at the bottom',()=>{
 const fs=require('node:fs');
 const code=fs.readFileSync(require.resolve('./overlay.cjs'),'utf8');
 assert.doesNotMatch(code,/unifiedWelcome > \.welcome-card/);
 assert.match(code,/width:clamp\(44px,9vmin,56px\)/);
 assert.match(code,/left:50%;bottom:calc\(12px \+ env\(safe-area-inset-bottom/);
 assert.match(code,/welcome.dataset.stage=show\|\|!setup\?'welcome':'setup'/);
});
