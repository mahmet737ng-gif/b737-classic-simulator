/* B737 Classic TAKEOFF REF entry contract: Sepehran FCOM 11.40.54–57.
 * Aircraft flap controls remain independent of the CDU reference entry. */
(function(root,factory){
 'use strict';
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 if(root){root.CDU_TAKEOFF_REF_V1=api;if(root.CDU_PAGES)api.install(root.CDU_PAGES);}
})(typeof globalThis==='object'?globalThis:null,function(){
 'use strict';
 const speeds=['V1','VR','V2'];
 function estimate(st,key){const r=st.fmcPageInputs?.takeoffReference;if(!r||r.quality!=='TRAINING_ESTIMATE'||!['VR','V2'].includes(key)||st.fmcOnGroundVerified===false||Number(st.active.FLAPS||5)!==r.flaps||Object.keys(st.pending||{}).some(k=>['GW_CG','ZFW','OAT','FLAPS','ORIGIN','SEL_TEMP','TO_DERATE'].includes(k)))return null;const oat=/^([+-]?\d+)(?:°?C)?$/i.exec(String(st.active.OAT??'').trim());if(oat&&Number(oat[1])!==r.oatC)return null;return Number.isFinite(r[key])?r[key]:null;}
 function install(pages){
  const first=pages?.TAKEOFF?.rows?.[0],last=pages?.TAKEOFF?.rows?.[5];
  if(first?.[0]?.field==='FLAPS')return true;
  if(first?.[0]?.field!=='OAT'||first?.[1]?.field!=='V1'||!last?.[1]||last[1].label)return false;
  // Retain simulator OAT access on this page as well as N1 LIMIT.
  last[1]={...first[0],lsk:'R6'};
  first[0]={lsk:'L1',label:'FLAPS',field:'FLAPS',format:'TAKEOFF_FLAPS',
   required:false,source_verification:'FCOM_11.40.57'};
  return true;
 }
 function enter(st,item,addMessage,validate){
  if(st.page!=='TAKEOFF'||!['FLAPS',...speeds].includes(item.field))return false;
  const f=item.field,flaps=f==='FLAPS';
  const value=String(st.scratch??'').trim();
  if(!value){const stored=st.active[f]??(flaps?'5':'');const advisory=estimate(st,f);if(stored)st.scratch=String(stored);else if(advisory!==null){st.scratch=String(advisory);st.message='';}else addMessage(st,'INVALID ENTRY');return true;}
  if(value!=='DELETE'&&!(flaps?/^(1|5|15)$/.test(value):validate('SPEED',value))){
   addMessage(st,'INVALID ENTRY');return true;
  }
  if(flaps){
   const next=value==='DELETE'?'5':value;
   if(next!==(st.active.FLAPS||'5')){
    const had=speeds.some(k=>Boolean(st.active[k]||st.pending[k]));
    for(const k of speeds){delete st.active[k];delete st.pending[k];}
    if(had)addMessage(st,'TAKEOFF SPEEDS DELETED');
    else st.message='';
   }else st.message='';
   st.active.FLAPS=next;
  }else{
   if(value==='DELETE')delete st.active[f];
   else st.active[f]=String(Number(value));
   st.message='';
  }
  delete st.pending[f];st.scratch='';
  return true;
 }
 return Object.freeze({install,enter,estimate});
});
