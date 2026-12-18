'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'../..'),prefix='panel-mosaic-lab/cockpit/';
const file=path.join(root,prefix,'throttle-levers.js');
const read=f=>fs.readFileSync(f,'utf8');
class Element extends EventTarget{
 constructor(){super();this.style={};this.dataset={};this.children=[];this.attrs={};this.classes=new Set();
  this.classList={toggle:(name,on)=>on?this.classes.add(name):this.classes.delete(name)};
 }
 setAttribute(k,v){this.attrs[k]=v;}
 append(...nodes){this.children.push(...nodes);}
 cloneNode(){const img=new Image();img.src=this.src;return img;}
 click(){if(!this.disabled)this.dispatchEvent(new Event('click',{cancelable:true}));}
}
class Image extends Element{async decode(){}}
class CustomEvent extends Event{constructor(name,opts){super(name,opts);this.detail=opts.detail;}}
test('same idle photos and continuous thrust; independent reverse visuals and TO/GA',async()=>{
 const plate=new Element(),native=new Element(),doc=new Element(),win=new Element();
 native.querySelector=()=>plate;
 doc.querySelector=selector=>selector.startsWith('#region-pedestal')?native:null;
 doc.createElement=()=>new Element();
 win.document=doc;
 vm.runInNewContext(read(file),{window:win,CustomEvent,Image,queueMicrotask,setTimeout:()=>0});
 await new Promise(setImmediate);
 assert.equal(win.B737ThrottlePositions.mounted(),true);
 const layer=plate.children[0];
 const parts=cls=>layer.children.filter(e=>e.className===cls);
 const pose=parts('throttle-state-sprite'),rev=parts('throttle-reverse-push'),raised=parts('throttle-reverse-piece');
 assert.equal(pose.length,2);
 const stems=parts('throttle-reverse-stem');
 assert.equal(stems.length,2);
 assert.ok([...raised,...stems].every(x=>x.hidden));
 const initialX=rev[0].style.left,initialY=parseFloat(rev[0].style.top);
 assert.ok(raised.every(x=>/^translateY\(-/.test(x.style.transform)));
 assert.ok(stems.every(x=>x.style.transform==='scaleY(1.69)'));
 const seen=[],toga=[];
 doc.addEventListener('b737:throttle-position',e=>seen.push(e.detail));
 win.addEventListener('b737:toga-request',e=>toga.push(e.detail));
 rev[0].click();assert.equal(raised[0].hidden,false);assert.equal(raised[1].hidden,true);
 assert.equal(stems[0].hidden,false);assert.equal(stems[1].hidden,true);
 assert.equal(rev[0].style.left,initialX);assert.ok(parseFloat(rev[0].style.top)<initialY);
 rev[1].click();assert.equal(raised[1].hidden,false);
 rev[1].click();assert.equal(raised[1].hidden,true);assert.equal(raised[0].hidden,false);
 assert.equal(seen.length,0);
 const start=pose[0].style.top;
 for(const n of [10.5,25,50,73.2,100]){
  win.B737ThrottlePositions.set(1,n);
  assert.equal(win.B737ThrottlePositions.get(1),n);
  assert.notEqual(pose[0].style.top,start);
  assert.equal(pose[0].src,'../assets/throttle-levers/engine-1-idle.png');
  assert.equal(pose[1].src,'../assets/throttle-levers/engine-2-idle.png');
  assert.equal(raised[0].hidden,true);assert.equal(stems[0].hidden,true);
  rev[0].click();assert.equal(raised[0].hidden,true);
 }
 assert.deepEqual(seen.map(x=>x.percent),[10.5,25,50,73.2,100]);
 win.B737ThrottlePositions.set(1,0);assert.equal(pose[0].style.top,start);
 rev[0].click();assert.equal(raised[0].hidden,false);
 for(const btn of parts('throttle-toga-push'))btn.click();
 assert.deepEqual(toga.map(x=>x.engine),[1,2]);
});
test('Pages swaps only the throttle IIFE, appends the style and lowers the welcome minimum',()=>{
 const overlay=require('./overlay.cjs');
 const bytes=new Map([
  [prefix+overlay.bundle,Buffer.from('before();\n'+read(file)+'\nafter();')],
  [prefix+overlay.cssName,Buffer.from('before {}\n/* END throttle-levers.css */\nafter {}')],
  [prefix+overlay.welcome,Buffer.from("imagesReady(quadrant, '.throttle-state-sprite', 10)")],
 ]);
 overlay.install({bytes,root});
 const js=String(bytes.get(prefix+overlay.bundle));
 assert.match(js,/^before\(\);[\s\S]*after\(\);$/);
 assert.match(String(bytes.get(prefix+overlay.cssName)),/before[\s\S]*\.throttle-reverse-piece[\s\S]*after/);
 assert.equal(String(bytes.get(prefix+overlay.welcome)),"imagesReady(quadrant, '.throttle-state-sprite', 2)");
 for(const n of [1,2]){
  const png='panel-mosaic-lab/assets/throttle-levers/engine-'+n+'-idle.png';
  assert.deepEqual(bytes.get(png),fs.readFileSync(path.join(root,png)));
 }
});
