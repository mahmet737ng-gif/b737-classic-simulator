'use strict';
const assert=require('node:assert/strict');

async function verifyTestLabs(page){
 const cockpit=new URL(page.url()),pathRoot=new URL('../../',cockpit).pathname;
 const toggle=page.locator('#workspaceLabsToggle'),menu=page.locator('#workspaceLabsMenu');
 const cat=page.waitForResponse(r=>new URL(r.url()).pathname===new URL('overhead-test-labs-catalog-v1.json',cockpit).pathname,{timeout:15000});
 await toggle.click();
 const response=await cat;assert.ok(response.ok(),'Overhead catalog failed');
 const catalog=await response.json();
 await page.waitForFunction(()=>document.querySelector('#workspaceLabsMenu')?.dataset.overheadLoaded==='yes');
 const overhead=await menu.locator('button[id^="workspaceOverhead"]').count();assert.equal(overhead,catalog.panels.length);
 await menu.getByRole('button',{name:'SHOW ALL LABS'}).click();
 const list=await menu.locator('.workspace-lab-item[href]').evaluateAll(nodes=>nodes.map(a=>[a.textContent.trim(),a.href,a.getAttribute('href')]));
 const external=list.filter(x=>!x[2].startsWith('#'));
 assert.ok(external.length>=36);
 assert.equal(external.filter(([label])=>label==='CDU Standalone Trainer').length,1);
 assert.ok(!external.some(([label])=>/CDU Font Test|EFIS\/CDU Integration Lab/.test(label)));
 assert.deepEqual(list.filter(x=>x[2].startsWith('#')).map(x=>x[2]),['#flightFuelService']);
 for(const [name,url] of external){const u=new URL(url);assert.equal(u.origin,cockpit.origin,name);assert.ok(u.pathname.startsWith(pathRoot),name+': lost project base: '+url);}
 const checked=[];
 const tryLab=async ([label,url])=>{
  let status=0;
  for(let i=0;i<3;i++){
   try{const r=await page.request.get(url,{timeout:16000});status=r.status();
    if(r.ok()){
     assert.match(r.headers()['content-type']||'',/text\/html/,label);
     assert.doesNotMatch((await r.text()).slice(0,10000),/<title>\s*(?:Page not found|Site not found)/i,label);
     checked.push(label);return;
    }
    if(status<500&&status!==429)break;
   }catch(e){if(e.code==='ERR_ASSERTION')throw e;if(i===2)throw e;}
  }
  assert.fail(label+' returned '+status+' at '+url);
 };
 for(let i=0;i<external.length;i+=6)await Promise.all(external.slice(i,i+6).map(tryLab));
 const clicks=[];
 for(const [name,expected] of [['DCPCS Lab',/DCPCS.*Cabin Pressurization Lab/i],['TCAS Test Lab',/TCAS Scenario Lab/i],['CDU Standalone Trainer',/CDU.*Standalone Trainer/i]]){
  const found=external.find(x=>x[0]===name);
  const created=page.context().waitForEvent('page');
  await menu.getByRole('link',{name,exact:true}).click();
  const lab=await created;
  try{
   await lab.waitForURL(found[1],{timeout:20000,waitUntil:'domcontentloaded'});
   assert.match(await lab.title(),expected);clicks.push(name);
   if(name==='TCAS Test Lab')assert.equal(await lab.getByRole('button',{name:'LOAD SCENARIO',exact:true}).count(),1);
   if(name==='CDU Standalone Trainer'){
    assert.match(new URL(lab.url()).pathname,/\/cdu-standalone-v6\/$/);
    await lab.waitForFunction(()=>document.querySelector('#ehsi-svg')?.children.length>0&&
     document.querySelector('#efis-control-panel [data-knob="range"]')&&document.querySelector('#clickmap .hotspot'),null,{timeout:15000});
    assert.equal(await lab.locator('#cdu-stage').count(),1);
    assert.equal(await lab.locator('#unifiedWelcome').count(),0);
    await lab.locator('#clickmap').getByRole('button',{name:'RTE',exact:true}).click();
    assert.match(await lab.locator('#fmc-lines').textContent(),/RTE/);
    const range=lab.locator('#ehsi-range-val'),initial=await range.textContent();
    await lab.locator('#efis-control-panel [data-knob="range"]').click();
    await lab.waitForFunction(previous=>document.querySelector('#ehsi-range-val')?.textContent!==previous,initial);
   }
  }finally{await lab.close();}
 }
 await menu.getByRole('button',{name:'Close test labs'}).click();
 console.log('LIVE_UNIFIED_TEST_LAB_LINKS '+JSON.stringify({external:checked.length,overhead,clicks,catalog:response.status()}));
}
module.exports={verifyTestLabs};
