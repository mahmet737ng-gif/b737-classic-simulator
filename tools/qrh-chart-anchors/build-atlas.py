"""Create independent chart images from the authorized QRH PI source.
Usage: build-atlas.py QRH.pdf calculator-dir output-dir
The PDF itself is never written to the output."""
import collections,gzip,hashlib,io,json,re,sys
from pathlib import Path
import fitz
from PIL import Image
source,app,out=map(Path,sys.argv[1:])
sha='47a1b08adaa55d36f8f6ebe1a00d85b14128f467109a0b943a9138ef2f270b3b'
if hashlib.sha256(source.read_bytes()).hexdigest()!=sha:raise SystemExit('QRH revision mismatch')
pdf=fitz.open(source)
by=collections.defaultdict(set); land=collections.defaultdict(set)
for f in app.glob('*.json.gz'):
 d=json.load(gzip.open(f))
 for t in d.get('tables',{}).values():
  if t.get('source')!='QRH':continue
  for r in t.get('records',[]):
   if isinstance(r[-2],int) and 363<=r[-2]<=811:by[r[-2]].add(t['name'])
 for r in d.get('rows',[]):
  if isinstance(r,dict) and 'pdf_page' in r:land[r['pdf_page']].add(r['surface'])
for pn in [398,442,572,618,672,730,788]:by[pn].add('brake_cooling_a')
for pn in land:by[pn].add('landing')
brake_ref={397,441,571,617,671,729,787}
brake_next={398,442,572,618,672,730,788}
# Independently checked reference/adjustment and cooling bounds, in original PDF points.
fixed_ref={p:[25,68,352,439] for p in (397,571,787)}
fixed_none={p:[25,454,353,558] for p in (397,571,787)}
fixed_two={p:[43,68,371,168] for p in (398,572,788)}
fixed_a={
 398:[44,168,370,247],572:[44,168,370,247],788:[44,168,370,247],
 442:[66,177,386,258],618:[63,250,366,323],672:[58,183,365,260],730:[21,163,340,244],
}
heading_patterns={
 'bleed':r'(?:%\s*N[1I]|N[1I])\s+(?:ADJUSTMENT|ADJUS[1T]MENT).*ENGINE BLEEDS',
 'drift_air':r'GROUND\s+TO\s+AIR\s+MILES\s+CONVERSION',
 'drift_time':r'DRIFTDOWN\s*/?\s*CRUISE\s+FUEL\s+AND\s+TIME',
 'gear_reference':r'REFERENCE\s+FUEL\s+AND\s+TIME',
 'gear_adjust':r'FUEL\s+REQUIRED\s+ADJUSTMENTS',
 'gear_descent':r'\bDESCENT\b(?:\s+TO|\s+BAS|$)',
 'aeo_holding':r'\bHOLDING\s+FLAPS\s+UP',
 'aeo_descent':r'\bDESCENT\s+BASED\s+ON',
 'pmc_obstacle':r'OBSTACLE\s+LIMIT\s+WEIGHT\s+ADJUSTMENTS',
 'pmc_speed':r'TAKEOFF\s+SPEEDS?\s+ADJUSTMENTS',
 'pmc_weight':r'TAKEOFF\s+WEIGHT\s+ADJUSTMENTS',
 'assumed_max':r'MAXIMUM\s+ASSUMED\s+TEMPERATURE',
 'assumed_delta':r'ADJUSTMENT\s+FOR\s+TEMPERATURE\s+DIFFERENCE',
 'trim':r'STAB\s+TRIM\s+SETTING',
}
def blocklines(page):
 lines=[]
 for b in page.get_text('dict',flags=fitz.TEXTFLAGS_DICT & ~fitz.TEXT_PRESERVE_IMAGES)['blocks']:
  for ln in b.get('lines',[]):
   x,y,r,z=ln['bbox'];tt=''.join(a['text'] for a in ln['spans']).strip()
   if tt:lines.append((x,y,r,z,tt))
 return sorted(lines,key=lambda l:l[1])
def find(lines,pat,top=59):
 rx=re.compile(pat,re.I)
 for x,y,r,z,s in lines:
  if y>=top and rx.search(s):return y
 return None
