/* B737 Classic EADI speed tape — event-driven read-only integration and paint.
 * FCOM 10.30.13–15, 10.40.6–8; uses independent CAPT ADC1 / FO ADC2.
 * Existing EADI geometry, photo overlay, attitude and FMA stay untouched.
 * No synthetic IAS, V1, VR, VREF, stick-shaker or flap limit is published.
 */
(function(root,factory){
 'use strict';
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 if(root?.document){root.B737UnifiedSpeedTapeV1=api;api.bind(root);}
})(typeof window==='object'?window:null,function(){
 'use strict';
 const VERSION='EADI-SPEED-TAPE-0015';
 const COLOR=Object.freeze({white:'#f4f4f3',green:'#16bf62',magenta:'#dc36df',
  yellow:'#dfc53c',red:'#d44747',black:'#000000'});
 const WIDTH=900,HEIGHT=720,TAPE={left:57,right:256,top:172,bottom:612,axis:199,centerY:391,pxPerKt:5.2};
 // Reference: contiguous to the RIGHT of the white numeric speed scale.
 const POLE_X=TAPE.axis+2,POLE_WIDTH=12;
 // Reuse the exact placard-block height when anchoring the yellow buffer.
 const PLACARD_BLOCK_SIZE=12,PLACARD_BLOCK_GAP=3;
 const model=()=>typeof globalThis==='object'?globalThis.B737ClassicSpeedTapeEngineV1:null;
 let win=null,ready=false;
 const states={CAPT:null,FO:null},unsubscribers=[],expiry={CAPT:null,FO:null};
 const stamps={CAPT:null,FO:null},fingerprints={CAPT:new Map(),FO:new Map()};
 function validateSeat(seat){if(!['CAPT','FO'].includes(seat))throw Error('INVALID_EADI_SEAT');}
 function getState(seat){validateSeat(seat);return JSON.parse(JSON.stringify(states[seat]));}
 function getView(seat,displayState){
  validateSeat(seat);
  const view=model().view(states[seat]);
  const flight=win?.B737UnifiedFlightScenarioV1;
  const reduced=displayState??flight?.getDisplayState?.();
  // Avoid cloning the full flight/route object on every CAPT/FO paint.
  // Read legacy takeoffTrainingProfile only when it can affect the tape.
  if(reduced&&(reduced.preset!=='RUNWAY_READY'||reduced.airborne!==true))return view;
  const f=flight?.getState?.();
  // Instructor RUNWAY_READY only; never override a certified ADC limit.
  const envelope=f?.preset==='RUNWAY_READY'&&f?.airborne===true?
   f.aeroEnvelope:null;
  if(envelope?.takeoffTrainingProfile!==true)return view;
  return {...view,inFlight:true,trainingLowSpeed:{
   source:'INSTRUCTOR_AERO_PROXY_NOT_FCOM_DATA',
   stallKt:envelope.stallKt,
   stickShakerKt:envelope.stickShakerKt,
   minimumManeuverKt:envelope.minimumManeuverKt}};
 }
 // Render-only interpolation. Retarget from the current pose, never extrapolate.
 function createDisplayTrack({epsilon=.001,jump=30,maxDurationMs=110}={}){
  let from=null,target=null,start=0,end=0,stamp=null,observation=null;
  function sample(now){
   if(target===null||now>=end)return {value:target,moving:false};
   return {value:from+(target-from)*Math.max(0,Math.min(1,(now-start)/(end-start))),moving:true};
  }
  function update(value,now,{snap=false,maxMs=maxDurationMs,sampleKey}={}){
   if(!Number.isFinite(value)){from=target=stamp=observation=null;start=end=now;return sample(now);}
   if(snap||target===null||now<stamp||now-stamp>450||Math.abs(value-target)>jump){
    from=target=value;start=end=now;stamp=now;observation=sampleKey;return sample(now);
   }
   const elapsed=now-stamp;
   if(sampleKey!==undefined&&sampleKey!==observation){
    // Identical IAS readings still prove cadence while a pilot holds speed.
    // Repeated paints of the same observation must NOT change the cadence.
    stamp=now;observation=sampleKey;
   }
   if(Math.abs(value-target)<epsilon)return sample(now);
   from=sample(now).value;target=value;start=now;end=now+Math.max(35,Math.min(maxMs,elapsed||100));stamp=now;
   return sample(now);
  }
  return Object.freeze({sample,update,reset:()=>{from=target=stamp=observation=null;start=end=0;}});
 }
 const casTracks={CAPT:createDisplayTrack(),FO:createDisplayTrack()};
 const acceptedAdc={CAPT:null,FO:null};
 const visualNow=()=>win?.performance?.now?.()??0;
 // The scenario aircraft steps at 10 Hz, independently of the ~3 Hz
 // avionics packet. This faster observation is for presentation ONLY and
 // must correspond to this seat's fresh, healthy scenario-owned ADC.
 function presentationCasSample(adcRecord,scene,nowEpoch=Date.now()){
  const adc=adcRecord?.value,age=nowEpoch-adcRecord?.receivedAtMs;
  if(adcRecord?.quality!=='VALID'||adcRecord.origin!=='SIMULATOR_TELEMETRY'||
     adc?.source!=='FLIGHT_SCENARIO_V1_TRAINING'||adc.sensorValid===false||
     adc.failed===true||adc.powered===false||!Number.isFinite(adc.casKt)||
     !Number.isFinite(age)||age<0||age>1000||
     scene?.schema!=='B737_FLIGHT_SCENARIO_STATE_V1'||scene.paused===true||
     !Number.isFinite(scene.iasKt)||scene.iasKt<0||scene.iasKt>600||
     Math.abs(scene.iasKt-adc.casKt)>12)return null;
  return scene.iasKt;
 }
 function getRenderView(seat,requestFrame=()=>repaint(seat)){
  const now=visualNow();
  const scenario=win?.B737UnifiedFlightScenarioV1,scene=scenario?.getDisplayState?.();
  const view=getView(seat,scene);
  const paused=scene?scene.paused===true:scenario?.getDiagnostics?.()?.paused===true;
  // Loss of valid CAS and the 45-kt display floor take effect immediately.
  if(!Number.isFinite(view.casKt)||view.casKt<=45||paused||win?.document?.hidden===true){
   casTracks[seat].update(view.casKt,now,{snap:true});return view;
  }
  const adc=acceptedAdc[seat];
  const fast=view.provenance==='SIMULATOR_ADC'&&view.casKt===adc?.value?.casKt?
   presentationCasSample(adc,scene):null;
  // ADC-only renderers can receive the 250–300 ms packet cadence. Allow
  // interpolation over the observed cadence instead of stopping at 110 ms.
  const sampleKey=fast!==null?scene:adc??states[seat].adc.lastMs;
  const motion=casTracks[seat].update(fast??view.casKt,now,{maxMs:fast===null?320:110,sampleKey});
  if(motion.moving)requestFrame?.();
  if(motion.value===view.casKt)return view;
  const casKt=Math.max(45,motion.value),tapeCenterKt=Math.min(420,casKt);
  const range={minKt:tapeCenterKt-42,maxKt:tapeCenterKt+42};
  return {...view,casKt,tapeCenterKt,range,lowSpeedDefault:casKt<=45,
   commandedPosition:view.command?
    view.command.speedKt>range.maxKt?'ABOVE':view.command.speedKt<range.minKt?'BELOW':'ON_TAPE':null};
 }
 function repaint(seat){
  const eadi=win?.B737UnifiedEADIStage1;
  if(eadi?.requestPaint){eadi.requestPaint();return;}
  const display=eadi?.snapshot?.()?.stations?.[seat];
  if(display)eadi.setAttitude(seat,display.pitch,display.bank);
 }
 function dispatch(seat,event){
  validateSeat(seat);
  if(!states[seat])throw Error('SPEED_TAPE_NOT_BOUND');
  const payload=JSON.stringify(event);
  const last=fingerprints[seat].get(event.type);
  if(last===payload)return getView(seat);
  fingerprints[seat].set(event.type,payload);
  states[seat]=model().transition(states[seat],event);
  repaint(seat);return getView(seat);
 }
 function segment(ctx,x1,y1,x2,y2,color=COLOR.white,width=2){
  ctx.strokeStyle=color;ctx.lineWidth=width;ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.stroke();
 }
 function text(ctx,value,x,y,color=COLOR.white,size=25,align='right'){
  ctx.fillStyle=color;ctx.font='500 '+size+'px Arial, sans-serif';
  ctx.textAlign=align;ctx.textBaseline='middle';ctx.fillText(String(value),x,y);
 }
 function yFor(speed,view){return TAPE.centerY-(speed-view.tapeCenterKt)*TAPE.pxPerKt;}
 const magnifierHalfHeight=ref=>ref?36:33.5;
 function visible(y,padding=0){return y>=TAPE.top+padding&&y<=TAPE.bottom-padding;}
 function stripe(ctx,x,y,w,h){
  ctx.save();ctx.beginPath();ctx.rect(x,y,w,h);ctx.clip();
  ctx.fillStyle=COLOR.black;ctx.fillRect(x,y,w,h);
  for(let i=y-30;i<y+h+30;i+=16){
   segment(ctx,x,i,x+w,i+16,COLOR.red,6);
  }
  ctx.restore();
 }
 // FCOM 10.40.6: the flap/gear placard on the supplied Classic EADI
 // reference is a ladder of discrete RED SQUARE blocks with BLACK gaps.
 // This is deliberately different from the diagonal VMO/MMO barber pole.
 function placardBlocks(ctx,x,y,w,h){
  if(h<=0)return;
  const block=PLACARD_BLOCK_SIZE,gap=PLACARD_BLOCK_GAP;
  ctx.save();
  ctx.beginPath();ctx.rect(x,y,w,h);ctx.clip();
  ctx.fillStyle=COLOR.black;ctx.fillRect(x,y,w,h);
  ctx.fillStyle=COLOR.red;
  // Align the last full block to the placard boundary, then repeat upward.
  for(let top=y+h-block;top>y-block;top-=block+gap){
   ctx.fillRect(x,top,w,block);
  }
  ctx.restore();
 }
 // Every drum turns downward as CAS increases. Higher places move ONLY
 // in the final 1-kt interval before their respective carry (179→180,
 // 199→200); the same position function reverses naturally on deceleration.
 function drumFrames(ias){
  const speed=Math.max(45,ias);
  return [100,10,1].map(place=>{
   const digit=Math.floor(speed/place)%10;
   const phase=Math.max(0,Math.min(1,speed%place-(place-1)));
   return {digit,next:(digit+1)%10,phase};
  });
 }
 // A single, opaque three-drum aperture. Independent columns prevent the
 // rightmost digit from being clipped by the pointer or a neighboring drum.
 // The gap between glyphs exceeds the half window at rest, so adjacent
 // numerals appear only as clipped transitional fragments during a roll.
 function magnifiedDigits(ctx,view,write,ref){
  const y=TAPE.centerY,x=ref?99:91,edge=ref?TAPE.axis-19:TAPE.axis,
   tip=ref?TAPE.axis:TAPE.axis+14,h=magnifierHalfHeight(ref),
   top=y-h,bottom=y+h,arrow=ref?13:10;
  ctx.save();ctx.beginPath();ctx.moveTo(x,top);ctx.lineTo(edge,top);
  ctx.lineTo(edge,y-arrow);ctx.lineTo(tip,y);ctx.lineTo(edge,y+arrow);
  ctx.lineTo(edge,bottom);ctx.lineTo(x,bottom);ctx.closePath();
  ctx.fillStyle=COLOR.black;ctx.fill();ctx.strokeStyle=COLOR.white;ctx.lineWidth=2.5;ctx.stroke();
  const inset=4,usable=edge-x-2*inset,column=usable/3;
  const font=37,half=18,step=34;
  if(view.lowSpeedDefault){
   write('45',edge-7,y,COLOR.white,41,'right');
  }else{
   const frames=drumFrames(view.casKt);
   for(let i=0;i<frames.length;i++){
    const {digit,next,phase}=frames[i],left=x+inset+i*column,cx=left+column/2;
    ctx.save();ctx.beginPath();ctx.rect(left,y-half,column,half*2);ctx.clip();
    write(String(digit),cx,y+phase*step,COLOR.white,font,'center');
    if(phase>0)write(String(next),cx,y+(phase-1)*step,COLOR.white,font,'center');
    ctx.restore();
   }
  }
  ctx.restore();
 }
 function mark(ctx,label,value,view,color=COLOR.green,write,padding=9){
  if(!Number.isFinite(value))return;
  const y=yFor(value,view);if(!visible(y,padding))return;
  segment(ctx,214,y,228,y,color,3);
  if(write)write(label,234,y,color,23,'left');
  else text(ctx,label,234,y,color,18,'left');
 }
 function band(ctx,endSpeed,view,{x,w,direction,color='yellow',striped=false,placard=false}){
  if(!Number.isFinite(endSpeed))return;
  const endpoint=yFor(endSpeed,view);
  const y1=direction==='LOW'?Math.max(endpoint,TAPE.top):TAPE.top;
  const y2=direction==='LOW'?TAPE.bottom:Math.min(endpoint,TAPE.bottom);
  if(y2<=y1)return;
  if(placard)placardBlocks(ctx,x,y1,w,y2-y1);
  else if(striped)stripe(ctx,x,y1,w,y2-y1);
  else{
   ctx.fillStyle='rgba(218,183,55,.16)';ctx.fillRect(x,y1,w,y2-y1);
   segment(ctx,x,y1,x,y2,COLOR[color]||COLOR.yellow,2);
   segment(ctx,x+w,y1,x+w,y2,COLOR[color]||COLOR.yellow,2);
   if(visible(endpoint))segment(ctx,x,endpoint,x+w,endpoint,COLOR[color]||COLOR.yellow,2);
  }
 }
 // HIGH/flap buffer is an inverted L (┘): its stem TOUCHES the
 // RIGHT EDGE of the LAST red block, beginning at that block's CENTER.
 // The final block ends at maximumKt and is PLACARD_BLOCK_SIZE tall;
 // therefore the exact center is yFor(maximumKt) - blockSize/2.
 // There is ONLY a lower, inward/left-facing tooth: no upper tooth/fill.
 function flapBufferBracket(ctx,buffer,view){
  if(!buffer||!Number.isFinite(buffer.lowerKt)||
     !Number.isFinite(buffer.upperKt)||!Number.isFinite(buffer.bufferKt)||
     buffer.bufferKt<=0||buffer.lowerKt>=buffer.upperKt)return;
  const x=POLE_X+POLE_WIDTH,arm=12,
   upper=yFor(buffer.upperKt,view)-PLACARD_BLOCK_SIZE/2,
   lower=yFor(buffer.lowerKt,view);
  if(upper>TAPE.bottom||lower<TAPE.top)return;
  const yTop=Math.max(TAPE.top,upper),yBottom=Math.min(TAPE.bottom,lower);
  if(yBottom<=yTop)return;
  segment(ctx,x,yTop,x,yBottom,COLOR.yellow,3);
  if(visible(lower))segment(ctx,x-arm,lower,x,lower,COLOR.yellow,3);
 }
 // STALL buffer uses the SAME right-hand anchor and inward LEFT-facing
 // tooth as the flap buffer, except its tooth is at the UPPER boundary.
 // With x=POLE_X+POLE_WIDTH the tooth occupies the speed pole itself,
 // not the area outside the pole. Both speed bounds are verified inputs.
 function stallBufferBracket(ctx,minimumManeuverKt,stickShakerKt,view){
  if(!Number.isFinite(minimumManeuverKt)||
     !Number.isFinite(stickShakerKt)||
     minimumManeuverKt<=stickShakerKt)return;
  const x=POLE_X+POLE_WIDTH,arm=POLE_WIDTH,upper=yFor(minimumManeuverKt,view),
   lower=yFor(stickShakerKt,view);
  if(upper>TAPE.bottom||lower<TAPE.top)return;
  const yTop=Math.max(TAPE.top,upper),yBottom=Math.min(TAPE.bottom,lower);
  if(yBottom<=yTop)return;
  segment(ctx,x,yTop,x,yBottom,COLOR.yellow,3);
  if(visible(upper))segment(ctx,x-arm,upper,x,upper,COLOR.yellow,3);
 }
 function draw(ctx,view,style={}){
  if(!view||view.schema!=='B737_CLASSIC_SPEED_TAPE_VIEW_V1')return;
  const ref=style.reference===true&&!!style.glyph;
  const write=(value,x,y,color=COLOR.white,size=25,align='right')=>{
   if(ref)style.glyph.canvas(ctx,value,x,y,size,color,align,.94);
   else text(ctx,value,x,y,color,size,align);
  };
  ctx.save();
  // Layer uses the reserved speedTape canvas region; FMA and attitude windows
  // have their own independent rendering and fixed center datum.
  ctx.beginPath();ctx.rect(TAPE.left,TAPE.top-2,TAPE.right-TAPE.left,TAPE.bottom-TAPE.top+4);ctx.clip();
  if(view.casKt===null){
   if(view.flags.SPD)write('SPD',TAPE.axis-20,TAPE.centerY,COLOR.yellow,35,'center');
   ctx.restore();return;
  }
  const low=view.range.minKt,high=view.range.maxKt;
  // White scale at 20-kt numeric intervals, fine subdivisions every 10 kt.
  for(let k=40;k<=420;k+=10){
   if(k<low-3||k>high+3)continue;
   const y=yFor(k,view);
   segment(ctx,TAPE.axis-(ref?18:k%20===0?31:17),y,TAPE.axis,y,COLOR.white,ref?3.3:2.6);
  }
  // The moving tape is behind the magnifier: crop the ink at its exact
  // edges rather than swapping entire labels on/off based on their baseline.
  // Use one union clip, so both standard and reference glyphs reveal a row
  // of ink at a time in either direction, without touching the drum itself.
  const magnified=view.rollingDigitsVisible||view.lowSpeedDefault;
  ctx.save();
  if(magnified){
   const h=magnifierHalfHeight(ref),top=TAPE.top-2,bottom=TAPE.bottom+2,w=TAPE.right-TAPE.left;
   ctx.beginPath();
   ctx.rect(TAPE.left,top,w,TAPE.centerY-h-top);
   ctx.rect(TAPE.left,TAPE.centerY+h,w,bottom-TAPE.centerY-h);
   ctx.clip();
  }
  for(let k=40;k<=420;k+=20)
   if(k>=low-8&&k<=high+8&&!(view.lowSpeedDefault&&k===40))
    write(k,TAPE.axis-(ref?26:40),yFor(k,view),COLOR.white,ref?40:30,'right');
  ctx.restore();
  segment(ctx,TAPE.axis,TAPE.top,TAPE.axis,TAPE.bottom,'#e5e9e9',2.5);
  if(ref)for(const y of [TAPE.top,TAPE.bottom])segment(ctx,87,y,242,y,COLOR.white,3);
  const m=view.marks;
  // The LOWER RED stick-shaker barber pole and its caution buffer do not
  // appear on a confirmed GROUND state. Unknown phase is not assumed ground.
  const showLowSpeedBand=view.inFlight!==false;
  if(showLowSpeedBand){
   stallBufferBracket(ctx,m.minimumManeuverKt,m.stickShakerKt,view);
   band(ctx,m.stickShakerKt,view,{x:POLE_X,w:POLE_WIDTH,direction:'LOW',striped:true});
  }
  // Scenario-only training envelope, not source-verified FCOM/FCC limits.
  const trainer=view.trainingLowSpeed;
  if(showLowSpeedBand&&!Number.isFinite(m.stickShakerKt)&&
     trainer?.source==='INSTRUCTOR_AERO_PROXY_NOT_FCOM_DATA'&&
     Number.isFinite(trainer.stickShakerKt)&&
     Number.isFinite(trainer.minimumManeuverKt)){
   stallBufferBracket(ctx,trainer.minimumManeuverKt,trainer.stickShakerKt,view);
   band(ctx,trainer.stickShakerKt,view,{x:POLE_X,w:POLE_WIDTH,direction:'LOW',striped:true});
  }
  if(showLowSpeedBand&&ref&&Number.isFinite(m.stickShakerKt)&&visible(yFor(m.stickShakerKt,view)))
   segment(ctx,POLE_X,yFor(m.stickShakerKt,view),POLE_X+20,yFor(m.stickShakerKt,view),COLOR.red,4);
  const highYellow=m.highSpeedBuffetKt??m.nextFlapPlacardKt;
  band(ctx,highYellow,view,{x:234,w:15,direction:'HIGH'});
  band(ctx,m.maximumOperatingKt,view,{x:POLE_X,w:POLE_WIDTH,direction:'HIGH',
   placard:ref||view.maxLimitReason==='FLAPS'||view.maxLimitReason==='GEAR',
   striped:!ref&&view.maxLimitReason==='VMO_MMO'});
  // Instructor gear/flap states are presentation overlays, not verified
  // aircraft configuration and never control AFDS or the autothrottle.
  // The stricter of overlapping visual gear/flap limits is drawn.
  const trn=m.trainingOperatingLimit;
  if(Number.isFinite(trn?.maximumKt)){
   band(ctx,trn.maximumKt,view,{x:POLE_X,w:POLE_WIDTH,direction:'HIGH',placard:true});
  }
  // Draw on top of red blocks so the attachment at the center of the
  // last block is continuous, with no 8px horizontal air gap.
  flapBufferBracket(ctx,m.flapBuffer,view);
  if(Number.isFinite(m.flapsUpKt)){
   const y=yFor(m.flapsUpKt,view);
   if(visible(y,9)){
    ctx.strokeStyle=COLOR.green;ctx.lineWidth=3;ctx.beginPath();ctx.arc(ref?205:212,y,10,0,Math.PI*2);ctx.stroke();
   }
  }
  mark(ctx,'F',m.retractKt,view,COLOR.green,ref?write:null);
  mark(ctx,'R',m.vrefKt,view,COLOR.green,ref?write:null);
  // FCOM 10.30.13 / 10.40.7: green –1 at the selected speed.
  // Outside the scale fit, replace it with a two-line digital V1 at the top.
  const v1OffScale=Number.isFinite(m.v1Kt)&&!(m.v1Kt>=low&&m.v1Kt<=high&&visible(yFor(m.v1Kt,view),7));
  if(Number.isFinite(m.v1Kt)){
   const y=yFor(m.v1Kt,view);
   if(m.v1Kt>=low&&m.v1Kt<=high&&visible(y,7))
    mark(ctx,'1',m.v1Kt,view,COLOR.green,ref?write:null,7);
   else{
    write('V1',TAPE.axis+50,TAPE.top+17,COLOR.green,21,'right');
    write(Math.round(m.v1Kt),TAPE.axis+50,TAPE.top+39,COLOR.green,21,'right');
   }
  }
  // VR and VREF both use an R cue, but takeoff VR is not a VREF reference.
  mark(ctx,'R',m.vrKt,view,COLOR.green,ref?write:null);
  // Trend arrow: the pure engine handles 4-kt/3-kt hysteresis.
  if(view.trend){
   const target=Math.max(TAPE.top,Math.min(TAPE.bottom,yFor(view.trend.predictedKt,view)));
   const tipDirection=target<TAPE.centerY?-1:1;
   const x=ref?189:207;
   segment(ctx,x,TAPE.centerY,x,target,COLOR.green,ref?4:3);
   if(ref){
    ctx.beginPath();ctx.moveTo(x,target);ctx.lineTo(x-10,target-tipDirection*15);
    ctx.lineTo(x+10,target-tipDirection*15);ctx.closePath();ctx.fillStyle=COLOR.green;ctx.fill();
   }else{
    segment(ctx,x,target,x-5,target-tipDirection*9,COLOR.green,2);
    segment(ctx,x,target,x+5,target-tipDirection*9,COLOR.green,2);
   }
  }
  // Only the active source appears: MCP or FMC, never concurrent bugs.
  if(view.command){
   const k=view.command.speedKt;
   if(view.commandedPosition==='ON_TAPE'){
    const y=yFor(k,view);
    if(ref)segment(ctx,199,y,241,y,'#ee43e7',5);
    else{
     segment(ctx,199,y-4,228,y-4,COLOR.magenta,3);
     segment(ctx,199,y+4,228,y+4,COLOR.magenta,3);
    }
   }else if(view.commandedPosition==='ABOVE'||view.commandedPosition==='BELOW'){
    // Outside the visible scale, the selected-speed bug becomes a number.
    const y=view.commandedPosition==='BELOW'?TAPE.bottom-14:TAPE.top+(v1OffScale?62:13);
    write(String(Math.round(k)),TAPE.axis+51,y,COLOR.magenta,23,'right');
   }
  }
  if(magnified)magnifiedDigits(ctx,view,write,ref);
  if(view.flags.SEL_SPD_INOP)write('SEL SPD',TAPE.axis-7,TAPE.top+45,COLOR.yellow,17,'right');
  if(view.flags.V1_INOP)write('V1',TAPE.axis+30,TAPE.top+46,COLOR.yellow,18,'left');
  if(view.flags.SPD_LIM)write('SPD LIM',TAPE.axis+38,TAPE.bottom-22,COLOR.yellow,17,'right');
  ctx.restore();
 }
 function cancelExpiry(seat){if(expiry[seat]!==null&&win?.clearTimeout)win.clearTimeout(expiry[seat]);expiry[seat]=null;}
 function observeAdc(seat,signal){
  validateSeat(seat);
  if(!signal||signal.quality==='UNKNOWN'||signal.quality==='STALE'){
   acceptedAdc[seat]=null;
   if(states[seat].adc.quality==='VALID')dispatch(seat,{type:'ADC_TIMEOUT',nowMs:Date.now()});
   return false;
  }
  if(signal.quality==='INVALID'||signal.value?.sensorValid===false||signal.value?.failed===true||signal.value?.powered===false){
   acceptedAdc[seat]=null;
   cancelExpiry(seat);dispatch(seat,{type:'ADC',valid:false});return true;
  }
  const value=signal.value;
  // Both approved simulator ingress (sensorValid) and explicitly owned
  // ADC topic publishers are valid. A missing sensorValid is not proof of
  // failure, but an explicit false is.
  if(signal.quality!=='VALID'||signal.origin!=='SIMULATOR_TELEMETRY'||
     value?.sensorValid===false||!Number.isFinite(value?.casKt)){acceptedAdc[seat]=null;return false;}
  const timeMs=signal.receivedAtMs??Date.now();
  if(stamps[seat]!==null&&timeMs<=stamps[seat])return false;
  stamps[seat]=timeMs;
  try{dispatch(seat,{type:'ADC',valid:true,casKt:value.casKt,timeMs,
   mach:Number.isFinite(value.mach)?value.mach:null,
   pressureAltitudeFt:value.pressureAltitudeFt??null});}
  catch(error){acceptedAdc[seat]=null;win?.console?.warn?.('EADI rejected ADC sample',error);return false;}
  acceptedAdc[seat]={...signal,receivedAtMs:timeMs};
  cancelExpiry(seat);
  // The avionics network refreshes unchanged ADC samples without dispatching
  // another event. Recheck the channel before expiring a stationary IAS,
  // otherwise a valid 0-kt ground sample disappears after two seconds.
  if(win?.setTimeout)expiry[seat]=win.setTimeout(()=>{
   expiry[seat]=null;
   const topic=seat==='CAPT'?'airdata.adc1':'airdata.adc2';
   const latest=win?.B737UnifiedAvionicsNetworkV1?.getSignal?.(topic);
   if(latest?.quality==='VALID'&&observeAdc(seat,latest))return;
   dispatch(seat,{type:'ADC_TIMEOUT',nowMs:Date.now()});
  },2100);
  return true;
 }
 function syncNetwork(){
  const bus=win?.B737UnifiedAvionicsNetworkV1;
  if(!bus?.getSignal)return false;
  for(const [seat,topic]of [['CAPT','airdata.adc1'],['FO','airdata.adc2']])
   observeAdc(seat,bus.getSignal(topic));
  return true;
 }
 function syncMcp(sample){
  const o=sample?.detail?.schema==='B737_MCP_AFDS_OUTPUT_V1'?
   sample.detail:win?.B737McpAFDSBridgeV1?.getOutput?.();
  if(o?.schema!=='B737_MCP_AFDS_OUTPUT_V1')return false;
  const selected=o.speedDisplayMode==='IAS'&&Number.isFinite(o.values?.speed)?o.values.speed:null;
  // An MCP Mach setting must be converted through genuine ADC performance
  // data before it can be placed on a CAS tape. Never interpret Mach as knots.
  const event={type:'MCP',powered:o.power,displayBlank:o.displayBlank?.speed===true,
   selectedCasKt:selected,vnavCommandCasKt:model().vnavCommandCasKt(o),speedDisplayMode:o.speedDisplayMode};
  for(const seat of ['CAPT','FO'])dispatch(seat,event);
  return true;
 }
 function observe(seat,event){return dispatch(seat,event);}
 function receiveChannel(event){
  const d=event.detail;
  if(!d||!['CAPT','FO','BOTH'].includes(d.seat)||!d.payload)return;
  const type={'b737:speed-tape-command-source':'COMMAND_AUTHORITY',
   'b737:speed-tape-fmc':'FMC','b737:speed-tape-limits':'LIMITS',
   'b737:speed-tape-configuration':'CONFIG','b737:speed-tape-failures':'FAILURES'}[event.type];
  if(!type)return;
  for(const seat of d.seat==='BOTH'?['CAPT','FO']:[d.seat])
   try{observe(seat,{...d.payload,type});}catch(error){win?.console?.warn?.('Speed Tape rejected unverified input',error);}
 }
 function bind(root){
  if(ready)return true;
  const engine=root.B737ClassicSpeedTapeEngineV1||model(),eadi=root.B737UnifiedEADIStage1;
  if(!engine?.initialState||!eadi?.registerLayer)return false;
  win=root;ready=true;
  for(const seat of ['CAPT','FO']){
   states[seat]=engine.initialState(seat);
   unsubscribers.push(eadi.registerLayer(seat,'speedTape',(ctx)=>draw(ctx,getRenderView(seat))));
  }
  // One shared authoritative CDU bank. No pending/scratchpad entry, mock
  // speed, or reference computed from aircraft motion reaches this cue.
  let takeoffFmc=null,lastTakeoffV1,lastLandingReference;
  const syncTakeoffReference=session=>{
   if(!takeoffFmc)return;
   const record=root.B737UnifiedAvionicsNetworkV1?.getSignal?.('fmc.computed');
   const fmc=record?.quality==='VALID'?record.value:null;
   const ref=String(session?.active?.V1??'');
   const n=/^\d{2,3}$/.test(ref)?Number(ref):null;
   const v1Kt=fmc?.failed!==true&&fmc?.operational!==false&&n!==null&&n>=40&&n<=399?n:null;
   if(lastTakeoffV1!==v1Kt){lastTakeoffV1=v1Kt;for(const seat of ['CAPT','FO'])dispatch(seat,{type:'FMC_TAKEOFF_REFERENCE',v1Kt});}
   const a=session?.active??{},speed=Number(a.VREF_SELECTED_KT),flap=Number(a.VREF_SELECTED_FLAPS);
   const usable=fmc?.operational===true&&fmc?.failed!==true&&Number.isFinite(speed)&&speed>=100&&speed<=250&&[15,30,40].includes(flap);
   const vrefKt=usable?speed:null,flaps=usable?flap:null,signature=JSON.stringify([vrefKt,flaps]);
   if(signature!==lastLandingReference){lastLandingReference=signature;for(const seat of ['CAPT','FO'])dispatch(seat,{type:'FMC_LANDING_REFERENCE',vrefKt,flaps});}
  };
  const connectTakeoffReference=()=>{
   const owner=root.B737UnifiedFmc;
   if(typeof owner?.subscribe!=='function'||owner===takeoffFmc)return;
   takeoffFmc=owner;
   unsubscribers.push(owner.subscribe(syncTakeoffReference));
  };
  connectTakeoffReference();
  root.addEventListener('b737:cockpit-mounted',connectTakeoffReference);
  // The Chapter 4 FCC report carries the verified *command* limits.
  // Do not confuse minimum AFDS speed with Chapter 10 minimum-maneuver
  // or stick-shaker red/yellow bands. Keep those sources independent.
  root.addEventListener('b737:speed-limit-fcc',e=>{
   const f=e.detail;
   if(f?.schema!=='B737_CH4_FCC_SPEED_LIMIT_SAMPLE_V1'||
     f.confirmed!==true||f.source!=='SIMULATED_FCC')return;
   const finite=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=600;
   const validGearState=['UP','DOWN','EXTENDING','RETRACTING'].includes(f.gearState);
   if(!validGearState&&![true,false].includes(f.gearExtended)||
      !finite(f.flapsPosition)||f.flapsPosition>40)return;
   for(const seat of ['CAPT','FO']){
    try{
     dispatch(seat,{type:'CONFIG',
      ...(validGearState?{gearState:f.gearState}:{gearExtended:f.gearExtended}),
      flapsPosition:f.flapsPosition});
     const previous=states[seat].limits;
     const data={type:'LIMITS',...previous,valid:true};
     const mapping={vmoMmoCasKt:'vmoMmoCasKt',
      gearPlacardKt:'gearPlacardKt',flapPlacardKt:'flapPlacardKt',
      minimumAfdsKt:'minimumSpeedKt'};
     for(const [target,source]of Object.entries(mapping)){
      if(f[source]===null) data[target]=null;
      else if(finite(f[source]))data[target]=f[source];
     }
     dispatch(seat,data);
    }catch(error){win?.console?.warn?.('CH4 speed-limit projection rejected',error);}
   }
  });
  // FCC GA target on both EADIs, independently of the MCP speed window.
  const receiveToga=detail=>{
   const active=Boolean(detail?.phase==='GA'&&Number.isFinite(detail?.targetSpeedKt));
   for(const seat of ['CAPT','FO'])dispatch(seat,{type:'TOGA_TARGET',
    source:'SIMULATED_FCC',active,targetSpeedKt:active?detail.targetSpeedKt:null});
  };
  // Read only: maneuver cues never publish ADC, stalls, or FCC targets.
  let cueSignature, takeoffClean=false;
  const updateManeuverCues=(scenario,toga)=>{
   const source=engine.TRAINING_CUE_SOURCE;
   if(!source)return;
   const observed=root.B737UnifiedAvionicsNetworkV1?.getSignal?.('flightcontext.state');
   const observedMass=observed?.quality==='VALID'?observed.value?.massKg:null;
   const validMass=w=>Number.isFinite(w)&&w>=30000&&w<=75000;
   // Raw mass from the trainer's live performance context; do not scrape the CDU.
   const massKg=validMass(observedMass)?observedMass:scenario?.massKg;
   const projection=(root.B737Final10ApproachPresetV1?.getLiveFlapOwnerState?.()??
    root.B737LEDevicesUnifiedLink?.getState?.())?.projection;
   const flapsPosition=projection?.tePosition??scenario?.flapActual;
   // INITIAL_CLIMB may remain the simulator phase after cleanup. Do not
   // resurrect a takeoff F cue when flaps are extended for a later approach.
   if(!scenario||!scenario.airborne)takeoffClean=false;
   else if(scenario.phase==='INITIAL_CLIMB'&&flapsPosition===0)takeoffClean=true;
   const event={type:'TRAINING_MANEUVER_CUES',source,active:false};
   if(scenario&&typeof scenario.airborne==='boolean'&&validMass(massKg)&&
      Number.isFinite(flapsPosition)&&flapsPosition>=0&&flapsPosition<=40){
    const brake=root.B737SpeedbrakeLever;
    const lever=brake?.get?.(),armed=brake?.stops?.find(s=>s.key==='ARMED')?.t;
    const flight=brake?.stops?.find(s=>s.key==='FLIGHT_DETENT')?.t;
    const spoilerFraction=scenario.airborne&&Number.isFinite(lever)&&Number.isFinite(armed)&&flight>armed?
     Math.max(0,Math.min(1,(lever-armed)/(flight-armed))):0;
    Object.assign(event,{active:true,massKg,flapsPosition,spoilerFraction,airborne:scenario.airborne,
     retractionPhase:scenario.phase==='TAKEOFF_ROLL'||
      (scenario.phase==='INITIAL_CLIMB'&&!takeoffClean)||
      (toga?.phase==='TO'&&!scenario.airborne&&scenario.phase==='GROUND_READY')||
      (toga?.phase==='GA'&&scenario.airborne)});
   }
   const signature=JSON.stringify(event);
   if(signature===cueSignature)return;
   cueSignature=signature;
   for(const seat of ['CAPT','FO'])dispatch(seat,event);
  };
  function syncTakeoffGround(scenario){
   const groundReady=typeof scenario?.airborne==='boolean'?
    scenario.phase==='GROUND_READY'&&scenario.airborne===false:null;
   for(const seat of ['CAPT','FO'])dispatch(seat,{type:'TAKEOFF_CUE_PHASE',groundReady});
  }
  const resetRenderMotion=()=>{for(const t of Object.values(casTracks))t.reset();};
  for(const name of ['b737:flight-scenario-loaded','b737:flight-scenario-stopped','b737:flight-scenario-paused'])
   root.addEventListener(name,resetRenderMotion);
  root.document?.addEventListener?.('visibilitychange',resetRenderMotion);
  const scenarioApi=root.B737UnifiedFlightScenarioV1;
  const fromLive=()=>updateManeuverCues(root.B737UnifiedFlightScenarioV1?.getDiagnostics?.()?.active===true?
   root.B737UnifiedFlightScenarioV1.getState?.():null,root.B737UnifiedTOGACh4V1?.getState?.());
  root.addEventListener('b737:flight-scenario-state',e=>{
   syncTakeoffGround(e.detail);
   updateManeuverCues(e.detail,root.B737UnifiedTOGACh4V1?.getState?.());
  });
  root.addEventListener('b737:flight-scenario-stopped',()=>{syncTakeoffGround(null);updateManeuverCues(null);});
  root.addEventListener('b737:toga-mode',e=>{receiveToga(e.detail);fromLive();});
  root.document?.addEventListener?.('b737:speedbrake-position',fromLive);
  if(scenarioApi?.getDiagnostics?.()?.active===true){syncTakeoffGround(scenarioApi.getState?.());fromLive();}
  const resetTracks=()=>{for(const seat of ['CAPT','FO'])casTracks[seat].reset();};
  root.addEventListener('b737:flight-scenario-loaded',resetTracks);
  root.addEventListener('b737:flight-scenario-stopped',()=>{resetTracks();receiveToga(null);});
  root.document?.addEventListener?.('visibilitychange',resetTracks);
  receiveToga(root.B737UnifiedTOGACh4V1?.getState?.());
  root.addEventListener('b737:mcp-afds-state',syncMcp);
  root.addEventListener('b737:avionics-data',e=>{
   if(['airdata.adc1','airdata.adc2'].includes(e.detail?.topic))syncNetwork();
   if(e.detail?.topic==='fmc.computed')syncTakeoffReference(takeoffFmc?.snapshot?.());
  });
  for(const kind of ['b737:speed-tape-command-source','b737:speed-tape-fmc','b737:speed-tape-limits',
   'b737:speed-tape-configuration','b737:speed-tape-failures'])
   root.addEventListener(kind,receiveChannel);
  root.addEventListener('b737:cockpit-mounted',()=>{syncMcp();syncNetwork()});
  root.addEventListener('b737:engine-indication-view',()=>{syncMcp();syncNetwork()});
  syncMcp();syncNetwork();
  return true;
 }
 return Object.freeze({VERSION,TAPE,COLOR,draw,drumFrames,bind,observe,getState,getView,
  syncMcp,syncNetwork,observeAdc,getRenderView,createDisplayTrack,presentationCasSample});
});
