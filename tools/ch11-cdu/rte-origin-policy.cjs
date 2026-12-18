'use strict';
// Unified trainer selection: ORIGIN is optional on RTE. This is separate
// from departure procedures, position evidence, and destination checks.
function once(s,a,b){
 if(s.split(a).length!==2)throw Error('RTE origin policy seam changed: '+a.slice(0,115));
 return s.replace(a,()=>b);
}
function route(s){
 s=once(s,`  return !s.routeActivated&&!modified(s)&&/^[A-Z]{4}$/.test(entered(s,'ORIGIN'))&&
   /^[A-Z]{4}$/.test(entered(s,'DEST'))&&entered(s,'ORIGIN')!==entered(s,'DEST')&&`,`  const origin=entered(s,'ORIGIN'),dest=entered(s,'DEST');
  return !s.routeActivated&&!modified(s)&&(origin===''||/^[A-Z]{4}$/.test(origin))&&
   /^[A-Z]{4}$/.test(dest)&&origin!==dest&&`);
 s=once(s,`pair('ORIGIN',entered(s,'ORIGIN')||'□□□□','DEST',entered(s,'DEST')||'□□□□')`,
  `pair('ORIGIN',entered(s,'ORIGIN')||'-----','DEST',entered(s,'DEST')||'□□□□')`);
 s=once(s,"return name?field(side,name,limits[name],line===1):null;",
  "return name?field(side,name,limits[name],name==='DEST'):null;");
 // Existing protection for replacing ORIGIN remains. When clearing the
 // optional header field, clear its dependent runway/SID, not the populated
 // destination and enroute entries. Never infer an origin from the GPS.
 s=once(s,"    for(const name of new Set([...Object.keys(s.active),...Object.keys(draft)]))\n     if(isRouteField(name)&&name!=='ORIGIN')draft[name]='';",
  "    if(input==='DELETE'){draft.RUNWAY='';draft.SID='';}\n    else for(const name of new Set([...Object.keys(s.active),...Object.keys(draft)]))\n     if(isRouteField(name)&&name!=='ORIGIN')draft[name]='';");
 return s;
}
function prompt(s){
 s=once(s,"RTE:['ORIGIN','DEST']","RTE:['DEST']");
 s=once(s,"  const field=cell.field;","  const field=cell.field;\n  if(page==='RTE'&&field==='ORIGIN')return 'OPTIONAL';\n  if(page==='RTE'&&field==='DEST')return 'REQUIRED';");
 return once(s,"  const n=LENGTH[cell.format]||5;","  const n=page==='RTE'&&cell.field==='ORIGIN'?5:LENGTH[cell.format]||5;");
}
function metadata(s){
 if(s.startsWith('window.CDU_PAGES=')){
  return once(s,'"label":"ORIGIN","required":true,"status":"TRAINER_IMPLEMENTATION","field":"ORIGIN","format":"ICAO","lsk":"L1"',
   '"label":"ORIGIN","required":false,"status":"TRAINER_IMPLEMENTATION","field":"ORIGIN","format":"ICAO","lsk":"L1"');
 }
 const definition=JSON.parse(s);
 const pair=definition.pages?.RTE?.rows?.[0];
 if(pair?.[0]?.field!=='ORIGIN'||pair?.[1]?.field!=='DEST'||pair[1].required!==true)
  throw Error('RTE static metadata fields drifted');
 if(pair[0].required!==true)throw Error('RTE origin metadata source drifted');
 pair[0].required=false;
 return JSON.stringify(definition,null,2)+'\n';
}
function core(s){
 return once(s,"function activateStagedRoute(st,pages){",
  "function activateStagedRoute(st,pages){ if(!validate('ICAO',readValue(st,'DEST','RTE'))){addMessage(st,'ENTER DESTINATION');return false;} ");
}
module.exports={route,prompt,metadata,core};
