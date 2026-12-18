'use strict';

const vm=require('node:vm');
const documents=[
 require('./fcom-737-400-23500.json'),
 require('./qrh-737-500-18500-pmc-off.json'),
 require('./fcom-source-737-500-20k-derate-18500.json')
];
const bank='engine/performance/n1-tables-v07.js';
function install(bytes){
 const existing=bytes.get(bank);
 if(!existing)throw Error('Missing current N1 table bank');
 const context=vm.createContext({});
 vm.runInContext(String(existing),context,{timeout:1500});
 const data=context.B737N1TablesV07;
 if(!data)throw Error('Missing runtime N1 table object');
 for(const id of ['to','fcomReduced','qrh','bleed']){
  const dest=data[id];
  const key=row=>dest.fields.map((k,i)=>['page','n1','delta_n1','value','quality','ias_kt','mach','oat_c'].includes(k)&&!(id==='to'&&k==='oat_c')?null:row[i]).join('|');
  const keys=new Set(dest.rows.map(key));
  for(const doc of documents){
   if(!doc[id])continue;
   if(doc.training_only!==true)throw Error('Source must be simulator-only');
   const {fields,rows}=doc[id],perm=dest.fields.map(field=>fields.indexOf(field));
   if(perm.some(i=>i<0)||fields.length!==dest.fields.length)throw Error('Invalid N1 source fields: '+id);
   for(const input of rows){
    if(input.length!==fields.length||input[fields.indexOf('model')]!==doc.model||
       input[fields.indexOf('rating')]!==doc.rating||
       (fields.includes('installed_rating')&&input[fields.indexOf('installed_rating')]!==doc.installed_rating))
     throw Error('Inapplicable N1 source row');
    const row=perm.map(i=>input[i]),idx=key(row);
    if(keys.has(idx))throw Error('Conflicting N1 source cell: '+idx);
    keys.add(idx);dest.rows.push(row);
   }
  }
 }
 const sources=documents.map(({model,rating,installed_rating,source,normal_source})=>({model,rating,installed_rating,source,normal_source}));
 const out='/* Unified supplemental N1 source rows; simulator only. */\n(function(r){const data='+JSON.stringify(data)+
  ";if(typeof module==='object'&&module.exports)module.exports=data;r.B737N1TablesV07=data;r.B737N1SupplementSourcesV1="+JSON.stringify(sources)+';})(globalThis);\n';
 new vm.Script(out);
 bytes.set(bank,Buffer.from(out));
}
module.exports={install,bank};
