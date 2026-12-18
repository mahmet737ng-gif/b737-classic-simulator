import {createPerformance094} from './pi_v094.mjs?v=109';
import {createPerformance} from './performance.mjs?v=102';
import {createYellowAudit} from './pi_yellow_audit.mjs?v=102';
import {pmcWeight,pmcObstacle,pmcSpeed} from './pmc_review088.mjs?v=103';
import {extendCooling,readCoolingBTI} from './brake-cooling.mjs?v=110';
import {calculateBrakeChain,brakeEventOptions,brakeReverseOptions} from './brake-chain.mjs?v=110';
import {maneuverLookup} from './maneuver.mjs?v=103';
import {routeFuel} from './route-fuel.mjs?v=103';
import {oeiLrcCapability,oeiLrcControl} from './lrc-conditions.mjs?v=104';
import {driftRange,rawWithPartial} from './qrh-completion.mjs?v=109';
import {sourceGap20} from './source-gaps105.mjs?v=109';
import {renderProof} from './proof.mjs?v=112';
import {signedFields,normalizeNumber,readSignedNumber,toggleSign} from './signed-number.mjs?v=111';
import {resultMetrics} from './result-summary.mjs?v=112';
const $=id=>document.getElementById(id);
const read=async n=>{let response=await fetch('./'+n+'.json.gz?v='+(['performance','oei-cruise103'].includes(n)?109:102));if(!response.ok)throw Error('Data download failed: '+n);let buf=await response.arrayBuffer();if(new Uint8Array(buf)[0]===31)buf=await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();return JSON.parse(new TextDecoder().decode(buf))};
const titles={anti_ice:'Anti-ice',apu_allowance:'Include APU fuel allowance',capability_ft:'Altitude capability (ft)',base_capability_ft:'Base altitude capability (ft)',cruise_fuel_flow_kg_h:'Total cruise fuel flow (kg/h)',ff_kg_h_eng:'Engine fuel flow (kg/h)',speed_source:'Brake-on speed input',brake_speed_kt:'Brake-on speed (kt)',bti:'Brake temperature indicator (BTI)',distance_source:'Distance input',adjusted_million_ft_lb:'Adjusted brake energy (M ft·lb per brake)',taxi_million_ft_lb:'Taxi energy (M ft·lb per brake)',residual_million_ft_lb:'Residual energy (M ft·lb per brake)',matching_energy_column:'Matching energy column (M ft·lb per brake)',inflight_gear_down_min:'In-flight, gear down (min)',category:'Brake category',reference_million_ft_lb:'Reference brake energy (M ft·lb per brake)',withheld_fields:'Not available from the source',rsep:'Rudder System Enhancement Program',kias:'IAS (kt)',cooling_method:'Cooling readout',mass_kg:'Weight (kg)',distance_ft:'Landing distance (ft)',distance_m:'Landing distance (m)',n1_pct:'N1 (%)',base_n1_pct:'Base N1 (%)',corrected_kias:'Wind-corrected brake-on speed (kt)',ground_min:'Ground cooling (min)',total_million_ft_lb:'Energy per brake (M ft·lb)',start_kg:'Starting weight (kg)',alt_ft:'Pressure altitude (ft)',headwind_kt:'Headwind (kt; negative = tailwind)',downhill_pct:'Downhill slope (%; negative = uphill)',above_chart_speed_kt:'Speed above chart reference (kt)',isa_delta_c:'ISA deviation (°C)',temperature_type:'Temperature type',temperature_c:'Temperature (°C)',tat_c:'TAT (°C)',oat_c:'OAT (°C)',reversers:'Operative reversers',manual_speedbrakes:'Manual speedbrakes',air_nm:'Air distance (NM)',ground_nm:'Ground distance (NM)',reference_kg:'Reference fuel (kg)',reference_fuel_kg:'Reference fuel (kg)',delta_fuel_kg:'Weight correction (kg)',fuel_kg:'Adjusted fuel (kg)',uphill_pct:'Uphill slope (%)',normal_limit_kg:'Normal obstacle limit (kg)',flaps:'Flaps',engines:'Operating engines',packs:'Packs',engine_ai:'Engine anti-ice',wing_ai:'Wing anti-ice'};
const trace={trace:true};
const gaPairs=[[-50,-48],[-40,-38],[-30,-28],[-20,-18],[-10,-8],[0,3],[5,8],[10,13],[15,18],[20,23],[25,28],[30,33],[35,38],[40,43],[45,48],[50,53],[55,58]];
function gaOat(t){const i=gaPairs.findIndex(p=>p[1]>=t);if(i<0||t<gaPairs[0][1])throw Error('TAT outside printed GA conversion range');if(gaPairs[i][1]===t)return gaPairs[i][0];const [a,b]=[gaPairs[i-1],gaPairs[i]];return a[0]+(t-a[1])*(b[0]-a[0])/(b[1]-a[1]);}
const pretty=k=>titles[k]||k.replaceAll('_',' ');
const groupTitles={normal:'Normal landing distance',all_flaps_up:'All flaps up landing',antiskid_inop:'Anti-skid inoperative',hyd_a:'Hydraulic system A loss',hyd_b:'Hydraulic system B loss',manual_reversion:'Manual reversion',jammed:'Jammed flight controls',stabilizer_trim:'Stabilizer trim inoperative',le_transit:'Leading edge flaps transit',engine_inop:'One engine inoperative',te_asym:'Trailing edge flap asymmetry',te_disagree:'Trailing edge flap disagree',te_flaps_up:'Trailing edge flaps up'};
const element=(tag,txt,cls)=>{let e=document.createElement(tag);if(txt!==undefined)e.textContent=txt;if(cls)e.className=cls;return e};
function options(el,items){el.replaceChildren();for(const [v,t] of items){let o=element('option',t);o.value=v;el.append(o)}}
const tabIds=['entry','result','path'];
let activeTab='entry',currentPath=null,pathStarted=false;
function selectTab(id,{focus=true}={}){
 const chosen=$('tab-'+id);
 if(!chosen||chosen.disabled)return;
 activeTab=id;
 for(const key of tabIds){
  const button=$('tab-'+key),selected=id===key;
  button.setAttribute('aria-selected',String(selected));button.tabIndex=selected?0:-1;
  $('panel-'+key).hidden=!selected;
 }
 const pane=$('panel-'+id);
 if(focus){
  pane.focus({preventScroll:true});
  pane.scrollIntoView({block:'start'});
 }
 if(id==='path'&&currentPath&&!pathStarted){
  pathStarted=true;
  $('path-loading').hidden=false;
  try{currentPath();}
  catch(_){
   $('path-loading').textContent='The calculation path could not be displayed. Try calculating again.';
  }
 }
}
for(const id of tabIds){
 const tab=$('tab-'+id);tab.addEventListener('click',()=>selectTab(id));
 tab.addEventListener('keydown',e=>{
  if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
  e.preventDefault();
  const available=tabIds.filter(k=>!$('tab-'+k).disabled),pos=available.indexOf(id);
  const target=e.key==='Home'?available[0]:e.key==='End'?available.at(-1):
   available[(pos+(e.key==='ArrowRight'?1:-1)+available.length)%available.length];
  selectTab(target,{focus:false});$('tab-'+target).focus();
 });
}
$('edit-calculation').onclick=()=>selectTab('entry');
$('back-to-result').onclick=()=>selectTab('result');
$('view-calculation-path').onclick=()=>selectTab('path');
function clearResult(){
 const hadResult=!$('tab-result').disabled;
 currentPath=null;pathStarted=false;
 $('proof').hidden=true;$('proof').replaceChildren();$('path-loading').hidden=true;
 $('path-loading').textContent='Preparing original charts…';
 $('tab-result').disabled=true;$('tab-path').disabled=true;$('view-calculation-path').hidden=true;
 $('output').replaceChildren();
 if(activeTab!=='entry')selectTab('entry',{focus:false});
 return hadResult;
}
const prettyNumber=n=>n.toLocaleString('en-US',{maximumFractionDigits:3});
function renderMetrics(box,items){
 const [first,...secondary]=items;
 if(!first)return;
 const hero=element('div',undefined,'result-hero');
 hero.append(element('div',first.label,'calc-result-label'),
  element('div',prettyNumber(first.value)+(first.unit?' '+first.unit:''),'result'));
 box.append(hero);
 for(const metric of secondary){
  const row=element('div',undefined,'kv');
  const label=metric.key==='distance_m'?'Metric equivalent':metric.label;
  row.append(element('span',label),element('b',prettyNumber(metric.value)+(metric.unit?' '+metric.unit:'')));
  box.append(row);
 }
}
function result(data,context){
 const box=$('output');box.replaceChildren();
 const metrics=resultMetrics(context.operation,data);
 box.append(element('p',context.title+' · '+context.variant.replace('@',' / '),'calc-result-label'));
 if(data.zone_actions){
 const {label,pdf_page,printed_folio,lines}=data.zone_actions;
 box.append(element('div',label,'result'));
 if(data.decision_basis==='SIMULATOR_CAUTION_AT_BTI_BOUNDARY')box.append(element('p','Training convention: BTI 6.3 is treated as Caution at the printed overlap.','p-note'));
 const list=element('ul');for(const line of lines)list.append(element('li',line));
 box.append(element('h3','QRH actions · '+printed_folio+' (PDF '+pdf_page+')'),list);
 }else if(data.cooling_explanation){
  const heading=data.status==='NO_SPECIAL_PROCEDURE_TABLE'?'No special procedure required':
   data.status==='COOLING_SOURCE_NOT_AVAILABLE'?'Cooling source unavailable':
   data.cooling_columns?'Between published columns':'No printed cooling time';
  box.append(element('div',heading,'result'),element('p',data.cooling_explanation,'p-note'));
 }else if(metrics.length)renderMetrics(box,metrics);
 else if(data.status!=='OUTSIDE_PUBLISHED_QRH_RANGE')box.append(element('div','No published result for these inputs','result'));
 if(data.status==='TRAINING_INTERPOLATION')box.append(element('p','Simulator training estimate only. The QRH does not print this result.','p-note'));
 if(data.cooling_columns){
  const axis=context.operation==='coolBti'?'BTI':'M ft·lb per brake';
  box.append(element('h3','Adjacent published columns'));
  for(const column of data.cooling_columns){
   const row=element('div',undefined,'kv');row.append(element('span',column.input+' '+axis),
    element('b',column.ground_min+' min ground · '+column.inflight_gear_down_min+' min in-flight, gear down'));
   box.append(row);
  }
  if(data.cooling_training_available&&context.operation==='brake'){
   const optIn=element('button','Calculate training estimate','proof-link');optIn.type='button';
   optIn.id='calculate-training-cooling';
   optIn.onclick=()=>{
    const field=$('form').elements.namedItem('cooling_method');
    if(field){field.value='training';$('form').requestSubmit();}
   };
   box.append(optIn);
  }
 }
 if(data.withheld_fields?.length)box.append(element('p','Unconfirmed fields: '+data.withheld_fields.map(pretty).join(', ')+'; other values are exact printed cells.','error'));
 if(data.published_distance_basis==='actual_unfactored')box.append(element('p','Actual, unfactored landing distance.','p-note'));
 else if(data.published_distance_basis==='factored')box.append(element('p','Factored landing distance.','p-note'));
 if(data.status==='OUTSIDE_PUBLISHED_QRH_RANGE')box.append(element('div','Outside published QRH range','result'),element('p',data.source_stops[0].text,'p-note'));
 if(data.quality?.includes('owner_confirmed_source_correction_109'))box.append(element('p','Holding IAS: 241 KIAS is an owner-confirmed simulator correction to the incomplete scan (PDF 629).','p-note'));
 if(data.status==='NO_VERIFIED_REFERENCE_ENERGY')box.append(element('p','No verified reference energy at these inputs. Open the calculation path to see where it stopped.','error'));
 if(data.status==='AMBIGUOUS_PRINTED_BTI_BOUNDARY')box.append(element('p','6.3 is printed in both adjacent zones. No times or zone selected.','error'));
 if(data.status==='NO_PUBLISHED_REVERSE_EVENT_ADJUSTMENT')box.append(element('p','No verified reverse/braking adjustment at this entry. No adjusted energy or cooling time calculated.','error'));
 const proof=$('proof');
 proof.hidden=true;proof.replaceChildren();pathStarted=false;$('path-loading').hidden=true;
 currentPath=()=>{
  const ready=()=>{$('path-loading').hidden=true};
  const show=renderProof(proof,data,context,ready);
  const provenance=element('details',undefined,'qrh-original');
  provenance.append(element('summary','Full result / provenance'),element('pre',JSON.stringify(data,null,2)));
  proof.append(provenance);show();
 };
 $('tab-result').disabled=false;$('tab-path').disabled=false;$('view-calculation-path').hidden=false;
 selectTab('result');
}
function error(e,{startup=false}={}){
 clearResult();
 if(startup)return;
 $('output').replaceChildren(element('p','Calculation unavailable: '+e.message,'error'));
 $('tab-result').disabled=false;
 selectTab('result');
}
async function start(){
const [base,landing,n1,drift,pmc,batch10,route,cruise,uas]=await Promise.all(['performance','landing090','n1_review090','drift089','pmc089','batch10','route103','oei-cruise103','uas300-103'].map(read));
const api=createPerformance094(base,landing,n1,drift,{trainingOnly:true,trace:true}),audit=createYellowAudit(base,trace);
const coolingData=extendCooling(batch10,base.meta.sources.QRH.sha256);
if([route,cruise,uas].some(d=>d.meta.source_sha256!==base.meta.sources.QRH.sha256))throw Error('QRH ROUTE SOURCE MISMATCH');
const all={...base.tables,...coolingData.tables,...drift.tables,...pmc.tables,...n1.tables,...route.tables,...cruise.tables,...uas.tables};const coreTables=Object.fromEntries(Object.entries(all).filter(([k,t])=>!t.records.some(r=>typeof r.at(-1)!=='string'||/approx|trace_partial|estimate/.test(r.at(-1)))));const core=createPerformance({...base,tables:coreTables});
const variants=[...new Set(landing.rows.map(r=>r.variant))];const rawRows=new Map(landing.rows.map(r=>[r.id,r]));options($('variant'),variants.map(v=>[v,v.replace('@',' / ')]));$('variant').disabled=false;
const catalog=[
 ...Object.entries(groupTitles).map(([id,title])=>({id:'landing:'+id,title,landing:id})),
 ...['CLB','GA','MCT_INITIAL','MCT_OEI'].map(mode=>({id:'n1:'+mode,title:({'CLB':'Max climb N1','GA':'Go-around N1','MCT_INITIAL':'MCT initial N1 (partial)','MCT_OEI':'MCT engine-out N1 (partial)'})[mode],mode})),
 {id:'brake',title:'Brake energy → adjustments → cooling (Category A)',run:(v,x)=>calculateBrakeChain(core,audit,coolingData.zones,v,x)},
 {id:'coolBti',title:'Brake cooling · Category A (indicator reading)',axes:['bti'],run:(v,x)=>readCoolingBTI(coolingData.tables,coolingData.zones,v,x.bti)},
 {id:'taxi',title:'Taxi & residual brake energy',axes:['adjusted_million_ft_lb','taxi_miles','residual_million_ft_lb'],run:(v,x)=>audit.taxiResidual(v,x)},
 {id:'drift',title:'Drift down speed / level-off altitude',axes:['start_kg','isa_delta_c'],run:(v,x)=>audit.driftDown(v,x)},
 {id:'driftRange',title:'Drift down / LRC · Fuel and time',run:(v,x)=>driftRange(core,v,x)},
 {id:'driftTime',title:'Drift down time (air distance)',axes:['air_nm'],run:(v,x)=>api.driftTime(v,x)},
 {id:'oeiCapability',title:'Engine-out · LRC altitude with anti-ice',axes:['mass_kg','isa_delta_c','anti_ice'],run:(v,x)=>oeiLrcCapability(core,v,x)},
 {id:'oeiFuel',title:'Engine-out · LRC fuel flow with APU allowance',axes:['mass_kg','alt_ft','apu_allowance'],run:(v,x)=>oeiLrcControl(core,v,x)},
 {id:'gear',title:'Gear down cruise altitude capability',axes:['mass_kg','isa_delta_c'],run:(v,x)=>audit.gearCapability(v,x)},
 ...[['gear','Gear down · Enroute fuel and time'],['diversion','Engine-out · Diversion fuel and time']].map(([mode,title])=>({id:'route:'+mode,title,axes:['ground_nm','headwind_kt','alt_ft','mass_kg'],run:(v,x)=>routeFuel(core,v,mode,x)})),
 {id:'pmcWeight',title:'PMC OFF takeoff weight correction',axes:['flaps','alt_ft','oat_c'],run:pmcWeight},
 {id:'pmcObstacle',title:'PMC OFF obstacle weight correction',axes:['flaps','alt_ft','normal_limit_kg'],run:(v,x)=>pmcObstacle(v,x,trace)},
 {id:'pmcSpeed',title:'PMC OFF speed correction (partial)',axes:['flaps','alt_ft','oat_c'],run:(v,x)=>pmcSpeed(v,x,trace)},
 {id:'maneuver',title:'Recommended maneuvering speed',axes:['flaps','mass_kg','rsep'],needsTable:'maneuver_f0_le53070',run:(v,x)=>maneuverLookup(core,v,x)},
 ];
const rawAllowed=/^(vref_f|bleed_|drift_air_nm$|drift_fuel_only$|pmc_off_n1_|brake_reference$|brake_(none|two)_|oei_lrc|gear_cruise|gear_hold|gear_descent|gear_reference|gear_adjust|gear_air_nm$|diversion_air_nm$|diversion_reference|diversion_adjust|oei_holding_flaps_up$|uas_)/;
const names={oei_lrc:'Engine-out · Long-range cruise control',oei_holding_flaps_up:'Engine-out · Holding, flaps up',gear_cruise:'Gear down · Cruise control',gear_hold:'Gear down · Holding, flaps up',gear_descent:'Gear down · Descent at 220 KIAS',drift_air_nm:'Drift down air distance / wind correction',drift_fuel_only:'Drift down fuel',pmc_off_n1_auto:'PMC OFF N1 · packs AUTO',pmc_off_n1_off:'PMC OFF N1 · packs OFF (partial)'};
let active,controls={},selectedRow;
function field(k,values,def){
 const lab=element('label',pretty(k)),e=element(values?'select':'input'),signed=!values&&signedFields.has(k);
 e.name=k;
 if(values)options(e,values.map(v=>Array.isArray(v)?v:[String(v),String(v)]));
 else{
  e.required=true;
  if(signed){e.type='text';e.inputMode='decimal';e.autocomplete='off';e.dir='ltr';}
  else{e.type='number';e.step='any';}
 }
 if(def!==undefined)e.value=String(def);
 if(signed){
  const wrapper=element('div',undefined,'signed-field'),row=element('div',undefined,'signed-input');
  const sign=element('button','±','signed-toggle');sign.type='button';
  sign.setAttribute('aria-label','Change sign of '+pretty(k));
  e.id='signed-'+k;lab.htmlFor=e.id;
  const sync=()=>sign.setAttribute('aria-pressed',String(normalizeNumber(e.value).startsWith('-')));
  e.addEventListener('input',sync);sync();
  sign.addEventListener('pointerdown',event=>{if(document.activeElement===e)event.preventDefault()});
  sign.addEventListener('click',()=>{
   e.value=toggleSign(e.value);e.focus({preventScroll:true});
   const end=e.value.length;e.setSelectionRange(end,end);
   e.dispatchEvent(new Event('input',{bubbles:true}));
  });
  row.append(e,sign);wrapper.append(lab,row);$('fields').append(wrapper);
 }else{lab.append(e);$('fields').append(lab);}
 controls[k]=e;return e;
}
function config(){
 const v=$('variant').value, prev=$('operation').value;const entries=catalog.map(o=>v==='737-300@20000'&&o.id==='n1:MCT_OEI'?{...o,title:'MCT engine-out N1'}:o);
 for(const t of Object.values(all))if(t.variant===v&&rawAllowed.test(t.name)&&!t.records.some(r=>typeof r.at(-1)!=='string'||/approx|trace_partial|estimate/.test(r.at(-1))))entries.push({id:'raw:'+t.name,title:names[t.name]||pretty(t.name),axes:t.axes,table:t});
 options($('operation'),entries.map(t=>[t.id,t.title]));if(entries.some(t=>t.id===prev))$('operation').value=prev;$('operation').disabled=false;
 $('operation').onchange=()=>render(entries.find(t=>t.id===$('operation').value));render(entries.find(t=>t.id===$('operation').value));
 }
function render(op){clearResult();active=op;controls={};selectedRow=null;$('fields').replaceChildren();$('note').textContent='';$('calculate').disabled=!!op.blocked;if(op.blocked){$('note').textContent=op.blocked;return}
 const v=$('variant').value;
 if(op.needsTable&&!Object.hasOwn(coreTables,v+'/'+op.needsTable)){
  $('note').textContent='No dedicated maneuvering speed table in this QRH for the selected aircraft / engine.';
  $('calculate').disabled=true;return;
 }
 if(op.landing){const rows=api.reviewedLandingRows({variant:v,group:op.landing});if(!rows.length){$('note').textContent='No printed table for this variant.';$('calculate').disabled=true;return}
 const sel=field('landing_row',rows.map(r=>[r.id,r.condition+' · '+r.surface+' · '+r.braking+' · PDF '+r.pdf_page]));sel.parentNode.className='full';
 function rowFields(){while($('fields').children.length>1)$('fields').lastChild.remove();controls={landing_row:sel};const r=rawRows.get(sel.value);selectedRow=r;for(const [k,d] of Object.entries({mass_kg:r.ref_mass_kg,alt_ft:0,headwind_kt:0,downhill_pct:0,above_chart_speed_kt:0}))field(k,null,d);if(r.chart_type==='detailed'){field('isa_delta_c',null,0);field('reversers',r.engine_out?[0,1]:[0,1,2],r.engine_out?1:2)}if(r.condition.startsWith('normal_f'))field('manual_speedbrakes',[[false,'No'],[true,'Yes']],false);$('note').textContent='Reference speed '+r.vref+' · PDF page '+r.pdf_page+(r.chart_type==='compact'?' · chart does not publish separate temperature/reverse corrections.':'');}
 sel.onchange=()=>{rowFields();invalidate()};rowFields();return}
 if(op.mode){field('alt_ft',null,0);if(op.mode==='GA'){field('temperature_type',['OAT','TAT'],'OAT');field('temperature_c',null,15);}else field('tat_c',null,15);if(op.mode==='MCT_OEI')field('kias',null,240);field('engines',op.mode.startsWith('MCT')?[1]:op.mode==='CLB'?[2]:[2,1]);field('packs',op.mode.startsWith('MCT')?['AUTO']:['AUTO','OFF','HIGH']);field('engine_ai',[[false,'Off'],[true,'On']]);field('wing_ai',[[false,'Off'],[true,'On']]);return}
 if(op.id==='brake'||op.id==='driftRange'){
  const group=op.id==='brake'?'speed_source':'distance_source';
  const modes=op.id==='brake'?[['corrected','Already wind-corrected'],['indicated','Indicated brake-on speed + wind'],['ground','Ground speed']]:[['ground','Ground distance + wind'],['air','Air distance']];
  const sel=field(group,modes),initial=Object.fromEntries(Object.entries(controls).map(([k,e])=>[k,e.value]));
  let last=sel.value;
  const savedFields=new Map();
  function rebuild(){
   savedFields.set(last,Object.fromEntries(Object.entries(controls).map(([k,e])=>[k,e.value])));
   while($('fields').children.length>1)$('fields').lastChild.remove();
   const v=sel.value,values=savedFields.get(v)??initial;
   controls={[group]:sel};last=v;
   const add=(k,options=null,def)=>field(k,options,values[k]??def);
   if(op.id==='brake'){
    add('mass_kg');
    add(v==='corrected'?'corrected_kias':'brake_speed_kt');
    if(v==='indicated')add('headwind_kt',null,0);
    if(v!=='ground'){add('alt_ft');add('oat_c')}
    add('category',[['A','Category A · printed schedule']],'A');
    const aircraft=$('variant').value,reverse=add('reverse',brakeReverseOptions,'two');
    const events=add('event',brakeEventOptions(aircraft,reverse.value));
    function setEvents(prev){const list=brakeEventOptions(aircraft,reverse.value);options(events,list);events.value=list.some(([id])=>id===prev)?prev:list[0][0];}
    setEvents(values.event??'rto');
    reverse.onchange=()=>{setEvents(events.value);invalidate()};
    add('taxi_miles',null,0);add('residual_million_ft_lb',null,0);
    add('cooling_method',[['printed','Published columns only'],['training','Training estimate · between numeric columns']],'printed');
    $('note').textContent=v==='ground'?'QRH ground-speed entry: table altitude sea level, temperature +15°C, wind ignored.':v==='indicated'?'Headwind positive; tailwind negative. The QRH wind correction is applied.':'Enter a speed already corrected according to the chart.';
   }else{
    add('start_kg');
    if(v==='ground'){add('ground_nm');add('headwind_kt',null,0)}else add('air_nm');
    $('note').textContent='For driftdown to the level-off altitude, followed by long-range cruise. Published fuel figures include APU fuel.';
   }
  }
  sel.onchange=()=>{rebuild();invalidate()};rebuild();return;
 }
 for(const [i,k] of (op.axes||[]).entries()){if(k==='anti_ice')field(k,[['off','Off'],['engine','Engine'],['engine_wing','Engine and wing']],'off');else if(k==='apu_allowance')field(k,[[true,'Include the published allowance'],[false,'Engine fuel only']],true);else if(k==='reverse')field(k,['two','none']);else if(k==='event')field(k,['rto','manual','max_auto','ab3','ab2','ab1']);else if(k==='cooling_method')field(k,[['printed','Published columns only'],['training','Training estimate · between numeric columns']],'printed');else if(k==='rsep')field(k,[[true,'Installed'],[false,'Not installed']],true);else if(k==='flaps'&&op.id==='maneuver')field(k,[[0,'UP'],...[1,5,10,15,25,30,40].map(n=>[n,'Flaps '+n])],0);else if(k==='flaps')field(k,v.startsWith('737-300')?[1,5,15]:[5,15],5);else if(op.table){const vals=[...new Set(op.table.records.map(r=>r[i]))].filter(Number.isFinite).sort((a,b)=>a-b);field(k,op.table.exact_axes?.includes(k)?vals:null,vals[0]);}else field(k,null);}
 if(op.table)$('note').textContent='Printed table lookup · unsupported ranges and withheld cells return no result.';
 }
 function invalidate(){
   clearResult();
 }
 $('fields').addEventListener('input',invalidate);
 $('fields').addEventListener('change',invalidate);
 $('variant').onchange=config;config();
 $('form').onsubmit=e=>{e.preventDefault();const v=$('variant').value,x={};try{for(const [k,el] of Object.entries(controls)){if(k==='landing_row')continue;if(el.value==='')throw Error('Enter '+pretty(k));if(el.tagName==='INPUT'&&signedFields.has(k)){const n=readSignedNumber(el.value);if(!Number.isFinite(n))throw Error('Enter a valid number for '+pretty(k));x[k]=n;continue}x[k]=['manual_speedbrakes','engine_ai','wing_ai','rsep','apu_allowance'].includes(k)?el.value==='true':['packs','reverse','event','temperature_type','cooling_method','speed_source','distance_source','anti_ice','category'].includes(k)?el.value:Number(el.value)}let r;if(active.landing)r=api.landing(selectedRow.id,x);else if(active.mode){if(active.mode==='MCT_INITIAL')x.mach=.74;if(active.mode==='GA'){const {temperature_type,temperature_c,...rest}=x;x.temperature_type==='OAT'?rest.oat_c=temperature_c:rest.tat_c=temperature_c;r=api.n1(v,active.mode,rest);r={...r,oat_c:rest.oat_c??gaOat(r.tat_c)};}else r=api.n1(v,active.mode,x)}else if(active.run)r=active.run(v,x);else if(active.table)r=rawWithPartial(core,active.table,x);else throw Error('Source required');result(r,{variant:v,operation:active.id,title:active.title,inputs:x,landing:selectedRow,gaPairs})}catch(e){const gap=sourceGap20(v,active.id,x,e);if(gap)result(gap,{variant:v,operation:active.id,title:active.title,inputs:x,gaPairs});else error(e)}};
}
start().catch(e=>{error(e,{startup:true});$('note').textContent='Unable to load source data. Reload the page.'});
