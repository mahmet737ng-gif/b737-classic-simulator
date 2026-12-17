#!/usr/bin/env python3
"""Read only PMC OFF takeoff adjustment tables from the pinned QRH PDF."""
import hashlib, json, re, sys
import fitz
sha='47a1b08adaa55d36f8f6ebe1a00d85b14128f467109a0b943a9138ef2f270b3b'
with open(sys.argv[1],'rb') as f:
    assert hashlib.file_digest(f,'sha256').hexdigest()==sha
pdf=fitz.open(sys.argv[1])
variants=[
('737-500@18500',410,'PI-QRH.13.1','500'),
('737-300W@20000',454,'PI-QRH.23.1','300_20'),
('737-500@20000',584,'PI-QRH.43.1','500'),
('737-300@20000',630,'PI-QRH.53.1','300_20'),
('737-300@22000',684,'PI.63.1','300_22'),
('737-300W@22000',742,'PI.73.1','300_22'),
('737-500W@18500',800,'PI-QRH.83.1','500')]
def line_list(page):
    rows=[]
    for w in sorted(set(v[:5] for v in page.get_text('words')), key=lambda w:(w[1],w[0])):
        if not rows or w[1]-rows[-1][0][1]>1.65: rows.append([])
        rows[-1].append(w)
    return [sorted(l,key=lambda w:w[0]) for l in rows]
def txt(l): return ' '.join(x[4] for x in l)
def nums(l): return [x for x in l if re.fullmatch(r'-?\d+(?:\.\d+)?',x[4])]
def record(w,unit):
    v=float(w[4])*unit
    return {'value':round(v) if abs(v-round(v))<1e-8 else v,'box':[round(n,3) for n in w[:4]]}
def body(rows,low,high):
    return [r for r in rows if low<r[0][1]<high]
out={'schema':'QRH_PMC_OFF_TAKEOFF_VERIFIED_V1','source_sha256':sha,'simulation_only':True,'variants':{}}
for v,pn,folio,g in variants:
    rows=line_list(pdf[pn-1]); page=' '.join(map(txt,rows))
    assert folio in page
    assert (v.split('@')[0]+'/CFM56-3_'+{'18500':'18.5K','20000':'20K','22000':'22K'}[v.split('@')[1]]) in page
    wt=next(r[0][1] for r in rows if 'TAKEOFF LIMIT WEIGHT ADJUSTMENT' in txt(r))
    ob=next(r[0][1] for r in rows if txt(r)=='Obstacle Limit Weight Adjustments')
    sp=next(r[0][1] for r in rows if txt(r) in ('Takeoff Speeds Adjustments','Takeoff Speeds Adjustment'))
    wrows=[[record(w,1000) for w in nums(r)] for r in body(rows,wt,ob) if len(nums(r))==5 and all(w[0]>120 for w in nums(r))]
    orows=[]
    for r in body(rows,ob,sp):
        n=nums(r)
        if n and n[0][4] in ['30','40','50','60','70'] and len(n)==(3 if g=='500' else 2):
            orows.append([record(w,1000) for w in n])
    speed={}
    for r in body(rows,sp,sp+100):
        m=re.match(r'^(V1\s*\(MCG\)|V1|VR) +',txt(r))
        if not m: continue
        n=nums(r); assert len(n)==2,(pn,txt(r))
        speed[re.sub(r'[^A-Z0-9]','',m.group(1)).lower()]=[record(w,1) for w in n]+([None,None] if g!='300_20' else [])
    assert len(wrows)==4 and len(orows)==5 and set(speed)=={'v1mcg','v1','vr'}, (pn,wrows,orows,speed)
    out['variants'][v]={'pdf_page':pn,'folio':folio,'group':g,'altitude_threshold_ft':3000 if g=='500' else 5000,
      'higher_includes_boundary':g!='500','temperature_threshold_c':27 if g=='500' else 21,
      'weight_rows_kg':wrows,'obstacle_rows_kg':orows,'speed_rows_kias':speed}
with open(sys.argv[2],'w') as f:json.dump(out,f,separators=(',',':'),ensure_ascii=False);f.write('\n')
