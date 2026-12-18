// Top-left PDF point anchors measured on the original QRH Rev.06 sheets;
// weight row, pressure altitude/speed, pitch & V/S source cells.
const pages={
 368:[[34,38,42,46,50,54],[162.5,200,237.5,275.1,312.7,350.1],420.4,69.6,69.6,[[429.1,438],[446.7,455.6],[464.3,473.2]]],
 424:[[32,40,48,56,64],[187.7,231.7,275.6,319.9,363.9],419.2,93.1,92.4,[[427.5,436.3],[445.2,454],[463,471.8]]],
 542:[[34,38,42,46,50,54],[162.5,200,237.5,275.1,312.7,350.1],420.4,69.6,69.6,[[429.1,438],[446.7,455.6],[464.3,473.2]]],
 598:[[34,38,42,46,50,54],[172.2,206.4,240.5,274.7,308.9,342.7],407.5,87.6,86.9,[[415.8,424.3],[432.7,441.1],[449.4,457.6]]],
 642:[[34,38,42,46,50,54],[171.2,206.7,242.2,277.8,313.3,348.8],415.9,83,83.5,[[424.5,433],[441.6,450.2],[458.7,467.3]]],
 700:[[32,40,48,56,64],[140.6,184.5,228.2,271.8,315.1],403,47.1,46.6,[[411.5,420.2],[428.8,437.4],[445.8,454.4]]],
 758:[[32,36,44,52,60],[166.2,211.1,256.1,301,346],420.4,69.6,69.6,[[429.2,438],[446.8,455.6],[464.4,473.2]]]
};
const formatted=n=>new Intl.NumberFormat('en-US',{maximumFractionDigits:2}).format(n);
const box=(x,y,w,h)=>[x-w/2,y-h/2,w,h];
export function uasDescentChart(trace,page,cells){
 const code=/^uas_descent_(M073|280)$/.exec(trace.name)?.[1],geo=pages[page];
 if(!code||!geo||!cells.length)return null;
 const ip=trace.fields?.indexOf('pitch_deg')??-1,iv=trace.fields?.indexOf('vs_fpm')??-1;
 if(ip<0||iv<0)return null;
 const [weights,xs,yW,xA,xS,ys]=geo;
 const marks=cells.map(c=>{
  const a=[30000,20000,10000].indexOf(c.coords.alt_ft),w=weights.indexOf(c.coords.mass_kg/1000);
  if(w<0||a<0||(code==='M073')!==(a===0)||!Number.isFinite(c.values?.[ip])||!Number.isFinite(c.values?.[iv]))return null;
  const x=xs[w],[yp,yv]=ys[a];
  return {page,boxes:[box(x,yW,15,7),box(xA,yp,27,7),box(xS,yv,code==='M073'?28:40,7),box(x,yp,18,7),box(x,yv,24,7)],
   from:[xS+22,yv],to:[x,yv],target:[x,yv],
   guides:[[[x,yW+4],[x,yp]],[[xA+15,yp],[x,yp]]],
   label:formatted(c.coords.mass_kg)+' kg / '+formatted(c.coords.alt_ft)+' ft → '+formatted(c.values[ip])+'° pitch / '+formatted(c.values[iv])+' ft/min'};
 });
 if(marks.some(m=>!m))return null;
 return {page,name:trace.name,title:'Descent '+(code==='M073'?'(.73M)':'(280 KIAS)'),
  text:'Flaps Up, Set Idle Thrust',viewY:[yW-43,ys.at(-1)[1]+7],marks};
}
