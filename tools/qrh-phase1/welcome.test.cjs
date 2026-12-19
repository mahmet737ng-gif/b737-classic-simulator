'use strict';
const assert=require('node:assert/strict'),test=require('node:test');
const {patchWelcomeTrainer}=require('./overlay.cjs'),{enterThroughWelcome}=require('./runtime.js');
const old="const trainerButton=doc.createElement('button');trainerButton.dataset.procedureOpen='';trainerButton.setAttribute('aria-controls','procedureTrainerDialog');";
test('welcome keeps its existing QRH button and rebinds it to the unified briefing dialog',()=>{
 const next=patchWelcomeTrainer(old);new Function(next);
 assert.doesNotMatch(next,/dataset\.procedureOpen|procedureTrainerDialog/);
 assert.equal((next.match(/doc\.createElement\('button'\)/g)||[]).length,1);
 assert.match(next,/qrhPhase1Dialog/);
 assert.match(next,/b737:qrh-welcome-open/);
});
function fixture({room=false,badControl=false,reject=false}={}){
 const stage={unifiedWelcome:'active'},calls=[],error={hidden:true,textContent:''};
 const start={hidden:false,disabled:true,click(){calls.push('native START');if(reject){error.textContent='preset rejected';error.hidden=false;}else setTimeout(()=>stage.unifiedWelcome='entered',1);}};
 const normal={checked:false,click(){calls.push('clear prior preset only on load');normal.checked=true;start.disabled=false;}};
 const flight={querySelectorAll:()=>badControl?[{closest:()=>false,checkValidity:()=>false}]:[]};
 const document={documentElement:{dataset:stage},getElementById:id=>({unifiedWelcomeStart:start,unifiedWelcomeFlight:flight,unifiedWelcomeError:error})[id],querySelector:()=>normal};
 return {stage,calls,w:{document,location:{search:room?'?crewRoom=test':''},setTimeout:f=>setTimeout(f,1)}};
}
test('from welcome QRH waits for real START owner and never opens a competing failure',async()=>{
 const x=fixture();await enterThroughWelcome(x.w);assert.equal(x.stage.unifiedWelcome,'entered');
 assert.deepEqual(x.calls,['clear prior preset only on load','native START']);
 await enterThroughWelcome(x.w);assert.equal(x.calls.length,2);
});
test('preserves local-only, invalid setup and failed entry guards',async()=>{
 for(const why of ['room','badControl','reject']){
  const x=fixture({[why]:true});await assert.rejects(enterThroughWelcome(x.w),why==='reject'?/preset rejected/:/local cockpit|invalid value/);
  assert.equal(x.stage.unifiedWelcome,'active');
  if(why!=='reject')assert.equal(x.calls.length,0);
 }
});
