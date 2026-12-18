const assert=require('node:assert/strict');
const guide=require('../engine/afds/fmc-training-guidance-v1.js');
const R=Math.PI/180,norm=x=>(x+360)%360,turn=(from,to)=>((to-from+540)%360)-180;
const fix={ident:'FIXA',lat:35,lon:50};
const source={connected:true,origin:'AAAA',destination:'BBBB',active:{geometries:{}}};
const conditions={power:true,positionValid:true,variation:0,adcValid:false};
const sessionFor=hold=>({routeActivated:true,routeRevision:1,active:{ORIGIN:'AAAA',DEST:'BBBB',TO1:'FIXA',VIA1:'DIRECT',HOLD_1:JSON.stringify(hold)},activeNavFixEvidence:{ORIGIN:{lat:35,lon:49.5},TO1:fix}});
const gs=220;
for(const dir of ['R','L'])for(const [off,expected] of [[15,'DIRECT'],[-95,'PARALLEL'],[150,'TEARDROP']]){
 const sign=dir==='R'?1:-1,hdg=norm(90+sign*off),track=norm(hdg+4);
 const hold={...fix,origin:'AAAA',dest:'BBBB',inbound:90,dir,dist:4};
 const session=sessionFor(hold),make=(nm,t,airborne=true)=>({...fix,lat:fix.lat+Math.cos(track*R)*nm/60,lon:fix.lon+Math.sin(track*R)*nm/(60*Math.cos(fix.lat*R)),altitudeFt:7800,airborne,trueHeadingDeg:hdg,trueTrackDeg:track,gsKt:gs,elapsedSec:t,iasKt:210});
 const sample=(run,frame)=>run.evaluate(session,source,frame,{},conditions);
 const entry=guide.holdEntry({...fix,hold},90,hdg,gs,7800,20,track);
 assert.equal(entry.kind,expected); assert.deepEqual(entry.points[0],entry.race[0]);assert.deepEqual(entry.points.at(-1),entry.race.at(-1));
 const approaching=guide.create();
 assert.equal(sample(approaching,make(-.36,1)).hold,null);
 const entered=sample(approaching,make(.36,2));
 assert.equal(entered.hold.entry,expected); assert.equal(entered.hold.active,true);assert.ok(entered.fmcTrackValid);
 assert.equal(sample(guide.create(),make(0,1,false)).hold,null);
 const replay=guide.create(); let frame=make(0,1),lap=false;
 for(let t=1;t<=900;t++){
  const out=sample(replay,frame);
  if(out.hold?.lap===1){lap=true;break;}
  assert.equal(out.hold?.entry,expected);
  // Deterministic simulator-style bank-limited replay; not a certified flight law.
  const bank=Math.min(20,Math.max(-20,.7*turn(frame.trueHeadingDeg,out.steeringHeadingDeg)));
  const h=norm(frame.trueHeadingDeg+9.80665*Math.tan(bank*R)/(gs*.514444)/R);
  frame={...frame,trueHeadingDeg:h,trueTrackDeg:h,lat:frame.lat+Math.cos(h*R)*gs/216000,lon:frame.lon+Math.sin(h*R)*gs/(216000*Math.cos(frame.lat*R)),elapsedSec:t+1};
 }
 assert.ok(lap,`never reached first lap: ${dir}/${expected}`);
 console.log(dir,expected,'swept activation and bank-limited lap OK');
}
