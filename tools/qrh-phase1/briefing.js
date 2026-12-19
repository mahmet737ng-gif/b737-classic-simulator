/* Scenario lesson objectives. Not checklist instructions and not for flight. */
(function(root,factory){const v=factory();if(typeof module==='object'&&module.exports)module.exports=v;else root.B737QRHBriefingV1=v;})(typeof globalThis==='undefined'?this:globalThis,function(){
 'use strict';
 const phases={GROUND:'On the ground',PREFLIGHT:'Preflight',TAXI:'Taxi',TAKEOFF:'Takeoff',CLIMB:'Climb',CRUISE:'Cruise',DESCENT:'Descent',APPROACH:'Approach',FINAL:'Final approach',LANDING:'Landing','ENGINE START':'Engine start',HOLDING:'Holding'};
 const specific={
  'bleed-trip-off':[['Keep flightpath and crew duties stable while identifying which bleed/pack path was lost.','Use the matching QRH item and cross-check air supply and cabin trend.'], 'The crew identifies the affected side, verifies the remaining air source, and agrees on further action from the QRH.'],
  'cabin-altitude-warning-or-rapid-depressurization':[['Identify the cabin altitude and differential-pressure trends as separate from aircraft altitude.','Coordinate aircraft control and the applicable QRH response.'], 'The crew recognizes that cabin pressure is changing, distributes duties, and states how it will confirm a safe cabin/flight trend.'],
  'loss-of-both-engine-driven-generators':[['Separate generation and distribution loss from engine-thrust loss.','Use the QRH and verify which essential instruments and standby feeds remain.'], 'The crew identifies the electrical condition without misdiagnosing an engine failure.'],
  'bus-off':[['Identify which main source dropped and which transfer feed remains.','Use the QRH and verify actual powered equipment before assuming a bus is unavailable.'],'The crew distinguishes the failed source from consumers still powered by transfer.'],
  'fuel-pump-low-pressure':[['Identify the affected pump and distinguish switch position from fuel pressure.','Use the QRH and check whether engine feed is still available.'], 'The crew identifies the loss of one pump and verifies the remaining fuel-feed path.'],
  'crossfeed-selector-inoperative':[['Compare selector demand to the actual valve response.','Use the QRH and determine whether an opposite-tank feed is available.'], 'The crew detects a command/position disagreement and does not assume crossfeed is supplying an engine.'],
  'pack-trip-off-300-500':[['Identify the affected pack and what conditioned-air supply remains.','Review the matching effectivity in the QRH and monitor the cabin.'], 'The crew identifies the pack trip without misdiagnosing a simultaneous engine-bleed failure.'],
  'pack-737-400':[['Identify which pack channel stopped contributing.','Use the -400 QRH item and cross-check the remaining supply.'], 'The crew distinguishes the pack shutdown from other causes of temperature or cabin changes.'],
  'duct-overheat':[['Identify the affected duct and compare temperature-control behavior with pack operation.','Refer to the matching QRH item.'], 'The crew distinguishes distribution overheat from a loss of pack or engine bleed flow.'],
  'zone-temp-737-400':[['Identify the affected zone rather than assuming the whole air system failed.','Use the -400 QRH item and cross-check the other zones.'], 'The crew confirms the isolated zone response and monitors unaffected systems.']
 };
 const generic={
  PROCEDURE:[['Identify the condition for using the procedure.','Brief crew responsibilities and follow the applicable QRH item.'],'The crew states the conditions for completing the procedure and verifies them against indications.'],
  CONFIGURATION:[['Compare the actual aircraft configuration to the expected phase.','Use the matching QRH item and verify the resulting state.'],'The crew finds the configuration mismatch and independently checks the corrected state.'],
  BRANCH:[['Identify the observed condition and select the applicable QRH branch.','Separate confirmed facts from indications that could have multiple causes.'],'The crew chooses the applicable branch and states what evidence supports it.'],
  FAULT:[['Identify the affected system and its remaining resources.','Use the matching QRH item and cross-check actual indications after each intervention.'],'The crew identifies the affected system, verifies remaining capability, and states any resulting limitation.'],
  CONDITION:[['Cross-check the indications and aircraft phase before identifying the condition.','Use the matching QRH item and monitor the affected indications.'],'The crew identifies the condition without assuming an unrelated component has failed.']
 };
 const phaseOf=item=>phases[item?.phase]||String(item?.phase||'');
 const n=x=>typeof x==='number'&&Number.isFinite(x);
 const number=x=>Math.round(x).toLocaleString('en-US');
 function build(item){
  if(!item?.state)return null;
  const s=item.state,r=item.rpl?.row,phase=phaseOf(item),sections=Array.isArray(s.routePlan)?s.routePlan:[];
  const route=sections.map((j,i)=>[i&&sections[i-1].exit===j.entry?null:j.entry,j.airway,j.exit].filter(Boolean).join(' ')).join(' ');
  const [tasks,outcome]=specific[item.id?.replace(/^qrh06-/,'')]||generic[item.failure?.kind]||generic.CONDITION;
  const altitude=n(s.altitudeFt)?number(s.altitudeFt)+' ft':null,speed=n(s.iasKt)?number(s.iasKt)+' KIAS':null;
  const fix=s.fromFix&&s.toFix?s.fromFix+' → '+s.toFix:s.toFix||s.fromFix||null;
  const reference=[item.chapter,item.section&&'QRH '+item.section].filter(Boolean).join(' · ');
  const event=s.startTrigger==='ON_LOAD'?'After the starting cockpit and FMC plan are verified':'On instructor release, after cockpit and FMC plan verification';
  const narrative=[s.callsign,[s.origin,s.destination].filter(Boolean).join(' → '),phase,fix,altitude,speed].filter(Boolean).join(' · ');
  return {phase,narrative,route:r?.route||route,fix,altitude,speed,reference,event,
   filedSid:r?.sid||null,filedStar:r?.star||null,story:item.briefingFa||'',cue:item.cueFa||'',tasks:[...tasks],outcome};
 }
 return Object.freeze({build});
});
