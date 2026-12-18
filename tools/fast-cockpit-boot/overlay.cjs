'use strict';

const crypto = require('node:crypto');
const vm = require('node:vm');
const cockpit = 'panel-mosaic-lab/cockpit/';

function exact(source, needle, replacement) {
  if (source.split(needle).length !== 2) throw Error('Fast boot hook drift: ' + needle.slice(0, 100));
  return source.replace(needle, replacement);
}

function install(bytes) {
  const entry = cockpit + 'index.html';
  const ecu = cockpit + 'isn-cockpit.js';
  const owner = bytes.get(ecu).toString('utf8');
  let html = bytes.get(entry).toString('utf8');
  const list = owner.slice(owner.indexOf(' const deps=['), owner.indexOf(' async function loadDependencies'));
  const deps = [...list.matchAll(/\['(B737\w+)','\.\.\/\.\.\/(engine\/[\w/.-]+\.js)'\]/g)];
  if (deps.length !== 16) throw Error('Unexpected shared ECU dependency inventory');
  const modules = deps.map(([, global, file]) => {
    const source = bytes.get(file)?.toString('utf8');
    if (!source || /document\.currentScript/.test(source)) throw Error('Unsafe or missing ECU bundle input: ' + file);
    html = exact(html, html.match(new RegExp('<link rel="preload" as="script" href="\\.\\.\\/\\.\\.\\/'+file.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'\\?[^"]+">'))?.[0] || 'MISSING-PRELOAD-' + file, '');
    // Preserve the original registration order and any already loaded owner.
    return 'if (!window.' + global + ') {\n' + source + '\n}\n';
  }).join('\n;\n');
  const source = ';(function () {\n' + modules + '\n})();\n';
  new vm.Script(source);
  const digest = crypto.createHash('sha256').update(source).digest('hex').slice(0, 16);
  const file = 'ecu-boot-' + digest + '.js';
  bytes.set(cockpit + file, Buffer.from(source));
  html = exact(html, '<!-- Start the shared ECU downloads before its ordered loader runs. -->',
    '<link rel="preload" as="script" href="./' + file + '?v=ECU-BOOT-0001">');
  // Load a single preloaded script. Keep the existing ordered file-by-file
  // loader as a recovery path if the bundle cannot load or register.
  let patched = exact(owner, ' panelsReady.then(loadDependencies).then(()=>{', ` const bundledDependencies = new Promise((resolve,reject) => {
  const script=document.createElement('script');
  script.src=new URL('./${file}?v=ECU-BOOT-0001&ghRelease=${digest}',moduleBase).href;
  script.onload=resolve;
  script.onerror=()=>reject(Error('Shared ECU bundle unavailable'));
  document.head.append(script);
 }).catch(error=>{console.warn(error.message);});
 const dependencies = bundledDependencies.then(loadDependencies);
 Promise.all([panelsReady,dependencies]).then(()=>{`);
  new vm.Script(patched);
  bytes.set(ecu,Buffer.from(patched));
  const welcome = cockpit + 'unified-welcome-v1.js';
  let ui = bytes.get(welcome).toString('utf8');
  // Show flight choices once the main panel and scenario fields exist. The
  // real readiness and stability gates still control opening the cockpit.
  ui = exact(ui, 'if (priorityReady && gate?.mainReady && gate.percent >= 70 && !setup) showSetup();',
    "if (main && !setup && win.B737UnifiedFlightScenarioV1 && by('flightAirport')?.value && by('flightRunway')?.value) showSetup();");
  ui = exact(ui, `    const audio = win.B737NonPropulsionAudioV1;
    if (!audio && !['unsupported','failed'].includes(win.document.documentElement.dataset.nonpropulsionAudio)) {
      if (now-(win.B737AudioBootStarted??now)<20000) return;
      win.document.documentElement.dataset.nonpropulsionAudio='failed';
    }
    if (audio && !audio.ready() && !audio.failed()) return;`,
    '    // The full sample bank is not a flight readiness dependency.');
  ui = exact(ui, "    if (win.B737NonPropulsionAudioV1 && !win.B737NonPropulsionAudioV1.ready() && !win.B737NonPropulsionAudioV1.failed()) labels.unshift('Preloading cockpit audio…');", '');
  ui = exact(ui, "    if (full?.controls !== true ||",
    "    const ecuError = by('isnIntegrationLoadError')?.textContent;\n    if (ecuError) labels.unshift(ecuError);\n    if (!ecuError && (full?.controls !== true ||");
  ui = exact(ui, "'[data-mcp-hardware=\"AT_ARM\"]')) labels.push('Connecting MCP controls…');",
    "'[data-mcp-hardware=\"AT_ARM\"]'))) labels.push('Connecting MCP controls…');");
  new vm.Script(ui);
  bytes.set(welcome, Buffer.from(ui));

  // Decode the original recordings independently. A large trim/TCAS file
  // or failed recording does not mute already decoded button/switch sounds.
  // This is the supplemental sound bank, not a change to warning owners.
  const key = cockpit + 'audio-sounds-v1/bridge.js';
  let audio = bytes.get(key).toString('utf8');
  audio = exact(audio, 'signal:abort.signal}),base', "signal:abort.signal,priority:'low'}),base");
  audio = exact(audio, "const usable=()=>live()&&status.prepared&&!status.error&&context.state==='running';",
    "const usable=()=>live()&&context.state==='running';");
  audio = exact(audio, 'usable()&&player.play(id', 'usable()&&player.has(id)&&player.play(id');
  audio = exact(audio, 'usable()&&player.loop(id', 'usable()&&player.has(id)&&player.loop(id');
  audio = exact(audio, '},20000);','},40000);');
  bytes.set(key, Buffer.from(audio));
  bytes.set(entry,Buffer.from(html));
}
module.exports={install};
