'use strict';
// Fail closed: the browser's emitted AFDS modules must match canonical Source.
// Unequal cache/version labels are not evidence of parity.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const modules=[
 'engine/afds/mcp-fcom-ch4-numeric-v1.js','engine/afds/mcp-mode-core-v1.js',
 'engine/afds/fcc-flight-guidance-v1.js','engine/afds/classic-toga-ch4-v1.js',
 'engine/afds/fmc-training-guidance-v1.js',
 'engine/flight/flight-control-laws-v1.js','engine/flight/altitude-capture-training-v1.js',
 'engine/fmc/trajectory-performance-v2.js','engine/fmc/trajectory-predictor-v1.js',
 'engine/integration/avionics-fmc-computer-v1.js',
 'engine/runtime/avionics-data-network-v1.js','engine/integration/avionics-sensor-ingress-v2.js',
 'panel-mosaic-lab/cockpit/avionics-network-runtime-v1.js',
 'engine/systems/pneumatics-v6.js','engine/systems/duct-pressure-live-v1.js',
 'engine/afds/autothrottle-speed-servo-v1.js','engine/afds/fma-mode-engine-v1.js',
 'panel-mosaic-lab/cockpit/mcp-hardware-v1.js',
 'panel-mosaic-lab/cockpit/mcp-afds-bridge-v1.js','panel-mosaic-lab/cockpit/fcc-flight-runtime-v1.js',
 'panel-mosaic-lab/cockpit/toga-unified-ch4-v1.js','panel-mosaic-lab/cockpit/autothrottle-unified-v1.js',
 'panel-mosaic-lab/cockpit/lvlchg-thrust-servo-ch4-v1.js',
 'panel-mosaic-lab/cockpit/isn-cockpit.js',
 // EADI CAS presentation must also be current in the pinned Pages bundle.
 'panel-mosaic-lab/cockpit/eadi-speed-tape-v1.js','engine/efis/classic-speed-tape-engine-v1.js',
 // CPCS must use the live electrical/CB bridge in both published entry paths.
 'engine/systems/cpcs-v5.js','engine/systems/cabin-pressure-plant-v1.js','engine/config/aircraft-profile-v1.js',
 'panel-mosaic-lab/cockpit/aircraft-settings.js','panel-mosaic-lab/cockpit/unified-workspace-v1.js','panel-mosaic-lab/cockpit/cabin-rate-needle-unified.js',
 'panel-mosaic-lab/cockpit/cabin-needle-motion-v1.js','panel-mosaic-lab/cockpit/cabin-dual-needles-unified.js',
 'panel-mosaic-lab/cockpit/cabin-rate-needle-model.js',
 'panel-mosaic-lab/cockpit/sixpack-live-integration-v1.js'
];
const digest=s=>crypto.createHash('sha256').update(s).digest('hex');
function enginePorts(text){
 const start=text.indexOf('  autoThrottleCommand:');const end=text.indexOf('  // Explicit training scenario controls ECU',start);
 if(start<0||end<0)throw Error('Missing ISN AFDS throttle port boundaries');
 // Only three AFDS actuator methods + their adjacent landing RETARD port;
 // other pinned ECU startup/fuel/failure code remains byte-identical.
 return {start,end,source:text.slice(start,end).trim()};
}
function modulePattern(file){
 const base=path.basename(file).replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
 return new RegExp('(/\\* [^\\n]*'+base+'[^\\n]* \\*/\\ntry\\{\\n)([\\s\\S]*?)(\\n\\}catch\\(error\\))','g');
}
function patterns(file,pinned){
 const regular=modulePattern(file);
 // In the pinned Pages baseline the FMC owner is an inline deferred
 // module (no source marker). Verify and replace that owner too.
 return pinned&&file.endsWith('/fmc-training-guidance-v1.js')?
  [regular,/(\ntry\{\n)(\/\* Simulator-only FMC guidance\.[\s\S]*?)(\n\}catch\(error\))/g]:[regular];
}
function verify(root,files,{pinned=false}={}){
 const result={};
 for(const file of modules){
  const source=fs.readFileSync(path.join(root,file),'utf8').trim();
  const matchers=patterns(file,pinned);
  const copies=[];
  for(const [name,bytes] of files){
   if(name===file)copies.push([name,String(bytes).trim()]);
   if(!/desktop-bundle-[a-f0-9]+\.js$/.test(name))continue;
   for(const pattern of matchers)for(const hit of String(bytes).matchAll(pattern))copies.push([name,hit[2].trim()]);
  }
  if(!copies.length)throw Error('AFDS release missing canonical module: '+file);
  const compare=text=>pinned&&file.endsWith('/isn-cockpit.js')?enginePorts(text).source:text;
  for(const [name,copy] of copies)if(compare(copy)!==compare(source))
   throw Error('AFDS SOURCE/GATEWAY DRIFT: '+file+' in '+name);
  result[file]={sha256:digest(compare(source)),copies:copies.map(([name])=>name),
   scope:pinned&&file.endsWith('/isn-cockpit.js')?'AFDS throttle ports':'full module'};
 }
 return result;
}
// Pages uses an older pinned release with unrelated FMC/engine/visual
// improvements. Install *only* canonical AFDS module owners after legacy
// overlays; the full engine file is deliberately not overwritten.
function install(root,files){
 for(const file of modules){
  const source=fs.readFileSync(path.join(root,file),'utf8').trim();
  const replacement=old=>{
   if(!file.endsWith('/isn-cockpit.js'))return source;
   const dest=enginePorts(old);
   return old.slice(0,dest.start)+enginePorts(source).source.replace(/^/,'  ')+'\n'+old.slice(dest.end);
  };
  if(files.has(file))files.set(file,Buffer.from(replacement(String(files.get(file)))+'\n'));
  for(const [name,body] of files){
   if(!/desktop-bundle-[a-f0-9]+\.js$/.test(name))continue;
   const before=String(body);let after=before;
   for(const pattern of patterns(file,true))after=after.replace(pattern,(_,head,old,tail)=>head+replacement(old)+'\n'+tail);
   if(after!==before)files.set(name,Buffer.from(after));
  }
 }
 return verify(root,files,{pinned:true});
}
module.exports={modules,verify,install};
