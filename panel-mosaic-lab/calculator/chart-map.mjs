import {lrcApuChart,lrcAntiIceChart} from './lrc-source-chart.mjs?v=128';
import {gaTemperatureChart} from './ga-temperature-chart.mjs?v=128';
import {uasSourceChart} from './uas-source-chart.mjs?v=128';
import {maneuverChart,additionalVrefChart} from './maneuver-chart.mjs?v=128';
import {brakeOriginalChart,brakeSourceChart,brakeTaxiChart} from './brake-chart-path.mjs?v=128';
import {oeiLrcChart} from './oei-lrc-chart.mjs?v=127';
import {uasDescentChart} from './uas-descent-chart.mjs?v=115';
import {driftRangeChart} from './drift-range-chart.mjs?v=124';
import {qrhTitle} from './qrh-titles.mjs?v=115';
/* Each anchor is in original QRH PDF points, with the origin at top left.
   Published assets are source chart excerpts only. Never draw guessed coordinates. */
const refPages=new Set([397,571,787]), twoPages=new Set([398,572,788]);
const coolA={
 398:[44,168,370,247,197,241,74.9,[166.8,190.3,213.9,237.5,261.1]],
 572:[44,168,370,247,197,241,74.9,[166.8,190.3,213.9,237.5,261.1]],
 788:[44,168,370,247,197,241,74.9,[166.8,190.3,213.9,237.5,261.1]],
 442:[66,177,386,258,208,251.8,97.5,[187.8,210.4,233.6,256.4,279.5]],
 618:[63,250,366,323,279,318,93,[177.9,199.7,221.3,241.8,264.5]],
 672:[58,183,365,260,213,253.4,87.8,[175,196.9,219.1,241.5,263.7]],
 730:[21,167,340,244,198,237.7,52.3,[141.5,162.7,186,208.5,231.5]],
};
const evs=['rto','manual','max_auto','ab3','ab2','ab1'];
const num=x=>new Intl.NumberFormat('en-US',{maximumFractionDigits:4}).format(x);
export function sourceCells(t){
 if(!t)return [];
 if(t.kind==='cell')return [t];
 if(t.kind==='bin')return sourceCells(t.child);
 return [...sourceCells(t.lower),...sourceCells(t.upper)];
}
const near=(x,v)=>Math.abs(x-v)<1e-8;
const box=(x,y,w=14,h=8)=>[x-w/2,y-h/2,w,h];
const safe=(crop,marks)=>marks.every(m=>m.boxes.every(([x,y,w,h])=>x>=crop[0]&&y>=crop[1]&&x+w<=crop[2]&&y+h<=crop[3]));
const ref617=(coords,label)=>{
 const w=[65000,60000,55000,50000,45000,40000].indexOf(coords.mass_kg);
 const t=[-20,0,15,20,40].indexOf(coords.oat_c);
 const s=[60,80,100,120,140].indexOf(coords.corrected_kias);
 const a=[0,2000,4000].indexOf(coords.alt_ft);
 if(Math.min(w,t,s,a)<0)return null;
 const x=99.65+(s*3+a)*16.42,y=128.45+(w*5+t)*8.26;
 const massY=145.3+w*41.3,speedX=116.2+s*49.25;
 return {page:617,boxes:[box(58.2,massY,19,8),box(83.1,y,13,7),box(speedX,103.3,17,8),box(x,121.8,12,8),box(x,y,15,8)],
  from:[90,y],to:[x,126],target:[x,y],label,guides:[[[58.2,massY],[72,massY],[72,y],[83.1,y]],[[speedX,103.3],[x,112.3],[x,121.8]]]};
};
const bti618=(x,label,{w=15,y=294.5}={})=>({page:618,boxes:[box(x,y,w,8)],from:[x,y],to:[x,y],target:[x,y],label});
const zone618={
 NO_SPECIAL_PROCEDURE_TABLE:[139,40,'No special procedure range'],
 CAUTION:[293,38,'Caution zone'],
 FUSE_PLUG_MELT_ZONE:[337.2,45,'Fuse plug melt zone'],
};
function blockedChart(s){
 const brake=brakeSourceChart(s);if(brake)return brake;
 const spec={page:s.page,name:s.name,title:s.title,text:s.text,blocked:true};
 if(s.page===617&&s.coords){
  const m=ref617(s.coords,'Suspect printed cell · no verified result');
  if(m)spec.marks=[m];
 }
 if(s.page===626&&s.blankLrcCell){
  const x=323,y=156.7;
  spec.marks=[{page:626,boxes:[box(99,y,15,7),box(x,144.6,42,10),box(x,y,20,7)],from:[106,y],to:[x,150],target:[x,y],label:'Blank · outside published QRH range'}];
 }
 if(s.page===618&&s.energyZone){
  const [x,w,label]=zone618[s.energyZone];
  spec.marks=[bti618(x,label,{w,y:279})];
 }
 if(s.page===618&&(s.btiBoundary||s.btiStatus)){
  spec.marks=(s.btiBoundary?['CAUTION','FUSE_PLUG_MELT_ZONE']:[s.btiStatus]).map(n=>{
   const [x,w,label]=zone618[n];
   return bti618(x,label+(n===s.selectedZone?' · selected by simulator rule':''),{w});
  });
 }
 return spec;
}
export function originalChart(trace,{onlyPage,training=false}={}){
 const cells=sourceCells(trace?.node);
 if(!cells.length)return null;
 const page=onlyPage??cells[0].page;
 if(!Number.isInteger(page))return null;
 const k=trace.name;
 let crop,marks,title,value;
 const exact=cells.filter(c=>c.page===page);
 if(!exact.length)return null;
 const brake=brakeOriginalChart(trace,page,exact);if(brake)return brake;
 if(/^drift_(air_nm|fuel_only|time_only)$/.test(k))return driftRangeChart(trace,page,exact);
 if(/^uas_descent_/.test(k))return uasDescentChart(trace,page,exact);
 if(/^uas_(climb|cruise|holding|terminal|final|go)/.test(k))return uasSourceChart(trace,page,exact);
 if(k.startsWith('maneuver_'))return maneuverChart(trace,page,exact);
 const vrefSpec=additionalVrefChart(trace,page,exact);if(vrefSpec)return vrefSpec;
 if(k==='oei_lrc')return oeiLrcChart(trace,page,exact);
 if(k==='ga_oat_to_tat')return gaTemperatureChart(trace,page,exact);
 if(/^pmc_(weight|obstacle|speed)$/.test(k)){
  if(exact.some(c=>!Array.isArray(c.proof_cells)||c.proof_cells.length!==c.values.length))return null;
  title={pmc_weight:'PMC OFF takeoff weight adjustment',pmc_obstacle:'PMC OFF obstacle weight adjustment',pmc_speed:'PMC OFF takeoff speed adjustment'}[k];
  const unit=k==='pmc_speed'?'kt':'kg';
  marks=exact.flatMap(c=>c.proof_cells.map(([l,t,r,b],i)=>{
    const target=[(l+r)/2,(t+b)/2];
    return {page,boxes:[[l,t,r-l,b-t]],target,from:target,to:target,label:num(c.values[i])+' '+unit};
  }));
  return {page,marks,title,name:k};
 }
 if(k==='oei_holding_flaps_up'&&page===629&&exact.every(c=>c.quality==='owner_confirmed_source_correction_109')){
  crop=[31,55,339,444];title='Read holding N1, IAS and fuel flow';
  marks=exact.filter(c=>c.quality==='owner_confirmed_source_correction_109').map(c=>{
   const x=235.1,n1Y=132.8,iasY=140.8,fuelY=149.2;
   return {page,boxes:[box(52.4,140.8,16,8),box(x,124,23,8),box(x,n1Y,19,7),box(x,iasY,19,7),box(x,fuelY,19,7)],from:[73,iasY],to:[x,128],target:[x,iasY],label:'241 KIAS · owner-confirmed correction'};
  });
 }else if(k==='n1_MCT_OEI'&&page===622&&exact.every(c=>c.coords.alt_ft===18000&&c.coords.kias===240&&c.coords.tat_c===-30)){
  crop=[60,112,365,430];title='Read the printed engine-out MCT N1';
  const x=140,y=260.6;
  marks=[{page,boxes:[box(97,228.2,62,7),box(77,y,14,7),box(x,236,14,7),box(x,y,16,7)],from:[84,y],to:[x,239.5],target:[x,y],label:'83.4% N1 · printed value'}];
 }else if(k==='brake_reference'&&page===617){
  crop=[31,67,349,402];title='Read reference brake energy';
  marks=exact.map(c=>ref617(c.coords,num(c.values[0])+' M ft·lb'));
 }else if(/^brake_(two|none)_/.test(k)&&page===618){
  const two=k.startsWith('brake_two_'),event=k.split('_').slice(2).join('_');
  const i=two?['max_auto','ab3','ab2','ab1'].indexOf(event):evs.indexOf(event);
  if(i<0)return null;
  const top=two?214:130.5,y=two?[222.2,230.3,241,241][i]:[139,147.2,155.4,163.7,171.9,180.2][i];
  crop=two?[54,184,376,250]:[54,93,376,188];
  title='Apply the braking / reverse row';
  marks=exact.map(c=>{
   const j=[5,10,15,20,25,30,35].indexOf(c.coords.reference_million_ft_lb);
   if(j<0)return null;
   const x=157.4+31.34*j;
   return {page,boxes:[box(113,y,57,8),box(x,top,15,8),box(x,y,16,8)],from:[143,y],to:[x,top+3],target:[x,y],label:num(c.values[0])+' M ft·lb'};
  });
 }else if(k==='brake_cooling_bti_a'&&page===618){
  crop=[63,250,366,323]; title='Follow the printed BTI column';
  const columns=[177.9,199.7,221.3,241.8,264.5];
  marks=exact.map(c=>{
   const j=[2.8,3.2,3.6,4.2,4.8].indexOf(c.coords.bti);
   if(j<0)return null;
   const x=columns[j];
   return {page,boxes:[box(x,294.5,15,8),box(x,307,15,8),box(x,318,15,8)],from:[109,318],to:[x,298],target:[x,318],label:'BTI '+num(c.coords.bti)+' → '+num(c.values[0])+' min ground; '+num(c.values[1])+' min in flight'};
  });
 }else if(k==='brake_reference'&&refPages.has(page)){
  crop=[25,68,352,439];title='1. Read reference brake energy';
  const wts=[70000,65000,60000,55000,50000,45000,40000];
  const temps=[-20,0,15,20,40],speeds=[60,80,100,120,140],alts=[0,4000,8000];
  marks=exact.map(c=>{
   const {mass_kg,oat_c,corrected_kias,alt_ft}=c.coords;
   const w=wts.indexOf(mass_kg),t=temps.indexOf(oat_c),s=speeds.indexOf(corrected_kias),a=alts.indexOf(alt_ft);
   if(Math.min(w,t,s,a)<0)return null;
   const x=95.6+17.67*(s*3+a),y=132.2+8.8*(w*5+t);
   return {page,boxes:[box(46.7,149.8+w*44,18,8),box(76.6,y,10,8),box(113.3+53*s,106,16,8),box(x,123.8,13,8),box(x,y,16,8)],from:[82,y],to:[x,128],target:[x,y],label:num(c.values[0])+' M ft·lb', guides:[[[46.7,149.8+w*44],[60.8,149.8+w*44],[60.8,y],[76.6,y]],[[113.3+53*s,106],[x,114.3],[x,123.8]]]};
  });
 }else if(/^brake_(two|none)_/.test(k)){
  const two=k.startsWith('brake_two_'),i=evs.indexOf(k.split('_').slice(2).join('_'));
  if(i<0||!(two?twoPages:refPages).has(page))return null;
  crop=two?[43,68,371,168]:[25,454,353,558];
  title='2. Apply the braking / reverse row';
  marks=exact.map(c=>{
   const j=[10,15,20,25,30,35,40].indexOf(c.coords.reference_million_ft_lb);
   if(j<0)return null;
   const x=two?144.4+34.55*j:129.3+34.03*j,y=(two?116.9:503.8)+8.8*i,top=two?107.7:494.8;
   return {page,boxes:[box(two?92:77,y,49,8),box(x,top,15,8),box(x,y,18,8)],from:[two?118:106,y],to:[x,top+4],target:[x,y],label:num(c.values[0])+' M ft·lb'};
  });
 }else if(k==='brake_cooling_a'&&coolA[page]){
  const [l,t,r,b,head,ground,row,xs]=coolA[page];
  crop=[l,t,r,b];title='3. Read the ground cooling row';
  marks=exact.map(c=>{
   const j=[10,12,14,16,18].indexOf(c.coords.adjusted_million_ft_lb);
   if(j<0)return null;
   const x=xs[j];
   const extras=page===618?[...(trace.fields?.includes('bti')?[box(x,294.5,15,8)]:[]),...(trace.fields?.includes('inflight_gear_down_min')?[box(x,307,15,8)]:[])]:[];
   return {page,boxes:[box(row,ground,32,8),box(x,head,14,8),...extras,box(x,ground,16,8)],from:[row+16,ground],to:[x,head+4],target:[x,ground],label:num(c.coords.adjusted_million_ft_lb)+' → '+num(c.values[0])+' min'};
  });
  const n=trace.node;
  if(training&&n.kind==='between'&&near(n.lo,exact[0].coords.adjusted_million_ft_lb)&&exact.length===2){
   const f=(n.x-n.lo)/(n.hi-n.lo);
   value='Ground time: '+num(n.lower.values[0])+' + '+num(f)+' × ('+num(n.upper.values[0])+' − '+num(n.lower.values[0])+') = '+num(n.values[0])+' min · Training interpolation';
  }
 }else return null;
 if(marks.some(x=>!x)||!safe(crop,marks))return null;
 return {page,crop,marks,title,value,name:k};
}
const routeView={
 gear_descent:{414:[430,481],588:[430,481],634:[431,477],804:[432,481]},
 gear_adjust:{414:[340,432],588:[340,432],634:[332,431],804:[342,433]},
 diversion_adjust:{628:[347,442]}
};
export function lookupChart(trace,page,atlas){
 const map=atlas?.[page]?.[trace.name]??{};
 const key=trace.name==='gear_descent' ? 'gear_descent' : trace.name==='gear_adjust' ? 'gear_adjust' : trace.name==='diversion_adjust' ? 'diversion_adjust' : '';
 const viewY=key?routeView[key]?.[page]:null;
 const cells=sourceCells(trace.node).filter(c=>c.page===page);
 const marks=cells.map(c=>{
  const sourceKey=JSON.stringify([...trace.axes.map(a=>c.coords[a]),...c.values]);
  const verified=map[sourceKey];
  // These two separately reviewed owner/QRH cells also need to survive
  // interpolation when mixed with normally registered adjacent cells.
  const owner=trace.name==='oei_holding_flaps_up'&&page===629&&c.quality==='owner_confirmed_source_correction_109' ?
   [box(52.4,140.8,16,8),box(235.1,124,23,8),box(235.1,132.8,19,7),box(235.1,140.8,19,7),box(235.1,149.2,19,7)] : null;
  const reviewed=trace.name==='n1_MCT_OEI'&&page===622&&c.coords.alt_ft===18000&&c.coords.kias===240&&c.coords.tat_c===-30&&c.values[0]===83.4 ?
   [box(97,228.2,62,7),box(77,260.6,14,7),box(140,236,14,7),box(140,260.6,16,7)] : null;
  const boxes=owner??reviewed??verified;
  if(!Array.isArray(boxes)||!boxes.length)return null;
  const center=b=>[b[0]+b[2]/2,b[1]+b[3]/2],target=center(boxes.at(-1)),a=center(boxes[0]);
  const b=center(boxes[Math.max(0,boxes.length-2)]);
  if(/^(gear|diversion)_air_nm$/.test(trace.name)&&c.coords.headwind_kt===0)
   return {page,boxes,from:target,to:target,target,label:num(c.coords.ground_nm)+' NM · no wind: ground distance equals air distance'};
  return {page,boxes,from:[a[0],target[1]],to:boxes.length>2?[target[0],Math.min(a[1],b[1])]:target,target,label:c.values.map(num).join(' / ')};
 });
 const verified=marks.filter(Boolean);
 if(!verified.length)return null;
 return {page,name:trace.name,title:qrhTitle(trace.name)?.detail??qrhTitle(trace.name)?.heading??'Original QRH chart',
  marks:verified,missingCells:marks.length-verified.length,...(viewY?{viewY}:{})};
}
export function lookupTraces(data){
 return [...(data.input_lookup_trace?[data.input_lookup_trace]:[]),...(data.proof_tables??(data.lookup_trace?[data.lookup_trace]:[]))];
}
export function chartSpecs(data,anchors){
 const tables=lookupTraces(data);
 const traces=[...tables,...(data.cooling_trace?[data.cooling_trace]:[])];
 const specs=[];
 for(const t of traces){
  for(const p of new Set(sourceCells(t.node).map(c=>c.page).filter(Number.isInteger))){
   const spec=originalChart(t,{onlyPage:p,training:data.status==='TRAINING_INTERPOLATION'})??lookupChart(t,p,anchors);
   if(spec){
    spec.trace=t;
    if(t.name==='brake_reference'&&typeof data.reference_million_ft_lb==='number')spec.value='Reference energy: '+num(data.reference_million_ft_lb)+' M ft·lb per brake';
    if(/^brake_(two|none)_/.test(t.name)&&typeof data.adjusted_million_ft_lb==='number')spec.value='Adjusted energy: '+num(data.adjusted_million_ft_lb)+' M ft·lb per brake';
    if(t.name==='brake_cooling_a'&&typeof data.total_million_ft_lb==='number')spec.input='Total energy entering this table: '+num(data.total_million_ft_lb)+' M ft·lb per brake';
    specs.push(spec);
   }
   else if(!specs.some(x=>x.page===p&&plateKey(x.name)===plateKey(t.name))){
    const ref=qrhTitle(t.name,data.variant);
    specs.push({page:p,title:ref?.detail??ref?.heading??'Original QRH chart',
     ...(ref?.detail?{text:ref.heading}:{}),name:t.name,trace:t});
   }
  }
 }
 const method=lrcApuChart(data.method_trace)??lrcAntiIceChart(data.method_trace);
 if(method)specs.push(method);
 const taxi=brakeTaxiChart(data);
 if(taxi){
  const cooling=specs.findIndex(s=>/^brake_cooling_/.test(s.name));
  specs.splice(cooling<0?specs.length:cooling,0,taxi);
 }
 for(const stop of data.source_stops??[])specs.push(blockedChart(stop));
 const coolingPage=data.cooling_source?.pdf_page;
 if(Number.isInteger(coolingPage)&&!specs.some(x=>['brake_cooling_a','brake_cooling_b','brake_cooling_bti_a'].includes(x.name))){
  const name=data.cooling_source.category==='B'?'brake_cooling_b':'brake_cooling_a';
  specs.push({page:coolingPage,name,title:'Read the cooling table'});
 }
 for(const p of data.pages??[data.pdf_page]){
  if(Number.isInteger(p)&&!specs.some(x=>x.page===p))specs.push({page:p,title:'Source page'});
 }
 return specs;
}

