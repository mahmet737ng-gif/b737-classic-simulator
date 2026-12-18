"""Generate exact QRH original chart coordinate boxes for route calculation stages.
Inputs: SHA-pinned original PDF, calculator data directory, output gzip.
A box must match source-native printed inputs and output at the aligned grid point.
Unresolved proof points are reported but not published as known highlights.
"""
import collections,gzip,hashlib,json,re,statistics,sys
from pathlib import Path
import fitz
p,app,out=map(Path,sys.argv[1:4])
assert hashlib.file_digest(p.open('rb'),'sha256').hexdigest()=='47a1b08adaa55d36f8f6ebe1a00d85b14128f467109a0b943a9138ef2f270b3b'
pdf=fitz.open(p)
tables={}
for n in ('performance','route103'):
 tables.update(json.load(gzip.open(app/(n+'.json.gz')))['tables'])
atlas=json.loads((app/'atlas.json').read_text())['pages']
for p,assets in json.loads((app/'extra.json').read_text())['pages'].items():
 atlas.setdefault(p,{}).update(assets)
names={'diversion_air_nm','diversion_reference','diversion_adjust','gear_air_nm','gear_reference','gear_adjust','gear_descent'}
def cleaned(s):
 s=s.strip().replace('−','-').replace('–','-').replace('--','-')
 if not re.fullmatch(r'[0-9OIlLJoisS.\-+:,_\x00-\x1f\x99]+',s):return ''
 s=s.translate(str.maketrans('OIlLJoі','0111101')).replace('_','')
 return re.sub(r'[\x00-\x1f\x99]','',s)
def token(s):
 if s=='so':return 50
 s=cleaned(s)
 if re.fullmatch(r'\d,\d\d',s):s=s.replace(',',':')
 else:s=s.replace(',','')
 if re.fullmatch(r'[-+]?(?:\d+(?:\.\d+)?|\.\d+)',s):return float(s)
 if re.fullmatch(r'\d+:\d\d',s):
  h,m=map(int,s.split(':'))
  return 60*h+m if m<60 else None
def is_time(w):return ':' in cleaned(w[4]) or bool(re.fullmatch(r'\d,\d\d',cleaned(w[4])))
def x(w):return (w[0]+w[2])/2
def y(w):return (w[1]+w[3])/2
def words(p,l,t,r,b):return [w for w in pdf[p-1].get_text('words') if l<=x(w)<=r and t<=y(w)<=b]
def getlines(ws):
 rows=[]
 for w in sorted(ws,key=y):
  if not rows or y(w)-statistics.median(map(y,rows[-1]))>3.1:rows.append([w])
  else:rows[-1].append(w)
 return [sorted(l,key=x) for l in rows]
def candidates(ws):
 # OCR sometimes separates the leading digit in a printed number. Join
 # only exactly aligned fragments separated by <=2.1 PDF points; adjacent
 # physical columns are >12 points apart on all source route grids.
 new=[]
 for line in getlines(ws):
  seq=[]
  for w in line:
   if seq and 0<=w[0]-seq[-1][2]<=2.1 and abs(y(w)-y(seq[-1]))<2.1 and cleaned(seq[-1][4]) and cleaned(w[4]):
    prev=seq[-1]; joined=prev[4]+w[4]
    if token(joined) is not None:
     seq[-1]=(prev[0],min(prev[1],w[1]),w[2],max(prev[3],w[3]),joined)
     continue
   seq.append(w)
  new.extend(seq)
 return new

def mark(w):
 l,t,r,b=w[:4]
 return [round(l-.45,2),round(t+.15,2),round(r-l+.9,2),round(b-t-.2,2)]
def identify(candidates,v):
 z=[q for q in candidates if token(q[4])==v]
 return z[0] if len(z)==1 else None
def near(candidates,xc,yc,dx=6,dy=3.5,n=None):
 z=[q for q in candidates if abs(x(q)-xc)<dx and abs(y(q)-yc)<dy and (n is None or token(q[4])==n)]
 return z[0] if len(z)==1 else None
def matching(lines,vals,minmatch):
 return [l for l in lines if len(set(vals)&{token(q[4]) for q in l})>=minmatch]
store={}; miss=[]
norm=lambda v:int(v) if int(v)==v else v
def save(p,name,row,coords):
 key=json.dumps([norm(a) for a in row[:-2]],separators=(',',':'))
 store.setdefault(str(p),{}).setdefault(name,{})[key]=[mark(c) for c in coords]
