// Fixed registration on FLYSEPEHRAN QRH Rev.06 (published atlas 102/103).
// Coordinates measured against the pinned source PDF, not drawn on a new chart.
// Only a calculator trace's real source cells may produce marks.
const A=[32,34,44,54,64],B=[32,40,48,56,64],C=[34,38,42,46,50,54],D=[32,36,44,52,60];
const g=(weights,xs,header,left,head,ys)=>({weights,xs,header,left,head,ys});
const p368={
 climb:g(A,[166.3,211.3,256.3,301.3,346.3],151,70,111,[[159,168.5],[176.5,186.5],[194,204],[212,222],[229,239],[247,257],[264.5,274.5],[282,292]]),
 cruise:g(C,[162.5,200,237.5,275.1,312.7,350.1],338.5,69.6,299,[[347,357],[364.5,374.5]]),
 holding:g(C,[162.5,200,237.5,275.1,312.7,350.1],521,69.6,480,[[529,539,548]])};
const p369={
 terminal:g(D,[172.9,212.5,252.1,291.6,331.2],116.5,66,76,[[124,134,144],[151,161,171],[178,188,198],[205.5,215.5,225]]),
 final:g(D,[148.8,193.9,238.9,284,329],272,55,231,[[279.5,289.5,298.5],[306,316,325],[332,342,351]]),
 go:g(D,[148.7,193.7,238.6,283.5,328.5],398,52,357,[[406,416,425],[432.5,442.5,451],[459,469,478]])};
