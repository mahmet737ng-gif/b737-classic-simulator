'use strict';
// Boeing 737 Classic FCOM D6-27370-400E-TBCE, 10.32.13.
// Presentation only: extrapolate the *observed* vertical rate and GS along
// current track, not MCP-commanded VS, radio altitude, or the LNAV route.
function altitudeRangeArc(src, ground, flight, mode, range) {
 if((mode!=='MAP'&&mode!=='CTR_MAP')||src?.displayPowered!==true||
    src.video!==true||src.mcp?.powered!==true||src.adc?.sensorValid===false||
    !Number.isFinite(src.track)||ground?.quality!=='VALID'||
    ground.value?.onGround!==false||flight?.airborne!==true)return null;
 const current=src.adc?.pressureAltitudeFt,target=src.mcp.altitudeSelectedFt;
 const verticalSpeed=flight.vsFpm,groundSpeed=src.groundSpeed;
 if(![current,target,verticalSpeed,groundSpeed,range].every(Number.isFinite)||
    verticalSpeed===0||groundSpeed<=0||range<=0)return null;
 const distanceNm=((target-current)/verticalSpeed)*(groundSpeed/60);
 return distanceNm>0&&distanceNm<=range?{current,target,verticalSpeed}:null;
}
const cockpit='panel-mosaic-lab/cockpit/desktop-bundle-e95cafe23edf160f.js';
function replace(s,a,b){
 if(!s||s.split(a).length!==2)throw Error('EHSI altitude-range arc marker mismatch: '+a);
 return s.replace(a,b);
}
function install(bytes){
 let c=String(bytes.get(cockpit)||'');
 c=replace(c,' function mount(win){',' '+altitudeRangeArc.toString()+'\n function mount(win){');
 c=replace(c,"'electrical.buses','irs.left','irs.right','mcp.state','fmc.computed',","'electrical.buses','irs.left','irs.right','mcp.state','fmc.computed','aircraft.airground',");
 c=replace(c,'    if(!preview)fcomState?.prepare(seat,model,','    if(!preview)model.altitudeArc=altitudeRangeArc(src,snapshot?.[\'aircraft.airground\'],scenarioState,model.mode,model.range);\n    if(!preview)fcomState?.prepare(seat,model,');
 c=replace(c,".filter(topic=>/^(airdata|navigation)\\\./.test(topic)&&snapshot?.[topic]?.quality==='VALID')"," .filter(topic=>(topic==='aircraft.airground'||/^(airdata|navigation)\\\./.test(topic))&&snapshot?.[topic]?.quality==='VALID')");
 c=replace(c,"'b737:flight-location-reference','b737:flight-scenario-state'","'b737:flight-location-reference','b737:flight-scenario-state','b737:flight-scenario-stopped'");
 new Function(c);
 bytes.set(cockpit,Buffer.from(c));
}
module.exports={install,altitudeRangeArc};
