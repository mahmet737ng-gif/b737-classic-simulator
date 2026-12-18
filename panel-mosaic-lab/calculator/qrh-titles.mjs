// Display taxonomy from FLYSEPEHRAN QRH Rev.06, PI-QRH Table of Contents
// (e.g. 737-500/18.5K PDF 364–366). Printed table/row qualifiers follow the
// source plates, not internal dataset names or calculation identifiers.
export const sections=['General','Advisory Information','Engine Inoperative','PMC Off','Gear Down'];
const groups={
 normal:'Normal Configuration Landing Distance',
 all_flaps_up:'ALL FLAPS UP LANDING',
 antiskid:'ANTISKID INOPERATIVE',
 jammed:'JAMMED OR RESTRICTED FLIGHT CONTROLS',
 le_transit:'LEADING EDGE FLAPS TRANSIT',
 hyd_a:'LOSS OF SYSTEM A',
 hyd_b:'LOSS OF SYSTEM B',
 manual_reversion:'MANUAL REVERSION or LOSS OF SYSTEM A AND SYSTEM B',
 engine_inop:'ONE ENGINE INOPERATIVE LANDING',
 stabilizer_trim:'STABILIZER TRIM INOPERATIVE',
 te_asym:'TRAILING EDGE FLAP ASYMMETRY',
 te_disagree:'TRAILING EDGE FLAP DISAGREE',
 te_flaps_up:'TRAILING EDGE FLAPS UP LANDING'
};
export const landingGroups=Object.keys(groups);
const withFlaps={jammed:15,le_transit:15,hyd_b:15,manual_reversion:15,engine_inop:15,stabilizer_trim:15};
const item=(section,rank,heading,detail)=>({section:sections[section],rank,heading,detail,
 title:detail?heading+' / '+detail:heading});
const general=(n,...x)=>item(0,n,...x),advisory=(n,...x)=>item(1,n,...x),
 oei=(n,...x)=>item(2,n,...x),pmc=(n,...x)=>item(3,n,...x),gear=(n,...x)=>item(4,n,...x);
