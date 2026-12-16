import re,sys,gzip,json,collections,hashlib
from pathlib import Path
import fitz
if len(sys.argv)!=4:
 raise SystemExit('Usage: generate-landing-map.py QRH.pdf landing090.json.gz output.json.gz')
source,landing,output=map(Path,sys.argv[1:])
if hashlib.sha256(source.read_bytes()).hexdigest()!='47a1b08adaa55d36f8f6ebe1a00d85b14128f467109a0b943a9138ef2f270b3b':
 raise SystemExit('QRH source mismatch. No coordinates will be produced.')
pdf=fitz.open(source)
db=json.load(gzip.open(landing))
out={}; by=collections.defaultdict(list); ok=collections.Counter(); skipped=collections.Counter();
for r in db['rows']:
 if 'reread' in r['quality']:by[r['pdf_page']].append(r)
surface_re=re.compile(r'^(DRY\s+RUNWAY|(?:GOOD|MEDIUM|POOR)\s+(?:REPORTED\s+)?BRAKING\s+ACTION|WET\s+RUNWAY)\b')
prefixes={'max_manual':'MAX MANUAL','max_auto':'AUTOBRAKE MAX','auto3':'AUTOBRAKE 3','auto2':'AUTOBRAKE 2','auto1':'AUTOBRAKE 1'}
def num(w):
 w=w.replace('−','-').replace('–','-').replace('+','')
 if re.fullmatch(r'-?\d+(?:/-?\d+)?',w):
  a=w.split('/')
  return int(a[0]) if len(a)==1 else tuple(map(int,a))
 return None
def candidate(r,line):
 w=line['words']
 prefix=prefixes.get(r['braking'])
 if prefix:
  selected=' '.join(k[4].upper() for k in w[:len(prefix.split())])
  if selected!=prefix:return None
  w=w[len(prefix.split()):]
 expected=[r['ref_ft'],(r['heavier'],r['lighter']),r['alt'],(r['head'],r['tail']),(r['downhill'],r['uphill'])]
 keys=['reference','mass','altitude','wind','slope']
 if r['chart_type']=='detailed':
  expected.extend([(r['warmer'],r['colder']),r['speed'],r['one_rev'],r['no_rev']]);keys.extend(['temperature','approach_speed','one','none'])
 else:
  expected.append(r['speed']);keys.append('approach_speed')
 ww=[(num(q[4]),q) for q in w if num(q[4]) is not None]
 # Match every coefficient in the row, not just the reference distance.
 if len(ww)!=len(keys) or [a for a,_ in ww]!=expected:return None
 if line['surface'] and line['surface'].lower()!=r['surface'].lower():return None
 coord=lambda q:[round(q[0]-.8,1),round(q[1]-.1,1),round(q[2]-q[0]+1.6,1),round(q[3]-q[1]+.2,1)]
 cells={key:coord(q) for key,(_,q) in zip(keys,ww)}
 return {'cells':cells,'label':coord([line['words'][0][0],ww[0][1][1],max(line['words'][0][0]+1,ww[0][1][0]-4),ww[0][1][3]]),'y':round((ww[0][1][1]+ww[0][1][3])/2,1)}
for p,rows in by.items():
 page=pdf[p-1]; word=sorted(page.get_text('words'),key=lambda w:(w[1],w[0]))
 lines=[]
 for w in word:
  if not lines or w[1]-lines[-1][0][1]>1.8:lines.append([w])
  else:lines[-1].append(w)
 surface=None
 indexed=[]
 for line in lines:
  word=sorted(line,key=lambda w:w[0])
  top=word[0][1]
  heading=' '.join(q[4] for q in word).upper()
  if surface_re.match(heading):surface=heading.split()[0].title()
  indexed.append({'words':word,'surface':surface,'top':top})
 matched={}
 for r in rows:
  hits=[v for line in indexed if (v:=candidate(r,line))]
  if len(hits)!=1:
   skipped[r['condition']]+=1
   continue
  matched[r['id'].split('/',2)[2]]=hits[0];ok[r['condition']]+=1
 if not matched:continue
 # The crop keeps the original title and column headings with the rows.
 bot=min(page.rect.height,max(v['y'] for v in matched.values())+10)
 crop=[0,0,round(page.rect.width,1),round(bot,1)]
 out[p]={'crop':crop,'rows':matched}
print('Matched',sum(ok.values()),'/ ',sum(ok.values())+sum(skipped.values()),'on',len(out),'pages;', 'page 549:',len(out.get(549,{}).get('rows',{})),file=sys.stderr)
with open(output,'wb') as f:
 with gzip.GzipFile(filename='',fileobj=f,mode='wb',mtime=0,compresslevel=9) as g:
  g.write((json.dumps(out,separators=(',',':'))+'\n').encode())
