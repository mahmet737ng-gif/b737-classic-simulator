'use strict';
// FCOM SHI 11.41.12: RTE LEGS L6 displays RNP/ACTUAL and accepts a manual RNP.
function formatAccuracy(state){
 const q=state.fmcPageInputs?.navigationAccuracy??{},entry=state.active?.RNP_MANUAL_NM;
 const fmt=v=>Number.isFinite(v)&&v>0?v.toFixed(2):'--.--';
 const sample=state.fmcPageInputs?.anpSampleEligible===true&&q.anpNm==null;
 return fmt(entry?Number(entry):q.rnpNm)+'/'+(sample?'0.30NM SAMPLE':fmt(q.anpNm)+'NM');
}
function enterAccuracy(state,core){
 const input=String(state.scratch||'').trim();
 if(input==='DELETE'){delete state.active.RNP_MANUAL_NM;}
 else if(!input){return true;}
 else if(!/^(?:\d{1,2}(?:\.\d{1,2})?|\.\d{1,2})$/.test(input)||Number(input)<=0){
  core.addMessage(state,'INVALID ENTRY');return true;
 }else state.active.RNP_MANUAL_NM=Number(input).toFixed(2);
 state.scratch='';state.message='';return true;
}
function installRoute(source){
 const begin=' function navigationAccuracy(s){';
 const end='\n function legs(s){';
 const i=source.indexOf(begin),j=source.indexOf(end,i);
 const erase="  if(key==='LSK_L6'&&(rte||legPage)&&modified(s)){erase(s);return true;}";
 if(i<0||j<=i||source.lastIndexOf(begin)!==i||source.split(erase).length!==2)
  throw Error('Pinned CDU LEGS RNP owner drift');
 const f=formatAccuracy.toString().replace('function formatAccuracy','function navigationAccuracy');
 const key=enterAccuracy.toString();
 return (source.slice(0,i)+' '+f+'\n '+key+source.slice(j))
  .replace(erase,erase+"\n  if(legPage&&key==='LSK_L6')return enterAccuracy(s,core);");
}
module.exports={formatAccuracy,enterAccuracy,installRoute};
