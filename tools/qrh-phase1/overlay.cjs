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
 const data=attachFaultDesign(api.validate(JSON.parse(fs.readFileSync(source,'utf8'))),
   fs.readFileSync(path.join(dir,'fault-design.txt'),'utf8'));
 api.validate(data);
 let n=0;
 for(const [name,b] of bytes){
  if(!name.startsWith(prefix)||!name.endsWith('.js'))continue;
  const s=b.toString();if(!s.includes('applyCruise:state=>apply(state,{cruise:true})'))continue;
  const out=setCruiseContext(s);new Function(out);bytes.set(name,Buffer.from(out));n++;
 }
 if(!n)throw Error('Pinned powered preset runtime missing');
 const bridge=prefix+'cdu-bridge.js',bridgeAnchor=' // A CDU reset clears its screen/input;';
 const port=fs.readFileSync(path.join(dir,'cdu-port.inc'),'utf8');
 const bridgeIn=bytes.get(bridge)?.toString();
 if(bridgeIn?.split(bridgeAnchor).length!==2)throw Error('Captain CDU training input seam missing');
 const bridgeOut=bridgeIn.replace(bridgeAnchor,()=>port+bridgeAnchor);
 new Function(bridgeOut);bytes.set(bridge,Buffer.from(bridgeOut));
 const stage=prefix+'cdu-stage.html',stageIn=bytes.get(stage)?.toString();
 const portRev=crypto.createHash('sha256').update(bridgeOut).digest('hex').slice(0,16);
 const cduScript=/(cdu-bridge\.js\?[^"]+)\"/g;
 if(!stageIn||Array.from(stageIn.matchAll(cduScript)).length!==1)throw Error('Captain CDU training script mount missing');
 bytes.set(stage,Buffer.from(stageIn.replace(cduScript,(_,u)=>u+'&amp;qrhRev='+portRev+'"')));
 const welcome=prefix+'unified-welcome-v1.js',welcomeIn=bytes.get(welcome)?.toString();
 if(!welcomeIn)throw Error('Unified welcome scenarios owner missing');
 const welcomeOut=patchWelcomeTrainer(welcomeIn);new Function(welcomeOut);bytes.set(welcome,Buffer.from(welcomeOut));
 const briefBytes=Buffer.from(JSON.stringify(data));
 const rev=crypto.createHash('sha256').update(briefBytes).digest('hex').slice(0,16);
 const moduleBytes=Buffer.from(['fault-pneumatic.js','fault-fuel.js','fault-electrical.js','fault-pressure.js','briefing.js','briefing-route.js','runtime.js']
  .map(f=>fs.readFileSync(path.join(dir,f),'utf8')).join('\n;\n'));
 new Function(moduleBytes.toString());
 const runtimeRev=crypto.createHash('sha256').update(moduleBytes).digest('hex').slice(0,16);
 const css=fs.readFileSync(path.join(dir,'styles.css'),'utf8');
 if(/<\/style/i.test(css))throw Error('Unsafe QRH style mount');
 bytes.set(entry,Buffer.from(html.replace('</head>',`<style id="qrhPhase1Style">${css}</style><script defer data-qrh-phase1="${rev}" src="./qrh-phase1-runtime.js?rev=${runtimeRev}"></script></head>`)));
 bytes.set(runtime,moduleBytes);
 bytes.set(catalog,briefBytes);
 return {caseCount:data.cases.length,n};
}
function attachFaultDesign(data,table){
 const rows=new Map();
 for(const line of table.split(/\r?\n/)){
  if(!line||line.startsWith('#'))continue;
  const [key,kind,source,upstream,downstream,...extra]=line.split('|'),id='qrh06-'+key;
  if(rows.has(id)||!['FAULT','BRANCH','CONDITION','CONFIGURATION','PROCEDURE'].includes(kind)||
    !source||!upstream||!downstream||extra.length)throw Error('Invalid QRH fault design '+id);
  rows.set(id,{kind,source,upstream,downstream});
 }
 if(rows.size!==data.cases.length)throw Error('QRH fault designs and case count differ');
 return {...data,faultDesignVersion:1,cases:data.cases.map(c=>{
  const failure=rows.get(c.id);if(!failure)throw Error('Missing component design: '+c.id);
  return {...c,failure};
 })};
}
function patchWelcomeTrainer(source){
 const previous="trainerButton.dataset.procedureOpen='';";
 const oldAria="trainerButton.setAttribute('aria-controls','procedureTrainerDialog');";
 const current="trainerButton.id='unifiedWelcomeQrhTrainer';trainerButton.addEventListener('click',()=>win.dispatchEvent(new Event('b737:qrh-welcome-open')));";
 if(source.includes(previous)){
  if(source.split(previous).length!==2||source.split(oldAria).length!==2)throw Error('Ambiguous welcome QRH launcher');
  return source.replace(previous,current).replace(oldAria,"trainerButton.setAttribute('aria-controls','qrhPhase1Dialog');");
 }
 const marker="    by('unifiedWelcomeSetup').append(scenarios);";
 if(source.split(marker).length!==2)throw Error('Unique welcome Scenarios section missing');
 return source.replace(marker,marker+"\n    const trainerButton=doc.createElement('button');trainerButton.type='button';trainerButton.textContent='OPEN QRH PROCEDURE TRAINER';"+current+"trainerButton.setAttribute('aria-haspopup','dialog');trainerButton.setAttribute('aria-controls','qrhPhase1Dialog');trainerButton.style.cssText='width:100%;margin:10px 0 0;';scenarios.append(trainerButton);");
}
module.exports={install,setCruiseContext,attachFaultDesign,patchWelcomeTrainer,entry,runtime,catalog};
