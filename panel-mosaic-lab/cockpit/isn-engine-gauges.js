(function(){
 'use strict';
 const model=window.B737ISNEngineGaugeModel,ns='http://www.w3.org/2000/svg';
 if(!model)return;
 // At initial cold-dark boot the stationary N2 spools read zero.
 // EGT must not be fabricated as zero: hot metal cools toward ambient.
 // A subsequent ISN observation always replaces this fallback.
 const initialColdDark=Object.freeze({engines:{
  engine1:{n2:{value:0},egt:{value:null}},
  engine2:{n2:{value:0},egt:{value:null}}
 }});
 let layer=null,last=initialColdDark;
 const readings=new Map(model.eisGauges.map(spec=>[spec.id,{value:null,source:'PARKED_NO_DATA'}]));
 const parts=new Map();
 const element=(parent,tag,attrs={})=>{const node=document.createElementNS(ns,tag);
  for(const [key,value]of Object.entries(attrs))node.setAttribute(key,String(value));
  parent.append(node);return node;
 };
 function mount(){const piece=document.querySelector('#region-main .texture-piece[data-piece="engine"]');
  if(!piece)return;
  if(layer?.parentNode===piece)return;
  if(layer)layer.remove();
  parts.clear();
  const svg=element(piece,'svg',{'data-isn-engine-gauges':'EIS-SINGLE-LINE-0001',viewBox:'0 0 1235 1274',
   role:'img','aria-label':'Sixteen EIS peripheral single-line gauge pointers'});
  svg.classList.add('isn-engine-gauges');
  for(const spec of model.eisGauges){
   const group=element(svg,'g',{'data-gauge':spec.id});
   const pointer=element(group,'g',{'data-pointer':'',transform:`translate(${spec.cx} ${spec.cy}) rotate(${spec.start})`});
   element(pointer,'line',{x1:0,x2:0,y1:-(spec.radius+spec.gap),y2:-(spec.radius+spec.gap+spec.length),
    stroke:model.needle.color,'stroke-width':spec.width,'stroke-linecap':model.needle.linecap});
   // The independent dot-matrix renderer owns all EIS numeric fields.
   parts.set(spec.id,{group,pointer});
  }
  layer=svg;paint();
  window.performance?.mark?.('b737:eis-needles-mounted');
 }
 function paintHydraulics(spec,part){
  const bank=spec.engine==='engine1'?'A':'B';
  const value=window.B737HydraulicNeedleSourceV1?.get?.()?.[bank]??null;
  const angle=window.B737HydraulicGaugeCalibrationV2?.angle(bank,value)??null;
  const source=angle===null?'UNAVAILABLE':'ATA29_INDICATION_TRAINING_PROJECTION';
  const prev=readings.get(spec.id);
  if(prev.value!==value||prev.source!==source)readings.set(spec.id,{value,source});
  if(part.group.dataset.source!==source)part.group.dataset.source=source;
  const visibility=angle===null?'hidden':'visible';
  if(part.pointer.getAttribute('visibility')!==visibility)part.pointer.setAttribute('visibility',visibility);
  if(angle===null)return;
  const transform=`translate(${spec.cx} ${spec.cy}) rotate(${angle})`;
  if(part.pointer.getAttribute('transform')!==transform)part.pointer.setAttribute('transform',transform);
 }
 function refreshHydraulics(){
  if(!layer)return;
  for(const spec of hydSpecs)paintHydraulics(spec,parts.get(spec.id));
 }
 const hydSpecs=model.eisGauges.filter(spec=>spec.signal==='hydPressure');
 function paint(){if(!layer)return;
  for(const spec of model.eisGauges){
   const reading=readings.get(spec.id),part=parts.get(spec.id);
   if(spec.signal==='hydPressure'){paintHydraulics(spec,part);continue;}
   const degrees=model.eisAngle(spec,reading.value)??spec.start;
   part.pointer.setAttribute('transform',`translate(${spec.cx} ${spec.cy}) rotate(${degrees})`);
   part.group.dataset.source=reading.source;
  }
 }
 function setReading(engine,signal,value,source='EXPLICIT_TRAINER_OR_SOURCE'){
  const spec=model.eisGauges.find(g=>g.engine===engine&&g.signal===signal);
  if(!spec||!Number.isFinite(value))throw Error('Known EIS gauge and finite value required');
  readings.set(spec.id,{value,source});
 }
 function render(indications){
  if(window.B737UnifiedEngineIndicationsV2?.ownsPresentation?.())return;
  last=indications||last;
  for(const spec of model.eisGauges){if(spec.signal==='hydPressure')continue;const value=last?.engines?.[spec.engine]?.[spec.signal]?.value;
   if(Number.isFinite(value))setReading(spec.engine,spec.signal,value,'ISN_START_SOURCE');
  }
  paint();
 }
 function observeECU(live){
  // Raw ECU samples are boot fallback only; electrical/CB/sensor gates
  // belong to the installed indication backend, not this SVG layer.
  if(window.B737UnifiedEngineIndicationsV2?.ownsPresentation?.())return;
  const paths={n1:'n1Percent',n2:'n2Percent',egt:'egtC',fuelFlow:'fuelFlowKgHr',
   oilPressure:'oil.pressurePsi',oilTemperature:'oil.temperatureC'};
  for(const spec of model.eisGauges){
   const path=paths[spec.signal];if(!path)continue;
   const value=path.split('.').reduce((obj,key)=>obj?.[key],live?.engines?.[spec.engine]);
   if(Number.isFinite(value))setReading(spec.engine,spec.signal,value,'UNIFIED_ECU_OBSERVATION');
  }
  mount();paint();
 }
 window.addEventListener('b737:cockpit-mounted',mount);
 window.addEventListener('b737:isn-start-indications',event=>{render(event.detail);mount();});
 window.addEventListener('b737:unified-ecu-observation',event=>{
  const profiler=window.B737InteractionProfilerV1,started=profiler?performance.now():0;
  try{observeECU(event.detail);}
  finally{if(profiler)profiler.markWork('ECU listener EIS pointers fallback',performance.now()-started);}
 });
 window.B737EISNeedlesV1=Object.freeze({
  getSpecs:()=>model.eisGauges.map(spec=>({...spec})),
  getReadings:()=>Object.fromEntries([...readings].map(([id,r])=>[id,{...r}])),
  setReading:(engine,signal,value)=>{if(signal!=='hydPressure'){setReading(engine,signal,value);paint();}},mount,refreshHydraulics
 });
 render(last);
 if(document.querySelector('#region-main'))mount();
})();