def excerpt(page,box,path):
 rect=fitz.Rect(box)&page.rect
 width,height=rect.width,rect.height
 if width<12 or height<10:return None
 density=min(2.42,1000/width)
 p=page.get_pixmap(matrix=fitz.Matrix(density,density),clip=rect,colorspace=fitz.csGRAY,alpha=False)
 # Use the pixel-aligned coordinates actually rendered by the PDF rasterizer.
 bounds=[round(int(p.x)/density,5),round(int(p.y)/density,5),round((int(p.x)+p.width)/density,5),round((int(p.y)+p.height)/density,5)]
 img=Image.frombytes('L',(p.width,p.height),p.samples)
 img.save(path,'WEBP',quality=69,method=4)
 return {'file':path.name,'box':bounds,'pixels':[p.width,p.height]}
def segment(outmap,page,pn,k,box):
 if k in outmap:return
 a=excerpt(page,box,out/f'{pn}-{k}.webp')
 if a:outmap[k]=a
out.mkdir(parents=True,exist_ok=True)
manifest={}
# One source chart-body asset per relevant PI page; PNG/PDF source never included.
for pn,names in sorted(by.items()):
 if 466<=pn<=537:continue  # 737-400 section outside the active Calculator scope.
 page=pdf[pn-1]; W,H=page.rect.width,page.rect.height
 lines=blocklines(page)
 content=[(x,y,r,z) for x,y,r,z,s in lines if 60<=y and z<=H-48 and len(s)>1 and r-x>2]
 x1=max(0,min((a for a,*_ in content),default=21)-11);x2=min(W,max((r for _,_,r,_ in content),default=W-21)+12)
 if x2-x1<W*.64:x1,x2=5,W-5
 top=56;bot=min(H-28,max((z for *_,z in content),default=H-62)+6)
 if bot<top+50:bot=H-45
 outmap={}; manifest[pn]=outmap
 segment(outmap,page,pn,'chart',[x1,top,x2,bot])
 # The reference, reverse and cooling blocks must be separately addressable.
 if pn in brake_ref:
  n=find(lines,r'ADJUSTED\s+BRAKE\s+ENERGY\s+PER\s+BRAKE',105) or min(bot-70,448)
  segment(outmap,page,pn,'brake-reference',fixed_ref.get(pn,[x1,68,x2,n-3]))
  segment(outmap,page,pn,'brake-none',fixed_none.get(pn,[x1,n-3,x2,bot]))
 if pn in brake_next:
  a=fixed_a[pn]
  if pn==618:
   segment(outmap,page,pn,'brake-none',[x1,94,x2,187])
   two=[x1,185,x2,a[1]]
  else:two=fixed_two.get(pn,[x1,61,x2,a[1]])
  segment(outmap,page,pn,'brake-two',two)
  segment(outmap,page,pn,'cool-a',a)
  if pn==508:segment(outmap,page,pn,'cool-b',[x1,348,x2,426])
 if pn in land:
  surf=[]
  for x,y,r,z,s in lines:
   u=' '.join(s.lower().split())
   m=re.match(r'(dry|wet)\s+runway\b|(?:^|^for\s+)(good|medium|poor)\s+(?:reported\s+)?braking\s+action\b',u)
   key=(m.group(1) or m.group(2)) if m else None
   if key and (not surf or surf[-1][1]!=key) and y>96:surf.append((y,key))
  for i,(y,k) in enumerate(surf):
   y2=surf[i+1][0]-1 if i+1<len(surf) else bot
   segment(outmap,page,pn,'land-'+k,[x1,y-2,x2,y2])
  if surf:segment(outmap,page,pn,'land-header',[x1,top,x2,surf[0][0]-1])
 # Additional chart sections with explicit headings. No inference from chart values.
 cuts=[]
 for k,pat in heading_patterns.items():
  y=find(lines,pat)
  if y is not None:cuts.append((y,k))
 if any(k.startswith('n1_') for k in names):
  bleed=next((y for y,k in cuts if k=='bleed'),None)
  if bleed:segment(outmap,page,pn,'n1',[x1,top,x2,bleed-2])
 if any(k.startswith('pmc_off_obstacle') for k in names):
  ob=next((y for y,k in cuts if k=='pmc_obstacle'),None)
  if ob:segment(outmap,page,pn,'pmc-weight',[x1,top,x2,ob-2])
 cuts.sort()
 for i,(y,k) in enumerate(cuts):
  j=next((ny for ny,nk in cuts[i+1:] if ny-y>18),bot)
  if j>y+18:segment(outmap,page,pn,k.replace('_','-'),[x1,y-3,x2,j-2])
(out/'index.json').write_text(json.dumps({'version':'099','source':'FLYSEPEHRAN QRH Rev.06','sourceHash':sha,'pages':manifest},separators=(',',':'))+'\n')
print(f'{len(manifest)} source pages; {sum(map(len,manifest.values()))} separate images')
