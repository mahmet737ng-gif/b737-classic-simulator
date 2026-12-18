import fitz,glob,json,gzip,re,collections,statistics,math,itertools,unicodedata,sys,hashlib,copy,os,base64
DIR=sys.argv[1] if len(sys.argv)>1 and not sys.argv[1].startswith('--') else 'all-paths'
source=glob.glob(DIR+'/**/*.pdf',recursive=True)[0]
with open(source,'rb') as f:assert hashlib.file_digest(f,'sha256').hexdigest()=='47a1b08adaa55d36f8f6ebe1a00d85b14128f467109a0b943a9138ef2f270b3b'
D=json.load(gzip.open(DIR+'/landing090.json.gz'));P=fitz.open(source)
M=json.load(gzip.open(DIR+'/landing-map.json.gz'));A=json.load(open(DIR+'/atlas.json'))['pages']
out=copy.deepcopy(M); total=0
scope=[p for p in range(430,729) if 430<=p<=440 or 606<=p<=616 or 648<=p<=670 or 706<=p<=728]
sk={}
def normalize(s):
 t=unicodedata.normalize('NFKC',s).upper().replace('−','-').replace('–','-').replace('—','-').replace('−','-').replace('‐','-').replace('O','0').replace('I','1').replace('L','1')
 return re.sub(r"[^0-9+-]",'',t).lstrip('+') 
def expected(r):
 return [r['ref_ft'],(r['heavier'],r['lighter']),r['alt'],(r['head'],r['tail']),(r['downhill'],r['uphill'])]+([(r['warmer'],r['colder']),r['speed'],r['one_rev'],r['no_rev']] if r['chart_type']=='detailed' else [r['speed']])
def surface_box(a,s):
 k='land-'+s.lower()
 if k in a:return a[k]['box']
 if 'land-header' in a and s=='Dry':return a['land-header']['box']
 return a['chart']['box']
def tuple_matches(target,ws):
 if not ws:return False
 vals=tuple(str(int(t)) for t in (target if isinstance(target,tuple) else [target]))
 strings=[s[2] for s in ws if s[2]]
 whole=''.join(strings)
 return whole==''.join(vals) or (len(vals)==1 and vals[0] in strings)
def pages():
 for p in scope:
  rr=[q for q in D['rows'] if q['pdf_page']==p]
  if not rr:continue
  rows=[r for r in rr if r['id'].split('/',2)[2] not in M.get(str(p),{}).get('rows',{})]
  if not rows:continue
  yield p,rr,rows
