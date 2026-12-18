'use strict';
const assert=require('node:assert/strict');
async function verifyCpcsPanel(page){
 await page.waitForFunction(()=>{
  const d=document.getElementById('overheadFrame')?.contentDocument;
  return d?.querySelector('.oh22-pressure-controls[data-system="CPCS"] .oh22-cpcs-database-knob')&&
   d.querySelector('[data-display=flight-display]')?.dataset.numeric;
 },null,{timeout:15000});
 const result=await page.evaluate(async()=>{
  const doc=document.getElementById('overheadFrame').contentDocument;
  const frame=doc.defaultView,p=window.B737PressurizationIntegration;
  const q=(key)=>doc.querySelector('.oh22-pressure-controls [data-control="'+key+'"][data-role=actuator]');
  const disp=(key)=>doc.querySelector('.oh22-pressure-controls [data-display="'+key+'"]');
  const snapshot=()=>{const s=p.snapshot('CPCS').settings;return [s.flightAltitudeFt,s.landingAltitudeFt,s.standbyCabinAltitudeFt];};
  async function until(f){
   for(let i=0;i<60;i++){if(f())return;await new Promise(r=>setTimeout(r,25));}
   throw Error('CPCS value was not delivered to its selected controller');
  }
  async function hit(key,alt=false,type='keydown'){
   const k=q(key);
   if(type==='wheel'){
    const box=k.getBoundingClientRect();
    k.dispatchEvent(new frame.WheelEvent('wheel',{deltaY:10,clientX:box.left+box.width*.5,
     clientY:box.top+box.height*.5,bubbles:true,cancelable:true}));
   }else k.dispatchEvent(new frame.KeyboardEvent('keydown',{key:'ArrowRight',altKey:alt,bubbles:true,cancelable:true}));
  }
  const old=snapshot();
  await hit('flight-alt',false,'wheel');await until(()=>snapshot()[0]===old[0]+500);
  await hit('landing-alt');await until(()=>snapshot()[1]===old[1]+10);
  await hit('landing-alt',true);await until(()=>snapshot()[1]===old[1]+1010);
  await hit('standby-alt',true);await until(()=>snapshot()[2]===old[2]+1000);
  await hit('standby-alt');await until(()=>snapshot()[2]===old[2]+1010);
  await until(()=>disp('standby-display')?.dataset.numeric===String(old[2]+1010));
  const faces=[...doc.querySelectorAll('.oh22-cpcs-database-knob .oh22-cpcs-face')];
  const src=frame.getComputedStyle(faces[0]).backgroundImage;
  const atlas=await frame.fetch(src.match(/url\("(.*)"\)/)[1]);
  return {old,after:snapshot(),source:atlas.ok,faces:faces.length,
   displays:['flight-display','landing-display','standby-display'].map(id=>[...disp(id).children].map(x=>x.textContent).join('')),
   placard:doc.querySelector('.oh22-cpcs-placard')?.getAttribute('aria-label')};
 });
 assert.equal(result.source,true);
 assert.equal(result.faces,7);
 assert.deepEqual(result.after,result.old.map((v,i)=>v+(i===0?500:1010)));
 assert.deepEqual(result.displays,result.after.map(v=>String(v).padStart(5,' ')));
 assert.match(result.placard,/maximum pressure schedule/);
 console.log('LIVE_UNIFIED_CPCS_DATABASE_PANEL '+JSON.stringify(result));
}
module.exports={verifyCpcsPanel};
