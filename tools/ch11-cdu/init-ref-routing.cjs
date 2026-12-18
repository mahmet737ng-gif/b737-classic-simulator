'use strict';
// Patch the physical INIT REF key, not the INIT/REF INDEX LSK. The
// embedded CDU already receives the central FMC's qualified position.
const policy=`  const position=st.fmcPageInputs?.position;
  const lat=position?.latitudeDeg,lon=position?.longitudeDeg;
  const hasPosition=position?.quality==='VALID'&&Number.isFinite(lat)&&Number.isFinite(lon)&&
   Math.abs(lat)<=90&&Math.abs(lon)<=180;
  choose(st,pages,!hasPosition?'POS_REF':st.fmcOnGroundVerified===false?'APP_REF':'PERF_INIT');
  return st;`;
function core(s){
 const key=" if(k==='INIT_REF'){",end="\n if(k==='LSK_L1'&&originEntry(st))";
 const start=s.indexOf(key),stop=s.indexOf(end,start);
 if(start<0||stop<0||s.indexOf(key,start+1)>=0||!s.slice(start,stop).includes("st.irsPositionRequired!==true?'PERF_INIT':'POS_INIT'"))
  throw Error('Pinned CDU INIT REF routing owner mismatch');
 const next=s.slice(0,start)+key+'\n'+policy+'\n }'+s.slice(stop);
 new Function(next);return next;
}
module.exports={core,policy};
