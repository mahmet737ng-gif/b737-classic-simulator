"""Visually reread CFM56-3 GE/UAS tables in the local, hash-verified QRH Rev.06."""
from pathlib import Path
import gzip,json
tables={}
def add(v,p,name,axes,fields,rows,**meta):
 t=dict(variant=v,name=name,source='QRH',axes=axes,fields=fields,
     records=[[*row,p,'source_visual_reread_v103'] for row in rows],**meta)
 assert all(len(row)==len(axes)+len(fields) for row in rows)
 assert len({tuple(row[:len(axes)]) for row in rows})==len(rows)
 assert v+'/'+name not in tables
 tables[v+'/'+name]=t
M=[32000,40000,48000,56000,64000]
B=[34000,38000,42000,46000,50000,54000]
C=[32000,34000,44000,54000,64000]
P=['pitch_deg','vs_fpm'];N=['pitch_deg','n1_pct'];K=N+['kias']
def rows(alt,masses,values):
 cols=[list(map(float,x.split())) for x in values.split('/')]
 assert all(len(x)==len(masses) for x in cols)
 return [[m,alt,*cs] for m,cs in zip(masses,zip(*cols))]
climbAlt=[35000,30000,25000,20000,15000,10000,5000,0]
climbs={
 424:(M,[
 '6.0 5.5 5.5 5.5 5.0/2800 2000 1300 800 200',
 '6.0 5.5 5.5 5.0 5.0/3400 2500 1900 1400 900',
 '6.5 6.0 5.5 5.5 5.5/3300 2500 1900 1500 1100',
 '8.0 7.0 6.5 6.5 6.5/4000 3100 2500 2000 1500',
 '9.5 8.5 8.0 7.5 7.5/4900 3800 3000 2400 2000',
 '11.5 10.0 9.0 8.5 8.5/5600 4400 3500 2900 2400',
 '13.5 11.5 10.5 10.0 9.5/6300 5000 4000 3300 2800',
 '16.0 13.5 12.0 11.0 10.5/7100 5600 4500 3700 3200']),
 642:(C,[
 '6.5 6.5 6.0 5.5 5.5/3100 2800 1800 1000 300',
 '7.0 6.5 6.0 5.5 5.5/3900 3600 2500 1700 1100',
 '7.0 6.5 6.0 6.0 6.0/3700 3500 2500 1800 1300',
 '8.5 8.5 7.5 7.0 7.0/4600 4300 3100 2300 1800',
 '10.5 10.0 9.0 8.0 8.0/5400 5100 3800 2900 2200',
 '13.0 12.0 10.5 9.5 9.0/6300 5900 4400 3400 2700',
 '15.0 14.5 12.0 11.0 10.0/7100 6700 5000 3900 3100',
 '17.5 17.0 14.0 12.5 11.5/7900 7400 5600 4400 3500']),
 700:(M,[
 '6.5 6.0 6.0 5.5 5.5/3200 2300 1600 1000 300',
 '7.0 6.5 6.0 5.5 5.5/4000 3000 2300 1700 1200',
 '7.0 6.5 6.0 6.0 6.0/3800 2900 2200 1800 1400',
 '8.5 7.5 7.0 7.0 7.0/4600 3600 2800 2300 1800',
 '10.5 9.5 8.5 8.0 8.0/5500 4300 3400 2800 2300',
 '13.0 11.0 10.0 9.5 9.0/6300 5000 4000 3300 2800',
 '15.0 13.0 11.5 11.0 10.5/7200 5600 4600 3800 3200',
 '17.5 15.0 13.0 12.0 11.5/7900 6200 5100 4200 3600'])
}
two=['mass_kg','alt_ft']
terfin={
 'terminal_f0':'3.5 5.0 6.0 6.5 7.0/52 55 58 62 65/210 210 210 220 230',
 'terminal_f1':'4.0 5.5 6.5 7.0 7.5/55 57 60 64 67/190 190 190 200 210',
 'terminal_f5':'3.5 4.5 6.0 6.5 6.5/55 58 61 65 68/180 180 180 190 200',
 'terminal_f15':'3.5 5.5 7.5 8.0 8.0/61 64 68 72 75/150 150 150 160 170',
 'final_f15':'4.5 4.5 4.5 4.5 4.5/43 48 52 56 60/123 138 151 163 173',
 'final_f30':'2.0 2.0 2.0 2.5 2.5/48 53 58 62 65/116 129 141 152 162',
 'final_f40':'0.5 0.5 0.5 0.5 0.0/54 60 65 69 73/113 125 137 150 161',
}
for v,p in [('737-300W@20000',424),('737-300@22000',642),('737-300W@22000',700)]:
 masses,col=climbs[p]
 rr=[rows(alt,masses,s) for alt,s in zip(climbAlt,col)]
 add(v,p,'uas_climb_M073',two,P,rr[0]+rr[1])
 add(v,p,'uas_climb_280',two,P,sum(rr[2:],[]))
 wing='W' in v
 m=M if wing else B
 cms=['1.5 2.5 3.0 3.5 4.0/78 79 81 83 85','1.5 2.5 3.0 3.5 4.5/64 65 66 68 70'] if wing else ['2.0 2.0 2.5 3.0 3.0 3.5/79 79 80 81 82 83','2.0 2.0 2.5 3.0 3.0 3.5/65 65 66 66 67 68']
 ds=['-4.0 -2.5 -1.5 -0.5 0.0/-4300 -3600 -3200 -3000 -2900','-2.5 -1.5 -0.5 0.5 1.0/-3000 -2500 -2200 -2000 -2000','-3.0 -1.5 -0.5 0.5 1.0/-2600 -2200 -2000 -1800 -1700'] if wing else ['-3.5 -3.0 -2.5 -2.0 -1.5 -1.0/-4200 -3800 -3600 -3400 -3300 -3200','-2.5 -2.0 -1.0 -0.5 0.0 0.0/-2900 -2600 -2500 -2300 -2200 -2100','-2.5 -2.0 -1.5 -1.0 -0.5 0.0/-2500 -2300 -2200 -2100 -2000 -1900']
 h='4.0 5.0 5.5 5.5 5.5/54 57 60 64 68/210 210 219 237 254' if wing else '4.0 4.5 5.5 5.5 5.5 5.5/56 57 59 61 63 65/210 210 210 215 225 230'
 add(v,p,'uas_cruise_M073',two,N,rows(30000,m,cms[0]))
 add(v,p,'uas_cruise_280',two,N,rows(10000,m,cms[1]))
 add(v,p,'uas_descent_M073',two,P,rows(30000,m,ds[0]))
 add(v,p,'uas_descent_280',two,P,rows(20000,m,ds[1])+rows(10000,m,ds[2]))
 add(v,p,'uas_holding',two,K,rows(10000,m,h))
 for name,s in terfin.items():add(v,p+1,'uas_'+name,['mass_kg'],K,[[x,*vv] for x,_,*vv in rows(0,M,s)])
 if p==424:continue # page 425 ends after Final Approach.
 ga=[
  '18.5 17.0 16.0 14.0 12.5/4500 3400 2600 2000 1600/150 150 150 160 170',
  '22.0 19.5 18.0 16.0 14.0/5200 3900 3000 2500 2000/150 150 150 160 170',
  '25.5 22.0 20.0 17.5 15.5/5600 4300 3300 2800 2300/150 150 150 160 170',
 ]
 add(v,p+1,'uas_go_around',two,['pitch_deg','vs_fpm','kias'],sum((rows(alt,M,s) for alt,s in zip([10000,5000,0],ga)),[]),go_around_reference_height_ft=1500)
meta={'simulation_only':True,'approved':False,'source_sha256':'47a1b08adaa55d36f8f6ebe1a00d85b14128f467109a0b943a9138ef2f270b3b',
 'source_gaps':{'737-300W@20000/uas_go_around':425,'737-300@20000/uas_go_around':599}}
out=Path(__file__).resolve().parents[2]/'panel-mosaic-lab/calculator/uas300-103.json.gz'
out.write_bytes(gzip.compress(json.dumps({'meta':meta,'tables':tables},separators=(',',':')).encode(),mtime=0))
print(len(tables),sum(len(t['records']) for t in tables.values()))
