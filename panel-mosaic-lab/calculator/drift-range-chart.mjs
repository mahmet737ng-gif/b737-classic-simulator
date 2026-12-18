// PDF points measured on the pinned Sepehran QRH Rev.06 (origin top-left).
// [column centres, heading centre, first row centre, last row centre, scan shift X]
const nativeWind=[[40.9,68.7,96.4,124.3,152.1,189.2,226.3,254.1,281.9,309.7,337.4],122.5,131.3,263.3,0];
const nativeFuel=[[45.1,81.2,117.1,153.1,189.1,225,261,296.9,332.8],309.3,318.1,450.1,0];
const layout={
 405:[nativeWind,nativeFuel],
 449:[[[51.2,78.2,105.4,132.7,160,196,232.3,259.6,286.8,314,341.1],155.7,164.5,298.2,-1.2],
      [[53.4,86.5,117.2,148,178.9,209.7,240.7,271.3,302.1,335.1],340.8,349.8,483.1,-1.1]],
 579:[nativeWind,nativeFuel],
 625:[[[54.2,79.7,105,130.3,155.5,189.5,223.3,248.5,273.8,299.1,324.6],132.45,140.8,265.2,-.25],
      [[58.3,90.9,123.6,156.4,189.2,221.9,254.8,287.6,320.2],303.4,311.7,435.5,-.25]],
 679:[[[49.2,75.6,102.1,128.5,154.9,190.2,225.5,251.7,278,304.3,330.7],125.9,134.5,260.8,-.25],
      [[53.1,85.2,115,144.8,174.8,204.7,234.6,264.5,294.5,326.4],304.1,312.8,438.9,-.45]],
 737:[[[33.1,60.1,87,114.1,141.2,177.4,213.2,240.2,267.4,294.2,321.2],138.8,147.3,275.4,.85],
      [[38.2,71.1,101.7,132.2,162.9,193.5,224.1,254.9,285.2,318.1],320.1,328.5,456.6,.8]],
 795:[[[42.3,70.2,98,125.9,153.6,190.9,228.5,256.3,284,311.8,339.7],122.5,131.3,263.3,-1.0],
      [[45,81,116.9,152.8,188.7,224.7,260.6,296.5,332.5],309.3,318.1,450.1,0]]
};
const wind=[100,80,60,40,20,0,-20,-40,-60,-80,-100];
const weight=[35000,40000,45000,50000,55000,60000,65000,70000];
const box=([x,y],w=17,h=7)=>[+(x-w/2).toFixed(2),+(y-h/2).toFixed(2),w,h];
const titles={drift_air_nm:'Ground to Air Miles Conversion',drift_fuel_only:'Read driftdown/cruise fuel',drift_time_only:'Read driftdown/cruise time'};
const output={drift_air_nm:'air_nm',drift_fuel_only:'fuel_kg',drift_time_only:'time_min'};
const num=new Intl.NumberFormat('en-US',{maximumFractionDigits:4});
function mark(trace,page,c,config){
 const air=trace.name==='drift_air_nm',fuel=trace.name==='drift_fuel_only';
 const {coords,values}=c;
 const input=air?coords.ground_nm:coords.air_nm;
 if(!Number.isInteger(input)||input%100!==0||input<100||input>1600||!Number.isFinite(values[0]))return null;
 const [cols,header,first,last,shift]=config[air?0:1],distCol=air?5:0;
 const col=air?wind.indexOf(coords.headwind_kt):fuel?1+weight.indexOf(coords.start_kg):cols.length-1;
 if(col<0||(fuel&&(col<1||col>=cols.length-1)))return null;
 const fraction=(input-100)/1500,y=first+(last-first)*fraction;
 const row=[cols[distCol]+shift*fraction,y],target=[cols[col]+shift*fraction,y],head=[cols[col],header];
 const points=[box(row,19)];
 if(air&&coords.headwind_kt===0){
  // The chart has no separate calm-wind column. The centre distance is used unchanged.
  if(values[0]!==input)return null;
  return {page,boxes:points,from:row,to:row,target:row,label:num.format(input)+' NM · no wind correction'};
 }
 if(air||fuel)points.push(box(head,14));
 points.push(box(target,fuel?19:20));
 const label=air?num.format(values[0])+' NM':fuel?num.format(values[0])+' kg':
  Math.floor(values[0]/60)+':'+String(values[0]%60).padStart(2,'0')+' ('+values[0]+' min)';
 return {page,boxes:points,from:row,to:head,target,label};
}
export function driftRangeChart(trace,page,cells){
 const config=layout[page],field=output[trace.name];
 if(!config||!field||trace.fields?.length!==1||trace.fields[0]!==field||!cells.length)return null;
 const marks=cells.map(c=>mark(trace,page,c,config));
 if(marks.some(m=>!m))return null;
 return {page,name:trace.name,title:titles[trace.name],marks};
}
