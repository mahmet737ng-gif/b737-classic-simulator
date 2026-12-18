'use strict';
// Preserve all observations, computations and audit events. The running-engine
// integration has no use for a detached copy of the complete command history.
const sequence='engine/integration/isn-start-sequence-v1.js';
const chain='engine/integration/isn-apu-start-chain-v1.js';
function once(source,from,to){
 if(source.split(from).length!==2)throw Error('Steady spool marker drift: '+from.slice(0,100));
 return source.replace(from,()=>to);
}
function patchSequence(s){
 s=once(s,'    send(command) {','    send(command, { snapshot = true } = {}) {');
 const tail='if (this.events.length > 250) this.events.shift();\n      return this.get();';
 return once(s,tail,'if (this.events.length > 250) this.events.shift();\n      if (snapshot) return this.get();\n      this.refreshCircuits();');
}
function patchChain(s){
 s=once(s,"if(feedback[key]?.origin===null||feedback[key]?.origin===ORIGIN)this.feedback(device,key,value);",
 "if(feedback[key]?.origin===null||feedback[key]?.origin===ORIGIN){\n      this.start.send({type:'FEEDBACK',device,key,value,origin:ORIGIN,training:true},{snapshot:false});\n     }");
 return s;
}
function install(bytes){
 for(const [file,apply] of [[sequence,patchSequence],[chain,patchChain]]){
  if(!bytes.has(file))throw Error('Missing steady spool owner '+file);
  const out=apply(String(bytes.get(file)));new Function(out);bytes.set(file,Buffer.from(out));
 }
}
module.exports={install,patchSequence,patchChain,sequence,chain};
