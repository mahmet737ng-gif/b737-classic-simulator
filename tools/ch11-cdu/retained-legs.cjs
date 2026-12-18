'use strict';
function installRoute(s){
 function once(a,b){
  if(s.split(a).length!==2)throw Error('Pinned CDU retained LEGS owner mismatch: '+a);
  s=s.replace(a,b);
 }
 const mark='   const [sp,al]=original.split';
 once(mark,`   const prior=sequence(s),retainedRows=prior?.retainedLegPlan;
   const planned=!modified(s)&&s.routeActivated&&prior?.routeRevision===(s.routeRevision??0)&&
    prior.origin===s.active?.ORIGIN&&prior.dest===s.active?.DEST&&Array.isArray(retainedRows)?
    retainedRows.filter(x=>x.ident===leg.ident&&Number.isFinite(x.lat)&&Number.isFinite(x.lon)&&
     validPosition(leg)&&legDistance(x,leg)<.05):[];
   const match=planned.length===1&&all.filter(x=>x.ident===leg.ident).length===1?planned[0]:null;
   const spForecast=Number.isFinite(q?.predictedIasKt)?q:match;
   const altForecast=Number.isFinite(q?.altitudeFt)?q:match;
`+mark);
 once("const predAlt=q&&Number.isFinite(q.altitudeFt)?q.altitudeFt>=ta?'FL'+String(Math.round(q.altitudeFt/100)).padStart(3,'0'):String(Math.round(q.altitudeFt/10)*10):null;",
 "const predAlt=Number.isFinite(altForecast?.altitudeFt)?altForecast.altitudeFt>=ta?'FL'+String(Math.round(altForecast.altitudeFt/100)).padStart(3,'0'):String(Math.round(altForecast.altitudeFt/10)*10):null;");
 once("const predSpeed=q&&Number.isFinite(q.predictedIasKt)?q.speedMode==='MACH'&&Number.isFinite(q.predictedMach)?q.predictedMach.toFixed(3).replace(/^0/,''):String(Math.round(q.predictedIasKt)):null;",
 "const predSpeed=Number.isFinite(spForecast?.predictedIasKt)?spForecast.speedMode==='MACH'&&Number.isFinite(spForecast.predictedMach)?spForecast.predictedMach.toFixed(3).replace(/^0/,''):String(Math.round(spForecast.predictedIasKt)):null;");
 once("),'',shownSp+'/'+shownAlt,", "),match&&((speedMissing&&predSpeed&&spForecast===match)||(altMissing&&predAlt&&altForecast===match))?'PLAN':'',shownSp+'/'+shownAlt,");
 return s;
}
module.exports={installRoute};
