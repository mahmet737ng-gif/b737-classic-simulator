'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const patch=require('./overlay.cjs');
const source=fs.readFileSync(path.resolve(__dirname,'../../panel-mosaic-lab/cockpit/unified-workspace-v1.js'),'utf8');
test('real lab table stays inside project path for Pages, local and nested mirrors',()=>{
 const helper=source.match(/\n function cockpitLabBase\(base\)\{[\s\S]*?\n \}/)[0];
 const base=vm.runInNewContext(helper+'\ncockpitLabBase',{URL});
 const rows=[...source.split('const LABS=[')[1].split('];')[0].matchAll(/\[\d+,'([^']+)','([^']+)'\]/g)].map(([,label,url])=>[label,url]);
 assert.ok(rows.length>=37);
 assert.deepEqual(rows.filter(([l])=>/^CDU Standalone/.test(l)),[['CDU Standalone Trainer','../../cdu-standalone-v6/']]);
 assert.equal(rows.some(([l])=>/CDU Font Test|EFIS\/CDU Integration Lab/.test(l)),false);
 for(const prefix of ['', '/b737-classic-simulator', '/mirror/trainer']){
  for(const entry of ['cockpit/','cockpit/index.html?new','unified/','unified?alias']){
   const u=base('https://example.test'+prefix+'/panel-mosaic-lab/'+entry);
   assert.equal(u.pathname,prefix+'/panel-mosaic-lab/cockpit/index.html');
   for(const [,url] of rows.filter(x=>!x[1].startsWith('#')))assert.ok(new URL(url,u).pathname.startsWith(prefix+'/'));
   assert.equal(new URL('../../dcpcs-lab/index.html',u).pathname,prefix+'/dcpcs-lab/index.html');
   assert.equal(new URL('./tcas-lab/index.html',u).pathname,prefix+'/panel-mosaic-lab/cockpit/tcas-lab/index.html');
   assert.equal(new URL('./overhead-test-labs-catalog-v1.json',u).pathname,prefix+'/panel-mosaic-lab/cockpit/overhead-test-labs-catalog-v1.json');
  }
 }
});
test('Pages bridge updates the pinned lab inventory and URL resolutions without touching adjacent code',()=>{
 const note=/\n \/\/ Use the cockpit's own directory[^\n]*\n \/\/ project Pages[^\n]*/;
 const prior=source.replace(note,'').replace(/\n function cockpitLabBase\(base\)\{[\s\S]*?\n \}/,'').replaceAll("cockpitLabBase(doc.baseURI)","new URL('/panel-mosaic-lab/cockpit/index.html',doc.baseURI)");
 const retired=prior.replace("  [11,'CDU Standalone Trainer','../../cdu-standalone-v6/'],",
  "  [11,'CDU Font Test','../../cdu-font-test/'],\n  [11,'EFIS/CDU Integration Lab','../../integration-lab/efis-cdu.html'],");
 const tail='\n/* frozen panel section is not patched */\n';
 assert.equal(patch.transform(retired+tail,source),source.replace(note,'')+tail);
 assert.throws(()=>patch.transform(prior.replace("new URL('/panel-mosaic-lab/cockpit/index.html',doc.baseURI)",'null'),source),/workspace owner drift/);
});
