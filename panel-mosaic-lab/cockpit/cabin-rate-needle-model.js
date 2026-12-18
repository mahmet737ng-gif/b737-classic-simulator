(function(root,factory){
 'use strict';
 const model=factory();
 if(typeof module==='object'&&module.exports)module.exports=model;
 if(root)root.B737CabinRateNeedleModel=model;
})(typeof globalThis==='object'?globalThis:this,function(){
 'use strict';
 // All coordinates are source pixels of the immutable OH19 image.
 const source=Object.freeze({piece:'OH19-DIFF',width:1267,height:1241});
 const pivot=Object.freeze({x:520,y:950});
 const needle=Object.freeze({asset:'cabin-rate-needle.svg',tipRadius:139,initialOffset:0,zeroBearing:-90});
 function offset(value){
  const n=Number(value);if(!Number.isFinite(n))throw Error('Cabin rate needle offset must be finite');
  return Math.max(-145,Math.min(180,n));
 }
 // Source-photo major marks (training registration, not a certified gauge).
 // The near-zero .5 UP/DN marks span roughly 40 degrees, not 12.5.
 // Do not change the underlying pressure model, warnings or reported rate.
 const ratePhotoAnchors=Object.freeze([
  [-2000,-126],[-1000,-75],[-500,-44],[0,0],[500,41],[1000,84],[2000,121],[3000,150],[4000,180]
 ].map(point=>Object.freeze(point)));
 function physicalOffset(ftMin){
  if(typeof ftMin!=='number'||!Number.isFinite(ftMin))return null;
  const a=ratePhotoAnchors,v=Math.max(-2000,Math.min(4000,ftMin));
  for(let i=1;i<a.length;i++)if(v<=a[i][0]){
   const [lo,hi]=[a[i-1],a[i]];
   return lo[1]+(hi[1]-lo[1])*(v-lo[0])/(hi[0]-lo[0]);
  }
 }
 function bearing(value){return needle.zeroBearing+offset(value);}
 function placement(piece){
  if(!piece||![piece.x,piece.y,piece.w,piece.h].every(Number.isFinite)||piece.w<=0||piece.h<=0)throw Error('Invalid OH19 atlas placement');
  return {x:piece.x+pivot.x*piece.w/source.width,y:piece.y+pivot.y*piece.h/source.height};
 }
 return Object.freeze({source,pivot,needle,offset,bearing,placement,physicalOffset,ratePhotoAnchors});
});
