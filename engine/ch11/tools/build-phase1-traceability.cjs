'use strict';
// Consolidates existing private-source-derived metadata, never republishes source pages.
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),read=p=>JSON.parse(fs.readFileSync(path.join(root,p),'utf8'));
function build(){
 const ledger=read('source-page-ledger.v2.json'),registry=read('master-screen-registry-v1.json');
 const files=fs.readdirSync(root).filter(p=>p.endsWith('.rules.v1.json')).sort().concat(['functional-contract.v2.json','requirements.v1.json']);
 const pages=ledger.pages.map(p=>({pdfPage:p.pdf_page,folio:p.fcom_folio,section:p.section,textScanned:true,semanticReview:'PENDING_INDEPENDENT_REVIEW',visualReview:'PENDING',ruleRefs:[]}));
 const lookup=new Map(pages.map(p=>[p.pdfPage,p])),unmapped=[],all=[];
 for(const file of files){const j=read(file),rows=j.rules??j.requirements??j.rule_catalog??[],images=new Map();
  for(const a of Object.values(j.source??{}))if(Array.isArray(a))for(const v of a)if(v&&typeof v==='object'&&v.id)images.set(v.id,v.pdf_viewer_page??v.viewer_page??v.pdf_page??v.viewer);
  for(const row of rows){const id=row.id??row.rule_id,s=row.source??row.fcom??{},folio=s.printed_folio??s.folio??row.source_folio;
   const pg=s.pdf_viewer_page??s.viewer_page??s.pdf_page??images.get(row.source_image_id)??pages.find(x=>x.folio===folio)?.pdfPage;
   const ref={file,id};all.push(ref);if(lookup.has(pg))lookup.get(pg).ruleRefs.push(ref);else unmapped.push(ref);
  }
 }
 const states=registry.pages.map(p=>({id:p.id,folio:p.folio,sourcePage:p.pdfPageNear,arrangement:'CURRENT_V6_TRAINER_BASELINE',approval:'PROVISIONAL_NOT_AIRCRAFT_EFFECTIVITY_VERIFIED',fieldIds:[...new Set(p.screenSlots.map(s=>s.field).filter(Boolean))],issues:p.issues}));
 const fields={};for(const p of states)for(const id of p.fieldIds)(fields[id]??=[]).push(p.id);
 return {schema:'B737_CH11_TRACEABILITY_V1',scope:'TRAINER_ONLY',policy:'One arrangement per logical page; keep operational states and true subpages. Existing V6 definitions remain authoritative. No automatic verification.',totals:{pages:pages.length,ruleRecords:all.length,pagesWithRuleRefs:pages.filter(p=>p.ruleRefs.length).length,unmappedRules:unmapped.length,existingPageStates:states.length,uniqueFields:Object.keys(fields).length},files,pages,states,fields,unmapped};
}
if(require.main===module)process.stdout.write(JSON.stringify(build(),null,2)+'\n');
module.exports={build};
