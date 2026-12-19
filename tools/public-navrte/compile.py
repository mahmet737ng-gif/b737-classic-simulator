"""Compile the owner-published NavRTE 2611 ZIP to a reference-only CDU bank."""
import collections
import hashlib
import io
import json
from pathlib import Path
import re
import sys
import zipfile

SHA256 = '0d5e4158d13dcd8ce92cc05b155d17488f360981a09bdf1836ecc2110f4864a5'
CYCLE = 'AIRAC-2611'
BASE_ICAOS = ('OIII', 'OIFM', 'OIMM', 'OISS')
# SHI RPL 25-02, printed pages 2–5: ORIGIN, DESTINATION, and ALTN.
RPL_ICAOS = ('OIAA', 'OIAW', 'OIBK', 'OICC', 'OIFM', 'OIGG', 'OIIE', 'OIII',
             'OIKB', 'OIKK', 'OIKQ', 'OIMM', 'OIMS', 'OISS', 'OITT', 'OIZC')
UPLOAD_ICAOS = frozenset(RPL_ICAOS) - set(BASE_ICAOS)
TERMINAL_DIR = Path(__file__).with_name('rpl25-02-terminal')
RWY = re.compile(r'(?:0[1-9]|[12][0-9]|3[0-6])[LRC]?')
FIX = re.compile(r'[A-Z0-9._-]{1,24}')
RANGE = lambda a, b: 19 <= a <= 44 and 38 <= b <= 68
POSITION = re.compile(r'([+-]?\d{1,2}\.\d{6})\s*([+-]?\d{1,3}\.\d{6})')
VHF_AID_TYPES = {'VOR', 'VORD', 'VORT', 'DME', 'ILS', 'ILSD', 'LOC', 'LOCD'}
VHF_TAIL = re.compile(r'\s*(\d{3}\.\d{2})([A-Z])?\s*')
RUNWAY_SPLIT = re.compile(r'\bRNW ((?:0[1-9]|[12][0-9]|3[0-6])[LRC]?)\b')


