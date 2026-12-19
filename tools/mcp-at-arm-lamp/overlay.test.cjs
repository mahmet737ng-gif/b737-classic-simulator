'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const assert=require('node:assert/strict');
const {test}=require('node:test');
const install=require('./overlay.cjs');
const root=path.resolve(__dirname,'../..');
const name='panel-mosaic-lab/cockpit/mcp-at-arm-lamp-v1.js',src=fs.readFileSync(path.join(root,name),'utf8');

test('install is additive to the pinned entry and leaves artwork bytes untouched',()=>{
 const entry='panel-mosaic-lab/cockpit/index.html',art='panel-mosaic-lab/assets/locked/2026-10-23/B737_MCP_Blank_Panel.png';
 const html='<!doctype html><head><title>Cockpit</title></head><body></body>';
 const artwork=Buffer.from('unchanged binary sample');
 const bytes=new Map([[entry,Buffer.from(html)],[art,artwork]]);
 install.install(bytes,root);
 assert.equal(bytes.get(entry).toString().replace('<script src="./mcp-at-arm-lamp-v1.js?v=MCP-AT-ARM-1" defer></script>',''),html);
 assert.equal(bytes.get(name).toString(),src);
 assert.equal(bytes.get(art),artwork);
 assert.throws(()=>install.install(bytes,root),/duplicated/);
});

test('both deck MCP projections keep the lamp at the photo aperture and follow only powered, authoritative ARM',()=>{
 const node=(type,attrs={})=>({type,attrs,children:[],style:{},isConnected:true,
  setAttribute(k,v){this.attrs[k]=v},getAttribute(k){return this.attrs[k]},append(...n){this.children.push(...n);}});
 const eve=new Map();
 const normal=node('svg',{viewBox:'0 0 2172 433'});
 const conventional=node('svg',{viewBox:'0 0 2172 433'});
 const unsupported=node('svg',{viewBox:'0 0 1337 250'});
 let observed,visible=[normal,unsupported];
 const w={addEventListener:(k,fn)=>eve.set(k,fn),B737McpAFDSBridgeV1:{getOutput:()=>observed}};
 const document={readyState:'complete',querySelectorAll:()=>visible,createElementNS:(_,tag)=>node(tag)};
 vm.runInNewContext(src,{window:w,document});
 const publish=(power,arm,armLamp,thrust,extra={})=>{
  observed={schema:'B737_MCP_AFDS_OUTPUT_V1',power,controls:{atArm:arm},lamps:{AT_ARM:armLamp},modes:{thrust},...extra};
  eve.get('b737:mcp-afds-state')({detail:observed});
 };
 const lamp=normal.children[0];
 assert.equal(unsupported.children.length,0);
 assert.equal(lamp.attrs['data-on'],'false');
 assert.equal(lamp.style.display,'none');
 assert.equal(lamp.attrs['pointer-events'],'none');
 assert.deepEqual(['cx','cy','r'].map(k=>lamp.children[1].attrs[k]),['416.5','124','16.5']);
 publish(false,true,true,'ARM');assert.equal(lamp.style.display,'none');
 publish(true,true,true,null);assert.equal(lamp.attrs['data-on'],'true');
 publish(true,true,true,'SPEED');assert.equal(lamp.attrs['data-on'],'true');
 publish(true,true,true,'N1');assert.equal(lamp.attrs['data-on'],'true');
 publish(true,false,true,'SPEED');assert.equal(lamp.style.display,'none');
 publish(true,true,false,'ARM');assert.equal(lamp.style.display,'none');
 publish(true,true,true,'ARM',{schema:'fake'});assert.equal(lamp.style.display,'none');
 normal.isConnected=false;visible=[conventional];
 publish(true,true,true,'ARM');
 eve.get('b737:cockpit-mounted')();
 assert.equal(conventional.children.length,1);
 assert.equal(conventional.children[0].attrs['data-on'],'true');
 publish(null,true,true,'ARM');assert.equal(conventional.children[0].style.display,'none');
});
