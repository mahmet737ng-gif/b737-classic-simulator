/* QRH training owner adapter. A pressure-boundary leak, not a lamp command. */
(function(root,factory){'use strict';const a=factory();if(typeof module==='object'&&module.exports)module.exports=a;else if(root)root.B737QRHPressureFaultsV1=a;})(typeof globalThis==='undefined'?null:globalThis,function(){
 'use strict';
 const ID='qrh06-cabin-altitude-warning-or-rapid-depressurization';
 const LEAK='CABIN_PRESSURE_BOUNDARY_LEAK';
 const describe=Object.freeze({
  component:'Cabin pressure boundary',
  location:'Pressurized fuselage enclosure; no specific door or structural location is diagnosed by this QRH alert.',
  mechanism:'Uncontrolled additional leakage to ambient through the physical pressure plant.',
  upstream:['Ambient pressure from flight altitude','Pneumatic pack conditioned air','DCPCS automatic cabin controller'],
  downstream:['Cabin pressure altitude and rate','Cabin differential pressure','Existing cabin altitude warning'],
  effects:['Cabin pressure falls with both packs available','Cabin altitude and rate rise','Independent outflow servo retains authority','Cabin altitude warning follows the independent measured-altitude threshold'],
  limits:['Training-only physical model; no airframe calibration','Passenger oxygen auto-release not coupled to this exercise','AUTO FAIL is not forced by a pressure-boundary leak']
 });
 function supports(id){return id===ID;}
 function capability(w,subject){
  const id=typeof subject==='string'?subject:subject?.id;
  if(!supports(id))return null;
  const owner=w.B737PressurizationIntegration;
  if(typeof owner?.startRapidLeakExercise!=='function'||typeof owner?.rapidLeakExercise!=='function'||typeof owner?.read!=='function')
   return {kind:'OWNER_NOT_READY',reason:'The coupled cabin pressure plant is not ready.',describe};
  if(owner.getSelected?.()!=='DCPCS')return {kind:'WRONG_FAMILY',reason:'Select DCPCS for this exercise.',describe};
  function get(){
   const fault=owner.rapidLeakExercise(),s=owner.read('DCPCS');
   if(!s?.physical||w.B737UnifiedInstructorNonNormalV1?.pressureState?.())return null;
   if(!fault)return s.operatingMode==='AUTO'&&s.lamps?.autoFail===false?false:null;
   const p=s.physical;
   if(fault.id!==LEAK||p.trainingLeakAreaM2!==fault.areaM2)return null;
   return p.cabinPressurePa<fault.baselinePressurePa-15&&p.cabinAltitudeFt>fault.baselineAltitudeFt+5&&
     p.differentialPsid<fault.baselineDifferentialPsid-.002&&p.cabinRateFtMin>150?true:null;
  }
  return {kind:'NATIVE',get,set:()=>owner.startRapidLeakExercise(),describe,waitMs:8500};
 }
 return Object.freeze({supports,capability,describe,ID});
});
