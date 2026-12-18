'use strict';
const {weights}=require('../perf-weight-limits/overlay.cjs');
const ECU='panel-mosaic-lab/cockpit/isn-cockpit.js';
const FLIGHT='engine/afds/desktop-bundle-041e2850eaa0172a.js';
function exact(s,a,b,n=1){if(s.split(a).length!==n+1)throw Error('FLT PHASE ZFW release seam: '+a.slice(0,125));return s.replaceAll(a,()=>b);}
function resolveWeight(selectedKg, perfTonnes, fuelKg, limit){
 const entered=selectedKg==null?null:Number(selectedKg);
 const validPerf=/^\d{1,3}(?:\.\d{1,6})?$/.test(String(perfTonnes??''))&&Number(perfTonnes)>0;
 const perf=validPerf?Math.round(Number(perfTonnes)*1000):null;
 if(entered===null&&perf===null)return null;
 if(entered!==null&&(!Number.isInteger(entered)||entered<30000))throw Error('Enter Zero Fuel Weight in whole kilograms (minimum supported trainer mass: 30,000 kg)');
 if(!limit)throw Error('No verified simulator weight limits for the selected aircraft');
 if(!Number.isFinite(fuelKg)||fuelKg<0)throw Error('Actual tank fuel is unavailable');
 if(entered!==null&&perf!==null&&Math.abs(entered-perf)>50)throw Error('Zero Fuel Weight differs from committed CDU PERF INIT ('+perf+' kg). Make the entries agree before loading');
 const zeroFuelWeightKg=entered??perf,massKg=zeroFuelWeightKg+fuelKg;
 if(zeroFuelWeightKg<30000||zeroFuelWeightKg>limit[0])throw Error('Zero Fuel Weight exceeds the supported range for this aircraft (maximum '+limit[0]+' kg)');
 if(massKg<35000||massKg>limit[1])throw Error('Gross weight (ZFW plus actual fuel) is outside the simulator range (maximum '+limit[1]+' kg)');
 return {zeroFuelWeightKg,massKg};
}
function patchFlight(s){
 const helper=' '+resolveWeight.toString()+'\n'+
  ' const fltPhaseZfwLimits='+JSON.stringify(weights)+';\n'+
  ` function enteredScenarioWeight(){
  if(doc.documentElement.dataset.unifiedWelcome!=='entered')return null;
  const field=by('flightZfwKg'),selected=field?.value!==''?field?.valueAsNumber:null;
  if(field?.validity?.badInput)throw Error('Enter a valid Zero Fuel Weight in kilograms');
  const fmc=win.B737UnifiedFmc?.snapshot?.()?.active?.ZFW;
  if(selected==null&&(fmc==null||fmc===''))return null;
  const profile=win.B737AircraftProfileStore?.get?.();
  const registration=profile&&win.B737CDUIdentInstallationV1?.select(profile)?.registration;
  const tail=registration==='EP-FSG'?'EP-FSQ':registration;
  return resolveWeight(selected,fmc,win.B737ISNCockpitV1?.getActualFuelMassKg?.(),fltPhaseZfwLimits[tail]);
 }
 function syncLoadedMass(){
  if(crewFollower||!Number.isFinite(state?.zeroFuelWeightKg))return;
  const fuel=win.B737ISNCockpitV1?.getActualFuelMassKg?.();
  if(!Number.isFinite(fuel)||fuel<0)return;
  const mass=state.zeroFuelWeightKg+fuel;
  if(mass>=30000&&mass<=75000&&Math.abs(mass-state.massKg)>.01)state={...state,massKg:mass};
 }
`;
 s=exact(s,' function load(beforeStart){',helper+' function load(beforeStart){');
 s=exact(s,'   const next=prepareScenario(config);',
  '   const weight=enteredScenarioWeight();\n   if(weight)Object.assign(config,weight);\n   const next={...prepareScenario(config),...(weight??{})};');
 const regular="state=prepareScenario(config);resetScenarioPresentation();";
 s=exact(s,regular,"state=prepareScenario(config);if(options.crewReplay&&Number.isFinite(config.zeroFuelWeightKg)&&Number.isFinite(config.massKg))state={...state,zeroFuelWeightKg:config.zeroFuelWeightKg,massKg:config.massKg};resetScenarioPresentation();");
 s=exact(s,"   win.B737ISNCockpitV1?.initializeScenarioFuel?.({source:'FLIGHT_SCENARIO_ENGINE'});",
  "   if(!Number.isFinite(state.zeroFuelWeightKg))win.B737ISNCockpitV1?.initializeScenarioFuel?.({source:'FLIGHT_SCENARIO_ENGINE'});",2);
 s=exact(s,"    state.runway+' · '+state.phase+' · '+state.georefQuality);",
  "    state.runway+' · '+state.phase+' · '+state.georefQuality+(weight?' · ZFW '+weight.zeroFuelWeightKg+' kg · GROSS '+Math.round(weight.massKg)+' kg':''));");
 s=exact(s,"  mountSetupTabs();",`  mountSetupTabs();
  if(!by('flightZfwKg')){
   const group=doc.createElement('div');group.className='flight-grid flight-numbers';
   group.innerHTML='<label>Zero Fuel Weight (kg)<input id="flightZfwKg" type="number" inputmode="numeric" min="30000" step="1" aria-describedby="flightZfwHint"></label><small id="flightZfwHint">Applied by LOAD SCENARIO. Blank uses committed PERF INIT ZFW when available. Gross weight includes actual tank fuel.</small>';
   by('flightLoad').closest('.flight-actions').before(group);
  }`);
 s=exact(s,'    syncAeroConfiguration();','    syncLoadedMass();\n    syncAeroConfiguration();');
 s=exact(s,'  const massKg=Number.isFinite(observed)&&observed>=30000&&observed<=75000?observed:state.massKg;',
  '  const massKg=Number.isFinite(state.zeroFuelWeightKg)?state.massKg:Number.isFinite(observed)&&observed>=30000&&observed<=75000?observed:state.massKg;');
 s=exact(s,'massKg:Number.isFinite(input.massKg)?input.massKg:state.massKg',
  'massKg:Number.isFinite(state.zeroFuelWeightKg)?state.massKg:Number.isFinite(input.massKg)?input.massKg:state.massKg');
 s=exact(s,"altitudeFt:state.altitudeFt,source:'FLIGHT_SCENARIO_ENGINE'","altitudeFt:state.altitudeFt,massKg:Number.isFinite(state.zeroFuelWeightKg)?state.massKg:undefined,source:'FLIGHT_SCENARIO_ENGINE'",2);
 return s;
}
function patchEcu(s){
 s=exact(s,'  setFlightScenarioContext:({active,onGround,iasKt,altitudeFt,source}={})=>{','  setFlightScenarioContext:({active,onGround,iasKt,altitudeFt,massKg,source}={})=>{');
 s=exact(s,'      iasKt:flightScenarioBaseline.iasKt});','      iasKt:flightScenarioBaseline.iasKt,...(flightScenarioBaseline.scenarioMassOwned?{massKg:flightScenarioBaseline.massKg}:{})});');
 s=exact(s,'   if(Math.abs(ecu.aircraft.iasKt-iasKt)>.5||','   if(Number.isFinite(massKg)&&massKg>=35000&&massKg<=75000){\n    flightScenarioBaseline.scenarioMassOwned=true;\n    if(Math.abs(ecu.aircraft.massKg-massKg)>.1)ecu.setFlightInputs({massKg});\n   }else if(massKg===undefined&&flightScenarioBaseline.scenarioMassOwned){\n    ecu.setFlightInputs({massKg:flightScenarioBaseline.massKg});flightScenarioBaseline.scenarioMassOwned=false;\n   }\n   if(Math.abs(ecu.aircraft.iasKt-iasKt)>.5||');
 s=exact(s,'    getFuelImbalanceKg:()=>{','    getActualFuelMassKg:()=>{\n     const tanks=ecu.core.fuel.tanks;\n     const values=[tanks.main1,tanks.main2,tanks.center];\n     return values.every(v=>Number.isFinite(v)&&v>=0)?values[0]+values[1]+values[2]:null;\n    },\n    getFuelImbalanceKg:()=>{');
 return s;
}
function install(bytes){
 for(const [key,patch] of [[FLIGHT,patchFlight],[ECU,patchEcu]]){
  const next=patch(String(bytes.get(key)));new Function(next);bytes.set(key,Buffer.from(next));
 }
 const marker='oatC:aircraft?.oatC??null,massKg:aircraft?.massKg??null,';
 let owners=0;
 for(const [key,body] of bytes){
  if(!/^panel-mosaic-lab\/cockpit\/(?:desktop-bundle-.*|avionics-network-runtime-v1)\.js$/.test(key)||!body.includes(marker))continue;
  const next=exact(String(body),marker,'oatC:aircraft?.oatC??null,massKg:Number.isFinite(scenario?.zeroFuelWeightKg)?scenario.massKg:aircraft?.massKg??null,');
  new Function(next);bytes.set(key,Buffer.from(next));owners++;
 }
 if(!owners)throw Error('FLT PHASE ZFW avionics source unavailable');
}
module.exports={install,patchEcu,patchFlight,resolveWeight};
