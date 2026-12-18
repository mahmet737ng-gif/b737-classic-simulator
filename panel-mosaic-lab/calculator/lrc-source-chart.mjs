/* Source-only cropped Long Range Cruise Control method note, QRH Rev.06.
 * Original PDF points obtained by exact PDF text match, then visually checked.
 * 90 kg/h is the published addition; zero is a user selection, not a QRH cell.
 */
const apuBoxes={"419":[247.28732,513.97101,38.32117,11.02576],"463":[253.27042,267.03354,37.74249,11.0],"593":[247.28732,513.97101,38.32117,11.02576],"639":[250.45413,307.11996,35.55707,12.12299],"693":[244.56004,389.29004,36.56364,12.79651],"751":[236.63713,502.74512,37.65263,12.79651],"809":[247.20959,513.97101,38.37192,11.02576]};
export function lrcApuChart(method){
 const box=apuBoxes[method?.page];
 if(method?.name!=='oei_lrc_apu_allowance'||method.published_kg_h!==90||!box||
    typeof method.apu_allowance!=='boolean'||method.applied_kg_h!==(method.apu_allowance?90:0))return null;
 const [x,y,w,h]=box,target=[x+w/2,y+h/2],page=method.page;
 return {page,name:method.name,title:'Read the published APU fuel allowance',
  input:method.apu_allowance?'APU fuel allowance included.':'Engine fuel only; the published APU allowance was not applied.',
  marks:[{page,boxes:[box],from:target,to:target,target,label:'90 kg/h · published APU fuel allowance'}]};
}

const antiIceNotes={"406":{"viewY":[257.31,280.982],"engine":[3700,209.101,260.31,15.587,9.633],"engine_wing":[8700,238.287,268.349,15.543,9.633]},"450":{"viewY":[303.515,325.435],"engine":[4000,228.79,306.515,15.161,7.93],"engine_wing":[7600,257.17,314.505,15.582,7.93]},"580":{"viewY":[257.31,280.982],"engine":[3700,209.101,260.31,15.587,9.633],"engine_wing":[8700,238.287,268.349,15.543,9.633]},"626":{"viewY":[289.965,311.327],"engine":[4000,215.73,292.965,14.279,8.082],"engine_wing":[7600,242.27,300.245,14.063,8.082]},"680":{"viewY":[223.6,245.342],"engine":[1400,216.68,226.6,14.08,8.082],"engine_wing":[5300,243.57,234.26,14.796,8.082]},"738":{"viewY":[278.127,298.917],"engine":[1400,180.312,281.127,14.652,7.0],"engine_wing":[5300,208.472,288.917,14.858,7.0]},"796":{"viewY":[258.459,280.202],"engine":[3700,209.087,261.459,15.594,7.705],"engine_wing":[8700,238.26,269.497,15.551,7.705]}};
export function lrcAntiIceChart(method){
 const page=method?.page,note=antiIceNotes[page],found=note?.[method?.anti_ice];
 if(method?.name!=='oei_lrc_anti_ice'||!Array.isArray(found)||method.penalty_ft!==found[0])return null;
 const [penalty,...box]=found,[x,y,w,h]=box,target=[x+w/2,y+h/2];
 return {page,name:method.name,title:'Read the published anti-ice altitude penalty',viewY:note.viewY,
  marks:[{page,boxes:[box],from:target,to:target,target,label:'Subtract '+penalty.toLocaleString('en-US')+' ft · '+(method.anti_ice==='engine'?'engine anti-ice':'engine and wing anti-ice')}]};
}
