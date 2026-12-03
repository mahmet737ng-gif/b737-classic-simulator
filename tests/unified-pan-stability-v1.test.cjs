'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const Pan=require('../panel-mosaic-lab/cockpit/pan-stability-v1.js');
const root=path.resolve(__dirname,'..');
const cockpit=path.join(root,'panel-mosaic-lab/cockpit');
const file=name=>fs.readFileSync(path.join(cockpit,name),'utf8');
test('gesture step ignores coordinate-space teleports and accepts normal hand motion',()=>{
 const vp={clientWidth:1400,clientHeight:760};
 assert.deepEqual(Pan.step({x:300,y:400},{x:320,y:385},vp),{accepted:true,dx:20,dy:-15});
 assert.equal(Pan.step({x:320,y:385},{x:15000,y:-7300},vp).accepted,false);
 assert.equal(Pan.step({x:15000,y:-7300},{x:15006,y:-7296},vp).accepted,true,
  'Move after bad packet uses new previous coordinate instead of recursing into a jump');
 assert.equal(Pan.step({x:0,y:0},{x:0,y:1000},vp).accepted,false);
 assert.equal(Pan.step({x:0,y:0},{x:NaN,y:10},vp).accepted,false);
});
test('incremental movement clamps in both axes without exposing invalid scroll coordinates',()=>{
 const vp={scrollLeft:40,scrollTop:100,scrollWidth:4100,scrollHeight:3200,clientWidth:1000,clientHeight:600};
 assert.equal(Pan.boundedPan(vp,-60,-15),true);
 assert.deepEqual([vp.scrollLeft,vp.scrollTop],[100,115]);
 Pan.boundedPan(vp,-9000,-9000);
 assert.deepEqual([vp.scrollLeft,vp.scrollTop],[3100,2600]);
 Pan.boundedPan(vp,10000,10000);
 assert.deepEqual([vp.scrollLeft,vp.scrollTop],[0,0]);
 assert.equal(Pan.boundedPan(vp,Infinity,10),false);
 assert.deepEqual([vp.scrollLeft,vp.scrollTop],[0,0]);
});
test('active visual-first user zoom + pan is restored exactly at hydration',()=>{
 const canvas={width:4400,height:8100},vp={clientWidth:1410,clientHeight:762};
 const save={interacted:true,zoom:.55,left:680,top:1270,focused:'main'};
 const restored=Pan.handoff(save,canvas,vp);
 assert.equal(restored.zoom,.55);
 assert.equal(restored.left,680);
 assert.equal(restored.top,1270);
 assert.equal(restored.sceneLeft,0);
 assert.equal(restored.sceneTop,0);
 assert.equal(restored.focused,'main');
 const sourceBefore=(save.left+vp.clientWidth/2)/save.zoom;
 const sourceAfter=(restored.left+vp.clientWidth/2-restored.sceneLeft)/restored.zoom;
 assert.equal(sourceAfter,sourceBefore,'source pixel under center must not jump');
});
test('handoff is inapplicable if the user did not navigate early',()=>{
 assert.equal(Pan.handoff({interacted:false,zoom:.2}, {width:4400,height:8100},{clientWidth:1400,clientHeight:700}),null);
 assert.equal(Pan.handoff({interacted:true,zoom:NaN}, {width:4400,height:8100},{clientWidth:1400,clientHeight:700}),null);
});
test('small canvas remains centered while handed-off scroll is in range',()=>{
 const h=Pan.handoff({interacted:true,zoom:.1,left:800,top:900},
  {width:4400,height:1200},{clientWidth:1400,clientHeight:700});
 assert.equal(h.left,0);
 assert.equal(h.top,0);
 assert.equal(h.sceneLeft,480);
 assert.equal(h.sceneTop,290);
});
test('startup adopts existing early pan instead of resetting focus; all scripted pan requires guarded movement',()=>{
 const app=file('app.js'),first=file('visual-first-shell-v1.js'),html=file('index.html'),style=file('style.css');
 assert.match(first,/B737VisualFirstShellV1\.snapshot=\(\)=>/);
 assert.match(first,/if\(win\.B737VisualFirstShellV1\.adopted\|\|interacted\)return/);
 assert.match(app,/const visualHandoff=panGuard\?\.handoff/);
 assert.ok(app.indexOf('const visualHandoff=panGuard?.handoff')<app.indexOf('  mount();'));
 assert.match(app,/if\(visualHandoff\)[\s\S]*?else focus\(window\.B737VisualFirstShellV1/);
 assert.match(app,/queueDesktopPan\(d\.screenX,d\.screenY\)/);
 assert.match(app,/queueDesktopPan\(e\.clientX,e\.clientY\)/);
 assert.match(app,/panGuard\?\.step\(.*point,c\)/,'desktop pan uses cached geometry');
 assert.match(app,/vp\.scrollTo\(left,top\)/,'one write for both scroll axes');
 assert.match(app,/finishWheelZoom\(\);wheelController\?\.cancel\(\);endParentDrag\(\);/);
 assert.match(html,/pan-stability-v1\.js\?v=PAN-STABLE-0004/);
 assert.ok(html.indexOf('pan-stability-v1.js')<html.indexOf('app.js?'));
 assert.match(style,/#viewport,#sizer,#scene\{overflow-anchor:none;scroll-behavior:auto\}/);
});
test('resize anchor adjustment keeps same source pixel at viewport center',()=>{
 const currentZoom=.7,oldW=1400,oldH=800,newW=1100,newH=600;
 const scrollX=1200,scrollY=1500;
 const preservedLeft=scrollX+(oldW-newW)/2;
 const preservedTop=scrollY+(oldH-newH)/2;
 const oldCenterX=(scrollX+oldW/2)/currentZoom;
 const oldCenterY=(scrollY+oldH/2)/currentZoom;
 const newCenterX=(preservedLeft+newW/2)/currentZoom;
 const newCenterY=(preservedTop+newH/2)/currentZoom;
 assert.equal(newCenterX,oldCenterX);assert.equal(newCenterY,oldCenterY);
 assert.match(file('app.js'),/oldWidth-vp\.clientWidth/);
 assert.match(file('app.js'),/oldHeight-vp\.clientHeight/);
});

test('touch transport batches swipes, preserves taps, and ignores iframe transform feedback',()=>{
 const vm=require('node:vm');
 const handlers={},windowHandlers={},frames=new Map(),calls=[];
 let id=0,frameReads=0;
 const source={},viewport={style:{},addEventListener:(type,fn)=>handlers[type]=fn,
  getBoundingClientRect:()=>({left:0,top:50})};
 const oh={contentWindow:source,clientWidth:1000,clientHeight:1000,
  getBoundingClientRect(){frameReads++;return {left:20,top:100,width:500,height:500};}};
 const adapter={};
 for(const fn of ['beginPan','movePan','endPan','begin','move','end']){
  adapter[fn]=(...a)=>{calls.push([fn,...a]);return {}};
 }
 const window={B737UnifiedPinchAdapterV1:adapter,addEventListener:(t,fn)=>windowHandlers[t]=fn};
 vm.runInNewContext(file('unified-pinch-v1.js'),{
  window,document:{getElementById:name=>name==='viewport'?viewport:oh},
  location:{origin:'https://test.invalid'},requestAnimationFrame:fn=>{frames.set(++id,fn);return id;},
  cancelAnimationFrame:n=>frames.delete(n)
 });
 const step=()=>{const f=[...frames.values()];frames.clear();for(const fn of f)fn();};
 const touch=(x,y,n=1)=>({identifier:n,clientX:x,clientY:y});
 const dispatch=(type,touches,changedTouches=[],isControl=false)=>{
  const e={type,touches,changedTouches,target:{closest:()=>isControl},cancelable:true,
   preventDefault(){this.prevented=true;},stopImmediatePropagation(){}};
  handlers[type](e);return e;
 };
 dispatch('touchstart',[touch(10,10)],[],true);
 assert.equal(dispatch('touchend',[],[touch(10,10)]).prevented,undefined);
 assert.equal(calls.length,0);
 dispatch('touchstart',[touch(150,200)]);
 for(let i=1;i<=100;i++)dispatch('touchmove',[touch(150-i,200-i)]);
 assert.equal(calls.length,0);
 assert.equal(frames.size,1);
 step();
 assert.deepEqual(calls.map(x=>x[0]),['beginPan','movePan']);
 assert.deepEqual(calls[1].slice(2),[-100,-100]);
 dispatch('touchend',[],[touch(48,98)]);
 assert.deepEqual(calls[2].slice(2),[-102,-102]);
 assert.equal(calls[3][0],'endPan');
 calls.length=0;
 const send=(kind,p,origin='https://test.invalid')=>windowHandlers.message({origin,source,data:{type:'b737:cockpit-overhead',kind,...p}});
 send('pinch-start',{x:120,y:100,distance:100,screenX:80,screenY:150,screenDistance:50},'https://else.invalid');
 assert.equal(calls.length,0);
 send('pinch-start',{x:120,y:100,distance:100,screenX:80,screenY:150,screenDistance:50});
 assert.deepEqual(calls[0],['begin',50,80,100]);
 for(let i=1;i<=100;i++)send('pinch-move',{screenX:80+i,screenY:150,screenDistance:80});
 step();
 assert.deepEqual(calls[1].slice(2),[80,180,100]);
 assert.equal(frameReads,1);
 send('pinch-end',{});
 assert.equal(calls[2][0],'end');
 assert.equal(calls.length,3);
});

test('pinch with a third finger or reversed touch order keeps the original pair',()=>{
 const vm=require('node:vm'),handlers={},samples=[],frames=[];
 const vp={style:{},getBoundingClientRect:()=>({left:10,top:20}),addEventListener:(t,f)=>handlers[t]=f};
 const window={addEventListener(){},B737UnifiedPinchAdapterV1:{
  begin(...v){samples.push(v);return {}},move(_, ...v){samples.push(v)},end(){samples.push('end')}
 }};
 vm.runInNewContext(file('unified-pinch-v1.js'),{window,document:{getElementById:()=>vp},
  requestAnimationFrame:f=>frames.push(f),cancelAnimationFrame(){}});
 const t=(identifier,clientX,clientY)=>({identifier,clientX,clientY});
 const send=(type,touches,changedTouches=[])=>handlers[type]({type,touches,changedTouches,target:{closest:()=>false},
  cancelable:true,preventDefault(){},stopImmediatePropagation(){}});
 send('touchstart',[t(1,50,100),t(2,150,100)]);
 send('touchstart',[t(3,940,920),t(1,50,100),t(2,150,100)]);
 send('touchmove',[t(2,160,110),t(3,200,600),t(1,40,110)]);
 frames.shift()();
 send('touchend',[t(2,160,110),t(3,200,600)],[t(1,30,110)]);
 assert.deepEqual(samples,[[100,90,80],[120,90,90],[130,85,90],'end']);
});
