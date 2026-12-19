/* Green MCP A/T ARM indicator. Boeing 737 Classic FCOM §4.10.3, item 2.
 * Artwork registration: approved 2172 × 433 B737_MCP_Blank_Panel.png,
 * native aperture center (416.5,124). Use the existing native MCP SVG
 * transform for both deck presentations; leave all unlit photo pixels intact.
 */
(() => {
 'use strict';
 const ns='http://www.w3.org/2000/svg';
 const roots=new Map();
 let active=false,serial=0;
 function svg(tag,attrs){
  const node=document.createElementNS(ns,tag);
  for(const [k,v] of Object.entries(attrs))node.setAttribute(k,v);
  return node;
 }
 function show(lamp){
  lamp.style.display=active?'':'none';
  lamp.setAttribute('data-on',String(active));
 }
 function mount(){
  for(const [owner] of roots)if(!owner.isConnected)roots.delete(owner);
  for(const owner of document.querySelectorAll('[data-piece="mcp"] > .mcp-v3-overlay')){
   if(roots.has(owner)||owner.getAttribute('viewBox')!=='0 0 2172 433')continue;
   const photoLamp=svg('g',{'data-mcp-at-arm-physical-lamp':'','aria-hidden':'true','pointer-events':'none'});
   const id='mcp-at-arm-lens-'+(++serial);
   const defs=svg('defs',{});
   const lens=svg('radialGradient',{id,cx:'.43',cy:'.38',r:'.64'});
   for(const [offset,color] of [['0%','#d2ff90'],['49%','#9ce95c'],['79%','#66ba40'],['100%','#215627']])
    lens.append(svg('stop',{offset,'stop-color':color}));
   defs.append(lens);
   // Entire visible lens stays inside the black aperture, including edges.
   photoLamp.append(defs,svg('circle',{cx:'416.5',cy:'124',r:'16.5',fill:'url(#'+id+')'}));
   show(photoLamp);
   owner.append(photoLamp);
   roots.set(owner,photoLamp);
  }
 }
 function update(out){
  const next=out?.schema==='B737_MCP_AFDS_OUTPUT_V1'&&out.power===true&&out.controls?.atArm===true&&out.lamps?.AT_ARM===true;
  if(active===next)return;
  active=next;
  if(!roots.size)mount();
  for(const lamp of roots.values())show(lamp);
 }
 function ready(){
  const output=window.B737McpAFDSBridgeV1?.getOutput?.();
  // A freshly mounted cockpit must not reuse the previous deck's lamp state.
  update(output);mount();
 }
 window.addEventListener('b737:mcp-afds-state',e=>update(e.detail));
 window.addEventListener('b737:cockpit-mounted',ready);
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',ready,{once:true});else ready();
})();
