/* B737 Classic pneumatic/air conditioning discrete trainer V6.
 * Sources: private Technical Database FCOM pages 982-984 (2.10.1-3), 988-989
 * (2.10.7-8), 1000-1001 (2.20.1-2), 1004 (2.20.5),
 * 1006-1007 (2.30.1-2), 1010 (2.30.5).
 * No pressure, temperature, valve travel or actual bus wiring physics.
 */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;if(root)root.B737PneumaticsV6=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){'use strict';
const SIDES=['L','R'];
const FAULTS=Object.freeze(['engineBleed1ValveFailed','engineBleed2ValveFailed','apuBleedValveFailed','isolationJammedOpen','isolationJammedClosed','packLValveFailed','packRValveFailed','recircFanFailed','recircFanLFailed','recircFanRFailed','cowl1StuckClosed','cowl1StuckOpen','cowl2StuckClosed','cowl2StuckOpen','wingLStuckClosed','wingLStuckOpen','wingRStuckClosed','wingRStuckOpen']);
const CONTROL_TYPES=Object.freeze({engineBleed1:['ON','OFF'],engineBleed2:['ON','OFF'],apuBleed:['ON','OFF'],isolation:['CLOSE','AUTO','OPEN'],packL:['OFF','AUTO','HIGH'],packR:['OFF','AUTO','HIGH'],recirc:['OFF','AUTO'],recircL:['OFF','AUTO'],recircR:['OFF','AUTO'],aircraftFamily:['B737-300-500','B737-400'],temperatureL:['AUTO','MANUAL'],temperatureR:['AUTO','MANUAL'],engineAntiIce1:['ON','OFF'],engineAntiIce2:['ON','OFF'],wingAntiIce:['ON','OFF']});
const INPUT_TYPES=Object.freeze({engine1FireHandle:'boolean',engine2FireHandle:'boolean',apuFireHandle:'boolean',engine1Running:'boolean',engine2Running:'boolean',apuRunning:'boolean',onGround:'boolean',flapsUp:'boolean',bleedValveControlPower:'boolean',isolationAcPower:'boolean',recircAcPower:'boolean',ductGaugeAcPower:'boolean',externalAirAvailable:'boolean',bleed1Overlimit:'boolean',bleed2Overlimit:'boolean',packLOverheat:'boolean',packROverheat:'boolean',ductLOverheat:'boolean',ductROverheat:'boolean',wingBodyLLeakDetected:'boolean',wingBodyRLeakDetected:'boolean',wingBodyTestHeld:'boolean',wingBodyLDetectorFailed:'boolean',wingBodyRDetectorFailed:'boolean',zoneContOverheat:'boolean',zoneFwdOverheat:'boolean',zoneAftOverheat:'boolean',packLPrimaryControlFailed:'boolean',packLStandbyControlFailed:'boolean',packRPrimaryControlFailed:'boolean',packRStandbyControlFailed:'boolean',contPrimaryTempControlFailed:'boolean',contStandbyTempControlFailed:'boolean',fwdTempControlFailed:'boolean',aftTempControlFailed:'boolean',cabinAltitudeFt:'number',ductLeftPsi:'numberOrNull',ductRightPsi:'numberOrNull',antiIceControlPower:'booleanOrNull'});
const SOURCES=Object.freeze({bleed:'FCOM 2.20.1-2; indexed pages 1000-1001',panel:'FCOM 2.10.2-3; indexed pages 983-984',packs:'FCOM 2.10.7-8,2.30.1-2; indexed pages 988-989,1006-1007',cooling:'FCOM 2.30.5; indexed page 1010',wingBody:'FCOM 2.20.5; indexed page 1004',cabinHorn:'FCOM 15.20 via existing WarningEngine'});
const copy=v=>JSON.parse(JSON.stringify(v));
function initial(){return {schema:'b737-pneumatics/6',seq:0,controls:{engineBleed1:'ON',engineBleed2:'ON',apuBleed:'OFF',isolation:'AUTO',packL:'AUTO',packR:'AUTO',recirc:'AUTO',recircL:'AUTO',recircR:'AUTO',aircraftFamily:'B737-300-500',temperatureL:'AUTO',temperatureR:'AUTO',engineAntiIce1:null,engineAntiIce2:null,wingAntiIce:null},inputs:{engine1FireHandle:false,engine2FireHandle:false,apuFireHandle:false,engine1Running:true,engine2Running:true,apuRunning:false,onGround:true,flapsUp:false,bleedValveControlPower:true,isolationAcPower:true,recircAcPower:true,ductGaugeAcPower:true,externalAirAvailable:false,bleed1Overlimit:false,bleed2Overlimit:false,packLOverheat:false,packROverheat:false,ductLOverheat:false,ductROverheat:false,wingBodyLLeakDetected:false,wingBodyRLeakDetected:false,wingBodyTestHeld:false,wingBodyLDetectorFailed:false,wingBodyRDetectorFailed:false,zoneContOverheat:false,zoneFwdOverheat:false,zoneAftOverheat:false,packLPrimaryControlFailed:false,packLStandbyControlFailed:false,packRPrimaryControlFailed:false,packRStandbyControlFailed:false,contPrimaryTempControlFailed:false,contStandbyTempControlFailed:false,fwdTempControlFailed:false,aftTempControlFailed:false,cabinAltitudeFt:0,ductLeftPsi:null,ductRightPsi:null,antiIceControlPower:null},faults:Object.fromEntries(FAULTS.map(f=>[f,false])),latched:{bleed1:false,bleed2:false,packL:false,packR:false,ductL:false,ductR:false,zoneCont:false,zoneFwd:false,zoneAft:false},events:[]};}
function ensure(s){if(!s||s.schema!=='b737-pneumatics/6'||!s.controls||!s.inputs||!s.latched)throw Error('Invalid pneumatic state');}
function validateInput(k,v){if(!Object.prototype.hasOwnProperty.call(INPUT_TYPES,k))throw Error('Unknown sensor '+k);const type=INPUT_TYPES[k];if(type==='boolean'&&typeof v!=='boolean')throw Error('Expected Boolean');if(type==='booleanOrNull'&&v!==null&&typeof v!=='boolean')throw Error('Expected Boolean or null');if(type==='number'&&(typeof v!=='number'||!Number.isFinite(v)))throw Error('Expected finite number');if(type==='numberOrNull'&&v!==null&&(typeof v!=='number'||!Number.isFinite(v)||v<0))throw Error('Expected nonnegative pressure or null');}
function syncTrips(n){const i=n.inputs;for(const [target,trigger] of [['bleed1','bleed1Overlimit'],['bleed2','bleed2Overlimit'],['packL','packLOverheat'],['packR','packROverheat'],['ductL','ductLOverheat'],['ductR','ductROverheat'],['zoneCont','zoneContOverheat'],['zoneFwd','zoneFwdOverheat'],['zoneAft','zoneAftOverheat']])if(i[trigger])n.latched[target]=true;}
function apply(s,command){ensure(s);if(!command||typeof command.type!=='string')throw Error('Invalid pneumatic command');if(command.type==='RESET')return initial();const n=copy(s),c=n.controls,i=n.inputs;
 switch(command.type){
 case 'CONTROL':if(!Object.prototype.hasOwnProperty.call(CONTROL_TYPES,command.key)||!CONTROL_TYPES[command.key].includes(command.value))throw Error('Invalid switch/detent');c[command.key]=command.value;break;
 case 'SENSOR':validateInput(command.key,command.value);i[command.key]=command.value;break;
 case 'FAULT':if(!FAULTS.includes(command.id)||typeof command.active!=='boolean'||command.instructor!==true)throw Error('Instructor-only fault command');n.faults[command.id]=command.active;break;
 case 'TRIP_RESET':{
   // FCOM: reset only if the initiating condition has been corrected.
   const map={bleed1:'bleed1Overlimit',bleed2:'bleed2Overlimit',packL:'packLOverheat',packR:'packROverheat',ductL:'ductLOverheat',ductR:'ductROverheat',zoneCont:'zoneContOverheat',zoneFwd:'zoneFwdOverheat',zoneAft:'zoneAftOverheat'};
   for(const [lamp,sensor] of Object.entries(map))if(!i[sensor])n.latched[lamp]=false;
   break;}
 default:throw Error('Unknown pneumatic action');
 }
 syncTrips(n);n.seq++;n.events.push({seq:n.seq,command:copy(command)});if(n.events.length>500)n.events.shift();return n;
}
function derive(s){ensure(s);const c=s.controls,i=s.inputs,f=s.faults,t=s.latched;
 const cb=(name,value=true)=>globalThis.B737UnifiedCB?.gate('air.'+name,value)??value;
 // Valve availability is an explicit instructor signal. Missing physical bus wiring is NOT inferred.
 const e1=!i.engine1FireHandle&&cb('bleedLeftControl')&&c.engineBleed1==='ON'&&i.engine1Running&&i.bleedValveControlPower&&!t.bleed1&&!f.engineBleed1ValveFailed;
 const e2=!i.engine2FireHandle&&cb('bleedRightControl')&&c.engineBleed2==='ON'&&i.engine2Running&&i.bleedValveControlPower&&!t.bleed2&&!f.engineBleed2ValveFailed;
 const apu=!i.apuFireHandle&&c.apuBleed==='ON'&&i.apuRunning&&i.bleedValveControlPower&&!f.apuBleedValveFailed;
 const bothBleedsSelected=c.engineBleed1==='ON'&&c.engineBleed2==='ON';
 const bothPacksSelected=c.packL!=='OFF'&&c.packR!=='OFF';
 let isolation=cb('bleedIsolationControl',i.isolationAcPower)?(c.isolation==='OPEN'||(c.isolation==='AUTO'&&!(bothBleedsSelected&&bothPacksSelected))):null;
 if(f.isolationJammedOpen)isolation=true;else if(f.isolationJammedClosed)isolation=false;
 // LAN B737 Classic ATA36-10 pp.24,26,28: the APU feeds the LEFT
 // manifold (its junction is left of isolation); the ground-cart connector
 // is in the RIGHT pack bay. Preserve the approved isolation actuator logic.
 function supply(side){
  const local=side==='L'?(e1||apu):(e2||i.externalAirAvailable);
  const opposite=side==='L'?(e2||i.externalAirAvailable):(e1||apu);
  if(local)return true;
  if(isolation===true)return opposite;
  if(isolation===null&&opposite)return null;
  return false;
 }
 const duct={L:{engineSource:e1,anySupply:supply('L')},R:{engineSource:e2,anySupply:supply('R')}};
 // Add thermal anti-ice to the SAME pneumatic owner. Commands are inputs only.
 // Generic discrete TRAINER: exact cowl/wing actuator power topology, ground
 // inhibit and thermal transients are not certified or modeled here.
 // A stuck valve is independent of command, CB and actuator supply.
 const antiIceChannel=(command,source,prefix,breakerIds)=>{
  const stuckClosed=f[prefix+'StuckClosed']===true,stuckOpen=f[prefix+'StuckOpen']===true;
  const cbStates=breakerIds.map(id=>globalThis.B737UnifiedCB?.available?.(id)??null);
  const controlPower=i.antiIceControlPower===true||i.antiIceControlPower===false?i.antiIceControlPower:null;
  const power=controlPower===false||cbStates.includes(false)?false:controlPower===true&&cbStates.every(v=>v===true)?true:null;
  const valveOpen=stuckClosed&&stuckOpen?null:stuckClosed?false:stuckOpen?true:
   power===true&&['ON','OFF'].includes(command)?command==='ON':null;
  const active=source===false||valveOpen===false?false:source===true&&valveOpen===true?true:null;
  const reason=stuckClosed&&stuckOpen?'CONFLICTING_FAULTS':stuckClosed?'VALVE_STUCK_CLOSED':stuckOpen?'VALVE_STUCK_OPEN':
   power===false?'CONTROL_POWER_OR_CB_UNAVAILABLE':source===false?'AIR_SOURCE_UNAVAILABLE':active===null?'FEEDBACK_UNAVAILABLE':null;
  return {valveOpen,active,airAvailable:source,controlPower:power,failed:stuckClosed||stuckOpen,reason};
 };
 const cowlSource=(running,fire)=>fire===true||running===false?false:running===true&&fire===false?true:null;
 const cowl1=antiIceChannel(c.engineAntiIce1,cowlSource(i.engine1Running,i.engine1FireHandle),'cowl1',['antiice.cowl1']);
 const cowl2=antiIceChannel(c.engineAntiIce2,cowlSource(i.engine2Running,i.engine2FireHandle),'cowl2',['antiice.cowl2']);
 const wingL=antiIceChannel(c.wingAntiIce,duct.L.anySupply,'wingL',['antiice.wingValve','antiice.engineWing1']);
 const wingR=antiIceChannel(c.wingAntiIce,duct.R.anySupply,'wingR',['antiice.wingValve','antiice.engineWing2']);
 const antiIce={schema:'B737_PNEUMATIC_TAI_TRAINING_V1',engine1:cowl1,engine2:cowl2,wing:{L:wingL,R:wingR,
  active:wingL.active!==null&&wingL.active===wingR.active?wingL.active:null},
  limitations:'DISCRETE_MODEL_GENERIC_DC_SUPPLY_NO_VERIFIED_ACTUATOR_WIRING_OR_GROUND_INHIBIT'};
 const pack={};for(const side of SIDES){const key='pack'+side,mode=c[key],overheat=t[key],available=duct[side].anySupply;const extra400Trip=c.aircraftFamily==='B737-400'&&i[key+'PrimaryControlFailed']&&i[key+'StandbyControlFailed'];const valid=cb(key)&&mode!=='OFF'&&!overheat&&!extra400Trip&&!f[key+'ValveFailed'];const operational=valid?(available===true?true:available===null?null:false):false;pack[side]={selectedMode:mode,operational,failed:f[key+'ValveFailed']===true||extra400Trip,tripOff:overheat||extra400Trip,ductOverheat:t['duct'+side],mixValveCommand:overheat||t['duct'+side]||mode==='OFF'?'FULL_COLD':'TEMP_SELECTOR',flow:'OFF'};}
 const operatingCount=SIDES.filter(x=>pack[x].operational===true).length;
 const apuOnly=apu&&!e1&&!e2;
 for(const side of SIDES){const p=pack[side];if(p.operational===false){p.flow='OFF';continue;}if(p.operational===null){p.flow='UNKNOWN_SOURCE_ROUTE';continue;}
  if(c['pack'+side]==='HIGH')p.flow=i.onGround&&apu?'APU_HIGH':'HIGH';
  else if(apuOnly)p.flow='HIGH';
  else if(operatingCount===1&&!i.onGround&&i.flapsUp)p.flow='HIGH';
  else p.flow='NORMAL';
 }
 // Legacy 300/500 single fan remains unchanged. The 400 has two independently
 // selected fans; physical AC availability is an explicit existing input.
 const singleRecircActive=cb('recirc')&&c.recirc==='AUTO'&&i.recircAcPower&&!f.recircFanFailed&&!(operatingCount===2&&(c.packL==='HIGH'||c.packR==='HIGH'));
 const recircFans={
  L:{selectedMode:c.recircL??'AUTO',running:cb('recirc')&&(c.recircL??'AUTO')==='AUTO'&&i.recircAcPower&&!f.recircFanLFailed},
  R:{selectedMode:c.recircR??'AUTO',running:cb('recirc')&&(c.recircR??'AUTO')==='AUTO'&&i.recircAcPower&&!f.recircFanRFailed}
 };
 const recircActive=c.aircraftFamily==='B737-400'?(recircFans.L.running||recircFans.R.running):singleRecircActive;
 const dualBleed=apu&&(c.engineBleed1==='ON'||(c.engineBleed2==='ON'&&isolation===true));
 // FCOM SP.2: Momentary detector test cannot latch unrelated pack or bleed trips.
 const wingBody={L:cb('overheatDetector')&&(i.wingBodyLLeakDetected||(i.wingBodyTestHeld&&!i.wingBodyLDetectorFailed)),
  R:cb('overheatDetector')&&(i.wingBodyRLeakDetected||(i.wingBodyTestHeld&&!i.wingBodyRDetectorFailed))};
 const pack400={};
 for(const side of SIDES){
  const p=i['pack'+side+'PrimaryControlFailed'],s=i['pack'+side+'StandbyControlFailed'];
  pack400[side]={immediate:t['pack'+side]||(p&&s),
   recallOnly:!t['pack'+side]&&(p!==s),valveClosed:t['pack'+side]||(p&&s)};
 }
 const zoneTemp400={
  CONT:{immediate:t.zoneCont||(i.contPrimaryTempControlFailed&&i.contStandbyTempControlFailed),
   recallOnly:!t.zoneCont&&(i.contPrimaryTempControlFailed!==i.contStandbyTempControlFailed),trimValveClosed:t.zoneCont},
  FWD:{immediate:t.zoneFwd,recallOnly:!t.zoneFwd&&i.fwdTempControlFailed,trimValveClosed:t.zoneFwd},
  AFT:{immediate:t.zoneAft,recallOnly:!t.zoneAft&&i.aftTempControlFailed,trimValveClosed:t.zoneAft}
 };
 const gauges={L:cb('ductGauge',i.ductGaugeAcPower)?i.ductLeftPsi:null,R:cb('ductGauge',i.ductGaugeAcPower)?i.ductRightPsi:null,source:'EXPLICIT_SENSOR_ONLY_PRESSURE_NOT_CALCULATED'};
 return {schema:'b737-pneumatics-derived/6',seq:s.seq,antiIce,pack400,zoneTemp400,bleed:{engine1ValveOpen:e1,engine2ValveOpen:e2,apuBleedValveOpen:apu,externalAirAttached:i.externalAirAvailable,isolationOpen:isolation,dualBleed,wingBody},duct,pack,recircFanRunning:recircActive,recircFans,recircInstallation:c.aircraftFamily,gauges,
 lamps:{dualBleed,bleedTrip1:t.bleed1,bleedTrip2:t.bleed2,packTripL:c.aircraftFamily==='B737-400'?pack400.L.immediate:t.packL,packTripR:c.aircraftFamily==='B737-400'?pack400.R.immediate:t.packR,ductOverheatL:c.aircraftFamily==='B737-400'?false:t.ductL,ductOverheatR:c.aircraftFamily==='B737-400'?false:t.ductR,wingBodyOverheatL:wingBody.L,wingBodyOverheatR:wingBody.R},
 toPressurization:{ductAirAvailable:[duct.L.anySupply,duct.R.anySupply].includes(true)?true:
   [duct.L.anySupply,duct.R.anySupply].includes(null)?null:false,packConditionedAirAvailable:operatingCount>0?true:pack.L.operational===null||pack.R.operational===null?null:false,cabinPressureCalculated:false,source:'FCOM 2.30.1 functional supply only'},
 statuses:{physicalBleedPressure:'UNKNOWN',actualTemperature:'UNKNOWN',exactAPUAndGroundSourceRouting:'LEFT_APU_RIGHT_GROUND_FUNCTIONAL_LAN_ATA36',powerBusRouting:'NOT_VERIFIED',overlimitSensorThresholds:'NOT_IN_THIS_SOURCE_VIEW',faultFailureResponse:'SYNTHETIC_TRAINER',flightOperations:'NOT_FOR_FLIGHT'},sources:SOURCES};
}
function replay(commands){let s=initial();for(const a of commands)s=apply(s,a);return s;}
return Object.freeze({SIDES,FAULTS,INPUT_TYPES,CONTROL_TYPES,SOURCES,initial,apply,derive,replay});
});
