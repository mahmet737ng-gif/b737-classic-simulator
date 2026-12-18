/* Radio position update, scoped to the Unified training receiver.
 * DME/DME conditioning gate: FAA AC 90-100A Chg 2 Appendix 1.
 * Modeled ranges and conservative horizon are not a terrain or service-volume database.
 * No ILS threshold/ARP proxy is acceptable as a measured FMC update. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;if(root)root.B737TrainingRadioPositionV1=api;})(globalThis,function(){
 'use strict';
 const rad=Math.PI/180,nmPerDegree=60.04,ftPerNm=6076.11549;
 const finite=Number.isFinite,valid=p=>p&&finite(p.lat)&&finite(p.lon)&&Math.abs(p.lat)<=89&&Math.abs(p.lon)<=180;
 const wrap=(x)=>(x+540)%360-180;
 const toVector=p=>[Math.cos(p.lat*rad)*Math.cos(p.lon*rad),Math.cos(p.lat*rad)*Math.sin(p.lon*rad),Math.sin(p.lat*rad)];
 const scalar=(u,v)=>u.reduce((s,x,i)=>s+x*v[i],0),mag=v=>Math.hypot(...v),unit=v=>v.map(x=>x/mag(v));
 const vx=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
 const fromVector=v=>({lat:Math.atan2(v[2],Math.hypot(v[0],v[1]))/rad,lon:Math.atan2(v[1],v[0])/rad});
 const tangent=(a,b)=>{const l=a.lat*rad,L=a.lon*rad,k=b*rad;return [-Math.sin(l)*Math.cos(L)*Math.cos(k)-Math.sin(L)*Math.sin(k),-Math.sin(l)*Math.sin(L)*Math.cos(k)+Math.cos(L)*Math.sin(k),Math.cos(l)*Math.cos(k)];};
 const earthNm=3440.065;
 // Iran AIM AD 2 OIMM IAC 1-1 (WEF 27 NOV 25), ILS Z or LOC Z RWY 31R:
 // IMSD 109.90, 309°M final and VAR 4°E, independently checked on the chart.
 // Owner-approved 2611 NavAID.txt type ILS, not the separate ILSD antenna.
 // https://ais.airport.ir/documents/452631/186839618/AD%2B2%2BOIMM%2BIAC%2B1-1.pdf
 const locSite=Object.freeze({ident:'IMSD',airport:'OIMM',runway:'31R',freqKhz:109900,
  lat:36.250167,lon:59.623250,courseMagDeg:309,courseTrueDeg:313});
 const locFrame=()=>{const A=toVector(locSite),U=tangent(locSite,locSite.courseTrueDeg+180);return [A,U,vx(A,U)];};
 function locObservation(aircraft,station){
  if(!valid(aircraft)||station?.ident!==locSite.ident||station.airport!==locSite.airport||
     station.runway!==locSite.runway||station.freqKhz!==locSite.freqKhz)return null;
  const [A,U,S]=locFrame(),P=toVector(aircraft),front=scalar(P,U);
  const off=Math.atan2(scalar(P,S),front)/rad;
  const range=Math.atan2(Math.hypot(scalar(P,U),scalar(P,S)),scalar(P,A))*earthNm;
  if(front<=0||Math.abs(off)>3||range<1||range>18)return null;
  return {ident:locSite.ident,frequencyKhz:locSite.freqKhz,crossNm:Math.asin(scalar(P,S))*earthNm};
 }
 function locCorrection({records,controls,anchor,now=Date.now()}){
  const g=records['aircraft.airground'],m=records['mcp.state'],mc=m?.value;
  if(!valid(anchor)||g?.quality!=='VALID'||g.value?.onGround!==false||
     m?.quality!=='VALID'||mc?.powered!==true)return null;
  const captured=['APP','LOC','VOR_LOC','VOR/LOC'].some(x=>x===mc.capture?.roll||x===mc.lateralMode);
  const approach=[mc.armed?.pitch,mc.capture?.pitch,mc.verticalMode].some(v=>['GS','G/S','GLIDESLOPE','APP'].includes(v))||
   mc.pending?.approach===true||mc.lateralMode==='APP';
  if(!captured||!approach)return null;
  const [A,U,S]=locFrame(),P=toVector(anchor),along=Math.atan2(scalar(P,U),scalar(P,A)),cross0=Math.asin(scalar(P,S))*earthNm;
  if(along*earthNm<1||along*earthNm>18)return null;
  for(let i=0;i<2;i++){
   const ctl=controls[i],rec=records['navigation.ils'+(i+1)],v=rec?.value,c=v?.qualifiedTrainingLocalizer;
   const course=i===0?mc.courseL:mc.courseR,age=now-v?.radioSampleMs;
   if(ctl?.mode!=='manual'||ctl.activeFrequencyKhz!==locSite.freqKhz||course!==locSite.courseMagDeg||
      (i===1&&mc.course2Powered!==true)||rec?.quality!=='VALID'||rec.origin!=='TRAINING_SCENARIO'||
      v.trainingOnly!==true||!finite(age)||age<0||age>2500||
      c?.ident!==locSite.ident||c.frequencyKhz!==locSite.freqKhz||
      !finite(c.crossNm)||Math.abs(c.crossNm)>1||Math.abs(c.crossNm-cross0)>2)continue;
   const cross=c.crossNm/earthNm,C=Math.cos(cross),D=Math.sin(cross);
   const p=fromVector(A.map((x,j)=>C*(x*Math.cos(along)+U[j]*Math.sin(along))+D*S[j]));
   return {position:p,channel:i,ident:locSite.ident,frequencyMHz:locSite.freqKhz/1000,
    alongTrackAdjusted:false,crossTrackCorrectionNm:c.crossNm-cross0};
  }
  return null;
 }
 const subtract=(a,b)=>[a[0]-b[0],a[1]-b[1]];
 const distance=(a,b)=>Math.hypot(...subtract(a,b));
 function projection(origin){const byLon=nmPerDegree*Math.cos(origin.lat*rad);
  return {xy:p=>[wrap(p.lon-origin.lon)*byLon,(p.lat-origin.lat)*nmPerDegree],
    coordinate:p=>({lat:origin.lat+p[1]/nmPerDegree,lon:wrap(origin.lon+p[0]/byLon)})};
 }
 function receiverStation(s){return valid(s)&&['VOR_DME','VORTAC','VOR','DME'].includes(s.type)&&
   /^[A-Z0-9]{1,5}$/.test(s.ident)&&Number.isInteger(s.freqKhz)&&s.freqKhz>=108000&&s.freqKhz<=117950&&finite(s.elevationFt);}
 function eligible(s,aircraft,dist){
  if(!receiverStation(s)||!valid(aircraft)||!finite(aircraft.altitudeFt)||!finite(dist)||dist<1)return false;
  const height=Math.max(0,aircraft.altitudeFt-s.elevationFt);
  return dist<=Math.min(130,Math.max(3,1.23*Math.sqrt(height)));
 }
 function angle(quo,a,b){
  const u=subtract(a,quo),v=subtract(b,quo),norm=Math.hypot(...u)*Math.hypot(...v);
  return norm>0?Math.acos(Math.max(-1,Math.min(1,(u[0]*v[0]+u[1]*v[1])/norm)))/rad:NaN;
 }
 // Trainer supply is not proof of an individual physical feed. Explicit dual
 // absence and FMC failure always preempt modeled aggregate availability.
 function canUseFmcRadioPower(feed){
  if(!feed||feed.failed===true)return false;
  const states=[feed.FMC1?.feed??'UNKNOWN',feed.FMC2?.feed??'UNKNOWN'];
  if(states.includes('PRESENT'))return true;
  return states.includes('UNKNOWN')&&(feed.trainingEfisSupply===true||feed.modeledSupply===true);
 }
 const safeAngle=a=>a>=30&&a<=150;
 // Nearest qualified pair by combined slant-range proxy, not simply two nearest.
 function select(aircraft,stations,geo){
  if(!valid(aircraft)||!finite(aircraft.altitudeFt)||!geo?.ground)return [];
  const p=projection(aircraft),r=stations.map(s=>({s,d:geo.ground(aircraft,s).distanceNm}))
    .filter(x=>eligible(x.s,aircraft,x.d)&&stations.filter(a=>a.freqKhz===x.s.freqKhz).length===1)
    .sort((a,b)=>a.d-b.d||a.s.ident.localeCompare(b.s.ident));
  let pair=null,best=Infinity;
  for(let i=0;i<r.length;i++)for(let j=i+1;j<r.length;j++){
    const a=r[i],b=r[j],score=a.d+b.d;
    if(score>=best||!safeAngle(angle([0,0],p.xy(a.s),p.xy(b.s))))continue;
    pair=[a.s,b.s];best=score;
  }
  return pair??(r.length?[r[0].s]:[]);
 }
 function qualified(record,ctl,stations,now){
  const v=record?.value,age=now-v?.radioSampleMs;
  if(record?.quality!=='VALID'||record.origin!=='TRAINING_SCENARIO'||v?.trainingOnly!==true||
     !Number.isFinite(age)||age<0||age>2500||
     ctl?.activeFrequencyKhz!==Math.round(v.tunedFrequencyMHz*1000))return null;
  const s=stations.find(s=>receiverStation(s)&&s.ident===v.stationIdent&&s.freqKhz===ctl.activeFrequencyKhz&&
    s.lat===v.stationLat&&s.lon===v.stationLon);
  return s?{s,v}:null;
 }
 function solve({records,controls,stations,anchor,altitudeFt,now=Date.now()}){
  const d=[],v=[],shown=[null,null];
  for(let i=0;i<2;i++){
   const ctl=controls[i],tone=ctl?.mode==='auto'?'A':'M',j=i+1;
   let a=qualified(records['navigation.dme'+j],ctl,stations,now);
   let b=qualified(records['navigation.vor'+j],ctl,stations,now);
   if(a&&(!['VOR_DME','DME','VORTAC'].includes(a.s.type)||a.v.slantRange!==true||!finite(a.v.distanceNm)||a.v.distanceNm<1))a=null;
   if(b&&(!['VOR_DME','VOR','VORTAC'].includes(b.s.type)||!finite(b.v.radialTrueDeg)))b=null;
   const hit=a||b;
   if(hit)shown[i]={quality:'VALID',ident:hit.s.ident,frequencyMHz:hit.s.freqKhz/1000,tuning:tone,usedForPosition:false};
   if(tone==='A'){if(a)d.push({...a,i});if(b)v.push({...b,i});}
  }
  const base={left:shown[0],right:shown[1],fixComputed:false,positionApplied:false,trainingOnly:true};
  if(!valid(anchor)||!finite(altitudeFt))return {...base,reason:'NO_INDEPENDENT_POSITION_AND_ALTITUDE_REFERENCE'};
  const p=projection(anchor),anchorXY=[0,0];
  const coh=(a,b)=>a.v.radioSampleMs===b.v.radioSampleMs;
  const different=(a,b)=>a.s.ident!==b.s.ident&&a.s.freqKhz!==b.s.freqKhz;
  const inner=(a)=>{const h=(altitudeFt-(a.s.dmeElevationFt??a.s.elevationFt))/ftPerNm;const q=a.v.distanceNm**2-h**2;return q>1?Math.sqrt(q):NaN;};
  const okay=(xy,aa)=>distance(xy,anchorXY)<=12&&aa.every(x=>eligible(x.s,{...p.coordinate(xy),altitudeFt},distance(xy,p.xy(x.s))));
  function result(xy,mode,aa,conditioning){
   for(const a of aa)if(shown[a.i])shown[a.i]={...shown[a.i],mode:mode==='DME/DME'?'DME':mode,usedForPosition:false};
   return {...base,left:shown[0],right:shown[1],fixComputed:true,method:mode,fix:p.coordinate(xy),
    channels:[...new Set(aa.map(a=>a.i))],includedAngleDeg:conditioning??null,reason:'QUALIFIED_TRAINING_RADIO_GEOMETRY'};
  }
  if(d.length===2&&different(d[0],d[1])&&coh(d[0],d[1])){
   const [a,b]=d,A=toVector(a.s),B=toVector(b.s),r=inner(a),R=inner(b),c=scalar(A,B),den=1-c*c;
   const ar=Math.cos(r/earthNm),br=Math.cos(R/earthNm),x=(ar-c*br)/den,y=(br-c*ar)/den;
   const foot=A.map((v,i)=>x*v+y*B[i]),h2=1-scalar(foot,foot);
   if(distance(p.xy(a.s),p.xy(b.s))>=2&&h2>0){
    const U=unit(vx(A,B)),hits=[-1,1].map(sign=>p.xy(fromVector(foot.map((v,i)=>v+sign*U[i]*Math.sqrt(h2)))));
    const [near,far]=hits.sort((x,y)=>distance(x,anchorXY)-distance(y,anchorXY)),theta=angle(near,p.xy(a.s),p.xy(b.s));
    if(okay(near,d)&&safeAngle(theta)&&distance(far,anchorXY)-distance(near,anchorXY)>=4)
     return result(near,'DME/DME',d,theta);
   }
  }
  // The collocated frequency/station range and true outbound radial define one point.
  for(const a of d)for(const b of v)if(a.i===b.i&&a.s===b.s&&coh(a,b)&&a.v.distanceNm<=25){
   const r=inner(a)/earthNm,U=tangent(a.s,b.v.radialTrueDeg),A=toVector(a.s),xy=p.xy(fromVector(A.map((v,i)=>v*Math.cos(r)+U[i]*Math.sin(r))));
   if(okay(xy,[a]))return result(xy,'VOR/DME',[a],null);
  }
  if(v.length===2&&different(v[0],v[1])&&coh(v[0],v[1])){
   const [a,b]=v,A=toVector(a.s),B=toVector(b.s),U=tangent(a.s,a.v.radialTrueDeg),W=tangent(b.s,b.v.radialTrueDeg);
   const pole=vx(vx(A,U),vx(B,W));
   if(mag(pole)>1e-8)for(const sign of [-1,1]){
    const q=unit(pole).map(v=>v*sign),xy=p.xy(fromVector(q)),theta=angle(xy,p.xy(a.s),p.xy(b.s));
    if(scalar(q,U)>0&&scalar(q,W)>0&&safeAngle(theta)&&okay(xy,v))return result(xy,'VOR/VOR',v,theta);
   }
  }
  return {...base,reason:'NO_QUALIFIED_AUTO_RADIO_PAIR_OR_GEOMETRY'};
 }
 return Object.freeze({select,solve,eligible,canUseFmcRadioPower,locObservation,locCorrection});
});
