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
// Private, owner-supplied AIRAC JSON stays on this browser/device.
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
 change("     if(/^\\/api\\/cdu\\/airway-check\\?/.test(path))return root.fetch(path.replace('/api/cdu/','/api/iran-navdata/'),{credentials:'same-origin',cache:'no-store',redirect:'error'});\n     if(/^\\/api\\/iran-navdata\\/fix\\?/.test(path))return root.fetch(path,{credentials:'same-origin',cache:'no-store',redirect:'error'});","     if(/^\\/api\\/(?:cdu\\/airway-check|iran-navdata\\/fix)\\?/.test(path)){const r=localLookup(path);return {ok:r.status===200,status:r.status,json:async()=>r.body};}");
 change("   let enrouteLookup=null,enroutePromise=null;\n   function preloadEnroute(){\n    if(enrouteLookup)return Promise.resolve(true);\n    if(!enroutePromise)enroutePromise=root.fetch('/api/iran-navdata/enroute-reference',{credentials:'same-origin',cache:'no-store',redirect:'error',headers:{Accept:'application/json'}}).then(async response=>{if(!response.ok)throw Error('ENROUTE UNAVAILABLE');enrouteLookup=createEnrouteLookup(await response.json());return true;}).catch(()=>{enroutePromise=null;return false;});\n    return enroutePromise;\n   }","   const enrouteLookup=localLookup;\n   function preloadEnroute(){return Promise.resolve(true);}");
 change("   status('AIRAC 2611 · OIII / OIFM / OIMM / OISS · TRAINING');","   status('CONNECTED · AIRAC 2611 · OIII / OIFM / OIMM / OISS · TRAINING ONLY');");
 change("  }catch(e){status('AIRAC 2611 connection failed: '+e.message);}","  }catch(e){installed=false;shared.setConnected(false);status('AIRAC 2611 connection failed: '+e.message);}finally{connectionPending=false;}");
 const ui=`
 function database(action,value){
  return new Promise((resolve,reject)=>{
   if(!root.indexedDB){reject(Error('Browser storage unavailable'));return;}
   const req=root.indexedDB.open('b737-unified-private-navdata-v1',1);
   req.onupgradeneeded=()=>req.result.createObjectStore('banks');
   req.onerror=()=>reject(req.error);req.onblocked=()=>reject(Error('Browser storage blocked'));
   req.onsuccess=()=>{
    const db=req.result;
    try{
     const tx=db.transaction('banks',action==='get'?'readonly':'readwrite'),store=tx.objectStore('banks');
     const op=action==='get'?store.get(CYCLE):action==='put'?store.put(value,CYCLE):store.delete(CYCLE);
     tx.oncomplete=()=>{db.close();resolve(op.result);};
     tx.onabort=tx.onerror=()=>{db.close();reject(tx.error||Error('Browser storage failed'));};
    }catch(e){db.close();reject(e);}
   };
  });
 }
 function validateLocal(data){
  if(data?.schema!=='UNIFIED_IRAN_NAVDATA_V2'||data.cycle!==CYCLE||data.training_only!==true||
     !Array.isArray(data.enroute?.airports)||data.enroute.metadata?.cycle!==CYCLE)throw Error('INVALID AIRAC 2611 FILE');
  const catalogue=createCatalog(data);
  createEnrouteLookup(data);
  for(const icao of ['OIII','OIFM','OIMM','OISS']){
   const a=catalogue.airports[icao];
   if(!a.airport.published_runways.length||['SID','STAR','APP'].some(k=>!a.kinds[k].size))throw Error('INCOMPLETE PROCEDURES '+icao);
  }
  return data;
 }
 async function setupLocal(){
  const button=doc.createElement('button');button.type='button';button.id='localNavdataOpen';button.className='toolbar-button';button.textContent='NAV DATA';
  const header=doc.querySelector('.unified-minimal-header .header-settings');
  if(header)header.append(button);else {button.style.cssText='position:fixed;bottom:12px;right:12px;z-index:2000';doc.body.append(button);}
  const dialog=doc.createElement('dialog');dialog.id='localNavdataDialog';dialog.style.cssText='max-width:min(420px,90vw);padding:20px;background:#102633;color:#e9f4f8;border:1px solid #6b9db0;border-radius:10px';
  const heading=doc.createElement('h2');heading.textContent='Private NAV DATA';
  const help=doc.createElement('p');help.textContent='Select your private Unified_Private_NAVDATA_2611.json. Stored only in this browser; never uploaded. Training reference only.';
  const info=doc.createElement('p');info.id='localNavdataStatus';info.setAttribute('role','status');
  const input=doc.createElement('input');input.type='file';input.accept='.json,application/json';input.setAttribute('aria-label','Private AIRAC JSON');input.disabled=true;
  const clear=doc.createElement('button');clear.type='button';clear.textContent='Remove local NAV DATA';clear.disabled=true;
  const close=doc.createElement('button');close.type='button';close.textContent='Close';
  dialog.append(heading,help,info,input,doc.createElement('hr'),clear,close);doc.body.append(dialog);
  button.onclick=()=>{if(localBank&&!installed){attempts=0;void connect();}if(!dialog.open)dialog.showModal();};
  close.onclick=()=>dialog.close();
  input.onchange=async()=>{
   const f=input.files?.[0];if(!f)return;
   input.disabled=true;clear.disabled=true;
   try{
    if(f.size>20*1024*1024)throw Error('FILE TOO LARGE');
    const data=validateLocal(JSON.parse(await f.text()));
    localBank=data;attempts=0;
    let saved=true;try{await database('put',data);}catch(_){saved=false;}
    await connect();
    if(installed&&!saved)status('CONNECTED · session only; browser storage unavailable');
   }catch(e){status('IMPORT FAILED: '+e.message);}
   finally{input.value='';input.disabled=installed||!!localBank;clear.disabled=!localBank;}
  };
  clear.onclick=async()=>{
   if(!root.confirm('Remove this device’s NAV DATA and reload Unified?'))return;
   try{await database('delete');localBank=null;root.location.reload();}
   catch(e){status('REMOVE FAILED: '+e.message);}
  };
  status('CHECKING LOCAL NAV DATA');
  try{const saved=await database('get');if(saved){localBank=validateLocal(saved);await connect();}else status('NAV DATA NOT INSTALLED · select private AIRAC JSON');}
  catch(e){status('NAV DATA NOT INSTALLED · select private AIRAC JSON');}
  finally{input.disabled=!!localBank;clear.disabled=!localBank;}
 }
 if(doc.readyState==='loading')doc.addEventListener('DOMContentLoaded',()=>void setupLocal(),{once:true});else void setupLocal();
 `;
 change(" if(doc.readyState==='loading')doc.addEventListener('DOMContentLoaded',()=>root.setTimeout(connect,0),{once:true});else root.setTimeout(connect,0);",ui);
 if(js.includes('root.fetch(')||!js.includes('PRIVATE_BROWSER_AIRAC_2611'))throw Error('Local NAV DATA still has a network dependency');
 new Function(js);
 bytes.set(file,Buffer.from(js));
 // The legacy workspace intentionally hides the old instructor NAV DATA
 // shortcut. Do not hide the distinct browser-local AIRAC import control.
 const workspace=COCKPIT+'desktop-bundle-c0721da98ea446b1.js';
 const script=bytes.get(workspace).toString('utf8');
 const marker="if(node===b||node.id==='flightScenarioHeader'||node.id==='inspectorToggle'||node.id==='aircraftSettingsOpen')return;";
 const updated=exact(script,marker,marker.replace("if(node===b","if(node.id==='localNavdataOpen'||node===b"));
 new Function(updated);
 bytes.set(workspace,Buffer.from(updated));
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
  if(lamps)h=exact(h,'</head>','<script>window.B737BootLampSources=Promise.resolve('+lamps.toString('utf8').replace(/</g,'\\u003c')+');</script></head>');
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
  require('./pages-startup/overlay.cjs').install({bytes});
  require('./cockpit-toolbar/overlay.cjs').install({bytes,root:ROOT,out:OUT});
  installColdDark({bytes});
  require('./ch11-cdu/overlay.cjs').install({bytes,root:ROOT});
  require('./ch11-cdu/qrh-oei-build.cjs').install({bytes,root:ROOT});
  installLocalNavdata(bytes);
  const afdsSourceProof=require('./verify-afds-release.cjs').install(ROOT,bytes);
  console.log('Verified current AFDS owners: '+JSON.stringify(afdsSourceProof));
  bytes.set(entry,Buffer.from(exact(bytes.get(entry).toString('utf8'),'</head>',"<script id=\"unified-startup-recovery-watchdog\">(function(){const boot=Date.now();let link;const timer=setInterval(()=>{const root=document.documentElement;const w=document.getElementById('unifiedWelcome');if(!w)return;if(root.dataset.unifiedWelcome==='entered'||w.dataset.stage==='setup'){if(link)link.remove();clearInterval(timer);return;}if(Date.now()-boot<12000||link)return;link=document.createElement('a');link.href='../unified/recovery.html';link.textContent='Startup stuck? Reset Unified cache';link.style.cssText='display:block;position:fixed;bottom:12px;left:12px;z-index:2147483647;padding:10px 12px;border-radius:8px;background:#203743;color:#e4f4fa;font:14px system-ui;border:1px solid #6b9db0';document.body.append(link);},1000);})();</script></head>")));
  // Give static startup requests the same content identity whether issued
  // by <link preload> or a later dynamic script element. Never alias APIs,
  // navigation, HTML, room credentials or arbitrary query-driven resources.
  const startupPaths=new Set([COCKPIT+'assembly.json',COCKPIT+'boot-trace.js']);
  const startupHtml=bytes.get(entry).toString('utf8');
  for(const match of startupHtml.matchAll(/<link\b[^>]*\brel="preload"[^>]*\bas="script"[^>]*\bhref="([^"]+)"/g)){
   const u=new URL(match[1].replaceAll('&amp;','&'),'https://static.invalid'+PROJECT+entry);
   if(u.origin==='https://static.invalid'&&u.pathname.startsWith(PROJECT))startupPaths.add(decodeURIComponent(u.pathname.slice(PROJECT.length)));
  }
  const startupHashes={};
  for(const key of startupPaths){const data=bytes.get(key);if(data)startupHashes[PROJECT+key]=crypto.createHash('sha256').update(data).digest('hex');}
  if(Object.keys(startupHashes).length<15)throw Error('Missing critical startup cache identities');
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
module.exports={standalone,localPaths,publish};
