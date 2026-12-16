"""Conservative PDF cell alignment: require source inputs, actual printed output and unique geometry.
Usage: build-lookup-anchors.py QRH.pdf calculator-dir output.json.gz"""
import collections,gzip,hashlib,json,re,sys
from pathlib import Path
import fitz
p,app,out=map(Path,sys.argv[1:])
if hashlib.sha256(p.read_bytes()).hexdigest()!='47a1b08adaa55d36f8f6ebe1a00d85b14128f467109a0b943a9138ef2f270b3b':raise SystemExit('QRH source mismatch')
pdf=fitz.open(p)
tables={}
for name in ['performance','drift089','n1_review090','batch10','aeo089']:
 tables.update(json.load(gzip.open(app/(name+'.json.gz'))).get('tables',{}))
linecache={}; docs={}
def val(s):
 s=s.replace('−','-').replace('–','-').replace(',','').strip()
 if re.fullmatch(r'[-+]?(?:\d+(?:\.\d+)?|\.\d+)',s):
  return float(s)
def x(q):return (q[0]+q[2])/2
def y(q):return (q[1]+q[3])/2
def eq(a,b):return a is not None and abs(a-b)<.00001
def box(q):return [round(q[0]-.6,1),round(q[1],1),round(q[2]-q[0]+1.2,1),round(q[3]-q[1],1)]
def lines(p):
 if p not in linecache:
  words=sorted(pdf[p-1].get_text('words'),key=lambda w:(w[1],w[0]))
  rows=[]
  for w in words:
   if w[1]<65:continue
   if not rows or w[1]-rows[-1][0][1]>1.65:rows.append([w])
   else:rows[-1].append(w)
  linecache[p]=[sorted(l,key=lambda w:w[0]) for l in rows]
 return linecache[p]
def has_header(l,values,min_count=3):
 hit=set(val(w[4]) for w in l)
 return len(hit&values)>=min_count and not any('.' in w[4] and val(w[4]) is not None for w in l)
def geom(words):
 return [box(w) for w in words]
def ck(x):
 return [int(v) if int(v)==v else v for v in x]
for table in tables.values():
 name=table['name']; axes=table['axes']; nf=len(table['fields'])
 if table.get('source')!='QRH' or not (name in ('n1_CLB','n1_GA','n1_MCT_INITIAL','n1_MCT_OEI','gear_capability','oei_driftdown') or name.startswith('vref_f')):continue
 for page in set(r[-2] for r in table['records'] if isinstance(r[-2],int) and 363<=r[-2]<=811):
  rr=[r for r in table['records'] if r[-2]==page and isinstance(r[-1],str) and not re.search(r'approx|partial|estimate|review_required',r[-1]) and all(isinstance(v,(int,float)) for v in r[:-2])]
  if not rr:continue
  rows=lines(page); solved={}
  # Footer and adjacent tables are excluded by axis and value alignment checks.
  if name in ('n1_CLB','n1_GA','n1_MCT_INITIAL'):
   scale=1 if name=='n1_GA' else 1000
   cols={r[0]/scale for r in rr}; colheads=[(i,l) for i,l in enumerate(rows) if has_header(l,cols,max(3,len(cols)//2))]
   for aa,tt,value,*_ in rr:
    candidates=[]
    for i,head in colheads:
     marks=[w for w in head if eq(val(w[4]),aa/scale)]
     if len(marks)!=1:continue
     h=marks[0]
     for row in rows[i+1:]:
      if row[0][1]-head[0][1]>180:break
      o=[w for w in row if eq(val(w[4]),value) and abs(x(w)-x(h))<4]
      t=[w for w in row if eq(val(w[4]),tt) and x(w)<x(h)-10]
      if len(t)!=1 or len(o)!=1:continue
      # GE/TAT must be in the first (CLB/MCT) or third (GA) numeric column.
      nums=[w for w in row if val(w[4]) is not None]
      j=2 if name=='n1_GA' else 0
      if len(nums)<=j or t[0]!=nums[j]:continue
      candidates.append([h,t[0],o[0]])
    if len(candidates)==1:solved[json.dumps(ck([aa,tt,value]),separators=(',',':'))]=geom(candidates[0])
  elif name=='n1_MCT_OEI':
   temps={r[2] for r in rr};alt=None;headers=None;current=None; mapped={}
   for row in rows:
    raw=' '.join(q[4] for q in row)
    m=re.match(r'(\d{4,5})\s+FT\s+P[R]?ESS',raw,re.I)
    if m:alt=int(m.group(1));headers=None;continue
    if alt is None:continue
    if re.match(r'^KIAS\s+M\b',raw) and len({val(q[4]) for q in row}&temps)>4:
     headers={val(q[4]):q for q in row if val(q[4]) is not None};continue
    if not headers:continue
    sp=val(row[0][4])
    if sp not in (180,200,220,240,260,280):continue
    for q in row[1:]:
     vv=val(q[4]); h=[(t,w) for t,w in headers.items() if abs(x(q)-x(w))<4]
     if vv is None or len(h)!=1:continue
     tt,w=h[0];key=(alt,sp,tt,vv)
     mapped.setdefault(key,[]).append([w,row[0],q])
   for aa,sp,tt,v,*_ in rr:
    hits=mapped.get((aa,sp,tt,v),[])
    if len(hits)==1:solved[json.dumps(ck([aa,sp,tt,v]),separators=(',',':'))]=geom(hits[0])
  elif name.startswith('vref_f'):
   flap=int(name[6:]); picks=[]
   for i,h in enumerate(rows):
    nums=[val(w[4]) for w in h]
    if all(v in nums for v in (15,30,40)):picks.append((i,h))
   for w,v,*_ in rr:
    candidates=[]
    for i,h in picks:
     hs=[q for q in h if eq(val(q[4]),flap)]
     if len(hs)!=1:continue
     h0=hs[0]
     for row in rows[i+1:]:
      if row[0][1]-h[0][1]>155:break
      if not eq(val(row[0][4]),w/1000):continue
      for q in row[1:]:
       if eq(val(q[4]),v) and abs(x(q)-x(h0))<5:candidates.append([h0,row[0],q])
    if len(candidates)==1:solved[json.dumps(ck([w,v]),separators=(',',':'))]=geom(candidates[0])
  else:
   grouped=collections.defaultdict(dict)
   for r in rr:grouped[r[0]][r[1]]=r[2:2+nf]
   isa=sorted({r[1] for r in rr})
   if isa!=[10,15,20]:continue
   for w,sets in grouped.items():
    if len(sets)!=3:continue
    v=sets[10]; expected=[w/1000]+([v[0]/1000,v[1]] if name=='oei_driftdown' else [])+[sets[i][-1] for i in isa]
    hits=[]
    for row in rows:
     nr=[q for q in row if val(q[4]) is not None]
     if [val(q[4]) for q in nr]==expected:hits.append(nr)
    if len(hits)!=1:continue
    h=hits[0]
    for j,i in enumerate(isa):
     solved[json.dumps(ck([w,i,*sets[i]]),separators=(',',':'))]=geom(h[:1]+(h[1:3] if name=='oei_driftdown' else [])+[h[-3+j]])
  if solved:
   docs.setdefault(str(page),{})[name]=solved
with gzip.GzipFile(filename='',fileobj=out.open('wb'),mode='wb',mtime=0,compresslevel=9) as f:f.write(json.dumps(docs,separators=(',',':')).encode())
print('Matched source lookup cells:',sum(len(v) for p in docs.values() for v in p.values()),'on',len(docs),'pages')
