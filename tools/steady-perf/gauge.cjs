'use strict';
const file='engine/instruments/desktop-bundle-3c2a43159f0a9d87.js';
function install(bytes){
 let s=String(bytes.get(file)||'');
 function once(a,b){if(s.split(a).length!==2)throw Error('Standby gauge painter mismatch');s=s.replace(a,b);}
 once("    function baro(nodes,qnh) {\n      nodes[0].textContent=Math.round(qnh);\n      nodes[1].textContent=(qnh*0.029529983).toFixed(2);\n    }",
 "    function setText(node,value){const next=String(value);if(node.textContent!==next)node.textContent=next;}\n    function baro(nodes,qnh) {\n      setText(nodes[0],Math.round(qnh));\n      setText(nodes[1],(qnh*0.029529983).toFixed(2));\n    }");
 const mach=s.match(/mach\.textContent=(s\.airDataOff\|\|(?:!Number\.isFinite\(air\.mach\)\|\|)?air\.mach<\.4\?'':Math\.min\(\.99,air\.mach\)\.toFixed\(2\)\.slice\(1\));/);
 if(!mach)throw Error('Missing standalone Mach text projection');
 once(mach[0],'setText(mach,'+mach[1]+');');
 if(!s.includes('const setTransform='))once('    const rotate = (name,angle,',
  "    const setTransform=(node,value)=>{if(node.getAttribute('transform')!==value)node.setAttribute('transform',value);};\n    const rotate = (name,angle,");
 once("          rotate('set-knob',(s.cursor-145)*3,100,630);\n          sprite['set-knob'].setAttribute('transform',(s.cursorManual?'translate(0 5) ':'')+sprite['set-knob'].getAttribute('transform'));",
 "          setTransform(sprite['set-knob'],(s.cursorManual?'translate(0 5) ':'')+'rotate('+((s.cursor-145)*3)+' 100 630)');");
 once("            hit[name]?.setAttribute('transform',sprite[name].getAttribute('transform'));","            if(hit[name])setTransform(hit[name],String(sprite[name].getAttribute('transform')));");
 new Function(s);bytes.set(file,Buffer.from(s));
}
module.exports={install};
