'use strict';
// Preserve all pinned CDU owners and artwork; install only the new page contract
// into the existing route-page dispatch/render path.
const fs=require('node:fs'),path=require('node:path');
function once(s,a,b){if(s.split(a).length!==2)throw Error('CH11 marker '+a);return s.replace(a,b);}
function install({bytes,root}){
 const file='cdu-standalone-v6/engine/ch11-performance-pages-v1.js',owner='cdu-standalone-v6/engine/ch11-route-pages-v1.js',stage='panel-mosaic-lab/cockpit/cdu-stage.html';
 const source=fs.readFileSync(path.join(root,file),'utf8');new Function(source);
 bytes.set(file,Buffer.from(source));
 let route=bytes.get(owner).toString('utf8');
 route=once(route,' function invoke(s,pages,key,core){',' function invoke(s,pages,key,core){\n  if(root?.CDU_CH11_PERFORMANCE_PAGES?.invoke(s,pages,key,core))return true;');
 route=once(route,' function view(s){',' function view(s){\n  const performance=root?.CDU_CH11_PERFORMANCE_PAGES?.view(s);if(performance)return performance;');
 new Function(route);bytes.set(owner,Buffer.from(route));
 let html=bytes.get(stage).toString('utf8'),re=/<script src="engine\/ch11-route-pages-v1\.js[^"]*"[^>]*><\/script>/;
 if(!re.test(html))throw Error('Pinned CDU route script not found');
 html=html.replace(re,m=>'<script src="engine/ch11-performance-pages-v1.js?v=CH11-FORECAST-20261217"></script>'+m);
 bytes.set(stage,Buffer.from(html));
 const tele='panel-mosaic-lab/cockpit/cdu-fmc-telemetry-v1.js';
 let projection=bytes.get(tele).toString('utf8');
 projection=once(projection,'predictions:data.value.predictions,trainingPerformance:data.value.trainingPerformance,rta:data.value.rta,','predictions:data.value.predictions,trainingPerformance:data.value.trainingPerformance,flightPhase:data.value.flightPhase,rta:data.value.rta,');
 new Function(projection);bytes.set(tele,Buffer.from(projection));
}
module.exports={install};
