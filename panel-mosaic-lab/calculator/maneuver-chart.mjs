// Fixed registration on FLYSEPEHRAN QRH Rev.06 (atlas 102).
// Points are expressed in the pinned source PDF's top-left coordinate system.
const standard={levels:[151.4,238.4,325.5],headers:[95.5,93.8,95.5],flap:76.5,ys:[108.2,117,125.9,134.5,143.5,152.2,161,170],note:[196,181,320]};
const plates={
 370:standard,544:standard,760:{...standard,note:[196,182,320]},
 600:{levels:[169.1,250.2,331.3],headers:[117.2,115,117.2],flap:99,ys:[129,137,145.5,153.8,162,170.2,178.5,186.8],note:[214,198.4,291]},
 644:{levels:[160.7,243.1,325.6],headers:[106,103.1,106],flap:89.6,ys:[118,126.5,134.8,143.2,151.6,159.9,168.3,176.5],note:[204,186.3,304]},
 702:{levels:[123.5,208,292.5],headers:[86,83,86],flap:50.9,ys:[98.8,107.3,115,124.4,133.5,141,150.2,159],note:[167,169.5,310]},
};
const vref={
 428:{xs:[174.7,260,345.3],left:101.1,heading:86.5,ys:[96.8,106,115,124,132.5,141,150]},
 604:{xs:[164.1,243.3,322.5],left:95.6,heading:123.9,ys:[133,141,149,157.5,165.5,174,182]},
 647:{xs:[136.6,219.4,301.9],left:65.4,heading:72.4,ys:[81.1,89.7,98,106.7,115,123.4,132]},
 705:{xs:[122.7,207.2,291.7],left:49.6,heading:84,ys:[93,101.5,110,118.5,127,136,144]},
};
const box=(x,y,w,h)=>[x-w/2,y-h/2,w,h];
const flaps=[0,1,5,10,15,25,30,40];
const bands=['le53070','gt53070_le62823','gt62823'];
const bandLabels=['At or below 53,070 kg','Above 53,070 through 62,823 kg','Above 62,823 kg'];
const fmt=x=>x.toLocaleString('en-US');
export function maneuverChart(trace,page,cells){
 const p=plates[page];
 if(!p||!cells?.length)return null;
 if(trace.name==='maneuver_vref_referral'){
  const flap=trace.flaps;
  if(flap!==30&&flap!==40)return null;
  const x=p.levels[1]+3,y=p.ys[flaps.indexOf(flap)],pt=[x,y];
  return {page,name:trace.name,title:'Recommended Maneuvering Speeds',marks:[{
    page,boxes:[box(p.flap,y,17,8),box(x,y,44,8)],
    from:[p.flap+12,y],to:pt,target:pt,
    label:'Flaps '+flap+' → use the separate VREF '+flap+' chart (next step)'
  }]};
 }
 const m=/^maneuver_f(0|1|5|10|15|25)_(le53070|gt53070_le62823|gt62823)$/.exec(trace.name);
 if(!m||typeof trace.rsep!=='boolean')return null;
 const f=Number(m[1]),band=bands.indexOf(m[2]),y=p.ys[flaps.indexOf(f)],headX=p.levels[band],paired=f===5||f===10;
 const x=headX+(paired?(trace.rsep?-8:7):0),yHeader=p.headers[band];
 const primary=trace.fields?.indexOf(trace.rsep?'rsep_kt':'no_rsep_kt')??-1;
 if(primary<0)return null;
 const marks=cells.map(c=>{
   if(!Number.isFinite(c.values?.[primary]))return null;
   const note=paired&&!trace.rsep?[box(...p.note,9)]:[];
   // The asterisk footnote is separate evidence; the N1/airspeed result is not estimated.
   return {page,boxes:[box(headX,yHeader,band===1?73:75,band===1?16:9),box(p.flap,y,17,8),box(x,y,paired?13:19,8),...note],
     from:[p.flap+12,y],to:[x,yHeader+(band===1?9:5)],target:[x,y],
     label:(f?'Flaps '+f:'Flaps up')+' / '+bandLabels[band]+(paired?' / '+(trace.rsep?'RSEP':'Without RSEP · starred value'):'')+' → '+fmt(c.values[primary])+' KIAS'};
 });
 return marks.some(x=>!x)?null:{page,name:trace.name,title:'Recommended Maneuvering Speeds',marks};
}

export function additionalVrefChart(trace,page,cells){
 const p=vref[page],m=/^vref_f(15|30|40)$/.exec(trace.name);
 if(!p||!m||!cells?.length)return null;
 const flap=Number(m[1]),x=p.xs[[40,30,15].indexOf(flap)],index=trace.fields?.indexOf('kias')??-1;
 if(index<0)return null;
 const marks=cells.map(c=>{
  const r=[65000,60000,55000,50000,45000,40000,35000].indexOf(c.coords.mass_kg);
  if(r<0||!Number.isFinite(c.values?.[index]))return null;
  const y=p.ys[r];
  return {page,boxes:[box(p.left,y,16,8),box(x,p.heading,17,8),box(x,y,19,8)],
   from:[p.left+12,y],to:[x,p.heading+6],target:[x,y],
   label:fmt(c.coords.mass_kg)+' kg / Flaps '+flap+' → '+fmt(c.values[index])+' KIAS'};
 });
 return marks.some(x=>!x)?null:{page,name:trace.name,title:'VREF',marks};
}
