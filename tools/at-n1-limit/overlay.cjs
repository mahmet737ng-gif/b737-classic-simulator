'use strict';

function exact(source,from,to){
 if(source.split(from).length!==2)throw Error('N1 limit release seam changed: '+from.slice(0,125));
 return source.replace(from,to);
}

function cduN1Message(reason){
 switch(reason){
 case 'ASSUMED_TEMP_OUTSIDE_ENVELOPE':
 case 'INVALID_ASSUMED_TEMP_CONFIGURATION':return 'INVALID ENTRY';
 case 'ASSUMED_TEMP_NOT_AVAILABLE':return 'NO SEL TEMP DATA';
 case 'TAKEOFF_TABLE_FOR_SELECTED_RATING_UNAVAILABLE':
 case 'FULL_RATED_N1_UNAVAILABLE':return 'NO TAKEOFF N1 DATA';
 case 'DEPARTURE_LOCATION_MISMATCH':return 'CHECK ORIGIN';
 case 'DEPARTURE_CONDITIONS_UNAVAILABLE':return 'CHECK DEPARTURE DATA';
 case 'ENGINE_INSTALLATION_REQUIRED':
 case 'ENGINE_INSTALLATION_MISMATCH':return 'CHECK AIRCRAFT CONFIG';
 case 'OUTSIDE_TABLE_DOMAIN':return 'N1 OUTSIDE TABLE';
 default:return 'N1 DATA UNAVAILABLE';
 }
}

const engine='engine/performance/performance-engine-v07.js';

function installEngine(bytes){
 let n=bytes.get(engine)?.toString();
 if(!n)throw Error('Missing takeoff performance owner');
 n=exact(n,"  const x={...takeoffContext(origin,override),mode};",[
  "  const x={...takeoffContext(origin,override),mode};",
  "  // Selecting the displayed actual temperature is zero reduction.",
  "  // No change to source applicability or chart bounds.",
  "  const zeroReduction=mode==='R-TO'&&Number.isFinite(x.oatC)&&x.assumedC===Math.round(x.oatC);",
  "  if(zeroReduction){x.mode='TO';x.assumedC=null;}"
 ].join('\n'));
 n=exact(n,"trainingOnly:true,takeoffContext:context});","trainingOnly:true,takeoffContext:context,zeroReduction});");
 n=exact(n,"  if(mode==='R-TO'&&(!Number.isFinite(x.assumedC)||x.assumedC<=x.oatC))","  if(x.mode==='R-TO'&&(!Number.isFinite(x.assumedC)||x.assumedC<=x.oatC))");
 n=exact(n,[
  "  const result=safe(()=>n1(x));",
  "  if(result.status==='TRAINING_TABLE'&&mode==='R-TO'){",
  "   const full=safe(()=>n1({...x,mode:'TO',assumedC:null}));",
  "   if(full.status!=='TRAINING_TABLE'||!Number.isFinite(full.n1Pct))return unavailable(full.reason||'FULL_RATED_N1_UNAVAILABLE',result.assumedTemperatureEnvelope);"
 ].join('\n'),[
  "  const full=x.mode==='R-TO'?safe(()=>n1({...x,mode:'TO',assumedC:null})):null;",
  "  if(full&&(full.status!=='TRAINING_TABLE'||!Number.isFinite(full.n1Pct)))return unavailable(full.reason||'FULL_RATED_N1_UNAVAILABLE');",
  "  const result=safe(()=>n1(x));",
  "  if(result.status==='TRAINING_TABLE'&&x.mode==='R-TO'){"
 ].join('\n'));
 n=exact(n,"  return {...result,contextQuality:x.contextQuality,takeoffContext:context};","  return {...result,contextQuality:x.contextQuality,takeoffContext:context,zeroReduction};");
 n=exact(n,"mode:sel===null?'TO':'R-TO',rating","mode:reduced.mode==='R-TO'?'R-TO':'TO',rating");
 n=require('../n1-source-data/performance.cjs').install(n,exact);
 new Function(n);
 bytes.set(engine,Buffer.from(n));
}

