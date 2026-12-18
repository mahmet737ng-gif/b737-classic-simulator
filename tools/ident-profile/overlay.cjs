'use strict';

const key='engine/config/desktop-bundle-0934f674ee3ca2e3.js';
function install(bytes){
 let s=bytes.get(key)?.toString('utf8');
 if(!s)throw Error('Missing Unified aircraft profile bundle');
 function once(a,b){
  if(s.split(a).length!==2)throw Error('Aircraft profile patch drift: '+a.slice(0,90));
  s=s.replace(a,b);
 }
 const ident=bytes.get('engine/config/cdu-ident-installation-v1.js')?.toString('utf8');
 const match=ident?.match(/const ALLOWED=Object\.freeze\((\{[^\r\n]+\})\);/);
 if(!match)throw Error('Missing released CDU installation effectivity');
 const allowed=JSON.parse(match[1]);
 if(Object.keys(allowed).sort().join(',')!=='737-300,737-300W,737-400,737-500,737-500W'||
    Object.values(allowed).some(a=>!Array.isArray(a)||!a.length||a.some(e=>!/^CFM56-3(?:B[123]|C1)$/.test(e))))
  throw Error('Invalid released CDU installation effectivity');
 once("variants: Object.freeze(['737-300', '737-500'])","variants: Object.freeze(['737-300', '737-300W', '737-500', '737-500W'])");
 once("      Object.freeze({id:'737-400',label:'Boeing 737-400',family:'B737-400'}),\n      Object.freeze({id:'737-500',label:'Boeing 737-500',family:'B737-300-500'})","      Object.freeze({id:'737-400',label:'Boeing 737-400',family:'B737-400'}),\n      Object.freeze({id:'737-300W',label:'Boeing 737-300W',family:'B737-300-500'}),\n      Object.freeze({id:'737-500',label:'Boeing 737-500',family:'B737-300-500'}),\n      Object.freeze({id:'737-500W',label:'Boeing 737-500W',family:'B737-300-500'})");
 once("  // Simulator-specific fixed IDENT configuration. Family is the only editable aircraft model choice.\n  const assignedModel = family => family === 'B737-400' ? '737-400' : '737-300';\n  const assignedEngine = family => family === 'B737-400' ? 'CFM56-3B2' : 'CFM56-3B3';",
 "  // Use the same selected installation for the launcher and both CDU IDENT pages.\n  const allowedEngines=Object.freeze("+JSON.stringify(allowed)+");\n  const familyOf=model=>CATALOG.aircraftModel.find(x=>x.id===model)?.family;\n  const defaultModel=family=>family==='B737-400'?'737-400':'737-300';\n  const defaultEngine=model=>allowedEngines[model][0];");
 once("    if (value.aircraftModel !== assignedModel(value.aircraftFamily))","    if (familyOf(value.aircraftModel) !== value.aircraftFamily)");
 once("    if (value.engineVariant !== assignedEngine(value.aircraftFamily))","    if (!allowedEngines[value.aircraftModel].includes(value.engineVariant))");
 once("    // Always migrate old saved manual selections to the family-derived IDENT model/rating.\n    result.aircraftModel=assignedModel(result.aircraftFamily);\n    result.engineVariant=assignedEngine(result.aircraftFamily);",
 "    if (!has(data||{},'aircraftFamily')&&familyOf(result.aircraftModel)) result.aircraftFamily=familyOf(result.aircraftModel);\n    if (familyOf(result.aircraftModel)!==result.aircraftFamily) result.aircraftModel=defaultModel(result.aircraftFamily);\n    if (!allowedEngines[result.aircraftModel].includes(result.engineVariant)) result.engineVariant=defaultEngine(result.aircraftModel);");
 once("      // No independent model or thrust-rating selection: engine / IDENT always follow family.\n      next.aircraftModel=assignedModel(next.aircraftFamily);\n      next.engineVariant=assignedEngine(next.aircraftFamily);",
 "      if (has(patch,'aircraftFamily')&&!has(patch,'aircraftModel')&&familyOf(next.aircraftModel)!==next.aircraftFamily) next.aircraftModel=defaultModel(next.aircraftFamily);\n      if (!has(patch,'engineVariant')&&allowedEngines[next.aircraftModel]&&!allowedEngines[next.aircraftModel].includes(next.engineVariant)) next.engineVariant=defaultEngine(next.aircraftModel);");
 bytes.set(key,Buffer.from(s));
}
module.exports={install,key};
