'use strict';
const makeRoute=require('./route.cjs');
function install(bytes){
 const path='panel-mosaic-lab/cockpit/desktop-bundle-e95cafe23edf160f.js';
 const source=bytes.get(path)?.toString();
 const marker=' const remainingRoute=function makeRemainingRoute(';
 const endMarker='\n function mount(win){';
 const start=source?.indexOf(marker)??-1,end=source?.indexOf(endMarker,start)??-1;
 if(start<0||end<=start||source.lastIndexOf(marker)!==start)throw Error('EHSI sequence display owner mismatch');
 const call='src.mapPosition??scenarioState,planCenter,origin.ehsi.mode,sources.offsets)';
 if(source.split(call).length!==2)throw Error('EHSI sequence source snapshot marker mismatch');
 const next=(source.slice(0,start)+' const remainingRoute='+makeRoute.toString()+';'+source.slice(end))
  .replace(call,call.slice(0,-1)+',sg)');

 new Function(next);
 bytes.set(path,Buffer.from(next));
 require('./turn-overlay.cjs').install(bytes);
}
module.exports={install};
