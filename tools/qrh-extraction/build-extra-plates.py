"""Generate charts newly used by the calculator from pinned source. No source PDF is published."""
import hashlib,json,sys
from pathlib import Path
import fitz
from PIL import Image
sha='47a1b08adaa55d36f8f6ebe1a00d85b14128f467109a0b943a9138ef2f270b3b'
path=Path(sys.argv[1])
with path.open('rb') as f:assert hashlib.file_digest(f,'sha256').hexdigest()==sha
pdf=fitz.open(path)
out=Path(__file__).resolve().parents[2]/'panel-mosaic-lab/calculator/qrh-extra'
out.mkdir(parents=True,exist_ok=True)
# Source-only crops measured on 2.1 px/point proof renders (x1, top, x2, bottom).
routes={
452:(136,214,819,[493,768,968]),
458:(136,189,822,[470,748,978,1072]),
682:(118,212,782,[459,714,912]),
688:(117,182,780,[449,721,900,995]),
740:(37,170,714,[445,720,918]),
746:(36,140,720,[414,691,902,1002])}
pages={}
def asset(num,key,box):
 page=pdf[num-1];rect=fitz.Rect(*box)&page.rect
 dens=min(2.4,950/rect.width)
 pix=page.get_pixmap(matrix=fitz.Matrix(dens,dens),clip=rect,colorspace=fitz.csGRAY,alpha=False)
 filename=f'{num}-{key}.webp'
 Image.frombytes('L',(pix.width,pix.height),pix.samples).save(out/filename,'WEBP',quality=70,method=4)
 pages.setdefault(num,{})[key]=dict(file=filename,folder='qrh-extra',box=[round(k/dens,5) for k in (pix.x,pix.y,pix.x+pix.width,pix.y+pix.height)],pixels=[pix.width,pix.height])
for pn,(l,t,r,bs) in routes.items():
 # Each named chart uses its own original source crop; no stitched values.
 for key,a,b in zip(['drift-air','gear-reference','gear-adjust','gear-descent'],[t,*bs],bs):
  asset(pn,key,[k/2.1 for k in [l,a,r,b]])
 # If a specific lookup has no anchored crop, this retains the source context.
 asset(pn,'chart',[k/2.1 for k in [l,t,r,bs[-1]]])
for pn in map(int,sys.argv[2:]):
 assert not 466<=pn<=537 and pn not in routes
 page=pdf[pn-1]
 # Keep the entire printed chart body on these raw control / holding pages.
 asset(pn,'chart',(12,62,page.rect.width-12,page.rect.height-49))
(out/'index.json').write_text(json.dumps(dict(version='103',sourceHash=sha,pages=pages),separators=(',',':'))+'\n')
