'use strict';
// Patch only the camera modules in GitHub Pages' separately pinned release.
// Leave other pinned behavior and the protected panel artwork untouched.
const fs=require('node:fs'),path=require('node:path');
const CAMERA='TOUCH-CAMERA-0001',prefix='panel-mosaic-lab/cockpit/';
function install({bytes,root}){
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
 module('app.js',app=>{
  const source=read('app.js'),oldStart=app.indexOf(' // Responsive two-finger zoom adapter');
  const oldEnd=app.indexOf(' function focus(',oldStart);
  const newStart=source.indexOf(' // TOUCH-CAMERA-0001:'),newEnd=source.indexOf(' function focus(',newStart);
  if([oldStart,oldEnd,newStart,newEnd].some(i=>i<0))throw Error('Touch adapter marker mismatch');
  const markerStart=' function captureWheelAnchor(',markerEnd=' function queueWheelZoom(';
  const oldWheel=app.indexOf(markerStart),oldWheelEnd=app.indexOf(markerEnd);
  const newWheel=source.indexOf(markerStart),newWheelEnd=source.indexOf(markerEnd);
  if([oldWheel,oldWheelEnd,newWheel,newWheelEnd].some(i=>i<0))throw Error('Wheel preview marker mismatch');
  return (app.slice(0,oldWheel)+source.slice(newWheel,newWheelEnd)+app.slice(oldWheelEnd,oldStart)+
   source.slice(newStart,newEnd)+app.slice(oldEnd))
   .replace('photoInput=PHOTO-INPUT-0001&ledev','photoInput=PHOTO-INPUT-0001&camera=0001&ledev');
 });
 for(const name of ['unified-pinch-v1.js','overhead-pinch-bridge-v1.js','overhead-bridge.js'])module(name,()=>read(name));
 write(prefix+'performance-loader.js',read('performance-loader.js'));
 for(const name of ['index.html','overhead-stage.html','cdu-stage.html']){
  const f=prefix+name;
  let s=get(f).replace('photoInput=PHOTO-INPUT-0001&ledev','photoInput=PHOTO-INPUT-0001&camera=0001&ledev');
  s=s.replace(/((?:src|href)="[^"]*(?:desktop-bundle-[a-f0-9]+|performance-loader)\.js)([^"]*)"/g,(match,base,query)=>{
   if(!base.endsWith('performance-loader.js')&&!movedBundles.some(name=>base.endsWith(name)))return match;
   return base+query+(query?'&amp;':'?')+'camera='+CAMERA+'"';
  });
  write(f,s);
 }
}
module.exports={install};
