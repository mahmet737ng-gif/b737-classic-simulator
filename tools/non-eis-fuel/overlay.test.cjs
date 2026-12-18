'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const assert=require('node:assert/strict'),test=require('node:test');
const o=require('./overlay.cjs');
const p=process.env.CONVENTIONAL_FUEL_FIXTURES;
test('existing owner inputs: short press, one-second reset, cancel, used/rate and EIS independently',{skip:!p},()=>{
 const resources=new Map([o.sheet,'panel-mosaic-lab/cockpit/desktop-bundle-b64986c0c0babb42.js',
 'panel-mosaic-lab/cockpit/fuel-used-physical-ch7-v1.js'].map(k=>[k,fs.readFileSync(path.join(p,path.basename(k)))]));
 assert.equal(o.install(resources),2);
 const js=resources.get('panel-mosaic-lab/cockpit/fuel-used-physical-ch7-v1.js');
 const css=resources.get(o.sheet).toString();assert.ok(css.includes(o.asset));
 const node=(s={})=>({...s,style:s.style||{},children:[],dataset:{},events:{},setAttribute(){},
  setPointerCapture(){},getBoundingClientRect:()=>({left:0,top:0,width:40,height:40}),
  addEventListener(k,f){(this.events[k]??=[]).push(f);},
  appendChild(x){this.children.push(x);x.parentNode=this;},
  emit(k,event={}){for(const f of this.events[k]||[])f({pointerType:'mouse',button:0,pointerId:1,clientX:20,clientY:20,preventDefault(){},stopPropagation(){},...event});}});
 const root=node(),piece=node({style:{left:'10px',top:'10px',width:'100px',height:'100px'}});
 root.querySelector=()=>piece;
 const doc=node({readyState:'complete',documentElement:{dataset:{engineIndication:'CONVENTIONAL'}},
  querySelector:()=>root,createElement:()=>node()});
 let time=0,id=0,mode='RATE';const tasks=new Map(),commands=[];
 const win=node({document:doc,performance:{now:()=>time},console,clearTimeout:i=>tasks.delete(i),
  setTimeout:(f,ms)=>{tasks.set(++id,{f,at:time+ms});return id;},
  B737EngineIndicationModeV1:{layout:()=>({x:10,y:10,w:120,h:100,version:'real geometry',matrix:[1,0,0,1,0,0]})},
  B737EnginePhotoControlRegistrationV1:{apply:()=>({asset:'existing-eis-photo'})},
  B737UnifiedEngineIndicationsV2:{command:c=>{commands.push(c.type);if(c.value)mode=c.value;return {};} }});
 const advance=(ms)=>{time+=ms;for(const [id,t] of tasks)if(t.at<=time){tasks.delete(id);t.f();}};
 vm.runInNewContext(js.toString(),{window:win});
 const panel=root.children[0],control=panel.children[1].children[0];
 assert.equal(panel.dataset.mode,'CONVENTIONAL');assert.equal(panel.style.width,'120px');
 const count=()=>commands.filter(v=>v==='RESET_FUEL_USED').length;
 control.emit('pointerdown',{clientY:20});assert.equal(control.dataset.position,'RATE');control.emit('pointerup');
 control.emit('pointerdown',{clientY:38});assert.equal(mode,'USED');assert.equal(control.dataset.position,'USED');
 control.emit('pointerup');assert.equal(mode,'RATE');
 control.emit('pointerdown',{clientY:1});advance(999);control.emit('pointerup');advance(5);assert.equal(count(),0);
 control.emit('pointerdown',{clientY:1});advance(1000);assert.equal(count(),1);advance(2000);assert.equal(count(),1);
 control.emit('pointerup');assert.equal(mode,'RATE');
 control.emit('pointerdown',{clientY:1});control.emit('pointercancel');advance(1500);assert.equal(count(),1);
 control.emit('pointerdown',{clientY:1});control.emit('pointermove',{clientX:-1,clientY:1});advance(1500);
 assert.equal(count(),1);assert.equal(control.dataset.position,'RATE');
 control.emit('pointerdown',{clientY:1});control.emit('pointermove',{clientY:-1});advance(1500);
 assert.equal(count(),1);assert.equal(control.dataset.position,'RATE');
 control.emit('pointerdown',{clientY:1});control.emit('pointermove',{clientY:34});advance(1500);
 assert.equal(count(),1);assert.equal(control.dataset.position,'USED');
 doc.documentElement.dataset.engineIndication='EIS';win.emit('b737:engine-indication-view');assert.equal(mode,'RATE');
 assert.equal(control.dataset.position,'RATE');assert.equal(panel.children[0].children.length,2);
 panel.children[0].children[0].emit('click');assert.equal(mode,'USED');panel.children[0].children[1].emit('click');assert.equal(count(),2);
});
