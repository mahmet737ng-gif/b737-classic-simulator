import {aircraftLabel} from './aircraft-labels.mjs?v=118';
import {createOriginalChart} from './original-chart.mjs?v=128';
import {signedSum} from './walkthrough.mjs?v=101';
import {qrhTitle,landingPlate} from './qrh-titles.mjs?v=126';
/* Renders the calculation's own operands, source cells and partial results. Never computes a new performance result. */
const labels={packs_off:'Packs OFF',packs_high:'Packs HIGH',engine_ai:'Engine anti-ice',engine_wing_ai:'Engine and wing anti-ice',wing_ai_aEO:'Wing anti-ice · all engines',wing_ai_OEI:'Wing anti-ice · one engine',pitch_deg:'Pitch (°)',vs_fpm:'Vertical speed (ft/min)',bti:'Brake temperature indicator (index, not °C)',possible_statuses:'Printed zones',anti_ice:'Anti-ice',apu_allowance:'Include APU fuel allowance',capability_ft:'Altitude capability (ft)',base_capability_ft:'Base altitude (ft)',cruise_fuel_flow_kg_h:'Total cruise fuel flow (kg/h)',ff_kg_h_eng:'Engine fuel flow (kg/h)',kias:'Indicated airspeed (kt)',rsep:'RSEP installed',cooling_method:'Cooling readout',printed_folio:'QRH folio',brake_cooling_a:'Category A cooling time',reverse:'Reverse thrust',event:'Braking mode',category:'Brake category',status:'Cooling status',pdf_page:'PDF page',inflight_gear_down_min:'In-flight, gear down (min)',brake_two_rto:'RTO · two reversers',
 mass_kg:'Weight (kg)',start_kg:'Starting weight (kg)',alt_ft:'Pressure altitude (ft)',corrected_kias:'Corrected brake-on speed (kt)',oat_c:'OAT (°C)',tat_c:'TAT (°C)',temperature_c:'Temperature (°C)',isa_delta_c:'ISA deviation (°C)',reference_million_ft_lb:'Reference energy (M ft·lb / brake)',million_ft_lb:'Energy (M ft·lb / brake)',adjusted_million_ft_lb:'Adjusted energy (M ft·lb / brake)',total_million_ft_lb:'Total energy (M ft·lb / brake)',residual_million_ft_lb:'Residual energy (M ft·lb / brake)',taxi_miles:'Taxi distance (mi)',taxi_million_ft_lb:'Taxi energy (M ft·lb / brake)',n1_pct:'N1 (%)',delta_n1_pct:'N1 correction (percentage points)',base_n1_pct:'Base N1 (%)',distance_ft:'Landing distance (ft)',distance_m:'Landing distance (m)',time_min:'Time (min)',ground_min:'Ground cooling (min)',inflight_min:'In-flight cooling (min)',delta_kg:'Weight correction (kg)',kg:'Weight (kg)',cg_mac_pct:'CG (% MAC)',headwind_kt:'Headwind (kt)',downhill_pct:'Downhill slope (%)',above_chart_speed_kt:'Above chart reference (kt)',air_nm:'Air distance (NM)',normal_limit_kg:'Normal obstacle limit (kg)',brake_reference:'Reference brake energy',pmc_obstacle:'PMC OFF obstacle table',reference:'Reference landing distance',approach_speed:'Approach speed correction',profile:'Landing profile',fuel_kg:'Adjusted fuel (kg)',reference_fuel_kg:'Reference fuel (kg)',delta_fuel_kg:'Fuel adjustment (kg)',reference_kg:'Reference fuel (kg)',ground_nm:'Ground distance (NM)',reversers:'Operative reversers',manual_speedbrakes:'Manual speedbrakes',temperature_type:'Temperature source'};
