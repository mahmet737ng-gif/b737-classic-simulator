"""Pack only the curated chart assets, not the QRH PDF."""
import hashlib
from pathlib import Path
from zipfile import ZipFile, ZipInfo
from io import BytesIO
here=Path(__file__).resolve().parent
src=here.parents[1]/'panel-mosaic-lab/calculator/qrh-extra'
parts=here/'extra-parts'
parts.mkdir(exist_ok=True)
b=BytesIO()
with ZipFile(b,'w') as z:
 for f in sorted(src.iterdir()):
  z.writestr(ZipInfo(f.name,(2026,12,17,0,0,0)),f.read_bytes())
payload=b.getvalue()
(here/'extra.sha256').write_text(hashlib.sha256(payload).hexdigest()+'\n')
for old in parts.glob('part-*'):old.unlink()
for i,n in enumerate(range(0,len(payload),560000)):(parts/f'part-{i:03d}').write_bytes(payload[n:n+560000])