const brake='Recommended Brake Cooling Schedule';
const u='Flight With Unreliable Airspeed / Turbulent Air Penetration';
const drift='Driftdown/LRC Cruise Range Capability';
const diversion='Long Range Cruise Diversion Fuel and Time';
const enroute='220 KIAS Enroute Fuel and Time';
const climb='Max Climb %N1',ga='Go-around %N1',initial='Initial Max Continuous %N1',continuous='Max Continuous %N1';
const lrcControl='Long Range Cruise Control',lrcCapability='Long Range Cruise Altitude Capability';
const gearCapability='220 KIAS Cruise Altitude Capability',takeoffN1='Takeoff %N1';
const referenceEnergy='Reference Brake Energy Per Brake (Millions of Foot Pounds)';
const adjustedEnergy='Adjusted Brake Energy Per Brake (Millions of Foot Pounds)';
const noReverse='No Reverse Thrust',twoReverse='Two Engine Detent Reverse Thrust';
const brakeRows={rto:'RTO MAX MAN',manual:'MAX MAN',max_auto:'MAX AUTO',ab3:'AUTOBRAKE 3',ab2:'AUTOBRAKE 2',ab1:'AUTOBRAKE 1'};
const fixed={
 'maneuver':general(10,'Recommended Maneuvering Speeds'),
 'n1:CLB':general(20,climb),'n1:GA':general(30,ga),
 'brake':advisory(20,brake),'coolBti':advisory(21,brake,'BRAKE TEMPERATURE INDICATOR READING'),
 'taxi':advisory(22,brake,'Total Energy'),
 'n1:MCT_INITIAL':oei(0,initial),'n1:MCT_OEI':oei(10,continuous),
 'drift':oei(20,'Driftdown Speed/Level Off Altitude'),
 'driftRange':oei(30,drift),'driftTime':oei(31,drift,'Driftdown/Cruise Fuel and Time / Time'),
 'oeiCapability':oei(40,lrcCapability),'oeiFuel':oei(50,lrcControl,'Fuel Flow'),
 'route:diversion':oei(60,diversion),
 'pmcWeight':pmc(0,'Takeoff Weight Adjustments'),'pmcObstacle':pmc(10,'Obstacle Limit Weight Adjustments'),
 'pmcSpeed':pmc(20,'Takeoff Speeds Adjustments'),
 'gear':gear(0,gearCapability),'route:gear':gear(20,enroute)
};
const secondary={
 brake_reference:advisory(23,brake,referenceEnergy),
 drift_air_nm:oei(32,drift,'Ground to Air Miles Conversion'),
 drift_fuel_only:oei(33,drift,'Driftdown/Cruise Fuel and Time'),
 oei_lrc:oei(51,lrcControl),oei_lrc_capability:oei(41,lrcCapability,'Tabulated Values'),
 oei_holding_flaps_up:oei(70,'Holding','Flaps Up'),gear_hold:gear(40,'Holding','Flaps Up'),
 gear_cruise:gear(10,'220 KIAS Cruise Control'),gear_descent:gear(30,'Descent at 220 KIAS'),
 pmc_off_n1_auto:pmc(30,takeoffN1,'Packs On (Auto)'),pmc_off_n1_off:pmc(31,takeoffN1,'Packs Off')
};
const phaseRows={climb:'Climb',cruise:'Cruise',descent:'Descent',holding:'Holding',terminal:'Terminal Area',final:'Final Approach',go_around:'Go-Around (1500 FT)'};
const bleedKinds={packs_off:'ENGINE BLEED TO PACKS OFF',packs_high:'PACKS HIGH',engine_ai:'ENGINE ANTI-ICE ON',
 engine_wing_ai:'ENGINE AND WING ANTI-ICE ON',wing_ai_OEI:'WING ANTI-ICE ON (One Engine Inoperative)',wing_ai_aEO:'WING ANTI-ICE ON (All Engines Operating)'};

const traceAliases={n1_CLB:'n1:CLB',n1_GA:'n1:GA',n1_MCT_INITIAL:'n1:MCT_INITIAL',n1_MCT_OEI:'n1:MCT_OEI',
 pmc_weight:'pmcWeight',pmc_obstacle:'pmcObstacle',pmc_speed:'pmcSpeed'};
export function qrhTitle(id,variant=''){
 if(Object.hasOwn(traceAliases,id))id=traceAliases[id];
 if(id==='brake_cooling_a')return advisory(20,brake,'Cooling Time (Minutes) - Category A Brakes');
 if(id==='brake_cooling_bti_a')return fixed.coolBti;
 if(Object.hasOwn(fixed,id))return fixed[id];
 if(id.startsWith('landing:')){
  const g=id.slice(8);if(!Object.hasOwn(groups,g))return null;
  const title=groups[g]+(withFlaps[g]?' (Flaps '+withFlaps[g]+')':'');
  return advisory(landingGroups.indexOf(g),title);
 }
 const name=id.startsWith('raw:')?id.slice(4):id;
 if(Object.hasOwn(secondary,name))return secondary[name];
 let m=/^(diversion|gear)_(air_nm|reference|adjust)$/.exec(name);
 if(m){
  const [,type,key]=m;
  const suffix=type==='diversion'&&/^737-300/.test(variant)?'Adjustment (1000 KG)':'Adjustments (1000 KG)';
  const label={air_nm:'Ground to Air Miles Conversion',reference:'Reference Fuel and Time Required at Check Point',adjust:'Fuel Required '+suffix}[key];
  const order={air_nm:1,reference:2,adjust:3}[key];
  return type==='gear'?gear(20+order,enroute,label):oei(60+order,diversion,label);
 }
 m=/^brake_(none|two)_(rto|manual|max_auto|ab[123])$/.exec(name);
 if(m)return advisory(24+(m[1]==='two'?6:0)+Object.keys(brakeRows).indexOf(m[2]),brake,
  adjustedEnergy+' / '+(m[1]==='none'?noReverse:twoReverse)+' / '+brakeRows[m[2]]);
 m=/^bleed_(MCT_INITIAL|MCT_OEI|CLB|GA)_(.+)$/.exec(name);
 if(m&&Object.hasOwn(bleedKinds,m[2])){
  const headings={CLB:climb,GA:ga,MCT_INITIAL:initial,MCT_OEI:continuous};
  const sub=m[1]==='MCT_OEI'?'Anti-Ice Adjustments':m[1]==='MCT_INITIAL'?'%N1 Adjustment for Engine Bleeds':'%N1 Adjustments for Engine Bleeds';
  return m[1].startsWith('MCT')?oei(m[1]==='MCT_INITIAL'?1:11,headings[m[1]],sub+' / '+bleedKinds[m[2]]):
   general(m[1]==='CLB'?21:31,headings[m[1]],sub+' / '+bleedKinds[m[2]]);
 }
 m=/^vref_f(15|30|40)$/.exec(name);
 if(m)return general(40,'VREF','Flaps '+m[1]);
 m=/^uas_(go_around|climb|cruise|descent|holding|terminal|final)(?:_(.+))?$/.exec(name);
 if(m){
  const value=m[2];
  const label=!value?'':value==='M073'?' (.73M)':value==='280'?' (280 KIAS)':
   value==='f0'?' / Flaps Up':' / Flaps '+value.slice(1);
  return general(Object.keys(phaseRows).indexOf(m[1]),u,phaseRows[m[1]]+label);
 }
 return null;
}

