/* B737 Classic FIX INFO, FCOM 11.42.23-.24 and 11.42.77-.80.
 * Read-only training geometry from the currently qualified, EXEC'd route;
 * never commands LNAV, joins route breaks, or invents clock/altitude. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;if(root)root.B737FixInfoV2=api;})(typeof globalThis==='undefined'?null:globalThis,function(){
 'use strict';
 const R=3440.065,rad=Math.PI/180,n=Number.isFinite,wrap=x=>(x+360)%360,tol=1e-8;
 const ok=p=>p&&n(p.lat)&&n(p.lon)&&Math.abs(p.lat)<=90&&Math.abs(p.lon)<=180&&(p.lat!==0||p.lon!==0);
 function inverse(a,b){const x=(b.lat-a.lat)*rad,y=(b.lon-a.lon)*rad,aa=a.lat*rad,bb=b.lat*rad;
  const h=Math.sin(x/2)**2+Math.cos(aa)*Math.cos(bb)*Math.sin(y/2)**2;
  return {distance:2*R*Math.asin(Math.min(1,Math.sqrt(Math.max(0,h)))),
   trueRadial:wrap(Math.atan2(Math.sin(y)*Math.cos(bb),Math.cos(aa)*Math.sin(bb)-Math.sin(aa)*Math.cos(bb)*Math.cos(y))/rad)};
 }
 function destination(a,bearing,miles){const p=a.lat*rad,l=a.lon*rad,g=bearing*rad,d=miles/R,q=Math.asin(Math.sin(p)*Math.cos(d)+Math.cos(p)*Math.sin(d)*Math.cos(g));
  return {lat:q/rad,lon:wrap((l+Math.atan2(Math.sin(g)*Math.sin(d)*Math.cos(p),Math.cos(d)-Math.sin(p)*Math.sin(q)))/rad+180)-180};
 }
 function entry(value){
  const s=String(value??'').trim();
  if(/^\d{1,3}$/.test(s)&&Number(s)<=360)return {kind:'RADIAL',value:Number(s)%360,display:String(Number(s)).padStart(3,'0')};
  if(/^\/\d{1,3}(?:\.\d)?$/.test(s)&&Number(s.slice(1))>0&&Number(s.slice(1))<=999.9)return {kind:'DISTANCE',value:Number(s.slice(1)),display:s};
  return null;
 }
 const interpolate=(a,b,t)=>n(a)&&n(b)?a+(b-a)*t:null;
 function relative(fix,point,mag){if(!ok(fix)||!ok(point)||!n(mag))return null;const p=inverse(fix,point);
  return {radial:wrap(p.trueRadial-mag),distance:p.distance};}
 function remaining(s){
  const f=s?.fmcPageInputs,q=f?.sequence??f?.guidance?.sequence,p=f?.position;
  const ac=p?.quality==='VALID'?{lat:p.latitudeDeg,lon:p.longitudeDeg,alt:f?.airData?.quality==='VALID'?f.airData.pressureAltitudeFt:null,time:f.clockUtcMs}:null;
  if(!ok(ac)||s.fmcOnGroundVerified!==false||s.routeActivated!==true||q?.origin!==(s.active?.ORIGIN??'')||q?.dest!==s.active?.DEST||q.routeRevision!==(s.routeRevision??0)||q.ended||q.blocked||!Array.isArray(q.remainingLegs))return [];
  const forecast=f.trainingPerformance,waypoints=forecast?.routeRevision===q.routeRevision&&forecast.origin===q.origin&&forecast.dest===q.dest?
   forecast.quality==='TRAINING_ESTIMATE'?forecast.waypoints:forecast.progressPrefix?.source==='VERIFIED_REACHABLE_PREFIX'?forecast.progressPrefix.waypoints:null:null;
  const segments=[];let a=ac,dist=0;
  for(const leg of q.remainingLegs){
   // A directed turn needs its full curved trace, not a fictional chord.
   if(leg.type!=='FIX'||!ok(leg)||leg.turnDir)break;
   const hit=waypoints?.find?.(p=>p.index===leg.index&&p.ident===leg.ident&&ok(p)&&inverse(p,leg).distance<.1);
   const b={lat:leg.lat,lon:leg.lon,alt:hit?.altitudeFt,time:hit?.etaMs};
   const g=inverse(a,b);
   if(g.distance>tol){segments.push({a,b,distance:g.distance,start:dist,course:g.trueRadial});dist+=g.distance;}
   a=b;
   if(leg.holdKey||/^RW\d{2}[LRC]?$/.test(leg.ident??'')||segments.length>=250)break;
  }
  return segments;
 }
 function solve(fix,segments,criteria,mag){
  if(!ok(fix)||!criteria||(criteria.kind==='RADIAL'&&!n(mag)))return null;
  let lastCross=null;
  const xy=p=>{const a=inverse(fix,p),h=a.trueRadial*rad;return {x:a.distance*Math.sin(h),y:a.distance*Math.cos(h)};};
  for(const line of segments){
   // Great-circle subdivisions keep the local intersection model accurate
   // along enroute segments; bearing/radius from the selected fix is spherical.
   const count=Math.max(1,Math.min(96,Math.ceil(line.distance/12)));
   for(let j=0;j<count;j++){
    const p0=j/count,p1=(j+1)/count,a=xy(j?destination(line.a,line.course,line.distance*p0):line.a),
     b=xy(j+1===count?line.b:destination(line.a,line.course,line.distance*p1)),dx=b.x-a.x,dy=b.y-a.y,dd=dx*dx+dy*dy;
    if(dd<=tol)continue;
    const foot=-(a.x*dx+a.y*dy)/dd;let ts=[];
    if(criteria.kind==='DISTANCE'){
     const v=criteria.value**2-(a.x*a.x+a.y*a.y-dd*foot*foot);
     if(v>=-tol){const root=Math.sqrt(Math.max(0,v)/dd);ts=[foot-root,foot+root];}
    }else if(criteria.kind==='RADIAL'){
     const h=(criteria.value+mag)*rad,x=Math.sin(h),y=Math.cos(h),cross=dx*y-dy*x;
     if(Math.abs(cross)>tol){const t=(a.y*x-a.x*y)/cross;if((a.x+dx*t)*x+(a.y+dy*t)*y>=0)ts=[t];}
    }else if(criteria.kind==='ABEAM'){
     if(foot>=-tol&&foot<=1+tol)ts=[foot];
    }
    for(const t of ts){
     if(t<-tol||t>1+tol)continue;
     const f=(j+Math.min(1,Math.max(0,t)))/count,dtg=line.start+line.distance*f;
     // At/past the present aircraft station do not select the old intersection.
     if(dtg<=.02||lastCross!==null&&Math.abs(lastCross-dtg)<.01)continue;
     lastCross=dtg;
     const point=destination(line.a,line.course,line.distance*f),g=inverse(fix,point);
     const value={point,distance:g.distance,radial:n(mag)?wrap(g.trueRadial-mag):null,dtg,altitude:interpolate(line.a.alt,line.b.alt,f),
      time:interpolate(line.a.time,line.b.time,f),kind:criteria.kind};
     return value;
    }
   }
  }
  return null;
 }
 const pad=(v,length)=>String(v).padStart(length,'0');
 function radDis(x,places=0){if(!x||!n(x.radial)||!n(x.distance))return '';const scale=10**places,r=(Math.round(x.radial*scale)%(360*scale))/scale,v=pad(r.toFixed(places),places?4+places:3);
  return v+'/'+x.distance.toFixed(places);}
 function eta(time){if(!n(time))return '';const d=new Date(Math.round(time/6000)*6000);return pad(d.getUTCHours(),2)+pad(d.getUTCMinutes(),2)+'.'+Math.floor(d.getUTCSeconds()/6);}
 function page(s,variation){
  const page=s.subpage===2?2:1,fix=s.fixInfo?.[page],ship=s.fmcPageInputs?.position;
  const position=ship?.quality==='VALID'?{lat:ship.latitudeDeg,lon:ship.longitudeDeg}:null;
  const mag=ok(fix)?variation?.(fix):null,course=remaining(s);
  const items=Array.from({length:3},(_,i)=>{const e=entry(fix?.entries?.[i])||(i===2&&fix?{kind:'ABEAM'}:null);return {entry:e,hit:solve(fix,course,e,mag)};});
  return {page,fix,relative:relative(fix,position,mag),items};
 }
 function copy(s,model,index){
  const h=model.items[index]?.hit,text=radDis(h,1);
  if(!text||!model.fix||h.distance<=0)return false;
  const value=model.fix.ident+text;
  s.scratch=value;s.message='';s.fixCopiedReference={input:value,point:{ident:model.fix.ident,lat:model.fix.lat,lon:model.fix.lon}};
  s.fixLastCopy={page:model.page,value};return true;
 }
 function coordinate(p){
  const format=(x,axis)=>{const abs=Math.abs(x),minutes=Math.round(abs*600),degrees=Math.floor(minutes/600),m=(minutes%600/10).toFixed(1);
   return (axis?(x<0?'W':'E'):(x<0?'S':'N'))+pad(degrees,axis?3:2)+'°'+pad(m,4);};
  return format(p.lat,false)+' '+format(p.lon,true);
 }
 function frequency(p){
  if(p?.type==='NDB')return n(p.frequencyKHz)?p.frequencyKHz.toFixed(1):'';
  const f=p?.frequencyMHz;return p?.type&&n(f)?f.toFixed(2).replace(/0$/,''):'';
 }
 function draw(svg,info,{project,anchor,offset,range,variation,enabled,fmcState}){
  const before=svg.querySelector('[data-fmc-fix-info]');if(!enabled||!ok(anchor)||typeof project!=='function'||typeof offset!=='function'){before?.remove();return;}
  const values=Object.values(info??{}).filter(ok),q=fmcState?.fmcPageInputs?.sequence,rough=p=>p.map(x=>Math.round(x*100)/100);
  const key=JSON.stringify([values,Math.round(anchor.lat*5000),Math.round(anchor.lon*5000),range,rough(project(1,0)),rough(project(0,1)),q?.routeRevision,q?.activeIndex]);
  if(before?.getAttribute('data-signature')===key)return;
  before?.remove();if(!values.length)return;
  const doc=svg.ownerDocument,ns='http://www.w3.org/2000/svg';
  function elem(parent,tag,atts){const node=doc.createElementNS(ns,tag);for(const [k,v] of Object.entries(atts))node.setAttribute(k,String(v));parent.appendChild(node);return node;}
  const rangeId=(svg.id||'ehsi')+'-route-range',clip=svg.querySelector('[id="'+rangeId+'"]')?rangeId:(svg.id||'ehsi')+'-plot';
  const g=elem(svg,'g',{'data-fmc-fix-info':'true','data-signature':key,'pointer-events':'none','clip-path':'url("#'+clip+'")'});
  const xy=p=>{const d=offset(anchor,p);return project(d.x,d.y);};
  for(const fix of values){const [x,y]=xy(fix),style={stroke:'#37fa68',fill:'none','stroke-width':1.5};
   if(!n(x)||!n(y))continue;
   elem(g,'circle',{cx:x,cy:y,r:6,...style,'data-fix-ident':fix.ident});
   elem(g,'text',{x:x+8,y:y-6,fill:'#37fa68','font-size':12,'font-family':'monospace'}).textContent=fix.ident;
   const mag=variation?.(fix);
   if(!entry(fix.entries?.[2])&&fmcState){
    const abeam=solve(fix,remaining(fmcState),{kind:'ABEAM'},mag);
    if(abeam){const [toX,toY]=xy(abeam.point);if(n(toX)&&n(toY))elem(g,'line',{x1:x,y1:y,x2:toX,y2:toY,...style,'stroke-dasharray':'5 5','data-fix-entry':'ABEAM'});}
   }
   for(const e of (fix.entries??[]).map(entry).filter(Boolean)){
    let points;
    if(e.kind==='DISTANCE'){
     const d=inverse(fix,anchor).distance;if(Math.abs(d-e.value)>range*2&&d>range*2)continue;
     points=Array.from({length:73},(_,i)=>destination(fix,i*5,e.value));
    }else{
     if(!n(mag))continue;
     const len=inverse(fix,anchor).distance+range*1.6;
     points=Array.from({length:25},(_,i)=>destination(fix,e.value+mag,len*i/24));
    }
    const d=points.map((p,i)=>(i?'L':'M')+xy(p).map(v=>Math.round(v*10)/10).join(' ')).join(' ');
    if(!d.includes('NaN'))elem(g,'path',{d,...style,'stroke-dasharray':'5 5','data-fix-entry':e.kind});
   }
  }
 }
 return Object.freeze({ok,inverse,destination,entry,relative,remaining,solve,radDis,eta,page,copy,coordinate,frequency,draw});
});
