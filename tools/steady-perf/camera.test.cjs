'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const test=require('node:test');
const assert=require('node:assert/strict');
const source=fs.readFileSync(path.join(__dirname,'../../panel-mosaic-lab/cockpit/app.js'),'utf8');
test('mouse panning paints the camera while moving and commits native viewport scroll once',()=>{
 const first=source.indexOf(' let panPaintFrame=0,'),last=source.indexOf(" vp.addEventListener('pointerdown'",first);
 assert.ok(first>0&&last>first);
 const calls=[],transforms=[],queue=new Map();let id=0;
 const vp={scrollLeft:400,scrollTop:300,clientWidth:500,clientHeight:400,scrollWidth:1450,scrollHeight:1200,scrollTo:(x,y)=>calls.push([x,y])};
 const host={vp,scene:{style:{left:'1px',top:'1px'}},zoom:1,window:{B737ImageLoader:{setTouchCameraActive(){}}},
  model:{clamp:(v,a,b)=>Math.max(a,Math.min(v,b))},panGuard:{step:(p,q)=>({accepted:true,dx:q.x-p.x,dy:q.y-p.y})},
  paintTouchCamera:(origin,zoom,p)=>transforms.push([p.left,p.top]),settleTouchCamera(){},
  requestAnimationFrame:fn=>{queue.set(++id,fn);return id;},cancelAnimationFrame:n=>queue.delete(n)};
 vm.runInNewContext('let drag={lastX:800,lastY:800};\n'+source.slice(first,last)+';this.move=queueDesktopPan;this.finish=finishDesktopPan;',host);
 for(let i=1;i<=60;i++){
  host.move(800-i,800-i);
  for(const [k,f] of queue){queue.delete(k);f(i*16.7);}
 }
 assert.equal(transforms.length,60);
 assert.deepEqual(calls,[]);
 assert.deepEqual(transforms.at(-1),[460,360]);
 host.move(-1000,-1000);
 host.finish();
 assert.deepEqual(calls,[[950,800]]);
 assert.equal(queue.size,0);
 assert.equal(host.scene.style.transform,'scale(1)');
});
