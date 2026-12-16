// Offline simulator research. All page references are 1-based PDF page numbers.
function requireValue(test, code) { if (!test) throw new RangeError(code) }
function keysMatch(x, keys) {
  requireValue(x && typeof x==='object' && !Array.isArray(x) &&
    Object.keys(x).length===keys.length && keys.every(k=>Object.hasOwn(x,k)), 'INPUT_KEYS')
}
const unique = a => [...new Set(a)]
function makeTree(rows,depth) {
  if(!depth) {
    requireValue(rows.length===1,'DUPLICATE_NODE')
    return rows[0]
  }
  const map=new Map()
  for (const [x,...row] of rows) {
    if(!map.has(x)) map.set(x,[])
    map.get(x).push(row)
  }
  for(const [x,list] of map) map.set(x,makeTree(list,depth-1))
  return {map,keys:[...map.keys()].sort((a,b)=>a-b)}
}
function summarize(results) {
  return {simulation_only:true, pages:unique(results.flatMap(r=>r.pages)).sort((a,b)=>a-b),
    quality:unique(results.flatMap(r=>r.quality)), interpolated:results.some(r=>r.interpolated)}
}
export function createPerformance(data) {
  requireValue(data.meta.revision==='0.8' && data.meta.simulation_only===true,'SCHEMA')
  const indexes=new Map()
  function lookup(variant,name,input,{trace=false}={}) {
    const id=variant+'/'+name
    const t=data.tables[id]
    requireValue(t && t.variant===variant && t.name===name,'NO_TABLE')
    keysMatch(input,t.axes)
    const used=[],pages=[],bins={}
    let interpolated=false
    if(!indexes.has(id)) indexes.set(id,makeTree(t.records,t.axes.length))
    function sample(node,i,path) {
      if(i===t.axes.length) {
        const q=node.at(-1),v=node.slice(0,-2)
        requireValue(!q.includes('review_required') && v.every(Number.isFinite),'WITHHELD')
        used.push(q);pages.push(node.at(-2))
        return trace?{v,t:{kind:"cell",page:node.at(-2),quality:q,coords:path,values:v}}:{v}
      }
      const ax=t.axes[i]
      let x=input[ax]
      requireValue(Number.isFinite(x),'NONFINITE')
      if(x<t.bin_le?.[ax]) x=bins[ax]=t.bin_le[ax]
      if(node.map.has(x)) {
        const a=sample(node.map.get(x),i+1,trace?{...path,[ax]:x}:null)
        return trace && x!==input[ax]?{v:a.v,t:{kind:"bin",axis:ax,input:input[ax],x,child:a.t}}:a
      }
      requireValue(!t.exact_axes?.includes(ax),'EXACT_AXIS_ONLY')
      const j=node.keys.findIndex(v=>v>x)
      requireValue(j>0,'OUT_OF_RANGE:'+ax)
      const lo=node.keys[j-1],hi=node.keys[j]
      requireValue(!(hi-lo>t.max_gap?.[ax]),'GAP:'+ax)
      const a=sample(node.map.get(lo),i+1,trace?{...path,[ax]:lo}:null)
      const b=sample(node.map.get(hi),i+1,trace?{...path,[ax]:hi}:null)
      interpolated=true
      const v=a.v.map((v,k)=>v+(b.v[k]-v)*(x-lo)/(hi-lo))
      return trace?{v,t:{kind:"between",axis:ax,x,lo,hi,values:v,lower:a.t,upper:b.t}}:{v}
    }
    const result=sample(indexes.get(id),0,trace?{}:null)
    return {id,source:t.source,simulation_only:true,values:Object.fromEntries(t.fields.map((k,i)=>[k,result.v[i]])),
      pages:unique(pages).sort((a,b)=>a-b),quality:unique(used),interpolated,bins,...(trace?{lookup_trace:{name,fields:t.fields,axes:t.axes,node:result.t}}:{})}
  }
  function takeoffSpeeds(variant,{flaps,mass_kg,alt_ft,oat_c,...extra}) {
    keysMatch(extra,[])
    requireValue([1,5,15].includes(flaps),'FLAPS')
    const transfer=lookup(variant,'afm_speed_transfer_f'+flaps,{alt_ft,oat_c})
    const x={mass_kg,ordinate_px:transfer.values.ordinate_px}
    const vr=lookup(variant,'afm_vr_f'+flaps,x),v2=lookup(variant,'afm_v2_f'+flaps,x)
    requireValue(v2.values.kias>=vr.values.kias,'TRACE_ORDER')
    return {...summarize([transfer,vr,v2]),source:'AFM',variant,flaps,vr_kt:vr.values.kias,v2_kt:v2.values.kias}
  }
  function n1(variant,mode,{alt_ft,tat_c,kias,engines,packs,engine_ai,wing_ai,...extra}) {
    keysMatch(extra,[])
    requireValue(['CLB','GA','MCT_INITIAL','MCT_OEI'].includes(mode),'MODE')
    requireValue([1,2].includes(engines) && typeof engine_ai==='boolean' && typeof wing_ai==='boolean','CONFIG')
    requireValue(['AUTO','OFF','HIGH'].includes(packs),'PACKS')
    if(mode.startsWith('MCT')) requireValue(engines===1 && packs==='AUTO','MCT_CONFIG')
    if(mode==='CLB') requireValue(engines===2,'CLB_CONFIG')
    if(mode!=='GA') requireValue(!wing_ai || engine_ai,'ANTI_ICE')
    const x={alt_ft,tat_c}
    if(mode==='MCT_OEI') x.kias=kias
    else requireValue(kias===undefined,'FIXED_SCHEDULE')
    const base=lookup(variant,'n1_'+mode,x), parts=[base],corrections={}
    function add(kind) {
      const row=lookup(variant,'bleed_'+mode+'_'+kind,mode==='GA'?{tat_c}:{alt_ft})
      parts.push(row);corrections[kind]=row.values.delta_n1_pct
    }
    if(packs!=='AUTO') add('packs_'+packs.toLowerCase())
    if(mode==='GA'){ if(wing_ai) add(engines===1?'wing_ai_OEI':'wing_ai_aEO') }
    else if(engine_ai) add(wing_ai?'engine_wing_ai':'engine_ai')
    const base_n1_pct=base.values.n1_pct
    return {...summarize(parts),variant,mode,source:'QRH',base_n1_pct,corrections,
      n1_pct:Object.values(corrections).reduce((a,b)=>a+b,base_n1_pct)}
  }
  function landingCoefficients(variant,page,surface,brakes) {
    const rr=data.landing.filter(r=>r[0]===variant && r[1]===page && r[3]===surface && r[4]===brakes)
    requireValue(rr.length===1,'NO_UNIQUE_LANDING_ROW')
    return Object.fromEntries(data.meta.landing_columns.map((k,i)=>[k,rr[0][i]]))
  }
  function normalLanding(variant,page,surface,brakes,x) {
    const r=landingCoefficients(variant,page,surface,brakes)
    const inc={374:200,375:180,376:160,548:200,549:180,550:160,606:350,607:300,608:260,764:200,765:180,766:160}
    requireValue(Object.hasOwn(inc,page),'NORMAL_ONLY')
    keysMatch(x,['mass_kg','alt_ft','headwind_kt','downhill_pct','isa_delta_c','above_vref_kt','reversers','manual_speedbrakes'])
    const {mass_kg,alt_ft,headwind_kt,downhill_pct,isa_delta_c,above_vref_kt,reversers,manual_speedbrakes}=x
    requireValue([mass_kg,alt_ft,headwind_kt,downhill_pct,isa_delta_c,above_vref_kt].every(Number.isFinite)
      && mass_kg>0 && alt_ft>=0 && above_vref_kt>=0 && [0,1,2].includes(reversers) && typeof manual_speedbrakes==='boolean','LANDING_INPUT')
    const pair=(v,pos,neg)=>Math.abs(v)*(v>=0?pos:neg)
    const terms_ft={ref:r.ref_ft,mass:pair((mass_kg-r.ref_kg)/5000,r.heavier,r.lighter),
      altitude:r.alt*alt_ft/1000,wind:pair(headwind_kt/10,r.head,r.tail),
      slope:pair(downhill_pct,r.downhill,r.uphill),temp:pair(isa_delta_c/10,r.hotter,r.colder),
      speed:r.speed*above_vref_kt/r.speed_step_kt,reverse:[r.no_rev,r.one_rev,0][reversers],
      speedbrake:manual_speedbrakes && brakes==='MAX MANUAL'?inc[page]:0}
    const distance_ft=Object.values(terms_ft).reduce((a,b)=>a+b,0)
    requireValue(distance_ft>0 && Number.isFinite(distance_ft),'DISTANCE')
    return {variant,source:'QRH',simulation_only:true,page,terms_ft,distance_ft,
      printed_margin_pct:page>=606 && page<=608 && surface!=='Dry'?15:0,limits_checked:false}
  }
  function reducedTakeoff400(variant,x) {
    keysMatch(x,['alt_ft','oat_c','assumed_c','packs'])
    const {alt_ft,oat_c,assumed_c,packs}=x
    requireValue(variant==='737-400@22000' && ['AUTO','OFF'].includes(packs),'CONFIG')
    requireValue([alt_ft,oat_c,assumed_c].every(Number.isFinite),'NONFINITE')
    const lo=lookup(variant,'min_assumed_temp',{alt_ft})
    const hi=lookup(variant,'max_assumed_temp',{alt_ft,oat_c:Math.max(oat_c,15)})
    const min_c=lo.values.temp_c,max_c=hi.values.temp_c
    requireValue(assumed_c>oat_c && assumed_c>=min_c && assumed_c<=max_c,'ASSUMED_TEMP')
    const base=lookup(variant,'assumed_n1_base',{alt_ft,assumed_c})
    const delta=lookup(variant,'assumed_n1_delta',{oat_c,delta_c:assumed_c-oat_c})
    const base_n1_pct=base.values.n1_pct,reduction_pct_points=delta.values.delta_n1_pct
    const packs_delta=packs==='OFF'?1:0
    return {...summarize([lo,hi,base,delta]),variant,source:'QRH',min_c,max_c,base_n1_pct,reduction_pct_points,packs_delta,
      n1_pct:base_n1_pct-reduction_pct_points+packs_delta,limits_checked:false}
  }
  function trim400(variant,x,options) {
    keysMatch(x,['mass_kg','cg_mac_pct','flaps'])
    const {mass_kg,cg_mac_pct,flaps}=x
    requireValue(variant==='737-400@22000' && [5,15].includes(flaps),'CONFIG')
    requireValue(Number.isFinite(mass_kg) && mass_kg>0,'MASS')
    const r=lookup(variant,'trim_max_to_f'+flaps,{cg_mac_pct},options)
    const delta_units=mass_kg<=45360?-.5:mass_kg>=61235?.5:0
    return {...summarize([r]),source:'QRH',variant,flaps,...(r.lookup_trace?{proof_tables:[r.lookup_trace]}:{}),delta_units,trim_units:r.values.base_units+delta_units,limits_checked:false}
  }
  function nonNormalLanding300(variant,surface,condition,x) {
    requireValue(variant==='737-300@20000','CONFIG')
    keysMatch(x,['mass_kg','alt_ft','headwind_kt','downhill_pct','above_chart_speed_kt'])
    const {mass_kg,alt_ft,headwind_kt,downhill_pct,above_chart_speed_kt}=x
    requireValue(Object.values(x).every(Number.isFinite) && mass_kg>0 && alt_ft>=0 && above_chart_speed_kt>=0,'LANDING_INPUT')
    const a=lookup(variant,'nn_'+surface+'_'+condition,{}),r=a.values
    const pair=(v,pos,neg)=>Math.abs(v)*(v>=0?pos:neg)
    const terms_ft={ref:r.ref_ft,mass:pair((mass_kg-48000)/2000,r.heavier,r.lighter),
      altitude:r.alt*alt_ft/1000,wind:pair(headwind_kt/10,r.head,r.tail),
      slope:pair(downhill_pct,r.downhill,r.uphill),speed:r.speed*above_chart_speed_kt/10}
    const distance_ft=Object.values(terms_ft).reduce((a,b)=>a+b,0)
    requireValue(distance_ft>0 && Number.isFinite(distance_ft),'DISTANCE')
    return {...summarize([a]),variant,source:'QRH',terms_ft,distance_ft,limits_checked:false}
  }
  return {lookup,takeoffSpeeds,n1,landingCoefficients,normalLanding,nonNormalLanding300,trim400,reducedTakeoff400}
}
