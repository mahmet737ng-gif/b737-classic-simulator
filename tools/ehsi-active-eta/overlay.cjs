'use strict';
// Display-only UTC estimate from a qualified executed LNAV leg.
function activeEta(src,clock,session,expectedPlanKey){
 const fmc=src?.fmc,g=fmc?.guidance,q=g?.sequence,leg=g?.activeLeg,route=fmc?.route;
 const gs=src?.groundSpeed,nm=leg?.distanceNm,ms=clock?.value?.epochMs;
 if(clock?.quality!=='VALID'||!Number.isSafeInteger(ms)||ms<0||
  !Number.isFinite(gs)||gs<=0||!Number.isFinite(nm)||nm<0||
  session?.routeActivated!==true||!expectedPlanKey||fmc?.operational!==true||fmc.failed===true||
  route?.active!==true||route.planKey!==expectedPlanKey||q?.planKey!==expectedPlanKey||
  q.routeRevision!==(session.routeRevision??0)||q.origin!==session.active?.ORIGIN||q.dest!==session.active?.DEST||
  g.lnavActive!==true||q.ended===true||q.blocked===true||!q.activeIdent||leg.ident!==q.activeIdent||
  !Number.isInteger(leg.index)||leg.index!==q.activeIndex)return null;
 const tenths=Math.round((ms+nm/gs*3600000)/6000);
 if(!Number.isSafeInteger(tenths))return null;
 const t=tenths%14400,pad=n=>String(n).padStart(2,'0');
 return pad(Math.floor(t/600))+':'+pad(Math.floor(t/10)%60)+'.'+(t%10)+'Z';
}
const cockpit='panel-mosaic-lab/cockpit/desktop-bundle-e95cafe23edf160f.js';
const display='efis-display-lab/desktop-bundle-d98e6f1d2a33c62b.js';
function replace(s,a,b){
 if(!s||s.split(a).length!==2)throw Error('EHSI ETA marker mismatch: '+a.slice(0,100));
 return s.replace(a,b);
}
function install(bytes){
 let c=String(bytes.get(cockpit)||'');
 c=replace(c,' function mount(win){',' '+activeEta.toString()+'\n function mount(win){');
 c=replace(c,'    if(!preview)model.positionDifferences=','    if(!preview){model.nav.etaLnavOnly=true;model.nav.activeEta=activeEta(src,snapshot?.[\'clock.utc\'],sessionState,win.B737AvionicsFmcComputerV1?.planKey?.(sessionState));}\n    if(!preview)model.positionDifferences=');
 let e=String(bytes.get(display)||'');
 e=replace(e,"  const eta=m.nav.activeEta??active?.eta??'----Z';\n  photoText(g,String(eta),h.right,h.top,23,PHOTO_COLORS.white,'end');",
  "  const eta=m.nav.etaLnavOnly?m.nav.activeEta:(m.nav.activeEta??active?.eta??'----Z');\n  if(eta)photoText(g,String(eta),h.right,h.top,23,PHOTO_COLORS.white,'end');");
 for(const [p,s] of [[cockpit,c],[display,e]]){new Function(s);bytes.set(p,Buffer.from(s));}
}
module.exports={install,activeEta};
