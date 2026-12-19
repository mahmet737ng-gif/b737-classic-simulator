/* Instructor-only altitude acquisition for B737 Classic Unified.
 * Deliberately approximate AFDS: current observed V/S and distance select
 * a constant vertical deceleration profile. NOT a certified FCOM capture law.
 * One profile is consumed by the FCC, flight plant and MCP/FMA.
 */
(function(root,factory){'use strict';const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 if(root)root.B737AltitudeCaptureTrainingV1=api;
})(typeof globalThis!=='undefined'?globalThis:null,function(){
 'use strict';
 const VERSION='B737_ALT_ACQ_TRAINER_0001';
 const MAX_DURATION_SEC=9;
 const MIN_DURATION_SEC=1.2;
 const MIN_TRACKING_VS_FPM=120;
 // Explicit training braking authority in fpm/s (~0.10 g), not an OEM gain.
 const PREDICTIVE_DECEL_FPM_SEC=190;
 const PREDICTIVE_MIN_RATE_FPM=55;
 // Advance the capture by part of one second to allow for tick quantization.
 const PREDICTIVE_LEAD_SEC=.45;
 const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
 const finite=v=>typeof v==='number'&&Number.isFinite(v);
 function opportunity(input){
  const {altitudeFt,targetAltitudeFt,vsFpm}=input||{};
  if(![altitudeFt,targetAltitudeFt,vsFpm].every(finite))
   return {acquire:false,reason:'INVALID_ALTITUDE_OR_VS'};
  const gapFt=targetAltitudeFt-altitudeFt;
  const toward=gapFt*vsFpm>0,absVs=Math.abs(vsFpm);
  const timeToAltitudeSec=absVs>0?60*Math.abs(gapFt)/absVs:null;
  const inhibit=finite(input?.inhibitUntilSec)&&finite(input?.elapsedSec)&&
   input.elapsedSec<input.inhibitUntilSec;
  const predictive=input.predictive===true;
  const minimumRate=predictive?PREDICTIVE_MIN_RATE_FPM:MIN_TRACKING_VS_FPM;
  const arrivalTimeSec=predictive?absVs/(2*PREDICTIVE_DECEL_FPM_SEC)+PREDICTIVE_LEAD_SEC:MAX_DURATION_SEC/2;
  const recoveryFt=predictive?1.5:6;
  const lowRateHold=Math.abs(gapFt)<=recoveryFt&&absVs<=minimumRate;
  const acquire=!inhibit&&(lowRateHold||
   toward&&absVs>=minimumRate&&
   timeToAltitudeSec<=arrivalTimeSec);
  return {acquire,reason:inhibit?'MCP_ALTITUDE_CHANGE_LOCKOUT':
   lowRateHold?'NEAR_LEVEL_LOW_RATE':!toward?'MOVING_AWAY':
   absVs<minimumRate?'RATE_TOO_LOW':
   acquire?'TIME_TO_ALTITUDE_CAPTURE':'OUTSIDE_ACQUISITION_WINDOW',
   gapFt,vsFpm,timeToAltitudeSec,arrivalTimeSec,
   distanceNeededFt:absVs*arrivalTimeSec/60};
 }
 function begin(input){
  const {altitudeFt,targetAltitudeFt,vsFpm}=input||{};
  if(![altitudeFt,targetAltitudeFt,vsFpm].every(finite))
   throw TypeError('INVALID_ALT_ACQ_START');
  const gap=targetAltitudeFt-altitudeFt,absVs=Math.abs(vsFpm);
  if(gap*vsFpm<0&&Math.abs(gap)>6)throw RangeError('ALT_ACQ_WRONG_DIRECTION');
  const predictive=input.predictive===true;
  // A near-zero-rate recovery blends measured rate to the target smoothly.
  // Normal predictive entries exactly match observed rate; longer profiles
  // are allowed at high rates rather than forcing an early acceleration.
  const recovery=predictive&&Math.abs(gap)<=1.5&&absVs<=PREDICTIVE_MIN_RATE_FPM;
  const exact=absVs>=1?120*Math.abs(gap)/absVs:MIN_DURATION_SEC;
  const durationSec=recovery?3:predictive?Math.max(.05,exact):
   clamp(exact,MIN_DURATION_SEC,MAX_DURATION_SEC);
  return {schema:VERSION,phase:'ACQUIRE',
   entryAltitudeFt:altitudeFt,targetAltitudeFt,entryVsFpm:vsFpm,
   durationSec,elapsedSec:0,altitudeFt,vsFpm,
   ...(predictive?{predictive,recovery}:{}),
   decelerationFpmPerSec:durationSec>0?
    Math.abs(120*gap/(durationSec*durationSec)):0,
   source:'INSTRUCTOR_CONSTANT_DECELERATION_PROFILE'};
 }
 function advance(plan,dt){
  if(plan?.schema!==VERSION||!finite(dt)||dt<0||dt>2)
   throw TypeError('INVALID_ALT_ACQ_STEP');
  if(plan.phase==='HELD')return {...plan,altitudeFt:plan.targetAltitudeFt,vsFpm:0};
  // Floating-point 0.1s slices may total 7.999999999 instead of 8.0;
  // settle at the exact deadline rather than delaying ALT HOLD one frame.
  const stepped=plan.elapsedSec+dt;
  const elapsedSec=stepped>=plan.durationSec-1e-8?
   plan.durationSec:clamp(stepped,0,plan.durationSec);
  const fraction=elapsedSec/plan.durationSec;
  const gap=plan.targetAltitudeFt-plan.entryAltitudeFt;
  const f2=fraction*fraction,f3=f2*fraction;
  // The near-zero case uses a monotonic Hermite blend when feasible, with
  // bounded endpoint tangent. Its maximum extrapolation is sub-foot.
  const tangent=plan.recovery?clamp(plan.entryVsFpm*plan.durationSec/60,-3*Math.abs(gap),3*Math.abs(gap)):0;
  const altitudeFt=plan.entryAltitudeFt+(plan.recovery?gap*(3*f2-2*f3)+tangent*(f3-2*f2+fraction):
   gap*(2*fraction-f2));
  // Derivative of altitude curve: starts at observed V/S during normal
  // capture and reduces by a constant fpm per second.
  const vsFpm=plan.recovery?(gap*(6*fraction-6*f2)+tangent*(3*f2-4*fraction+1))*60/plan.durationSec:
   120*gap/plan.durationSec*(1-fraction);
  return {...plan,phase:fraction>=1?'HELD':'ACQUIRE',
   elapsedSec,altitudeFt,vsFpm:fraction>=1?0:vsFpm};
 }
 return Object.freeze({VERSION,MAX_DURATION_SEC,MIN_DURATION_SEC,
  MIN_TRACKING_VS_FPM,opportunity,begin,advance});
});