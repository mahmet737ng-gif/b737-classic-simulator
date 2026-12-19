'use strict';
// Load the simulator fault owner and install narrow seams in pinned CDU code.
const fs=require('node:fs'),path=require('node:path');
const core='cdu-standalone-v6/engine/cdu-engine.js';
const source='engine/fmc/software-exception-v1.js';
const ui='panel-mosaic-lab/cockpit/fmc-software-exception-instructor-v1.js';
const cockpit='panel-mosaic-lab/cockpit/index.html';
const host='panel-mosaic-lab/cockpit/desktop-bundle-a7262b13b5fc72a5.js';
function once(s,a,b){
 if(!s||s.split(a).length!==2)throw Error('FCOM 11.32.8 missing seam: '+a);
 return s.replace(a,b);
}
function patchCore(s){
 s=once(s,"filter(k=>st.pending[k]!==st.active[k]).length","filter(k=>st.pending[k]!==st.active[k]||k==='CI'&&st.softwareException?.status==='DEGRADED'&&st.softwareException.ciEntered===true).length");
 const entry=" if(st.scratch==='DELETE'){ if(Object.prototype.hasOwnProperty.call(st.pending,f)||st.active[f])";
 s=once(s,entry," if(f==='CI'&&st.softwareException?.status==='DEGRADED'&&st.scratch!=='DELETE'&&st.scratch&&validate('CI_CL',st.scratch)){st.pending.CI=clean(st.scratch);st.softwareException.ciEntered=true;st.scratch='';st.message='';return;}\n"+entry);
 const complete="   if(st.softwareException?.status==='DEGRADED'&&st.softwareException.ciEntered===true&&validate('CI_CL',st.pending.CI))st.softwareException={...st.softwareException,status:'READY',alert:null,ciEntered:false,serial:st.softwareException.serial+1};";
 if(s.includes('function executableKeys(st)')){
  const ci="  if(!validate('CI_CL',input))return bad();patch[k]=String(Number(input));";
  s=once(s,ci,ci+"\n  if(s.softwareException?.status==='DEGRADED'){s.pending.CI=patch[k];s.softwareException.ciEntered=true;s.scratch='';s.message='';return true;}");
  s=once(s,"filter(k=>st.pending[k]!==st.active[k]&&(!routeField(st,k)||routeExecAuthorized(st)))",
   "filter(k=>(st.pending[k]!==st.active[k]||k==='CI'&&st.softwareException?.status==='DEGRADED'&&st.softwareException.ciEntered===true)&&(!routeField(st,k)||routeExecAuthorized(st)))");
  const exec="  if(keys.length||st.routeActivationArmed===true){";
  s=once(s,exec,exec+"\n"+complete.replace("if(st.softwareException","if(keys.includes('CI')&&st.softwareException"));
 }else{
  const exec=" if(k==='EXEC'){\n  if(pendingCount(st)){";
  s=once(s,exec,exec+"\n"+complete);
 }
 new Function(s);return s;
}
function install({bytes,root}){
 for(const f of [source,ui]){const data=fs.readFileSync(path.join(root,f));new Function(String(data));bytes.set(f,data);}
 bytes.set(core,Buffer.from(patchCore(String(bytes.get(core)))));
 bytes.set(host,Buffer.from(once(String(bytes.get(host)),"completeRta:event=>fmcSession.completeRta(event)","completeRta:event=>fmcSession.completeRta(event),reportSoftwareException:event=>fmcSession.reportSoftwareException(event)")));
 bytes.set(cockpit,Buffer.from(once(String(bytes.get(cockpit)),'</body>','<script defer src="../../'+source+'?v=FCOM11328-001"></script><script defer src="./fmc-software-exception-instructor-v1.js?v=FCOM11328-001"></script></body>')));
}
module.exports={install,patchCore};