results={}
for p,rr,rows in pages():
 page=P[p-1];a=A[str(p)]
 d=rr[0]['chart_type']=='detailed'
 ratios=[0,.130,.255,.384,.551,.708,.833,.928,1] if d else [0,.205,.395,.57,.785,1]
 candidate=[]
 words=[]
 for w in page.get_text('words'):
  x=(w[0]+w[2])/2;y=(w[1]+w[3])/2;t=normalize(w[4])
  if t:words.append((x,y,t,w))
 # x ref is the mode of full four-digit printed operating-point values from this family
 bases=collections.Counter()
 for x,y,t,w in words:
  if any(t==str(int(r['ref_ft'])) and surface_box(a,r['surface'])[1]<=y<=surface_box(a,r['surface'])[3] for r in rr):
   bases[round(x/4)*4]+=1
 if not bases:
  print(p,0,len(rows),'no anchors');continue
 limits=a['chart']['box']
 env=[(s,[r for r in rr if r['surface']==s]) for s in ['Dry','Good','Medium','Poor','Wet'] if any(r['surface']==s for r in rr)]
 xp=[z for x,c in bases.most_common(3) for z in range(x-3,x+4)]
 ev={id(r):expected(r) for r in rr}
 kts={}
 # Search only geometry, not values. For each possible geometry vote based on qualified exact evidence.
 for refx in xp:
  # plate right edge is mostly close to final coefficient column; extend slightly for broad crop scans.
  upper=limits[2]-refx
  for span in range(max(140,int(upper-75)),min(270,int(upper-2)),3):
   cx=[refx+span*f for f in ratios]
   edges=[refx-15]+[(l+r)/2 for l,r in zip(cx,cx[1:])]+[cx[-1]+13]
   ref_words=[w for w in words if abs(w[0]-refx)<8 and re.fullmatch(r'\d{4,5}',w[2])]
   yr=collections.defaultdict(list)
   for refw in ref_words:
    yy=refw[1]; close=sorted([w for w in words if abs(w[1]-yy)<=3.4],key=lambda z:z[0])
    cols=[[w for w in close if lo<=w[0]<hi] for lo,hi in zip(edges,edges[1:])]
    for surf, rs in env:
     _,lo,_,hi=surface_box(a,surf)
     if not lo<=yy<=hi:continue
     for r in rs:
      t=ev[id(r)]
      if int(refw[2])!=int(t[0]):continue
      hits=tuple(tuple_matches(v,ws) for v,ws in zip(t,cols))
      cnt=sum(hits)
      if cnt<3:continue
      err=sum(abs(c-w[0]) for c,wlist,hit in zip(cx,cols,hits) if hit for w in wlist)
      yr[id(r)].append((cnt,err,yy,refw,cols,hits))
   found=[(k,max(v,key=lambda h:(h[0],-h[1]))) for k,v in yr.items()]
   score=(sum(x[1][0] for x in found),len(found),-sum(x[1][1] for x in found))
   if not kts or score>kts['score']:kts=dict(score=score,x=cx,edges=edges,yr=yr)
 results[p]=kts
 

 target={r['id'].split('/',2)[2] for r in rows}
 found={}
 geom=kts.get('x')
 if not geom:continue
 for surf,rs in env:
  marks=[kts['yr'].get(id(r),[]) for r in rs]
  # Map ranks to image lines in strictly increasing order. Counts of
  # equal printed coefficients cannot confuse two labeled rows.
  def align(i,since):
   if i>=len(rs):return (0,0,[])
   z=align(i+1,since);best=(z[0],z[1],[None]+z[2])
   for x in marks[i]:
    if x[2]<since+4:continue
    z=align(i+1,x[2]);cur=(1+z[0],x[0]+z[1],[x]+z[2])
    if cur[:2]>best[:2]:best=cur
   return best
  assigned=align(0,-100)[2]
  # Physical line detection from glyphs in the coefficient region;
  # independent of OCR spelling, used only after a regular pitch is verified.
  black=None
  for i,r in enumerate(rs):
   if assigned[i]:continue
   good=[(j,x[2]) for j,x in enumerate(assigned) if x and x[0]>=3]
   if len(good)<2:continue
   j0,y0=good[0];j1,y1=good[-1];delta=(y1-y0)/(j1-j0)
   if not 6.1<delta<11 or any(abs(y-y0-(j-j0)*delta)>1.1 for j,y in good):continue
   y=y0+(i-j0)*delta
   box=surface_box(a,surf)
   if not box[1]+3<y<box[3]-3:continue
   if black is None:
    pix=page.get_pixmap(matrix=fitz.Matrix(3,3),colorspace=fitz.csGRAY,alpha=False)
    import numpy as np
    black=np.frombuffer(pix.samples,dtype=np.uint8).reshape((pix.height,pix.width))
   # The row must contain visible ink in several disjoint printed coefficient columns,
   # and one glyph recognized inside the expected row must agree with the source record.
   cols=[[w for w in words if abs(w[1]-y)<=2.9 and lo<=w[0]<hi] for lo,hi in zip(kts['edges'],kts['edges'][1:])]
   checks=[tuple_matches(v,ws) for v,ws in zip(ev[id(r)],cols)]
   ink=sum((black[int((y-2)*3):int((y+2)*3),int((x-4)*3):int((x+4)*3)]<112).sum()>6 for x in geom)
   if sum(checks)<1 or ink<4:continue
   assigned[i]=(sum(checks),0,y,None,cols,checks)

  # Read locations from numeric ink after removing long table rules.
  # Calibrate peak offset against independently verified exact lookup rows.
  if any(x is None for x in assigned):
   import numpy as np
   from scipy.ndimage import uniform_filter1d
   from scipy.signal import find_peaks
   pic=page.get_pixmap(matrix=fitz.Matrix(3,3),colorspace=fitz.csGRAY,alpha=False)
   raw=np.frombuffer(pic.samples,dtype=np.uint8).reshape((pic.height,pic.width))
   mask=raw<130
   coeff=[]
   for j,z in enumerate(geom):
    w=11 if j in (1,3,4,5) else 7
    lo=max(0,int((z-w)*3)); hi=min(mask.shape[1],int((z+w)*3))
    aroi=mask[:,lo:hi].copy()
    aroi &= uniform_filter1d(aroi.astype(np.float32),size=30,axis=0)<.60
    aroi &= uniform_filter1d(aroi.astype(np.float32),size=33,axis=1)<.64
    col=uniform_filter1d(aroi.sum(axis=1).astype(np.float32),size=10)
    coeff.append(np.minimum(col,9))
   op=np.array(coeff)
   score=op.sum(axis=0)
   miny,maxy=surface_box(a,surf)[1::2]
   if len(env)==1:
    known=[x[2] for x in assigned if x]
    if known:
     miny=max(miny,min(known)-36);maxy=min(maxy,max(known)+40)
   peaks,_=find_peaks(score,height=16,distance=18,prominence=8)
   points=[(v/3,float(score[v]),sum(z>1.3 for z in op[:,v]),v) for v in peaks if miny<=v/3<=maxy]
   points=[x for x in points if x[2]>=4]
   existing=[(i,x[2]) for i,x in enumerate(assigned) if x]
   # Match both the number of row bands and the rank of every exact anchor.
   # For mostly-corrupt scans try the strongest physically detected row bands.
   for selected in ([points],[[x for x in points if x[1]>=th] for th in [23,28,34,41]]):
    for sub in selected:
     if len(sub)!=len(rs):continue
     err=[abs(sub[i][0]-yy) for i,yy in existing]
     if not existing or any(x>2.5 for x in err):continue
     for i,pnt in enumerate(sub):
      if assigned[i]:continue
      yy=pnt[0]
      cols=[[w for w in words if abs(w[1]-yy)<=3.4 and lo<=w[0]<hi] for lo,hi in zip(kts['edges'],kts['edges'][1:])]
      checks=[tuple_matches(v,ws) for v,ws in zip(ev[id(rs[i])],cols)]
      assigned[i]=(sum(checks),0,yy,None,cols,checks)
     break
  for r,x in zip(rs,assigned):
   key=r['id'].split('/',2)[2]
   if key not in target or not x:continue
   found[key]=x


 allfound={r['id'].split('/',2)[2]:x for surf,rs in env for r in rs for x in kts['yr'].get(id(r),[])}
 compact_template=[139.2,151.3,174.4,204.8,235.4,265.3,299.0,329.3,356.1,379.2,394.9]
 # Use independent exact-source matches to register the consistent
 # repeated landing-configuration table grid, then require raster
 # evidence of a printed numeric row at the registered centre.
 import numpy as np
 from scipy.ndimage import uniform_filter1d
 nums=page.get_pixmap(matrix=fitz.Matrix(3,3),colorspace=fitz.csGRAY,alpha=False)
 mask=np.frombuffer(nums.samples,dtype=np.uint8).reshape((nums.height,nums.width))<130
 cc=[]
 for q in geom:
  L=max(0,int((q-8)*3));R=min(mask.shape[1],int((q+8)*3));roi=mask[:,L:R].copy()
  roi &= uniform_filter1d(roi.astype(np.float32),size=30,axis=0)<.60
  roi &= uniform_filter1d(roi.astype(np.float32),size=33,axis=1)<.64
  cc.append(uniform_filter1d(roi.sum(axis=1).astype(np.float32),size=10))
 coeff=np.array(cc)
 raster=coeff.sum(axis=0)
 def raster_row(y):
  i=round(y*3)
  sub=raster[i-6:i+7]
  if len(sub)!=13:return None
  j=i-6+sub.argmax()
  if sub.max()<14 or (coeff[:,j]>1.15).sum()<4:return None
  return j/3
 qualified=[(g,i,r,x) for g,(_,rs) in enumerate(env) for i,r in enumerate(rs)
            for x in kts['yr'].get(id(r),[]) if x[0]>=3]
 tests=[(g,i,r) for g,(_,rs) in enumerate(env) for i,r in enumerate(rs)]
 calibrate=None
 if not d and p in (611,613,615):
  differences=[x[2]-compact_template[i] for g,i,r,x in qualified]
  err=statistics.median(differences)
  inliers=sum(abs(z-err)<.85 for z in differences)
  if inliers>=5:
   calibrate=lambda g,i:compact_template[i]+err
 if d and len(env)==4 and len({len(rs) for s,rs in env})==1:
  n=len(env[0][1]); best=None
  for n0,n1 in itertools.combinations(qualified,2):
   g1,i1,_,x1=n0;g2,i2,_,x2=n1
   if g1==g2 or i1!=i2:continue
   prog=(x2[2]-x1[2])/(g2-g1)
   if not (34<prog<70):continue
   for pitch in ([0] if n==1 else [7.6,7.8,8,8.2,8.4,8.6,8.8,9.0,9.2]):
    offset=x1[2]-g1*prog-i1*pitch
    perrow={}
    for g,i,r,x in qualified:
     error=abs(x[2]-(offset+g*prog+i*pitch))
     if error<1.6:perrow[g,i]=min(error,perrow.get((g,i),math.inf))
    score=(len(perrow),-sum(perrow.values()))
    if not best or score>best[0]:best=(score,offset,prog,pitch,perrow)
  if best:
   score,offset,prog,pitch,hit=best
   if score[0]>=max(2,n+1) and len({g for g,i in hit})>=2 and len({i for g,i in hit})>=min(n,2):
    calibrate=lambda g,i:offset+g*prog+i*pitch
 verified={}
 for g,i,r in tests:
  k=r['id'].split('/',2)[2]
  if k not in target:continue
  matches=kts['yr'].get(id(r),[])
  if calibrate:
   expected_y=calibrate(g,i)
   matches=[x for x in matches if abs(x[2]-expected_y)<2.5]
   if matches:
    verified[k]=max(matches,key=lambda x:(x[0],-abs(x[2]-expected_y),-x[1]));continue
   yy=raster_row(expected_y)
   if yy:
    cols=[[w for w in words if abs(w[1]-yy)<=3.2 and lo<=w[0]<hi] for lo,hi in zip(kts['edges'],kts['edges'][1:])]
    checks=[tuple_matches(v,ws) for v,ws in zip(ev[id(r)],cols)]
    verified[k]=(sum(checks),0,yy,None,cols,checks);continue
  if k in found:verified[k]=found[k]

 # Visually checked row centre / raster peaks for the source PDFs whose
 # OCR overlays are vertically displaced despite correct text order.
 # p649 has OCR bounding boxes 35.7 pt tall across rows only 8.4 pt apart.
 manual_y={
  649:[[174.5,183,191.5,199.75,208.25],[232.25,240.5,249,257.25,265.75],
       [289.25,297.5,305.75,314,322.5],[346.25,354.75,363.25,371.5,380]],
  657:[[185,193.5,202],[225.75,234.25,242.5],[266.25,274.25,283],
       [306.25,314.5,323]],
 }
 if p in manual_y:
  for g,i,r in tests:
   k=r['id'].split('/',2)[2]
   if k not in target:continue
   yy=manual_y[p][g][i]
   assert raster_row(yy) is not None,(p,k,yy)
   verified[k]=(0,0,yy,None,[[] for _ in geom],[False]*len(geom))
 if p==610:
  verified={k:(n,e,y+2.25,ref,cols,hits) for k,(n,e,y,ref,cols,hits) in verified.items()}
 missing=target-set(verified)
 assert not missing,(p,sorted(missing))
 entry=out.setdefault(str(p),{'crop':A[str(p)]['chart']['box'],'rows':{}})
 fields=['reference','mass','altitude','wind','slope']+(['temperature','approach_speed','one','none'] if d else ['approach_speed'])
 num=lambda x:round(float(x),2)
 for key,(n,e,y,ref,cols,hits) in verified.items():
  rx=ref[0] if ref else geom[0]
  shift=max(-4,min(4,rx-geom[0]))
  t=y-3.4;h=6.8
  boxes={}
  for i,key2 in enumerate(fields):
   lo=kts['edges'][i]+shift+1;hi=kts['edges'][i+1]+shift-1
   if hits[i] and cols[i]:
    # OCR text is useful horizontally. Some scanned font boxes
    # are taller than several rows, so use the located row height.
    q=cols[i];lo=min(v[3][0] for v in q)-.6;hi=max(v[3][2] for v in q)+.6
   boxes[key2]=[num(lo),num(t),num(hi-lo),num(h)]
  start=A[str(p)]['chart']['box'][0]+3
  labels=[w for w in page.get_text('words') if start<=w[0]<boxes['reference'][0]-3 and abs((w[1]+w[3])/2-y)<=3.8]
  if labels:start=min(w[0] for w in labels)-.3
  start=max(A[str(p)]['chart']['box'][0]+1,start)
  entry['rows'][key]={'cells':boxes,'label':[num(start),num(t),num(max(2,boxes['reference'][0]-4-start)),num(h)],'y':num(y)}
 total+=len(verified)
 print(p,len(verified),len(rows),file=sys.stderr)
