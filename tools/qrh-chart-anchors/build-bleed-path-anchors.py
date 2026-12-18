"""Visually registered grids for remaining Revision 06 bleed adjustment scans.
The 2.4 px/pt crop origins and rule positions were measured on the SHA-pinned
original. Registrations follow the actual printed heading and column order.
"""
import gzip,hashlib,json,sys
from pathlib import Path
src,app,out=map(Path,sys.argv[1:4])
assert hashlib.file_digest(src.open('rb'),'sha256').hexdigest()=='47a1b08adaa55d36f8f6ebe1a00d85b14128f467109a0b943a9138ef2f270b3b'
# Origin y (native pixmap x=36), left / columns start / right, header top /
# data top / bottom, per each independent source chart.
geom={
 426:(560,134,390,895,0,44,128),444:(700,127,402,890,1,42,85),
 445:(1115,44,339,805,0,42,85),447:(1122,45,341,806,0,42,85),
 602:(560,122,360,829,2,42,121),603:(624,64,318,772,28,68,146),
 620:(690,121,377,828,1,41,81),621:(1004,64,338,771,2,42,82),
 622:(1048,122,397,829,1,41,81),623:(1006,64,339,772,1,41,80),
 645:(495,49,296,786,1,43,124),646:(648,106,371,842,28,69,150),
 674:(685,108,374,846,2,42,83),675:(1003,48,334,786,9,51,91),
 677:(966,49,336,787,50,92,132),703:(525,14,267,769,1,44,126),
 704:(638,17,288,770,1,44,126),732:(651,15,287,770,2,44,84),
 735:(1056,19,312,775,1,42,84),
}
orders={
 'CLB':['packs_off','packs_high','engine_ai','engine_wing_ai'],
 'GA':['packs_off','packs_high','wing_ai_aEO','wing_ai_OEI'],
 'MCT_INITIAL':['engine_ai','engine_wing_ai'],
 'MCT_OEI':['engine_ai','engine_wing_ai']
}
t=json.load(gzip.open(app/'performance.json.gz'))['tables']
store={}
for n,tb in t.items():
 if not tb['name'].startswith('bleed_') or '737-400' in n:continue
 group=next(g for g in orders if tb['name'].startswith('bleed_'+g+'_'))
 row=orders[group].index(tb['name'][7+len(group):])
 for p in set(r[-2] for r in tb['records'])&geom.keys():
  axes=sorted(set(r[0] for r in tb['records'] if r[-2]==p))
  off,l,x0,xr,top,body,bot=geom[p]
  # Climb 9 altitude columns, go-around 2 TAT columns; MCT 6 or 7.
  assert len(axes) in ({9} if group=='CLB' else {2} if group=='GA' else {6,7})
  def box(x,y,w,h):
   return [round((36+x-w/2)/2.4,2),round((off+y-h/2)/2.4,2),round(w/2.4,2),round(h/2.4,2)]
  bucket=store.setdefault(str(p),{}).setdefault(tb['name'],{})
  for a,v,page,q in tb['records']:
   if page!=p or not isinstance(v,(int,float)) or 'review_required' in q:continue
   x=x0+(axes.index(a)+.5)*(xr-x0)/len(axes)
   y=body+(row+.5)*(bot-body)/len(orders[group])
   # Use the actual row in the scan, not its unreliable hidden OCR text.
   key=json.dumps([int(u) if u==int(u) else u for u in [a,v]],separators=(',',':'))
   bucket[key]=[box((l+x0)/2,y,(x0-l)-8,17),box(x,top+(body-top)*.75,35,17),box(x,y,38,17)]
with gzip.GzipFile(filename='',fileobj=out.open('wb'),mode='wb',mtime=0,compresslevel=9) as f:f.write(json.dumps(store,separators=(',',':')).encode())
print(sum(len(v) for ns in store.values() for v in ns.values()),'mapped printed corrections')
