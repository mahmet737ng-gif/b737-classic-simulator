/* Renders the calculation's own operands, source cells and partial results. Never computes a new performance result. */
const labels={cooling_method:'Cooling readout',printed_folio:'QRH folio',brake_cooling_a:'Category A cooling time',reverse:'Reverse thrust',event:'Braking mode',category:'Brake category',status:'Cooling status',pdf_page:'PDF page',inflight_gear_down_min:'In-flight, gear down (min)',brake_two_rto:'RTO · two reversers',
 mass_kg:'Weight (kg)',start_kg:'Starting weight (kg)',alt_ft:'Pressure altitude (ft)',corrected_kias:'Corrected brake-on speed (kt)',oat_c:'OAT (°C)',tat_c:'TAT (°C)',temperature_c:'Temperature (°C)',isa_delta_c:'ISA deviation (°C)',reference_million_ft_lb:'Reference energy (M ft·lb / brake)',million_ft_lb:'Energy (M ft·lb / brake)',adjusted_million_ft_lb:'Adjusted energy (M ft·lb / brake)',total_million_ft_lb:'Total energy (M ft·lb / brake)',residual_million_ft_lb:'Residual energy (M ft·lb / brake)',taxi_miles:'Taxi distance (mi)',taxi_million_ft_lb:'Taxi energy (M ft·lb / brake)',n1_pct:'N1 (%)',delta_n1_pct:'N1 correction (percentage points)',base_n1_pct:'Base N1 (%)',distance_ft:'Landing distance (ft)',distance_m:'Landing distance (m)',time_min:'Time (min)',ground_min:'Ground cooling (min)',inflight_min:'In-flight cooling (min)',trim_units:'Trim (units)',base_units:'Base trim (units)',delta_units:'Weight correction (trim units)',delta_kg:'Weight correction (kg)',kg:'Weight (kg)',cg_mac_pct:'CG (% MAC)',headwind_kt:'Headwind (kt)',downhill_pct:'Downhill slope (%)',above_chart_speed_kt:'Above chart reference (kt)',air_nm:'Air distance (NM)',normal_limit_kg:'Normal obstacle limit (kg)',brake_reference:'Reference brake energy',pmc_obstacle:'PMC OFF obstacle table',reference:'Reference landing distance',approach_speed:'Approach speed correction',profile:'Landing profile'};
