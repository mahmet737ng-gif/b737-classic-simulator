 if(seat==='CAPT')window.B737QrhCduRoutePortV1=Object.freeze({
  execute(draft,stage){
   if(new URLSearchParams(parent.location.search).has('crewRoom')||/^#room=/.test(parent.location.hash)||
      parent.document.documentElement.dataset.unifiedWelcome!=='entered'||
      parent.B737UnifiedFlightScenarioV1?.getDiagnostics?.()?.active!==true)
    throw Error('QRH routing requires a local active cockpit.');
   const electric=parent.B737ISNCockpitV1?.getElectricalState?.();
   if(!electric||parent.B737ElectricalV7?.evaluate(electric)?.bus?.transfer1!==true)
    throw Error('Captain CDU power is unavailable. Power the CDU before loading its route.');
   if(!draft||typeof stage!=='function'||state.routeActivated||state.routeActivationArmed||
      Object.keys(state.pending||{}).length||Object.keys(state.stagedRoute||{}).length||
      state.active?.DEST||state.navdbActive||state.stage5Committed)
    throw Error('A CDU route or modification already exists. Open a fresh local cockpit.');
   const oldPage=state.page,oldSub=state.subpage,oldScratch=state.scratch,oldMessage=state.message;
   const oldEvidence=state.navFixEvidence,oldAirways=state.verifiedAirwayEntries,oldTo=state.verifiedToEntries;
   const rev=state.routeRevision||0;
   try{
    state.stagedRoute=structuredClone(draft.fields);state.navFixEvidence=structuredClone(draft.evidence||{});
    state.verifiedAirwayEntries=structuredClone(draft.airways||{});state.verifiedToEntries=structuredClone(draft.tos||{});
    state.scratch='';state.message='';core.choose(state,pages,'RTE');update();
    stage();
    originalKey('CDU_CAPT_LSK_R6');
    if(!state.routeActivationArmed)throw Error('CDU ACTIVATE was not accepted.');
    originalKey('CDU_CAPT_EXEC');
    const result=session.snapshot();
    if(result?.routeActivated!==true||result.routeRevision!==rev+1||
      Object.entries(draft.fields).some(([k,v])=>result.active?.[k]!==v))
     throw Error('CDU EXEC readback differs from the briefing route.');
    core.choose(state,pages,'LEGS');update();return result;
   }catch(e){
    if(!state.routeActivated){
     parent.B737CduSgRouteV1?.erase?.();
     state.stagedRoute={};state.pending={};state.routeActivationArmed=false;
     state.navFixEvidence=oldEvidence||{};state.verifiedAirwayEntries=oldAirways||{};state.verifiedToEntries=oldTo||{};
     state.page=oldPage;state.subpage=oldSub;state.scratch=oldScratch;state.message=oldMessage;update();
    }
    throw e;
   }
  }
 });