# Manual speedbrake correction is a separate printed note on all supported
# Normal Configuration Landing Distance pages. The term exists only for
# MAX MANUAL. Notes force an original full-body crop if needed.
for calendar in sorted({r['pdf_page'] for r in D['rows'] if r['condition'].startswith('normal_f')}):
 candidates=[r for r in D['rows'] if r['pdf_page']==calendar and r['condition'].startswith('normal_f') and r['braking']=='max_manual' and r.get('manual_speedbrake_add_ft')]
 if not candidates or str(calendar) not in out:continue
 val=int(candidates[0]['manual_speedbrake_add_ft'])
 p=P[calendar-1]; hits=[]
 for b in p.get_text('dict')['blocks']:
  for z in b.get('lines',[]):
   v=''.join(a['text'] for a in z['spans'])
   if re.search(r'distance|dislancc|dis1|disl',v,re.I) and re.search(r'(?<!\d)'+str(val)+r'\s*(?:ft|fl)\.',v,re.I):
    hits.append(z['bbox'])
 if calendar==607: hits=[(42.96,409.92,307.11,418.0)]
 assert len(hits)==1,(calendar,val,hits)
 l,t,r,b=hits[0]
 note=[round(l,2),round(t,2),round(r-l,2),round(b-t,2)]
 out[str(calendar)]['speedbrake_note']=note
 for row in candidates:
  k=row['id'].split('/',2)[2]
  assert k in out[str(calendar)]['rows'],(calendar,k)
  out[str(calendar)]['rows'][k]['cells']['speedbrakes']=note
for r in D['rows']:
 assert r['id'].split('/',2)[2] in out[str(r['pdf_page'])]['rows'],r['id']
print('LANDING_MAP_ALL_ROWS',total,len(D['rows']),len(out),file=sys.stderr)
body=(json.dumps(out,separators=(',',':'))+'\n').encode()
packed=gzip.compress(body,compresslevel=9,mtime=0)
if '--print-map' in sys.argv:print(base64.b64encode(packed).decode())
elif '--test-only' not in sys.argv:sys.stdout.buffer.write(packed)


