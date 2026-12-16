/* FCOM SHI 4.10.8-9 — read-only compatibility display.
 * The Unified Autothrottle controller exclusively owns N1 and RETARD.
 * The former second 300ms engine controller is deliberately removed.
 */
(function(win){'use strict';
 const VERSION='LVLCHG-THRUST-CH4-0002';
 let last={mode:null,reason:'NOT_ACTIVE',commands:[]};
 function tick(){
  const m=win.B737McpAFDSBridgeV1?.getOutput?.();
  const guidance=win.B737UnifiedAutothrottleV1?.getState?.();
  const mode=m?.modes?.thrust;
  if(m?.power!==true||m.controls?.atArm!==true||m.togaActive||m.modes?.vertical!=='LVL_CHG')
   last={mode:null,reason:'INACTIVE',commands:[]};
  else if(mode==='ARM')last={mode,reason:'ARM · IDLE / THROTTLE SERVO RELEASED',commands:[]};
  else if(['N1','RETARD'].includes(mode))last={mode,reason:guidance?.reason||'WAIT FOR UNIFIED A/T',
   commands:Array.isArray(guidance?.commands)?guidance.commands.map(x=>({...x})):[]};
  else last={mode,reason:guidance?.reason||'INACTIVE',commands:[]};
  const node=win.document.getElementById('flightLvlChgThrust');
  if(node)node.textContent='LVL CHG A/T · '+last.reason;
 }
 function mount(){
  const d=win.document.getElementById('flightScenarioDialog');
  if(!d||win.document.getElementById('flightLvlChgThrust'))return;
  const p=win.document.createElement('p');p.id='flightLvlChgThrust';
  p.className='flight-sub';p.setAttribute('role','status');
  p.textContent='LVL CHG A/T · INACTIVE';
  const after=win.document.getElementById('flightAtPanel')||win.document.getElementById('flightFccPanel');
  if(after)after.after(p);else d.appendChild(p);
 }
 win.document.addEventListener('DOMContentLoaded',mount,{once:true});
 win.addEventListener('b737:cockpit-mounted',mount);
 win.addEventListener('b737:autothrottle-speed-state',tick);
 win.addEventListener('b737:mcp-afds-state',tick);
 if(win.document.readyState!=='loading')mount();
 win.B737LevelChangeThrustCh4V1=Object.freeze({
  version:VERSION,tickForTest:tick,getState:()=>JSON.parse(JSON.stringify(last))
 });
})(window);
