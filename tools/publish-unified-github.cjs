'use strict';
// GitHub-only standalone release: publish the pinned verified browser runtime,
// never Railway's server, environment, database, or authenticated API payloads.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),zlib=require('node:zlib'),os=require('node:os'),vm=require('node:vm');
const {execFileSync}=require('node:child_process');
const ROOT=path.resolve(__dirname,'..'),OUT=path.join(ROOT,'web-dist');
const RELEASE='159b868108df49f598c8c1ab620c610ad0f845e2';
const PROJECT='/b737-classic-simulator/';
const COCKPIT='panel-mosaic-lab/cockpit/';
const run=(args,opts={})=>execFileSync('git',args,{cwd:ROOT,...opts});
function exact(source,from,to){
 if(source.split(from).length!==2)throw Error('GitHub release marker mismatch: '+from.slice(0,100));
 return source.replace(from,to);
}
function standalone(html,peerBuild='local-p2p-v4'){
 const redirect=/<script id="unified-gateway-entry-v1">[\s\S]*?<\/script>/;
 if(!redirect.test(html))throw Error('Expected gateway redirect not found');
 html=html.replace(redirect,'<script>(function(){window.B737GitHubStandalone=true;const u=new URL(location.href);if(u.searchParams.has("crewRoom")){u.searchParams.delete("crewRoom");history.replaceState(history.state,"",u);}})();</script>');
 html=exact(html,"const live=location.hostname==='ata24-review-gateway-production.up.railway.app'&&\n  /^\\/panel-mosaic-lab\\/(?:unified|cockpit)\\/(?:index\\.html)?$/.test(location.pathname);","const live=true; // GitHub standalone entry");
 // Keep the browser catalogue engine, but replace its server mount below.
 // No private data is included in this release.
 const notice='<script>window.B737StandaloneRelease=Object.freeze({commit:"'+RELEASE+'",peerBuild:"'+peerBuild+'",mode:"GITHUB_ONLY",privateRoom:"P2P_ROOM_V4",privateNavdata:false});</script><script src="./vendor/qrcode-generator-2.0.4.js?v='+peerBuild+'" defer></script><script src="./vendor/peerjs-1.5.5.min.js?v='+peerBuild+'" defer></script><script src="./peer-authority-v4.js?v='+peerBuild+'" defer></script><script src="./peer-room-v4.js?v='+peerBuild+'" defer></script>';
 html=exact(html,'</head>',notice+'</head>');
 if(html.includes('ata24-review-gateway-production.up.railway.app'))throw Error('Railway redirect survived');
 return html;
}
// Ship only the compiled public NavRTE source. Never access a private bank here.
function installLocalNavdata(bytes){
 const file='engine/fmc/iran-navdata-client-v2.js';
 let js=bytes.get(file).toString('utf8');
 function change(a,b){js=exact(js,a,b);}
 change('let installed=false,attempts=0;','let installed=false,attempts=0,localBank=null,localLookup=null,connectionPending=false;');
 change("  const el=doc.getElementById('cduSgPrivateStatus');if(el)el.textContent=message;","  const el=doc.getElementById('cduSgPrivateStatus');if(el)el.textContent=message;\n  const local=doc.getElementById('localNavdataStatus');if(local)local.textContent=message;\n  const button=doc.getElementById('localNavdataOpen');if(button){button.title=message;button.setAttribute('aria-label','NAV DATA: '+message);}");
 change('  if(installed)return;','  if(installed||!localBank||connectionPending)return;');
 change('  if(!shared||!oldConverter){if(++attempts<120)root.setTimeout(connect,100);return;}','  if(!shared||!oldConverter){if(++attempts<120)root.setTimeout(connect,100);else status(\'FMC NOT READY - reopen NAV DATA to retry\');return;}\n  connectionPending=true;');
 change("   const res=await root.fetch('/api/iran-navdata/local-reference',{credentials:'same-origin',cache:'no-store',redirect:'error',headers:{Accept:'application/json'}});\n   if(!res.ok){status('AIRAC 2611 not installed; existing bank preserved.');return;}\n   const catalog=createCatalog(await res.json());", "   const catalog=createCatalog({...localBank,runway_metadata:Object.fromEntries(Object.keys(localBank.procedures.airports).map(icao=>[icao,localBank.enroute.airports.filter(a=>a.icao===icao)]))});\n   localLookup=createEnrouteLookup(localBank);");
 change("source:'PRIVATE_RAILWAY_AIRAC_2611'","source:'PRIVATE_BROWSER_AIRAC_2611'");
 change("     if(/^\\/api\\/cdu\\/airway-check\\?/.test(path))return root.fetch(path.replace('/api/cdu/','/api/iran-navdata/'),{credentials:'same-origin',cache:'no-store',redirect:'error'});\n     if(/^\\/api\\/iran-navdata\\/fix\\?/.test(path))return root.fetch(path,{credentials:'same-origin',cache:'no-store',redirect:'error'});","     if(/^\\/api\\/(?:cdu\\/airway-check|iran-navdata\\/fix)\\?/.test(path)){const r=crewNavFix(path);return {ok:r.status===200,status:r.status,json:async()=>r.body};}");
 change("   let enrouteLookup=null,enroutePromise=null;\n   function preloadEnroute(){\n    if(enrouteLookup)return Promise.resolve(true);\n    if(!enroutePromise)enroutePromise=root.fetch('/api/iran-navdata/enroute-reference',{credentials:'same-origin',cache:'no-store',redirect:'error',headers:{Accept:'application/json'}}).then(async response=>{if(!response.ok)throw Error('ENROUTE UNAVAILABLE');enrouteLookup=createEnrouteLookup(await response.json());return true;}).catch(()=>{enroutePromise=null;return false;});\n    return enroutePromise;\n   }","   const enrouteLookup=localLookup;\n   function preloadEnroute(){return Promise.resolve(true);}");
 change(" for(const icao of ['OIII','OIFM','OIMM','OISS']){"," for(const icao of data.rpl_scope.terminal_airports){");
 change("   status('AIRAC 2611 · OIII / OIFM / OIMM / OISS · TRAINING');","   status('CONNECTED · AIRAC 2611 · '+localBank.rpl_scope.terminal_airports.length+' RPL AIRPORTS · TRAINING ONLY');");
 change("  }catch(e){status('AIRAC 2611 connection failed: '+e.message);}","  }catch(e){installed=false;shared.setConnected(false);status('AIRAC 2611 connection failed: '+e.message);}finally{connectionPending=false;}");
 const catalogPath='engine/fmc/navrte-2611-v1.json';
 const archive=execFileSync('curl',['--fail','--silent','--show-error','--location','--retry','2','--max-time','45',
  'https://raw.githubusercontent.com/mahmet737ng-gif/unified-navrte-2611/2ee886fa9de79e784281cfaa6f193de4877585c9/NavRTE.zip'],
  {maxBuffer:9*1024*1024});
 const bank=execFileSync('python3',[path.join(ROOT,'tools/public-navrte/compile.py')],
  {input:archive,maxBuffer:4*1024*1024,stdio:['pipe','pipe','inherit']});
 bytes.set(catalogPath,bank);
 const identity=crypto.createHash('sha256').update(bank).digest('hex').slice(0,20);
 change("source:'PRIVATE_BROWSER_AIRAC_2611'","source:'PUBLIC_NAVRTE_AIRAC_2611',lookupPermanentReference:(kind,id,airport)=>root.B737NavReferenceViewV1.lookup(localBank,kind,id,airport),lookupReference:(kind,id,airport)=>crewNavReference(kind,id,airport),approachReference:(route,session)=>root.B737NavReferenceViewV1.approach(localBank,route,session)");
 // Projection of existing bank only; the compiler, archive and data bytes remain untouched.
 js=fs.readFileSync(path.join(ROOT,'cdu-standalone-v6/engine/fmc-usernav-v1.js'),'utf8')+'\n'+fs.readFileSync(path.join(ROOT,'engine/fmc/nav-reference-view-v1.js'),'utf8')+'\n'+js;
 change("FMC NOT READY - reopen NAV DATA to retry","FMC NOT READY · RELOAD UNIFIED");
 const setup=`
 const crewClock=()=>{const r=root.B737UnifiedAvionicsNetworkV1?.getSignal?.('clock.utc');return r?.quality==='VALID'?r.value?.epochMs:null;};
 function crewNavReference(kind,id,airport){
  const found=root.B737NavReferenceViewV1.lookup(localBank,kind,id,airport);
  return found?.status==='NOT_FOUND'?root.B737FmcUserNavV1.lookup(root.B737UnifiedFmc?.snapshot?.(),kind,String(id).toUpperCase(),crewClock())??found:found;
 }
 function crewNavFix(path){
  const found=localLookup(path);
  if(found.status!==404||!path.startsWith('/api/iran-navdata/fix?'))return found;
  const id=new URL(path,'https://unified.invalid').searchParams.get('ident');
  const matches=['WAYPOINT','NAVAID','AIRPORT'].map(k=>crewNavReference(k,id)).filter(r=>r?.status==='FOUND'&&/^CREW_/.test(r.source??''));
  return matches.length?{status:200,body:{matches}}:found;
 }
 const catalogueURL=new URL('./navrte-2611-v1.json?v=${identity}',doc.currentScript.src);
 async function loadPublishedNavdata(){
  status('LOADING AIRAC 2611');
  for(let attempt=0;attempt<3;attempt++){
   try{
    const reply=await root.fetch(catalogueURL,{credentials:'same-origin',redirect:'error',headers:{Accept:'application/json'}});
    if(!reply.ok)throw Error('NAV DATA HTTP '+reply.status);
    const data=await reply.json();
    if(data?.source_sha256!=='0d5e4158d13dcd8ce92cc05b155d17488f360981a09bdf1836ecc2110f4864a5'||
       data?.schema!=='UNIFIED_IRAN_NAVDATA_V2'||data.cycle!==CYCLE||data.training_only!==true||
       data.enroute?.metadata?.cycle!==CYCLE||!Array.isArray(data.enroute.airports))throw Error('INVALID PUBLIC NAV DATA');
    const scope=data.rpl_scope?.terminal_airports;
    if(data.rpl_scope?.serial!=='25-02'||!Array.isArray(scope)||!scope.length||new Set(scope).size!==scope.length||
       scope.some(icao=>!/^OI[A-Z]{2}$/.test(icao)||!Object.hasOwn(data.procedures?.airports??{},icao))||
       Object.keys(data.procedures.airports).length!==scope.length)throw Error('INVALID RPL TERMINAL SCOPE');
    localBank=data;await connect();return;
   }catch(e){
    if(attempt===2){status('AIRAC 2611 UNAVAILABLE: '+e.message);return;}
    await new Promise(resolve=>root.setTimeout(resolve,300*(attempt+1)));
   }
  }
 }
 if(doc.readyState==='loading')doc.addEventListener('DOMContentLoaded',()=>void loadPublishedNavdata(),{once:true});
 else void loadPublishedNavdata();
 `;
 change(" if(doc.readyState==='loading')doc.addEventListener('DOMContentLoaded',()=>root.setTimeout(connect,0),{once:true});else root.setTimeout(connect,0);",setup);
 if((js.match(/root\.fetch\(/g)||[]).length!==1||!js.includes('PUBLIC_NAVRTE_AIRAC_2611'))throw Error('Unexpected public NAV DATA network dependency');
 new Function(js);
 bytes.set(file,Buffer.from(js));
}

function localPaths(html){
 return html.replace(/(\b(?:src|href)=["'])\/(?!\/)(?=(?:panel-mosaic-lab|cdu-standalone-v6|assets|engine|audio|audio-lab|cb-panel-lab|efis-display-lab|flight-controls-panel)\/)/g,'$1'+PROJECT);
}

// The pinned runtime is a verified baseline, not the current editable source.
// Install the current cold-dark modules into their actual bundled owners before
// content hashes and Pages release proof are generated. Never mount duplicate owners.
function installColdDark({bytes}){
 const targets=[
  'engine/systems/cpcs-v5.js',
  COCKPIT+'cdu-bus-failure-gate-v1.js',
  COCKPIT+'instrument-lab/gauges.js',
  COCKPIT+'instrument-lab/unified.js',
  COCKPIT+'hydraulic-brake-gauge-main-v1.js',
  COCKPIT+'eis-cold-dark-glass-v1.js',
  COCKPIT+'engine-indication-live-v2.js'
 ];
 const changed=new Set(),installed=[];
 for(const target of targets){
  const suffix=target.startsWith(COCKPIT)?'./'+target.slice(COCKPIT.length):'../../'+target;
  const source=fs.readFileSync(path.join(ROOT,target),'utf8').trimEnd();
  new vm.Script(source,{filename:target});
  let matches=0;
  if(bytes.has(target)){
   bytes.set(target,Buffer.from(source+'\n'));changed.add(target);matches++;
  }
  for(const [file,body] of bytes){
   if(!/desktop-bundle-[a-f0-9]+\.js$/.test(file))continue;
   let text=body.toString('utf8');
   const marker='/* '+suffix+'?';
   const index=text.indexOf(marker);
   if(index<0)continue;
   if(text.indexOf(marker,index+marker.length)>=0)throw Error('Duplicate cold-dark module '+target+' in '+file);
   const headerEnd=text.indexOf(' */\ntry{\n',index);
   if(headerEnd<0)throw Error('Cold-dark module header '+target);
   const start=headerEnd+' */\ntry{\n'.length;
   const end=text.indexOf('\n}catch(error){queueMicrotask(()=>{throw error});}',start);
   if(end<0)throw Error('Cold-dark module boundary '+target);
   let replacement=source;
   if(target.endsWith('/instrument-lab/unified.js')){
    // Keep the post-flight-overlay implementation, including reset and power
    // projection changes; only add the missing RDMI logic to that owner.
    replacement=text.slice(start,end);
    replacement=exact(replacement,'const rdmiNoPower=isCapt&&!captainRdmiPower;',
     "const rdmiNoPower=isCapt?!captainRdmiPower:!devicePowered('RDMI FO','electronic2');");
    replacement=exact(replacement,'headingFlag:rdmiNoPower||','rdmiNoPower,headingFlag:rdmiNoPower||');
   }
   new vm.Script(replacement,{filename:target});
   bytes.set(file,Buffer.from(text.slice(0,start)+replacement.trimEnd()+'\n'+text.slice(end)));
   changed.add(file);matches++;
  }
  if(matches===0)throw Error('Cold-dark source is not installed into pinned runtime: '+target);
  installed.push({source:target,owners:matches});
 }
 const files=[...changed].sort();
 const entry=COCKPIT+'index.html';
 let html=bytes.get(entry).toString('utf8');
 html=exact(html,'</head>','<meta name="unified-cold-dark-fix" content="CDK-20261215-02"></head>');
 bytes.set(entry,Buffer.from(html));
 bytes.set(COCKPIT+'cold-dark-release.json',Buffer.from(JSON.stringify({version:'CDK-20261215-02',installed,files},null,2)+'\n'));
 console.log('Cold-dark release owners: '+JSON.stringify(installed)+'; bundles: '+files.join(', '));
}

function publish(){
 if(!fs.existsSync(path.join(OUT,COCKPIT,'index.html')))throw Error('Build the existing Pages artifact before the release overlay');
 try{run(['cat-file','-e',RELEASE+'^{commit}']);}
 catch{run(['fetch','--no-tags','origin','unified-engine-out-final10-20261125'],{stdio:'inherit'});}
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'unified-pages-'));
 try{
  const archive=path.join(dir,'runtime.tar'),fd=fs.openSync(archive,'w');
  try{run(['archive',RELEASE,'runtime/fast-unified'],{stdio:['ignore',fd,'inherit']});}finally{fs.closeSync(fd);}
  execFileSync('tar',['-xf',archive,'-C',dir],{stdio:'inherit'});
  const source=path.join(dir,'runtime','fast-unified');
  const manifest=JSON.parse(fs.readFileSync(path.join(source,'manifest.json'),'utf8'));
  if(manifest.schema!=='b737-unified-fast-runtime/1'||!Array.isArray(manifest.files))throw Error('Invalid pinned runtime manifest');
  const bytes=new Map(),digests=new Map(),compressed=new Map();
  for(const e of manifest.files){
   if(typeof e.path!=='string'||e.path.includes('..')||! /^(?:[a-zA-Z0-9._-]+\/)+[a-zA-Z0-9._-]+\.(?:html|js|cjs|css|json|webmanifest|svg|webp|png|ttf|woff2|mp3|m4a)$/.test(e.path)||
    !/^[a-f0-9]{64}$/.test(e.sha256)||bytes.has(e.path))throw Error('Unexpected runtime path: '+e.path);
   const body=fs.readFileSync(path.join(source,e.path));
   if(crypto.createHash('sha256').update(body).digest('hex')!==e.sha256)throw Error('Runtime digest mismatch: '+e.path);
   bytes.set(e.path,body);digests.set(e.path,e.sha256);
  }
  // Apply the same approved physical-CDU/Cold & Dark visual correction
  // that the pinned release applies to verified resources on startup.
  const server=run(['show',RELEASE+':server.js'],{encoding:'utf8',maxBuffer:2*1024*1024});
  const begin=server.indexOf('function applyColdDarkVisualFix('),end=server.indexOf('\nconst fastRuntime=',begin);
  if(begin<0||end<0)throw Error('Pinned visual correction not found');
  const context={Buffer,crypto,zlib,bytes,digests,compressed};
  vm.runInNewContext(server.slice(begin,end)+'\napplyColdDarkVisualFix(bytes,compressed,digests);',context,{timeout:10000});
  const entry=COCKPIT+'index.html';
  if(!bytes.has(entry)||!bytes.has(COCKPIT+'overhead-stage.html'))throw Error('Missing cockpit entry');
  const peerBuild=run(['rev-parse','HEAD'],{encoding:'utf8'}).trim();
  if(!/^[a-f0-9]{40}$/.test(peerBuild))throw Error('Invalid P2P release commit');
  let h=standalone(bytes.get(entry).toString('utf8'),peerBuild);
  const lamps=bytes.get(COCKPIT+'performance/boot-lamp-sources.json');
  if(lamps){
   const lampId=crypto.createHash('sha256').update(lamps).digest('hex').slice(0,16);
   // Fetch the same atlas in parallel; do not make each navigation re-download
   // and parse its 1.2 MB JSON as executable HTML before cockpit startup.
   h=exact(h,'<meta charset="utf-8">','<meta charset="utf-8"><script>window.B737BootLampSources=fetch("./performance/boot-lamp-sources.json?ghRelease='+lampId+'",{cache:"force-cache"}).then(r=>r.ok?r.json():null).catch(()=>null);</script>');
  }
  bytes.set(entry,Buffer.from(h));
  const lobby=bytes.get(COCKPIT+'crew-room-v1.js').toString('utf8').trim();
  const crew=bytes.get(COCKPIT+'crew-cockpit-v1.js').toString('utf8').trim();
  const bundleName=COCKPIT+'desktop-bundle-fa87fb95723b69b3.js';
  let bundle=bytes.get(bundleName).toString('utf8');
  bundle=exact(bundle,lobby,'/* P2P lobby is mounted separately. */');
  bundle=exact(bundle,crew,'/* Native crew adapter starts after P2P pairing. */');
  bytes.set(bundleName,Buffer.from(bundle));
  for(const file of ['peer-authority-v4.js','peer-room-v4.js','peer-cockpit-v4.js','peer-mqtt-signal-v4.js']){
   const source=path.join(ROOT,'tools','peer-room',file);
   bytes.set(COCKPIT+file,fs.readFileSync(source));
  }
  // Local MIT-licensed QR library already present in the source repository.
  bytes.set(COCKPIT+'vendor/qrcode-generator-2.0.4.js',fs.readFileSync(path.join(ROOT,COCKPIT,'vendor','qrcode-generator-2.0.4.js')));
  const peerJsBundle=process.env.UNIFIED_PEERJS_BUNDLE;
  if(!peerJsBundle||!fs.existsSync(peerJsBundle))throw Error('Pinned PeerJS 1.5.5 bundle required for Room V4');
  bytes.set(COCKPIT+'vendor/peerjs-1.5.5.min.js',fs.readFileSync(peerJsBundle));
  const mqttBundle=process.env.UNIFIED_MQTT_BUNDLE;
  if(!mqttBundle||!fs.existsSync(mqttBundle))throw Error('Pinned MQTT 5.10.4 bundle required');
  bytes.set(COCKPIT+'vendor/mqtt-5.10.4.min.js',fs.readFileSync(mqttBundle));
  // Add checksum-verified cockpit sounds to the actual pinned release.
  require('./nonpropulsion-audio/overlay.cjs').install({bytes,root:ROOT,out:OUT});
  require('./nonpropulsion-audio/horn-overlay.cjs').install({bytes,root:ROOT});
  require('./touch-camera/overlay.cjs').install({bytes,root:ROOT,release:RELEASE});
  require('./flight-performance/overlay.cjs').install({bytes});
  require('./climb18-anchor/overlay.cjs').install({bytes,root:ROOT});
  require('./pages-startup/overlay.cjs').install({bytes});
  require('./throttle-reverse/overlay.cjs').install({bytes,root:ROOT});
  require('./standby-attitude/overlay.cjs').install({bytes,root:ROOT});
  require('./standby-airdata/overlay.cjs').install({bytes,root:ROOT});
  require('./cockpit-toolbar/overlay.cjs').install({bytes,root:ROOT,out:OUT});
  installColdDark({bytes});
  require('./yaw-non-eis/overlay.cjs').install({bytes,root:ROOT});
  require('./hydraulic-needles/overlay.cjs').install({bytes,root:ROOT});
  require('./panel-instruments/conventional-hyd-overlay.cjs').install(bytes,ROOT);
  require('./vnav-speed-displays/overlay.cjs').install(bytes);
  require('./instrument-motion/overlay.cjs').install({bytes,root:ROOT});
  require('./steady-perf/install.cjs').install({bytes,root:ROOT});
  require('./ch11-cdu/overlay.cjs').install({bytes,root:ROOT});
  require('./ch11-cdu/software-exception-overlay.cjs').install({bytes,root:ROOT});
  require('./irs-pos-init/overlay.cjs').install({bytes,root:ROOT});
  require('./test-labs/overlay.cjs').install({bytes,root:ROOT});
  require('./cdu-whole-temperature/overlay.cjs').install(bytes);
  require('./takeoff-ref/overlay.cjs').install({bytes,root:ROOT});
  require('./ch11-cdu/qrh-oei-build.cjs').install({bytes,root:ROOT});
  installLocalNavdata(bytes);
  require('./ehsi-completed-route/overlay.cjs').install(bytes);
  require('./ehsi-active-eta/overlay.cjs').install(bytes);
  require('./ehsi-altitude-arc/overlay.cjs').install(bytes);
  require('./ehsi-profile-markers/overlay.cjs').install(bytes);
  const navScript='engine/fmc/iran-navdata-client-v2.js';
  const navRev=crypto.createHash('sha256').update(bytes.get(navScript)).digest('hex').slice(0,16);
  bytes.set(entry,Buffer.from(bytes.get(entry).toString('utf8').replace(/(iran-navdata-client-v2\.js)(\?[^"']*)?/,(_m,file,q)=>file+(q?q+'&amp;':'?')+'navRev='+navRev)));

  require('./ch11-cdu/system-feedback-overlay.cjs').install({bytes,root:ROOT});
  for(const state of ['UPPER','LOWER']){
   const sprite=COCKPIT+'assets/mcp-switches/AP_DISENGAGE_'+state+'.webp';
   bytes.set(sprite,fs.readFileSync(path.join(ROOT,sprite)));
  }
  require('./oh19-gauges/overlay.cjs').install({bytes,root:ROOT});
  const afdsSourceProof=require('./verify-afds-release.cjs').install(ROOT,bytes);
  require('./training-radio-position/overlay.cjs').install({bytes,root:ROOT});
  require('./steady-perf/spool-observations.cjs').install(bytes);
  require('./fast-cockpit-boot/overlay.cjs').install(bytes);
  require('./boot-diagnostics/overlay.cjs').install(bytes);
  require('./boot-ring/overlay.cjs').install(bytes);
  require('./ident-profile/overlay.cjs').install(bytes);
  require('./mobile-flight-motion/overlay.cjs').install(bytes);
  require('./steady-perf/display-reads.cjs').install(bytes);
  require('./at-n1-limit/overlay.cjs').install(bytes);
  require('./perf-weight-limits/overlay.cjs').install(bytes);
  require('./flight-simulation-rate/overlay.cjs').install(bytes);
  require('./cpcs-panel/overlay.cjs').install({bytes,root:ROOT});
  require('./steady-perf/thrust-context.cjs').install(bytes);
  require('./fcom-11-32-thrust/overlay.cjs').install(bytes);
  require('./steady-perf/structural-paint.cjs').install(bytes);
  require('./panel-instruments/tat-overlay.cjs').install(bytes,ROOT);
  require('./panel-instruments/thrust-overlay.cjs').install(bytes,ROOT);
  require('./non-eis-thrust/overlay.cjs').install(bytes);
  require('./non-eis-fuel/overlay.cjs').install(bytes);
  require('./panel-instruments/gear-overlay.cjs').install(bytes,ROOT);
  require('./flap-dial/overlay.cjs').install(bytes,ROOT);
  require('./missed-approach/overlay.cjs').install(bytes);
  const rplCoverage=require('./public-navrte/verify-rpl.cjs').verify(bytes.get('engine/fmc/navrte-2611-v1.json'),bytes.get('engine/fmc/iran-navdata-client-v2.js'));
  console.info('RPL TERMINAL COVERAGE '+JSON.stringify(rplCoverage));

  require('./ch11-cdu/direct-entry.cjs').install(bytes);
  require('./fix-info/overlay.cjs').install(bytes,ROOT);
  require('./flt-phase-zfw/overlay.cjs').install(bytes);
  require('./qrh-phase1/overlay.cjs').install({bytes,root:ROOT});
  require('./fmc-power-recovery/overlay.cjs').install(bytes);
  require('./test-labs/center/build.cjs').install({bytes,root:ROOT,output:OUT});
  require('./standalone-nav/overlay.cjs').install({bytes,root:ROOT});
  require('./mcp-at-arm-lamp/overlay.cjs').install(bytes,ROOT);
  bytes.set(COCKPIT+'unified-workspace-v1.js',fs.readFileSync(path.join(ROOT,COCKPIT+'unified-workspace-v1.js')));
  console.log('Verified current AFDS owners: '+JSON.stringify(afdsSourceProof));
  bytes.set(entry,Buffer.from(exact(bytes.get(entry).toString('utf8'),'</head>',"<script id=\"unified-startup-recovery-watchdog\">(function(){const boot=Date.now();let link;const timer=setInterval(()=>{const root=document.documentElement;const w=document.getElementById('unifiedWelcome');if(!w)return;if(root.dataset.unifiedWelcome==='entered'||window.B737UnifiedWelcomeGateV2?.snapshot()?.canEnter===true){if(link)link.remove();clearInterval(timer);return;}if(Date.now()-boot<25000||link)return;link=document.createElement('a');link.id='unifiedBootRecovery';link.href='../unified/recovery.html';link.textContent='Startup stuck? Reset Unified cache';link.style.cssText='display:block;position:fixed;bottom:12px;left:12px;z-index:2147483647;padding:10px 12px;border-radius:8px;background:#203743;color:#e4f4fa;font:14px system-ui;border:1px solid #6b9db0';document.body.append(link);},1000);})();</script></head>")));
  // Give static startup requests the same content identity whether issued
  // by <link preload> or a later dynamic script element. Never alias APIs,
  // navigation, HTML, room credentials or arbitrary query-driven resources.
  const startupPaths=new Set([COCKPIT+'assembly.json',COCKPIT+'boot-trace.js',COCKPIT+'performance/boot-lamp-sources.json']);
  const startupHtml=bytes.get(entry).toString('utf8');
  for(const match of startupHtml.matchAll(/<link\b[^>]*\brel="preload"[^>]*\bas="script"[^>]*\bhref="([^"]+)"/g)){
   const u=new URL(match[1].replaceAll('&amp;','&'),'https://static.invalid'+PROJECT+entry);
   if(u.origin==='https://static.invalid'&&u.pathname.startsWith(PROJECT))startupPaths.add(decodeURIComponent(u.pathname.slice(PROJECT.length)));
  }
  const startupHashes={};
  for(const key of startupPaths){const data=bytes.get(key);if(data)startupHashes[PROJECT+key]=crypto.createHash('sha256').update(data).digest('hex');}
  if(!startupHashes[PROJECT+COCKPIT+'assembly.json']||!startupHashes[PROJECT+COCKPIT+'boot-trace.js']||!startupHashes[PROJECT+COCKPIT+'performance/boot-lamp-sources.json']||!Object.keys(startupHashes).some(key=>key.startsWith(PROJECT+COCKPIT+'ecu-boot-')))throw Error('Missing critical startup cache identities');
  const swPath=COCKPIT+'sw.js';
  const sw=bytes.get(swPath).toString('utf8');
  bytes.set(swPath,Buffer.from(exact(sw,'const root=new URL', 'const STARTUP_HASHES='+JSON.stringify(startupHashes)+';\\nconst root=new URL').replace('};\\nconst root','};\nconst root')));
  // Static resources are served within the repository's project URL, not /.
  // Only browser runtime files are overlaid; the existing public Pages tree
  // supplies original reference artwork and shared source dependencies.
  for(const [relative,body] of bytes){
   if(/\.cjs$/.test(relative))continue;
   let data=body;
   if(/\.html$/.test(relative)){
    let html=localPaths(body.toString('utf8'));
    html=html.replace(/(<(?:script|link)\b[^>]*?\b(?:src|href)=["'])([^"']+\.(?:js|css)(?:\?[^"']*)?)(["'])/g,(all,start,url,close)=>{
     if(/^(?:https?:|\/\/)/.test(url))return all;
     const documentURL=new URL(PROJECT+relative,'https://static.invalid');
     const base=new URL(html.match(/<base\s+href="([^"]+)"/i)?.[1]||documentURL.href,documentURL);
     const assetURL=new URL(url.replaceAll('&amp;','&'),base);
     const key=decodeURIComponent(assetURL.pathname.slice(PROJECT.length));
     const asset=bytes.get(key);
     const revision=asset?crypto.createHash('sha256').update(asset).digest('hex').slice(0,16):RELEASE.slice(0,12);
     return start+url+(url.includes('?')?'&amp;':'?')+'ghRelease='+revision+close;
    });
    data=Buffer.from(html);
   }
   const dest=path.join(OUT,relative);fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,data);
  }
  // Canonical alias with no Railway redirect and no room credentials.
  const recovery=path.join(OUT,'panel-mosaic-lab','unified','recovery.html');
  fs.mkdirSync(path.dirname(recovery),{recursive:true});
  fs.writeFileSync(recovery,"<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><meta name=\"robots\" content=\"noindex\"><title>Unified recovery</title><style>body{background:#0c1821;color:#e4f4fa;font:16px system-ui;padding:24px;max-width:640px;margin:auto}button,a{font:inherit;color:#9be5ff}button{background:#203743;padding:12px;border:1px solid #6b9db0;border-radius:8px;cursor:pointer}pre{white-space:pre-wrap}</style></head><body><h1>Unified startup recovery</h1><p>This resets only Unified's browser cache and its cockpit service worker. Saved settings and other websites are not touched.</p><button id=\"recover\">RESET UNIFIED CACHE &amp; OPEN</button><p><a href=\"../cockpit/\">Open without reset</a></p><pre id=\"result\" role=\"status\"></pre><script>(function(){const button=document.getElementById('recover'),out=document.getElementById('result');const cockpit=new URL('../cockpit/',location.href);button.addEventListener('click',async()=>{button.disabled=true;out.textContent='Resetting Unified cache…';try{if(navigator.serviceWorker){const regs=await navigator.serviceWorker.getRegistrations();await Promise.all(regs.filter(r=>r.scope===cockpit.href).map(r=>r.unregister()));}if(window.caches){const names=await caches.keys();await Promise.all(names.filter(n=>n.startsWith('b737-unified-perf-')).map(n=>caches.delete(n)));}cockpit.searchParams.set('recovery',String(Date.now()));location.replace(cockpit.href);}catch(e){out.textContent='Recovery failed: '+String(e.message||e);button.disabled=false;}});})();</script></body></html>");
  const alias=path.join(OUT,'panel-mosaic-lab','unified','index.html');
  fs.mkdirSync(path.dirname(alias),{recursive:true});
  fs.writeFileSync(alias,'<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="refresh" content="0; url=../cockpit/"><title>Unified Standalone</title></head><body><a href="../cockpit/">Open Unified</a></body></html>');
  fs.writeFileSync(path.join(OUT,COCKPIT,'github-release.json'),JSON.stringify({commit:RELEASE,sourceCommit:manifest.sourceCommit,mode:'GITHUB_ONLY',privateRoom:'P2P_ROOM_V4',peerBuild,privateNavdata:false,verifiedFiles:bytes.size,afdsSourceCommit:peerBuild,afdsSourceProof},null,2)+'\n');
  // Validate all local resource URLs on the three primary documents.
  for(const relative of [entry,COCKPIT+'overhead-stage.html',COCKPIT+'cdu-stage.html']){
   const html=fs.readFileSync(path.join(OUT,relative),'utf8'),doc=new URL(PROJECT+relative,'https://static.invalid');
   const base=new URL(html.match(/<base\s+href="([^"]+)"/i)?.[1]||doc.href,doc);
   for(const match of html.matchAll(/<(?:script|link|img|iframe)\b[^>]*?(?:src|href)="([^"]+)"/g)){
    const val=match[1];if(/^(?:https?:|data:|#|blob:)/i.test(val))continue;
    const u=new URL(val.replaceAll('&amp;','&'),base);
    if(u.origin!==doc.origin||!u.pathname.startsWith(PROJECT))throw Error('Non-project asset URL: '+val);
    const file=decodeURIComponent(u.pathname.slice(PROJECT.length));
    if(!fs.existsSync(path.join(OUT,file)))throw Error('Static resource missing: '+file+' from '+relative);
   }
  }
  console.log('GitHub-only Unified release '+RELEASE+' verified '+bytes.size+' runtime files.');
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
}
if(require.main===module)publish();
module.exports={standalone,localPaths,publish,installLocalNavdata};

