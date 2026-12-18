// Read precision from the QRH output column, never from interpolated results
// or from another output on the same chart.
const aliases={
 fuel_kg:['reference_fuel_kg'],
 cruise_fuel_flow_kg_h:['ff_kg_h_eng'],
 capability_ft:['alt_ft'],base_capability_ft:['alt_ft'],
 kias:['rsep_kt','no_rsep_kt','speed_kt'],
 level_ft:['altitude_ft','alt_ft']
};
const trusted=q=>!/(review_required|withheld|approx|trace_partial|estimate)/i.test(q??'');
function digits(value){
 if(!Number.isFinite(value))return null;
 const [mantissa,exponent='0']=String(value).split('e');
 return Math.min(9,Math.max(0,(mantissa.split('.')[1]?.length??0)-Number(exponent)));
}
function originalCells(node,out=[]){
 if(!node)return out;
 if(node.kind==='cell'){
  if(trusted(node.quality))out.push(node);
 }else if(node.kind==='between'){
  originalCells(node.lower,out);originalCells(node.upper,out);
 }else if(node.kind==='bin')originalCells(node.child,out);
 return out;
}
function chartDigits(trace,key,table){
 const fields=trace.fields??[];
 const idx=fields.indexOf(key);
 if(idx<0)return null;
 const cells=originalCells(trace.node),pages=new Set(cells.map(c=>c.page).filter(Number.isInteger));
 if(!cells.length)return null;
 const ti=table?.fields?.indexOf(key)??-1;
 const columns=[];
 if(ti>=0 && pages.size && Array.isArray(table.records)){
  for(const row of table.records){
   if(pages.has(row.at(-2))&&trusted(row.at(-1)))
    columns.push(digits(row[table.axes.length+ti]));
  }
  const exact=table.printed_decimals?.[key];
  if(columns.some(d=>d!==null)&&Number.isInteger(exact)&&exact>=0&&exact<=9)return exact;
 }
 const values=[...cells.map(c=>digits(c.values?.[idx])),...columns].filter(d=>d!==null);
 return values.length?Math.max(...values):null;
}
export function withSourcePrecision(metrics,data,{variant,tables}={}){
 const traces=[data.lookup_trace,data.cooling_trace,...(data.proof_tables??[])].filter(Boolean);
 const lookup=field=>traces.map(t=>chartDigits(t,field,tables?.[variant+'/'+t.name])).filter(d=>d!==null);
 return metrics.map(metric=>{
  // A directly matching output takes priority over a derived quantity's base column.
  let found=lookup(metric.key);
  if(!found.length)found=(aliases[metric.key]??[]).flatMap(lookup);
  return found.length?{...metric,sourceDigits:Math.max(...found)}:metric;
 });
}
