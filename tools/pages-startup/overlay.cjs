'use strict';
// Preserve all cockpit readiness checks. Only expose the actual blocker,
// keep scenario prewarming out of the critical startup path and invalidate
// stale code caches once. No changes to owner-approved instrument assets.
function install({bytes}){
 const base='panel-mosaic-lab/cockpit/';
 function edit(path,fn){const old=bytes.get(base+path);if(!old)throw Error('Missing boot resource '+path);bytes.set(base+path,Buffer.from(fn(old.toString('utf8'))));}
 function once(s,a,b){if(s.split(a).length!==2)throw Error('Boot marker changed: '+a.slice(0,90));return s.replace(a,b);}
 edit('unified-welcome-v1.js',s=>{
  s=once(s,"const text = stalled?'Something went wrong.':'';","const text = stalled?(labels[labelIndex] || 'Cockpit preparation stalled')+' · '+Math.round((now-lastProgressAt)/1000)+'s without progress':'';");
  s=once(s,"    prewarm();\n    const now = performance.now();","    const now = performance.now();");
  s=once(s,"    if (priorityReady) releaseSystems();","    if (priorityReady) releaseSystems();\n    if(gate?.canEnter===true&&!startRequested)prewarm();");
  s=once(s,"error.textContent='Something went wrong.';error.hidden=false;","error.textContent=String(message||'Cockpit preparation failed').slice(0,400);error.hidden=false;");
  s=once(s,"console.warn(by('flightScenarioStatus')?.textContent);error.textContent='Something went wrong.';","console.warn(by('flightScenarioStatus')?.textContent);error.textContent=(by('flightScenarioStatus')?.textContent||'Flight scenario initialization failed').slice(0,400);");
  // Include real missing requirements in boot trace, never hide the gate.
  s=once(s,"    report(labels.map(label => prefix + label), now);","    report(labels.map(label => prefix + label), now);\n    if(labels.length&&now-lastProgressAt>=25000)stage.unifiedWelcomeBlocked=(gate?.missing||labels).join(',');else delete stage.unifiedWelcomeBlocked;");
  return s;
 });
 edit('sw.js',s=>once(s,"+'-5';","+'-6-pages-revision';"));
}
module.exports={install};
