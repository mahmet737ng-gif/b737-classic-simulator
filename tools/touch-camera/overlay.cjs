'use strict';
// Patch only the camera modules in GitHub Pages' separately pinned release.
// Leave other pinned behavior and the protected panel artwork untouched.
const fs=require('node:fs'),path=require('node:path');
const CAMERA='DESKTOP-CAMERA-0002',prefix='panel-mosaic-lab/cockpit/';
function install({bytes,root,release}){
 const movedBundles=[];
 const read=name=>fs.readFileSync(path.join(root,prefix,name),'utf8').trim();
 const write=(f,s)=>bytes.set(f,Buffer.from(s));
 const get=f=>{
  if(!bytes.has(f))throw Error('Missing touch camera asset '+f);
  return bytes.get(f).toString('utf8');
 };
 const module=(name,edit)=>{
  const marker=new RegExp(String.raw`^/\* [^\n]*?/${name.replaceAll('.','\\.')}\?[^\n]* \*/\ntry\{\n`,'m');
  const files=[...bytes.keys()].filter(f=>f.startsWith(prefix+'desktop-bundle-')&&marker.test(get(f)));
  if(files.length!==1)throw Error('Expected one pinned touch camera module: '+name);
  const f=files[0],s=get(f),m=s.match(marker),start=m.index+m[0].length;
  const end=s.indexOf('\n\n}catch(error){queueMicrotask(()=>{throw error});}',start);
  if(end<0)throw Error('Unclosed pinned touch camera module: '+name);
  write(f,s.slice(0,start)+edit(s.slice(start,end)) + s.slice(end));
  movedBundles.push(f.slice(prefix.length));
 };
 const replaceSpan=(app,source,start,end)=>{
  const a=app.indexOf(start),b=app.indexOf(end,a);
  const c=source.indexOf(start),d=source.indexOf(end,c);
  if([a,b,c,d].some(i=>i<0))throw Error('Missing pinned camera marker '+start);
  return app.slice(0,a)+source.slice(c,d)+app.slice(b);
 };
 module('app.js',app=>{
  const source=read('app.js');
  for(const [start,end] of [
   [' const wheelController=', ' const panGuard='],
   [' let wheelZoom=null,',' function focus('],
   ["  if(d.kind==='wheel-pan')", ' function updateCduStatus('],
   ["  if(d.kind==='wheel-pan')","  updateCduStatus();"],
   [" vp.addEventListener('wheel',",' async function start()']
  ]){
   if(start==="  if(d.kind==='wheel-pan')"&&end==="  updateCduStatus();"){
    const anchor=" window.addEventListener('message',e=>{const d=e.data,c=";
    const a=app.indexOf(anchor),b=source.indexOf(anchor);
    if(a<0||b<0)throw Error('Missing CDU camera handler');
    app=app.slice(0,a)+replaceSpan(app.slice(a),source.slice(b),start,end);
   }else app=replaceSpan(app,source,start,end);
  }
  return app.replace('photoInput=PHOTO-INPUT-0001&ledev','photoInput=PHOTO-INPUT-0001&camera=0002&ledev');
 });
 for(const name of ['unified-pinch-v1.js','overhead-pinch-bridge-v1.js','overhead-bridge.js'])module(name,()=>read(name));
 const cdu=prefix+'cdu-bridge.js',bridge=get(cdu);
 const wheelMarker="kind:'zoom',delta:e.deltaY,";
 if(bridge.split(wheelMarker).length!==2)throw Error('Missing pinned CDU wheel handler');
 write(cdu,bridge.replace(wheelMarker,wheelMarker+'deltaMode:e.deltaMode,'));
 for(const name of ['wheel-pan-model-v1.js','pan-stability-v1.js'])write(prefix+name,read(name));
 // The pinned runtime APU display uses the same getter. Carry over just
 // its snapshot-copy path, leaving start timing and all model logic pinned.
 const apuPath='engine/integration/isn-apu-start-chain-v1.js';
 const apu=get(apuPath),apuSource=fs.readFileSync(path.join(root,apuPath),'utf8');
 const cloneAnchor=' // The fault is a classroom curve.';
 const cloneStart=apuSource.indexOf(' // Copy the hot, JSON-shaped');
 const cloneEnd=apuSource.indexOf(cloneAnchor);
 const getterStart='  get(){const engine=this.start.getLive()';
 const before=apu.indexOf(getterStart),after=apu.indexOf('\n  }',before);
 if(cloneStart<0||cloneEnd<=cloneStart||apu.split(cloneAnchor).length!==2||before<0||after<0)throw Error('Missing pinned instrument snapshot markers');
 const apuGetter=apu.slice(before,after).replaceAll('copy(', 'copySnapshot(').replace('faultStatus:copySnapshot(faultStatus)', 'faultStatus');
 write(apuPath,(apu.slice(0,before)+apuGetter+apu.slice(after)).replace(cloneAnchor,()=>apuSource.slice(cloneStart,cloneEnd)+cloneAnchor));
 const isnPath=prefix+'isn-cockpit.js',isn=get(isnPath),loaderMarker='    script.onload=resolve;';
 if(!release||isn.split(loaderMarker).length!==2)throw Error('Missing pinned instrument loader marker');
 write(isnPath,isn.replace(loaderMarker,()=>("    if(global==='B737ISNAPUStartChainV1')script.src+='&camera="+CAMERA+"&ghRelease="+release.slice(0,12)+"';\n"+loaderMarker)));
 write(prefix+'performance-loader.js',read('performance-loader.js'));
 for(const name of ['index.html','overhead-stage.html','cdu-stage.html']){
  const f=prefix+name;
  let s=get(f).replace('photoInput=PHOTO-INPUT-0001&ledev','photoInput=PHOTO-INPUT-0001&camera=0002&ledev');
  s=s.replace(/((?:src|href)="[^"]*(?:desktop-bundle-[a-f0-9]+|performance-loader|cdu-bridge)\.js)([^"]*)"/g,(match,base,query)=>{
   if(!base.endsWith('performance-loader.js')&&!base.endsWith('cdu-bridge.js')&&!movedBundles.some(name=>base.endsWith(name)))return match;
   return base+query+(query?'&amp;':'?')+'camera='+CAMERA+'"';
  });
  if(name==='index.html'){
   const appTag=/<script\s+src="\.\/desktop-bundle-a7262b13b5fc72a5\.js[^"]*"[^>]*><\/script>/;
   if(!appTag.test(s))throw Error('Missing pinned camera app entry script');
   s=s.replace(/(isn-apu-start-chain-v1\.js\?[^"]*)"/g,(_,url)=>url.replace('ELEC-LIVE-0001','V1-ENGINE-FAILURE-0001')+'&amp;camera='+CAMERA+'"');
   s=s.replace(/(src="\.\/isn-cockpit\.js\?[^"]*)"/,'$1&amp;camera='+CAMERA+'"');
   s=s.replace(appTag,tag=>['wheel-pan-model-v1.js','pan-stability-v1.js']
    .map(file=>'<script src="./'+file+'?v='+CAMERA+'" defer></script>').join('')+tag);
  }
  write(f,s);
 }
}
module.exports={install};