const geometry={
 368:p368,542:p368,369:p369,543:p369,
 424:{
 climb:g(B,[190,234,278,322,366],153.5,95,113,[[162,172],[180,188],[198.5,207],[216,224],[234,242],[252,260],[270,278],[288,297]]),
 cruise:g(B,[188.5,232.5,276.6,320.7,364.7],338,94,300,[[348.5,357],[366.5,375]]),
 holding:g(B,[186.8,230.9,274.6,318.7,362.8],514.5,93,475,[[525,534,543]])},
 425:{
 terminal:g(B,[177.9,216.7,255.5,294.2,332.9],124.5,73,83,[[133.5,142,151],[160.5,169,178.5],[187,196,205],[214,223,232]]),
 final:g(B,[153.3,197,241.1,285.2,329],278,62,238,[[287,297,306],[314,324,332.5],[340.5,350,359]])},
 598:{
 climb:g(A,[176.4,217.5,258.4,299.4,340.4],[162,162,162,162,162],88,125,[[170.5,180],[187.5,196.5],[203.5,213],[221.5,230],[238,246.5],[254.5,263],[271,279.5],[287.5,296]]),
 cruise:g(C,[172.5,206.7,240.7,274.9,309,343.2],334,87.7,297,[[344,352.5],[361,368]]),
 holding:g(C,[172.2,206.5,240.5,274.7,308.9,342.9],498.5,88,461,[[508,515.5,523]])},
 599:{
 terminal:g(B,[191,226.6,262.3,298,333.5],122.5,96,86,[[132,139,147.5],[157,164,173],[182,189,198],[207,214,223]]),
 final:g(B,[169.3,209.6,250,290.5,331],262,86,225,[[270,277.5,286],[294.5,302.5,310],[319,327,335]])},
 642:{
 climb:g(A,[175.6,218.3,260.7,303.1,345.6],157.5,83.5,119,[[166,175],[182.5,192],[200,208],[217,225],[234,242.5],[251,259.5],[268,277],[284,294]]),
 cruise:g(C,[171.2,206.8,242.3,278,313.4,349],337.5,83.1,299,[[347,355.5],[364,371.5]]),
 holding:g(C,[171.3,206.9,242.4,277.9,313.5,349],514.5,83.3,475,[[522.5,531,539.5]])},
 643:{
 terminal:g(B,[173.6,211.1,248.7,286.3,324],107.5,73,69,[[114.5,123,132],[140.5,150,159.5],[167,176.5,186],[192.5,202,211.5]]),
 final:g(B,[150.6,193.2,235.9,278.7,321.3],255,62,218,[[263.5,272.5,282],[288.5,297.5,305.5],[313.5,323.5,331.5]]),
 go:g(B,[150.6,193.2,236,278.7,321.4],375.4,58.4,338,[[384,392.5,402.5],[409.5,418.5,427.5],[434.5,444.5,453]])},
 700:{
 climb:g(B,[140.4,183.8,227.3,270.8,314.3],141.2,46.3,100,[[150,158],[167,175],[184.5,193],[202,210],[219,227.5],[236,244.5],[253,262],[270.5,279]]),
 cruise:g(B,[140.6,184.3,228,271.8,315.4],324.5,46.7,283,[[333,342],[351,359]]),
 holding:g(B,[141.1,184.7,228.6,272.1,315.7],501.5,47.5,460,[[511,519,527.5]])},
 701:{
 terminal:g(B,[160.5,199,237.6,276.1,314.4],118,56,78,[[126,135,144],[152.5,161,170.5],[179,187.5,196.5],[205,214,223]]),
 final:g(B,[138.5,182,225.9,269.5,313.3],268.5,49,229,[[277,286,294],[302.5,311,320],[328.5,337,345.5]]),
 go:g(B,[139.5,183.2,227,270.6,314],391.1,44.8,351,[[400,408.5,417],[425.5,434.5,443],[451.5,460,468.5]])},
 758:{
 climb:g(D,[163.8,209.3,254.8,300.2,345.8],151,69.9,112,[[160.5,169],[178,187],[195.5,204.5],[213.5,222],[230.5,239.5],[248.5,257],[266,275],[284,292.5]]),
 cruise:g(D,[166.2,211,255.8,300.6,345.5],339,69.6,299,[[348,357],[366,375]]),
 holding:g(D,[166.2,211.1,256.1,301,346],521.5,69.6,481,[[530.5,539,548]])},
 759:p369,
};
const alts={climb:[35000,30000,25000,20000,15000,10000,5000,0],cruise:[30000,10000],holding:[10000],go:[10000,5000,0]};
const rowFlap={terminal:[0,1,5,15],final:[15,30,40]};
const expected={climb:['pitch_deg','vs_fpm'],cruise:['pitch_deg','n1_pct'],holding:['pitch_deg','n1_pct','kias'],go:['pitch_deg','vs_fpm','kias'],terminal:['pitch_deg','n1_pct','kias'],final:['pitch_deg','n1_pct','kias']};
const label={pitch_deg:'° pitch',vs_fpm:' ft/min',n1_pct:'% N1',kias:' KIAS'};
const fmt=n=>Number(n).toLocaleString('en-US',{maximumFractionDigits:2});
const box=(x,y,w,h)=>[x-w/2,y-h/2,w,h];
const titles={climb:'Climb',cruise:'Cruise',holding:'Holding',terminal:'Terminal Area',final:'Final Approach',go:'Go-Around (1500 FT)'};
function parse(name){
 const m=/^uas_(climb|cruise)_(M073|280)$/.exec(name);
 const f=/^uas_(terminal|final)_f(\d+)$/.exec(name);
 if(m)return {part:m[1],schedule:m[2]};
 if(f)return {part:f[1],flap:Number(f[2])};
 if(name==='uas_holding')return {part:'holding'};
 if(name==='uas_go_around')return {part:'go'};
 return null;
}
export function uasSourceChart(trace,page,cells){
 const keys=parse(trace?.name);if(!keys||!cells?.length)return null;
 const {part,schedule,flap}=keys,geo=geometry[page]?.[part],fs=expected[part];
 if(!geo||trace.fields?.length!==fs.length||!fs.every(k=>trace.fields.includes(k)))return null;
 const marks=cells.map(c=>{
  const w=geo.weights.indexOf(c.coords.mass_kg/1000);
  const a=alts[part]?.indexOf(c.coords.alt_ft)??rowFlap[part]?.indexOf(flap)??-1;
  if(w<0||a<0||!geo.ys[a]||c.values?.length!==fs.length||!c.values.every(Number.isFinite))return null;
  if(schedule&&((schedule==='M073')!==(part==='climb'?a<2:a===0)))return null;
  // Rev.06 prints an empty 64t/FL350 climb cell in the p368/p542 plate.
  if((page===368||page===542)&&part==='climb'&&a===0&&w===4)return null;
  const x=geo.xs[w],yHeader=Array.isArray(geo.header)?geo.header[w]:geo.header;
  const ys=geo.ys[a],isFlap=flap!==undefined, alt=c.coords.alt_ft;
  const yLeft=part==='final'?ys[0]:part==='climb'||part==='cruise'?ys[0]:ys[1];
  const wLeft=isFlap?(part==='terminal'?76:45):alt===0?43:32;
  const values=fs.map(k=>[k,c.values[trace.fields.indexOf(k)]]);
  const exact=values.map(([k],i)=>box(x,ys[i],k==='vs_fpm'?24:17,8));
  const target=[x,ys[0]];
  return {page,boxes:[box(x,yHeader,17,8),box(geo.left,yLeft,wLeft,8),...exact],
    from:[geo.left+wLeft/2+3,yLeft],to:[x,yHeader+6],target,
    guides:[[[geo.left+wLeft/2+3,yLeft],[x,ys.at(-1)]]],
    label:fmt(c.coords.mass_kg)+' kg / '+(isFlap?(flap===0?'Flaps up':'Flaps '+flap):fmt(alt)+' ft')+' → '+values.map(([k,v])=>fmt(v)+label[k]).join(' · ')};
 });
 if(marks.some(m=>!m))return null;
 const title=titles[part]+(schedule?' '+(schedule==='M073'?'(.73M)':'(280 KIAS)'):'');
 return {page,name:trace.name,title,viewY:[geo.head,geo.ys.at(-1).at(-1)+8],marks};
}
