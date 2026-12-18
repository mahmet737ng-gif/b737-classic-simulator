'use strict';

function install(n,exact){
 const a="  const takeoffRating=input.takeoffRating??p.rating;";
 n=exact(n,a,[
  a,
  "  // Simulator-only bridge authorized for the exact non-winglet 737-500.",
  "  // Use same airframe's published 18.5K thrust schedule on a 20K installation;",
  "  // never relabel the dataset or rescale the displayed percentages.",
  "  const estimated185=input.allowProxy===true&&p.model==='737-500'&&p.rating===18500&&takeoffRating===18500&&pmc==='ON';",
  "  const lookupInstalled=estimated185?20000:p.rating;",
  "  const use185DerateTable=p.model==='737-500'&&lookupInstalled===20000&&takeoffRating===18500;",
  "  const estimatedSource='FCOM_500_18500_DERATE_SIM_PROXY';"
 ].join('\n'));
 n=exact(n,"fetch(fr,reducedModel,p.rating,takeoffRating,kind)","fetch(fr,reducedModel,lookupInstalled,takeoffRating,kind)");
 n=exact(n,"     if(assumedC<min||assumedC>max){",[
  "    // In this simulator proxy, low selections below the proven reduction",
  "    // envelope retain full rated thrust; don't invent a reduced schedule.",
  "    if(estimated185&&assumedC<min&&assumedC<=max){",
  "     const full=n1({...input,mode:'TO',assumedC:null});",
  "     return {...full,assumedTemperatureEnvelope,selectionNoReduction:true};",
  "    }",
  "     if(assumedC<min||assumedC>max){"
 ].join('\n'));
 n=exact(n,"const native=fetch(ft,baseModel,p.rating,takeoffRating,pmc,pack);","const native=fetch(ft,baseModel,lookupInstalled,takeoffRating,pmc,pack);");
 n=exact(n,"    if(pmc==='ON'&&packs==='OFF')corr.packs_off=1;","    if(pmc==='ON'&&packs==='OFF')corr.packs_off=use185DerateTable ? 0.9 : 1;");
 n=exact(n,"   source='QRH_'+m;","   source=p.model==='737-400'&&p.rating===23500&&['CLB','GA'].includes(m)?'FCOM_737400_23500_'+m:'QRH_'+m;");
 n=exact(n,"  const n=v+Object.values(corr).reduce((s,x)=>s+x,0);",[
  "  if((mode==='TO'||mode==='R-TO')&&use185DerateTable){",
  "   source=estimated185?estimatedSource:'FCOM_500_20000_FIXED_DERATE_18500';",
  "   if(estimated185)proxy='737-500 installed 20K / 18.5K quoted derate';",
  "  }",
  "  if(mode==='TO'&&p.model==='737-500'&&p.rating===18500&&pmc==='OFF')source='QRH_737500_18500_TAKEOFF_PMC_OFF';",
  "  const n=v+Object.values(corr).reduce((s,x)=>s+x,0);"
 ].join('\n'));
 n=exact(n,"mode,source,proxy,corrections:corr,baseN1Pct:v,takeoffRating,assumedTemperatureEnvelope,trainingOnly:true","mode,source,proxy,corrections:corr,baseN1Pct:v,takeoffRating,assumedTemperatureEnvelope,estimated:estimated185&&['TO','R-TO'].includes(mode),trainingOnly:true");
 n=exact(n,"derate==='TO-1'&&base==='737-300'&&ctx.rating===22000?20000:","derate==='TO-1'&&base==='737-300'&&ctx.rating===22000?20000:derate==='TO-1'&&ctx.model==='737-500'&&ctx.rating===20000?18500:");
 return n;
}
module.exports={install};
