'use strict';

const cockpit='panel-mosaic-lab/cockpit/';
function exact(source,from,to){
 if(source.split(from).length!==2)throw Error('Boot ring marker changed: '+from.slice(0,100));
 return source.replace(from,to);
}

// Percent is completed readiness checks, not elapsed time or bytes transferred.
function loadingPercent({checks={},setup=false,stable=false,launch=false,scenario=false,faces=false}={}) {
 const required=['mainPhotos','mainInstruments','mcp','electrical','cdu','throttle','forward'];
 const steps=[true,setup,stable,...required.map(key=>checks[key]===true)];
 // Each additional Start step must actually finish. The entry step is only
 // awarded in beginFlight once the selected preset's own gate approves it.
 if(launch)steps.push(checks.aft===true,checks.pedestal===true,scenario,faces,false);
 return Math.min(99,Math.floor(steps.filter(Boolean).length*100/steps.length));
}

const markup=`<div id="unifiedBootRing" role="progressbar" aria-label="Cockpit readiness" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" style="--ready:0">
  <span class="boot-ring-disc" aria-hidden="true"></span>
  <span class="boot-ring-number" aria-hidden="true">0%</span>
 </div>`;
const css=`<style id="unified-boot-ring-style">
#unifiedBootRing{display:none}
/* Keep the original branded welcome art visible; mask only loading copy
   and controls that are waiting for the real readiness gate. */
html[data-unified-boot-loading="true"] #unifiedWelcome{padding-bottom:calc(68px + env(safe-area-inset-bottom,0px))}
html[data-unified-boot-loading="true"] #unifiedWelcomeSetup,
html[data-unified-boot-loading="true"] #unifiedWelcome .welcome-footer,
html[data-unified-boot-loading="true"] #unifiedWelcomeError,
html[data-unified-boot-loading="true"] #unifiedBootRecovery,
#unifiedWelcome .welcome-progress{display:none!important}
html[data-unified-boot-loading="true"] #unifiedBootRing{
 width:clamp(44px,9vmin,56px);aspect-ratio:1;display:grid;place-items:center;
 position:absolute;left:50%;bottom:calc(12px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);
 isolation:isolate;pointer-events:none;color:#eaf8ff;font:700 clamp(12px,2.7vmin,15px)/1 system-ui,sans-serif;font-variant-numeric:tabular-nums
}
#unifiedBootRing .boot-ring-disc,#unifiedBootRing .boot-ring-disc::after{position:absolute;inset:0;border-radius:50%;box-sizing:border-box}
#unifiedBootRing .boot-ring-disc{background:conic-gradient(#82d9fb calc(var(--ready)*1%),#213745 0);mask:radial-gradient(farthest-side,transparent calc(100% - 3px),#000 calc(100% - 2.7px));-webkit-mask:radial-gradient(farthest-side,transparent calc(100% - 3px),#000 calc(100% - 2.7px))}
#unifiedBootRing .boot-ring-disc::after{content:"";border:3px solid transparent;border-top-color:#e1f7ff;animation:unified-boot-ring-spin .95s linear infinite}
#unifiedBootRing[aria-valuenow="100"] .boot-ring-disc::after{display:none}
#unifiedBootRing .boot-ring-number{z-index:1}
@keyframes unified-boot-ring-spin{to{transform:rotate(1turn)}}
@media(prefers-reduced-motion:reduce){#unifiedBootRing .boot-ring-disc::after{animation:none}}
</style>`;

