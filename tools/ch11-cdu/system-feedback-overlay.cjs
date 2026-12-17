'use strict';
// Preserve the pinned release's flight-failure/fuel behavior while installing
// just the canonical pneumatic feedback ports and the scenario fix evidence.
const fs=require('node:fs'),path=require('node:path');
function cut(s,a,b){const i=s.indexOf(a),j=s.indexOf(b,i);if(i<0||j<0)throw Error('Missing feedback boundary: '+a+' / '+b);return s.slice(i,j);}
function once(s,a,b){if(!s.includes(a)||s.indexOf(a)!==s.lastIndexOf(a))throw Error('Expected one feedback marker: '+a);return s.replace(a,b);}
function install({bytes,root}){
 const isn='panel-mosaic-lab/cockpit/isn-cockpit.js',chain='engine/integration/isn-apu-start-chain-v1.js';
 const source=file=>fs.readFileSync(path.join(root,file),'utf8');
 const old=String(bytes.get(isn)),canonical=source(isn);
 let patched=once(old,cut(old,'  // OH16 anti-ice is not owned','   starterValves:{'),cut(canonical,'  // All consumers use the evaluated','   starterValves:{'));
 patched=once(patched,'   getPneumaticState:()=>{',cut(canonical,'   getPneumaticOutput:', '   getPneumaticState:()=>{')+'   getPneumaticState:()=>{');
 patched=once(patched,cut(patched,'   sendPneumatic:action=>{','   // Pass only source-observed'),cut(canonical,'   sendPneumatic:action=>{','   // Pass only source-observed'));
 bytes.set(isn,Buffer.from(patched));
 let model=String(bytes.get(chain));const canonicalChain=source(chain);
 model=once(model,'   const actuatorPowered=e.transfer1===true;',cut(canonicalChain,'   // Generic trainer control supply only','   const actuatorPowered=e.transfer1===true;')+'   const actuatorPowered=e.transfer1===true;');
 model=once(model,"['pack-l','packL'],['pack-r','packR'],['isolation-valve','isolation']]){",cut(canonicalChain,"['pack-l','packL'],['pack-r','packR'],['isolation-valve','isolation']",'){' )+'){');
 model=once(model,cut(model,"   if(['bleed-apu'","    this.command({type:'PNEUMATIC'"),cut(canonicalChain,"   if(['bleed-apu'","    this.command({type:'PNEUMATIC'"));
 bytes.set(chain,Buffer.from(model));
 for(const [name,body] of bytes){
  if(!/desktop-bundle-[a-f0-9]+\.js$/.test(name)&&!name.endsWith('/flight-scenario-panel-v1.js'))continue;
  const text=String(body),marker='const pos={lat:state.lat,lon:state.lon,gsKt:state.gsKt,trackDeg:state.trueTrackDeg,';
  if(text.includes(marker)&&!text.slice(text.indexOf(marker),text.indexOf(marker)+450).includes('fixValid:')){
   bytes.set(name,Buffer.from(once(text,marker,marker+'\n   fixValid:Number.isFinite(state.lat)&&Math.abs(state.lat)<=90&&Number.isFinite(state.lon)&&Math.abs(state.lon)<=180,')));
  }
 }
}
module.exports={install};
