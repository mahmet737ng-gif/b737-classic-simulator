'use strict';
const fs=require('node:fs'),path=require('node:path');
const file='cdu-standalone-v6/engine/ch11-progress-v2.js';
function once(s,a,b){if(s.split(a).length!==2)throw Error('PROGRESS marker '+a);return s.replace(a,b);}
function route(source,{pinned=false}={}){
 let s=source;
 const section=/\n function progress\(s\)\{[\s\S]*?\n \}(?=\n function (?:routeData|view)\()/;
 if(!section.test(s))throw Error('PROGRESS owner drift');
 if(pinned){
  const block=/\n  if\(s.page==='PROG2'&&s.subpage(?:===|!==)3&&[^\n]*\n[\s\S]*?\n  \}(?=\n  if\(s.page==='FIX')/;
  if(!block.test(s))throw Error('Pinned RTA owner drift');s=s.replace(block,'');
 }
 const get=pinned?"()=>root.CDU_CH11_PROGRESS_V2":"()=>root.CDU_CH11_PROGRESS_V2??(typeof require==='function'?require('./ch11-progress-v2.js'):null)";
 const context=pinned?'({sequence,modified,visibleLegs,routeDraft:s=>{try{return !!sourceSnapshot(s)?.modified;}catch(_){return false;}},modKey:s=>{try{return root.parent.B737FmcTrainingGuidanceV1?.modificationKey(s,sourceSnapshot(s));}catch(_){return null;}}})':"({sequence:s=>s.fmcPageInputs?.sequence??null,modified,visibleLegs})";
 s=s.replace(section,'\n const progressOwner='+get+',progressContext=()=>'+context+';\n function progress(s){return progressOwner().view(s,progressContext());}');
 return once(s,' function invoke(s,pages,key,core){',' function invoke(s,pages,key,core){\n  if(progressOwner()?.invoke(s,pages,key,core,progressContext()))return true;');
}
const line=`function makeProgressGridLine(top,cells,small){
 const row=document.createElement('div');row.className='fmc-line fmc-progress-grid'+(small?' fmc-small':'');row.style.top=top+'%';
 for(const c of cells){
  const span=document.createElement('span');span.className='fmc-progress-cell';
  span.style.cssText='position:absolute;white-space:pre;top:0;left:'+100*c.start/24+'%;width:'+100*(c.end-c.start)/24+'%;text-align:'+c.align;
  span.dataset.column=String(c.start);
  const token=document.createElement('span');token.textContent=c.text;token.style.whiteSpace='pre';if(c.reverse&&c.text)token.className='fmc-progress-reverse';
  span.appendChild(token);row.appendChild(span);
 }
 return row;
}
`;
function renderer(s,{pinned=false}={}){
 s=once(s,'function makePairRow(',line+'function makePairRow(');
 s=once(s,'     const {label,value}=lskTextTops(index+1);',`     const {label,value}=lskTextTops(index+1);
     const progress=chapter11.rows[index].progressColumns;
     if(progress){frame.appendChild(makeProgressGridLine(label,progress.labels,true));frame.appendChild(makeProgressGridLine(value,progress.values,false));return;}`);
 s=once(s,'  const size=isScratch||isHeader?px:small?labelSize:pageSize;',`  const grid=el.classList.contains('fmc-progress-grid');
  let size=isScratch||isHeader?px:small?labelSize:pageSize;
  if(grid&&ctx){ctx.font='400 '+size+'px "'+f+'"';const measured=ctx.measureText('000000000000000000000000').width,available=el.getBoundingClientRect().width;
   if(measured>0&&available>0)size=Math.min(size,size*(available-2)/measured);}
`);
 s=once(s,"   node.style.setProperty('color',green,'important');",`   const reversed=node.classList?.contains('fmc-progress-reverse');
   node.style.setProperty('color',reversed?'#071208':green,'important');
   if(reversed)node.style.setProperty('background-color',green,'important');`);
 if(!pinned){
  s=once(s,'chapter11.rows.forEach(({labelL,valueL,labelR,valueR},index)=>{','chapter11.rows.forEach(({labelL,valueL,labelR,valueR,centerLabel,fullLabel,separator},index)=>{');
  s=once(s,'     frame.appendChild(makePairRow(label,labelL,labelR,false,true));',`     if(centerLabel||fullLabel||separator){
      frame.appendChild(makeProgressGridLine(label,[{text:labelL,start:0,end:7,align:'left'},{text:separator?'------------------------':fullLabel??centerLabel,start:0,end:24,align:'center'},{text:labelR,start:17,end:24,align:'right'}],true));
     }else frame.appendChild(makePairRow(label,labelL,labelR,false,true));`);
 }
 return s;
}
function install(bytes,root){const source=fs.readFileSync(path.join(root,file),'utf8');new Function(source);bytes.set(file,Buffer.from(source));}
module.exports={file,route,renderer,install};