function install(bytes){
 const main=cockpit+'index.html',welcome=cockpit+'unified-welcome-v1.js';
 let h=bytes.get(main).toString('utf8');
 h=exact(h,'<script id="unified-boot-observers">',css+'<script id="unified-boot-observers">');
 h=exact(h,"if(test||live)document.documentElement.dataset.unifiedWelcome='active';",
  "if(test||live)Object.assign(document.documentElement.dataset,{unifiedWelcome:'active',unifiedBootLoading:'true'});");
 h=exact(h,' <div class="welcome-card">', ' '+markup+'\n <div class="welcome-card">');
 h=exact(h,'id="unifiedWelcomeStatus" role="status"','id="unifiedWelcomeStatus" aria-hidden="true"');
 h=exact(h,"  if(status.textContent!==label)status.textContent=label;",
 `  if(status.textContent!==label)status.textContent=label;
  // Before the main gate runs, progress is the completed fraction of
  // the one startup-script milestone, never based on timer ticks.
  const ring=doc.getElementById('unifiedBootRing');
  if(ring&&doc.readyState!=='loading'&&ring.dataset.reporting!=='cockpit'){
   const deps=[...doc.scripts].filter(s=>s.src&&(s.defer||s===entry));
   const value=deps.length?Math.min(9,Math.floor(10*deps.filter(s=>loaded.has(s)).length/deps.length)):0;
   ring.style.setProperty('--ready',value);
   ring.setAttribute('aria-valuenow',value);
   ring.firstElementChild.nextElementSibling.textContent=value+'%';
  }`);
 bytes.set(main,Buffer.from(h));

 let s=bytes.get(welcome).toString('utf8');
 s=exact(s,"  const progress = by('unifiedWelcomeStatus');",`  const progress = by('unifiedWelcomeStatus');
  const ring = by('unifiedBootRing');
  ${loadingPercent.toString()}
  function paintBoot(value) {
    if(ring.getAttribute('aria-valuenow')!==String(value)){
      ring.style.setProperty('--ready',value);
      ring.setAttribute('aria-valuenow',value);
      ring.querySelector('.boot-ring-number').textContent=value+'%';
    }
    ring.dataset.reporting='cockpit';
  }
  function showBoot(show){
    stage.unifiedBootLoading=String(show);
    welcome.dataset.stage=show||!setup?'welcome':'setup';
  }
  // Give the already-earned 100% a paint before revealing the next screen.
  const afterPaint = callback => win.requestAnimationFrame(() => win.requestAnimationFrame(callback));
  let finishingSetup = false,finishingEntry = false;`);
 // Preparing inputs may finish before the cockpit; do not replace the
 // original welcome animation until the ring has reached genuine readiness.
 s=exact(s,"    welcome.dataset.stage = 'setup';",
  "    if(stage.unifiedBootLoading!=='true')welcome.dataset.stage = 'setup';");
 // Existing confirmed readiness and scenario ownership remain unchanged.
 s=exact(s,'  function beginFlight(now) {','  function beginFlight(now) {\n    if(finishingEntry)return;');
 s=exact(s,'    restoreWelcomeLocation();\n    for (const [node, anchor]',`    finishingEntry=true;
    paintBoot(100);
    afterPaint(enterCockpit);
  }
  function enterCockpit(){
    restoreWelcomeLocation();
    for (const [node, anchor]`);
 s=exact(s,"    stage.unifiedWelcome = 'entered';","    stage.unifiedWelcome = 'entered';\n    showBoot(false);");
 s=exact(s,"    if (stable && startRequested && (!scenarioStarted || (panelComplete && physicalCduReady()))) beginFlight(now);",
 `    const faces = scenarioStarted && panelComplete && physicalCduReady();
    if (stable && startRequested && (!scenarioStarted || faces)) beginFlight(now);
    if(stage.unifiedBootLoading==='true'&&!finishingEntry){
      if(setup&&!startRequested&&!error.hidden){
        showBoot(false);
      }else if(setup&&!startRequested&&stable){
        if(!finishingSetup){
          finishingSetup=true;
          paintBoot(100);
          afterPaint(()=>{
            finishingSetup=false;
            if(!startRequested&&latestReadiness?.canEnter===true&&readySince!==null)showBoot(false);
          });
        }
      }else{
        paintBoot(loadingPercent({checks:gate?.checks,setup,stable,launch:startRequested,scenario:scenarioStarted,faces}));
      }
    }`);
 s=exact(s,"    startRequested = true;\n    start.disabled = true;","    startRequested = true;\n    showBoot(true);\n    start.disabled = true;");
 s=exact(s,"return;startRequested=true;start.disabled=true;","return;startRequested=true;showBoot(true);start.disabled=true;");
 bytes.set(welcome,Buffer.from(s));
}

module.exports={install,loadingPercent};
