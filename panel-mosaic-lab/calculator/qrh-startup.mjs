export const qrhSources=Object.freeze(['performance','landing090','n1_review090','drift089','pmc089','batch10','route103','oei-cruise103','uas300-103']);
export async function decodeQrh(response){
 let buf=await response.arrayBuffer();
 if(new Uint8Array(buf)[0]===31){
  buf=await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
 }
 return JSON.parse(new TextDecoder().decode(buf));
}
export async function loadQrhStartup({fetcher=fetch,retry='',timeoutMs=25000}={}){
 async function read(url,unpack){
  const controller=new AbortController();
  const clock=setTimeout(()=>controller.abort(),timeoutMs);
  try{
   const response=await fetcher(url,{signal:controller.signal});
   if(!response.ok&&!(response.status===404&&unpack))throw Error('QRH data HTTP '+response.status);
   return response.status===404&&unpack?null:await decodeQrh(response);
  }catch(error){
   if(controller.signal.aborted)throw Error('QRH data connection timed out');
   throw error;
  }finally{clearTimeout(clock)}
 }
 const suffix=retry?'?retry='+encodeURIComponent(retry):'';
 const data=await read('./qrh-startup-117.json.gz'+suffix,true);
 if(data===null){
  // The standalone source checkout does not build the Pages startup artifact.
  return Promise.all(qrhSources.map(name=>read('./'+name+'.json.gz?v='+(['performance','oei-cruise103'].includes(name)?109:102),false)));
 }
 if(!qrhSources.every(name=>data[name]&&typeof data[name]==='object'))throw Error('Incomplete QRH startup package');
 return qrhSources.map(name=>data[name]);
}
