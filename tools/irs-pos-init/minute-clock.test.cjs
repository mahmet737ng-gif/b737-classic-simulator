'use strict';
const assert=require('node:assert/strict'),test=require('node:test');
const c=require('../../panel-mosaic-lab/cockpit/cdu-pos-init-minute-clock-v1.js');
test('UTC minute/day, midnight, and year rollover are independent of browser timezone',()=>{
 assert.equal(c.format(Date.parse('2026-12-19T13:56:59.999+03:30')),'1026Z 12/19');
 assert.equal(c.format(Date.parse('2027-01-01T00:00:00Z')),'0000Z 01/01');
 assert.equal(c.format(null),'----Z --/--');
});
test('both seats use one timer and one clock read per minute; no inactive wake',()=>{
 let time=Date.parse('2026-12-31T23:59:55Z'),jobs=new Map(),seq=0,reads=0;
 const a=[],b=[];
 const x=c.create({now:()=>time,read:()=>{reads++;return time;},setTimer:(cb,ms)=>{jobs.set(++seq,{cb,due:time+ms});return seq;},clearTimer:id=>jobs.delete(id)});
 const offA=x.subscribe(v=>a.push(v)),offB=x.subscribe(v=>b.push(v));
 assert.deepEqual(a,['2359Z 12/31']);assert.deepEqual(a,b);assert.equal(reads,1);assert.equal(jobs.size,1);
 const [id,j]=[...jobs][0];jobs.delete(id);time=j.due;j.cb();
 assert.deepEqual(a,['2359Z 12/31','0000Z 01/01']);assert.deepEqual(a,b);assert.equal(reads,2);assert.equal(jobs.size,1);
 offA();offB();assert.equal(jobs.size,0);
 const reopen=x.subscribe(()=>{});assert.equal(reads,2);reopen();assert.equal(jobs.size,0);
});
test('the real clock signal is qualified before formatting',()=>{
 const host={Date:{now:()=>Date.parse('2026-12-19T10:26:00Z')},setTimeout:()=>1,clearTimeout(){}};
 const show=origin=>{
  const w={...host,B737UnifiedAvionicsNetworkV1:{getSignalView:()=>({origin,quality:'VALID',value:{epochMs:host.Date.now()}})}};
  let val;c.shared(w).subscribe(x=>val=x)();return val;
 };
 assert.equal(show('LIVE_SYSTEM'),'1026Z 12/19');
 assert.equal(show('MANUAL'),'----Z --/--');
});
