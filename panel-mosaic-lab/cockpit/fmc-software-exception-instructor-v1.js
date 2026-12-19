/* Explicit, local instructor control; never changes the aircraft profile. */
(function(win){
 'use strict';
 const doc=win.document;
 const legend='FMC software exception · FCOM 11.32.8';
 const choices=[['','Select training software'],['U10_8A','U10.8A'],['PRE_U10_8A','Before U10.8A']];
 const events=[['ACTIVE','ACT plan exception'],['MOD','MOD plan exception'],['INACTIVE','Inactive plan exception'],
  ['INCONSISTENT','Inconsistent memory'],['LEGACY_RESET','Legacy software reset'],
  ['RESTART_COMPLETE','Complete software restart'],['CLASSROOM_RESET','Reset instructor fault']];
 function mount(dialog){
  if(!dialog||dialog.querySelector('[data-fmc-exception-instructor]'))return;
  const section=doc.createElement('details');section.dataset.fmcExceptionInstructor='true';
  const summary=doc.createElement('summary');summary.textContent=legend;section.append(summary);
  const state=doc.createElement('p');state.setAttribute('role','status');
  const firmware=doc.createElement('select');firmware.setAttribute('aria-label','FMC training software');
  for(const [id,title] of choices){const option=doc.createElement('option');option.value=id;option.textContent=title;firmware.append(option);}
  section.append(firmware);
  const buttons=[];
  function render(note){
   const q=win.B737UnifiedFmc?.snapshot?.()?.softwareException;
   state.textContent=note??(q?.firmware===firmware.value?q.status+(q.alert?' · '+q.alert:''):'Training only; no aircraft effectivity assumed.');
   for(const [id,button] of buttons)button.hidden=id==='LEGACY_RESET'?firmware.value!=='PRE_U10_8A':
    ['ACTIVE','MOD','INACTIVE','INCONSISTENT'].includes(id)?firmware.value!=='U10_8A':!firmware.value;
  }
  for(const [id,title] of events){
   const button=doc.createElement('button');button.type='button';button.textContent=title;buttons.push([id,button]);section.append(button);
   button.addEventListener('click',()=>{
    const api=win.B737UnifiedFmc,ok=api?.reportSoftwareException?.({source:'TRAINING_INSTRUCTOR',confirmed:true,kind:id,firmware:firmware.value,ms:performance.now()})===true;
    render(ok?null:'Unavailable for the selected plan or software state.');
   });
  }
  firmware.addEventListener('change',()=>render());
  section.append(state);dialog.append(section);
  win.B737UnifiedFmc?.subscribe?.(()=>render());
  render();
 }
 doc.addEventListener('click',event=>{
  if(event.target?.closest?.('#flightScenarioHeader'))setTimeout(()=>mount(doc.getElementById('flightScenarioDialog')),0);
 },true);
})(window);
