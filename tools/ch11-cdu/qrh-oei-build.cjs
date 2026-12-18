'use strict';
// Build-time adapter only. No second stored QRH database; every emitted cell is
// read from the same reviewed Calculator files used by the user-facing tool.
const fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib');
const sha='47a1b08adaa55d36f8f6ebe1a00d85b14128f467109a0b943a9138ef2f270b3b';
function build(root){
 const dir=path.join(root,'panel-mosaic-lab/calculator'),read=n=>JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(dir,n+'.json.gz'))));
 const [base,review,drift,cruise,route]=['performance','n1_review090','drift089','oei-cruise103','route103'].map(read);
 if(base.meta.sources.QRH.sha256!==sha||[review,drift,cruise,route].some(d=>d.meta.source_sha256!==sha))throw Error('OEI QRH source mismatch');
 const only=t=>Object.fromEntries(Object.entries(t).filter(([k,v])=>v.source==='QRH'&&/^737-(300|500)W?@/.test(v.variant)&&/^(oei_driftdown|oei_lrc|drift_|n1_MCT|bleed_MCT|diversion_|vref_f)/.test(v.name)));
 const b={meta:base.meta,tables:only(base.tables)},r={meta:review.meta,tables:only(review.tables)},d={meta:drift.meta,tables:only(drift.tables)};
 const tables={...b.tables,...r.tables,...d.tables,...only(cruise.tables),...only(route.tables)};
 for(const v of ['737-300@20000','737-300@22000','737-300W@20000','737-300W@22000','737-500@18500','737-500@20000','737-500W@18500']){
  for(const n of ['oei_driftdown','oei_lrc_capability','oei_lrc','drift_air_nm','drift_time_only','drift_fuel_only','n1_MCT_INITIAL','n1_MCT_OEI','diversion_air_nm','diversion_reference','diversion_adjust'])if(!tables[v+'/'+n])throw Error('Missing QRH OEI table '+v+'/'+n);
 }
 const src=n=>fs.readFileSync(path.join(dir,n),'utf8').replace(/^import .*;\s*$/gm,'').replace(/\bexport function\b/g,'function');
 const wrap=(file,names,args='')=>'((function('+args+'){'+src(file)+'\nreturn {'+names+'};})('+args+'))';
 const adapter=fs.readFileSync(path.join(root,'engine/fmc/qrh-oei-v1.js'),'utf8');
 const model=fs.readFileSync(path.join(root,'engine/fmc/oei-performance-model-v2.js'),'utf8');
 const generated=model+'\n'+adapter+'\n;(function(root){\n'+
  'const {createPerformance}='+wrap('performance.mjs','createPerformance')+';\n'+
  'const {createReviewed090}='+wrap('pi_review090.mjs','createReviewed090','createPerformance')+';\n'+
  'const {driftRange}='+wrap('qrh-completion.mjs','driftRange')+';\n'+
  'const {routeFuel}='+wrap('route-fuel.mjs','routeFuel')+';\n'+
  'const {oeiLrcCapability,oeiLrcControl}='+wrap('lrc-conditions.mjs','oeiLrcCapability,oeiLrcControl')+';\n'+
  'const base='+JSON.stringify(b)+',review='+JSON.stringify(r)+',drift='+JSON.stringify(d)+',tables='+JSON.stringify(tables)+';\n'+
  'const core=createPerformance({...base,tables}),reviewed=createReviewed090(base,review,drift,{allowProvisional:true,normalizePrintedDecimal:false});\n'+
  'root.B737QrhOeiV1.install({core,reviewed,driftRange,routeFuel,oeiLrcCapability,oeiLrcControl,tables});\n'+
  'root.B737QrhNormalV1=Object.freeze({vref(variant,massKg,flaps){if(![15,30,40].includes(flaps)||!Number.isFinite(massKg)||massKg<=0)return null;const t=tables[variant+"/vref_f"+flaps];if(!t||t.source!=="QRH"||t.axes.length!==1||t.axes[0]!=="mass_kg")return null;try{const r=core.lookup(variant,t.name,{mass_kg:massKg});if(r.quality.some(q=>/review_required|approx|estimate|partial|anomaly/i.test(q)))return null;const speed=r.values.kias??r.values.vref_kt;if(!Number.isFinite(speed)||speed<=0)return null;return {speedKt:Math.round(speed),source:"QRH_REV06_CALCULATOR",variant,massKg,flaps,pages:r.pages,interpolated:r.interpolated,simulationOnly:true};}catch(e){if(e instanceof RangeError)return null;throw e;}}});\n})(globalThis);\n';
 new Function(generated);return generated;
}
function install({bytes,root}){
 const file='engine/fmc/qrh-oei-runtime-v1.js',entry='panel-mosaic-lab/cockpit/index.html';
 bytes.set(file,Buffer.from(build(root)));
 let h=bytes.get(entry).toString('utf8');
 if(h.split('</head>').length!==2)throw Error('QRH OEI entry marker');
 h=h.replace('</head>','<script src="../../'+file+'?v=QRH-OEI-20261217"></script></head>');
 bytes.set(entry,Buffer.from(h));
}
module.exports={build,install};
