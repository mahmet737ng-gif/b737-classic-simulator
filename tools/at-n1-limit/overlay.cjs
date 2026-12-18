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
 case 'DEPARTURE_LOCATION_MISMATCH':return 'CHECK ORIGIN';
 case 'DEPARTURE_CONDITIONS_UNAVAILABLE':return 'CHECK DEPARTURE DATA';
 case 'ENGINE_INSTALLATION_REQUIRED':
 case 'ENGINE_INSTALLATION_MISMATCH':return 'CHECK AIRCRAFT CONFIG';
 case 'OUTSIDE_TABLE_DOMAIN':return 'N1 OUTSIDE TABLE';
 default:return 'N1 DATA UNAVAILABLE';
 }
}

function install(bytes){
 const app='cdu-standalone-v6/app.js',core='cdu-standalone-v6/engine/cdu-engine.js';
 let c=bytes.get(app).toString('utf8');
 c=exact(c,'function evaluateTakeoffN1(candidate=core.n1Selection(state)){',
  cduN1Message.toString()+'\nwindow.CDU_FORMAT_TAKEOFF_N1_MESSAGE=cduN1Message;\nfunction evaluateTakeoffN1(candidate=core.n1Selection(state)){');
 c=exact(c," const origin=core.readValue(state,'ORIGIN','RTE');\n return engine.takeoff",
  " const origin=core.readValue(state,'ORIGIN','RTE');\n if(embedded&&state.fmcOnGroundVerified!==false&&engine.takeoffContext(origin,override).departureMatched===false)return {status:'UNAVAILABLE',reason:'DEPARTURE_LOCATION_MISMATCH'};\n return engine.takeoff");
 c=exact(c,"state.message=['ASSUMED_TEMP_OUTSIDE_ENVELOPE','INVALID_ASSUMED_TEMP_CONFIGURATION'].includes(reason)?'INVALID ENTRY':'N1 DATA UNAVAILABLE';","state.message=cduN1Message(reason);");
 bytes.set(app,Buffer.from(c));
 const s=bytes.get(core).toString('utf8');
 bytes.set(core,Buffer.from(exact(s,"return addMessage(s,'N1 DATA UNAVAILABLE');","return addMessage(s,globalThis.CDU_FORMAT_TAKEOFF_N1_MESSAGE?.(computed?.reason)||'N1 DATA UNAVAILABLE');")));
}

module.exports={install,cduN1Message};
