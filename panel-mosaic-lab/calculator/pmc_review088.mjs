// QRH printed PMC OFF adjustment tables, training only. No operational approval.
const variants={
 '737-500@18500':[410,'500'], '737-500@20000':[584,'500'], '737-500W@18500':[800,'500'],
 '737-300@20000':[630,'300_20'], '737-300W@20000':[454,'300_20'],
 '737-300@22000':[684,'300_22'], '737-300W@22000':[742,'300_22'], '737-400@22000':[520,'400']};
// Each row: lower altitude/hot, lower/cold, upper/hot, upper/cold. Integer kg.
const wt={
 '500':[[-150,-150,-200,-700,-400],[-450,-450,-200,-700,-400],[-1000,-950,-210,-350,-200],[-1100,-1100,-250,-700,-400]],
 '300_20':[[-1450,-2550,-150,-680,-320],[-500,-650,-70,-680,-320],[-1510,-2560,-150,-340,-160],[-780,-930,-70,-340,-160]],
 '300_22':[[0,0,-250,-680,-320],[0,0,-40,-680,-320],[0,0,-220,-680,-320],[-1660,-1990,-140,-340,-160]],
 '400':[[0,0,-250,-400,-160],[0,0,-210,-400,-160],[0,0,-200,-400,-160],[-1660,-1860,-270,-400,-160]]};
const obs={
 '500':[[-3700,-2600,-1500,-400,0],[-6800,-5200,-3600,-2000,-400]],
 '300_20':[[-2200,-3300,-4400,-5500,-6600]],
 '300_22':[[-2300,-3000,-3700,-4400,-5200]],
 '400':[[0,0,0,0,0],[-2400,-2500,-2700,-2900,-3000]]};
// The unprinted speed cells are kept null. Never convert blanks to zeros.
const sp={ '500':[[6,0,0],[6,0,0],null,null], '300_20':[[6,0,0],[6,0,0],[4,0,0],[4,0,0]],'300_22':[[6,0,0],[4,0,0],null,null],'400':[[6,0,0],[4,0,0],[6,0,0],[4,0,1]]};
const check=(x,s)=>{if(!x)throw new RangeError(s)};const finite=Number.isFinite;
const info=(v,flaps)=>{check(Object.hasOwn(variants,v),'VARIANT');const [page,g]=variants[v];check((g==='500'||g==='400')?[5,15].includes(flaps):[1,5,15].includes(flaps),'FLAPS');return {page,g}};
const tag=(v,p)=>({variant:v,pages:[p],simulation_only:true,approved:false,independent_human_review:false,limits_checked:false});
function classify(g,alt,oat){check(finite(alt)&&finite(oat),'INPUT');const high=g==='500'?alt>3000:alt>=5000;const hot=oat>(g==='500'?27:21);return +high*2+ +!hot;}
export function pmcWeight(v,{flaps,alt_ft,oat_c}){const {page,g}=info(v,flaps),i=classify(g,alt_ft,oat_c);return {...tag(v,page),row:i,delta_kg:Object.fromEntries(['field','climb','tire','brake_normal','brake_improved'].map((k,j)=>[k,wt[g][i][j]]))};}
export function pmcObstacle(v,{flaps,alt_ft,normal_limit_kg},{trace=false}={}){const {page,g}=info(v,flaps);check(finite(alt_ft)&&finite(normal_limit_kg)&&normal_limit_kg>=30000&&normal_limit_kg<=70000,'OUT_OF_RANGE');const r=obs[g][+(g==='500'?alt_ft>3000:g==='400'?alt_ft>5000:false)]; const n=(normal_limit_kg-30000)/10000,i=Math.floor(n),f=n-i;return {...tag(v,page),delta_kg:f===0?r[i]:r[i]+f*(r[i+1]-r[i]),interpolated:f!==0,...(trace?{lookup_trace:{name:'pmc_obstacle',fields:['delta_kg'],axes:['normal_limit_kg'],node:f===0?cell(i):{kind:'between',axis:'normal_limit_kg',x:normal_limit_kg,lo:30000+i*10000,hi:40000+i*10000,values:[r[i]+f*(r[i+1]-r[i])],lower:cell(i),upper:cell(i+1)}}}:{})};
 function cell(j){return {kind:'cell',page,coords:{normal_limit_kg:30000+j*10000},values:[r[j]]};}}
export function pmcSpeed(v,{flaps,alt_ft,oat_c},{trace=false}={}){const {page,g}=info(v,flaps),i=classify(g,alt_ft,oat_c),r=sp[g][i];if(r===null)return {...tag(v,page),status:'NO_PRINTED_VALUE',delta_kt:null};return {...tag(v,page),status:'PRINTED_VALUE',...(trace?{row:i}:{}),delta_kt:{v1mcg:r[0],v1:r[1],vr:r[2]}};}
export const reviewedPmcTables={variants,wt,obs,sp};
