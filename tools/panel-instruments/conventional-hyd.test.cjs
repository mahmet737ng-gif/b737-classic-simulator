const assert=require('node:assert/strict');
const m=require('../../panel-mosaic-lab/cockpit/conventional-hydraulic-pressure-v2.js');
assert.deepEqual(m.POINTERS.A.face,m.POINTERS.B.face);
assert.notEqual(m.POINTERS.A.length,m.POINTERS.B.length);
assert.notEqual(m.POINTERS.B.face,m.POINTERS.BRAKE.face);
for(const [id,c] of Object.entries(m.FACES)){
 assert.deepEqual([0,1000,2000,3000,4000].map(v=>m.angle(v,id)),c.bearing);
 assert.equal(m.angle(3500,id),(c.bearing[3]+c.bearing[4])/2);
 assert.equal(m.angle(null,id),null);
}
console.log('PASS photo scale five major ticks, half step, dual system vs brake');
