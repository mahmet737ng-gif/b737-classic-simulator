'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const COCKPIT='panel-mosaic-lab/cockpit/',BANK=COCKPIT+'audio-sounds-v1/';
function exact(source,from,to){if(source.split(from).length!==2)throw Error('Non-propulsion audio hook drift: '+from.slice(0,100));return source.replace(from,to);}
function gitHash(body){return crypto.createHash('sha1').update('blob '+body.length+'\0').update(body).digest('hex');}
function install({bytes,root,out}){
 const dir=path.join(root,BANK),manifest=JSON.parse(fs.readFileSync(path.join(dir,'transfer-manifest.json'),'utf8'));
 if(manifest.schema!=='b737-nonpropulsion-audio-transfer/1'||manifest.assets.length!==32)throw Error('Incomplete non-propulsion audio bank');
 const names=new Set();for(const a of manifest.assets){if(!/^[a-z0-9_]+$/.test(a.id)||a.file!==a.id+'.wav'||/engine|apu|cfm56/.test(a.id)||a.owner!=='adapter'||names.has(a.id)||!/^[a-f0-9]{40}$/.test(a.git_sha))throw Error('Rejected audio asset: '+a.id);names.add(a.id);const data=fs.readFileSync(path.join(dir,a.file));if(gitHash(data)!==a.git_sha)throw Error('Audio checksum mismatch: '+a.id);bytes.set(BANK+a.file,data);}
 for(const f of ['player.js','bridge.js','manifest.json','transfer-manifest.json'])bytes.set(BANK+f,fs.readFileSync(path.join(dir,f)));
 const entry=COCKPIT+'index.html';let html=bytes.get(entry).toString('utf8');html=exact(html,'</head>','<script>window.B737AudioBootStarted=performance.now();</script><script src="./audio-sounds-v1/player.js?v=SOUNDS-ZIP-0003" defer></script><script src="./audio-sounds-v1/bridge.js?v=SOUNDS-ZIP-0003" defer></script></head>');bytes.set(entry,Buffer.from(html));
 const welcome=COCKPIT+'unified-welcome-v1.js';let w=bytes.get(welcome).toString('utf8');w=exact(w,'  function beginFlight(now) {',`  function beginFlight(now) {
    const audio = win.B737NonPropulsionAudioV1;
    if (!audio && !['unsupported','failed'].includes(win.document.documentElement.dataset.nonpropulsionAudio)) {
      if (now-(win.B737AudioBootStarted??now)<20000) return;
      win.document.documentElement.dataset.nonpropulsionAudio='failed';
    }
    if (audio && !audio.ready() && !audio.failed()) return;`);
 w=exact(w,"  start.addEventListener('click', () => {", "  start.addEventListener('click', () => {\n    win.B737NonPropulsionAudioV1?.unlock();");
 w=exact(w,'    const labels = [];',`    const labels = [];
    if (win.B737NonPropulsionAudioV1 && !win.B737NonPropulsionAudioV1.ready() && !win.B737NonPropulsionAudioV1.failed()) labels.unshift('Preloading cockpit audio…');`);
 bytes.set(welcome,Buffer.from(w));
 const trim=COCKPIT+'desktop-bundle-f1289c3f47af2175.js';let t=bytes.get(trim).toString('utf8');t=exact(t,'function stopDrive(){\n drive=null;',"function stopDrive(){\n if(drive)send('b737:nonpropulsion-trim-stop',{});\n drive=null;");bytes.set(trim,Buffer.from(t));
 for(const name of ['photo-viewer-v2.js','viewer.js']){const relative='cb-panel-lab/'+name;const data=bytes.get(relative)||fs.readFileSync(path.join(out,relative));let c=data.toString('utf8');c=exact(c,' persist();syncButton(rec.button);',` try{const a=window.parent?.B737NonPropulsionAudioV1||window.opener?.B737NonPropulsionAudioV1;a?.cb(action);}catch{}\n persist();syncButton(rec.button);`);bytes.set(relative,Buffer.from(c));}
 // Bind CDU physical input owner (mouse and keyboard); long CLR has a distinct path.
 const cdu='cdu-standalone-v6/app.js';let cd=bytes.get(cdu).toString('utf8');
 cd=exact(cd,'function send(k){',"function soundPhysicalKey(k){try{if(window.parent!==window)window.parent.B737NonPropulsionAudioV1?.physicalKey(k);}catch{}}\nfunction send(k){\n soundPhysicalKey(k);");
 cd=exact(cd,'handled=true;core.press(state,pages,c.id,{longPress:true});','handled=true;soundPhysicalKey(c.id);core.press(state,pages,c.id,{longPress:true});');
 bytes.set(cdu,Buffer.from(cd));
 // The TCAS owner in the pinned release has not been confirmed. Do not mount a parallel voice owner.
 const lab='audio-transfer-lab/index.html';bytes.set(lab,fs.readFileSync(path.join(root,lab)));
 console.log('Non-propulsion overlay: 32 checksum-verified recordings; existing warning and propulsion owners retained.');
}
module.exports={install,gitHash};
