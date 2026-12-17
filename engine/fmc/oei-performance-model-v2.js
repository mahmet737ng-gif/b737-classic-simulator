/* QRH-anchored continuous OEI performance surface, simulation only.
 * Sources: QRH Rev06 engine-inop tables; FCOM 11.31/11.42; AFM 4.11
 * and FPPM enroute methodology (not numerical transfer from 737-400).
 * All computed points are derived, not certified AFM or net obstacle paths.
 */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;if(root)root.B737OeiPerformanceModelV2=api;})(typeof globalThis==='object'?globalThis:null,function(){
 'use strict';
 const f=Number.isFinite,C=(x,a,b)=>Math.max(a,Math.min(b,x)),G=9.80665,K=.514444,FT=.3048,S=91.04,RAD=Math.PI/180;
 const params=Object.freeze({version:'OEI_SURFACE_2',areaM2:S,cd0:.024,k:.036,flapDragPerDeg:.0015,gearDrag:.012,asymmetricDragN:6500,thrustLapse:.72,ramMin:.50,n1Exponent:1.25,packOffFactor:1.018,extraPackFactor:.982,highFlowFactor:.988,apuKgHr:90,criterionFpm:100,maxAltitudeFt:37000,simulationOnly:true});
 const unique=a=>[...new Set(a)];
 const lerp=(a,b,t)=>a+(b-a)*t;
 const validRow=r=>Array.isArray(r)&&typeof r.at(-1)==='string'&&!/review_required|approx|estimate|partial|anomaly/i.test(r.at(-1))&&r.slice(0,-2).every(f);
 function density(h,isa){const meters=C(h,-1000,41000)*FT,t0=288.15-.0065*Math.min(11000,meters),p=101325*Math.pow(t0/288.15,5.25588)*Math.exp(-Math.max(0,meters-11000)*G/(287.05287*216.65));return {p,t:Math.max(150,t0+isa),ratio:p/(287.05287*Math.max(150,t0+isa))/1.225};}
 function air(kias,h,isa){const d=density(h,isa),q=101325*(Math.pow(1+.2*Math.pow(kias/661.4788,2),3.5)-1),mach=Math.sqrt(5*(Math.pow(1+q/d.p,2/7)-1));return {mach,tasKt:mach*Math.sqrt(1.4*287.05287*d.t)/K,densityRatio:d.ratio,tatC:d.t*(1+.2*mach*mach)-273.15};}
 function forces(mass,ias,h,isa,flaps=0,gear=0,bank=0){
  const at=air(ias,h,isa),v=Math.max(at.tasKt*K,35),q=.5*1.225*Math.pow(Math.max(ias*K,30),2),w=mass*G;
  const cl=w/(q*S*Math.max(.5,Math.cos(bank*RAD)));
  const drag=q*S*(params.cd0+params.k*cl*cl+params.flapDragPerDeg*C(flaps,0,40)+params.gearDrag*C(gear,0,1))+params.asymmetricDragN;
  return {...at,v,w,drag,lapse:Math.pow(Math.max(.12,at.densityRatio),params.thrustLapse)*C(1-v/480,params.ramMin,1)};
 }
 const power=n=>Math.pow(C((n-22)/78,0,1.3),params.n1Exponent);
 // Interpolation inside source support, bounded extension outside it. All
 // extension points are explicitly marked DERIVED_EXTENSION, never QRH cells.
 function line(rows,x,key,fields){
  if(!rows.length)return null;
  const a=rows.slice().sort((p,q)=>p[key]-q[key]);
  if(a.length===1)return {...a[0],extended:x!==a[0][key]};
  let j=a.findIndex(p=>p[key]>=x);if(j<0)j=a.length-1;else if(j===0)j=1;
  const p=a[j-1],q=a[j],t=C((x-p[key])/(q[key]-p[key]||1),-1.5,2.5);
  return {...Object.fromEntries(fields.map(k=>[k,lerp(p[k],q[k],t)])),[key]:x,pages:unique([...(p.pages||[]),...(q.pages||[])]),extended:x<a[0][key]||x>a.at(-1)[key]};
 }
 function create({tables,core,reviewed,oeiLrcCapability}){
  const byVariant=new Map(),cache=new Map(),nearbyCache=new Map(),profileCache=new Map();
  for(const [id,t]of Object.entries(tables||{})){
   if(t.name!=='oei_driftdown')continue;
   const rows=t.records.filter(validRow).map(r=>({startKg:r[0],isa:r[1],levelKg:r[2],speedKt:r[3],altitudeFt:r[4],pages:[r.at(-2)]}));
   if(!rows.length)continue;
   const groups=unique(rows.map(r=>r.isa)).sort((a,b)=>a-b).map(isa=>({isa,rows:rows.filter(r=>r.isa===isa)}));
   const bank={variant:t.variant,groups,rows,sourcePages:unique(rows.flatMap(r=>r.pages)),tables:{}};
   for(const name of ['oei_lrc','oei_lrc_capability','n1_MCT_INITIAL','n1_MCT_OEI','bleed_MCT_INITIAL_engine_ai','bleed_MCT_INITIAL_engine_wing_ai','bleed_MCT_OEI_engine_ai','bleed_MCT_OEI_engine_wing_ai']){
    const tab=tables[t.variant+'/'+name];if(tab)bank.tables[name]={...tab,records:tab.records.filter(r=>validRow(r)&&!(name==='n1_MCT_OEI'&&(t.variant.endsWith('@22000')?r[0]===27000&&r[1]===240&&r[2]===10:r[0]===18000&&r[1]===240&&r[2]===-30)))};
   }
   byVariant.set(t.variant,bank);
  }
  function database(){return {schema:'B737_OEI_DERIVED_DATABASE_V2',parameters:params,sourcePolicy:'QRH_SAME_VARIANT_ONLY; AFM_4.11_AND_FPPM_METHOD_ONLY; NO_NET_PATH_CERTIFICATION',variants:[...byVariant.values()].map(b=>({variant:b.variant,driftNodes:b.rows.length,levelMassRangeKg:[Math.min(...b.rows.map(r=>r.levelKg)),Math.max(...b.rows.map(r=>r.levelKg))],isaNodes:b.groups.map(g=>g.isa),sourcePages:b.sourcePages,sourceTableCounts:Object.fromEntries(Object.entries(b.tables).map(([k,t])=>[k,t.records.length]))}))};}
  function lookup(bank,name,x,{forceDerived=false}={}){
   if(!forceDerived)try{const r=core.lookup(bank.variant,name,x);return {...r,method:'QRH_INTERPOLATED'};}catch(e){if(!(e instanceof RangeError))throw e;}
   const t=bank.tables[name];if(!t?.records.length)return null;
   // Inverse-distance interpolation of closest valid same-variant cells.
   // Used only for gaps or extrapolation; no damaged printed cell is restored.
   const scales={mass_kg:4000,alt_ft:4000,isa_delta_c:5,tat_c:10,kias:20};
   const bins={mass_kg:50,alt_ft:100,isa_delta_c:.1,tat_c:.2,kias:1};
   const input=Object.fromEntries(t.axes.map(k=>[k,Math.round(x[k]/(bins[k]||1))*(bins[k]||1)]));
   const key=JSON.stringify([bank.variant,name,forceDerived,input]);if(nearbyCache.has(key))return nearbyCache.get(key);
   const dist=r=>t.axes.reduce((a,k,i)=>a+Math.pow((input[k]-r[i])/(scales[k]||1),2),0);
   const nearby=t.records.map(r=>({r,d:dist(r)})).filter(v=>f(v.d)).sort((a,b)=>a.d-b.d).slice(0,4);
   if(!nearby.length)return null;
   const w=nearby.map(v=>1/Math.max(.00001,v.d)),sum=w.reduce((a,b)=>a+b,0);
   const values=Object.fromEntries(t.fields.map((k,i)=>[k,nearby.reduce((a,v,j)=>a+v.r[t.axes.length+i]*w[j],0)/sum]));
   const result={values,pages:unique(nearby.map(v=>v.r.at(-2))),method:'DERIVED_NEARBY_VALID_CELLS'};if(nearbyCache.size>1200)nearbyCache.clear();nearbyCache.set(key,result);return result;
  }
  function anchor(bank,mass,isa,mode='levelKg'){
   const groups=bank.groups.map(g=>{const r=line(g.rows,mass,mode,['startKg','levelKg','speedKt','altitudeFt']);return {...r,isa:g.isa};});
   const x=Math.max(isa,groups[0].isa),r=line(groups,x,'isa',['startKg','levelKg','speedKt','altitudeFt']);
   return {...r,speedKt:C(r.speedKt,150,300),altitudeFt:C(r.altitudeFt,-1000,params.maxAltitudeFt),extended:r.extended||groups.some(g=>g.extended)};
  }
  function mct(bank,h,ias,isa,engineAI,wingAI){
   const at=air(ias,h,isa),initial=h>=27000&&at.mach>=.735;
   const mode=initial?'MCT_INITIAL':'MCT_OEI',key=JSON.stringify([bank.variant,mode,Math.round(h/100)*100,Math.round(ias),Math.round(isa*10)/10,engineAI,wingAI]);
   if(cache.has(key))return cache.get(key);
   const inp={alt_ft:h,tat_c:at.tatC,engines:1,packs:'AUTO',engine_ai:!!(engineAI||wingAI),wing_ai:!!wingAI,...(initial?{mach:.74}:{kias:ias})};
   let ret=null;try{const r=reviewed.n1(bank.variant,mode,inp);ret={n1Pct:r.n1_pct,pages:r.pages,method:'QRH_MCT'};}catch(e){if(!(e instanceof RangeError))throw e;}
   if(!ret){
    const base=lookup(bank,'n1_'+mode,{alt_ft:h,tat_c:at.tatC,...(initial?{}:{kias:ias})},{forceDerived:true});
    if(base){const correction=engineAI||wingAI?lookup(bank,'bleed_'+mode+'_'+(wingAI?'engine_wing_ai':'engine_ai'),{alt_ft:h}):null;
     ret={n1Pct:C(base.values.n1_pct+(correction?.values.delta_n1_pct??0),70,105),pages:unique([...base.pages,...(correction?.pages||[])]),method:'DERIVED_MCT_SCHEDULE'};
    }
   }
   if(cache.size>1500)cache.clear();cache.set(key,ret);return ret;
  }
  function point(x){
   const bank=byVariant.get(x.variant),mass=x.massKg,h=x.altitudeFt,ias=x.iasKt,isa=x.isa;
   if(!bank||!['LT','RT'].includes(x.side)||![mass,h,ias,isa].every(f)||mass<30000||mass>75000||h< -1000||h>41000||ias<80||ias>400||isa< -50||isa>50)return null;
   const ref=anchor(bank,mass,isa),planned=anchor(bank,mass,isa,'startKg');
   const engineAI=x.engineAI===true||x.wingAI===true,wingAI=x.wingAI===true;
   const cap=engineAI?lookup(bank,'oei_lrc_capability',{mass_kg:mass,isa_delta_c:isa}):null;
   const penalty=engineAI?Math.max(0,cap?.values?.[wingAI?'engine_wing_ai_penalty_ft':'engine_ai_penalty_ft']??0):0;
   // QRH anti-ice LRC ceiling penalties are used as a model proxy for the
   // drift reference; not asserted to be printed drift-down corrections.
   const refH=C(ref.altitudeFt-penalty,-1000,37000),speed=ref.speedKt;
   const a=forces(mass,speed,refH,isa),p=forces(mass,ias,h,isa,x.flapActual??0,x.gearExtension??0,x.bankDeg??0);
   const referenceMct=mct(bank,refH,speed,isa,engineAI,wingAI),localMct=mct(bank,h,ias,isa,engineAI,wingAI);
   if(!referenceMct||!localMct)return null;
   const n1=f(x.n1Pct)?C(x.n1Pct,0,115):localMct.n1Pct;
   const count=Number.isInteger(x.packCount)?C(x.packCount,0,2):x.packs==='OFF'?0:1;
   const bleed= count===0?params.packOffFactor:count===2?params.extraPackFactor:1;
   const packFactor=bleed*(x.packs==='HIGH'||x.highPack===true?params.highFlowFactor:1);
   const mctAtRef=a.drag+a.w*(params.criterionFpm*FT/60)/a.v;
   // Anchor thrust to residual climb at the same mass and lapse with density,
   // ram drag and temperature. At lower levels, blend in LRC equilibrium
   // from the printed N1/speed pair; preserve the exact reference point.
   const baseMax=mctAtRef*p.lapse/a.lapse;
   const l=lookup(bank,'oei_lrc',{mass_kg:mass,alt_ft:h});
   let mctThrust=baseMax;
   if(l&&h<refH){
    const lk=l.values.kias,ln=l.values.n1_pct;
    if(f(lk)&&lk>0&&f(ln)&&power(ln)>.05){
     const la=forces(mass,lk,h,isa),localAtLrc=mct(bank,h,lk,isa,false,false);
     if(localAtLrc){
      const implied=la.drag*power(localAtLrc.n1Pct)/power(ln)*p.lapse/la.lapse;
      const t=C((refH-h)/10000,0,1),blend=t*t*(3-2*t)*.65;
      mctThrust=lerp(baseMax,C(implied,.65*baseMax,1.45*baseMax),blend);
     }
    }
   }
   mctThrust*=packFactor;
   const thrust=mctThrust*power(n1)/Math.max(.03,power(localMct.n1Pct));
   const signed=(thrust-p.drag)*p.v/p.w*60/FT,mctSigned=(mctThrust-p.drag)*p.v/p.w*60/FT;
   const fuel=l?.values?.ff_kg_h_eng,ln=l?.values?.n1_pct;
   const fuelKgHr=f(fuel)&&f(ln)&&power(ln)>.01?Math.max(0,fuel*C(.3+.7*power(n1)/power(ln),.12,2.1)):null;
   return {schema:'B737_OEI_POINT_V2',quality:'QRH_CALIBRATED_MODEL',variant:x.variant,failedSide:x.side,altitudeFt:h,massKg:mass,isa,iasKt:ias,mach:p.mach,tasKt:p.tasKt,densityRatio:p.densityRatio,velocityMps:p.v,
    driftSpeedKt:planned.speedKt,plannedLevelOffFt:C(planned.altitudeFt-penalty,-1000,37000),plannedLevelOffMassKg:planned.levelKg,instantaneous100FpmAltitudeFt:refH,referenceSpeedKt:speed,antiIcePenaltyProxyFt:penalty,
    mctN1Pct:localMct.n1Pct,n1Pct:n1,mctThrustN:mctThrust,thrustN:thrust,dragN:p.drag,signedExcessFpm:C(signed,-12000,12000),mctExcessFpm:C(mctSigned,-12000,12000),fuelFlowKgHr:fuelKgHr,apuFuelKgHr:x.apuRunning===true?params.apuKgHr:0,
    sourcePages:unique([...ref.pages,...planned.pages,...referenceMct.pages,...localMct.pages,...(l?.pages||[]),...(cap?.pages||[])]).sort((a,b)=>a-b),
    provenance:{anchor:ref.extended||planned.extended?'DERIVED_EXTENSION':'INTERPOLATED_QRH_ANCHOR',mct:localMct.method,lrc:l?.method??'UNAVAILABLE',antiIce:engineAI?'LRC_PENALTY_AS_DRIFT_PROXY':'OFF',packs:x.packCount!=null||x.packs?'MODELED_PACK_CORRECTION':'ONE_PACK_ASSUMPTION',configuration:'EXISTING_SIMULATOR_DRAG_POLAR',certification:'SIMULATION_ONLY'}};
  }
  function profile(x){
   const key=JSON.stringify([x.variant,x.side,Math.round(x.massKg/100),Math.round(x.altitudeFt/200),Math.round(x.isa*10),Math.round((x.iasKt??0)/2),Math.round((x.headwindKt??0)/2),x.engineAI,x.wingAI,x.packs,x.packCount,x.highPack,x.apuRunning,Math.round((x.flapActual??0)*10),Math.round((x.gearExtension??0)*100),Math.round(x.bankDeg??0)]);
   if(profileCache.has(key))return profileCache.get(key);
   const first=point(x);if(!first)return null;
   let h=x.altitudeFt,m=x.massKg,t=0,airNm=0,groundNm=0,burn=0,reason='TIME_LIMIT',rows=[];
   const target=Math.min(h,first.plannedLevelOffFt),wind=f(x.headwindKt)?C(x.headwindKt,-150,150):0;
   for(let i=0;i<181;i++){
    const p=point({...x,altitudeFt:h,massKg:m,iasKt:first.driftSpeedKt,n1Pct:undefined});if(!p){reason='OUTSIDE_MODEL';break;}
    const rate=p.mctExcessFpm,flow=p.fuelFlowKgHr===null?null:p.fuelFlowKgHr+p.apuFuelKgHr;
    rows.push({altitudeFt:h,massKg:m,elapsedSec:t,airNm,groundNm,fuelBurnKg:burn,iasKt:first.driftSpeedKt,tasKt:p.tasKt,n1Pct:p.mctN1Pct,signedRateFpm:rate,fuelFlowKgHr:flow});
    if(h<=target+1){reason='PLANNED_LEVEL_OFF';break;}
    if(rate>=-25){reason='CONSTANT_SPEED_EQUILIBRIUM';break;}
    if(flow===null){reason='FUEL_MODEL_UNAVAILABLE';break;}
    const dt=Math.min(30,(h-target)/(-rate)*60);if(!f(dt)||dt<=0){reason='NO_PROGRESS';break;}
    h=Math.max(target,h+rate*dt/60);t+=dt;airNm+=p.tasKt*dt/3600;groundNm+=Math.max(0,p.tasKt-wind)*dt/3600;
    const kg=flow*dt/3600;burn+=kg;m-=kg;if(m<30000){reason='OUTSIDE_MODEL_MASS';break;}
   }
   const result={schema:'B737_OEI_PROFILE_V2',quality:'QRH_CALIBRATED_MODEL',variant:x.variant,failedSide:x.side,sourcePages:first.sourcePages,reason,targetAltitudeFt:target,finalAltitudeFt:h,elapsedSec:t,airNm,groundNm,fuelBurnKg:burn,rows,simulationOnly:true,notNetObstaclePath:true};
   if(profileCache.size>=24)profileCache.delete(profileCache.keys().next().value);profileCache.set(key,result);return result;
  }
  return Object.freeze({database,point,profile});
 }
 return Object.freeze({create,params,air,forces});
});
