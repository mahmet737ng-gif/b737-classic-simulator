// Source-pixel registrations on the seven pinned Long Range Cruise Control
// plates from FLYSEPEHRAN QRH Rev.06 (published atlas 102 + supplement 103).
// Order of the printed lines is N1, MACH, KIAS, FF/ENG; the data order differs.
// Marks are built only from the actual source cells in the calculator trace.
const g500={
 crop:[15.70248,55.78512,357.02479,395.04132],size:[826,821],
 xs:[191,257,322,388,453,518,583,648,713,779],headingY:116,weightX:56,
 rows:[126,212,297,382,467,552,638,723,808],skew:0,
};
const plates={
 407:g500,581:g500,
 797:{...g500,crop:[15.70248,55.78512,356.61157,407.02479],size:[825,850]},
 627:{crop:[32.64463,55.78512,345.45455,403.71901],size:[757,842],
  xs:[173,233,293,352,412,471,531,590,650,709],headingY:144,weightX:51,
  rows:[154,234,314,394,474,554,634,714,795],skew:0},
 451:{crop:[11.81305,61.59663,413.03493,574.62061],size:[951,1216],bottom:877,
  xs:[215,278,340,402,465,527,590,653,716,779],headingY:178,weightX:83,
  rows:[188,273,357,442,526,610,695,779,863],skew:-4},
 681:{crop:[11.66667,61.66667,390.83333,548.75],size:[910,1169],bottom:781,
  xs:[211,273,335,397,458,519,581,643,705,767],headingY:109,weightX:84,
  rows:[120,201,282,363,444,525,605,686,769],skew:-1},
 739:{crop:[11.66667,61.66667,345.41667,546.25],size:[801,1163],bottom:820,
  xs:[179,242,306,369,432,494,557,621,684,747],headingY:139,weightX:49,
  rows:[150,232,314,395,478,560,642,725,807],skew:3},
};
const display=['n1_pct','mach','kias','ff_kg_h_eng'];
const units={n1_pct:'% N1',mach:'Mach',kias:'KIAS',ff_kg_h_eng:'kg/h per engine'};
const format=(key,value)=>key==='mach'?value.toFixed(3):key==='n1_pct'?value.toFixed(1):value.toLocaleString('en-US');
export function oeiLrcChart(trace,page,cells){
 const p=plates[page];
 if(!p||!cells.length||trace.fields?.length!==4||!display.every(k=>trace.fields.includes(k)))return null;
 const [l,t,r,b]=p.crop,dx=(r-l)/p.size[0],dy=(b-t)/p.size[1];
 const at=(x,y)=>[l+x*dx,t+y*dy];
 const rect=(x,y,w,h)=>[...at(x-w/2,y-h/2),w*dx,h*dy];
 const marks=cells.map(c=>{
  const {mass_kg,alt_ft}=c.coords;
  const row=(64000-mass_kg)/4000,col=(alt_ft-10000)/2000;
  if(!Number.isInteger(row)||row<0||row>=8||!Number.isInteger(col)||col<0||col>=10||
   c.values.length!==4||!c.values.every(Number.isFinite))return null;
  const top=p.rows[row],height=p.rows[row+1]-top;
  const center=top+height/2,headX=p.xs[col],x=headX+p.skew*(row+.5)/8;
  const ys=display.map((_,i)=>top+(i+.5)*height/4+0.5);
  const mid=x-27,routeY=top+1;
  // Follow the table rules beside the digits; do not draw through other cells.
  const target=at(x,ys[0]),point=at(mid,ys[0]);
  const values=Object.fromEntries(trace.fields.map((k,i)=>[k,c.values[i]]));
  const label=mass_kg.toLocaleString('en-US')+' kg / '+alt_ft.toLocaleString('en-US')+' ft: '+
   display.map(k=>k==='mach'?'Mach '+format(k,values[k]):format(k,values[k])+(k==='n1_pct'?'':' ')+units[k]).join(' · ');
  return {page,boxes:[rect(p.weightX,center,26,17),rect(headX,p.headingY,27,17),...ys.map(y=>rect(x,y,42,18))],
   from:point,to:point,target,label,
   guides:[[at(p.weightX+14,center),at(p.weightX+14,routeY),at(mid,routeY),point,target],
    [at(headX,p.headingY+9),at(mid,p.rows[0]),point,target]]};
 });
 if(marks.some(m=>!m))return null;
 return {page,name:'oei_lrc',title:'Long Range Cruise Control',marks,
  ...(p.bottom?{viewY:[t,t+p.bottom*dy]}:{})};
}
