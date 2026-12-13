/* EP-FSI 737-300 physical performance surrogate.
 * Anchored to EP-FSI/ASN29340/CFM56-3B-1 20K thrust rating.
 * Aerodynamic/engine lapse coefficients are explicitly inferred training
 * assumptions pending complete EP-FSI AFM tables; never an operational source.
 */
(function(root,factory){
 'use strict';const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 if(root)root.B737EPFSIPhysicalPerformanceV1=api;
})(typeof globalThis!=='undefined'?globalThis:null,function(){
 'use strict';
 const G=9.80665,KT=.514444,FTPM=196.850394,FT_PER_M=3.280839895;
 const R=287.05287,P0=101325,T0=288.15,A0=Math.sqrt(1.4*R*T0);
 const PROFILE=Object.freeze({registration:'EP-FSI',serial:29340,engine:'CFM56-3B-1',ratingLbf:20000,
  wingAreaM2:91.04,referenceMassKg:54000,maxTaxiMassKg:58286,maxTakeoffMassKg:58059,
  maxOperatingAltitudeFt:37000,
  maxLandingMassKg:51709,maxZeroFuelMassKg:47627});
 const FLAPS=Object.freeze([0,1,2,5,10,15,25,30,40]);
 // Maximum-lift schedule inherited from the existing low-speed training
 // envelope; these are instructor assumptions, not AFM aerodynamic data.
 const FLAP_CLMAX=Object.freeze([1.62,1.82,1.91,2.05,2.24,2.42,2.62,2.76,2.88]);
 // Inferred incremental zero-lift drag coefficients; smooth interpolation.
 const FLAP_CD0=Object.freeze([0,.001,.0015,.003,.007,.012,.021,.027,.035]);
 const ASSUMPTIONS=Object.freeze({
  cleanCd0:.0215,inducedK:.045,gearDeltaCd0:.006,
  thrustDensityExponent:.82,ramMachFactor:.24,n1Exponent:2.7,
  engineIdleN1:22,engineMaxN1:98,flapCd0:FLAP_CD0,flapClMax:FLAP_CLMAX,
  groundRollingResistanceCoefficient:.02,groundLiftOffsetCl:.18,groundLiftPerPitchDeg:.17,
  groundLiftPerFlapDeg:.04,
  note:'Engineering inference only; replace with EP-FSI AFM/flight-test coefficients when verified.'
 });
 const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
 const finite=(x,d)=>Number.isFinite(x)?x:d;
 function atmosphere(altFt,oatC){
  const h=clamp(altFt, -1000,60000)*.3048;
  const isaT= h<=11000?288.15-.0065*h:216.65;
  const p=h<=11000?101325*Math.pow(isaT/288.15,5.2558797):
   22632.06*Math.exp(-G*(h-11000)/(287.05287*216.65));
  const t=Number.isFinite(oatC)?oatC+273.15:isaT;
  const rho=p/(287.05287*t);
  const sigma=rho/1.225;
  return {pressurePa:p,tempK:t,rho,sigma,isaTempK:isaT,isaDeviationC:t-isaT};
 }
 function airData(iasKt,altitudeFt=0,oatC=null){
  const ias=clamp(finite(iasKt,0),0,450),alt=finite(altitudeFt,0);
  const atm=atmosphere(alt,Number.isFinite(oatC)?oatC:null);
  const casMach=ias*KT/A0;
  const impactPa=P0*(Math.pow(1+.2*casMach*casMach,3.5)-1);
  const mach=Math.sqrt(Math.max(0,5*(Math.pow(impactPa/atm.pressurePa+1,2/7)-1)));
  const tasMps=mach*Math.sqrt(1.4*R*atm.tempK),tasKt=tasMps/KT;
  const dynamicPressurePa=.5*atm.rho*tasMps*tasMps;
  return {iasCasKt:ias,mach,tasMps,tasKt,dynamicPressurePa,atmosphere:atm};
 }
 function interpolateFlapCd0(flap){
  const f=clamp(finite(flap,0),0,40);
  for(let i=1;i<FLAPS.length;i++)if(f<=FLAPS[i]){
   const q=(f-FLAPS[i-1])/(FLAPS[i]-FLAPS[i-1]);
   return FLAP_CD0[i-1]+q*(FLAP_CD0[i]-FLAP_CD0[i-1]);
  }
  return FLAP_CD0.at(-1);
 }
 function interpolateFlapClMax(flap){
  const f=clamp(finite(flap,0),0,40);
  for(let i=1;i<FLAPS.length;i++)if(f<=FLAPS[i]){
   const q=(f-FLAPS[i-1])/(FLAPS[i]-FLAPS[i-1]);
   return FLAP_CLMAX[i-1]+q*(FLAP_CLMAX[i]-FLAP_CLMAX[i-1]);
  }
  return FLAP_CLMAX.at(-1);
 }
 function n1Fraction(n1){
  const x=clamp((n1-ASSUMPTIONS.engineIdleN1)/(ASSUMPTIONS.engineMaxN1-ASSUMPTIONS.engineIdleN1),0,1);
  return Math.pow(x,ASSUMPTIONS.n1Exponent);
 }
 function massValue(input,maxKg=PROFILE.maxTakeoffMassKg){
  const mass=finite(input?.massKg,PROFILE.referenceMassKg);
  if(mass<30000||mass>maxKg)throw RangeError('EPFSI_MASS_OUTSIDE_AFМ_LIMIT');
  return mass;
 }
 function massLimits(mass){return Object.freeze({maxTaxiKg:PROFILE.maxTaxiMassKg,
  maxTakeoffKg:PROFILE.maxTakeoffMassKg,maxLandingKg:PROFILE.maxLandingMassKg,
  maxZeroFuelKg:PROFILE.maxZeroFuelMassKg,withinTaxi:mass<=PROFILE.maxTaxiMassKg,
  withinTakeoff:mass<=PROFILE.maxTakeoffMassKg,
  withinLanding:mass<=PROFILE.maxLandingMassKg,withinZeroFuel:mass<=PROFILE.maxZeroFuelMassKg});}
 function evaluateGround(input){
  if(!input||!Array.isArray(input.engines)||input.engines.length!==2)throw Error('TWO_ENGINE_OBSERVATIONS_REQUIRED');
  const mass=massValue(input,PROFILE.maxTaxiMassKg);
  const ias=clamp(finite(input.iasKt,0),0,450),alt=finite(input.altitudeFt,0);
  const flap=clamp(finite(input.flapActual,0),0,40),gear=String(input.gear||'DOWN').toUpperCase();
  const oat=Number.isFinite(input.oatC)?input.oatC:null;
  const air=airData(ias,alt,oat),atm=air.atmosphere;
  const qS=air.dynamicPressurePa*PROFILE.wingAreaM2,weight=mass*G;
  const pitch=clamp(finite(input.pitchDeg,0),-5,15);
  const bank=clamp(finite(input.bankDeg,0),-45,45),load=1/Math.max(.5,Math.cos(bank*Math.PI/180));
  const clMax=interpolateFlapClMax(flap);
  // Inferred ground-roll lift follows actual pitch, flap and dynamic pressure.
  // It is intentionally not capped at weight: the aircraft needs to be able
  // to unload the wheels before the liftoff transition is permitted.
  const cl=clamp(ASSUMPTIONS.groundLiftOffsetCl+
   Math.max(0,pitch)*ASSUMPTIONS.groundLiftPerPitchDeg+
   flap*ASSUMPTIONS.groundLiftPerFlapDeg,0,clMax);
  const liftN=qS*cl;
  const cd0=ASSUMPTIONS.cleanCd0+interpolateFlapCd0(flap)+
   (gear==='DOWN'?ASSUMPTIONS.gearDeltaCd0:gear==='TRANSIT'?ASSUMPTIONS.gearDeltaCd0*.5:0);
  const cd=cd0+ASSUMPTIONS.inducedK*cl*cl;
  const dragN=qS*cd;
  const normalLoadN=Math.max(0,weight-liftN);
  const stallTasMps=Math.sqrt(2*weight*load/(atm.rho*PROFILE.wingAreaM2*clMax));
  const stallTasKt=stallTasMps/KT;
  const stallMach=stallTasMps/Math.sqrt(1.4*R*atm.tempK);
  const stallImpactPa=atm.pressurePa*(Math.pow(1+.2*stallMach*stallMach,3.5)-1);
  const stallCasMach=Math.sqrt(5*(Math.pow(stallImpactPa/P0+1,2/7)-1));
  const stallIasKt=stallCasMach*A0/KT;
  const stallEasKt=stallTasKt*Math.sqrt(atm.sigma);
  const rollingResistanceN=normalLoadN*ASSUMPTIONS.groundRollingResistanceCoefficient;
  const running=input.engines.filter(e=>e&&e.running===true);
  const thrustN=running.reduce((sum,e)=>{
   const n1=clamp(finite(e.n1Percent,ASSUMPTIONS.engineIdleN1),0,105);
   const ram=clamp(1-ASSUMPTIONS.ramMachFactor*air.mach,.55,1.05);
   const lapse=Math.pow(Math.max(.03,atm.sigma),ASSUMPTIONS.thrustDensityExponent)*ram;
   return sum+PROFILE.ratingLbf*4.448221615*n1Fraction(n1)*lapse;
  },0);
  const netForceN=thrustN-dragN-rollingResistanceN;
  const accelerationMps2=netForceN/mass;
  return {schema:'B737_EPFSI_GROUND_PERFORMANCE_V1',source:'INFERRED_GROUND_ROLL',
   massKg:mass,massLimits:massLimits(mass),iasKt:ias,tasKt:air.tasKt,mach:air.mach,
   configuration:{flapActual:flap,gear,pitchDeg:pitch},
   aero:{dynamicPressurePa:air.dynamicPressurePa,cl,clMax,cd0,cd,dragN,liftN,weightN:weight,
    stallTasKt,stallEasKt,stallIasKt,stallKt:stallIasKt},
   propulsion:{enginesRunning:running.length,thrustN,thrustLbf:thrustN/4.448221615},
   ground:{normalLoadN,rollingResistanceN,rollingResistanceCoefficient:ASSUMPTIONS.groundRollingResistanceCoefficient},
   performance:{netForceN,accelerationMps2,accelerationKtSec:accelerationMps2/KT},
   quality:'INFERRED_TRAINING_MODEL_PENDING_EPFSI_AFМ_VALIDATION'};
 }
 function evaluate(input){
  if(!input||!Array.isArray(input.engines)||input.engines.length!==2)throw Error('TWO_ENGINE_OBSERVATIONS_REQUIRED');
  const mass=massValue(input);
  const ias=clamp(finite(input.iasKt,180),45,450),alt=finite(input.altitudeFt,0);
  const flap=clamp(finite(input.flapActual,0),0,40),gear=String(input.gear||'UP').toUpperCase();
  const oat=Number.isFinite(input.oatC)?input.oatC:null;
  // The air-data conversion is independent of engine availability.
  const air=airData(ias,alt,oat),atm=air.atmosphere;
  const {mach,tasKt:tas,tasMps:v,dynamicPressurePa:q}=air;
  const weight=mass*G;
  const bank=clamp(finite(input.bankDeg,0),-65,65),bankRad=bank*Math.PI/180;
  const cosBank=Math.max(.4226182617,Math.cos(bankRad));
  const load=1/cosBank;
  const clMax=clamp(finite(input.clMax,interpolateFlapClMax(flap)),.5,4);
  // Compute the lift actually available, not an impossible lift coefficient
  // above CLmax. This is the physical distinction between a stall cue and
  // the loss of vertical support after the wing reaches its lift limit.
  const requiredLiftN=weight*load;
  const requiredCl=requiredLiftN/Math.max(1,q*PROFILE.wingAreaM2);
  const cl=Math.min(requiredCl,clMax);
  const liftN=q*PROFILE.wingAreaM2*cl;
  const liftDeficitN=Math.max(0,requiredLiftN-liftN);
  // Vertical acceleration is the unresolved vertical component of lift
  // against weight. Bank load is included through cos(bank); no arbitrary
  // fixed sink rate is injected by this engine model.
  const verticalAccelerationMps2=(liftN*cosBank-weight)/mass;
  const stallCondition=requiredCl>clMax+1e-6;
  const stallMarginKt=ias-(Math.sqrt(2*weight*load/(atm.rho*PROFILE.wingAreaM2*clMax))/KT*
   Math.sqrt(atm.sigma));
  const cd0=ASSUMPTIONS.cleanCd0+interpolateFlapCd0(flap)+(gear==='DOWN'?ASSUMPTIONS.gearDeltaCd0:gear==='TRANSIT'?ASSUMPTIONS.gearDeltaCd0*.5:0);
  const cd=cd0+ASSUMPTIONS.inducedK*cl*cl;
  const dragN=q*PROFILE.wingAreaM2*cd;
  const running=input.engines.filter(e=>e&&e.running===true);
  const thrustN=running.reduce((sum,e)=>{
   const n1=clamp(finite(e.n1Percent,ASSUMPTIONS.engineIdleN1),0,105);
   const ram=clamp(1-ASSUMPTIONS.ramMachFactor*mach,.55,1.05);
   const lapse=Math.pow(Math.max(.03,atm.sigma),ASSUMPTIONS.thrustDensityExponent)*ram;
   return sum+PROFILE.ratingLbf*4.448221615*n1Fraction(n1)*lapse;
  },0);
  const flightPath=clamp(finite(input.flightPathAngleDeg,0),-15,15)*Math.PI/180;
  const alongGravity=weight*Math.sin(flightPath);
  const excess=thrustN-dragN-alongGravity;
  const accelMps2=excess/mass;
  const excessPowerW=(thrustN-dragN)*v;
  const maxRocMps=stallCondition?0:Math.max(0,excessPowerW/weight);
  const maxRocFpm=maxRocMps*FTPM;
  const stallTasMps=Math.sqrt(2*weight*load/(atm.rho*PROFILE.wingAreaM2*clMax));
  const stallTasKt=stallTasMps/KT;
  const stallEasKt=stallTasKt*Math.sqrt(atm.sigma);
  // Convert the stall-point impact pressure back to sea-level calibrated speed.
  // IAS is represented by CAS here; instrument/position error is not modeled.
  const stallMach=stallTasMps/Math.sqrt(1.4*287.05287*atm.tempK);
  const stallImpactPa=atm.pressurePa*(Math.pow(1+.2*stallMach*stallMach,3.5)-1);
  const stallCasMach=Math.sqrt(5*(Math.pow(stallImpactPa/101325+1,2/7)-1));
  const stallIasKt=stallCasMach*Math.sqrt(1.4*287.05287*288.15)/KT;
  const stallKt=stallIasKt;
  const actualRocFpm=finite(input.commandedVsFpm,0);
  const achievableVsFpm=actualRocFpm>0?Math.min(actualRocFpm,maxRocFpm):actualRocFpm;
  return {
   schema:'B737_EPFSI_PHYSICAL_PERFORMANCE_V1',source:'ENGINEERING_INFERENCE_NOT_AFМ',
   profile:PROFILE,assumptions:ASSUMPTIONS,altitudeFt:alt,massKg:mass,massLimits:massLimits(mass),iasKt:ias,tasKt:tas,mach,
   atmosphere:atm,airdata:{iasCasKt:ias,mach,tasKt:tas},configuration:{flapActual:flap,gear,bankDeg:bank,loadFactor:load},
   aero:{dynamicPressurePa:q,cl,clMax,clRequired:requiredCl,cd0,cd,dragN,
    liftN,requiredLiftN,liftDeficitN,verticalAccelerationMps2,
    stallCondition,stallMarginKt,stallKt,stallIasKt,stallEasKt,stallTasKt},
   propulsion:{enginesRunning:running.length,thrustN,thrustLbf:thrustN/4.448221615},
   performance:{excessPowerW,excessThrustN:thrustN-dragN,maxRocFpm,
    achievableVsFpm:stallCondition?Math.min(0,actualRocFpm):achievableVsFpm,
    accelerationKtSec:accelMps2/KT},
   quality:'INFERRED_TRAINING_MODEL_PENDING_EPFSI_AFМ_VALIDATION'
  };
 }
 return Object.freeze({PROFILE,ASSUMPTIONS,atmosphere,airData,interpolateFlapCd0,interpolateFlapClMax,n1Fraction,evaluateGround,evaluate});
});
