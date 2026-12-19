(() => {
 'use strict';
 const search=document.getElementById('lab-search'),system=document.getElementById('lab-system');
 const groups=[...document.querySelectorAll('.group')],status=document.getElementById('lab-count');
 const empty=document.getElementById('lab-empty');
 function filter(){
   const words=search.value.toLowerCase().trim().split(/\s+/).filter(Boolean);
   let count=0;
   for(const g of groups){
     let found=0;
     for(const row of g.querySelectorAll('li')){
       const query=(row.textContent+' '+g.dataset.key+' '+(row.dataset.alias||'')).toLowerCase();
       row.hidden=!(system.value===''||g.dataset.group===system.value)||!words.every(x=>query.includes(x));
       if(!row.hidden)found++;
     }
     count+=found;g.hidden=found===0;
   }
   status.textContent=count+' '+(count===1?'lab':'labs');
   empty.hidden=count!==0;
 }
 search.addEventListener('input',filter);
 system.addEventListener('change',filter);
 search.addEventListener('keydown',e=>{if(e.key==='Escape'){search.value='';filter();}});
 document.getElementById('lab-filters').hidden=false;
 filter();
})();
