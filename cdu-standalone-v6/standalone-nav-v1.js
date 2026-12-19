/* Attach the existing CDU reference adapter to a local, isolated standalone route owner. */
(function(w){
 'use strict';
 if(w.parent!==w||!w.document.getElementById('standalone-flight-controls'))return;
 const shared=w.B737CduSgRouteV1;
 if(!shared||typeof w.B737StandaloneSgFactoryV1!=='function')return;
 let adapter=null;
 function sync(snapshot){
  const bridge=w.B737CduSgBridgeV1,converter=w.B737UnifiedSGSourceGeometryV1;
  if(snapshot?.connected!==true||!bridge||!converter){
   if(adapter){adapter.detach();adapter=null;delete w.CDU_SG_API;w.updateStage5View?.();}
   return;
  }
  // The bank sets shared CONNECTED immediately before marking UI status.
  if(adapter||typeof state!=='object'||typeof core!=='object')return;
  adapter=w.B737StandaloneSgFactoryV1(state,core,w.CDU_PAGES,bridge,shared,()=>w.updateStage5View?.(),converter);
  w.CDU_SG_API=adapter;
  adapter.attach();w.updateStage5View?.();
 }
 shared.subscribe(sync);
})(window);
