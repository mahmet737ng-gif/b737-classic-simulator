'use strict';
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const read=p=>fs.readFileSync(path.join(process.argv[2]||'web-dist',p),'utf8');
const release=read('engine/config/desktop-bundle-0934f674ee3ca2e3.js'),catalog=read('engine/config/cdu-ident-installation-v1.js');
const cockpit=p=>read('panel-mosaic-lab/cockpit/'+p);
const packedBridge=cockpit('desktop-bundle-df37b59c14eedab3.js'),receiver=cockpit('cdu-ident-profile-receiver-v1.js'),selector=cockpit('aircraft-variant-sync-v1.js');
function moduleBody(s,start){const i=s.indexOf(start),j=s.indexOf('\n}catch(error)',i);assert.ok(i>=0&&j>i);return s.slice(i,j);}
function run(ctx,source){ctx.window=ctx;vm.runInNewContext(source,ctx,{timeout:1000});}
const root={URLSearchParams,console};run(root,moduleBody(release,'/* B737 Classic selectable'));run(root,catalog);
const P=root.B737AircraftProfileV1,key=P.STORAGE_KEY;
const initial={...P.DEFAULTS,aircraftFamily:'B737-400',aircraftModel:'737-400',engineVariant:'CFM56-3B2'};
const map=new Map([[key,JSON.stringify(initial)]]),storage={getItem:k=>map.get(k)||null,setItem:(k,v)=>map.set(k,v)};
const store=P.createStore({storage});root.B737AircraftProfileStore=store;
const kids={},parents={},frames={},events={},origin='https://test.invalid';
const elements={flightAircraftVariant:{},flightEngineRating:{replaceChildren(){}}};
root.location={origin};root.addEventListener=(name,cb)=>parents[name]=cb;
root.document={getElementById:id=>frames[id]||elements[id],querySelectorAll:()=>[],addEventListener:(k,cb,capture)=>{if(!capture)events[k]=cb;}};
root.Option=function(){};
for(const seat of ['CAPT','FO']){
 const listeners={},child={console,URLSearchParams,location:{origin,search:'?seat='+seat},state:{preflightEvidence:{unchanged:true}},update(){},addEventListener:(name,cb)=>listeners[name]=cb};
 child.parent={postMessage:msg=>parents.message?.({origin,source:child,data:msg})};
 child.postMessage=msg=>listeners.message?.({origin,source:child.parent,data:msg});
 frames['cduFrame'+seat]={contentWindow:child};kids[seat]=child;run(child,catalog);run(child,receiver);
}
run(root,moduleBody(packedBridge,'/* Source-of-truth: Unified Aircraft Settings'));run(root,selector);
const pick=(id,value)=>events.change({target:{id,value}});
function check(model,rating,reg){for(const c of Object.values(kids)){
 assert.equal(c.state.preflightEvidence.MODEL.value,model);assert.equal(c.state.preflightEvidence.ENG_RATING.value,rating);assert.equal(c.state.engineInstallation.registration,reg);
}}
check('737-400','22K','EP-AOA');
pick('flightAircraftVariant','737-300W');pick('flightEngineRating','CFM56-3B3');check('737-300W','20K','EP-FSV');
assert.equal(elements.flightAircraftVariant.value,'737-300W');assert.equal(elements.flightEngineRating.value,'CFM56-3B3');
assert.equal(P.createStore({storage}).get().aircraftModel,'737-300W');
for(const c of Object.values(kids)){c.state={preflightEvidence:{unchanged:true}};c.update();}
check('737-300W','20K','EP-FSV');
pick('flightEngineRating','CFM56-3B2');check('737-300W','22K','EP-FSV');
pick('flightAircraftVariant','737-500W');check('737-500W','18.5K','EP-FSG');
assert.throws(()=>store.set({engineVariant:'CFM56-3C1'}));check('737-500W','18.5K','EP-FSG');
assert.equal(P.createStore().get().engineVariant,'CFM56-3B3');
console.log('PASS persisted 400 → Welcome selector → 300W/20K on both CDU receivers; reset and rating changes.');
