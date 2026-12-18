// QRH PI offline training, not dispatch / real aircraft. No certification.
import {createPerformance} from './performance.mjs?v=102';
const check=(x,s)=>{if(!x)throw new RangeError(s)};
const finite=Number.isFinite;
const tag={simulation_only:true,approved:false,independent_human_review:false,limits_checked:false};
const gaTemp=[[55,58],[50,53],[45,48],[40,43],[35,38],[30,33],[25,28],[20,23],[15,18],[10,13],[5,8],[0,3],[-10,-8],[-20,-18],[-30,-28],[-40,-38],[-50,-48]].reverse();
function gaTemperature(oat_c){
 const a=gaTemp;check(finite(oat_c)&&oat_c>=a[0][0]&&oat_c<=a.at(-1)[0],'OUT_OF_RANGE');
 const i=a.findIndex(r=>r[0]>=oat_c),h=a[i];
 if(h[0]===oat_c)return {tat_c:h[1],upper:h};
 const l=a[i-1];
 return {tat_c:l[1]+(h[1]-l[1])*(oat_c-l[0])/(h[0]-l[0]),lower:l,upper:h};
}
// These two columns belong to the same printed Go-around %N1 table as
// the base lookup, on all seven source pages. Conversion is a first stage.
function gaTemperatureTrace(conversion,oat_c,page){
 const {tat_c,lower,upper}=conversion;
 const cell=([value,tat])=>({kind:'cell',page,coords:{oat_c:value},values:[tat]});
 return {name:'ga_oat_to_tat',axes:['oat_c'],fields:['tat_c'],node:lower?
  {kind:'between',axis:'oat_c',x:oat_c,lo:lower[0],hi:upper[0],values:[tat_c],lower:cell(lower),upper:cell(upper)}:cell(upper)};
}
export function createReviewed090(base,review,drift,{allowProvisional=false,normalizePrintedDecimal=false,trace=false}={}){
 check(allowProvisional===true,'TRAINING_REVIEW_OPT_IN_REQUIRED');
 const sha=base.meta.sources.QRH.sha256;
 check(review.meta.source_sha256===sha&&drift.meta.source_sha256===sha,'SOURCE_MISMATCH');
 const tables=structuredClone({...base.tables,...review.tables,...drift.tables});
 const decimalNotes=[];
 for(const t of Object.values(review.tables).filter(t=>t.name==='n1_MCT_INITIAL')){
  const r=tables[t.variant+'/'+t.name].records.find(r=>r.at(-1)==='printed_958_review_required');
  if(r&&normalizePrintedDecimal){r[2]=95.8;r[4]='training_decimal_normalization_printed_958';decimalNotes.push({variant:t.variant,page:r[3],printed:'958',normalized:95.8});}
 }
 const core=createPerformance({...base,tables});
 const read=(v,n,x)=>({...core.lookup(v,n,x,{trace}),...tag});
 function corrections(v,mode,{alt_ft,tat_c,engines,packs,engine_ai,wing_ai}){
  check(['CLB','GA','MCT_INITIAL','MCT_OEI'].includes(mode),'MODE');
  check([1,2].includes(engines)&&['AUTO','OFF','HIGH'].includes(packs)&&typeof engine_ai==='boolean'&&typeof wing_ai==='boolean','CONFIG');
  check(mode!=='CLB'||engines===2,'CLB_CONFIG');check(!mode.startsWith('MCT')||(engines===1&&packs==='AUTO'),'MCT_CONFIG');
  check(mode==='GA'||!wing_ai||engine_ai,'ANTI_ICE_CONFIG');
  // Validate applicability even when no correction requested. Printed chart correction axes only.
  const prefix='bleed_'+mode+'_';const axis=mode==='GA'?{tat_c}:{alt_ft};
  const ref=read(v,prefix+(mode==='GA'?'packs_off':'engine_ai'),axis);
  const parts=[];const values={};
  function add(k){const r=read(v,prefix+k,axis);parts.push(r);values[k]=r.values.delta_n1_pct;}
  if(packs!=='AUTO')add('packs_'+packs.toLowerCase());
  if(mode==='GA'){if(wing_ai)add(engines===1?'wing_ai_OEI':'wing_ai_aEO');}
  else if(engine_ai)add(wing_ai?'engine_wing_ai':'engine_ai');
  return {...tag,variant:v,mode,corrections:values,...(trace?{correction_tables:parts.map(p=>p.lookup_trace)}:{}),delta_n1_pct:Object.values(values).reduce((a,b)=>a+b,0),pages:[...new Set([...(parts.length?parts:[ref]).flatMap(r=>r.pages)])],interpolated:parts.some(r=>r.interpolated)};
 }
 function n1(v,mode,x){
  check(x&&typeof x==='object','INPUT');const {alt_ft,tat_c,oat_c,engines,packs,engine_ai,wing_ai,mach,kias}=x;
  check(finite(alt_ft),'INPUT');check(mode!=='GA'||(finite(tat_c)!==finite(oat_c)),'GA_TAT_OR_OAT');
  check(mode==='GA'||oat_c===undefined,'OAT_ONLY_FOR_GA');
  check(mode==='MCT_INITIAL'?mach===.74:mach===undefined,'MACH_CONFIG');
  check(mode==='MCT_OEI'?finite(kias):kias===undefined,'KIAS_CONFIG');
  const temperature=mode==='GA'&&finite(oat_c)?gaTemperature(oat_c):null;
  const tat=temperature?.tat_c??tat_c;check(finite(tat),'TAT');
  const c=corrections(v,mode,{alt_ft,tat_c:tat,engines,packs,engine_ai,wing_ai});
  // Keep the published 737-300/20K cell; unrelated review safeguards remain.
  const a={alt_ft,tat_c:tat};if(mode==='MCT_OEI')a.kias=kias;
  const r=read(v,'n1_'+mode,a);const base_n1_pct=r.values.n1_pct;
  const anomaly=(mode==='MCT_INITIAL'&&r.quality.some(q=>q.includes('normalization')))?decimalNotes.filter(x=>x.variant===v):[];
  const schedule=mode==='CLB'?(alt_ft<=10000?'250 KIAS':alt_ft>=15000&&alt_ft<=25000?'280 KIAS':alt_ft>=30000?'M0.74':'BETWEEN_PUBLISHED_SPEED_SCHEDULES'):mode==='MCT_INITIAL'?'M0.74':mode==='MCT_OEI'?'KIAS':'GO_AROUND';
  return {...tag,...c,...(trace?{proof_tables:[r.lookup_trace,...c.correction_tables],
   ...(temperature&&r.pages.length===1?{input_lookup_trace:gaTemperatureTrace(temperature,oat_c,r.pages[0])}:{})}:{}),base_n1_pct,n1_pct:base_n1_pct+c.delta_n1_pct,tat_c:tat,schedule,source_normalizations:anomaly,pages:[...new Set([...c.pages,...r.pages])],interpolated:c.interpolated||r.interpolated,quality:r.quality};
 }
 // MCT OEI base tables contain known suspect source numbers even where the old table did not block them.
 for(const t of Object.values(tables).filter(t=>t.name==='n1_MCT_OEI')){
  if(t.variant==='737-300@20000')continue;
  const high=t.variant.endsWith('@22000');const row=t.records.find(r=>high?r[0]===27000&&r[1]===240&&r[2]===10:r[0]===18000&&r[1]===240&&r[2]===-30);
  check(row,'SOURCE_MISMATCH');row[3]=null;row[5]='source_anomaly_review_required';
 }
 function driftTime(v,x){
  const a=Object.hasOwn(x,'air_nm'),g=Object.hasOwn(x,'ground_nm');check(a!==g,'DISTANCE_INPUT');
  check(a?!Object.hasOwn(x,'headwind_kt'):finite(x.headwind_kt),'WIND_INPUT');
  const d=a?null:read(v,'drift_air_nm',{ground_nm:x.ground_nm,headwind_kt:x.headwind_kt});
  const air_nm=a?x.air_nm:d.values.air_nm;const r=read(v,'drift_time_only',{air_nm});
  return {...tag,variant:v,...(trace?{proof_tables:[d?.lookup_trace,r.lookup_trace].filter(Boolean)}:{}),air_nm,time_min:r.values.time_min,pages:[...new Set([...(d?.pages??[]),...r.pages])],interpolated:r.interpolated||!!d?.interpolated,source_normalizations:[]};
 }
 return {read,n1,corrections,driftTime};
}
