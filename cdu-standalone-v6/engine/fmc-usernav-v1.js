/* SHI FCOM 11.32.1–2 and Classic 11.42.39–47. Training use only. */
(function(root,factory){const api=factory(root);if(typeof module==='object'&&module.exports)module.exports=api;if(root)root.B737FmcUserNavV1=api;})(typeof globalThis==='object'?globalThis:null,function(root){
 'use strict';
 const key='b737-unified-supplemental-nav-v1', kinds=['WAYPOINT','NAVAID','AIRPORT'],banks=['TEMP','SUPP'];
 const months='JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'.split(' ');
 const intPattern={WAYPOINT:/^[A-Z0-9]{1,5}$/,NAVAID:/^[A-Z0-9]{1,4}$/,AIRPORT:/^[A-Z]{4}$/};
 const finite=Number.isFinite, own=(v,k)=>Object.hasOwn(v??{},k),clone=v=>JSON.parse(JSON.stringify(v));
 const empty=()=>({TEMP:[],SUPP:[],effective:null});
 const coords=r=>finite(r.lat)&&Math.abs(r.lat)<=90&&finite(r.lon)&&Math.abs(r.lon)<=180;
 const entry=r=>r&&intPattern[r.kind]?.test(r.ident)&&coords(r)&&
  (r.kind!=='AIRPORT'||Number.isInteger(r.elevationFt)&&r.elevationFt>=-1500&&r.elevationFt<=29000)&&
  (r.kind!=='NAVAID'||Number.isInteger(r.elevationFt)&&r.elevationFt>=-1500&&r.elevationFt<=29000&&
   /^[A-Z0-9]{1,4}$/.test(r.class||'')&&finite(r.frequencyMHz)&&r.frequencyMHz>=.19&&r.frequencyMHz<=135.975);
 function normalize(r){
  const k={kind:r.kind,ident:r.ident,lat:r.lat,lon:r.lon};for(const n of ['elevationFt','frequencyMHz','class','magvar','radial','nm','reference'])
   if(typeof r[n]==='number'&&finite(r[n])||typeof r[n]==='string'&&r[n].length<=12)k[n]=r[n];
  if(r.magvarManual===true)k.magvarManual=true;
  return k;
 }
 function count(db){
  const a=[...db.TEMP,...db.SUPP];const n=k=>a.filter(x=>x.kind===k).length;
  return {NAVAID:n('NAVAID'),AIRPORT:n('AIRPORT'),
   WAYPOINT_SHARED:Math.max(0,db.TEMP.filter(r=>r.kind==='WAYPOINT').length-20)+db.SUPP.filter(r=>r.kind==='WAYPOINT').length};
 }
 function put(db,bank,r){
  if(!banks.includes(bank)||!entry(r))return {error:'INVALID ENTRY'};
  const previous=db[bank].findIndex(x=>x.kind===r.kind&&x.ident===r.ident);
  if(db[banks.find(b=>b!==bank)].some(x=>x.kind===r.kind&&x.ident===r.ident))return {error:'INVALID ENTRY'};
  const next=clone(db),fixed=normalize(r);
  if(previous<0)next[bank].push(fixed);else next[bank][previous]=fixed;
  const n=count(next);return n.NAVAID>40||n.AIRPORT>6||n.WAYPOINT_SHARED>20?{error:'DATA BASE FULL'}:{next,fixed};
 }
 function iso(y,m,d){
  if(m<0||m>11||d<1||d>31)return null;const p=new Date(Date.UTC(y,m,d));return p.getUTCDate()===d&&p.getUTCMonth()===m?p.toISOString().slice(0,10):null;
 }
 function parseDate(s){
  const m=/^([A-Z]{3}) ?(\d{2})\/?(\d{2})$/.exec(s);return m?iso(2000+Number(m[3]),months.indexOf(m[1]),Number(m[2])):null;
 }
 function load(storage){
  let j;try{j=JSON.parse(storage?.getItem(key)||'null');}catch(_){return empty();}
  let db=empty();
  if(!j||!Array.isArray(j.SUPP)||j.SUPP.length>66)return db;
  for(const r of j.SUPP){const x=put(db,'SUPP',r);if(x.next)db=x.next;}
  if(typeof j.effective==='string'&&/^20\d\d-\d\d-\d\d$/.test(j.effective)){
   const [y,m,d]=j.effective.split('-').map(Number);db.effective=iso(y,m-1,d);
  }
  return db;
 }
 function storage(){try{return root.localStorage;}catch(_){return null;}}
 const bank=s=>s?.userNav??load(storage());
 function write(s,db,permanent=false){
  if(permanent){try{const p=storage();if(!p)throw Error();p.setItem(key,JSON.stringify({SUPP:db.SUPP,effective:db.effective}));}catch(_){return false;}}
  s.userNav=db;return true;
 }
 function finish(s,phase,ground){
  if(phase?.phase!=='FLIGHT_COMPLETE'){if(phase?.phase)delete s.lastUserNavFlightComplete;return false;}
  if(phase.reason!=='LANDING_CONFIRMED'||phase.onGround!==true||ground!==true||!Number.isInteger(phase.revision)||s.lastUserNavFlightComplete===phase.revision)return false;
  s.lastUserNavFlightComplete=phase.revision;
  if(!s.userNav?.TEMP?.length)return false;
  const db=bank(s);s.userNav={...db,TEMP:[]};
  if(s.userNavEdit?.bank==='TEMP')delete s.userNavEdit;
  return true;
 }
 function lookup(s,kind,id,utcMs){
  const db=bank(s),t=db.TEMP.find(x=>x.kind===kind&&x.ident===id);
  if(t)return {...t,status:'FOUND',source:'CREW_TEMP_NAV'};
  if(!db.effective||!finite(utcMs))return null;
  const utc=new Date(utcMs);if(!finite(utc.getTime())||utc.toISOString().slice(0,10)<db.effective)return null;
  const r=db.SUPP.find(x=>x.kind===kind&&x.ident===id);
  return r?{...r,status:'FOUND',source:'CREW_SUPP_NAV'}:null;
 }
 function parseCoord(input,axis){
  const lat=axis==='lat',m=(lat?/^([NS])(\d{2})[ °]?(\d{2}(?:\.\d)?)$/:/^([EW])(\d{3})[ °]?(\d{2}(?:\.\d)?)$/).exec(input);
  if(!m||+m[3]>=60)return null;const n=+m[2]+ +m[3]/60;
  return n>(lat?90:180)?null:/[SW]/.test(m[1])?-n:n;
 }
 function coordinate(n,axis){
  if(!finite(n))return '□□□□□□';
  const ticks=Math.round(Math.abs(n)*600),degree=Math.floor(ticks/600),minutes=(ticks%600)/10;
  return (axis==='lat'?(n<0?'S':'N'):(n<0?'W':'E'))+String(degree).padStart(axis==='lat'?2:3,'0')+'°'+minutes.toFixed(1).padStart(4,'0');
 }
 const row=(labelL='',valueL='',labelR='',valueR='')=>({labelL,valueL,labelR,valueR});
 const navKeys={LSK_L1:'WAYPOINT',LSK_R1:'NAVAID',LSK_L2:'AIRPORT'};
 const stamp=d=>d?months[Number(d.slice(5,7))-1]+d.slice(8)+'/'+d.slice(2,4):'□□□□□□□';
 const editing=s=>s.userNavEdit?.bank===(s.page==='SUPP_NAV'?'SUPP':'TEMP')?s.userNavEdit:null;
 const owns=s=>s.page==='SUPP_NAV'||s.page==='NAV_DATA'&&!!(editing(s)||s.userNavSummary);
 function view(s){
  if(!owns(s))return null;
  const db=bank(s),pin=s.userNavSummary,res=editing(s),r=res?.record;
  const title=s.page==='SUPP_NAV'?'SUPP NAV DATA':'REF NAV DATA';
  const rows=Array.from({length:6},()=>row());
  if(pin){
   const list=[...db.TEMP.map(x=>['TEMP',x]),...db.SUPP.map(x=>['SUPP',x])],count=Math.max(1,list.length),i=Math.min(count-1,Math.max(0,pin.i));
   if(list[i]){const [src,x]=list[i];rows[0]=row(x.kind,x.ident);rows[2]=row('LATITUDE',coordinate(x.lat,'lat'),'LONGITUDE',coordinate(x.lon,'lon'));rows[5]=row('','<INDEX');return {title:src+' NAV SUMMARY',number:i+1,count,rows};}
   rows[5]=row('','<INDEX');return {title:'NAV SUMMARY',number:1,count:1,rows};
  }
  if(!r){
   rows[0]=row('WPT IDENT','-----','NAVAID IDENT','----');rows[1]=row('AIRPORT IDENT','----','',db.TEMP.length||db.SUPP.length?'SUMMARY>':'');
   rows[2]=row('','','EFF FRM MON DY/YR',stamp(db.effective));rows[5]=row('','<INDEX',!(s.active?.ORIGIN||s.stagedRoute?.ORIGIN||s.pending?.ORIGIN)?'DELETE ALL':'',!(s.active?.ORIGIN||s.stagedRoute?.ORIGIN||s.pending?.ORIGIN)?'SUPP DATA>':'');
   return {title,number:1,count:1,rows};
  }
  rows[2]=row('LATITUDE',coordinate(r.lat,'lat'),'LONGITUDE',coordinate(r.lon,'lon'));
  if(r.kind==='NAVAID'){
   rows[0]=row('','','NAVAID IDENT',r.ident);rows[1]=row('','','CLASS',r.class??'□□□□');
   rows[3]=row('FREQ',finite(r.frequencyMHz)?r.frequencyMHz.toFixed(2):'□□□□','ELEVATION',finite(r.elevationFt)?r.elevationFt+'FT':'□□□□');
   rows[4]=row('MAG VAR',finite(r.magvar)?(r.magvar<0?'W ':'E ')+Math.abs(r.magvar)+'°':'');
  }else if(r.kind==='AIRPORT'){
   rows[0]=row('RUNWAY IDENT','-----');rows[1]=row('AIRPORT IDENT',r.ident);
   rows[3]=row('','','ELEVATION',finite(r.elevationFt)?r.elevationFt+'FT':'□□□□');
   rows[4]=row('MAG VAR',finite(r.magvar)?(r.magvar<0?'W ':'E ')+Math.abs(r.magvar)+'°':'');
  }else{
   rows[0]=row('WPT IDENT',r.ident);rows[1]=rows[2];rows[2]=row('MAG VAR',finite(r.magvar)?(r.magvar<0?'W ':'E ')+Math.abs(r.magvar)+'°':'');
   rows[3]=row('REF IDENT',r.reference??'','RADIAL/DIST',finite(r.radial)?r.radial+'°/'+r.nm+'NM':'');
  }
  rows[5]=row('','<INDEX');
  return {title,number:1,count:1,rows};
 }
 const originPresent=s=>!!(s.active?.ORIGIN||s.stagedRoute?.ORIGIN||s.pending?.ORIGIN);
 const inUse=(s,id)=>[s.active,s.pending,s.stagedRoute].some(a=>Object.entries(a??{}).some(([k,v])=>/^(?:ORIGIN|DEST|TO\d+|ACTIVE_.*|HOLD_.*|WPT\d+)$/.test(k)&&(v===id||k.startsWith('HOLD_')&&String(v).includes('"ident":"'+id+'"'))))||
  [...(s.fmcPageInputs?.sequence?.remainingLegs??[]),...(s.fmcPageInputs?.sequence?.flownLegs??[])].some(r=>r.ident===id);
 function radialPoint(r,ref){
  if(!coords(ref)||!finite(ref.magvar))return null;
  const d=r.nm/3440.065,a=(r.radial+ref.magvar)*Math.PI/180,p=ref.lat*Math.PI/180,l=ref.lon*Math.PI/180;
  const y=Math.asin(Math.sin(p)*Math.cos(d)+Math.cos(p)*Math.sin(d)*Math.cos(a));
  const x=l+Math.atan2(Math.sin(a)*Math.sin(d)*Math.cos(p),Math.cos(d)-Math.sin(p)*Math.sin(y));
  return {lat:y*180/Math.PI,lon:(x*180/Math.PI+540)%360-180};
 }
 function invoke(s,pages,k,core,options={}){
  const n=s.page==='SUPP_NAV'?'SUPP':'TEMP',input=String(s.scratch??'').trim().toUpperCase();
  const fail=text=>{core.addMessage(s,text);return true;},clear=()=>{s.scratch='';s.message='';return true;};
  const goIndex=()=>{delete s.userNavSummary;delete s.userNavEdit;s.scratch='';core.choose(s,pages,'INDEX');return true;};
  if(s.page==='NAV_DATA'&&!editing(s)&&!s.userNavSummary&&k==='LSK_R2'&&!input&&(bank(s).TEMP.length||bank(s).SUPP.length)&&!s.refNavSelection){s.userNavSummary={i:0};return clear();}
  const active=owns(s);if(!active&&s.page!=='NAV_DATA')return false;
  const isKey=/^LSK_[LR][1-6]$/.test(k);
  if(n==='SUPP'&&s.fmcOnGroundVerified!==true){if(isKey&&k==='LSK_L6')return goIndex();return k==='EXEC'||isKey?fail('KEY INACTIVE'):false;}
  const db=bank(s),edit=editing(s),r=edit?.record;
  if(s.userNavSummary){
   if(k==='LSK_L6'||k==='LSK_L4'){delete s.userNavSummary;return clear();}
   if(k==='NEXT_PAGE'||k==='PREV_PAGE'){const size=Math.max(1,db.TEMP.length+db.SUPP.length);s.userNavSummary.i=(s.userNavSummary.i+(k==='NEXT_PAGE'?1:-1)+size)%size;return clear();}
   return isKey?fail('KEY INACTIVE'):false;
  }
  if(k==='EXEC'){
   if(!edit||!edit.dirty)return false;
   if(Object.keys(s.pending??{}).length)return fail('KEY INACTIVE');
   const p=put(db,n,r);if(p.error)return fail(p.error);
   if(!write(s,p.next,n==='SUPP'))return fail('KEY INACTIVE');
   s.userNavEdit={bank:n,record:p.fixed,dirty:false};
   return clear();
  }
  if(!isKey)return false;
  if(active&&(k==='LSK_L6'||r?.kind==='WAYPOINT'&&k==='LSK_L5'))return goIndex();
  if(!r){
   if(n==='SUPP'&&k==='LSK_R2'&&!input&&(db.TEMP.length||db.SUPP.length)){s.userNavSummary={i:0};return clear();}
   if(n==='SUPP'&&k==='LSK_R3'){
    if(!input){s.scratch=stamp(db.effective).replace(/□/g,'');return true;}
    const d=parseDate(input);if(!d)return fail('INVALID ENTRY');
    if(!write(s,{...db,effective:d},true))return fail('KEY INACTIVE');return clear();
   }
   if(n==='SUPP'&&k==='LSK_R6'&&!input&&!originPresent(s)){
    if(db.SUPP.some(x=>inUse(s,x.ident)))return fail('KEY INACTIVE');
    if(!write(s,{...db,SUPP:[],effective:null},true))return fail('KEY INACTIVE');return clear();
   }
   const kind=navKeys[k];if(!kind||!input)return n==='TEMP'?false:fail('KEY INACTIVE');
   if(s.refNavSelection&&n==='TEMP')return false;
   if(kind==='WAYPOINT'&&/^RW\d{1,2}[LRC]?$/.test(input))return n==='TEMP'?false:fail('INVALID ENTRY');
   if(!intPattern[kind].test(input))return n==='TEMP'?false:fail('INVALID ENTRY');
   const found=db[n].find(r=>r.kind===kind&&r.ident===input);
   if(found){s.userNavEdit={bank:n,record:{...found},dirty:false};return clear();}
   const published=options.lookup?.(kind,input);
   const other=db[n==='TEMP'?'SUPP':'TEMP'].find(r=>r.kind===kind&&r.ident===input);
   if(other||published?.status==='FOUND'||published?.status==='AMBIGUOUS')return n==='TEMP'?false:fail('INVALID ENTRY');
   if(published?.status!=='NOT_FOUND')return n==='TEMP'?false:fail('NAV DATA UNAVAILABLE');
   s.userNavEdit={bank:n,record:{kind,ident:input},dirty:false};return clear();
  }
  const idKey=r.kind==='WAYPOINT'?'LSK_L1':r.kind==='AIRPORT'?'LSK_L2':'LSK_R1';
  if(k===idKey&&input==='DELETE'){
   if(inUse(s,r.ident))return fail('KEY INACTIVE');
   if(db[n].some(x=>x.kind===r.kind&&x.ident===r.ident)&&!write(s,{...db,[n]:db[n].filter(x=>x.kind!==r.kind||x.ident!==r.ident)},n==='SUPP'))return fail('KEY INACTIVE');
   delete s.userNavEdit;return clear();
  }
  if(!input){const v=view(s).rows[Number(k.at(-1))-1]?.[k[4]==='L'?'valueL':'valueR'];if(v&&!v.includes('□')&&!/^[-]+$/.test(v))s.scratch=v;return true;}
  let x=null,name=null;
  const coordRow=r.kind==='WAYPOINT'?'2':'3';
  if(k.endsWith(coordRow)&&/^LSK_[LR][23]$/.test(k)){name=k.includes('_L')?'lat':'lon';x=parseCoord(input,name);}
  else if(r.kind!=='WAYPOINT'&&k==='LSK_R4'){name='elevationFt';x=/^[+-]?\d{1,5}(?:FT)?$/.test(input)?Number(input.replace('FT','')):null;}
  else if(r.kind==='NAVAID'&&k==='LSK_R2'){name='class';x=/^[A-Z0-9]{1,4}$/.test(input)?input:null;}
  else if(r.kind==='NAVAID'&&k==='LSK_L4'){name='frequencyMHz';x=/^\d{1,3}\.\d{1,3}$/.test(input)?Number(input):null;}
  else if(k===(r.kind==='WAYPOINT'?'LSK_L3':'LSK_L5')){name='magvar';x=/^[EW] ?\d{1,3}°?$/.test(input)?Number(input.slice(1).replace('°',''))*(input[0]==='W'?-1:1):null;if(Math.abs(x)>180)x=null;}
  else if(r.kind==='WAYPOINT'&&(k==='LSK_L4'||k==='LSK_R4')){
   const next={...r};
   if(k==='LSK_L4'){if(!intPattern.WAYPOINT.test(input))return fail('INVALID ENTRY');next.reference=input;}
   else{const m=/^(\d{1,3})\/(\d{1,3}(?:\.\d)?)$/.exec(input);if(!m||+m[1]>360||+m[2]<=0)return fail('INVALID ENTRY');next.radial=+m[1]%360;next.nm=+m[2];}
   if(next.reference&&finite(next.radial)){
    const ref=options.reference?.(next.reference),p=radialPoint(next,ref);if(!p)return fail('NOT IN DATA BASE');Object.assign(next,p);const v=options.variation?.(p);if(finite(v)&&!next.magvarManual)next.magvar=v;
   }
   s.userNavEdit={bank:n,record:next,dirty:true};return clear();
  }
  if(!name||x===null)return fail('INVALID ENTRY');
  const next={...r,[name]:x};
  if(name==='magvar')next.magvarManual=true;
  if((name==='lat'||name==='lon')&&coords(next)&&!next.magvarManual){const v=options.variation?.(next);if(finite(v))next.magvar=v;}
  s.userNavEdit={bank:n,record:next,dirty:true};return clear();
 }
 function trackPilot(s,p){
  const r={...p,kind:'WAYPOINT'};if(!entry(r))return null;
  const out=put(bank(s),'TEMP',r);return out.error?null:out.next;
 }
 return Object.freeze({bank,put,count,load,finish,lookup,parseCoord,trackPilot,view,invoke,stamp});
});
