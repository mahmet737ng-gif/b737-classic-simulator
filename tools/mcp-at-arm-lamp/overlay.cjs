'use strict';
const fs=require('node:fs'),path=require('node:path');
const prefix='panel-mosaic-lab/cockpit/',name='mcp-at-arm-lamp-v1.js';
function inject(html){
 if(html.split('</head>').length!==2||html.includes(name))throw Error('Missing/duplicated MCP A/T ARM entry seam');
 return html.replace('</head>','<script src="./'+name+'?v=MCP-AT-ARM-1" defer></script></head>');
}
function install(bytes,root){
 const entry=prefix+'index.html',js=fs.readFileSync(path.join(root,prefix+name));
 new Function(js.toString());
 bytes.set(entry,Buffer.from(inject(bytes.get(entry).toString())));
 bytes.set(prefix+name,js);
}
module.exports={install,inject};
