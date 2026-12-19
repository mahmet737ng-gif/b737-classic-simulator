import {uasAltitudeEvidence,uasAltitudeError,withUasAltitudePath} from './uas-altitude.mjs?v=130';
import {aircraftLabel} from './aircraft-labels.mjs?v=118';
import {createPerformance094} from './pi_v094.mjs?v=128';
import {createPerformance} from './performance.mjs?v=102';
import {createYellowAudit} from './pi_yellow_audit.mjs?v=128';
import {pmcWeight,pmcObstacle,pmcSpeed} from './pmc_review088.mjs?v=103';
import {extendCooling,readCoolingBTI} from './brake-cooling.mjs?v=128';
import {calculateBrakeChain,brakeEventOptions,brakeReverseOptions} from './brake-chain.mjs?v=110';
import {maneuverLookup} from './maneuver.mjs?v=128';
import {routeFuel} from './route-fuel.mjs?v=103';
import {oeiLrcCapability,oeiLrcControl} from './lrc-conditions.mjs?v=128';
import {driftRange,rawWithPartial} from './qrh-completion.mjs?v=109';
import {sourceGap20} from './source-gaps105.mjs?v=109';
import {renderResultCards} from './result-cards.mjs?v=122';
import {withSourcePrecision} from './source-precision.mjs?v=122';
import {loadQrhStartup} from './qrh-startup.mjs?v=117';
import {qrhTitle,sections,landingGroups,landingLabels} from './qrh-titles.mjs?v=126';
import {groupOperations,choicesAt,operatingInputs,n1BleedInput,landingFlapInput,landingAxesFor} from './qrh-entry-ui.mjs?v=125';
import {signedFields,normalizeNumber,readSignedNumber,toggleSign} from './signed-number.mjs?v=111';
import {resultMetrics} from './result-summary.mjs?v=132';
const $=id=>document.getElementById(id);
const titles={reverse:'Reverse thrust',event:'Brake event',taxi_miles:'Taxi distance (mi)',anti_ice:'Anti-ice',apu_allowance:'Include APU fuel allowance',capability_ft:'Altitude capability (ft)',base_capability_ft:'Base altitude capability (ft)',cruise_fuel_flow_kg_h:'Total cruise fuel flow (kg/h)',ff_kg_h_eng:'Engine fuel flow (kg/h)',brake_speed_kt:'Brake-on speed (kt)',bti:'Brake temperature indicator (BTI)',distance_source:'Distance input',adjusted_million_ft_lb:'Adjusted brake energy (M ft·lb per brake)',taxi_million_ft_lb:'Taxi energy (M ft·lb per brake)',residual_million_ft_lb:'Residual energy (M ft·lb per brake)',matching_energy_column:'Matching energy column (M ft·lb per brake)',inflight_gear_down_min:'In-flight, gear down (min)',category:'Brake category',reference_million_ft_lb:'Reference brake energy (M ft·lb per brake)',withheld_fields:'Not available from the source',rsep:'Rudder System Enhancement Program',kias:'IAS (kt)',mass_kg:'Weight (kg)',distance_ft:'Landing distance (ft)',distance_m:'Landing distance (m)',n1_pct:'N1 (%)',base_n1_pct:'Base N1 (%)',corrected_kias:'Wind-corrected brake-on speed (kt)',ground_min:'Ground cooling (min)',total_million_ft_lb:'Energy per brake (M ft·lb)',start_kg:'Starting weight (kg)',alt_ft:'Pressure altitude (ft)',headwind_kt:'Headwind (kt; negative = tailwind)',downhill_pct:'Downhill slope (%; negative = uphill)',above_chart_speed_kt:'Speed above chart reference (kt)',isa_delta_c:'ISA deviation (°C)',temperature_type:'Temperature type',temperature_c:'Temperature (°C)',tat_c:'TAT (°C)',oat_c:'OAT (°C)',reversers:'Operative reversers',manual_speedbrakes:'Manual speedbrakes',air_nm:'Air distance (NM)',ground_nm:'Ground distance (NM)',reference_kg:'Reference fuel (kg)',reference_fuel_kg:'Reference fuel (kg)',delta_fuel_kg:'Weight correction (kg)',fuel_kg:'Adjusted fuel (kg)',uphill_pct:'Uphill slope (%)',normal_limit_kg:'Normal obstacle limit (kg)',flaps:'Flaps',engines:'Operating engines',packs:'Packs',engine_ai:'Engine anti-ice',wing_ai:'Wing anti-ice'};
const trace={trace:true};
const gaPairs=[[-50,-48],[-40,-38],[-30,-28],[-20,-18],[-10,-8],[0,3],[5,8],[10,13],[15,18],[20,23],[25,28],[30,33],[35,38],[40,43],[45,48],[50,53],[55,58]];
function gaOat(t){const i=gaPairs.findIndex(p=>p[1]>=t);if(i<0||t<gaPairs[0][1])throw Error('TAT outside printed GA conversion range');if(gaPairs[i][1]===t)return gaPairs[i][0];const [a,b]=[gaPairs[i-1],gaPairs[i]];return a[0]+(t-a[1])*(b[0]-a[0])/(b[1]-a[1]);}
const pretty=k=>titles[k]||k.replaceAll('_',' ');
const element=(tag,txt,cls)=>{let e=document.createElement(tag);if(txt!==undefined)e.textContent=txt;if(cls)e.className=cls;return e};
function options(el,items){el.replaceChildren();for(const [v,t] of items){let o=element('option',t);o.value=v;el.append(o)}}
const tabIds=['entry','result','path'];
let activeTab='entry',currentPath=null;
function preparePath(task){
 if(currentPath!==task||task.started)return;
 task.started=true;
 $('path-loading').hidden=false;
 const ready=()=>{if(currentPath===task)$('path-loading').hidden=true};
 task.build(ready).catch(()=>{
  if(currentPath===task)$('path-loading').textContent='The calculation path could not be displayed. Try calculating again.';
 });
}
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
 // Opening immediately upgrades the pending background preparation.
 if(id==='path'&&currentPath)preparePath(currentPath);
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
$('view-calculation-path').onclick=()=>selectTab('path');
function clearResult(){
 const hadResult=!$('tab-result').disabled;
 currentPath=null;
 $('proof').hidden=true;$('proof').replaceChildren();$('path-loading').hidden=true;
 $('path-loading').textContent='Preparing original charts…';
 $('tab-result').disabled=true;$('tab-path').disabled=true;$('view-calculation-path').hidden=true;
 $('output').replaceChildren();
 if(activeTab!=='entry')selectTab('entry',{focus:false});
 return hadResult;
}
function selectionLabel(box,context){
 const section=element('header',undefined,'p-banner');
 const descriptions=[...(context.details??[]),aircraftLabel(context.variant)];
 section.append(element('span','UNIFIED / QRH RESULT','p-kicker'),element('h2',context.heading),element('p',descriptions.join(' · '),'calc-result-label'));
 box.append(section);
}
function result(data,context,tables){
 const box=$('output');box.replaceChildren();
 const metrics=withSourcePrecision(resultMetrics(context.operation,data),data,{variant:context.variant,tables});
 selectionLabel(box,context);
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
 }else if(metrics.length)renderResultCards(box,metrics);
 else if(data.status!=='OUTSIDE_PUBLISHED_QRH_RANGE')box.append(element('div','No published result for these inputs','result'));
 if(data.uas_altitude_interpolation)box.append(element('p','Interpolated between published rows for the selected speed schedule. This is a simulator estimate, not a printed QRH value.','p-note'));
 if(data.status==='TRAINING_INTERPOLATION')box.append(element('p','Simulator training estimate only. The QRH does not print this result.','p-note'));
 if(data.withheld_fields?.length)box.append(element('p','Unconfirmed fields: '+data.withheld_fields.map(pretty).join(', ')+'; other values are exact printed cells.','error'));
 if(data.published_distance_basis==='actual_unfactored')box.append(element('p','Actual, unfactored landing distance.','p-note'));
 else if(data.published_distance_basis==='factored')box.append(element('p','Factored landing distance.','p-note'));
 if(data.status==='OUTSIDE_PUBLISHED_QRH_RANGE')box.append(element('div','Outside published QRH range','result'),element('p',data.source_stops[0].text,'p-note'));
 if(data.quality?.includes('owner_confirmed_source_correction_109'))box.append(element('p','Holding IAS: 241 KIAS is an owner-confirmed simulator correction to the incomplete scan (PDF 629).','p-note'));
 if(data.status==='NO_VERIFIED_REFERENCE_ENERGY')box.append(element('p','No verified reference energy at these inputs. Open the calculation path to see where it stopped.','error'));
 if(data.status==='AMBIGUOUS_PRINTED_BTI_BOUNDARY')box.append(element('p','6.3 is printed in both adjacent zones. No times or zone selected.','error'));
 if(data.status==='NO_PUBLISHED_REVERSE_EVENT_ADJUSTMENT')box.append(element('p','No verified reverse/braking adjustment at this entry. No adjusted energy or cooling time calculated.','error'));
 const proof=$('proof');
 proof.hidden=true;proof.replaceChildren();$('path-loading').hidden=true;
 $('path-loading').textContent='Preparing original charts…';
 const task={started:false,async build(ready){
  const {renderProof}=await import('./proof.mjs?v=131');
  if(currentPath===task)renderProof(proof,data,context,ready);
 }};
 currentPath=task;
 $('tab-result').disabled=false;$('tab-path').disabled=false;$('view-calculation-path').hidden=false;
 selectTab('result');
 // Give Result a paint before compiling the walkthrough. If Path is tapped
 // first, selectTab starts this same task; superseded results are ignored.
 requestAnimationFrame(()=>setTimeout(()=>preparePath(task),0));
}
function error(e,{startup=false,context,table,tables}={}){
 clearResult();
 if(startup)return;
 const box=$('output');
 if(context)selectionLabel(box,context);
 const msg=String(e?.message??'');
 let text='This combination has no verified result in the selected QRH chart.';
 if(/^Enter /i.test(msg))text=msg+'.';
 else if(/^WITHHELD/.test(msg))text='A required printed value is incomplete or unverified.';
 else if(/^OUT_OF_RANGE/.test(msg))text=(msg==='OUT_OF_RANGE:alt_ft'&&table?uasAltitudeError(table,tables,context?.inputs?.alt_ft):null)
   ||'An input is outside the published range of the selected chart.';
 else if(/^EXACT_AXIS_ONLY/.test(msg))text='A selected input must match a printed chart value.';
 else if(/^NO_TABLE/.test(msg))text='No matching chart is available for this aircraft and engine.';
 box.append(element('p',text,'error'));
 $('tab-result').disabled=false;
 selectTab('result');
}
async function start(){
const [base,landing,n1,drift,pmc,batch10,route,cruise,uas]=await loadQrhStartup({retry:new URLSearchParams(location.search).get('retry')||''});
const api=createPerformance094(base,landing,n1,drift,{trainingOnly:true,trace:true}),audit=createYellowAudit(base,trace);
const coolingData=extendCooling(batch10,base.meta.sources.QRH.sha256);
if([route,cruise,uas].some(d=>d.meta.source_sha256!==base.meta.sources.QRH.sha256))throw Error('QRH ROUTE SOURCE MISMATCH');
const all={...base.tables,...coolingData.tables,...drift.tables,...pmc.tables,...n1.tables,...route.tables,...cruise.tables,...uas.tables};const coreTables=Object.fromEntries(Object.entries(all).filter(([k,t])=>!t.records.some(r=>typeof r.at(-1)!=='string'||/approx|trace_partial|estimate/.test(r.at(-1)))));const core=createPerformance({...base,tables:coreTables});
const variants=[...new Set(landing.rows.map(r=>r.variant))];const rawRows=new Map(landing.rows.map(r=>[r.id,r]));options($('variant'),variants.map(v=>[v,aircraftLabel(v)]));$('variant').disabled=false;
const catalog=[
 ...landingGroups.map(id=>({id:'landing:'+id,landing:id==='antiskid'?'antiskid_inop':id})),
 ...['CLB','GA','MCT_INITIAL','MCT_OEI'].map(mode=>({id:'n1:'+mode,mode})),
 {id:'brake',run:(v,x)=>calculateBrakeChain(core,audit,coolingData.zones,v,{...x,speed_source:'corrected',cooling_method:'training'})},
 {id:'coolBti',axes:['bti'],run:(v,x)=>readCoolingBTI(coolingData.tables,coolingData.zones,v,x.bti)},
 {id:'taxi',axes:['adjusted_million_ft_lb','taxi_miles','residual_million_ft_lb'],run:(v,x)=>audit.taxiResidual(v,x)},
 {id:'drift',axes:['start_kg','isa_delta_c'],run:(v,x)=>audit.driftDown(v,x)},
 {id:'driftRange',run:(v,x)=>driftRange(core,v,x)},
 {id:'driftTime',axes:['air_nm'],run:(v,x)=>api.driftTime(v,x)},
 {id:'oeiCapability',axes:['mass_kg','isa_delta_c','anti_ice'],run:(v,x)=>oeiLrcCapability(core,v,x)},
 {id:'oeiFuel',axes:['mass_kg','alt_ft','apu_allowance'],run:(v,x)=>oeiLrcControl(core,v,x)},
 {id:'gear',axes:['mass_kg','isa_delta_c'],run:(v,x)=>audit.gearCapability(v,x)},
 ...['gear','diversion'].map(mode=>({id:'route:'+mode,axes:['ground_nm','headwind_kt','alt_ft','mass_kg'],run:(v,x)=>routeFuel(core,v,mode,x)})),
 {id:'pmcWeight',axes:['flaps','alt_ft','oat_c'],run:(v,x)=>pmcWeight(v,x,trace)},
 {id:'pmcObstacle',axes:['flaps','alt_ft','normal_limit_kg'],run:(v,x)=>pmcObstacle(v,x,trace)},
 {id:'pmcSpeed',axes:['flaps','alt_ft','oat_c'],run:(v,x)=>pmcSpeed(v,x,trace)},
 {id:'maneuver',axes:['flaps','mass_kg','rsep'],needsTable:'maneuver_f0_le53070',run:(v,x)=>maneuverLookup(core,v,x)},
 ];
const rawAllowed=/^(vref_f|drift_air_nm$|drift_fuel_only$|pmc_off_n1_|brake_reference$|brake_(none|two)_|oei_lrc|gear_cruise|gear_hold|gear_descent|gear_reference|gear_adjust|gear_air_nm$|diversion_air_nm$|diversion_reference|diversion_adjust|oei_holding_flaps_up$|uas_)/;
let active,controls={},selectedRow,entryDetails=[];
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
function writeChoices(entries,axes,container,prefs,onSelected,{showSingle=false,prefix='entry'}={}){
 function refresh(focusKey){
  container.replaceChildren();
  let filtered=entries;
  const details=[];
  for(const [key,labelText] of axes){
   const choices=choicesAt(filtered,key);
   if(!choices.length)continue;
   const requiresChoice=choices.length>1;
   const val=choices.some(([value])=>value===prefs[key])?prefs[key]:requiresChoice?'':choices[0][0];
   prefs[key]=val;
   if(requiresChoice||showSingle){
    const label=element('label',labelText);
    const select=element('select');select.id=prefix+'-'+key;options(select,requiresChoice?[['','Select '+labelText.toLowerCase()],...choices]:choices);
    select.value=val;label.append(select);container.append(label);
    select.onchange=()=>{prefs[key]=select.value;refresh(key);};
   }
   if(!val){onSelected(null,[]);if(focusKey)$(prefix+'-'+focusKey)?.focus({preventScroll:true});return;}
   if(requiresChoice||showSingle)details.push(val);
   filtered=filtered.filter(row=>row[key]===val);
  }
  onSelected(filtered.length===1?filtered[0]:null,details);
  if(focusKey)$(prefix+'-'+focusKey)?.focus({preventScroll:true});
 }
 refresh();
}
function config(){
 const v=$('variant').value,menu=$('operation-heading');
 const entries=catalog.slice();
 for(const t of Object.values(all))if(t.variant===v&&rawAllowed.test(t.name)&&!t.records.some(r=>typeof r.at(-1)!=='string'||/approx|trace_partial|estimate/.test(r.at(-1))))entries.push({id:'raw:'+t.name,axes:t.axes,table:t});
 const named=entries.map(op=>({...op,...qrhTitle(op.id,v)})).filter(op=>op.title);
 const headings=groupOperations(named);
 const groups=new Map(sections.map(section=>[section,element('optgroup')]));
 for(const [section,g] of groups)g.label=section;
 for(const heading of headings){
  const option=element('option',heading.heading);option.value=heading.id;groups.get(heading.section).append(option);
 }
 const placeholder=element('option','Select a QRH heading');placeholder.value='';
 menu.replaceChildren(placeholder,...[...groups.values()].filter(g=>g.childElementCount));menu.disabled=!headings.length;
 menu.value='';
 menu.onchange=applyHeading;applyHeading();
 function applyHeading(){
  const group=headings.find(t=>t.id===menu.value),container=$('chart-selectors');
  menu.title=group?.heading??'';
  if(!group){container.replaceChildren();clearTable();return;}
  if(group.entries[0].landing){container.replaceChildren();render(group.entries[0],[]);return;}
  const routed=operatingInputs(group);
  if(!routed.entries.length){
   container.replaceChildren();clearTable();$('note').textContent='No verified chart selection is available for this heading.';return;
  }
  writeChoices(routed.entries,routed.axes,container,{...routed.defaults},render,{prefix:'qrh'});
 }
}
function clearTable(){
 clearResult();active=null;selectedRow=null;controls={};entryDetails=[];
 $('operation').value='';$('fields').replaceChildren();$('note').textContent='';$('calculate').disabled=true;
}
function render(op,details=[]){
 if(!op){clearTable();return;}
 clearResult();active=op;entryDetails=details;$('operation').value=op.id;controls={};selectedRow=null;
 $('fields').replaceChildren();$('note').textContent='';$('calculate').disabled=!!op.blocked;if(op.blocked){$('note').textContent=op.blocked;return}
 const v=$('variant').value;
 if(op.needsTable&&!Object.hasOwn(coreTables,v+'/'+op.needsTable)){
  $('note').textContent='No dedicated maneuvering speed table in this QRH for the selected aircraft / engine.';
  $('calculate').disabled=true;return;
 }
 if(op.landing){
  const rows=api.reviewedLandingRows({variant:v,group:op.landing});
  if(!rows.length){$('note').textContent='No printed table for this variant.';$('calculate').disabled=true;return;}
  const entries=rows.map(r=>({...r,...landingLabels(r,op.landing),landing_flaps:landingFlapInput(r,op.landing),rowId:r.id})).filter(r=>r.landing_flaps!==null);
  writeChoices(entries,landingAxesFor(op.landing),
   $('chart-selectors'),{},rowFields,{prefix:'landing',showSingle:true});
  return;
  function rowFields(entry,chosen){
   clearResult();$('fields').replaceChildren();controls={};entryDetails=chosen;
   selectedRow=null;$('note').textContent='';$('calculate').disabled=!entry;
   if(!entry)return;
   const r=rawRows.get(entry.rowId);selectedRow=r;
   for(const [k,d] of Object.entries({mass_kg:r.ref_mass_kg,alt_ft:0,headwind_kt:0,downhill_pct:0,above_chart_speed_kt:0}))field(k,null,d);
   if(r.chart_type==='detailed'){field('isa_delta_c',null,0);field('reversers',r.engine_out?[0,1]:[0,1,2],r.engine_out?1:2)}
   if(r.condition.startsWith('normal_f'))field('manual_speedbrakes',[[false,'No'],[true,'Yes']],false);
   $('note').textContent='Reference speed '+r.vref+' · PDF page '+r.pdf_page+(r.chart_type==='compact'?' · chart does not publish separate temperature/reverse corrections.':'');
  }
 }
 if(op.mode){
  const ga=op.mode==='GA',mct=op.mode.startsWith('MCT');
  field('alt_ft',null,0);
  if(ga){field('temperature_type',['OAT','TAT'],'OAT');field('temperature_c',null,15);}
  else field('tat_c',null,15);
  if(op.mode==='MCT_OEI')field('kias',null,240);
  field('engines',mct?[1]:ga?[2,1]:[2]);
  field('packs',mct?['AUTO']:['AUTO','OFF','HIGH'],'AUTO');
  if(ga)field('wing_ai',[[false,'Off'],[true,'On']],false);
  else field('anti_ice',[['off','Off'],['engine','Engine only'],['engine_wing','Engine and wing']],'off');
  $('note').textContent='The main N1 chart is used first. QRH adjustments follow the selected equipment settings.';
  return;
 }
 if(op.id==='brake'){
  field('mass_kg',null);
  field('corrected_kias',null);
  field('alt_ft',null);
  field('oat_c',null);
  field('category',[['A','Category A · printed schedule']],'A');
  const aircraft=$('variant').value,reverse=field('reverse',brakeReverseOptions,'two');
  const events=field('event',brakeEventOptions(aircraft,reverse.value),'rto');
  function setEvents(prev){
   const list=brakeEventOptions(aircraft,reverse.value);
   options(events,list);events.value=list.some(([id])=>id===prev)?prev:list[0][0];
  }
  setEvents('rto');
  reverse.onchange=()=>{setEvents(events.value);invalidate()};
  field('taxi_miles',null,0);field('residual_million_ft_lb',null,0);
  $('note').textContent='Enter a speed already wind-corrected according to the chart.';
  return;
 }
 if(op.id==='driftRange'){
  const group='distance_source',modes=[['ground','Ground distance + wind'],['air','Air distance']];
  const sel=field(group,modes),initial=Object.fromEntries(Object.entries(controls).map(([k,e])=>[k,e.value]));
  let last=sel.value;
  const savedFields=new Map();
  function rebuild(){
   savedFields.set(last,Object.fromEntries(Object.entries(controls).map(([k,e])=>[k,e.value])));
   while($('fields').children.length>1)$('fields').lastChild.remove();
   const v=sel.value,values=savedFields.get(v)??initial;
   controls={[group]:sel};last=v;
   const add=(k,options=null,def)=>field(k,options,values[k]??def);
   add('start_kg');
   if(v==='ground'){add('ground_nm');add('headwind_kt',null,0)}else add('air_nm');
   $('note').textContent='For driftdown to the level-off altitude, followed by long-range cruise. Published fuel figures include APU fuel.';
  }
  sel.onchange=()=>{rebuild();invalidate()};rebuild();return;
 }
 for(const [i,k] of (op.axes||[]).entries()){if(k==='anti_ice')field(k,[['off','Off'],['engine','Engine'],['engine_wing','Engine and wing']],'off');else if(k==='apu_allowance')field(k,[[true,'Include the published allowance'],[false,'Engine fuel only']],true);else if(k==='reverse')field(k,['two','none']);else if(k==='event')field(k,['rto','manual','max_auto','ab3','ab2','ab1']);else if(k==='rsep')field(k,[[true,'Installed'],[false,'Not installed']],true);else if(k==='flaps'&&op.id==='maneuver')field(k,[[0,'UP'],...[1,5,10,15,25,30,40].map(n=>[n,'Flaps '+n])],0);else if(k==='flaps')field(k,v.startsWith('737-300')?[1,5,15]:[5,15],5);else if(op.table){const vals=[...new Set(op.table.records.map(r=>r[i]))].filter(Number.isFinite).sort((a,b)=>a-b);field(k,op.table.exact_axes?.includes(k)?vals:null,vals[0]);}else field(k,null);}
 if(op.table){
  const evidence=uasAltitudeEvidence(op.table,all);
  $('note').textContent=evidence?'Printed pressure-altitude rows · '+evidence.choices+'. Interpolation stays within the selected speed schedule.':
   'Printed table lookup · unsupported ranges and withheld cells return no result.';
 }
 }
 function invalidate(){
   clearResult();
 }
 $('fields').addEventListener('input',invalidate);
 $('fields').addEventListener('change',invalidate);
 $('variant').onchange=config;config();
 $('form').onsubmit=e=>{
  e.preventDefault();
  const v=$('variant').value,x={};
  if(!active||$('calculate').disabled)return;
  const details=[...entryDetails];
  if(active.id==='brake')for(const key of ['reverse','event']){
   const select=controls[key],option=select?.selectedOptions?.[0];
   if(option)details.push(option.textContent);
  }
  const context={variant:v,operation:active.id,title:active.title,heading:active.heading,details,inputs:x,landing:selectedRow,gaPairs};
  try{
   for(const [k,el] of Object.entries(controls)){
    if(el.value==='')throw Error('Enter '+pretty(k));
    if(el.tagName==='INPUT'&&signedFields.has(k)){
     const n=readSignedNumber(el.value);
     if(!Number.isFinite(n))throw Error('Enter a valid number for '+pretty(k));
     x[k]=n;continue;
    }
    x[k]=['manual_speedbrakes','engine_ai','wing_ai','rsep','apu_allowance'].includes(k)?el.value==='true':
     ['packs','reverse','event','temperature_type','speed_source','distance_source','anti_ice','category'].includes(k)?el.value:Number(el.value);
   }
   let r;
   if(active.landing)r=api.landing(selectedRow.id,x);
   else if(active.mode){
    if(active.mode==='MCT_INITIAL')x.mach=.74;
    if(active.mode==='GA'){
     const {temperature_type,temperature_c,...rest}=x;
     x.temperature_type==='OAT'?rest.oat_c=temperature_c:rest.tat_c=temperature_c;
     r=api.n1(v,active.mode,n1BleedInput(active.mode,rest));r={...r,oat_c:rest.oat_c??gaOat(r.tat_c)};
    }else r=api.n1(v,active.mode,n1BleedInput(active.mode,x));
   }else if(active.run)r=active.run(v,x);
   else if(active.table)r=withUasAltitudePath(rawWithPartial(core,active.table,x));
   else throw Error('Source required');
   result(r,context,all);
  }catch(e){
   const gap=sourceGap20(v,active.id,x,e);
   if(gap)result(gap,context,all);else error(e,{context,table:active.table,tables:all});
  }
 };
}
start().catch(e=>{error(e,{startup:true});$('note').textContent=e?.message==='QRH data connection timed out'?'Unable to load source data: connection timed out.':'Unable to load source data. Reload the page.'});