const titles={oeiCapability:'Engine-out LRC altitude capability',oeiFuel:'Engine-out LRC fuel flow',coolBti:'Brake cooling by indicator',driftRange:'Driftdown and cruise fuel / time',route:'Checkpoint fuel and time',landing:'Landing distance',brake:'Brake energy and cooling',n1:'N1 and corrections',taxi:'Total brake energy',drift:'Drift down',driftTime:'Drift down time',gear:'Gear-down altitude capability'};
const statusText={NO_VERIFIED_REFERENCE_ENERGY:'No verified reference energy at these inputs.',AMBIGUOUS_PRINTED_BTI_BOUNDARY:'The printed boundary belongs to both zones. No numeric output.',TRAINING_INTERPOLATION:'Training interpolation, not a published time',PRINTED_CELL:'Published cell',NO_SPECIAL_PROCEDURE_TABLE:'No special procedure range',FUSE_PLUG_MELT_ZONE:'Fuse plug melt range',CAUTION:'Caution range',COOLING_SOURCE_NOT_AVAILABLE:'No source chart for this configuration',NO_EXACT_PRINTED_COOLING_CELL:'No exact printed cell in this mode.',NO_PRINTED_VALUE:'No printed cell.',NO_PRINTED_COOLING_VALUE:'No usable printed cell.'};
const f=x=>typeof x==='number'?new Intl.NumberFormat('en-US',{maximumSignificantDigits:9,useGrouping:true}).format(x):typeof x==='boolean'?(x?'Yes':'No'):String(x);
const label=x=>labels[x]??x.replaceAll('_',' ');
const shown=(key,value)=>key==='anti_ice'?({off:'Off',engine:'Engine only',engine_wing:'Engine and wing'}[value]??f(value)):key==='reverse'?({two:'Two reversers',none:'No reverse'}[value]??f(value)):key==='event'&&value==='rto'?'RTO':key==='cooling_method'?({training:'Training interpolation',printed:'Printed cells only'}[value]??f(value)):f(value);
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n};
const values=(keys,vs)=>Object.fromEntries(keys.map((k,i)=>[k,vs[i]]));
const line=(s)=>el('p',s,'p-equation');
function chips(data){const dl=el('dl',null,'p-chips');for(const [key,value] of Object.entries(data)){if(!['number','string','boolean'].includes(typeof value))continue;const d=el('div');d.append(el('dt',label(key)),el('dd',shown(key,value)));dl.append(d)}return dl}
function sourceTable(headers,rows){const wrapper=el('div',null,'p-table-scroll');wrapper.tabIndex=0;wrapper.setAttribute('role','region');wrapper.setAttribute('aria-label','Source table values');const table=el('table');const h=el('tr');for(const head of headers){const th=el('th',head);th.scope='col';h.append(th)}const thead=el('thead');thead.append(h);const tbody=el('tbody');for(const row of rows){const tr=el('tr',null,row.hot?'selected':null);for(const data of row.cells)tr.append(el('td',data));tbody.append(tr)}table.append(thead,tbody);wrapper.append(table);return wrapper}
function cells(tree,m=[]){if(tree.kind==='cell')m.push(tree);else if(tree.kind==='bin')cells(tree.child,m);else{cells(tree.lower,m);cells(tree.upper,m)}return m}
function topValues(node){return node.kind==='bin'?topValues(node.child):node.values}
const SVG='http://www.w3.org/2000/svg';
function plot(node,axis,field,i){
 const a=topValues(node.lower)[i],b=topValues(node.upper)[i],y=topValues(node)[i];
 const t=(node.x-node.lo)/(node.hi-node.lo),x=82+t*296;
 const min=Math.min(a,b),range=Math.abs(b-a);const py=v=>range?107-((v-min)/range)*64:75;
 const svg=document.createElementNS(SVG,'svg');svg.setAttribute('viewBox','0 0 460 172');svg.setAttribute('role','img');
 svg.setAttribute('aria-label',label(axis)+': '+f(node.lo)+' to '+f(node.hi)+'; '+label(field)+' at '+f(node.x)+' is '+f(y));
 const draw=(name,attrs,text)=>{const n=document.createElementNS(SVG,name);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);if(text)n.textContent=text;svg.append(n)};
 draw('path',{d:'M78 20 V125 H395',class:'p-axis'});
 draw('line',{x1:82,y1:py(a),x2:378,y2:py(b),class:'p-curve'});
 draw('path',{d:'M78 '+py(y)+' H'+x+' V125',class:'p-guide'});
 for(const [xx,yy,cls] of [[82,py(a),'p-dot'],[378,py(b),'p-dot'],[x,py(y),'p-hit']])draw('circle',{cx:xx,cy:yy,r:cls==='p-hit'?6:4,class:cls});
 for(const [v,xx,yy,anchor] of [[f(node.lo),82,144,'start'],[f(node.hi),378,144,'end'],[f(node.x),x,161,'middle'],[f(y),x,py(y)-12,'middle']])draw('text',{x:xx,y:yy,'text-anchor':anchor},v);
 return svg
}
function showLookup(trace,{blocked=false}={}){
 const {node,fields,axes}=trace;
 const fragment=document.createDocumentFragment();
 fragment.append(sourceTable([...axes.map(label),...fields.map(label),'PDF'],cells(node).map(c=>({hot:true,cells:[...axes.map(a=>f(c.coords[a])),...c.values.map(f),f(c.page)]}))));
 if(blocked){fragment.append(el('p','Boundary cells shown for reference. No cooling time calculated.','p-note'));return fragment}
 const walk=n=>{
  if(n.kind==='cell')return;
  if(n.kind==='bin'){fragment.append(line(label(n.axis)+': '+f(n.input)+' → '+f(n.x)+' (published bin)'));walk(n.child);return}
  walk(n.lower);walk(n.upper);
  const a=topValues(n.lower),b=topValues(n.upper),eq=el('div',null,'p-math');
  eq.append(el('h4','Interpolation: '+label(n.axis)),...fields.map((k,i)=>line(label(k)+' = '+f(a[i])+' + ('+f(b[i])+' − '+f(a[i])+') × (('+f(n.x)+' − '+f(n.lo)+') / ('+f(n.hi)+' − '+f(n.lo)+')) = '+f(n.values[i]))));
  eq.append(plot(n,n.axis,fields[0],0));fragment.append(eq)
 };
 walk(node);
 if(node.kind==='cell')fragment.append(el('p','Exact table cell.','p-note'));
 return fragment
}
function landingTable(r,d,x){
 const signed=(v,positive,negative)=>v>=0?positive:negative;
 const m=x.mass_kg-r.ref_mass_kg;
 const coeff={
  reference:'Printed reference: '+f(r.ref_mass_kg)+' kg',
  mass:'|'+f(m)+'| ÷ '+f(r.weight_step_kg)+' × '+f(signed(m,r.heavier,r.lighter)),
  altitude:f(r.alt)+' × '+f(x.alt_ft)+' ÷ 1,000',
  wind:'|'+f(x.headwind_kt)+'| ÷ 10 × '+f(signed(x.headwind_kt,r.head,r.tail)),
  slope:'|'+f(x.downhill_pct)+'| × '+f(signed(x.downhill_pct,r.downhill,r.uphill)),
  approach_speed:f(r.speed)+' × '+f(x.above_chart_speed_kt)+' ÷ '+f(r.speed_step_kt),
  temperature:'|'+f(x.isa_delta_c)+'| ÷ 10 × '+f(signed(x.isa_delta_c,r.warmer,r.colder)),
  reverse:f(x.reversers)+' operative',
  speedbrakes:'Printed speedbrake correction',
 };
 return sourceTable(['Chart component','Substitution','Distance (ft)'],Object.entries(d.terms_ft).map(([k,v])=>({hot:k==='reference'||v!==0,cells:[label(k),coeff[k],f(v)]})))
}
function sumRecord(record,result,unit){const vs=Object.values(record);return line(vs.map((v,i)=>i===0?f(v):v<0?'− '+f(-v):'+ '+f(v)).join(' ')+' = '+f(result)+' '+unit)}
export function renderProof(root,data,ctx,onReady){
 const {inputs,operation,variant,landing,gaPairs}=ctx;
 const mode=operation.split(':')[0];const steps=el('div',null,'p-steps');
 const pages=data.pages||[data.pdf_page].filter(Boolean);
 const header=el('header',null,'p-banner');header.append(el('span','UNIFIED  /  QRH VISUAL WALKTHROUGH','p-kicker'),el('h2',ctx.details?.[0]||ctx.heading||titles[mode]||'Calculation trace'),el('p',aircraftLabel(variant)+' · FLYSEPEHRAN QRH Rev.06'));
 const input=el('section',null,'p-input');input.append(el('h3','Inputs'),chips({...inputs,...(landing?{profile:landingPlate(landing,operation.split(':')[1])}:{})}));
 let index=0;
 function step(title,...content){const item=el('section',null,'p-step');const h=el('div',null,'p-step-title');h.append(el('span',String(++index),'p-index'),el('h3',title));item.append(h,...content.filter(Boolean));steps.append(item)}
 const ts=data.proof_tables??(data.lookup_trace?[data.lookup_trace]:[]);
 let headline={};const pre=[],post=[];if(data.proof_entry_step)pre.push(data.proof_entry_step);if(data.calculation_steps)post.push(...data.calculation_steps);
 if(landing){
  step('Selected reference row',chips({profile:landingPlate(landing,operation.split(':')[1]),pdf_page:data.pdf_page}));
  step('Apply corrections',landingTable(landing,data,inputs));
  step('Add the distance corrections',sumRecord(data.terms_ft,data.distance_ft,'ft'),line(f(data.distance_ft)+' × 0.3048 = '+f(data.distance_m)+' m'));
  post.push({title:'Add the distance corrections',lines:[
   signedSum(Object.values(data.terms_ft).filter((v,i)=>i===0||v!==0))+' = '+f(data.distance_ft)+' ft',
   f(data.distance_ft)+' × 0.3048 = '+f(data.distance_m)+' m'
  ]});
  headline={distance_ft:data.distance_ft,distance_m:data.distance_m};
 }else if(data.status==='OUTSIDE_PUBLISHED_QRH_RANGE'){
  headline={status:'Outside published QRH range'};
 }else{
  if(operation==='n1:GA'&&inputs.temperature_type==='OAT'&&!data.input_lookup_trace){
   const x=inputs.temperature_c,i=gaPairs.findIndex(row=>row[0]>=x);
   const upper=gaPairs[i],lower=upper?.[0]===x?null:gaPairs[i-1];
   if(upper)pre.push({title:'Convert OAT to TAT',lines:[lower?f(lower[1])+' + (('+f(x)+' − '+f(lower[0])+') ÷ ('+f(upper[0])+' − '+f(lower[0])+')) × ('+f(upper[1])+' − '+f(lower[1])+') = '+f(data.tat_c)+' °C TAT':f(x)+' °C OAT → '+f(data.tat_c)+' °C TAT']});
   if(upper)step('Convert OAT to TAT',showLookup({name:'GA temperature conversion',axes:['oat_c'],fields:['tat_c'],node:lower?{kind:'between',axis:'oat_c',x,lo:lower[0],hi:upper[0],values:[data.tat_c],lower:{kind:'cell',coords:{oat_c:lower[0]},values:[lower[1]],page:'—'},upper:{kind:'cell',coords:{oat_c:upper[0]},values:[upper[1]],page:'—'}}:{kind:'cell',coords:{oat_c:x},values:[data.tat_c],page:'—'}}));
  }
  for(const t of ts)step(qrhTitle(t.name,variant)?.title??label(t.name),showLookup(t));
  if(mode==='n1'){
   const c=data.corrections??{};
   step('Apply corrections to base N1',chips({base_n1_pct:data.base_n1_pct,...c,schedule:data.schedule}),sumRecord({base:data.base_n1_pct,...c},data.n1_pct,'%'));
   post.push({title:'Apply corrections to base N1',lines:[
    ...Object.entries(c).map(([k,v])=>label(k)+': '+f(v)+' points'),
    signedSum([data.base_n1_pct,...Object.values(c)])+' = '+f(data.n1_pct)+'% N1'
   ]});
   headline={n1_pct:data.n1_pct};
  }else if(mode==='brake'&&['NO_PUBLISHED_REVERSE_EVENT_ADJUSTMENT','NO_VERIFIED_REFERENCE_ENERGY'].includes(data.status)){
   headline={status:statusText[data.status]??'Cooling time unavailable'};
  }else if(mode==='brake'||mode==='taxi'){
   const {adjusted_million_ft_lb,taxi_million_ft_lb,residual_million_ft_lb,total_million_ft_lb}=data;
   const parts={adjusted_million_ft_lb,taxi_million_ft_lb,residual_million_ft_lb};
   step('Add taxi and residual energy',line(f(inputs.taxi_miles)+' mi × 1 M ft·lb / mi = '+f(taxi_million_ft_lb)+' M ft·lb'),chips(parts),sumRecord(parts,total_million_ft_lb,'M ft·lb / brake'));
   headline={total_million_ft_lb};
   if(mode==='brake'){
    const z=data.cooling_source;
    const displayed=Object.fromEntries(Object.entries(data).filter(([k,v])=>(k.endsWith('_min')||k==='bti')&&typeof v==='number'));
    const blocked=!['PRINTED_CELL','TRAINING_INTERPOLATION'].includes(data.status);
    const appendix=z?chips({category:data.category??inputs.category,no_special_procedure_max:z.no_special_energy_max,caution_range:z.caution_energy?.map(f).join(' → '),fuse_plug_melt_min:z.fuse_energy_min,pdf_page:z.pdf_page,printed_folio:z.printed_folio}):null;
    step('Read the cooling table',appendix,data.cooling_trace&&showLookup(data.cooling_trace,{blocked}),el('p',data.cooling_explanation??statusText[data.status]??data.status,'p-note'));
    if(blocked&&!data.zone_actions)post.push({title:'Cooling time not calculated',lines:[data.cooling_explanation??statusText[data.status]??data.status]});
    headline=Object.keys(displayed).length?{...displayed,status:statusText[data.status]??data.status}:{status:statusText[data.status]??data.status};
   }else{
    post.push({title:'Add taxi and residual energy',lines:[
     f(inputs.taxi_miles)+' mi × 1 M ft·lb/mi = '+f(taxi_million_ft_lb)+' M ft·lb',
     signedSum(Object.values(parts))+' = '+f(total_million_ft_lb)+' M ft·lb per brake'
    ]});
   }
  }else if(mode==='coolBti'){
   headline={...data,status:statusText[data.status]??data.status};
   headline=Object.fromEntries(['bti','ground_min','inflight_gear_down_min','possible_statuses','status'].filter(k=>Object.hasOwn(headline,k)).map(k=>[k,headline[k]]));
   if(data.decision_basis==='SIMULATOR_CAUTION_AT_BTI_BOUNDARY'){
    post.push({title:'Resolve the printed overlap for training',lines:['The QRH includes 6.3 in both zones. This trainer treats exactly 6.3 as Caution.']});
   }else if(!data.zone_actions)post.push({title:'Read the published BTI column',lines:[data.status==='PRINTED_CELL'?'BTI '+f(data.bti)+' → '+f(data.ground_min)+' min on ground; '+f(data.inflight_gear_down_min)+' min in flight with gear down.':data.possible_statuses?'Caution and Fuse Plug Melt both include 6.3 in print. BTI alone does not distinguish them; no time is reported.':headline.status]});
  }else if(mode==='driftRange'){
   headline={air_nm:data.air_nm,fuel_kg:data.fuel_kg,time_min:data.time_min};
   post.push({title:'Combine the driftdown and level-off cruise lookup',lines:['Air distance: '+f(data.air_nm)+' NM','Fuel including APU: '+f(data.fuel_kg)+' kg','Time: '+f(data.time_min)+' min']});
  }else if(mode==='maneuver'){
   headline={kias:data.kias,selection:data.selection};
   post.push({title:'Select the QRH maneuvering speed',lines:[data.selection+' → '+f(data.kias)+' kt']});
  }else if(mode==='route'){
   headline={air_nm:data.air_nm,reference_fuel_kg:data.reference_fuel_kg,time_min:data.time_min};
   if(Number.isFinite(data.fuel_kg)){
    post.push({title:'Apply fuel correction for checkpoint weight',lines:[signedSum([data.reference_fuel_kg,data.delta_fuel_kg])+' = '+f(data.fuel_kg)+' kg','Time comes from the reference table: '+f(data.time_min)+' min.']});
    headline.fuel_kg=data.fuel_kg;
   }else post.push({title:'Adjusted fuel unavailable',lines:['Reference fuel or weight falls outside the printed correction table. Only reference fuel and time are shown.']});
  }else if(mode==='pmcWeight'||mode==='pmcSpeed'){
   const r=data.delta_kg??data.delta_kt;
   if(r){
    step('Printed corrections',sourceTable(['Printed row (1-based)','Correction','Value'],Object.entries(r).map(([k,v])=>({hot:true,cells:[f(data.row+1),label(k),f(v)+' '+(mode==='pmcWeight'?'kg':'kt')]}))));
    headline=Object.fromEntries(Object.entries(r).map(([k,v])=>[k,f(v)+' '+(mode==='pmcWeight'?'kg':'kt')]));
    post.push({title:'Read the published corrections',lines:Object.entries(headline).map(([k,v])=>label(k)+': '+v)});
   }else headline={status:statusText[data.status]??data.status};
  }else if(mode==='pmcObstacle')headline={delta_kg:data.delta_kg};
  else if(mode==='driftTime')headline={time_min:data.time_min};
  else headline=data.values??{};
 }
 if(data.zone_actions){
  headline={status:data.zone_actions.label};
  post.push({title:'QRH actions · '+data.zone_actions.printed_folio+' (PDF '+data.zone_actions.pdf_page+')',lines:data.zone_actions.lines});
 }
 if(data.quality?.includes('owner_confirmed_source_correction_109'))post.push({title:'Holding IAS source correction',lines:['PDF 629 shows an incomplete IAS cell. The owner confirmed 241 KIAS for this simulator at 60,000 kg and 15,000 ft. N1 and fuel flow are unchanged.']});
 if(data.withheld_fields?.length)post.push({title:'Only verified fields shown',lines:['Withheld: '+data.withheld_fields.map(label).join(', ')+'.']});
 if(data.source_normalizations?.length)step('Source transcription notes',...data.source_normalizations.map(r=>chips(r)));
 if(!Object.keys(headline).length)headline=Object.fromEntries(Object.entries(data).filter(([k,v])=>/(_nm|_kg|_kt|_min|_ft|_c|_pct)$/.test(k)&&typeof v==='number'));
 const end=el('section',null,'p-outcome');
 end.append(el('h3','Final result'),chips(headline));

 end.append(el('p','Simulator training only. Not for flight operations.','p-note'));
 const foot=el('p',[pages.length?'PDF pages: '+pages.join(', '):'', 'Training only. Tables below list the operands used by the calculator.'].filter(Boolean).join(' · '),'p-foot');
 const details=el("details",null,"qrh-original");details.append(el("summary","Calculation details"),steps,foot);
 const walkthrough=createOriginalChart(data,ctx,{intro:input,outcome:end,pre,post,onReady});
 root.replaceChildren(header,walkthrough,details);
 return ()=>{
  root.hidden=false;
  walkthrough.openWalkthrough();
  root.scrollIntoView({block:'start'});
 };
}
