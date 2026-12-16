'use strict';
const fs=require('node:fs'),path=require('node:path');
const prefix='panel-mosaic-lab/cockpit/';
const anchor="<a id=\"performanceCalculatorOpen\" class=\"toolbar-button\" href=\"../calculator/\" target=\"_blank\" rel=\"noopener\">Calculator</a>";
const client='<script src="./cockpit-toolbar-v1.js?v=CALC-TOOLBAR-0001" defer></script>';
const style=()=>'<style id="cockpitToolbarStyleV1">'+fs.readFileSync(path.resolve(__dirname,'../../'+prefix+'cockpit-toolbar-v1.css'),'utf8')+'</style>';
function html(source){
 const marker='<header class="unified-minimal-header"><div class="header-settings">';
 if(source.split(marker).length!==2||source.split('</head>').length!==2)throw Error('Unified toolbar entry drift');
 if(source.includes('id="performanceCalculatorOpen"')||source.includes('cockpit-toolbar-v1.js'))throw Error('Duplicate Calculator toolbar');
 return source.replace(marker,marker+'\n'+anchor).replace('</head>',style()+client+'</head>');
}
function install({bytes,root,out}){
 const entry=prefix+'index.html';
 if(!fs.existsSync(path.join(out,'panel-mosaic-lab/calculator/index.html')))throw Error('Calculator destination missing from Pages');
 bytes.set(entry,Buffer.from(html(bytes.get(entry).toString('utf8'))));
 for(const name of ['cockpit-toolbar-v1.js']){
  const file=prefix+name;bytes.set(file,fs.readFileSync(path.join(root,file)));
 }
}
module.exports={html,install};
