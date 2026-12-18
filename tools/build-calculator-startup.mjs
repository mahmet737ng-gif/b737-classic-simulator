import {readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {gzipSync,gunzipSync} from 'node:zlib';
import {qrhSources} from '../panel-mosaic-lab/calculator/qrh-startup.mjs';
const dir=resolve(process.argv[2]||'web-dist/panel-mosaic-lab/calculator');
const members=qrhSources.map(name=>{
 const source=gunzipSync(readFileSync(resolve(dir,name+'.json.gz'))).toString('utf8').replace(/^\uFEFF/,'');
 JSON.parse(source); // fail the release on a malformed source, but preserve its original number text
 return JSON.stringify(name)+':'+source;
});
const bytes=gzipSync('{'+members.join(',')+'}',{level:9});
writeFileSync(resolve(dir,'qrh-startup-117.json.gz'),bytes);
console.log('QRH startup: '+qrhSources.length+' original datasets, '+bytes.length+' compressed bytes');
