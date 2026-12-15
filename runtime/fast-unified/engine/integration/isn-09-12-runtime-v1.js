/* ISN-09 to ISN-12 B737 Classic TRAINING runtime. Pure backend adapter.
 * FCOM system topology: 7.20.5; 7.20.7-9; 12.20.2, but fuel consumption,
 * values and dynamic flameout thresholds are simulator tuning only.
 * Never claim physical pump feeder, measured fuel pressure, or real N1 limits.
 */
(function(root,factory){'use strict';const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;if(root)root.B737ISN0912RuntimeV1=api;})(typeof globalThis!=='undefined'?globalThis:null,function(){
 'use strict';
 const SCHEMA='b737-isn-09-12/1';
 const SOURCE='TRAINING_FUEL_AND_ENGINE_MODEL';
 const IDS=['engine1','engine2'];
 const TANK=['main1','center','main2'];
 const cp=x=>JSON.parse(JSON.stringify(x));
 const round=x=>Math.round(x*1000)/1000;
 const finite=x=>typeof x==='number'&&Number.isFinite(x);
 const pumpNames=Object.freeze({main1:['fuel.main1FwdPump','fuel.main1AftPump'],
  main2:['fuel.main2FwdPump','fuel.main2AftPump'],center:['fuel.centerLeftPump','fuel.centerRightPump']});
 const approx=Object.freeze({apuFuelKgHr:110,initialFuelKg:{main1:3500,center:0,main2:3500},
  mainFuelPriority:'CENTER_BEFORE_MAIN',apuStartFuelKgHr:55,maxStepMs:1000,
   suctionPumpMotoringN2Pct:5,suctionTrainingHighAltitudeFt:10000});
 function checkedKg(x){if(!finite(x)||x<0||x>25000)throw Error('Fuel quantity must be finite kg between 0 and 25000');return x;}
 function anyPump(pumps,ids){
  const states=ids.map(id=>pumps?.[id]?.operating??null);
  if(states.includes(true))return true;
  return states.includes(null)?null:false;
 }
 class FuelNetwork{
  constructor({initialFuelKg=approx.initialFuelKg,allowSuctionTraining=true}={}){
   if(typeof allowSuctionTraining!=='boolean')throw Error('allowSuctionTraining boolean required');
   this.tanks={};for(const tank of TANK)this.tanks[tank]=checkedKg(initialFuelKg[tank]);
   this.initialFuelKg=cp(this.tanks);this.crossfeed='CLOSED';this.allowSuctionTraining=allowSuctionTraining;
   this.burnedKg={engine1:0,engine2:0,apu:0};this.events=[];
  }
  setTank(id,kg){if(!TANK.includes(id))throw Error('Unknown tank');this.tanks[id]=checkedKg(kg);}
  setCrossfeed(v){if(!['OPEN','CLOSED'].includes(v))throw Error('Crossfeed requires OPEN/CLOSED');this.crossfeed=v;}
  supply(engine,pumps,{pressureAltitudeFt=0,fuelStartLever='IDLE',fireSwitchPulled=false,
    engineDrivenPumpRotating=false,suctionPathFailed=false}={}){
   if(!IDS.includes(engine))throw Error('Unknown engine');
   if(!finite(pressureAltitudeFt))throw Error('Pressure altitude required');
   if(!['IDLE','CUTOFF'].includes(fuelStartLever))throw Error('Fuel lever required');
   if(typeof fireSwitchPulled!=='boolean')throw Error('Fire switch state required');
   if(typeof engineDrivenPumpRotating!=='boolean'||typeof suctionPathFailed!=='boolean')
    throw Error('Suction pump rotating and bypass fault require boolean');
   if(fuelStartLever==='CUTOFF'||fireSwitchPulled)return {available:false,tank:null,reason:'SHUTOFF_VALVE_CLOSED',quality:SOURCE};
   const own=engine==='engine1'?'main1':'main2',opposite=engine==='engine1'?'main2':'main1';
   // Center pumps can supply either engine. With unknown pump power prefer known
   // own-main feed; absent all known routes retains UNKNOWN rather than inventing OFF.
   const center=anyPump(pumps,pumpNames.center);
   if(this.tanks.center>0&&center===true)return {available:true,tank:'center',reason:'CENTER_PUMP_FEED',quality:SOURCE};
   const main=anyPump(pumps,pumpNames[own]);
   if(this.tanks[own]>0&&main===true)return {available:true,tank:own,reason:'OWN_MAIN_PUMP_FEED',quality:SOURCE};
   const other=anyPump(pumps,pumpNames[opposite]);
   if(this.crossfeed==='OPEN'&&this.tanks[opposite]>0&&other===true)
    return {available:true,tank:opposite,reason:'OTHER_MAIN_CROSSFEED',quality:SOURCE};
   // Classic main tank -> pump bypass check valve -> engine-driven suction.
   // Center tank has NO pump bypass suction route. Only mechanical rotating
   // engine pump makes flow possible; 5% N2 is a training threshold, NOT FCOM.
   if(this.allowSuctionTraining&&this.tanks[own]>0&&!suctionPathFailed&&engineDrivenPumpRotating){
    if(pressureAltitudeFt<=approx.suctionTrainingHighAltitudeFt)
     return {available:true,tank:own,reason:'OWN_MAIN_ENGINE_DRIVEN_SUCTION',
      quality:'FCOM_737CL_SUCTION_TOPOLOGY_TRAINING_N2_ENGAGEMENT'};
    // Altitude is not an on/off certified suction limit. Without a calibrated
    // dissolved-air model, retain UNKNOWN rather than false or guaranteed flow.
    return {available:null,tank:own,reason:'SUCTION_FEED_HIGH_ALTITUDE_RISK_UNRESOLVED',
     quality:'SUCTION_AIR_RELEASE_RISK_NOT_CALIBRATED'};
   }
   const uncertain=(this.tanks.center>0&&center===null)||(this.tanks[own]>0&&main===null)||
    (this.crossfeed==='OPEN'&&this.tanks[opposite]>0&&other===null);
   return {available:uncertain?null:false,tank:null,reason:uncertain?'PUMP_POWER_UNRESOLVED':'NO_AVAILABLE_FUEL_PATH',quality:SOURCE};
  }
  consume(engine,amountKg,tank){
   if(!['engine1','engine2','apu'].includes(engine))throw Error('Unknown consumer');
   if(!TANK.includes(tank))throw Error('Unknown source tank');
   if(!finite(amountKg)||amountKg<0)throw Error('Invalid fuel burn');
   const delivered=Math.min(this.tanks[tank],amountKg);
   // The APU is integrated at 100ms in live Unified. Rounding every tick
   // to 0.001 kg would bias its low start-flow by ~30%. Keep precise APU
   // accumulation; retain legacy engine ledger rounding for compatibility.
   this.tanks[tank]=engine==='apu'?Math.max(0,this.tanks[tank]-delivered):
    round(Math.max(0,this.tanks[tank]-delivered));
   this.burnedKg[engine]=engine==='apu'?this.burnedKg[engine]+delivered:
    round(this.burnedKg[engine]+delivered);
   if(delivered>0)this.events.push({type:'FUEL_BURN',engine,tank,kg:round(delivered)});
   if(this.events.length>100)this.events.splice(0,this.events.length-100);
   return {deliveredKg:round(delivered),shortfallKg:round(Math.max(0,amountKg-delivered))};
  }
  apuSupply(pumps={}){
   const center=anyPump(pumps,pumpNames.center),left=anyPump(pumps,pumpNames.main1);
   const right=anyPump(pumps,pumpNames.main2);
   const supply=(tank,reason)=>({available:true,tank,reason,quality:SOURCE,pressurized:reason!=='MAIN1_SUCTION'});
   // AC boost pumps feed the left manifold. Main 2 requires CROSSFEED OPEN;
   // absent AC pressure, Classic APU suction feeds from main 1 independently.
   // Optional APU DC boost-pump effectivity is not inferred or simulated.
   if(this.tanks.center>0&&center===true)return supply('center','CENTER_AC_PUMP_LEFT_MANIFOLD');
   if(this.tanks.main1>0&&left===true)return supply('main1','MAIN1_AC_PUMP');
   if(this.crossfeed==='OPEN'&&this.tanks.main2>0&&right===true)
    return supply('main2','MAIN2_AC_PUMP_CROSSFEED');
   if(this.tanks.main1>0)return supply('main1','MAIN1_SUCTION');
   const unknown=(this.tanks.center>0&&center===null)||
     (this.crossfeed==='OPEN'&&this.tanks.main2>0&&right===null);
   return {available:unknown?null:false,tank:null,reason:unknown?'APU_PUMP_POWER_UNKNOWN':'APU_NO_FUEL_PATH',
    quality:SOURCE,pressurized:false};
  }
  get(){return {schema:'b737-isn-fuel-12/1',quality:'TRAINING_QUANTITIES_AND_FUEL_FLOW',
   tanksKg:cp(this.tanks),crossfeed:this.crossfeed,burnedKg:cp(this.burnedKg),
   suctionTraining:this.allowSuctionTraining,events:cp(this.events)};}
 }
 function diagnostics(snapshot,fuelSources){
  const entries={};for(const id of IDS){
   const phase=snapshot.phase?.[id]||'UNKNOWN';
   const obs=snapshot.observations?.[id];
   const faults=[];const push=(code,priority)=>faults.push({code,priority,origin:'ISN_DISCRETE_OR_TRAINING',notFireWarning:true});
   if(obs?.rules?.advisory?.egt725Latched)push('START_EGT_725_CRITERION','WARNING');
   if(phase==='ABNORMAL_EGT')push('ABNORMAL_START_EGT','WARNING');
   if(phase==='NO_LIGHT_OFF')push('NO_LIGHT_OFF','CAUTION');
   if(phase==='HUNG_START'||phase==='N2_STALLED')push(phase,'CAUTION');
   if(phase==='EARLY_STARTER_CUTOUT')push('EARLY_STARTER_CUTOUT','CAUTION');
   if(phase==='FLAMEOUT'||phase==='FUEL_STARVATION')push(phase,'CAUTION');
   if(phase==='RUNNING'&&fuelSources?.[id]?.available===false)push('FUEL_PATH_UNAVAILABLE','CAUTION');
   entries[id]={phase,faults,status:faults.length?'ABNORMAL':'NO_IDENTIFIED_ABNORMAL',
    source:obs?.running===true?obs?.feedback?.n2Percent?.origin??null:null};
  }
  return {quality:'DISCRETE_FCOM_CRITERIA_AND_SIMULATED_FAULTS',engines:entries,
   noInferredFireBell:true,noInferredOilWarnings:true};
 }
 class Runtime{
  constructor({chain,thrustPlanner,initialFuelKg,allowSuctionTraining=true,FuelSystem=null}={}){
   if(!chain||typeof chain.get!=='function'||typeof chain.advance!=='function'||typeof chain.lever!=='function')
    throw Error('ISN training start Chain required');
   if(!thrustPlanner||typeof thrustPlanner.performance!=='function'||typeof thrustPlanner.applyToTrainingChain!=='function')
    throw Error('ISN thrust-performance planner required');
   this.chain=chain;this.planner=thrustPlanner;
   this.fuel=new FuelNetwork({initialFuelKg:initialFuelKg??approx.initialFuelKg,allowSuctionTraining});
   this.fuelSystem=FuelSystem?.Controller?new FuelSystem.Controller({fuel:this.fuel}):null;
   this.env={pressureAltitudeFt:0};this.fireSwitch={engine1:false,engine2:false};
   this.suctionPathFailed={engine1:false,engine2:false};
   this.commandLog=[];this.lastPlan=null;this.elapsedMs=0;
  }
  rawPumps(){const pack=this.chain.start?.core?.pack;return (pack?.getLive?pack.getLive():pack?.get?.())?.pumps??{};}
  pumps(){const raw=this.rawPumps();return this.fuelSystem?this.fuelSystem.effectivePumps(raw):raw;}
  apuFuelPath(){return this.fuel.apuSupply(this.pumps());}
  fuelPath(device,{fuelStartLever}={}){
   if(!IDS.includes(device))throw Error('Unknown engine');
   return this.projectFuelPath(device,fuelStartLever,this.chain.get());
  }
  // Synchronous projection for callers already holding a fresh observation.
  // Never reuse a snapshot across a command or simulation step.
  projectFuelPath(device,fuelStartLever,snap){
   if(!IDS.includes(device))throw Error('Unknown engine');
   const obs=snap.observations?.[device];
   const n2=obs?.feedback?.n2Percent?.value??null;
   // Engine-driven suction requires rotation, not AC pump power. Keeping the
   // independent 5% threshold simulated preserves IDLE-at-zero valve motion.
   const rotating=Number.isFinite(n2)&&n2>=approx.suctionPumpMotoringN2Pct&&
    ['MOTORING','AWAIT_FUEL_LEVER_IDLE','LIGHT_OFF_SEQUENCE','RUNNING'].includes(snap.phase[device]);
   return this.fuel.supply(device,this.pumps(),{pressureAltitudeFt:this.env.pressureAltitudeFt,
    fuelStartLever:fuelStartLever??obs?.feedback?.fuelStartLever?.value??'CUTOFF',
    fireSwitchPulled:this.fireSwitch[device],engineDrivenPumpRotating:rotating,
    suctionPathFailed:this.suctionPathFailed[device]});
  }
  setEnvironment({pressureAltitudeFt}){if(!finite(pressureAltitudeFt)||pressureAltitudeFt< -1000||pressureAltitudeFt>40000)throw Error('Invalid altitude');
   this.env.pressureAltitudeFt=pressureAltitudeFt;return this.get();}
  setSuctionFeedFault(device,failed){
   if(!IDS.includes(device)||typeof failed!=='boolean')throw Error('Invalid engine suction fault');
   this.suctionPathFailed[device]=failed;this.refreshFuelDelivery();
   return this.get();
  }
  setFireSwitch(device,pulled){if(!IDS.includes(device)||typeof pulled!=='boolean')throw Error('Invalid engine fire switch');
   this.fireSwitch[device]=pulled;
   if(pulled&&this.chain.get().phase[device]==='RUNNING'){
    if(typeof this.chain.fuelFlameout!=='function')throw Error('ISN fuelFlameout adapter required');
    this.chain.fuelFlameout(device,'FIRE_SWITCH_FUEL_SHUTOFF');
   }
   return this.get();}
  pumpSwitch(id,on){if(!Object.values(pumpNames).flat().includes(id)||typeof on!=='boolean')throw Error('Invalid fuel pump');
   this.chain.start.core.pack.send({type:'PUMP_SWITCH',id,value:on});return this.get();}
  enableTrainingPumpPower(){this.chain.start.core.pack.send({type:'MODE',value:'TRAINING_SURROGATE',instructor:true});return this.get();}
  fuelLever(device,position){
   if(!IDS.includes(device)||!['CUTOFF','IDLE'].includes(position))throw Error('Invalid fuel lever');
   // IDLE is a mechanical valve command, never conditioned on recommended N2.
   const supply=this.fuelPath(device,{fuelStartLever:position});
   this.chain.setFuelAvailable(device,supply.available===true);
   this.chain.lever(device,position);
   const after=this.chain.get();
   const accepted=after.observations[device].feedback.fuelStartLever.value===position;
   return {accepted,phase:after.phase[device],fuelAvailable:supply.available===true,
    ignitionAvailable:after.observations[device].rules.ignition.supplyEligible,
    reason:accepted?null:after.lastError,fuelSupplyReason:supply.reason};
  }
  refreshFuelDelivery(){
   for(const id of IDS){
    const current=this.chain.get();
    const phase=current.phase[id],lever=current.observations[id].feedback.fuelStartLever.value;
    if(!['MOTORING','AWAIT_FUEL_LEVER_IDLE'].includes(phase)&&lever!=='IDLE')continue;
    const supply=this.projectFuelPath(id,undefined,current);
    this.chain.setFuelAvailable(id,supply.available===true);
   }
  }
  planThrust(device,input,{apply=false}={}){
   if(!IDS.includes(device))throw Error('Invalid engine');
   const p=this.planner.performance(input);this.lastPlan=cp(p);
   if(apply){
    if(this.chain.get().phase[device]!=='RUNNING')throw Error('Cannot command stopped engine');
    const action=this.planner.applyToTrainingChain(this.chain,device,input);
    this.commandLog.push({event:'APPLIED_TRAINING_THRUST',device,mode:p.mode.active,commandN1:p.performance.selectedN1CommandPercent});
    return {plan:p,action};
   }
   return {plan:p,action:null};
  }
  advance(ms){if(!finite(ms)||ms<0||ms>120000)throw Error('Invalid elapsed time');
   let remaining=ms;
   while(remaining>0){const dt=Math.min(remaining,approx.maxStepMs);remaining-=dt;
    if(this.fuelSystem){const current=this.chain.get();this.fuelSystem.advance(dt,this.rawPumps(),{
     batteryPowered:current.electrical?.battery===true,onGround:current.electrical?.onGround!==false});}
    const pre=this.chain.get(),beforeApuFuel=this.apuFuelPath();
    if(['INLET_DOOR','STARTING','READY'].includes(pre.phase.apu)&&beforeApuFuel.available!==true)
     this.chain.apuFuelStarve(beforeApuFuel.reason);
    // A live engine losing its pumped fuel route must fail, never keep generating.
    for(const id of IDS)if(pre.phase[id]==='RUNNING'&&this.fuelPath(id).available===false){
     if(typeof this.chain.fuelFlameout==='function')this.chain.fuelFlameout(id);
     else throw Error('ISN-12 requires source-gated fuelFlameout adapter');
    }
    this.chain.advance(dt);this.elapsedMs+=dt;
    // Fuel switches and ignition may come on after IDLE or during motoring.
    this.refreshFuelDelivery();
    const now=this.chain.get();
    for(const id of IDS){
     if(now.phase[id]!=='RUNNING')continue;
     const fuel=this.fuelPath(id);
     if(fuel.available===false){this.chain.fuelFlameout(id);continue;}
     if(fuel.available!==true)continue; // UNKNOWN fuel path must not mutate physical observations.
     const ff=now.runningEnvelope?.engines?.[id]?.fuelFlowKgHr;
     if(!finite(ff))continue;
     const burn=this.fuel.consume(id,ff*dt/3600000,fuel.tank);
     if(burn.shortfallKg>0||this.fuel.tanks[fuel.tank]===0){this.chain.fuelFlameout(id);}
    }
    // Single physical tank ledger: APU and engines consume the same fuel.
    const path=this.apuFuelPath(),running=now.sources?.apu?.running===true,
     starting=now.phase.apu==='STARTING';
    if((running||starting)&&path.available===true){
     const rate=running?approx.apuFuelKgHr:approx.apuStartFuelKgHr;
     const burn=this.fuel.consume('apu',rate*dt/3600000,path.tank);
     if(burn.shortfallKg>0||this.fuel.tanks[path.tank]===0)
      this.chain.apuFuelStarve('APU_FUEL_EXHAUSTED');
    }
   }
   return this.get();
  }
  get(snap=this.chain.get()){
   const paths=Object.fromEntries(IDS.map(d=>[d,this.projectFuelPath(d,undefined,snap)]));
   const engines=Object.fromEntries(IDS.map(d=>[d,{phase:snap.phase[d],
    n1ActualSimPct:snap.runningEnvelope?.engines?.[d]?.n1Percent??null,
    n2Percent:snap.observations?.[d]?.feedback?.n2Percent?.value??null,
    egtC:snap.observations?.[d]?.feedback?.egtC?.value??null,
    fuelFlowKgHr:snap.observations?.[d]?.feedback?.fuelFlowKgHr?.value??null,
    fuelPath:paths[d],source:snap.sources[d]?.origin??null}]));
   return {schema:SCHEMA,quality:SOURCE,elapsedMs:this.elapsedMs,engines,apuFuelPath:this.apuFuelPath(),
    modeLimitsN1Pct:this.lastPlan?.mode?.limitTable??null,
    lastPlan:this.lastPlan?cp(this.lastPlan):null,
    fuel:{...this.fuel.get(),suctionPathFailed:cp(this.suctionPathFailed),
     system:this.fuelSystem?this.fuelSystem.get(this.rawPumps()):null},diagnostics:diagnostics(snap,paths),commands:cp(this.commandLog),
    starter:{engine1:snap.observations?.engine1?.rules?.starter??null,
     engine2:snap.observations?.engine2?.rules?.starter??null},
    issues:['SOURCE_GATED_UNKNOWN_PUMP_POWER_IS_NOT_FALSE','NOT_INSTALLED_AIRFRAME_WIRING',
     'NO_INFERRED_FIRE_WARNING','737CL_MAIN_TANK_ENGINE_DRIVEN_SUCTION_FEED_MODELED','TRAINING_ONLY_N2_AND_ALTITUDE_SUCTION_BOUNDARIES','NUMERIC_FUEL_BURN_AND_APU_FLOW_SIMULATED']};}
 }
 return Object.freeze({SCHEMA,SOURCE,approx,FuelNetwork,diagnostics,Runtime});
});