def build(blob):
    if hashlib.sha256(blob).hexdigest() != SHA256:
        raise ValueError('Public NavRTE source checksum mismatch')
    source = zipfile.ZipFile(io.BytesIO(blob))
    lines = lambda filename: source.read(filename).decode('ascii', 'replace').splitlines()
    if not any(re.fullmatch(r'AIRAC cycle\s*:\s*2611', x) for x in lines('cycle_info.txt')):
        raise ValueError('Incorrect NavRTE cycle')
    def coords(s):
        m = POSITION.match(s.lstrip())
        return (float(m[1]), float(m[2])) if m else None

    if {p.stem for p in TERMINAL_DIR.glob('*.txt')} != UPLOAD_ICAOS:
        raise ValueError('Terminal upload set does not equal the RPL allowlist')
    uploaded = {icao: (TERMINAL_DIR / (icao + '.txt')).read_bytes() for icao in UPLOAD_ICAOS}
    terminal = {}
    for icao, data in uploaded.items():
        raw = data.decode('ascii').splitlines()
        if not raw or not re.match(r'^//' + icao + r' \(', raw[0]):
            raise ValueError(f'Terminal ICAO mismatch: {icao}')
        terminal[icao] = raw

    aps = []
    for line in lines('NavAPT.txt'):
        if len(line) != 74 or line[24:28] not in RPL_ICAOS:
            continue
        xy = coords(line[39:])
        if not xy or not RWY.fullmatch(line[28:31].strip()):
            continue
        aps.append(dict(icao=line[24:28], runway=line[28:31].strip(), lat=xy[0], lon=xy[1],
                        length_ft=int(line[31:36]), heading_mag=int(line[36:39]), alt=int(line[69:74])))
    fixes, aids = [], []
    for filename, target in [('NavFIX.txt', fixes), ('NavAID.txt', aids)]:
        for line in lines(filename):
            ident = line[24:29].strip()
            p = coords(line[29:] if target is fixes else line[33:])
            if not p or not RANGE(*p) or not FIX.fullmatch(ident):
                continue
            r = dict(ident=ident, lat=p[0], lon=p[1])
            if target is aids:
                r['type'] = line[29:33].strip()
                # Project the existing fixed-width measurement fields; the
                # service letter is raw evidence, not a decoded service volume.
                if r['type'] in VHF_AID_TYPES:
                    tail = line[33:].lstrip()
                    antenna = POSITION.match(tail)
                    vhf = VHF_TAIL.fullmatch(tail[antenna.end():]) if antenna else None
                    if vhf and 108.0 <= float(vhf[1]) <= 117.95:
                        r['frequencyMHz'] = float(vhf[1])
                        if vhf[2]:
                            r['serviceClass'] = vhf[2]
            target.append(r)

    candidates = collections.defaultdict(set)
    for r in fixes + aids:
        candidates[r['ident']].add((r['lat'], r['lon']))

    # NavRTE ordinals restart at each chain. Never splice missing/outside nodes.
    segments, chain, name, sequence = [], [], '', -1
    def flush():
        if len(chain) > 1:
            segments.append(dict(airway=name, points=chain.copy()))
        chain.clear()
    for row in lines('NavRTE.txt'):
        x = row.split()
        if len(x) != 5 or not x[1].isdigit():
            flush()
            name, sequence = '', -1
            continue
        airway, ordinal, ident, lat, lon = x
        p = float(lat), float(lon)
        index = int(ordinal)
        if airway != name or index != sequence + 1 or not RANGE(*p):
            flush()
        name, sequence = airway, index
        if RANGE(*p):
            chain.append(dict(ident=ident, lat=p[0], lon=p[1]))
    flush()

    def node(tag, name, children):
        return dict(tag=tag, attributes={'Name': name}, children=children)
    def waypoint(tag, leg):
        return dict(tag=tag, children=[dict(tag=k, text=str(v)) for k, v in leg.items()])
    airports = {}
    for icao in RPL_ICAOS:
        raw = terminal[icao] if icao in terminal else lines(icao + '.txt')
        def section(name):
            return [x.strip() for x in raw[raw.index(name)+1:raw.index('END'+name)] if x.strip()]
        runways = {r['runway']: {k:r[k] for k in ('lat','lon','alt')} for r in aps if r['icao'] == icao}
        assert set(runways) == {x.split()[1] for x in section('RNWS')}, (icao, 'runway threshold records')
        local = {}
        for row in section('FIXES'):
            m = re.fullmatch(r'FIX ([A-Z0-9._-]+) LATLON ([NS]) (\d+) ([\d.]+) ([EW]) (\d+) ([\d.]+)', row)
            if m:
                local[m[1]] = ((int(m[3])+float(m[4])/60)*(-1 if m[2]=='S' else 1),
                               (int(m[6])+float(m[7])/60)*(-1 if m[5]=='W' else 1))
        def location(id):
            if id in local:
                return local[id]
            pts = candidates[id]
            if len(pts) == 1:
                return next(iter(pts))
            return None

        def legs(text):
            # Parse only recognized source leg tokens; break the preview on unknown
            # or ambiguous instructions instead of silently drawing a direct leg.
            token = re.compile(
                r'(?P<hold>HOLD AT FIX (?P<hi>[A-Z0-9._-]+) (?P<ht>LEFT|RIGHT) TURN INBOUNDCOURSE (?P<hc>\d+)'
                r'(?: ALT (?P<ha>\d+))?(?: SPEED (?P<hs>\d+))? LEG(?P<hu>TIME|DIST) (?P<hv>[\d.]+))'
                r'|(?P<rad>(?:HDG|TRK) (?P<rc>\d+) INTERCEPT RADIAL (?P<rr>\d+) (?:TO|FROM) FIX (?P<ri>[A-Z0-9._-]+))'
                r'|(?P<dme>(?:HDG|TRK) (?P<dc>\d+) UNTIL (?P<dd>[\d.]+) FROM FIX (?P<di>[A-Z0-9._-]+)'
                + (r'(?: SPEED (?P<ds>\d+))?' if icao in terminal else '') + r')'
                + (r'|(?P<vectors>(?P<vm>HDG|TRK) (?P<vc>\d+) VECTORS)' if icao in terminal else '') +
                r'|(?P<alt>(?:HDG|TRK) (?P<ac>\d+) UNTIL (?P<av>\d+))'
                r'|(?P<fix>(?:TURN (?P<ft>LEFT|RIGHT) DIRECT )?FIX (?:(?P<fo>OVERFLY) )?(?P<fi>[A-Z0-9._-]+)'
                r'(?: (?:(?P<fr>AT OR ABOVE|AT OR BELOW|AT) )?(?P<fa>\d+))?(?: SPEED (?P<fs>\d+))?)'
                r'|(?P<rw>RNW (?P<rw_id>\d{2}[LRC]?))')
            out, offset = [], 0
            for m in token.finditer(text):
                k = m.groupdict()
                if text[offset:m.start()].strip():
                    out.append(dict(Type='Discontinuity', Name='(SOURCE)'))
                offset = m.end()
                if k.get('vectors'):
                    # Radar vector clearance is not published as a fixed leg.
                    out.append(dict(Type='Discontinuity',Name='(VECTORS)',Hdg_Crs=k['vm'],Hdg_Crs_value=k['vc']))
                elif k['rw'] and k['rw_id'] in runways:
                    r = runways[k['rw_id']]
                    out.append(dict(Type='Runway',Name='RW'+k['rw_id'],Latitude=r['lat'],Longitude=r['lon'],Altitude=r['alt']))
                elif k['alt']:
                    out.append(dict(Type='ConstHdgtoAlt',Hdg_Crs_value=k['ac'], Hdg_Crs=k['alt'].split()[0],Altitude=k['av']))
                else:
                    id = k['hi'] or k['ri'] or k['di'] or k['fi']
                    p = location(id) if id else None
                    if not p:
                        out.append(dict(Type='Discontinuity',Name=id or '(SOURCE)'))
                        continue
                    w = dict(Name=id,Latitude=p[0],Longitude=p[1],Type='Normal')
                    if k['hold']:
                        w.update(Type='Hold',Hld_Rad_value=k['hc'],Hld_Rad_or_Inbd='Inbd',
                                 Hld_Turn=k['ht'].title(),Hld_Time_or_Dist={'TIME':'Time','DIST':'Dist'}[k['hu']],
                                 Hld_td_value=k['hv'])
                        if k['hs']: w['Speed']=k['hs']
                        if k['ha'] and icao in terminal: w['Altitude']=k['ha']
                    elif k['rad']:
                        w.update(Type='VorRadialIntc',Hdg_Crs_value=k['rc'], Hdg_Crs=k['rad'].split()[0],RadialtoIntercept=k['rr'])
                    elif k['dme']:
                        w.update(Type='DmeIntc',Hdg_Crs_value=k['dc'], Hdg_Crs=k['dme'].split()[0],DMEtoIntercept=k['dd'])
                        if k.get('ds'): w['Speed']=k['ds']
                    else:
                        if k['fa']: w.update(Altitude=k['fa'],AltitudeRestriction={'AT OR ABOVE':'Above','AT OR BELOW':'Below'}.get(k['fr'],'At'))
                        if k['fs']: w['Speed']=k['fs']
                        if k['ft']: w['Sp_Turn']=k['ft'].title()
                        if k['fo']: w['Flytype']='Fly-over'
                    out.append(w)
            if text[offset:].strip():
                out.append(dict(Type='Discontinuity',Name='(SOURCE)'))
            return out

        def blocks(section_name, leader):
            grouped = []
            for line in section(section_name):
                if line.startswith(leader+' '):
                    _, proc, body = (line.split(None,2)+[''])[:3]
                    grouped.append([proc,body,[]])
                elif grouped:
                    grouped[-1][2].append(line)
                else:
                    raise ValueError('Procedure continuation without a header')
            return grouped
        procedures, approaches = [], []
        for name, body, extra in blocks('SIDS','SID'):
            parts = RUNWAY_SPLIT.split(' '.join([body,*extra]))
            if parts[0].strip() or len(parts)<3:
                raise ValueError(f'SID runway declaration missing: {icao} {name}')
            for i in range(1,len(parts),2):
                runway=parts[i]
                assert runway in runways
                procedures.append(dict(kind='SID',name=name,runway=runway,legs=legs(parts[i+1])))
        for name, body, extra in blocks('STARS','STAR'):
            suffix=' '.join(extra)
            options=RUNWAY_SPLIT.findall(suffix)
            assert options and set(options)<=runways.keys(), (icao, name, suffix)
            for runway in options:
                procedures.append(dict(kind='STAR',name=name,runway=runway,legs=legs(body)))
        for name, body, extra in blocks('APPROACHES','APPROACH'):
            raw_legs=legs(body)
            assert sum(x['Type']=='Runway' for x in raw_legs)==1, (icao,name)
            children=[waypoint('App_Waypoint',x) for x in raw_legs]
            for tr in extra:
                start, ident, txt = tr.split(' ',2)
                assert start=='TRANSITION', (icao,name,tr)
                children.append(node('App_Transition', ident, [waypoint('AppTr_Waypoint',x) for x in legs(txt)]))
            approaches.append(node('Approach',name,children))
        airports[icao]=dict(icao=icao, runways=runways, procedures=procedures, approaches=approaches)
        print(icao, len(runways), *[len({x['name'] for x in procedures if x['kind']==k}) for k in ('SID','STAR')],len(approaches),file=sys.stderr)

    return dict(schema='UNIFIED_IRAN_NAVDATA_V2',cycle=CYCLE,training_only=True,source_sha256=SHA256,
                rpl_scope={'serial':'25-02','roles':['ORIGIN','DESTINATION','ALTERNATE'],'terminal_airports':list(RPL_ICAOS),
                           'terminal_upload_sha256':{k:hashlib.sha256(uploaded[k]).hexdigest() for k in sorted(uploaded)}},
                runway_metadata={a:[{k:r[k] for k in ('runway','length_ft','heading_mag')}
                                    for r in aps if r['icao']==a] for a in sorted(UPLOAD_ICAOS)},
                procedures={'airports':airports},
                enroute=dict(metadata={'cycle':CYCLE},airports=aps, fixes=fixes, navaids=aids, airway_segments=segments))


if __name__ == '__main__':
    print(json.dumps(build(sys.stdin.buffer.read()),separators=(',',':'),allow_nan=False))