def header_for(page,name,rows):
 assets=atlas[str(page)]
 crop=assets.get('chart')['box']
 key='drift-air' if name.endswith('_air_nm') else 'gear-reference' if name.endswith('_reference') else 'gear-adjust' if name.endswith('_adjust') else 'gear-descent'
 options=assets.get(key,assets['chart'])['box']
 if name.endswith('_adjust') and key not in assets: options=[crop[0],crop[3]-88,crop[2],crop[3]]
 if name=='gear_descent' and key not in assets:
  prev=assets.get('gear-adjust',assets['chart'])['box']
  options=[prev[0],prev[3]-68,prev[2],prev[3]]
 ws=words(page,*options)
 if name.endswith('_adjust'):
  # Some base plates package adjustment and the unrelated descent table
  # together. Exclude the latter at its own printed heading.
  ends=[y(q) for q in ws if q[4].lower()=='based']
  if ends:ws=[q for q in ws if y(q)<min(ends)]
 lines=getlines(ws)
 ground=sorted({r[0] for r in rows})
 if name.endswith('_air_nm'):
  wind=[100,80,60,40,20,None,20,40,60,80,100]
  groups=[]
  for row in lines:
   label=[q for q in row if q[4]=='(NM)']
   ns=[q for q in row if token(q[4]) is not None]
   if len(label)!=1 or len(ns)<7:continue
   if set([20,40,60,80,100])-set(token(q[4]) for q in ns):continue
   w0=label[0]
   # Signed component follows the printed HEADWIND / TAILWIND halves.
   by={0:w0}
   for v in [20,40,60,80,100]:
    for s in [1,-1]:
     w=identify([q for q in ns if s*(x(w0)-x(q))>0],v)
     if w:by[s*v]=w
   if len(by)>=8:groups.append(by)
  return (ws,groups[0]) if len(groups)==1 else (ws,None)
 if name.endswith('_reference'):
  vv={r[1]/1000 for r in rows}
  groups=[{v:identify(row,v) for v in vv} for row in matching(lines,vv,max(3,len(vv)-1))]
  groups=[{k:v for k,v in d.items() if v} for d in groups]
  return (ws,groups[0]) if len(groups)==1 else (ws,None)
 if name.endswith('_adjust'):
  vv={r[1]/1000 for r in rows}
  groups=[{v:identify(row,v) for v in vv} for row in matching(lines,vv,max(3,len(vv)-1))]
  groups=[{k:v for k,v in d.items() if v} for d in groups]
  # The scanned 746 header has label 50 shifted upward in the OCR layer;
  # accept it only at the independently delimited column between 45 and 55.
  if page==746 and len(groups)==1 and 50 not in groups[0] and 45 in groups[0] and 55 in groups[0]:
   d=groups[0]; x50=(x(d[45])+x(d[55]))/2
   w=near(ws,x50,y(d[45])-3,3,3,50)
   if w:d[50]=w
  return (ws,groups[0]) if len(groups)==1 else (ws,None)
 if name=='gear_descent':
  vv={w/1000 for w in ground}
  groups=[{v:identify(row,v) for v in vv} for row in matching(lines,vv,8)]
  return (ws,groups[0]) if len(groups)==1 else (ws,None)
 raise ValueError(name)