export function landingChart(map,data,inputs={}){
 const rowId=typeof data.id==='string'?data.id.split('/').slice(2).join('/'):null;
 if(!rowId||!data.terms_ft||!Number.isInteger(data.pdf_page))return null;
 const entry=map?.[data.pdf_page],row=entry?.rows[rowId];
 if(!row)return null;
 const active=Object.entries(data.terms_ft).filter(([k,v])=>k==='reference'||v!==0);
 const ref=row.cells.reference,target=[ref[0]+ref[2]/2,row.y];
 const keys=active.map(([k])=>k==='reverse'?(inputs.reversers===1?'one':'none'):k);
 if(keys.some(k=>!row.cells[k]))return null;
 const boxes=[row.label,...keys.map(k=>row.cells[k])];
 const values=active.map(([k,v],i)=>(i>0&&v<0?'− '+num(-v):i>0?'+ '+num(v):num(v))).join(' ');
 return {page:data.pdf_page,crop:entry.crop,name:'landing',terms:active.map(([id,value],i)=>({id,value,box:boxes[i+1]})),title:'Read the landing distance row',value:values+' = '+num(data.distance_ft)+' ft',marks:[{boxes,from:[row.label[0]+row.label[2],row.y],to:[boxes.at(-1)[0]+boxes.at(-1)[2],row.y],target,label:'Highlighted cells: reference distance and applied corrections'}]};
}

