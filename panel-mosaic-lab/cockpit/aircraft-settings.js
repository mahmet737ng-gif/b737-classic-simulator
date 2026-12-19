(function() {
  'use strict';
  const api = window.B737AircraftProfileV1;
  if (!api) throw Error('Aircraft profile registry is not loaded');
  const byId = id => document.getElementById(id);
  const settings = byId('aircraftSettingsDialog');
  const pressureDialog = byId('selectedPressurizationDialog');
  const pressureFrame = byId('selectedPressureFrame');
  const form = byId('aircraftSettingsForm');
  let storage = null;
  try { storage = window.localStorage; } catch (_) { /* browser storage may be restricted */ }
  const store = api.createStore({storage, emitter: window});
  const airfieldModel=window.B737GroundAirfieldElevationV1;
  if(!airfieldModel)throw Error('Ground airfield elevation registry not loaded');
  const airfieldStoreKey='b737.pressurization.trainer-airfield.v1';
  let storedGround=null;
  try{storedGround=JSON.parse(storage?.getItem(airfieldStoreKey)||'null');}catch(_){}
  function initialGround(){
    try {
      if(storedGround&&storedGround.icao&&storedGround.fieldElevationFt!=null)
        return airfieldModel.resolve(storedGround.icao,storedGround.fieldElevationFt);
    } catch(_){}
    // Visible TRAINING SCENARIO, not an assertion about simulator position.
    return airfieldModel.resolve('OIII');
  }
  let groundSelection=initialGround();
  // Cold-dark policy can obtain the same selected ground baseline.
  window.B737GroundAirfieldContext=()=>{
    const physical=pressureSessions.get(selectedPressure())?.physical();
    const onGround=pressureEnvironment.onGround;
    const equalized=onGround&&(!physical||Math.abs(physical.differentialPsid)<0.05);
    return Object.freeze({
      fieldElevationFt:groundSelection.fieldElevationFt,
      cabinAltitudeFt:physical?.cabinAltitudeFt??null,
      cabinEqualized:equalized,
      cabinPressureStable:equalized&&Math.abs(physical?.cabinRateFtMin||0)<1,
      groundAirportIcao:groundSelection.icao
    });
  };
  let activeSession = null;
  const pressureSessions = new Map();
  window.B737AircraftProfileStore = store;
  function selectedPressure(){return store.resolve().pressurization.id;}
  function getPressureSession(system){
    if(!['DCPCS','CPCS'].includes(system))throw Error('Unsupported pressurization system');
    if(!pressureSessions.has(system)){
      pressureSessions.set(system,api.createPressurizationSession(
        {...store.get(),pressurization:system},window,
        {fieldElevationFt:groundSelection.fieldElevationFt,livePower:system==='CPCS'}));
    }
    return pressureSessions.get(system);
  }
  // One authoritative engine state per installation. Swapping installation
  // does not mix CPCS controls, lamp output or memory with DCPCS.
  const cpcsGroundInitialized=new WeakSet();
  function syncCpcs(session){
    const electrical=window.B737UnifiedBusConsumerLiveV1;
    // The welcome/AGS transaction can temporarily energize buses while
    // building a preset. That is not an operational CPCS power episode.
    const booting=document.documentElement.dataset.unifiedWelcome==='active';
    // The scenario owns the initial altitude. During Welcome the cabin and
    // runway may still belong to different airports. Establish an equalized
    // physical starting boundary BEFORE any validated AUTO controller power,
    // preserving actual controller faults and the selector.
    if(!booting&&!cpcsGroundInitialized.has(session)){
      if(pressureEnvironment.onGround&&!session.snapshot().autoCbEverAvailable){
        const flight=window.B737UnifiedFlightScenarioV1?.getState?.();
        const field=Number.isFinite(flight?.altitudeFt)&&flight.airborne===false?flight.altitudeFt:pressureEnvironment.aircraftAltitudeFt;
        session.initializeCpcsGround(field);
        if(Number.isFinite(field)){
          pressureEnvironment.aircraftAltitudeFt=field;
          if(altitudeBox)altitudeBox.value=String(Math.round(field));
        }
      }
      cpcsGroundInitialized.add(session);
    }
    const feeds=window.B737CPCSV5.samplePower(booting?null:electrical?.getSnapshot?.(),window.B737UnifiedCB);
    if(JSON.stringify(session.snapshot().power)!==JSON.stringify(feeds))
      session.dispatch({type:'POWER_SAMPLE',feeds});
    const fault=window.B737UnifiedAdvancedInstructorV1?.getStatus?.()?.air?.autoFail===true||
      (window.B737UnifiedInstructorNonNormalV1?.getState?.()?.active?.air||[]).includes('autoFail');
    if(session.snapshot().faults.autoControllerFailed!==fault)
      session.dispatch({type:'FAULT',id:'autoControllerFailed',active:fault,instructor:true});
  }
  // Snapshot event is emitted AFTER electrical and circuit distribution
  // project the same profile. Never arm on a raw CB notification.
  window.addEventListener('b737:bus-consumer-snapshot',()=>publishPressureState());
  window.addEventListener('b737:cb-state-change',()=>{if(selectedPressure()==='DCPCS')publishPressureState();});
  for(const event of ['b737:advanced-failures-changed','b737:instructor-failure-change'])
    window.addEventListener(event,()=>{if(selectedPressure()==='CPCS')publishPressureState();});
  function publishPressureState(system=selectedPressure()){
    if(system!==selectedPressure())return;
    const session=getPressureSession(system);
    if(system==='CPCS')syncCpcs(session);
    const output=session.read(),state=session.snapshot();
    const target=byId('overheadFrame')?.contentWindow;
    if(target)target.postMessage({
      type:'b737:cockpit-command',action:'pressurization-state',
      system,output,state
    },location.origin);
    window.dispatchEvent(new CustomEvent('b737:pressurization-state',{
      detail:{system,output,state}
    }));
  }
  function applyPressureCommand(system,cmd){
    if(system!==selectedPressure())throw Error('Control belongs to the inactive pressurization installation');
    if(!cmd||!['MODE','MANUAL_SWITCH','INPUT','ALTITUDE','ALTITUDE_STEP','CABIN_RATE','FLIGHT_GROUND','VALVE_SWITCH','AUTO_CHECK','ADVANCE'].includes(cmd.type))throw Error('Invalid OH22 control command');
    const session=getPressureSession(system);
    const output=session.dispatch(cmd);
    publishPressureState(system);
    return output;
  }
  window.addEventListener('message',event=>{
    if(event.origin!==location.origin||event.source!==byId('overheadFrame')?.contentWindow)return;
    const msg=event.data;
    if(msg?.type!=='b737:cockpit-overhead')return;
    if(msg.kind==='pressurization-need-state'&&msg.system===selectedPressure()){
      publishPressureState(msg.system);
    } else if(msg.kind==='pressurization-command'){
      try{applyPressureCommand(msg.system,msg.command);}
      catch(error){
        byId('activeProfileStatus').textContent='OH22 '+msg.system+': '+error.message;
        publishPressureState();
      }
    } else if(msg.kind==='pressurization-horn-cutout'){
      // The physical cutout button belongs to OH19-DIFF, immediately next
      // to CPCS OH22. Route it to the EXISTING ISN cabin warning controller.
      // Never create an independent horn clock or silence unrelated alarms.
      if(msg.system!=='CPCS'||msg.system!==selectedPressure()||msg.sourcePiece!=='OH19-DIFF')return;
      const warning=window.B737ISNCockpitV1;
      if(typeof warning?.instructor==='function'){
        try{
          warning.instructor({type:'CUTOUT_CABIN'});
          byId('activeProfileStatus').textContent='CPCS ALT HORN CUTOUT → ISN WarningEngine (cabin horn only)';
        }catch(error){byId('activeProfileStatus').textContent='ALT HORN CUTOUT REJECTED: '+error.message;}
      }else{
        byId('activeProfileStatus').textContent='ALT HORN CUTOUT NOT READY: ISN warning owner has not initialized';
      }
    }
  });
  // FLT PHASE owns altitude, air/ground and elapsed simulation time.
  // Manual diagnostics still work in isolation before a scenario is loaded.
  const pressureEnvironment={aircraftAltitudeFt:groundSelection.fieldElevationFt??0,
    onGround:true,packsAvailable:false,bleedAirAvailable:false};
  let flightClock=null,pressureElapsed=null;
  function acceptFlight(flight){
    if(typeof flight?.airborne!=='boolean'||!Number.isFinite(flight.altitudeFt)||
       flight.altitudeFt< -2000||flight.altitudeFt>60000||
       !Number.isFinite(flight.elapsedSec)||flight.elapsedSec<0)return;
    const origin=flight.icao||flight.airport||null;
    const identity=JSON.stringify([origin,flight.runway,flight.preset]);
    const fresh=!flightClock||flightClock.identity!==identity||flight.elapsedSec<flightClock.elapsed;
    if(fresh)pressureElapsed=flight.elapsedSec;
    if(fresh&&!flight.airborne&&flight.altitudeFt<=14000&&selectedPressure()==='DCPCS'){
      // Seed a pristine DCPCS cabin at the real simulated field. A landed
      // or already running cabin retains its volume, pressure and fault state.
      const session=getPressureSession('DCPCS');
      if(session.snapshot().clockMs===0)session.initializeDcpcsGround(flight.altitudeFt);
    }
    flightClock={identity,elapsed:flight.elapsedSec};
    const onGround=!flight.airborne,changed=pressureEnvironment.onGround!==onGround;
    pressureEnvironment.onGround=onGround;
    pressureEnvironment.aircraftAltitudeFt=flight.altitudeFt;
    if(groundBox)groundBox.checked=onGround;
    if(altitudeBox&&altitudeBox.value!==String(Math.round(flight.altitudeFt)))
      altitudeBox.value=String(Math.round(flight.altitudeFt));
    if(changed&&selectedPressure()==='CPCS'){
      getPressureSession('CPCS').dispatch({type:'FLIGHT_GROUND',value:onGround?'GRD':'FLT'});
      publishPressureState();
    }
  }
  window.addEventListener('b737:flight-scenario-state',event=>acceptFlight(event.detail));
  function clearRapidLeakExercise(){ for(const session of pressureSessions.values())session.clearRapidLeakExercise(); }
  window.addEventListener('b737:flight-scenario-loaded',clearRapidLeakExercise);
  window.addEventListener('b737:flight-scenario-stopped',()=>{clearRapidLeakExercise();flightClock=null;pressureElapsed=null;});
  let pressureRunning=true,packInstructorOverride=false,packSource='COLD_DARK_NO_BLEED';
  const pressureMount=byId('pressurePhysicsDiagnostics');
  const details=document.createElement('details');
  details.innerHTML='<summary>Cabin pressure · physical trainer / diagnostics</summary>'+
    '<label style="display:block">On-ground airport / CAB ALT baseline <select id="pressureGroundAirport" style="width:100%">'+
      '<option value="OIII">OIII · Mehrabad · 3963 ft</option>'+
      '<option value="OIAW">OIAW · Ahwaz · 66 ft</option>'+
      '<option value="OIMM">OIMM · Mashhad · 3260 ft</option>'+
      '<option value="CUSTOM">Other airport · explicit elevation</option>'+
    '</select></label>'+
    '<label style="display:block">Airport ICAO <input id="pressureGroundIcao" maxlength="4" placeholder="OIII" style="width:100%"></label>'+
    '<label style="display:block">Field elevation (ft) <input id="pressureGroundElevation" type="number" min="-2000" max="14000" step="1" style="width:100%"></label>'+
    '<button id="pressureApplyGroundAirport" type="button">Apply airport cold-dark baseline</button>'+
    '<small id="pressureGroundStatus">Airport scenario elevations supplied for this trainer; live airport data may override.</small>'+
    '<label style="display:block">Aircraft ALT (ft) <input id="pressureInstructorAltitude" type="number" min="-1000" max="40000" step="1" value="0" style="width:100%"></label>'+
    '<label style="display:block"><input id="pressureInstructorGround" type="checkbox" checked> On ground</label>'+
    '<label style="display:block"><input id="pressureInstructorPacks" type="checkbox"> PACK / bleed source available (trainer override)</label>'+
    '<button id="pressureTrainerRun" type="button">Pause physical model</button> '+
    '<button id="pressureTrainerReset" type="button">Reset selected model</button>'+
    '<output id="pressureTrainerReadout" style="display:block;white-space:pre-line;direction:ltr;text-align:left;font:12px/1.6 monospace"></output>'+
    '<small>Provisional physics only: mass flow, cabin volume, relief and valve rate not aircraft-calibrated. These inputs are instructor overrides, not actual avionics wiring.</small>';
  pressureMount?.append(details);
  const altitudeBox=byId('pressureInstructorAltitude'),groundBox=byId('pressureInstructorGround'),packsBox=byId('pressureInstructorPacks');
  const groundAirportBox=byId('pressureGroundAirport');
  const groundIcaoBox=byId('pressureGroundIcao');
  const groundElevationBox=byId('pressureGroundElevation');
  const groundStatus=byId('pressureGroundStatus');
  function displayGroundSelection(){
    const preset=!!airfieldModel.AIRFIELDS[groundSelection.icao]&&
      airfieldModel.AIRFIELDS[groundSelection.icao].elevationFt===groundSelection.fieldElevationFt;
    if(groundAirportBox)groundAirportBox.value=preset?groundSelection.icao:'CUSTOM';
    if(groundIcaoBox)groundIcaoBox.value=groundSelection.icao||'';
    if(groundElevationBox)groundElevationBox.value=String(groundSelection.fieldElevationFt??'');
    if(altitudeBox)altitudeBox.value=String(pressureEnvironment.aircraftAltitudeFt);
    if(groundStatus)groundStatus.textContent=
      (groundSelection.icao||'CUSTOM')+' · field '+groundSelection.fieldElevationFt+
      ' ft · '+groundSelection.source+' · cabin initial = field when equalized';
  }
  function setGroundAirport(icao,overrideFt,source){
    if(!pressureEnvironment.onGround)throw Error('Cannot change the cold-dark airport during flight');
    const selection=airfieldModel.resolve(icao,overrideFt);
    if(!selection.groundReferenceKnown)throw Error('Unknown airport elevation; supply a real value in feet');
    // Preflight every existing installation before mutating either. CPCS
    // and DCPCS continue to hold independent plant/controller state.
    for(const [system,session] of pressureSessions){
      const sensor=session.snapshot().input||session.snapshot().inputs;
      if(!sensor.onGround||Math.abs(session.physical()?.differentialPsid||0)>0.05)
        throw Error(system+' cannot reinitialize a non-equalized or airborne cabin');
    }
    for(const session of pressureSessions.values())session.rebaseGround(selection.fieldElevationFt);
    groundSelection=selection;
    pressureEnvironment.aircraftAltitudeFt=selection.fieldElevationFt;
    pressureEnvironment.onGround=true;
    groundBox.checked=true;
    if(storage)try{storage.setItem(airfieldStoreKey,JSON.stringify({
      icao:selection.icao,fieldElevationFt:selection.fieldElevationFt
    }));}catch(_){}
    displayGroundSelection();
    publishPressureState();
    updatePressureDiagnostics();
    window.dispatchEvent(new CustomEvent('b737:cold-dark-state',{
      detail:window.B737GroundAirfieldContext()
    }));
    window.dispatchEvent(new CustomEvent('b737:ground-airfield-changed',{
      detail:{...selection,scenarioSource:source||'TRAINER_SELECTION'}
    }));
    return selection;
  }
  groundAirportBox?.addEventListener('change',()=>{
    const code=groundAirportBox.value;
    if(code==='CUSTOM'){groundIcaoBox.value='';groundElevationBox.value='';return;}
    const selection=airfieldModel.resolve(code);
    groundIcaoBox.value=code;
    groundElevationBox.value=String(selection.fieldElevationFt);
  });
  byId('pressureApplyGroundAirport')?.addEventListener('click',()=>{
    try{
      const custom=groundAirportBox.value==='CUSTOM';
      const code=custom?groundIcaoBox.value:groundAirportBox.value;
      const ft=custom?(groundElevationBox.value.trim()?Number(groundElevationBox.value):null):undefined;
      setGroundAirport(code,ft,'MANUAL_TRAINER');
    }catch(error){if(groundStatus)groundStatus.textContent='AIRFIELD ERROR: '+error.message;}
  });
  window.addEventListener('b737:airport-ground-context',event=>{
    const ctx=event.detail;
    if(!ctx||ctx.onGround===false)return;
    try{setGroundAirport(ctx.icao,ctx.fieldElevationFt,'EXTERNAL_AIRPORT_CONTEXT');}
    catch(error){if(groundStatus)groundStatus.textContent='GROUND SOURCE REJECTED: '+error.message;}
  });
  displayGroundSelection();
  altitudeBox?.addEventListener('change',()=>{
    const altitude=Number(altitudeBox.value);
    if(!Number.isFinite(altitude)||altitude< -1000||altitude>40000){altitudeBox.value=String(pressureEnvironment.aircraftAltitudeFt);return;}
    pressureEnvironment.aircraftAltitudeFt=altitude;
  });
  groundBox?.addEventListener('change',()=>{pressureEnvironment.onGround=groundBox.checked;});
  packsBox?.addEventListener('change',()=>{packInstructorOverride=true;packSource='INSTRUCTOR_OVERRIDE';pressureEnvironment.packsAvailable=packsBox.checked;pressureEnvironment.bleedAirAvailable=packsBox.checked;});
  byId('pressureTrainerRun')?.addEventListener('click',()=>{
    pressureRunning=!pressureRunning;
    byId('pressureTrainerRun').textContent=pressureRunning?'Pause physical model':'Resume physical model';
  });
  byId('pressureTrainerReset')?.addEventListener('click',()=>{
    getPressureSession(selectedPressure()).reset();
    publishPressureState();
    updatePressureDiagnostics();
  });
  function updatePressureDiagnostics(){
    const active=selectedPressure(),out=getPressureSession(active).read(),p=out.physical;
    const node=byId('pressureTrainerReadout');
    if(!node)return;
    node.textContent=!p?'Physical plant unavailable':
      active+' · '+out.operatingMode+
      '\\nCAB ALT: '+p.cabinAltitudeFt.toFixed(0)+' ft | RATE: '+p.cabinRateFtMin.toFixed(0)+' ft/min'+
      '\\nDIFF: '+p.differentialPsid.toFixed(2)+' psid | VALVE: '+(100*p.valveOpenFraction).toFixed(0)+'% open'+
      '\\nTARGET: '+p.targetCabinAltitudeFt.toFixed(0)+' ft | PACK: '+p.packFlowKgS.toFixed(2)+' kg/s ('+packSource+')'+
      '\\nAUTO FAIL: '+Boolean(out.lamps.autoFail)+' | ALT: '+pressureEnvironment.aircraftAltitudeFt+' ft'+
      '\nAIRPORT: '+(window.B737UnifiedFlightScenarioV1?.getState?.()?.airport||groundSelection.icao||'OTHER')+
      ' | FIELD: '+(active==='CPCS'?getPressureSession(active).groundReference().fieldElevationFt:groundSelection.fieldElevationFt)+' ft'+
      (active==='CPCS'?'\nCPCS: '+out.controller.lifecycle+
       ' | PRESS RATE: '+p.cabinPressureRateSlFtMin.toFixed(0)+' SL ft/min'+
       ' | CAUSE: '+(out.controller.firstTrip?.causes?.join(', ')||
        Object.entries(out.controller.autoFailure).filter(([,v])=>v).map(([k])=>k).join(', ')||'NONE'):'');
  }
  // Keep cabin physics isolated to the selected installation; browser tabs
  // in the background must not simulate a giant elapsed interval on return.
  window.setInterval(()=>{
    const nextElapsed=flightClock?.elapsed??null;
    // Keep a rolling baseline even while suspended; no catch-up spike.
    const ms=nextElapsed===null?1000:Math.min(5000,Math.max(0,Math.round((nextElapsed-(pressureElapsed??nextElapsed))*1000)));
    pressureElapsed=nextElapsed;
    if(!pressureRunning||document.hidden||ms===0||
       document.documentElement.dataset.unifiedWelcome==='active')return;
    try{
      // ISN-03 pneumatic output is only trusted if its source observations
      // are complete. Unknown does NOT mean PACK OFF.
      const air=window.B737ISNCockpitV1?.getPressurizationAir?.();
      const conditioned=air?.packConditionedAirAvailable;
      if(!packInstructorOverride&&typeof conditioned==='boolean'){
        pressureEnvironment.packsAvailable=conditioned;
        packsBox.checked=conditioned;
        packSource='SOURCE_GATED_PNEUMATICS_V6';
      }
      if(!packInstructorOverride&&typeof air?.ductAirAvailable==='boolean')
        pressureEnvironment.bleedAirAvailable=air.ductAirAvailable;
      else if(!packInstructorOverride&&typeof conditioned==='boolean')
        pressureEnvironment.bleedAirAvailable=conditioned;
      const active=selectedPressure(),session=getPressureSession(active);
      if(active==='DCPCS'){
        // Functional signal only. Stall Management / ISN signal pin mapping
        // remains UNKNOWN; never combine N1 from one engine with N2 of another.
        const running=window.B737ISNCockpitV1?.getStartState?.()?.runningEnvelope?.engines;
        const pairs=Object.values(running||{}).filter(v=>v&&Number.isFinite(v.n1Percent)&&Number.isFinite(v.n2Percent));
        if(pairs.length){
          const sample=pairs.sort((x,y)=>Math.min(y.n1Percent/60,y.n2Percent/89)-Math.min(x.n1Percent/60,x.n2Percent/89))[0];
          const current=session.snapshot().input;
          if(Math.abs(current.engineN1Pct-sample.n1Percent)>.05)session.dispatch({type:'INPUT',key:'engineN1Pct',value:sample.n1Percent});
          if(Math.abs(current.engineN2Pct-sample.n2Percent)>.05)session.dispatch({type:'INPUT',key:'engineN2Pct',value:sample.n2Percent});
        }
      }
      if(active==='CPCS'){
        syncCpcs(session);
        if(session.snapshot().inputs.bleedAirAvailable!==pressureEnvironment.bleedAirAvailable)
          session.dispatch({type:'INPUT',key:'bleedAirAvailable',value:pressureEnvironment.bleedAirAvailable});
      }
      session.stepPhysics(ms,{...pressureEnvironment,unifiedAirflow:true});
      // The scripted rapid-decompression exercise owns its warning/needle
      // samples during that exercise. Do not mask them with normal physics.
      const measured=session.physical()?.cabinAltitudeFt;
      if(!window.B737UnifiedInstructorNonNormalV1?.pressureState?.()?.rapid&&
         Number.isFinite(measured)&&typeof window.B737ISNCockpitV1?.instructor==='function'){
        window.B737ISNCockpitV1.instructor({type:'WARNING_SENSOR',key:'cabinAltitudeFt',value:measured});
      }
      publishPressureState(active);
      updatePressureDiagnostics();
    }catch(error){
      pressureRunning=false;
      const node=byId('pressureTrainerReadout');
      if(node)node.textContent='PRESSURE PHYSICS STOPPED: '+error.message;
    }
  },1000);
  window.B737PressurizationIntegration=Object.freeze({
    getSelected:selectedPressure,
    read:system=>getPressureSession(system).read(),
    snapshot:system=>getPressureSession(system).snapshot(),
    dispatch:applyPressureCommand,
    rapidLeakExercise:()=>getPressureSession(selectedPressure()).rapidLeakExercise(),
    startRapidLeakExercise(){
      const system=selectedPressure(),flight=window.B737UnifiedFlightScenarioV1?.getState?.();
      if(system!=='DCPCS'||!flight?.airborne||!Number.isFinite(flight.altitudeFt)||
         !Number.isFinite(flight.vsFpm)||Math.abs(flight.vsFpm)>150||Math.abs(flight.altitudeFt-30000)>200||
         !pressureRunning||document.hidden||packInstructorOverride||
         window.B737ISNCockpitV1?.getPressurizationAir?.()?.packConditionedAirAvailable!==true||
         window.B737UnifiedInstructorNonNormalV1?.pressureState?.())
        throw Error('Active level FL300, conditioned air and a free DCPCS plant are required');
      const info=getPressureSession(system).startRapidLeakExercise(flight.altitudeFt);
      publishPressureState(system);
      return info;
    },
    setGroundAirport:(icao,fieldElevationFt)=>setGroundAirport(icao,fieldElevationFt,'EXTERNAL_API'),
    getGroundAirport:()=>({...groundSelection}),
    feed(system,key,value){
      if(system===selectedPressure()&&key==='airportIcao')
        return setGroundAirport(value,null,'EXTERNAL_ADAPTER');
      if(system===selectedPressure()&&key==='fieldElevationFt')
        return setGroundAirport(groundSelection.icao,value,'EXTERNAL_ADAPTER');
      if(system===selectedPressure()&&key==='packsAvailable'){
        packInstructorOverride=true;packSource='EXTERNAL_ADAPTER';pressureEnvironment.packsAvailable=Boolean(value);packsBox.checked=Boolean(value);return getPressureSession(system).read();
      }
      if(system===selectedPressure()&&key==='airplaneAltitudeFt'){
        pressureEnvironment.aircraftAltitudeFt=value;altitudeBox.value=String(value);
      }
      if(system===selectedPressure()&&key==='onGround'){
        const onGround=Boolean(value),changed=pressureEnvironment.onGround!==onGround;
         pressureEnvironment.onGround=onGround;groundBox.checked=onGround;
         if(changed&&system==='CPCS')
           getPressureSession('CPCS').dispatch({type:'FLIGHT_GROUND',value:onGround?'GRD':'FLT'});
      }
      if(system===selectedPressure()&&key==='bleedAirAvailable'){
        pressureEnvironment.bleedAirAvailable=Boolean(value);packsBox.checked=Boolean(value);
      }
      return applyPressureCommand(system,{type:'INPUT',key,value});
    },
    sync:()=>publishPressureState()
  });

  // No bare DCPCS/CPCS artwork preview is mounted in Settings.
  // Keep owner-approved OH22 artwork selection inside the cockpit itself.

  function render(detail) {
    const selected = detail.resolved;
    const family = selected.aircraftModel.label;
    const installedEngine = selected.engineVariant;
    const pressure = selected.pressurization.id;
    const instruments = selected.engineInstruments.id === 'EIS' ? 'EIS' : 'Non-EIS';
    byId('aircraftProfileHeader').textContent = family + ' · ' + installedEngine.label + ' (' + installedEngine.rating + ')' + ' · ' + pressure + ' · ' + instruments;
    byId('activeAircraftFamily').textContent = family;
    byId('activePressurization').textContent = pressure;
    byId('activeEngineInstruments').textContent = selected.engineInstruments.label;
    // Apply the selected owner artwork to the embedded OH22 panel, not only this dialog.
    const overheadFrame = byId('overheadFrame');
    if(overheadFrame?.contentWindow) {
      overheadFrame.contentWindow.postMessage({
        type:'b737:cockpit-command', action:'pressurization-background', system:pressure
      }, location.origin);
      overheadFrame.contentWindow.postMessage({
        type:'b737:cockpit-command', action:'aircon-background', family:selected.family.id
      }, location.origin);
    }
    byId('openSelectedPressurizationPanel').textContent = 'Open '+pressure+' Pressure Panel';
    try {
      if(activeSession?.system==='CPCS'&&pressure!=='CPCS')activeSession.dispatch({type:'POWER_DETACH'});
      activeSession = getPressureSession(pressure);
      if(pressure==='CPCS'){
        const expected=pressureEnvironment.onGround?'GRD':'FLT';
        if(activeSession.snapshot().flightGround!==expected)
          activeSession.dispatch({type:'FLIGHT_GROUND',value:expected});
      }
      window.B737ActivePressurization = activeSession;
      publishPressureState(pressure);
      byId('activeProfileStatus').textContent = pressure+' V'+activeSession.engineVersion+' active. OH22 indications use the selected pressure controller. Cabin-pressure plant is a training model; coefficients and actuator timing are not aircraft-validated.';
    } catch (error) {
      window.B737ActivePressurization = null;
      byId('activeProfileStatus').textContent = 'Selected pressure controller unavailable: '+error.message;
    }
    if (pressureDialog.open) {
      byId('selectedPressureTitle').textContent = pressure+' · Cabin Pressurization';
      pressureFrame.src = '../../' + selected.pressurization.lab;
    }
  }

  store.subscribe(render);
  render({resolved: store.resolve()});
  updatePressureDiagnostics();

  // Aircraft family is the only selectable aircraft/IDENT model source.
  // ProfileStore derives 737-300 / 20K and 737-400 / 22K automatically.

  function showSettings() {
    const profile = store.get();
    for (const field of api.FIELDS) {
      const control = form.querySelector('input[name="' + field + '"][value="' + profile[field] + '"]');
      if (control) control.checked = true;
    }
    byId('aircraftSettingsError').hidden = true;
    byId('ivsiEquipment').value=localStorage.getItem('b737.ivsi.equipment')||'analog';
    settings.showModal();
  }
  byId('aircraftSettingsOpen').addEventListener('click', showSettings);
  byId('aircraftSettingsClose').addEventListener('click', () => settings.close());
  byId('aircraftSettingsCancel').addEventListener('click', () => settings.close());
  form.addEventListener('submit', event => {
    event.preventDefault();
    const values = new FormData(form);
    const editableFields = ['aircraftFamily','pressurization','engineInstruments'];
    const changes = Object.fromEntries(editableFields.map(field => [field, values.get(field)]));
    try {
      store.set(changes);
      localStorage.setItem('b737.ivsi.equipment',byId('ivsiEquipment').value);
      window.dispatchEvent(new Event('b737:ivsi-equipment'));
      settings.close();
    } catch (error) {
      const notice = byId('aircraftSettingsError');
      notice.hidden = false;
      notice.textContent = 'Settings not saved: '+error.message;
    }
  });

  byId('openSelectedPressurizationPanel').addEventListener('click', () => {
    const selected = store.resolve().pressurization;
    byId('selectedPressureTitle').textContent = selected.id+' · Cabin Pressurization';
    pressureFrame.src = '../../' + selected.lab;
    pressureDialog.showModal();
  });
  function closePressure() {
    pressureDialog.close();
    pressureFrame.removeAttribute('src');
  }
  byId('selectedPressureClose').addEventListener('click', closePressure);
  pressureDialog.addEventListener('close', () => pressureFrame.removeAttribute('src'));
})();
