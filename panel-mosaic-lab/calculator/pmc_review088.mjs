// QRH printed PMC OFF adjustment tables for simulator training only.
import {pmcSource} from './pmc-off-source.mjs?v=1';
const source=pmcSource.variants;
const check=(x,s)=>{if(!x)throw new RangeError(s)};const finite=Number.isFinite;
const info=(v,flaps)=>{
 check(Object.hasOwn(source,v),'VARIANT');const s=source[v];
 check(s.group==='500'?[5,15].includes(flaps):[1,5,15].includes(flaps),'FLAPS');
 return s;
};
const tag=(v,s)=>({variant:v,pages:[s.pdf_page],printed_folio:s.folio,simulation_only:true,approved:false,independent_human_review:false,limits_checked:false});
function altitude(s,x){return +(s.higher_includes_boundary?x>=s.altitude_threshold_ft:x>s.altitude_threshold_ft)}
function classify(s,alt,oat){check(finite(alt)&&finite(oat),'INPUT');return altitude(s,alt)*2+ +(oat<=s.temperature_threshold_c)}
const cell=(s,coords,data)=>({kind:'cell',page:s.pdf_page,coords,values:data.map(c=>c.value),proof_cells:data.map(c=>c.box)});
const weightFields=['field','climb','tire','brake_normal','brake_improved'], speedFields=['v1mcg','v1','vr'];
const record=(fields,data)=>Object.fromEntries(fields.map((k,j)=>[k,data[j].value]));
export function pmcWeight(v,{flaps,alt_ft,oat_c},{trace=false}={}){
 const s=info(v,flaps),i=classify(s,alt_ft,oat_c),data=s.weight_rows_kg[i];
 return {...tag(v,s),row:i,delta_kg:record(weightFields,data),
  ...(trace?{lookup_trace:{name:'pmc_weight',fields:weightFields,axes:['alt_ft','oat_c'],node:cell(s,{alt_ft,oat_c},data)}}:{})};
}
export function pmcObstacle(v,{flaps,alt_ft,normal_limit_kg},{trace=false}={}){
 const s=info(v,flaps);
 check(finite(alt_ft)&&finite(normal_limit_kg)&&normal_limit_kg>=30000&&normal_limit_kg<=70000,'OUT_OF_RANGE');
 const j=s.group==='500'?altitude(s,alt_ft)+1:1;
 const n=(normal_limit_kg-30000)/10000,i=Math.floor(n),f=n-i;
 const r=s.obstacle_rows_kg,delta_kg=f===0?r[i][j].value:r[i][j].value+f*(r[i+1][j].value-r[i][j].value);
 const at=k=>cell(s,{normal_limit_kg:r[k][0].value},[r[k][j]]);
 return {...tag(v,s),delta_kg,interpolated:f!==0,...(trace?{lookup_trace:{name:'pmc_obstacle',fields:['delta_kg'],axes:['normal_limit_kg'],node:f===0?at(i):{kind:'between',axis:'normal_limit_kg',x:normal_limit_kg,lo:30000+i*10000,hi:40000+i*10000,values:[delta_kg],lower:at(i),upper:at(i+1)}}}:{})};
}
export function pmcSpeed(v,{flaps,alt_ft,oat_c},{trace=false}={}){
 const s=info(v,flaps),i=classify(s,alt_ft,oat_c),j=s.group==='300_20'?i>>1:i;
 const data=speedFields.map(k=>s.speed_rows_kias[k][j]);
 if(data.some(c=>c===null))return {...tag(v,s),status:'NO_PRINTED_VALUE',delta_kt:null};
 return {...tag(v,s),status:'PRINTED_VALUE',...(trace?{row:i,lookup_trace:{name:'pmc_speed',fields:speedFields,axes:['alt_ft','oat_c'],node:cell(s,{alt_ft,oat_c},data)}}:{}),delta_kt:record(speedFields,data)};
}
export const reviewedPmcTables={variants:Object.fromEntries(Object.entries(source).map(([v,s])=>[v,[s.pdf_page,s.group]]))};
