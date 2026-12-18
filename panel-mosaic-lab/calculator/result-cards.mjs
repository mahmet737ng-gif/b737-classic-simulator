// All distinct calculation outputs share one hierarchy. A conversion of
// the same output belongs inside its card, not in a second headline card.
export function renderResultCards(box,items,doc=box.ownerDocument){
 if(!items.length)return;
 const el=(tag,cls,value)=>{
  const n=doc.createElement(tag);if(cls)n.className=cls;if(value!=null)n.textContent=value;return n;
 };
 const fmt=v=>v.toLocaleString('en-US',{maximumFractionDigits:3});
 const hasFeet=items.some(m=>m.key==='distance_ft');
 const equivalent=hasFeet&&items.find(m=>m.key==='distance_m');
 const primary=equivalent?items.filter(m=>m!==equivalent):items;
 const grid=el('dl','calc-result-grid');
 for(const metric of primary){
  const card=el('div','calc-result-card');card.dataset.metric=metric.key;
  const number=el('dd','result',fmt(metric.value));
  if(metric.unit)number.append(el('span','calc-result-unit',' '+metric.unit));
  card.append(el('dt','calc-result-label',metric.label),number);
  if(equivalent&&metric.key==='distance_ft')card.append(el('dd','calc-result-equivalent','Metric equivalent: '+fmt(equivalent.value)+' '+equivalent.unit));
  grid.append(card);
 }
 box.append(grid);
}
