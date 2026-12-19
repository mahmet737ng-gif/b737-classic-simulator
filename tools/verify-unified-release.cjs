'use strict';
// A Pages deployment reports success before every CDN edge necessarily serves
// the new runtime. Verify the served bytes, not just the deployment API.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const ROOT=path.join(__dirname,'..','web-dist');
const MANIFEST='panel-mosaic-lab/cockpit/release-proof.json';
const ENTRY='panel-mosaic-lab/cockpit/index.html';
const ALIAS='panel-mosaic-lab/unified/index.html';
const peers=['peer-authority-v4.js','peer-room-v4.js','peer-cockpit-v4.js','vendor/qrcode-generator-2.0.4.js','vendor/peerjs-1.5.5.min.js','peer-mqtt-signal-v4.js','vendor/mqtt-5.10.4.min.js'].map(x=>'panel-mosaic-lab/cockpit/'+x);
const bundles=[
 'panel-mosaic-lab/cockpit/desktop-bundle-e4da0a11b25f3c4b.js',
 'engine/afds/desktop-bundle-041e2850eaa0172a.js',
 'engine/instruments/desktop-bundle-1bebb492be3f2ce6.js',
 'engine/instruments/desktop-bundle-3c2a43159f0a9d87.js',
 'engine/systems/desktop-bundle-1c26f618d23f066a.js'
];
const cpcsBundles=[
 'engine/config/desktop-bundle-0934f674ee3ca2e3.js',
 'panel-mosaic-lab/cockpit/desktop-bundle-df37b59c14eedab3.js',
 'panel-mosaic-lab/cockpit/desktop-bundle-1891e53d326736e6.js'
];
const COLD='panel-mosaic-lab/cockpit/cold-dark-release.json';
function coldAssets(raw){
 const data=JSON.parse(raw.toString('utf8'));
 if(data.version!=='CDK-20261215-02'||data.installed?.length!==7||
    !data.installed.every(x=>Number.isInteger(x.owners)&&x.owners>0)||
    !Array.isArray(data.files)||data.files.length===0||
    data.files.some(p=>typeof p!=='string'||p.includes('..')||! /^(?:engine|panel-mosaic-lab)\/[a-zA-Z0-9._/-]+\.js$/.test(p)))
  throw Error('Missing or invalid cold-dark runtime overlay');
 return [COLD,...data.files];
}
const digest=b=>crypto.createHash('sha256').update(b).digest('hex');
function stamp(sha,root=ROOT){
 if(!/^[a-f0-9]{40}$/.test(sha||''))throw Error('Missing exact checkout commit SHA');
 const read=p=>fs.readFileSync(path.join(root,p));
 const html=read(ENTRY).toString('utf8');
 const alias=read(ALIAS).toString('utf8');
 if(!alias.includes('../cockpit/'))throw Error('Unified alias does not open the verified cockpit');
 const assets=[ENTRY,ALIAS];
 for(const p of bundles){
  const basename=path.basename(p);
  if(!html.includes(basename+'?flight=PERF-AFDS-INSTR-20261215'))throw Error('Missing current overlay reference: '+p);
  assets.push(p);
 }
 if(!html.includes('peerBuild:"'+sha+'"')||!html.includes('P2P_ROOM_V4'))throw Error('Incorrect P2P protocol release');
 if(!html.includes('name="unified-cold-dark-fix" content="CDK-20261215-02"'))throw Error('Missing cold-dark build marker');
 assets.push(...peers,...cpcsBundles);
 assets.push(...coldAssets(read(COLD)).filter(p=>!assets.includes(p)));
 const proof={schema:'UNIFIED_RELEASE_PROOF_V1',mainCommit:sha,assets:assets.map(p=>({path:p,sha256:digest(read(p))}))};
 fs.writeFileSync(path.join(root,MANIFEST),JSON.stringify(proof,null,2)+'\n');
 require('./android-offline/manifest.cjs').make(root,sha);
 console.log('Stamped '+sha+' and '+assets.length+' final deployed files');return proof;
}
async function verify(url,sha,expectedManifestHash,fetcher=globalThis.fetch){
 if(!/^[a-f0-9]{40}$/.test(sha||'')||!/^\w{64}$/.test(expectedManifestHash||''))throw Error('Invalid expected release identity');
 const base=new URL(url.endsWith('/')?url:url+'/');
 if(base.protocol!=='https:')throw Error('HTTPS required');
 async function read(p){
  const u=new URL(p,base);u.searchParams.set('verify',sha);
  const res=await fetcher(u,{cache:'no-store',headers:{'Cache-Control':'no-cache'},signal:AbortSignal.timeout(20000)});
  if(!res.ok)throw Error('HTTP '+res.status+' '+p);
  return Buffer.from(await res.arrayBuffer());
 }
 const raw=await read(MANIFEST);
 if(digest(raw)!==expectedManifestHash)throw Error('CDN is not serving the exact built release manifest');
 const proof=JSON.parse(raw.toString('utf8'));
 if(proof.schema!=='UNIFIED_RELEASE_PROOF_V1'||proof.mainCommit!==sha)throw Error('Wrong release commit');
 const expected=[ENTRY,ALIAS,...bundles,...peers,...cpcsBundles];
 expected.push(...coldAssets(await read(COLD)).filter(p=>!expected.includes(p)));
 if(JSON.stringify(proof.assets?.map(a=>a.path))!==JSON.stringify(expected))throw Error('Invalid asset list');
 for(const a of proof.assets){
  if(digest(await read(a.path))!==a.sha256)throw Error('Published byte mismatch '+a.path);
  console.log('Verified live '+a.path+' '+a.sha256);
 }
 console.log('LIVE_UNIFIED_VERIFIED '+sha);return true;
}
async function main(){
 const [mode,...args]=process.argv.slice(2);
 if(mode==='stamp')return stamp(args[0]);
 if(mode==='verify')return verify(...args);
 throw Error('Expected stamp or verify');
}
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1;});
module.exports={stamp,verify,digest};
