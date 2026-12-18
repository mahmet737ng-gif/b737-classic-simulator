'use strict';
// Preserve the post-runway source branch as a read-only procedure review.
// Navigation, VNAV, fuel and flight-control consumers still get input.legs only.
function once(s,a,b){
 if(s.split(a).length!==2)throw Error('Missed approach overlay drift: '+a.slice(0,100));
 return s.replace(a,()=>b);
}
function nav(s){
 s=once(s,"   return legs.filter((l,i)=>!i||JSON.stringify(l)!==JSON.stringify(legs[i-1]));",
 "   return {rawLegs:legs.filter((l,i)=>!i||JSON.stringify(l)!==JSON.stringify(legs[i-1])),missedRawLegs:q.kind==='APP'?(v.missed||[]):[]};");
 s=once(s,'  const rawLegs=unique[0];','  const {rawLegs,missedRawLegs}=unique[0];');
 s=once(s,'transition_options:item.transitions,rawLegs,segments:[{events}]','transition_options:item.transitions,rawLegs,missedRawLegs,segments:[{events}]');
 s=once(s,' return {version:VERSION,sourceOnly:true,fmcExecutable:false,runway,input};',`
 const missed=kind==='APP'&&Array.isArray(source.missedRawLegs)?source.missedRawLegs:[];
 const rw=source.rawLegs.at(-1),start=rw?.Type==='Runway'?{lat:Number(rw.Latitude),lon:Number(rw.Longitude)}:null;
 const previous=source.rawLegs.slice(0,-1).reverse().find(x=>x.Type==='Normal'&&coord({lat:Number(x.Latitude),lon:Number(x.Longitude)}));
 const inbound=previous&&coord(start)?E.bearing({lat:Number(previous.Latitude),lon:Number(previous.Longitude)},start):null;
 const altFt=rw?.Altitude!=null&&String(rw.Altitude).trim()!==''?Number(rw.Altitude):null;
 const missedInput=missed.length&&coord(start)?{airport,kind:'MISSED',runway,start,altFt,
  headingMag:Number.isFinite(inbound)?(inbound-input.performance.variationDeg+360)%360:null,
  legs:missed,missedApproach:true}:null;
 return {version:VERSION,sourceOnly:true,fmcExecutable:false,runway,input,...(missedInput?{missedInput}:{})};`);
 s=once(s," const model={...result,profile:'TRAINING_PREVIEW_AIRAC_2611'};",`
 const branch=p.missedInput;
 const missed=branch?E.build({...branch,performance:{...perf,rollNm:0}}):null;
 const model={...result,...(missed?{missed:{...missed,sourceOnly:true,fmcExecutable:false}}:{}),profile:'TRAINING_PREVIEW_AIRAC_2611'};`);
 s=once(s,"   const end=local(origin,l);straight(end,l);mark(l,end);h=wrap(hold.inbound+p.variationDeg);afterConditional=false;ground=false;continue;",`
   const end=local(origin,l);straight(end,l);mark(l,end);h=wrap(hold.inbound+p.variationDeg);
   if(input.missedApproach){
    const tas=hold.speed??speedFor(l),rr=radius(tas,b),out=wrap(h+180),turn=hold.dir==='L'?'Left':'Right';
    const a=toHeading(end,h,out,rr,turn),outEnd=add(a.end,mul(v(out),hold.dist??tas*hold.time/60));
    const z=toHeading(outEnd,out,h,rr,turn);
    segment('HOLD',[...a.points,outEnd,...z.points.slice(1),end],l,{published:true});
   }
   afterConditional=false;ground=false;continue;`);
 // Carry the same training climb model through typed fixed/intercept legs.
 // This is a geometric preview, never aircraft state or a crossing clearance.
 s=once(s,"   if(!valid(l)){breakAt('INVALID_FIX',l);continue;}let end=local(origin,l);",
  "   if(!valid(l)){breakAt('INVALID_FIX',l);continue;}let end=local(origin,l),missedFrom=pos;");
 s=once(s,"   if(l.type==='Runway'&&l.alt>0)alt=l.alt;else alt=null;",
  "   if(l.type==='Runway'&&l.alt>0)alt=l.alt;else if(input.missedApproach&&missedFrom&&Number.isFinite(alt))alt+=norm(sub(end,missedFrom))*60*p.vsFpm/speedFor(l);else alt=null;");
 s=once(s,"   if(!pos||wanted===null||!Number.isFinite(alt)||!Number.isFinite(l.alt)||l.alt<=alt){breakAt('ALTITUDE_PREDICTION_NEEDS_CLIMB_STATE',l);continue;}",
  "   if(input.missedApproach&&pos&&wanted!==null&&Number.isFinite(alt)&&Number.isFinite(l.alt)&&l.alt<=alt){mark({...l,ident:'('+l.alt+')'},pos,true);afterConditional=true;continue;}\n   if(!pos||wanted===null||!Number.isFinite(alt)||!Number.isFinite(l.alt)||l.alt<=alt){breakAt('ALTITUDE_PREDICTION_NEEDS_CLIMB_STATE',l);continue;}");
 return once(s,"afterConditional=true;alt=null;continue;",
  "afterConditional=true;if(input.missedApproach&&Number.isFinite(alt))alt+=d*60*p.vsFpm/speedFor(l);else alt=null;continue;");
}
function ehsi(s){
 const bundled=s.includes('options.suppressActiveRoute');
 if(bundled)s=once(s,"(!options.suppressActiveRoute||g.kind==='RUNWAY')","(!options.suppressActiveRoute||g.kind==='RUNWAY'||g.kind==='APP'&&g.program?.missedInput)");
 const hidden=bundled?"layer.stage==='ACT'&&options.suppressActiveRoute&&g.kind==='APP'":"false";
 s=once(s,'     for(const leg of model.segments){',`
     const missed=model.missed?.segments||[],missedOnly=${hidden};
     for(const leg of [...(missedOnly?[]:model.segments),...missed.map(l=>({...l,missed:true}))]){`);
 s=once(s,"'stroke-dasharray':layer.dash,'data-trajectory-leg':leg.type,","'stroke-dasharray':leg.missed?'5 5':layer.dash,'data-trajectory-leg':leg.type,\n       'data-missed-approach':leg.missed?'true':null,");
 const points=bundled?'(model?.fixes||g.fixes||[])':'(g.fixes||[])';
 if(!bundled)s=once(s,'const model=g.program?Trajectory?.trajectory?.(g.program,flight):null;',
  "const model=g.program?.version==='IRAN-ROUTE-PREVIEW-V2'?globalThis.B737IranRoutePreviewV2?.trajectory(g.program,flight):g.program?Trajectory?.trajectory?.(g.program,flight):null;");
 s=once(s,'    for(const point of '+points+'.slice(0,150)){',`
    const missedFixes=model?.missed?.fixes?.filter(p=>!p.estimated)||[];
    const fixList=[...(${hidden}?[]:${points}),...missedFixes.filter((p,i)=>!missedFixes.slice(0,i)
     .some(q=>q.ident===p.ident&&Math.abs(q.lat-p.lat)<.00001&&Math.abs(q.lon-p.lon)<.00001))];
    for(const point of fixList.slice(0,150)){`);
 return s;
}
function cdu(s){
 s=once(s,'function sourceProcedureLegs(s,snap,kind,airport){','function sourceProcedureLegs(s,snap,kind,airport,includeMissed=false){');
 s=once(s,'function visibleLegs(s){','function visibleLegs(s,includeMissed=false){');
 s=once(s,"app=sourceProcedureLegs(s,source,'APP',dest);","app=sourceProcedureLegs(s,source,'APP',dest,includeMissed);");
 s=once(s,'const all=visibleLegs(s),q=sequence(s);','const all=visibleLegs(s,true),q=sequence(s);');
 s=once(s,"previousGap?'':hold?'HOLD AT '+angle:angle","previousGap?'':hold?'HOLD AT '+angle:leg.missedStart?'MISSED APP':angle");
 s=once(s,"if(l&&!l.gap&&!l.conditional){s.scratch=l.ident;","if(l&&!l.gap&&!l.conditional&&!l.missedPreview){s.scratch=l.ident;");
 s=once(s,"const matches=leg?.ident?p?.waypoints?.filter(w=>w.ident===leg.ident)||[]:[];","if(leg?.missedPreview){core.addMessage(s,'KEY INACTIVE');return true;}\n    const matches=leg?.ident?p?.waypoints?.filter(w=>w.ident===leg.ident)||[]:[];");
 s=once(s,'   const typed=pilotGeometryLegs(g,key);\n   if(typed)return [...result,...',`
   const typed=pilotGeometryLegs(g,key);
   if(includeMissed&&typed&&kind==='APP'&&Array.isArray(program?.missedInput?.legs)){
    const missed=pilotGeometryLegs({...g,program:{...program,missedInput:null,input:{...program.input,...program.missedInput}}},key)||[];
    const branch=missed.map((row,i)=>{
     const raw=program.missedInput.legs[row.rawIndex??i];
     return {...row,missedPreview:true,missedStart:i===0,missedHold:(raw?.Type??raw?.type)==='Hold'&&!!row.publishedRaw,
      publishedRaw:null,publishedGeometry:null,publishedIndex:null};
    });
    return [...result,...typed,...branch];
   }
   if(typed)return [...result,...`);
 s=once(s,"if(q?.ended===true)offset=all.length;", "if(q?.ended===true){const branch=all.findIndex(l=>l.missedPreview);offset=branch>=0?branch:all.length;}");
 s=once(s,".filter(({l})=>l.ident===q.activeIdent);",".filter(({l})=>!l.missedPreview&&l.ident===q.activeIdent);");
 s=once(s,"   const activeMatch=sequence(s)?","   const activeMatch=!leg.missedPreview&&(sequence(s)?");
 s=once(s,"&&leg.ident===activeIdent:index===0;","&&leg.ident===activeIdent:index===0);");
 s=once(s,"const hold=holdList(s).some(","const hold=leg.missedHold||holdList(s).some(");
 s=once(s,"   const shown=displayedLegs(s),displayIndex=(legs(s).number-1)*5+Number(key[5])-1,index=displayIndex+shown.offset,leg=shown.all[displayIndex];",
 "   const shown=displayedLegs(s),displayIndex=(legs(s).number-1)*5+Number(key[5])-1,index=displayIndex+shown.offset,leg=shown.all[displayIndex];\n   if(leg?.missedPreview){if(s.scratch)core.addMessage(s,'INVALID ENTRY');return true;}");
 s=once(s,"if(item.publishedRaw||!all.at(-1).sourceOnly","if(item.missedHold||item.publishedRaw||!all.at(-1).sourceOnly");
 // Never collapse the first missed fix into a same-name normal approach fix.
 return once(s,"if(item.ident&&all.at(-1)?.ident===item.ident&&!item.gap&&!item.conditional",
 "if(item.ident&&all.at(-1)?.ident===item.ident&&!!item.missedPreview===!!all.at(-1)?.missedPreview&&!item.gap&&!item.conditional");
}
function install(bytes){
 for(const [path,apply] of [['engine/fmc/iran-navdata-client-v2.js',nav],
  ['panel-mosaic-lab/cockpit/cdu-sg-ehsi-preview-v1.js',ehsi],
  ['panel-mosaic-lab/cockpit/desktop-bundle-d98e6f1d2a33c62b.js',ehsi],
  ['cdu-standalone-v6/engine/ch11-route-pages-v1.js',cdu]]){
  const next=apply(String(bytes.get(path)));new Function(next);bytes.set(path,Buffer.from(next));
 }
}
module.exports={install,nav,ehsi,cdu};
