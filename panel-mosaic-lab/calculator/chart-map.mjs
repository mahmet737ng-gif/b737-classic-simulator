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
export function originalChart(trace,{onlyPage,training=false}={}){
 const cells=sourceCells(trace?.node);
 if(!cells.length)return null;
 const page=onlyPage??cells[0].page;
 if(!Number.isInteger(page))return null;
 const k=trace.name;
 let crop,marks,title,value;
 const exact=cells.filter(c=>c.page===page);
 if(!exact.length)return null;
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
 if(k==='brake_reference'&&refPages.has(page)){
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
   return {page,boxes:[box(row,ground,32,8),box(x,head,14,8),box(x,ground,16,8)],from:[row+16,ground],to:[x,head+4],target:[x,ground],label:num(c.coords.adjusted_million_ft_lb)+' → '+num(c.values[0])+' min'};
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
export function lookupChart(trace,page,atlas){
 const map=atlas?.[page]?.[trace.name];
 if(!map)return null;
 const cells=sourceCells(trace.node).filter(c=>c.page===page);
 const marks=cells.map(c=>{
  const boxes=map[JSON.stringify([...trace.axes.map(a=>c.coords[a]),...c.values])];
  if(!boxes)return null;
  const center=b=>[b[0]+b[2]/2,b[1]+b[3]/2],target=center(boxes.at(-1)),a=center(boxes[0]),b=center(boxes[boxes.length-2]);
  return {page,boxes,from:[a[0],target[1]],to:boxes.length>2?[target[0],Math.min(a[1],b[1])]:target,target,label:c.values.map(num).join(' / ')};
 });
 if(!marks.length||marks.some(m=>!m))return null;
 return {page,name:trace.name,title:'Read the '+trace.name.replaceAll('_',' ')+' table',marks};
}
export function lookupTraces(data){
 return data.proof_tables??(data.lookup_trace?[data.lookup_trace]:[]);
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
   else if(!specs.some(x=>x.page===p&&plateKey(x.name)===plateKey(t.name)))specs.push({page:p,title:'Source chart · '+t.name.replaceAll('_',' '),name:t.name,trace:t});
  }
 }
 const coolingPage=data.cooling_source?.pdf_page;
 if(Number.isInteger(coolingPage)&&!specs.some(x=>x.name==='brake_cooling_a'||x.name==='brake_cooling_b')){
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
 if(name==='brake_reference')return 'brake-reference';
 if(name==='brake_cooling_a'||name==='brake_cooling_bti_a'||operation==='coolBti')return 'cool-a';
 if(name==='brake_cooling_b')return 'cool-b';
 if(name.startsWith('brake_two_'))return 'brake-two';
 if(name.startsWith('brake_none_'))return 'brake-none';
 if(name.startsWith('n1_'))return 'n1';
 if(name.startsWith('bleed_'))return 'bleed';
 if(name.startsWith('drift_time')||name.startsWith('drift_fuel')||operation==='driftTime')return 'drift-time';
 if(name.startsWith('gear_air')||name.startsWith('diversion_air'))return 'drift-air';
 if(name.startsWith('diversion_reference'))return 'gear-reference';
 if(name.startsWith('diversion_adjust'))return 'gear-adjust';
 if(name.includes('air_nm'))return 'drift-air';
 if(name.startsWith('gear_reference'))return 'gear-reference';
 if(name.startsWith('gear_adjust'))return 'gear-adjust';
 if(name.startsWith('gear_descent'))return 'gear-descent';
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
