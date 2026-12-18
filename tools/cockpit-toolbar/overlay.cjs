'use strict';
const fs=require('node:fs'),path=require('node:path');
const prefix='panel-mosaic-lab/cockpit/';
const anchor="<a id=\"performanceCalculatorOpen\" class=\"toolbar-button\" href=\"../calculator/\" target=\"_blank\" rel=\"noopener\">Calculator</a>";
const flightControls='<div id="cockpitSimControls" aria-label="Flight simulation" role="group">'+
 '<div id="cockpitSimRates" aria-label="Simulation speed" role="group">'+
 [2,4].map(rate=>'<button type="button" data-flight-rate="'+rate+'" aria-label="'+rate+' times simulation speed" aria-pressed="false" disabled>'+rate+'×</button>').join('')+
 '<span id="cockpitSimNormalRate" role="status" title="Normal simulation speed">1×</span>'+
 '</div><span id="cockpitSimRateRestriction" class="cockpit-sr-only"></span></div>';
const client='<script src="./cockpit-toolbar-v1.js?v=SIM-TOOLBAR-0003" defer></script>';
const style=()=>'<style id="cockpitToolbarStyleV1">'+fs.readFileSync(path.resolve(__dirname,'../../'+prefix+'cockpit-toolbar-v1.css'),'utf8')+'</style>';
function html(source){
 const marker='<header class="unified-minimal-header"><div class="header-settings">';
 if(source.split(marker).length!==2||source.split('</head>').length!==2)throw Error('Unified toolbar entry drift');
 if(source.includes('id="cockpitSimControls"')||source.includes('id="performanceCalculatorOpen"')||source.includes('cockpit-toolbar-v1.js'))throw Error('Duplicate Calculator toolbar');
 return source.replace(marker,marker+'\n'+flightControls+'\n'+anchor).replace('</head>',style()+client+'</head>');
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
