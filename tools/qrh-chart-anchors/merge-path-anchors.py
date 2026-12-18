"""Combine independently reviewed cell maps without changing lookup records."""
import gzip,json,sys
from pathlib import Path
out,*paths=map(Path,sys.argv[1:])
def load(p):
 return json.loads(gzip.decompress(p.read_bytes()) if p.suffix=='.gz' else p.read_bytes())
combined={}
for path in paths:
 for page,charts in load(path).items():
  for name,rows in charts.items():
   dest=combined.setdefault(page,{}).setdefault(name,{})
   for key,boxes in rows.items():
    # Earlier entries have precedence (owner-confirmed first). Every added
    # row retains its exact page and operation namespace.
    dest.setdefault(key,boxes)
out.write_bytes(gzip.compress(json.dumps(combined,separators=(',',':'),sort_keys=True).encode(),mtime=0))