export function plateKey(name='',operation='',surface=''){
 if(name==='landing'||operation.startsWith('landing:'))return 'land-'+surface.toLowerCase();
 if(name==='oei_lrc_apu_allowance')return 'lrc-apu';
 if(name==='brake_reference')return 'brake-reference';
 if(name==='brake_cooling_a'||name==='brake_cooling_bti_a'||operation==='coolBti')return 'cool-a';
 if(name==='brake_cooling_b')return 'cool-b';
 if(name.startsWith('brake_two_'))return 'brake-two';
 if(name.startsWith('brake_none_'))return 'brake-none';
 if(name.startsWith('n1_')||name==='ga_oat_to_tat')return 'n1';
 if(name.startsWith('bleed_'))return 'bleed';
 if(name.startsWith('drift_time')||name.startsWith('drift_fuel')||operation==='driftTime')return 'drift-time';
 if(name.startsWith('gear_air')||name.startsWith('diversion_air'))return 'drift-air';
 if(name.startsWith('diversion_reference'))return 'gear-reference';
 if(name.startsWith('diversion_adjust'))return 'gear-adjust';
 if(name.includes('air_nm'))return 'drift-air';
 if(name.startsWith('gear_reference'))return 'gear-reference';
 if(name.startsWith('gear_adjust'))return 'gear-adjust';
 if(name.startsWith('gear_descent')||/^uas_descent_(M073|280)$/.test(name))return 'gear-descent';
 if(name.startsWith('aeo_holding'))return 'aeo-holding';
 if(name.startsWith('aeo_descent'))return 'aeo-descent';
 if(name.includes('obstacle')||operation==='pmcObstacle')return 'pmc-obstacle';
 if(operation==='pmcWeight')return 'pmc-weight';
 if(operation==='pmcSpeed')return 'pmc-speed';
 if(name.startsWith('max_assumed'))return 'assumed-max';
 if(name.startsWith('assumed_n1_delta'))return 'assumed-delta';
 return 'chart';
}

export function selectPlate(index,spec,operation,surface){
 const set=index?.pages?.[spec.page];
 if(!set)return null;
 const id=plateKey(spec.name,operation,surface);
 const fits=(asset)=>asset&&(!spec.marks||safe(asset.box,spec.marks));
 const plate=fits(set[id])?set[id]:fits(set.chart)?set.chart:null;
 if(!plate)return null;
 return {plate,header:id.startsWith('land-')&&plate===set[id]?set['land-header']:null};
}
