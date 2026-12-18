'use strict';

// Simulator ceilings transcribed from Sepehran Airlines SOP Issue 05 Rev 01,
// supplied PDF page 201. The operator-requested FSG/FSQ alias is simulator-only.
const weights=Object.freeze({
 'EP-FSA':[46493,60554], 'EP-FSB':[46493,59000], 'EP-FSF':[46493,52389],
 'EP-FSK':[46493,61688], 'EP-FSQ':[46493,55999],
 'EP-FSI':[47627,58059], 'EP-FSV':[48307,61234], 'EP-FSU':[48307,61234],
 'EP-FSL':[48307,63276], 'EP-FSE':[49713,62822], 'EP-FST':[48307,61915]
});
const core='cdu-standalone-v6/engine/cdu-engine.js';
function exact(source,from,to){
 if(source.split(from).length!==2)throw Error('PERF INIT weight release seam changed: '+from.slice(0,125));
 return source.replace(from,to);
}
function install(bytes){
 let c=bytes.get(core)?.toString();
 if(!c)throw Error('Missing CDU weight calculation owner');
 const head=`const SIM_WEIGHT_LIMITS=${JSON.stringify(weights)};
function perfWeightWarning(s,{gw=null,z=null}={}){
 const registration=String(s.engineInstallation?.registration??'').trim().toUpperCase();
 const tail=registration==='EP-FSG'?'EP-FSQ':registration;
 const limits=Object.hasOwn(SIM_WEIGHT_LIMITS,tail)?SIM_WEIGHT_LIMITS[tail]:null;
 if(!limits)return '';
 if(Number.isFinite(z)&&z*1000-limits[0]>1e-6)return 'MAX ZFW EXCEEDED';
 if(Number.isFinite(gw)&&gw*1000-limits[1]>1e-6)return 'MAX TOW EXCEEDED';
 return '';
}
// Keep precision for a ZFW derived from live fuel; the CDU field remains tenths.
const perfStoredMass=v=>/^\\d{1,3}(?:\\.\\d{1,6})?$/.test(String(v??''))?Number(v):null;
function perfDerivedMass(v){
 const shown=v.toFixed(1);
 return Math.abs(Number(shown)-v)<1e-8?shown:v.toFixed(6);
}
`;
 c=exact(c,'const PERF_KEYS=new Set(',head+'const PERF_KEYS=new Set(');
 c=exact(c,"gw0=perfNum(parts[0]),z0=perfNum(perfValue(s,'ZFW'))","gw0=perfStoredMass(parts[0]),z0=perfStoredMass(perfValue(s,'ZFW'))");
 c=exact(c,"const tripReady=/^[A-Z]{4}$/","const weightWarning=perfWeightWarning(s,{gw,z});\n const tripReady=!weightWarning&&/^[A-Z]{4}$/");
 c=exact(c,"return {gw,z,cg,f,crz,trip,isa,oat,trans,wind,res,ci,ready:gw","return {gw,z,cg,f,crz,trip,isa,oat,trans,wind,res,ci,weightWarning,ready:!weightWarning&&gw");
 c=exact(c,"if(d.f.n===null||d.z===null||d.z<=0)return false;","if(d.f.n===null||d.z===null||d.z<=0||d.weightWarning)return false;");
 c=exact(c,"s.active.ZFW=d.z.toFixed(1);","s.active.ZFW=perfDerivedMass(d.z);");
 c=exact(c,"  const old=d.gw===null?'':d.gw.toFixed(1);","  const warning=g===null?'':perfWeightWarning(s,{gw:g,z:d.f.n===null?null:g-d.f.n});\n  if(warning){addMessage(s,'INVALID ENTRY');return true;}\n  const old=d.gw===null?'':perfDerivedMass(d.gw);");
 c=exact(c,"patch.ZFW=(g-d.f.n).toFixed(1);","patch.ZFW=perfDerivedMass(g-d.f.n);");
 c=exact(c,"  patch[k]=n.toFixed(1);if(k==='ZFW')","  if(k!=='RESERVES'){\n   const candidate=k==='ZFW'?{z:n,gw:d.f.n===null?null:n+d.f.n}:d.z!==null?{z:d.z,gw:d.z+n}:{gw:d.gw,z:d.gw===null?null:d.gw-n};\n   const warning=perfWeightWarning(s,candidate);if(warning){addMessage(s,'INVALID ENTRY');return true;}\n  }\n  patch[k]=n.toFixed(1);if(k==='ZFW')");
 c=exact(c,"  const keys=executableKeys(st);","  const keys=executableKeys(st);\n  if(keys.some(f=>['GW_CG','ZFW','FUEL'].includes(f))){\n   const warning=perfData(st).weightWarning;if(warning){addMessage(st,'INVALID ENTRY');return st;}\n  }");
 bytes.set(core,Buffer.from(c));
}
module.exports={install,weights,core};