for t in tables.values():
 name=t['name']
 if name not in names:continue
 assert len({r[-2] for r in t['records']})==1
 rows=t['records']; p=rows[0][-2]
 if str(p) not in atlas:continue
 ws,hh=header_for(p,name,rows)
 ws=candidates(ws)
 for row in rows:
  if not hh:miss.append((p,name,row[:-2],'NO_HEADER'));continue
  if name.endswith('_air_nm'):
   g,wind,v=row[:3]; z=hh.get(wind); center=hh[0]
   gg=[q for q in ws if abs(x(q)-x(center))<6 and y(q)>y(center)+5 and token(q[4])==g]
   if len(gg)!=1 or not z:match=None
   elif wind==0:match=[gg[0]] if g==v else None
   else:
    value=near(ws,x(z),y(gg[0]),6,3.8,v)
    match=[gg[0],z,value] if value else None
  elif name.endswith('_reference'):
   a,alt,fuel,minutes=row[:4]; z=hh.get(alt/1000)
   gx=min(x(q) for q in hh.values())-20
   g=[q for q in ws if x(q)<gx and y(q)>max(y(q) for q in hh.values())+19 and token(q[4])==a]
   if len(g)!=1 or not z:match=None
   else:
    fs=[q for q in ws if 5<x(z)-x(q)<25 and abs(y(q)-y(g[0]))<4 and token(q[4])==fuel/1000 and not is_time(q)]
    ts=[q for q in ws if 5<x(q)-x(z)<25 and abs(y(q)-y(g[0]))<4 and token(q[4])==minutes and is_time(q)]
    match=[g[0],z,fs[0],ts[0]] if len(fs)==len(ts)==1 else None
  elif name.endswith('_adjust'):
   fuel,mass,delta=row[:3]; z=hh.get(mass/1000)
   gx=min(x(q) for q in hh.values())-12
   g=[q for q in ws if x(q)<gx and y(q)>max(y(q) for q in hh.values())+5 and token(q[4])==fuel/1000]
   if len(g)!=1 or not z:match=None
   else:
    v=near(ws,x(z),y(g[0]),7,4,delta/1000)
    match=[g[0],z,v] if v else None
  else:
   alt,dist,tm=row[:3];z=hh.get(alt/1000)
   if not z:match=None
   else:
    dd=[q for q in ws if abs(x(q)-x(z))<6 and 5<y(q)-y(z)<15 and token(q[4])==dist]
    tt=[q for q in ws if abs(x(q)-x(z))<6 and 13<y(q)-y(z)<27 and token(q[4])==tm]
    match=[z,dd[0],tt[0]] if len(dd)==len(tt)==1 else None
  if not match:miss.append((p,name,row[:-2],'OCR_OR_ALIGNMENT'))
  else:save(p,name,row,match)
# Page 682 has a displaced OCR layer; register actual raster table grid, not
# that layer. Measured on original QRH crop x=[55.8,372.5], y=[100.8,434.6] at
# 2.4 px/PDF pt (raster begins at pixel 133,241); visually checked all three
# source blocks. The zero-wind column is the input, never a printed output.
def raster682(name,row):
 def b(x,y,w=37,h=17):
  return [round((133+x-w/2)/2.4,2),round((241+y-h/2)/2.4,2),round(w/2.4,2),round(h/2.4,2)]
 a,d=row[:2]
 if name.endswith('_air_nm'):
  j=int((100-d)/20);pos=[44,108,170,235,297,382,466,529,592,656,718][j]
  y=125+20.25*(a/200-1)
  return [b(382,y)] if d==0 else [b(382,y),b(pos,104,28),b(pos,y,39)]
 if name.endswith('_reference'):
  i=[10000,14000,18000,22000,26000].index(d)
  y=411+20.43*(a/200-1)
  return [b(32,y,33),b(122+139.3*i,351,26),b(87+139.3*i,y),b(157+139.3*i,y,42)]
 if name.endswith('_adjust'):
  i=[35000,40000,45000,50000,55000,60000].index(d)
  x=298.2+81.8*i;y=660.5+20.6*(a/2000-1)
  return [b(134,y,28),b(x,639,27),b(x,y,38)]
 raise ValueError(name)
for t in tables.values():
 if t['name'] not in names or t['records'][0][-2]!=682:continue
 m=store.setdefault('682',{}).setdefault(t['name'],{})
 for row in t['records']:
  key=json.dumps([norm(a) for a in row[:-2]],separators=(',',':'))
  m[key]=raster682(t['name'],row)
exceptions=json.loads(Path(__file__).with_name('route-visual-exceptions.json').read_text())
for p,o in exceptions.items():
 for n,m in o.items():
  target=store.setdefault(p,{}).setdefault(n,{})
  assert not target.keys()&m.keys()
  target.update(m)
remaining=[]
for p,n,r,why in miss:
 key=json.dumps([norm(a) for a in r],separators=(',',':'))
 if key not in store.get(str(p),{}).get(n,{}):remaining.append((p,n,r,why))
miss=remaining
with gzip.GzipFile(filename='',fileobj=out.open('wb'),mode='wb',mtime=0,compresslevel=9) as f:
 f.write(json.dumps(store,separators=(',',':')).encode())
print('Mapped',sum(len(m) for page in store.values() for m in page.values()),'unresolved',len(miss))
for key,n in sorted(collections.Counter((p,name,why) for p,name,r,why in miss).items()):print(key,n)
if len(sys.argv)>4:Path(sys.argv[4]).write_text(json.dumps(miss,indent=2))
