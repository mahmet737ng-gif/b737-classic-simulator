/*
 * Go-around OAT/TAT source columns, original QRH Rev.06 plate coordinates.
 * Pixel domains below are those of qrh-plates/<page>-chart.webp (atlas v102).
 * The two reported °C columns and all 17 rows were checked on the actual
 * supplied plate for each aircraft/engine. No N1 cell or slope is inferred.
 */
const rows=[
 [55,58],[50,53],[45,48],[40,43],[35,38],[30,33],[25,28],[20,23],[15,18],
 [10,13],[5,8],[0,3],[-10,-8],[-20,-18],[-30,-28],[-40,-38],[-50,-48]
];
const standard={
 domain:[33.8843,55.78512,381.40496,339.2562],pixels:[841,686],x:[38,70,137,169],h:15,
 y:[147,168,190,211,232,253,274,296,317,338,360,381,402,423,445,466,487]
};
const charts={
 372:standard,546:standard,762:standard,
 427:{domain:[22.31405,55.78512,366.1157,354.13223],pixels:[832,722],x:[34,68,135,166],h:16,
  y:[177,199,220,242,264,285,307,328,349,371,393,414,435,455,478,499,521]},
 603:{domain:[30.99174,55.78512,351.65289,326.8595],pixels:[776,656],x:[36,63,127,154],h:15,
  y:[138,157,177,197,217,237,254,277,296,318,339,358,377,397,417,437,459]},
 646:{domain:[48.34711,55.78512,379.33884,338.84298],pixels:[801,685],x:[35,65,132,165],h:15,
  y:[167,186,206,227,247,267,285,307,328,348,369,390,410,431,451,471,491]},
 704:{domain:[9.09091,55.78512,343.38843,324.79339],pixels:[809,651],x:[33,63,135,163],h:15,
  y:[121,142,163,184,203,225,245,268,287,308,329,350,371,392,413,433,453]},
};
const rounded=x=>Math.round(x*100)/100;
export function gaTemperatureChart(trace,page,sourceCells){
 const c=charts[page];
 if(!c||trace?.name!=='ga_oat_to_tat'||!sourceCells?.length||
    trace.axes?.length!==1||trace.axes[0]!=='oat_c'||trace.fields?.length!==1||trace.fields[0]!=='tat_c')return null;
 const [l,t,r,b]=c.domain,[width,height]=c.pixels,[ol,or,tl,tr]=c.x;
 const dx=(r-l)/width,dy=(b-t)/height;
 const marks=[];
 for(const cell of sourceCells){
  const i=rows.findIndex(([oat,tat])=>cell.coords?.oat_c===oat&&cell.values?.[0]===tat);
  if(i<0||cell.page!==page||cell.values?.length!==1)return null;
  const y=c.y[i],yy=rounded(t+y*dy);
  const a=rounded(l+ol*dx),z=rounded(l+tl*dx);
  const box=(left,x1,x2)=>[left,rounded(t+(y-c.h/2)*dy),rounded((x2-x1)*dx),rounded(c.h*dy)];
  const target=[rounded(l+(tl+tr)/2*dx),yy];
  marks.push({page,boxes:[box(a,ol,or),box(z,tl,tr)],from:[rounded(l+or*dx),yy],to:target,target,
   label:'OAT '+rows[i][0]+' °C → TAT '+rows[i][1]+' °C'});
 }
 return {page,name:trace.name,title:'Read the reported OAT and corresponding TAT',marks};
}
