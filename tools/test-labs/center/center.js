(() => {
 'use strict';
 const search=document.getElementById('lab-search'),system=document.getElementById('lab-system');
 const groups=[...document.querySelectorAll('.group')],status=document.getElementById('lab-count');
 const empty=document.getElementById('lab-empty');
 const normalize=text=>text.normalize('NFKD').toLowerCase().replace(/\p{M}/gu,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
 const entries=groups.map(group=>({group,count:group.querySelector('.group-count'),rows:
   [...group.querySelectorAll('li')].map(row=>({row,keywords:normalize(row.textContent+' '+group.dataset.group+' '+group.dataset.key+' '+row.dataset.alias)}))
 }));
 let openBeforeFilter=null;
 function filter(){
   const query=normalize(search.value),words=query.split(' ').filter(Boolean);
   const filtered=Boolean(query||system.value);
   if(filtered&&!openBeforeFilter)openBeforeFilter=new Map(groups.map(g=>[g,g.open]));
   let total=0;
   for(const {group,count,rows} of entries){
     let found=0;
     for(const {row,keywords} of rows){
       row.hidden=(system.value!==''&&group.dataset.group!==system.value)||!words.every(x=>keywords.includes(x));
       if(!row.hidden)found++;
     }
     const chapterMatch=!system.value||group.dataset.group===system.value;
     const show=chapterMatch&&(!query||found>0);
     if(filtered)group.open=show;
     else if(openBeforeFilter)group.open=openBeforeFilter.get(group);
     group.hidden=!show;
     count.textContent=String(found);
     count.setAttribute('aria-label',found+(found===1?' lab':' labs'));
     total+=found;
   }
   if(!filtered)openBeforeFilter=null;
   status.textContent=total+(total===1?' lab':' labs');
   empty.hidden=total!==0||!query;
   document.getElementById('lab-expand-tools').hidden=groups.every(g=>g.hidden);
 }
 function reset(){search.value='';system.value='';filter();search.focus();}
 search.addEventListener('input',filter);
 system.addEventListener('change',filter);
 search.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();search.value='';filter();}});
 document.getElementById('lab-reset').addEventListener('click',reset);
 for(const [id,open] of [['lab-expand',true],['lab-collapse',false]])
  document.getElementById(id).addEventListener('click',()=>groups.filter(g=>!g.hidden).forEach(g=>{g.open=open;}));
 document.getElementById('lab-filters').hidden=false;
 filter();
})();
