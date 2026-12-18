/** Visual registrations on the pinned Sepehran QRH Rev.06 (PDF SHA-256
 * 47a1b08adaa55d36f8f6ebe1a00d85b14128f467109a0b943a9138ef2f270b3b).
 * Grid centers were read from the original page renders (2 px/PDF point).
 * This module never supplies numerical inputs or changes the calculated result.
 */
const brakeTemp=[-20,0,15,20,40],speed=[60,80,100,120,140],alt=[0,4000,8000];
const weights=[70000,65000,60000,55000,50000,45000,40000];
const eventNames=['rto','manual','max_auto','ab3','ab2','ab1'];
const num=x=>new Intl.NumberFormat('en-US',{maximumFractionDigits:4}).format(x);
const box=(x,y,w,h)=>[x-w/2,y-h/2,w,h];
const pixBox=(x,y,w,h)=>box(x/2,y/2,w/2,h/2);
const pt=(x,y)=>[x/2,y/2];
const scannedReference={
 441:{x:[204,239,274,309,343,378,412,447,481,515,550,585,620,655,690], edges:[277,366,455,544,633,721,810,899],massX:109,tempX:167,speedY:233,altY:269,slope:-4},
 671:{x:[202,236,269,303,337,371,404,438,471,504,538,571,605,639,672],edges:[234,319,405,488,573,657,742,825],massX:109,tempX:166,speedY:191,altY:227,slope:0},
 729:{x:[174,208,243,277,312,346,380,415,449,484,518,553,587,622,656],edges:[257,343,429,515,600,686,771,857],massX:79,tempX:138,speedY:215,altY:249,slope:0},
};
const scannedAdjusted={
 441:{x:[264,331,398,464,531,598,665],ys:[1049,1068,1086,1104,1121,1139],headY:1031,rowX:169,slope:-1},
 442:{x:[333,400,468,536,604,672,740],ys:[255,273,290,308,326,343],headY:236,rowX:233,slope:0},
 671:{x:[266,330,395,459,524,589,654],ys:[970,987,1004,1021,1039,1055],headY:951,rowX:169,slope:-1},
 672:{x:[308,375,441,507,572,639,704],ys:[267,285,301,318,336,353],headY:250,rowX:215,slope:-2},
 729:{x:[241,306,373,438,505,572,639],ys:[1003,1021,1039,1056,1073,1090],headY:985,rowX:141,slope:-2},
 730:{x:[236,304,371,438,506,573,639],ys:[232,249,267,284,301,318],headY:214,rowX:142,slope:0},
};
const stdCool={x:[334,381,428,475,522],energyY:394,btiY:431,airY:457,groundY:482,rowX:149,zoneX:[259,589,685],zoneW:[94,83,96],zoneY:466};
const cooling={
 398:stdCool,572:stdCool,788:stdCool,
 442:{x:[375,422,468,515,560],energyY:415,btiY:452,airY:478,groundY:504,rowX:193,zoneX:[303,626,719],zoneW:[91,80,99],zoneY:486},
 618:{x:[355,398,441,484,527],energyY:554,btiY:587,airY:612,groundY:635,rowX:184,zoneX:[286,587,674],zoneW:[86,76,92],zoneY:620},
 672:{x:[351,396,441,485,529],energyY:421,btiY:457,airY:481,groundY:506,rowX:176,zoneX:[282,592,684],zoneW:[92,78,94],zoneY:492},
 730:{x:[282,327,374,419,465],energyY:391,btiY:425,airY:450,groundY:474,rowX:103,zoneX:[209,531,625],zoneW:[94,79,98],zoneY:461},
};
const taxi={
 // Tight bounding boxes of the printed total-energy rule and the taxi-mile rule in PDF points.
 398:[[45,263.9,352.2,281.6],[45,279.9,184.8,289.6]],
 442:[[68.3,271,370.4,288],[67.6,286.5,205.4,296.6]],
 572:[[45,263.9,352.2,281.6],[45,279.9,184.8,289.6]],
 618:[[66.2,336.9,346.7,352.5],[66.5,351.5,193.8,359.6]],
 672:[[59.7,276.2,351,291.5],[59.8,291.6,192.5,299.7]],
 730:[[23.3,259.8,320.7,276.9],[23.3,275.5,158.9,284.9]],
 788:[[45,265.1,352.1,280.8],[45,281.1,184.8,288.8]],
};
const coolingColumns=[10,12,14,16,18],btiColumns=[2.8,3.2,3.6,4.2,4.8];
const zoneKeys=['NO_SPECIAL_PROCEDURE_TABLE','CAUTION','FUSE_PLUG_MELT_ZONE'];
const zoneNames=['No special procedure range','Caution zone','Fuse plug melt zone'];
const zoneEnergy=['8 & BELOW','18.5 TO 23.7','23.8 & ABOVE'];
const zoneBti=['UP TO 2.1','4.9 TO 6.3','6.3 & ABOVE'];
function spec(page,name,title,marks,extra={}){
 return marks.length&&marks.every(Boolean)?{page,name,title,marks,...extra}:null;
}
function refMark(page,p,c){
 const {mass_kg,oat_c,corrected_kias,alt_ft}=c.coords;
 const i=weights.indexOf(mass_kg),j=brakeTemp.indexOf(oat_c),k=speed.indexOf(corrected_kias),a=alt.indexOf(alt_ft);
 if(Math.min(i,j,k,a)<0)return null;
 const h=(p.edges[i+1]-p.edges[i])/5, massY=(p.edges[i]+p.edges[i+1])/2;
 const y=p.edges[i]+(j+.5)*h,speedX=p.x[k*3+1],altX=p.x[k*3+a];
 const x=altX+p.slope*((i*5+j+.5)/35),mid=(p.tempX+p.massX)/2;
 return {page,boxes:[pixBox(p.massX,massY,25,15),pixBox(p.tempX,y,26,15),pixBox(speedX,p.speedY,27,15),
   pixBox(altX,p.altY,25,15),pixBox(x,y,31,15)],from:pt(p.tempX+20,y),to:pt(altX,p.altY+12),target:pt(x,y),
  guides:[[pt(p.massX,massY),pt(mid,massY),pt(mid,y),pt(p.tempX,y)],
   [pt(speedX,p.speedY),pt(altX,p.altY-15),pt(altX,p.altY)]],
  label:num(c.values[0])+' M ft·lb'};
}
function adjustMark(page,p,c,event){
 const i=eventNames.indexOf(event),j=[10,15,20,25,30,35,40].indexOf(c.coords.reference_million_ft_lb);
 if(i<0||j<0)return null;
 const x=p.x[j],y=p.ys[i]+p.slope*j/6,headY=p.headY+p.slope*j/6;
 return {page,boxes:[pixBox(p.rowX,y,140,16),pixBox(x,headY,32,16),pixBox(x,y,35,16)],
  from:pt(p.rowX+73,y),to:pt(x,headY+1),target:pt(x,y),label:num(c.values[0])+' M ft·lb'};
}
function coolMark(page,p,c,isBti,fields){
 const axis=isBti?'bti':'adjusted_million_ft_lb', source=isBti?btiColumns:coolingColumns;
 const i=source.indexOf(c.coords[axis]);if(i<0)return null;
 const x=p.x[i],headY=isBti?p.btiY:p.energyY;
 const v=Object.fromEntries(fields.map((f,i)=>[f,c.values[i]]));
 const extras=!isBti&&Number.isFinite(v.bti)?[pixBox(x,p.btiY,31,15)]:[];
 return {page,boxes:[pixBox(x,headY,31,15),pixBox(p.rowX,p.airY,91,26),pixBox(p.rowX,p.groundY,78,14),
   ...extras,pixBox(x,p.airY,33,16),pixBox(x,p.groundY,33,15)],
  from:pt(p.rowX+32,p.groundY),to:pt(x,headY+4),target:pt(x,p.groundY),
  label:(isBti?'BTI '+num(c.coords[axis]):num(c.coords[axis])+' M ft·lb')+
   ' → '+num(v.ground_min)+' min ground; '+num(v.inflight_gear_down_min)+' min in flight'};
}
export function brakeOriginalChart(trace,page,exact){
 const k=trace?.name;if(!exact?.length)return null;
 if(k==='brake_reference'&&scannedReference[page])
  return spec(page,k,'Read reference brake energy',exact.map(c=>refMark(page,scannedReference[page],c)));
 const match=/^brake_(two|none)_(rto|manual|max_auto|ab[123])$/.exec(k);
 if(match&&scannedAdjusted[page]&&((match[1]==='two')===[442,672,730].includes(page)))
  return spec(page,k,'Apply the braking / reverse row',exact.map(c=>adjustMark(page,scannedAdjusted[page],c,match[2])));
 const isBti=k==='brake_cooling_bti_a',p=cooling[page];
 if(p&&(isBti||k==='brake_cooling_a')&&trace.fields?.includes('ground_min')&&trace.fields?.includes('inflight_gear_down_min'))
  return spec(page,k,isBti?'Follow the printed BTI column':'Read the ground cooling row',
   exact.map(c=>coolMark(page,p,c,isBti,trace.fields)));
 return null;
}
function zoneMark(page,p,key,isBti,selected){
 const i=zoneKeys.indexOf(key);if(i<0)return null;
 const x=p.zoneX[i],w=p.zoneW[i],header=isBti?p.btiY:p.energyY;
 return {page,boxes:[pixBox(x,header,w,15),pixBox(x,p.zoneY,w,42)],
  from:pt(x,header+4),to:pt(x,header+4),target:pt(x,p.zoneY),
  label:(isBti?zoneBti[i]:zoneEnergy[i])+' → '+zoneNames[i]+(key===selected?' · selected by simulator rule':'')};
}
function limitMark(page,p,key,isBti){
 const numeric=(isBti?btiColumns:coolingColumns).includes(key);
 const x=numeric?p.x[(isBti?btiColumns:coolingColumns).indexOf(key)]:p.zoneX[zoneKeys.indexOf(key)];
 if(!Number.isFinite(x))return null;
 const y=isBti?p.btiY:p.energyY,target=pt(x,y);
 return {page,boxes:[pixBox(x,y,numeric?31:p.zoneW[zoneKeys.indexOf(key)],15)],
  from:target,to:target,target,label:'Printed boundary: '+(numeric?num(key):(isBti?zoneBti:zoneEnergy)[zoneKeys.indexOf(key)])};
}
/** A genuine source stop never marks a numeric cooling result. */
export function brakeSourceChart(stop){
 const {page,name,energyZone,btiBoundary,btiStatus,selectedZone,energyBounds,btiBounds}=stop??{};
 const p=cooling[page];if(!p)return null;
 const isBti=name==='brake_cooling_bti_a';
 let marks;
 if(energyBounds||btiBounds)marks=(energyBounds??btiBounds).map(key=>limitMark(page,p,key,isBti));
 else if(energyZone||btiStatus||btiBoundary)
  marks=(btiBoundary?['CAUTION','FUSE_PLUG_MELT_ZONE']:[energyZone??btiStatus]).map(key=>zoneMark(page,p,key,isBti,selectedZone));
 return marks?spec(page,name,stop.title,marks,{blocked:true,text:stop.text}):null;
}
export function brakeTaxiChart(data){
 const page=data?.cooling_source?.pdf_page??(data?.pages?.length===1?data.pages[0]:null),rules=taxi[page];
 if(!rules||!Number.isFinite(data?.total_million_ft_lb))return null;
 const boxes=rules.map(([l,t,r,b])=>[l,t,r-l,b-t]);
 const a=[rules[0][0]+24,rules[0][3]],target=[rules[1][0]+24,(rules[1][1]+rules[1][3])/2];
 return spec(page,'brake_taxi_note','Add taxi and residual energy',
  [{page,boxes,from:a,to:target,target,label:'Adjusted brake energy + residual energy + taxi energy'}],
  {value:'Total energy: '+num(data.total_million_ft_lb)+' M ft·lb per brake',viewY:[rules[0][1]-11,rules[1][3]+4]});
}
