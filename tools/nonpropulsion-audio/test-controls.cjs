'use strict';
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const src=fs.readFileSync(path.join(__dirname,'../../panel-mosaic-lab/cockpit/audio-sounds-v1/bridge.js'),'utf8');
const manifest=require('../../panel-mosaic-lab/cockpit/audio-sounds-v1/manifest.json');
const html=fs.readFileSync(path.join(__dirname,'../../panel-mosaic-lab/cockpit/index.html'),'utf8');
const audioDir=path.join(__dirname,'../../panel-mosaic-lab/cockpit/audio-sounds-v1');
const playerTag='<script src="./audio-sounds-v1/player.js?v=SOUNDS-ZIP-0004" defer></script>';
const bridgeTag='<script src="./audio-sounds-v1/bridge.js?v=SOUNDS-ZIP-0004" defer></script>';
assert.ok(html.includes(playerTag),'Unified must load the non-propulsion audio player');
assert.ok(html.includes(bridgeTag),'Unified must load the physical-control audio bridge');
assert.ok(html.indexOf(playerTag)<html.indexOf(bridgeTag),'Player must load before its bridge');
assert.equal(manifest.assets.length,32,'All 32 approved sound effects must remain registered');
for(const asset of manifest.assets){
 const file=path.join(audioDir,asset.file);
 assert.ok(fs.existsSync(file),'Missing audio clip '+asset.file);
 assert.equal(fs.statSync(file).size,asset.bytes,'Wrong audio byte size: '+asset.file);
}
const clips=[],ids=new Set(manifest.assets.map(a=>a.id));
let now=1000;const evs=new Map(),de=new Map();
const add=(m,n,f)=>{if(!m.has(n))m.set(n,[]);m.get(n).push(f)};
const doc={currentScript:{src:'https://test.invalid/audio/bridge.js'},documentElement:{dataset:{}},readyState:'complete',getElementById:()=>null,querySelectorAll:()=>[],addEventListener:(n,f)=>add(de,n,f)};
const fake={prepare:async()=>true,ready:()=>true,has:id=>ids.has(id),play:(id)=>{assert(ids.has(id),id);clips.push(id);return true},loop:(id)=>{assert(ids.has(id),id);clips.push(id);return true},stop(){},stopAll(){},diagnostics:()=>({})};
let resumeAudio=null,audioContext=null;
class TestAudioContext{
 constructor(){this.state='suspended';this.listeners=new Map();audioContext=this;}
 addEventListener(name,fn){add(this.listeners,name,fn);}
 resume(){return new Promise(resolve=>{resumeAudio=()=>{this.state='running';for(const fn of this.listeners.get('statechange')||[])fn();resolve();};});}
 close(){return Promise.resolve();}
}
const w={document:doc,performance:{now:()=>now},AudioContext:TestAudioContext,B737NonPropulsionPlayerV1:{create:()=>fake},fetch:async()=>({ok:true,json:async()=>manifest}),setTimeout:()=>1,clearTimeout(){},addEventListener:(n,f)=>add(evs,n,f)};
vm.runInNewContext(src,{window:w,URL,AbortController,MutationObserver:class{observe(){}disconnect(){}},console});
const fire=(n,d)=>{now+=40;for(const f of evs.get(n)||[])f({detail:d})};
const last=(id)=>assert.equal(clips.at(-1),id);
(async()=>{assert(await w.B737NonPropulsionAudioV1.preload);
 assert.equal(audioContext.state,'suspended','Autoplay begins locked until a real pilot gesture');
 assert.equal(doc.documentElement.dataset.nonpropulsionAudio,'locked');
 for(const fn of de.get('pointerdown')||[])fn({isTrusted:true,target:{}});
 const unlock=w.B737NonPropulsionAudioV1.unlock();
 assert.equal(typeof resumeAudio,'function','Trusted gesture must request resume immediately');
 fire('b737:switch-change',{id:'pitot-a',previous:'OFF',next:'ON'});
 assert.equal(clips.length,0,'The first sound is retained while AudioContext is still resuming');
 resumeAudio();
 await unlock;
 assert.equal(audioContext.state,'running');
 assert.equal(doc.documentElement.dataset.nonpropulsionAudio,'ready');
 last('switch_on');
 for(const id of ['fuel-center-l','fuel-center-r','fuel-1-aft','fuel-1-fwd','fuel-2-fwd','fuel-2-aft']){fire('b737:switch-change',{id,previous:'OFF',next:'ON',reason:'step'});last('fuel_pump_switch')}
 for(const id of ['landing-out-l','landing-out-r','landing-in-l','landing-in-r']){fire('b737:switch-change',{id,previous:'OFF',next:'ON'});last('landing_light_switch')}
 fire('b737:switch-change',{id:'pitot-a',previous:'OFF',next:'ON'});last('switch_on');
 fire('b737:switch-change',{id:'pitot-a',previous:'ON',next:'OFF'});last('switch_off');
 let n=clips.length;fire('b737:switch-change',{id:'pitot-a',previous:'ON',next:'OFF',reason:'scenario'});assert.equal(clips.length,n);
 fire('b737:rotary-change',{id:'dc-meter',previous:'BAT',next:'TR1'});last('rotary');
 fire('b737:rotary-change',{id:'panel-brightness',previous:20,next:21});last('small_rotary');
 fire('b737:guard-changed',{id:'battery',action:'open',closed:false,value:'OFF'});last('guard_open');
 fire('b737:guard-changed',{id:'battery',action:'set',closed:false,value:'ON',previousValue:'OFF'});last('guarded_switch');
 fire('b737:guard-changed',{id:'battery',action:'close',closed:true,value:'ON'});last('guard_close');
 n=clips.length;fire('b737:guard-changed',{id:'battery',action:'close',closed:true,value:'ON'});assert.equal(clips.length,n);
 fire('b737:recessed-button',{id:'test',pressed:true,source:'recessed-hardware-v2'});last('button');
 n=clips.length;fire('b737:recessed-button',{id:'test',pressed:false,source:'recessed-hardware-v2'});assert.equal(clips.length,n);
 fire('b737:mcp-hardware-change',{id:'AT_ARM',kind:'toggle',previous:'OFF',value:'ARM'});last('at_switch');
 fire('b737:mcp-hardware-change',{id:'FD_LEFT',kind:'toggle',previous:'OFF',value:'ON'});last('fd_switch');
 fire('b737:mcp-value-change',{control:'heading',previous:100,value:101,method:'drag'});last('mcp_knob');
 fire('b737:unified-vhf-frequency',{id:'NAV1',part:'fraction',direction:1});last('radio_knob');
 for(const f of de.get('pointerdown')||[])f({isTrusted:true});
 fire('b737:irs-visual-key',{source:'OH-02',key:'ENT'});last('button');
 fire('b737:irs-upper-visual-change',{source:'wheel',type:'mode'});last('rotary');
 fire('b737:irs-upper-visual-change',{source:'wheel-inner',type:'brightness'});last('small_rotary');
 fire('b737:irs-sys-dspl-visual-change',{source:'click',system:'R'});last('switch_on');
 fire('b737:unified-efis-control',{seat:'CAPT',control:'mount',state:{mode:'MAP',dh:0,options:{wxr:false}}});
 fire('b737:unified-efis-control',{seat:'CAPT',control:'wxr',state:{mode:'MAP',dh:0,options:{wxr:true}}});last('button');
 fire('b737:unified-efis-control',{seat:'CAPT',control:'dh',state:{mode:'MAP',dh:1,options:{wxr:true}}});last('small_rotary');
 fire('b737:unified-efis-control',{seat:'CAPT',control:'mode',state:{mode:'PLAN',dh:1,options:{wxr:true}}});last('rotary');
 fire('b737:autobrake-selector-changed',{detent:'RTO',previous:'OFF',origin:'wheel'});last('rotary');
 fire('b737:crew-fire-panel-command',{type:'BELL_CUTOUT'});last('button');
 fire('b737:sixpack-lamp-test',{held:true,visualOnly:true});last('recall');
 fire('b737:asp-control',{seat:'CAPT',channel:'VHF1',kind:'volume',selected:true,volume:50});last('button');
 fire('b737:asp-control',{seat:'CAPT',channel:'VHF1',kind:'volume',selected:true,volume:51});last('small_rotary');
 const msu={closest:s=>s==='[data-msu-mini]'?{dataset:{msuMini:'L'}}:null};
 for(const f of de.get('pointerdown')||[])f({isTrusted:true,target:msu});
 fire('b737:irs-trainer-state',{units:{L:{mode:'OFF'},R:{mode:'OFF'}}});
 fire('b737:irs-trainer-state',{units:{L:{mode:'NAV'},R:{mode:'OFF'}}});last('rotary');
 n=clips.length;fire('b737:irs-trainer-state',{units:{L:{mode:'NAV'},R:{mode:'OFF'}}});assert.equal(clips.length,n);
 assert(w.B737NonPropulsionAudioV1.physicalKey('CDU_CAPT_KEY_A'));last('button');
 assert(w.B737NonPropulsionAudioV1.cb('PULL'));last('cb_pull');assert(w.B737NonPropulsionAudioV1.cb('PUSH'));last('cb_reset');
 console.log('PASS actual control routes: six fuel, four landing, switch transitions, guard edges, recessed buttons, MCP, VHF, EFIS, autobrake, fire, recall, ASP, CDU and CB; no duplicate guard or reset sound');
})().catch(e=>{console.error(e);process.exitCode=1;});