const titles={landing:'از جدول مرجع تا مسافت نهایی',brake:'از انرژی مرجع تا وضعیت خنک‌کاری',n1:'از N1 پایه تا اعمال اصلاحات',taxi:'از انرژی اصلاح‌شده تا انرژی کل',trim:'از تریم پایه تا اصلاح وزن',drift:'از ورودی‌ها تا خروجی جدول Drift Down',driftTime:'از مسافت هوایی تا زمان',gear:'از ورودی‌ها تا سقف پرواز با چرخ باز'};
const statusText={TRAINING_INTERPOLATION:'درون‌یابی آموزشی بین دو سلول چاپ‌شده؛ نه زمان چاپ‌شده یا توصیهٔ عملیاتی',PRINTED_CELL:'سلول چاپ‌شدهٔ جدول',NO_SPECIAL_PROCEDURE_TABLE:'بازهٔ «بدون رویهٔ ویژه» در جدول',FUSE_PLUG_MELT_ZONE:'بازهٔ Fuse Plug Melt در جدول',CAUTION:'بازهٔ Caution در جدول',COOLING_SOURCE_NOT_AVAILABLE:'منبع خنک‌کاری برای این انتخاب موجود نیست',NO_EXACT_PRINTED_COOLING_CELL:'عدد دقیق چاپ‌شده برای این انرژی نیست؛ این حالت زمان درون‌یابی‌شده نمی‌دهد.',NO_PRINTED_VALUE:'سلول چاپ‌شده موجود نیست؛ نتیجه‌ای ساخته نشد.',NO_PRINTED_COOLING_VALUE:'سلول چاپ‌شدهٔ قابل استفاده پیدا نشد.'};
const f=x=>typeof x==='number'?new Intl.NumberFormat('en-US',{maximumSignificantDigits:9,useGrouping:true}).format(x):typeof x==='boolean'?(x?'Yes':'No'):String(x);
const label=x=>labels[x]??x.replaceAll('_',' ');
const shown=(key,value)=>key==='reverse'?({two:'Two reversers',none:'No reverse'}[value]??f(value)):key==='event'&&value==='rto'?'RTO':key==='cooling_method'?({training:'Training interpolation',printed:'Printed cells only'}[value]??f(value)):f(value);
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
 if(blocked){fragment.append(el('p','سلول‌های دو سرِ بازه فقط برای ردگیری نشان داده شده‌اند. از آن‌ها زمان خنک‌کاری تولید نشده است.','p-note'));return fragment}
 const walk=n=>{
  if(n.kind==='cell')return;
  if(n.kind==='bin'){fragment.append(line(label(n.axis)+': '+f(n.input)+' → '+f(n.x)+' (published bin)'));walk(n.child);return}
  walk(n.lower);walk(n.upper);
  const a=topValues(n.lower),b=topValues(n.upper),eq=el('div',null,'p-math');
  eq.append(el('h4','درون‌یابی: '+label(n.axis)),...fields.map((k,i)=>line(label(k)+' = '+f(a[i])+' + ('+f(b[i])+' − '+f(a[i])+') × (('+f(n.x)+' − '+f(n.lo)+') / ('+f(n.hi)+' − '+f(n.lo)+')) = '+f(n.values[i]))));
  eq.append(plot(n,n.axis,fields[0],0));fragment.append(eq)
 };
 walk(node);
 if(node.kind==='cell')fragment.append(el('p','سلول دقیق جدول؛ بدون درون‌یابی.','p-note'));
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
export function renderProof(root,data,ctx){
 const {inputs,operation,variant,landing,gaPairs}=ctx;
 const mode=operation.split(':')[0];const steps=el('div',null,'p-steps');
 const pages=data.pages||[data.pdf_page].filter(Boolean);
 const header=el('header',null,'p-banner');header.append(el('span','UNIFIED  /  QRH VISUAL WALKTHROUGH','p-kicker'),el('h2',titles[mode]||'مسیر محاسبه و سلول‌های منبع'),el('p',ctx.title+' · '+variant.replace('@',' / ')+' · FLYSEPEHRAN QRH Rev.06'));
 const input=el('section',null,'p-input');input.append(el('h3','ورودی‌ها'),chips({...inputs,...(landing?{profile:[landing.condition,landing.surface,landing.braking,landing.vref].join(' · ')}:{})}));
 let index=0;
 function step(title,...content){const item=el('section',null,'p-step');const h=el('div',null,'p-step-title');h.append(el('span',String(++index),'p-index'),el('h3',title));item.append(h,...content.filter(Boolean));steps.append(item)}
 const ts=data.proof_tables??(data.lookup_trace?[data.lookup_trace]:[]);
 let headline={};
 if(landing){
  step('ردیف مرجع انتخاب‌شده',chips({profile:[data.condition,data.surface,data.braking,data.vref].join(' · '),pdf_page:data.pdf_page}));
  step('اصلاحات جدول و جای‌گذاری اعداد',landingTable(landing,data,inputs));
  step('جمع مسافت مرجع و اصلاحات',sumRecord(data.terms_ft,data.distance_ft,'ft'),line(f(data.distance_ft)+' × 0.3048 = '+f(data.distance_m)+' m'));
  headline={distance_ft:data.distance_ft,distance_m:data.distance_m};
 }else{
  if(operation==='n1:GA'&&inputs.temperature_type==='OAT'){
   const x=inputs.temperature_c,i=gaPairs.findIndex(row=>row[0]>=x);
   const upper=gaPairs[i],lower=upper?.[0]===x?null:gaPairs[i-1];
   if(upper)step('تبدیل OAT به TAT پیش از خواندن N1',showLookup({name:'GA temperature conversion',axes:['oat_c'],fields:['tat_c'],node:lower?{kind:'between',axis:'oat_c',x,lo:lower[0],hi:upper[0],values:[data.tat_c],lower:{kind:'cell',coords:{oat_c:lower[0]},values:[lower[1]],page:'—'},upper:{kind:'cell',coords:{oat_c:upper[0]},values:[upper[1]],page:'—'}}:{kind:'cell',coords:{oat_c:x},values:[data.tat_c],page:'—'}}));
  }
  for(const t of ts)step('جدول · '+label(t.name),showLookup(t));
  if(mode==='n1'){
   const c=data.corrections??{};
   step('اعمال اصلاحات به N1 پایه',chips({base_n1_pct:data.base_n1_pct,...c,schedule:data.schedule}),sumRecord({base:data.base_n1_pct,...c},data.n1_pct,'%'));
   headline={n1_pct:data.n1_pct};
  }else if(mode==='brake'||mode==='taxi'){
   const {adjusted_million_ft_lb,taxi_million_ft_lb,residual_million_ft_lb,total_million_ft_lb}=data;
   const parts={adjusted_million_ft_lb,taxi_million_ft_lb,residual_million_ft_lb};
   step('افزودن انرژی تاکسی و انرژی باقی‌مانده',line(f(inputs.taxi_miles)+' mi × 1 M ft·lb / mi = '+f(taxi_million_ft_lb)+' M ft·lb'),chips(parts),sumRecord(parts,total_million_ft_lb,'M ft·lb / brake'));
   headline={total_million_ft_lb};
   if(mode==='brake'){
    const z=data.cooling_source;
    const displayed=Object.fromEntries(Object.entries(data).filter(([k,v])=>k.endsWith('_min')&&typeof v==='number'));
    const blocked=!['PRINTED_CELL','TRAINING_INTERPOLATION'].includes(data.status);
    const appendix=z?chips({category:inputs.category,no_special_procedure_max:z.no_special_energy_max,caution_range:z.caution_energy?.map(f).join(' → '),fuse_plug_melt_min:z.fuse_energy_min,pdf_page:z.pdf_page,printed_folio:z.printed_folio}):null;
    step('بررسی جدول زمان خنک‌کاری',appendix,data.cooling_trace&&showLookup(data.cooling_trace,{blocked}),el('p',statusText[data.status]??data.status,'p-note'));
    Object.assign(headline,displayed,{status:statusText[data.status]??data.status});
   }
  }else if(mode==='trim'){
   const base=ts[0]?topValues(ts[0].node)[0]:undefined;
   step('اعمال اصلاح وزن به تریم پایه',chips({base_units:base,delta_units:data.delta_units}),sumRecord({base,weight:data.delta_units},data.trim_units,'units'));
   headline={trim_units:data.trim_units};
  }else if(mode==='pmcWeight'||mode==='pmcSpeed'){
   const r=data.delta_kg??data.delta_kt;
   if(r){
    step('ردیف و اصلاحات چاپ‌شده',sourceTable(['Printed row (1-based)','Correction','Value'],Object.entries(r).map(([k,v])=>({hot:true,cells:[f(data.row+1),label(k),f(v)+' '+(mode==='pmcWeight'?'kg':'kt')]}))));
    headline=Object.fromEntries(Object.entries(r).map(([k,v])=>[k,f(v)+' '+(mode==='pmcWeight'?'kg':'kt')]));
   }else headline={status:statusText[data.status]??data.status};
  }else if(mode==='pmcObstacle')headline={delta_kg:data.delta_kg};
  else if(mode==='driftTime')headline={time_min:data.time_min};
  else headline=data.values??{};
 }
 if(data.source_normalizations?.length)step('ثبت نحوهٔ خواندن مقدار چاپ‌شده',...data.source_normalizations.map(r=>chips(r)));
 const end=el('section',null,'p-outcome');end.append(el('h3','نتیجه'),chips(headline));
 const foot=el('p',[pages.length?'صفحات PDF: '+pages.join(', '):'', 'بازسازی از سلول‌های دادهٔ منبع؛ نه تصویر سند اصلی. فقط برای آموزش با شبیه‌ساز.'].filter(Boolean).join(' · '),'p-foot');
 root.replaceChildren(header,input,steps,end,foot);root.hidden=false;
}
