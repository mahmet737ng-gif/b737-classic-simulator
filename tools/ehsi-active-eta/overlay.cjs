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
 const minutes=Math.floor((ms+nm/gs*3600000)/60000);
 if(!Number.isSafeInteger(minutes))return null;
 const t=minutes%1440,pad=n=>String(n).padStart(2,'0');
 return pad(Math.floor(t/60))+pad(t%60)+'Z';
}
// Uses the existing vector glyph renderer; the smaller Z shares the baseline
// and is immediately adjacent to the four clock digits.
function drawWaypointEta(parent,eta,x,y){
 const value=String(eta??'');
 if(!/^\d{4}Z$/.test(value)){if(value)photoText(parent,value,x,y,23,PHOTO_COLORS.white,'end');return;}
 const g=make(parent,'g',{'data-text':value,'aria-label':value,'data-eta-format':'HHMMZ'});
 make(g,'title',{},value);
 const size=23,suffix=14,aspect=.84,zWidth=4*suffix*.1*aspect;
 const render=(text,xx,yy,px,key)=>make(g,'path',{d:glyph.svg(text,xx,yy,px,'end',aspect),
  fill:'none',stroke:PHOTO_COLORS.white,'stroke-width':Math.max(.8,px/12.5),'stroke-linecap':'round','stroke-linejoin':'round',
  'data-eta-part':key,'data-glyph-size':px});
 render(value.slice(0,4),x-zWidth-1.6,y,size,'digits');
 render('Z',x,y+(size-suffix)*.35,suffix,'zulu');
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
 e=replace(e,'function header(svg,m,status){',drawWaypointEta.toString()+'\nfunction header(svg,m,status){');
 e=replace(e,"  const eta=m.nav.activeEta??active?.eta??'----Z';\n  photoText(g,String(eta),h.right,h.top,23,PHOTO_COLORS.white,'end');",
  "  const eta=m.nav.etaLnavOnly?m.nav.activeEta:(m.nav.activeEta??active?.eta??'----Z');\n  if(eta)drawWaypointEta(g,eta,h.right,h.top);");
 for(const [p,s] of [[cockpit,c],[display,e]]){new Function(s);bytes.set(p,Buffer.from(s));}
}
module.exports={install,activeEta,drawWaypointEta};