const asym={1:'(1 ≤ Flap Lever <15)',15:'(Flap Lever 15 or 25)',30:'(Flap Lever 30)'};
const disagree={1:'(1 ≤ Indicated Flaps <15)',15:'(15 ≤ Indicated Flaps <30)',30:'(30 ≤ Indicated Flaps <40)'};
const braking={max_manual:'MAX MANUAL',max_auto:'MAX AUTO',auto1:'AUTOBRAKE 1',auto2:'AUTOBRAKE 2',auto3:'AUTOBRAKE 3'};
export function landingLabels(row,group){
 if(group==='antiskid_inop')group='antiskid';
 const key=String(row.condition);
 const beforeVref=key.replace(/\s+VREF\s*\d+(?:\s*\+\s*\d+)?$/i,'');
 let title;
 if(/^normal_f\d+$/.test(key))title=groups.normal+' / Flaps '+key.slice(8);
 else if(key!==beforeVref&&/[A-Z]/.test(beforeVref[0]))title=beforeVref;
 else {
  title=groups[group]??'Non-Normal Configuration Landing Distance';
  if(group==='antiskid'||group==='hyd_a'){
   const flap=key.match(/(?:_f|_v)(15|30|40)/)?.[1]??(group==='antiskid'?'40':null);
   if(flap)title+=' (Flaps '+flap+')';
  }else if(group==='te_asym'||group==='te_disagree'){
   const lower=key.match(/_(?:f)?(1|15|30)(?:_|to|$)/)?.[1];
   const compact=[434,610].includes(row.pdf_page);
   const compactBands={1:'(1 ≤ Flaps <15)',15:'(15 ≤ Flaps <30)',30:'(30 ≤ Flaps <40)'};
   const band=(compact?compactBands:group==='te_asym'?asym:disagree)[lower];if(band)title+=' '+band;
  }else if(withFlaps[group])title+=' (Flaps '+withFlaps[group]+')';
 }
 const base=groups[group]??'Non-Normal Configuration Landing Distance';
 const chart=title.startsWith(base)?title.slice(base.length).trim().replace(/^\/\s*/,'').replace(/^\((.*)\)$/,'$1'):title;
 return {title,chart,surface:row.surface,braking:braking[row.braking]};
}
export function landingPlate(row,group){
 const {title,surface,braking}=landingLabels(row,group);
 return [title,surface,braking,row.pdf_page?'PDF '+row.pdf_page:null].filter(Boolean).join(' · ');
}
