/* B737 Classic selectable training configuration.
 * The selection is independent of airframe serial/effectivity. It is NOT an
 * assertion that a particular aircraft has all selectable installations.
 * Both pressurization engines retain their own state and source limitations.
 */
(function(root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.B737AircraftProfileV1 = api;
})(typeof globalThis !== 'undefined' ? globalThis : null, function() {
  'use strict';

  const SCHEMA = 'b737-classic-aircraft-profile/1';
  const STORAGE_KEY = 'b737classic.aircraft-profile.v1';
  const FIELDS = Object.freeze(['aircraftFamily', 'aircraftModel', 'engineVariant', 'pressurization', 'engineInstruments']);
  const CATALOG = Object.freeze({
    aircraftFamily: Object.freeze([
      Object.freeze({id: 'B737-300-500', label: '737-300 / 737-500', variants: Object.freeze(['737-300', '737-500'])}),
      Object.freeze({id: 'B737-400', label: '737-400', variants: Object.freeze(['737-400'])})
    ]),
    aircraftModel: Object.freeze([
      Object.freeze({id:'737-300',label:'Boeing 737-300',family:'B737-300-500'}),
      Object.freeze({id:'737-400',label:'Boeing 737-400',family:'B737-400'}),
      Object.freeze({id:'737-500',label:'Boeing 737-500',family:'B737-300-500'})
    ]),
    engineVariant: Object.freeze([
      Object.freeze({id:'CFM56-3B1',label:'CFM56-3 B1',rating:'18.5K',ratingLbf:18500}),
      Object.freeze({id:'CFM56-3B3',label:'CFM56-3 B3',rating:'20K',ratingLbf:20000}),
      Object.freeze({id:'CFM56-3B2',label:'CFM56-3 B2',rating:'22K',ratingLbf:22000}),
      Object.freeze({id:'CFM56-3C1',label:'CFM56-3 C1',rating:'23.5K',ratingLbf:23500})
    ]),
    pressurization: Object.freeze([
      Object.freeze({id: 'DCPCS', label: 'DCPCS', engine: 'B737DCPCSV4', version: 4, lab: 'dcpcs-lab/', backgroundAsset: 'panel-mosaic-lab/assets/locked/2026-10-23/DCPCS_Background_Owner.png'}),
      Object.freeze({id: 'CPCS', label: 'CPCS', engine: 'B737CPCSV5', version: 5, lab: 'cpcs-lab/'})
    ]),
    engineInstruments: Object.freeze([
      Object.freeze({id: 'EIS', label: 'EIS · Electronic Engine Instruments', imageStatus: 'AWAITING_APPROVED_ASSETS'}),
      Object.freeze({id: 'CONVENTIONAL', label: 'Non-EIS · Analog Engine Instruments', imageStatus: 'AWAITING_APPROVED_ASSETS'})
    ])
  });
  // Deliberate simulator defaults, not an EP-FSI installation declaration.
  const DEFAULTS = Object.freeze({schema: SCHEMA, aircraftFamily: 'B737-300-500', aircraftModel:'737-300', engineVariant:'CFM56-3B3', pressurization: 'DCPCS', engineInstruments: 'EIS'});
  const has = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
  // Simulator-specific fixed IDENT configuration. Family is the only editable aircraft model choice.
  const assignedModel = family => family === 'B737-400' ? '737-400' : '737-300';
  const assignedEngine = family => family === 'B737-400' ? 'CFM56-3B2' : 'CFM56-3B3';

  function validate(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('Aircraft profile must be an object');
    if (value.schema !== SCHEMA) throw Error('Unsupported aircraft profile schema');
    for (const key of Object.keys(value)) if (key !== 'schema' && !FIELDS.includes(key)) throw Error('Unknown aircraft profile field: ' + key);
    for (const key of FIELDS) {
      if (!CATALOG[key].some(option => option.id === value[key])) throw Error('Invalid aircraft profile option: ' + key);
    }
    if (value.aircraftModel !== assignedModel(value.aircraftFamily))
      throw Error('IDENT aircraft model must match the selected family');
    if (value.engineVariant !== assignedEngine(value.aircraftFamily))
      throw Error('IDENT engine rating must match the selected family');
    return true;
  }
  function normalize(data) {
    const result = {...DEFAULTS};
    if (data && data.schema === SCHEMA) for (const field of FIELDS) {
      if (CATALOG[field].some(option => option.id === data[field])) result[field] = data[field];
    }
    // Always migrate old saved manual selections to the family-derived IDENT model/rating.
    result.aircraftModel=assignedModel(result.aircraftFamily);
    result.engineVariant=assignedEngine(result.aircraftFamily);
    return result;
  }
  function resolve(input) {
    const profile = normalize(input);
    const byId = key => CATALOG[key].find(option => option.id === profile[key]);
    return {
      profile: {...profile},
      family: byId('aircraftFamily'),
      aircraftModel: byId('aircraftModel'),
      engineVariant: byId('engineVariant'),
      pressurization: byId('pressurization'),
      engineInstruments: byId('engineInstruments'),
      configurationNote: 'Independent educational selections; not a serial-specific installation or verified performance model.'
    };
  }
  function createStore(options = {}) {
    const storage = options.storage || null;
    const emitter = options.emitter || null;
    const subscribers = new Set();
    let current = {...DEFAULTS};
    if (storage) {
      try { current = normalize(JSON.parse(storage.getItem(STORAGE_KEY))); } catch (_) { current = {...DEFAULTS}; }
    }
    function notify(reason) {
      const detail = {profile: {...current}, resolved: resolve(current), reason};
      for (const listener of subscribers) listener(detail);
      if (emitter && typeof emitter.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
        emitter.dispatchEvent(new CustomEvent('b737:aircraft-profile-change', {detail}));
      }
    }
    function set(patch) {
      if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw Error('Invalid aircraft profile update');
      for (const key of Object.keys(patch)) if (!FIELDS.includes(key)) throw Error('Cannot update aircraft profile field: ' + key);
      const next = {...current, ...patch};
      if (has(patch,'aircraftModel') && !has(patch,'aircraftFamily')) {
        const model=CATALOG.aircraftModel.find(x=>x.id===patch.aircraftModel);
        if(!model)throw Error('Unknown aircraft model');
        next.aircraftFamily=model.family;
      }
      // No independent model or thrust-rating selection: engine / IDENT always follow family.
      next.aircraftModel=assignedModel(next.aircraftFamily);
      next.engineVariant=assignedEngine(next.aircraftFamily);
      validate(next);
      if (FIELDS.every(key => next[key] === current[key])) return {...current};
      if (storage) storage.setItem(STORAGE_KEY, JSON.stringify(next));
      current = next;
      notify('updated');
      return {...current};
    }
    function handleStorage(event) {
      if (event.key !== STORAGE_KEY) return;
      let next;
      try { next = normalize(JSON.parse(event.newValue)); } catch (_) { next = {...DEFAULTS}; }
      if (FIELDS.every(key => next[key] === current[key])) return;
      current = next;
      notify('external-update');
    }
    if (emitter && typeof emitter.addEventListener === 'function') emitter.addEventListener('storage', handleStorage);
    return Object.freeze({
      get: () => ({...current}),
      set,
      resolve: () => resolve(current),
      subscribe(listener) { if (typeof listener !== 'function') throw Error('Expected profile subscriber'); subscribers.add(listener); return () => subscribers.delete(listener); },
      destroy() { subscribers.clear(); if (emitter && typeof emitter.removeEventListener === 'function') emitter.removeEventListener('storage', handleStorage); }
    });
  }
  function createPressurizationSession(profile, engines, options = {}) {
    const selected = resolve(profile).pressurization;
    const engine = engines && engines[selected.engine];
    if (!engine || typeof engine.initial !== 'function' || typeof engine.apply !== 'function' || typeof engine.derive !== 'function') {
      throw Error('Selected pressurization engine not loaded: ' + selected.engine);
    }
    // The physical model is OPTIONAL: existing source-linked controller labs
    // continue accepting direct instructor sensor values without synthesized
    // pressure. In Unified it is separately enabled and explicitly provisional.
    const plant = engines && engines.B737CabinPressurePlantV1;
    const hasPlant = !!(plant && typeof plant.initial === 'function' && typeof plant.step === 'function' && typeof plant.observe === 'function');
    // Ground-field reference is an initial PHYSICAL state, not a universal
    // indicated-altitude zero. The field value must come from selected airport
    // or a live aircraft-location input, never a guessed geographic position.
    let groundFieldElevationFt = Number.isFinite(options.fieldElevationFt)
      ? options.fieldElevationFt : null;
    function makeInitialState() {
      let fresh=selected.id==='CPCS'?engine.initial({livePower:options.livePower===true}):engine.initial();
      if (groundFieldElevationFt===null) return fresh;
      for (const [key,value] of [
        ['airplaneAltitudeFt',groundFieldElevationFt],
        ['cabinAltitudeFt',groundFieldElevationFt],
        [selected.id==='DCPCS'?'cabinDifferentialPsid':'differentialPsid',0],
        ['cabinRateFtMin',0]
      ]) fresh=engine.apply(fresh,{type:'INPUT',key,value});
      return fresh;
    }
    function makeInitialPlant() {
      return hasPlant ? plant.initial({aircraftAltitudeFt:groundFieldElevationFt??0}) : null;
    }
    let state=makeInitialState(),plantState=makeInitialPlant(),trainingCabinLeak=null;
    function read() {
      const logical = engine.derive(state);
      return hasPlant ? {...logical,physical:plant.observe(plantState)} : logical;
    }
    function dispatch(command) {
      state = engine.apply(state, command);
      if (command.type === 'RESET') {
        state=makeInitialState();trainingCabinLeak=null;
        if (hasPlant) plantState=makeInitialPlant();
      }
      return read();
    }
    function stepPhysics(ms, environment = {}) {
      if (!hasPlant) throw Error('Pressure plant dependency not supplied');
      const sensor = state.input || state.inputs;
      const aircraftAltitudeFt = environment.aircraftAltitudeFt ?? sensor.airplaneAltitudeFt;
      const onGround = environment.onGround ?? sensor.onGround;
      const cpcs=selected.id==='CPCS';
      // A live cycle uses the same air/ground and altitude for valve
      // demand and delivered pressure; standalone DCPCS lab stays intact.
      const coherent=cpcs||environment.unifiedAirflow===true;
      const coupledFlow=cpcs&&state.livePower===true||environment.unifiedAirflow===true;
      let working=state;
      if(coherent&&onGround!==sensor.onGround)working=engine.apply(working,{type:'INPUT',key:'onGround',value:onGround});
      if(coherent&&aircraftAltitudeFt!==sensor.airplaneAltitudeFt)
        working=engine.apply(working,{type:'INPUT',key:'airplaneAltitudeFt',value:aircraftAltitudeFt});
      const logical=engine.derive(working);
      const plantInput = {
        ms, aircraftAltitudeFt, onGround,
        packsAvailable: environment.packsAvailable,
        bleedAirAvailable: environment.bleedAirAvailable ?? sensor.bleedAirAvailable,
        packMassFlowKgS: environment.packMassFlowKgS,
        trainingLeakAreaM2: trainingCabinLeak?.areaM2||0,
        outflowCommand: logical.outflowCommand || logical.outflow?.command || 'HOLD',
        mode: logical.operatingMode,
        landingAltitudeFt: state.settings?.landingAltitudeFt ?? sensor.landingAltitudeFt,
        standbyCabinAltitudeFt: state.settings?.standbyCabinAltitudeFt,
        cabinTargetFt: logical.outflow?.cabinTargetFt,
        prepressurized: Boolean(logical.prepressQualified),
        cpcsFlowModel:coupledFlow,
        cpcsGroundVent:coupledFlow&&(!cpcs||logical.flightGroundEffective==='GRD')
      };
      // Compute before mutating the controller, so failure cannot leave a
      // partly-applied input set on a malformed instructor environment.
      const nextPlant = plant.step(plantState,plantInput);
      const measurement = plant.observe(nextPlant);
      let nextState = engine.apply(working,{type:'ADVANCE',ms});
      if(cpcs){
        nextState=engine.apply(nextState,{type:'CPCS_PRESSURE_SAMPLE',cabinAltitudeFt:measurement.cabinAltitudeFt,
          cabinRateFtMin:measurement.cabinRateFtMin,cabinPressureRateSlFtMin:measurement.cabinPressureRateSlFtMin,
          differentialPsid:measurement.differentialPsid});
      }else{
        const map={cabinAltitudeFt:'cabinAltitudeFt',cabinRateFtMin:'cabinRateFtMin',differentialPsid:'cabinDifferentialPsid'};
        for (const [key,sensorKey] of Object.entries(map))
          nextState = engine.apply(nextState,{type:'INPUT',key:sensorKey,value:measurement[key]});
        if (onGround !== sensor.onGround) nextState=engine.apply(nextState,{type:'INPUT',key:'onGround',value:onGround});
        if (aircraftAltitudeFt !== sensor.airplaneAltitudeFt) nextState=engine.apply(nextState,{type:'INPUT',key:'airplaneAltitudeFt',value:aircraftAltitudeFt});
      }
      plantState=nextPlant;state=nextState;
      return read();
    }
    return Object.freeze({
      system: selected.id,engineVersion: selected.version,
      read, snapshot: () => JSON.parse(JSON.stringify(state)),
      physical: () => hasPlant ? plant.observe(plantState) : null,
      dispatch, stepPhysics,
      startRapidLeakExercise(altitudeFt) {
        if(selected.id!=='DCPCS'||!hasPlant||typeof plant.initializeLevelCruise!=='function'||
           trainingCabinLeak||!Number.isFinite(altitudeFt)||Math.abs(altitudeFt-30000)>200)
          throw Error('Qualified DCPCS FL300 pressure plant required');
        const logical=engine.derive(state);
        if(logical.operatingMode!=='AUTO'||logical.lamps?.autoFail===true)
          throw Error('A healthy automatic controller is required for this exercise');
        // Establish the pre-event pressure boundary once, at the already
        // loaded aircraft position. No aircraft state or switch is overridden.
        const initial=plant.initializeLevelCruise({aircraftAltitudeFt:altitudeFt,cabinAltitudeFt:7600});
        const pre=plant.observe(initial);
        const info={id:'CABIN_PRESSURE_BOUNDARY_LEAK',areaM2:0.006,
          baselineAltitudeFt:pre.cabinAltitudeFt,baselineDifferentialPsid:pre.differentialPsid,
          baselinePressurePa:pre.cabinPressurePa};
        const seeded={...initial,timeMs:plantState.timeMs};
        let updated=state;
        for(const [key,value] of [['onGround',false],['airplaneAltitudeFt',altitudeFt],
            ['cabinAltitudeFt',pre.cabinAltitudeFt],['cabinRateFtMin',0],['cabinDifferentialPsid',pre.differentialPsid]])
          updated=engine.apply(updated,{type:'INPUT',key,value});
        if(engine.derive(updated).operatingMode!=='AUTO')
          throw Error('Automatic cabin control is not available at the start of this exercise');
        state=updated;plantState=seeded;trainingCabinLeak=info;
        return {...info};
      },
      rapidLeakExercise:()=>trainingCabinLeak?{...trainingCabinLeak}:null,
      clearRapidLeakExercise(){ const active=trainingCabinLeak!==null;trainingCabinLeak=null;return active; },
      initializeDcpcsGround(fieldElevationFt){
        if(selected.id!=='DCPCS'||state.clockMs!==0||state.input.onGround!==true||
           !Number.isFinite(fieldElevationFt)||fieldElevationFt< -2000||fieldElevationFt>14000)return read();
        groundFieldElevationFt=fieldElevationFt;
        for(const [key,value] of [['airplaneAltitudeFt',fieldElevationFt],['cabinAltitudeFt',fieldElevationFt],
          ['cabinDifferentialPsid',0],['cabinRateFtMin',0]])
          state=engine.apply(state,{type:'INPUT',key,value});
        if(hasPlant)plantState=makeInitialPlant();
        return read();
      },
      initializeCpcsGround(fieldElevationFt){
        // This is a new installation's initial equalized pressure boundary,
        // not an in-service reset or suppression of a detected fault.
        if(selected.id!=='CPCS'||!state.livePower||state.autoCbEverAvailable||state.inputs.onGround!==true)
          throw Error('CPCS initial ground reference requires an unarmed ground session');
        if(!Number.isFinite(fieldElevationFt)||fieldElevationFt< -2000||fieldElevationFt>14000)
          throw Error('Invalid CPCS initial field elevation');
        groundFieldElevationFt=fieldElevationFt;
        for(const [key,value] of [['airplaneAltitudeFt',fieldElevationFt],['cabinAltitudeFt',fieldElevationFt],
          ['differentialPsid',0],['cabinRateFtMin',0]])
          state=engine.apply(state,{type:'INPUT',key,value});
        if(hasPlant)plantState=makeInitialPlant();
        return read();
      },
      reset() { trainingCabinLeak=null;state=makeInitialState();if (hasPlant) plantState=makeInitialPlant();return read(); },
      rebaseGround(fieldElevationFt) {
        // Explicit trainer location change is a cold/dark INITIALIZATION,
        // not an in-flight teleport of a sealed or pressurized cabin.
        if (!Number.isFinite(fieldElevationFt)||fieldElevationFt< -2000||fieldElevationFt>14000)
          throw Error('Invalid field elevation in feet');
        const i=state.input||state.inputs;
        if (!i.onGround) throw Error('Cannot reset ground baseline in flight');
        if (hasPlant&&Math.abs(plant.observe(plantState).differentialPsid)>0.05)
          throw Error('Cannot reset a pressurized cabin to the outside field elevation');
        groundFieldElevationFt=fieldElevationFt;
        state=makeInitialState();trainingCabinLeak=null;
        if (hasPlant) plantState=makeInitialPlant();
        return read();
      },
      groundReference:()=>({fieldElevationFt:groundFieldElevationFt,
        known:groundFieldElevationFt!==null})
    });
  }

  return Object.freeze({SCHEMA, STORAGE_KEY, CATALOG, DEFAULTS, FIELDS, validate, normalize, resolve, createStore, createPressurizationSession});
});