function install(bytes){
 require('../n1-source-data/overlay.cjs').install(bytes);
 installEngine(bytes);
 const app='cdu-standalone-v6/app.js',core='cdu-standalone-v6/engine/cdu-engine.js';
 let c=bytes.get(app).toString('utf8');
 c=exact(c,'function evaluateTakeoffN1(candidate=core.n1Selection(state)){',
  cduN1Message.toString()+'\nwindow.CDU_FORMAT_TAKEOFF_N1_MESSAGE=cduN1Message;\nfunction evaluateTakeoffN1(candidate=core.n1Selection(state)){');
 c=exact(c," const origin=core.readValue(state,'ORIGIN','RTE');\n return engine.takeoff",
  " const origin=core.readValue(state,'ORIGIN','RTE');\n if(embedded&&state.fmcOnGroundVerified!==false&&engine.takeoffContext(origin,override).departureMatched===false)return {status:'UNAVAILABLE',reason:'DEPARTURE_LOCATION_MISMATCH'};\n return engine.takeoff");
 c=exact(c,"state.message=['ASSUMED_TEMP_OUTSIDE_ENVELOPE','INVALID_ASSUMED_TEMP_CONFIGURATION'].includes(reason)?'INVALID ENTRY':'N1 DATA UNAVAILABLE';","state.message=cduN1Message(reason);");
 c=exact(c," if(mode==='TO'&&Number.isFinite(selected.sel))mode='R-TO';"," if(mode==='TO'&&r.mode==='R-TO')mode='R-TO';");
 c=exact(c,"estimated:state.performanceN1?.estimated===true,limits","estimated:state.performanceN1?.estimated===true,reduced:state.performanceN1?.mode==='R-TO',limits");
 c=exact(c,"if(state.fmcOnGroundVerified!==false&&x.sel!==null&&!n1){",
  "if(state.fmcOnGroundVerified!==false&&!n1&&(x.sel!==null||cduN1Message(state.performanceN1?.reason)==='NO TAKEOFF N1 DATA')){");
 new Function(c);bytes.set(app,Buffer.from(c));
 let s=bytes.get(core).toString('utf8');
 s=exact(s,"sel<=actual)return invalid();","sel<actual)return invalid();");
 s=exact(s,"if(computed?.status!=='TRAINING_TABLE'||!Number.isFinite(computed.n1Pct)){\n    if",
  "if(computed?.status!=='TRAINING_TABLE'||!Number.isFinite(computed.n1Pct)){\n    if(computed?.zeroReduction===true&&computed?.reason==='TAKEOFF_TABLE_FOR_SELECTED_RATING_UNAVAILABLE'){\n     perfStore(s,{SEL_TEMP:String(sel),OAT:oat===null?'':String(oat)});\n     return addMessage(s,'NO TAKEOFF N1 DATA');\n    }\n    if");
 s=exact(s,"(x.sel!==null&&Number.isFinite(data.takeoffN1)?(data.estimated?'SIM ':'RED '):'')",
  "(Number.isFinite(data.takeoffN1)?(data.estimated?'SIM ':data.reduced===true?'RED ':''):'')");
 s=exact(s,"model==='737-300'&&rating===22000?[20000]:",
  "model==='737-300'&&rating===22000?[20000]:s.engineInstallation?.aircraftModel==='737-500'&&rating===20000?[18500]:");
 s=exact(s,"return addMessage(s,'N1 DATA UNAVAILABLE');","return addMessage(s,globalThis.CDU_FORMAT_TAKEOFF_N1_MESSAGE?.(computed?.reason)||'N1 DATA UNAVAILABLE');");
 new Function(s);bytes.set(core,Buffer.from(s));
}

module.exports={install,installEngine,cduN1Message,engine};
