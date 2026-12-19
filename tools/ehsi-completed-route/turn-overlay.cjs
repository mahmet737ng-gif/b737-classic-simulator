'use strict';
// Patch the two actual pinned Pages display owners, not the AFDS servo.
const nav='engine/fmc/iran-navdata-client-v2.js';
const svg='efis-display-lab/desktop-bundle-d98e6f1d2a33c62b.js';
const cockpit='panel-mosaic-lab/cockpit/desktop-bundle-e95cafe23edf160f.js';
function replace(s,from,to){
 if(!s||s.split(from).length!==2)throw Error('EHSI planned-turn marker mismatch: '+from.slice(0,100));
 return s.replace(from,to);
}
function patchNav(s){
 s=replace(s,' function bankFor(l){return Math.min(p.bankDeg,l.bank>0?l.bank:p.bankDeg);}',
  ' function bankFor(l){return Math.min(p.bankDeg,l.bank>0?l.bank:p.bankDeg);}\n // Planned IAS is a speed proxy for display-only preview geometry.\n const speedFor=l=>Number.isFinite(l?.speed)&&l.speed>=100&&l.speed<=350?l.speed:p.gsKt;');
 s=replace(s,'r=radius(p.gsKt,b),wanted=',
  "r=radius(afterConditional&&['Left','Right'].includes(l.turn)&&!Number.isFinite(l.speed)?250:speedFor(l),b),wanted=");
 s=replace(s,'rr=radius(p.gsKt,bankFor(l||{}))','rr=radius(speedFor(l),bankFor(l||{}))');
 const start=s.indexOf(' // Do not use ground speed zero at the threshold or a descent rate for SID.');
 const end=s.indexOf(' const key=JSON.stringify(perf);',start);
 if(start<0||end<=start||!s.slice(start,end).includes('flight.gsKt'))throw Error('EHSI live speed marker mismatch');
 return s.slice(0,start)+' // Reference turn geometry uses each published LEGS speed, never live motion.\n'+s.slice(end);
}
function patchSvg(s){
 const marker="  const segments=layer(g,'route-segments');\n  positions.slice(1).forEach((to,i)=>{";
 s=replace(s,'Trajectory?.trajectory?.(g.program,flight)','Trajectory?.trajectory?.(g.program,null)');
 return replace(s,marker,`  const segments=layer(g,'route-segments');
  if(Array.isArray(m.route.displayPaths)&&m.route.displayPaths.length){
   for(const path of m.route.displayPaths){
    const xy=path.points.map(p=>project(p.x,p.y));
    if(xy.length<2||!xy.every(p=>p.every(Number.isFinite)))continue;
    make(segments,'polyline',{points:xy.map(p=>p.join(',')).join(' '),fill:'none',
     stroke:colors.magenta,'stroke-width':2.1,'stroke-linecap':'round','stroke-linejoin':'round',
     ...(Number.isFinite(path.turnRadiusNm)?{'data-leg-turn-radius-nm':path.turnRadiusNm}:{})});
   }
  }else positions.slice(1).forEach((to,i)=>{`);
}
function patchHold(s){
 const a=s.indexOf('      let points=!mod&&live?.key===key&&live.active?live.points:null;');
 const b=s.indexOf('      const xy=points.map',a);
 if(a<0||b<=a||!s.slice(a,b).includes('flight.gsKt'))throw Error('EHSI HOLD display speed marker mismatch');
 return s.slice(0,a)+`
      const leg=[...(validSequence?.flownLegs||[]),...(validSequence?.remainingLegs||[])].find(p=>p.holdKey===key);
      const variation=win.B737CduSgBridgeV1?.magneticVariation?.(hold);
      // ACT MAP follows the same armed hold geometry as the FMC; MOD/PLAN retain the plan.
      const gs=positive(leg?.turnSpeedKt,hold.speed,planned,previewSpeed);
      const rawAlt=String(performance.CRZ_ALT||''),cruise=/^FL\\d{2,3}$/.test(rawAlt)?Number(rawAlt.slice(2))*100:/^\\d{3,5}$/.test(rawAlt)?Number(rawAlt):null;
      const altitude=[leg?.altitude?.ft,hold.altitudeFt,cruise,0].find(Number.isFinite);
      if(!Number.isFinite(variation)){screen.host.dataset.holdGeometryStatus='MAG_VAR_UNAVAILABLE';return;}
      const livePath=!mod&&mode!=='PLAN'&&live?.key===key&&live.active&&Array.isArray(live.points)&&live.points.length>=2?live.points:null;
      const points=livePath??guidance.holdGeometry({...hold,hold},hold.inbound+variation,gs,altitude,guidance.holdTurnBank?.(gs)??25);
      const estimated=!livePath;
`+s.slice(b);
}
function install(bytes){
 for(const [file,apply] of [[nav,patchNav],[svg,patchSvg],[cockpit,patchHold]]){
  const next=apply(bytes.get(file)?.toString());
  new Function(next);
  bytes.set(file,Buffer.from(next));
 }
}
module.exports={install,patchNav,patchSvg,patchHold};
