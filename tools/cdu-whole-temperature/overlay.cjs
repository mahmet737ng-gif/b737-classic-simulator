'use strict';
// Entry validation is already integer-only. Quantize at the CDU display
// boundary too: sensed OAT can be fractional, and N1 still uses its precision.
function formatCduCelsius(value){
 if(!Number.isFinite(value))return '----';
 const integer=Math.trunc(value);
 return (integer>=0?'+':'')+integer+'°C';
}
const asset='cdu-standalone-v6/engine/cdu-engine.js';
function install(bytes){
 const source=bytes.get(asset)?.toString();
 const old=" const temp=v=>Number.isFinite(v)?(v>=0?'+':'')+v+'°C':'----';";
 if(!source||source.split(old).length!==2)throw Error('Missing CDU N1 display temperature formatter');
 const next=source.replace(old,' const temp='+formatCduCelsius.toString()+';');
 new Function(next);
 bytes.set(asset,Buffer.from(next));
}
module.exports={install,asset,formatCduCelsius};
