'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const prefix='panel-mosaic-lab/cockpit/';
const entry=prefix+'index.html';
const runtime=prefix+'qrh-phase1-runtime.js',catalog=prefix+'qrh-phase1-catalog.json';
const api=require('./runtime.js');
function setCruiseContext(s){
 const a='function apply(state,{cruise=false}={}){';
 const b='a.applyGroundPreset({speedKt:cruise?279:160,';
 const c='altitudeFt:cruise?30000:10000,atArm:powered}';
 const d='applyCruise:state=>apply(state,{cruise:true})';
 const e='const r=a.applyGroundPreset(';
 if(!s.includes(a)||!s.includes(e)||!s.includes(b)||!s.includes(c)||!s.includes(d))throw Error('Missing pinned powered preset training seam');
 return s.replace(a,'function apply(state,{cruise=false,qrhPhase1=false,verticalSpeedFpm=0,targetAltitudeFt=null}={}){')
  .replace(b,'a.applyGroundPreset({speedKt:cruise?(qrhPhase1?Math.round(state.iasKt):279):160,')
  .replace(c,'altitudeFt:cruise?(qrhPhase1?Math.round(targetAltitudeFt??state.altitudeFt):30000):10000,atArm:powered}')
  .replace(d,'applyCruise:(state,options)=>apply(state,{cruise:true,qrhPhase1:options?.qrhPhase1===true,verticalSpeedFpm:options?.verticalSpeedFpm??0,targetAltitudeFt:options?.targetAltitudeFt??null})')
  .replace("  if(cruise){for(const [id,key,value]","  if(cruise&&qrhPhase1&&verticalSpeedFpm!==0){\n   if(a.getOutput().modes?.lateral!=='HDG_SEL')a.press('HDG_SEL');\n   if(a.getOutput().modes?.vertical!=='VS')a.press('VS');\n   const rate=Math.round(verticalSpeedFpm/50)*50;\n   if(a.getOutput().values?.verticalSpeed!==rate)a.applyCrewControl?.('mcpValue','verticalSpeed',rate);\n   if(a.getOutput().modes?.autopilot!=='CMD_A')a.press('CMD_A');\n   if(a.getOutput().modes?.thrust!=='SPEED')a.press('SPEED');\n   const out=a.getOutput(),m=out.modes;\n   return m?.lateral==='HDG_SEL'&&m?.vertical==='VS'&&m?.autopilot==='CMD_A'&&m?.thrust==='SPEED'&&out.values?.verticalSpeed===rate;\n  }\n  if(cruise){for(const [id,key,value]");
}
function install({bytes,root}){
 const html=bytes.get(entry)?.toString();
 if(!html?.includes('id="flightScenarioDialog"')||!html.includes('</head>')||html.includes('qrh-phase1-runtime.js'))throw Error('Missing unique Unified trainer mount');
 const dir=path.join(root,'tools','qrh-phase1');
 const source=process.env.QRH_PHASE1_CATALOG||path.join(dir,'catalog.json');
 const data=api.validate(JSON.parse(fs.readFileSync(source,'utf8')));
 let n=0;
 for(const [name,b] of bytes){
  if(!name.startsWith(prefix)||!name.endsWith('.js'))continue;
  const s=b.toString();if(!s.includes('applyCruise:state=>apply(state,{cruise:true})'))continue;
  const out=setCruiseContext(s);new Function(out);bytes.set(name,Buffer.from(out));n++;
 }
 if(!n)throw Error('Pinned powered preset runtime missing');
 const briefBytes=Buffer.from(JSON.stringify(data));
 const rev=crypto.createHash('sha256').update(briefBytes).digest('hex').slice(0,16);
 const moduleBytes=fs.readFileSync(path.join(dir,'runtime.js'));
 const runtimeRev=crypto.createHash('sha256').update(moduleBytes).digest('hex').slice(0,16);
 const css=fs.readFileSync(path.join(dir,'styles.css'),'utf8');
 if(/<\/style/i.test(css))throw Error('Unsafe QRH style mount');
 bytes.set(entry,Buffer.from(html.replace('</head>',`<style id="qrhPhase1Style">${css}</style><script defer data-qrh-phase1="${rev}" src="./qrh-phase1-runtime.js?rev=${runtimeRev}"></script></head>`)));
 bytes.set(runtime,moduleBytes);
 bytes.set(catalog,briefBytes);
 return {caseCount:data.cases.length,n};
}
module.exports={install,setCruiseContext,entry,runtime,catalog};
