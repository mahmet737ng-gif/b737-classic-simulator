// All distinct calculation outputs share one hierarchy. A conversion of
// the same output belongs inside its card, not in a second headline card.
const wholeUnits=new Set(['min','ft','m','kt','ft/min','kg','kg/h']);
const precision=({key,unit,value,sourceDigits})=>{
 if(Number.isInteger(sourceDigits)&&sourceDigits>=0&&sourceDigits<=9)
  return [key==='n1_pct'?sourceDigits:0,sourceDigits];
 if(key==='n1_pct')return [1,1];
 if(key==='pitch_deg'||unit==='°')return [1,2]; // Quarter-degree QRH cells remain distinguishable.
 if(key==='mach')return [2,3];
 if(key==='bti'||key.endsWith('_bti')||unit==='%'||unit==='percentage points')return [0,1];
 if(unit==='M ft·lb'||key.endsWith('_million_ft_lb'))return [0,2];
 if(unit==='NM'||key.endsWith('_nm'))return [0,Math.abs(value)<10?1:0];
 if(wholeUnits.has(unit)||/_(ft|m|kt|kias|fpm|min|kg|kg_h|kg_h_eng)$/.test(key))return [0,0];
 return [0,3];
};
// Presentation only: source lookups, interpolation, and the Path retain the original value.
export function formatResultNumber(metric){
 const [minimumFractionDigits,maximumFractionDigits]=precision(metric);
 const formatter=new Intl.NumberFormat('en-US',{minimumFractionDigits,maximumFractionDigits});
 const text=formatter.format(metric.value);
 return text==='-'+formatter.format(0)?formatter.format(0):text;
}
export function renderResultCards(box,items,doc=box.ownerDocument){
 if(!items.length)return;
 const el=(tag,cls,value)=>{
  const n=doc.createElement(tag);if(cls)n.className=cls;if(value!=null)n.textContent=value;return n;
 };
 const hasFeet=items.some(m=>m.key==='distance_ft');
 const equivalent=hasFeet&&items.find(m=>m.key==='distance_m');
 const primary=equivalent?items.filter(m=>m!==equivalent):items;
 const grid=el('dl','calc-result-grid');
 for(const metric of primary){
  const card=el('div','calc-result-card');card.dataset.metric=metric.key;
  const number=el('dd','result',formatResultNumber(metric));
  if(metric.unit)number.append(el('span','calc-result-unit',(['%','°'].includes(metric.unit)?'':' ')+metric.unit));
  card.append(el('dt','calc-result-label',metric.label),number);
  if(equivalent&&metric.key==='distance_ft')card.append(el('dd','calc-result-equivalent','Metric equivalent: '+formatResultNumber(equivalent)+' '+equivalent.unit));
  grid.append(card);
 }
 box.append(grid);
}
