"""The closures study's numbers (STUDY-SPEC.md and its Readings), from the raw files soda.py wrote.

usage: python analyze.py WORKDIR STATIONS_JSON
Reads WORKDIR/raw/*rows-after-*.csv (W12 rows), *years*.json, *texts*.json, *doi*.json. Writes WORKDIR/out/tables.md
(every table, each with the rows it rests on) and WORKDIR/out/results.json. Prints nothing a table does not hold.
Counts only: no address, no row is written out.
"""
import bisect
import csv
import glob
import json
import math
import os
import sys
from array import array
from collections import Counter, defaultdict
from datetime import date

import numpy as np

WD, STATIONS_JSON = sys.argv[1], sys.argv[2]
RAW, OUT = os.path.join(WD, 'raw'), os.path.join(WD, 'out')
os.makedirs(OUT, exist_ok=True)

DESCS = ['BL', 'DT', 'HY', 'CW', 'SW', 'PS', 'DV', 'PP']
DNAME = {'BL': 'Blocked Bike Lane', 'DT': 'Double Parked Blocking Traffic', 'HY': 'Blocked Hydrant',
         'CW': 'Blocked Crosswalk', 'SW': 'Blocked Sidewalk', 'PS': 'Posted Parking Sign Violation',
         'DV': 'Double Parked Blocking Vehicle', 'PP': 'Parking Permit Improper Use', 'OT': 'Other descriptors'}
DIDX = {k: i for i, k in enumerate(DESCS + ['OT'])}
CODES = ['T', 'A', 'W', 'C', 'G1', 'G2', 'N', 'J', 'R', 'P', 'E', 'X', '0']
CNAME = {'T': 'ticketed (summons)', 'A': 'arrest', 'W': 'towed', 'C': 'corrected without a summons',
         'G1': 'no criminal violation upon their arrival', 'G2': 'no evidence of a criminal violation at that time',
         'N': 'police action not necessary', 'J': 'not NYPD jurisdiction', 'R': 'reviewed, information below',
         'P': 'report prepared', 'E': 'unable to gain entry', 'X': 'other text', '0': 'no text'}
CIDX = {k: i for i, k in enumerate(CODES)}
CONTRA = [CIDX[c] for c in ('G1', 'G2', 'N', 'C')]
GONE = [CIDX[c] for c in ('G1', 'G2', 'N')]
PATTERNS = [('ISSUED A SUMMONS', 'T'), ('MADE AN ARREST', 'A'), ('TOW TRUCK', 'W'), ('CORRECTED WITHOUT THE NEED', 'C'),
            ('UPON THEIR ARRIVAL', 'G1'), ('NO EVIDENCE OF', 'G2'), ('NOT NECESSARY', 'N'), ('JURISDICTION', 'J'),
            ('PROVIDED ADDITIONAL INFORMATION', 'R'), ('REPORT WAS PREPARED', 'P'), ('UNABLE TO GAIN ENTRY', 'E')]


def code_of(text):
    """The same ordered patterns as soda.py's server-side CODE expression."""
    if not text:
        return '0'
    u = text.upper()
    for pat, code in PATTERNS:
        if pat in u:
            return code
    return 'X'


# ---------------------------------------------------------------- formatting
def pc(num, den):
    if not den:
        return 'n/a (0)'
    v = 100.0 * num / den
    return f"{v:.2f}% ({num:,}/{den:,})" if v < 1 else f"{v:.1f}% ({num:,}/{den:,})"


def pcs(num, den):  # short form for wide tables
    if not den:
        return '-'
    v = 100.0 * num / den
    return f"{v:.2f}" if v < 1 else f"{v:.1f}"


LINES, RES = [], {}


def out(s=''):
    LINES.append(s)


def table(head, rows):
    out('| ' + ' | '.join(head) + ' |')
    out('|' + '|'.join('---' if i == 0 else '--:' for i in range(len(head))) + '|')
    for r in rows:
        out('| ' + ' | '.join(str(x) for x in r) + ' |')
    out()


# ---------------------------------------------------------------- load W12 rows
_ord = {}


def ts(s):
    if not s:
        return math.nan
    d = s[:10]
    o = _ord.get(d)
    if o is None:
        o = _ord[d] = date(int(d[:4]), int(d[5:7]), int(d[8:10])).toordinal()
    return o * 86400 + int(s[11:13]) * 3600 + int(s[14:16]) * 60 + int(s[17:19])


def fnum(s):
    try:
        return float(s) if s not in ('', None) else math.nan
    except ValueError:
        return math.nan


def pnum(s):
    digits = ''.join(ch for ch in (s or '') if ch.isdigit())
    return int(digits) if digits else -1


key, cr, cl, up = array('q'), array('d'), array('d'), array('d')
dd, cc, vv, pp, la, lo = array('b'), array('b'), array('b'), array('h'), array('d'), array('d')
seen, files = set(), []
for path in sorted(glob.glob(os.path.join(RAW, '*rows-after-*.csv'))):
    with open(path, encoding='utf-8', newline='') as f:
        first = f.readline()
        if not first.startswith('"unique_key"') and not first.startswith('unique_key'):
            continue  # an error body (503), not rows
        f.seek(0)
        files.append(os.path.basename(path))
        for row in csv.DictReader(f):
            k = int(row['unique_key'])
            if k in seen:
                continue
            seen.add(k)
            key.append(k)
            cr.append(ts(row['created_date']))
            cl.append(ts(row['closed_date']))
            up.append(ts(row['resolution_action_updated_date']))
            dd.append(DIDX.get(row['d'], DIDX['OT']))
            cc.append(CIDX.get(row['c'], CIDX['X']))
            vv.append(1 if row['v'] == '1' else 0)
            pp.append(pnum(row['police_precinct']))
            la.append(fnum(row['latitude']))
            lo.append(fnum(row['longitude']))
del seen
key, cr, cl, up = (np.frombuffer(a, dtype=t).copy() for a, t in ((key, np.int64), (cr, np.float64), (cl, np.float64), (up, np.float64)))
dd, cc, vv = (np.frombuffer(a, dtype=np.int8).copy() for a in (dd, cc, vv))
pp = np.frombuffer(pp, dtype=np.int16).copy()
la, lo = np.frombuffer(la, dtype=np.float64).copy(), np.frombuffer(lo, dtype=np.float64).copy()
N = len(key)
closed = ~np.isnan(cl)
dur = cl - cr  # seconds; NaN when open
hasp = ~np.isnan(la) & ~np.isnan(lo) & (la != 0)
hasprec = pp >= 0
visit = vv == 1
all8 = dd != DIDX['OT']
RES['rows'] = {'files': files, 'rows': int(N), 'min_created': float(np.nanmin(cr)), 'max_created': float(np.nanmax(cr))}

# place keys: coordinates rounded to 5 decimals
latI = np.where(hasp, np.round(np.nan_to_num(la) * 1e5), 0).astype(np.int64)
lonI = np.where(hasp, np.round(np.nan_to_num(lo) * 1e5), 0).astype(np.int64)
pkey = np.where(hasp, latI * 100_000_000 + (lonI + 20_000_000), -1)

R_EARTH = 6371009.0


def hav(lat1, lon1, lat2, lon2):
    p1, p2 = np.radians(lat1), np.radians(lat2)
    a = np.sin((p2 - p1) / 2) ** 2 + np.cos(p1) * np.cos(p2) * np.sin(np.radians(lon2 - lon1) / 2) ** 2
    return 2 * R_EARTH * np.arcsin(np.sqrt(np.minimum(1.0, a)))


stations = json.load(open(STATIONS_JSON, encoding='utf-8'))['stations']
dists = np.stack([np.where(hasp, hav(la, lo, s['lat'], s['lon']), np.inf) for s in stations])
nearest = np.argmin(dists, axis=0)
at_station = hasp & (np.min(dists, axis=0) <= 100.0)
street = hasp & ~at_station
del dists

out('# Tables (generated by analyze.py; every share is numerator/denominator)')
out()
out(f"W12 rows: {N:,} Illegal Parking complaints logged 2025-12-01 to 2026-11-30, from {len(files)} files. "
    f"Closed: {int(closed.sum()):,}. With a place: {int(hasp.sum()):,}. With a precinct: {int(hasprec.sum()):,}. "
    f"App descriptors (all eight): {int(all8.sum()):,}.")
out()

TH_MIN = [1, 2, 5, 10, 30, 60]
TH_H = [3, 12, 24]


def speed(mask):
    m = mask & closed
    n, nc = int(mask.sum()), int(m.sum())
    d = dur[m]
    r = {'n': n, 'closed': nc, 'open': n - nc, 'neg': int((d < 0).sum())}
    for t in TH_MIN:
        r[f'u{t}m'] = int((d < 60 * t).sum())
    for h in TH_H:
        r[f'o{h}h'] = int((d >= 3600 * h).sum())
    r['median_min'] = round(float(np.median(d)) / 60, 1) if nc else None
    return r


def speed_row(label, r):
    return [label, f"{r['n']:,}", f"{r['closed']:,}", f"{r['open']:,}", f"{r['neg']:,}"] + \
           [pcs(r[f'u{t}m'], r['closed']) for t in TH_MIN] + [pcs(r[f'o{h}h'], r['closed']) for h in TH_H] + \
           [r['median_min']]


SPEED_HEAD = ['group', 'logged', 'closed', 'open', 'closed before logged'] + [f'% under {t} min' for t in TH_MIN] + \
             [f'% over {h} h' for h in TH_H] + ['median min']

# ---------------------------------------------------------------- S1
out('## S1. Minutes from logging to closing, by descriptor (W12; shares of closed complaints)')
out()
groups = [(DNAME[k], dd == DIDX[k]) for k in DESCS] + [('All eight', all8), ('All Illegal Parking', np.ones(N, bool))]
RES['S1'] = {}
rows = []
for label, m in groups:
    r = speed(m)
    RES['S1'][label] = r
    rows.append(speed_row(label, r))
table(SPEED_HEAD, rows)

# ---------------------------------------------------------------- S2
out('## S2. The same by closing code (all eight)')
out()
RES['S2'] = {}
rows = []
for c in CODES:
    m = all8 & (cc == CIDX[c])
    if not m.any():
        continue
    r = speed(m)
    RES['S2'][c] = r
    rows.append(speed_row(f"{c} {CNAME[c]}", r))
table(SPEED_HEAD, rows)

# ---------------------------------------------------------------- S3
out('## S3. By precinct (all eight; shares of closed complaints)')
out()
RES['S3'] = {}
rows = []
for p in sorted(set(pp[all8].tolist())):
    m = all8 & (pp == p)
    r = speed(m)
    RES['S3'][str(p)] = r
    rows.append([('no precinct' if p < 0 else p), f"{r['n']:,}", f"{r['closed']:,}", pcs(r['u2m'], r['closed']),
                 pcs(r['u5m'], r['closed']), pcs(r['o3h'], r['closed']), r['median_min']])
table(['precinct', 'logged', 'closed', '% under 2 min', '% under 5 min', '% over 3 h', 'median min'], rows)

# ---------------------------------------------------------------- S4
out('## S4. By hour and weekday of logging (all eight)')
out()
hour = ((cr % 86400) // 3600).astype(int)
wday = (((cr // 86400).astype(np.int64) - 1) % 7).astype(int)
RES['S4'] = {'hour': {}, 'weekday': {}}
rows = []
for h in range(24):
    r = speed(all8 & (hour == h))
    RES['S4']['hour'][h] = r
    rows.append([f'{h:02d}:00', f"{r['n']:,}", pcs(r['u5m'], r['closed']), r['median_min']])
table(['hour logged', 'logged', '% under 5 min', 'median min'], rows)
rows = []
for i, wn in enumerate(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']):
    r = speed(all8 & (wday == i))
    RES['S4']['weekday'][wn] = r
    rows.append([wn, f"{r['n']:,}", pcs(r['u5m'], r['closed']), r['median_min']])
table(['weekday logged', 'logged', '% under 5 min', 'median min'], rows)

# ---------------------------------------------------------------- server tables: years
def load_json(pattern):
    data = []
    for path in sorted(glob.glob(os.path.join(RAW, pattern))):
        try:
            j = json.load(open(path, encoding='utf-8'))
        except ValueError:
            continue
        if isinstance(j, list):
            data.append((os.path.basename(path), j))
    return data


BAND_ORDER = ['neg', 'a<1m', 'b1-2m', 'c2-5m', 'd5-10m', 'e10-30m', 'f30-60m', 'g1-3h', 'h3-12h', 'i12-24h', 'j24h+']
UNDER = {1: 2, 2: 3, 5: 4, 10: 5, 30: 6, 60: 7}  # under t min = sum of the first k bands
OVER = {3: 8, 12: 9, 24: 10}  # over h hours = sum of bands from index k
years = load_json('*years*.json')
ycell = defaultdict(lambda: defaultdict(int))  # (year, d) -> band -> n ; plus sums
ysum = defaultdict(lambda: defaultdict(int))
yfiles = []
for name, j in years:
    yfiles.append(name)
    for x in j:
        y, d, b, n = int(x['y']), x['d'], x['b'], int(x['n'])
        ycell[(y, d)][b] += n
        for s in ('cs0', 'ks0', 'neg'):
            ysum[(y, d)][s] += int(x.get(s) or 0)
        ysum[(y, d)]['n'] += n


def ystats(keys):
    band = defaultdict(int)
    sums = defaultdict(int)
    for k in keys:
        for b, n in ycell[k].items():
            band[b] += n
        for s, n in ysum[k].items():
            sums[s] += n
    nc = sum(band[b] for b in BAND_ORDER)
    r = {'n': nc + band['open'], 'closed': nc, 'open': band['open']}
    for t, k in UNDER.items():
        r[f'u{t}m'] = sum(band[b] for b in BAND_ORDER[:k])
    for h, k in OVER.items():
        r[f'o{h}h'] = sum(band[b] for b in BAND_ORDER[k:])
    cum, med = 0, None
    for b in BAND_ORDER:
        cum += band[b]
        if med is None and nc and cum >= nc / 2:
            med = b
    r['median_band'] = med
    r.update({s: sums[s] for s in ('cs0', 'ks0', 'neg')})
    return r


if years:
    out(f"## S5. By year and descriptor, 2020 to 2026-11 (server bands; files: {', '.join(yfiles)})")
    out()
    RES['S5'] = {}
    yrs = sorted({k[0] for k in ycell})
    rows = []
    for dk in DESCS + ['ALL8', 'ALL']:
        for y in yrs:
            keys = [(y, d) for d in (DESCS + ['OT'] if dk == 'ALL' else DESCS if dk == 'ALL8' else [dk])]
            r = ystats(keys)
            RES['S5'][f'{dk}-{y}'] = r
            label = DNAME.get(dk, {'ALL8': 'All eight', 'ALL': 'All Illegal Parking'}.get(dk))
            rows.append([f'{label} {y}', f"{r['n']:,}", f"{r['closed']:,}"] + [pcs(r[f'u{t}m'], r['closed']) for t in TH_MIN]
                        + [pcs(r[f'o{h}h'], r['closed']) for h in TH_H] + [r['median_band']])
    table(['descriptor, year', 'logged', 'closed'] + [f'% under {t} min' for t in TH_MIN] + [f'% over {h} h' for h in TH_H]
          + ['median band'], rows)

# ---------------------------------------------------------------- S6, S7
out('## S6. Closing codes by descriptor (W12; shares of closed complaints)')
out()
RES['S6'] = {}
rows = []
for label, m in groups:
    mc = m & closed
    nc = int(mc.sum())
    cnt = Counter(cc[mc].tolist())
    RES['S6'][label] = {'closed': nc, 'open': int(m.sum()) - nc, **{c: int(cnt.get(CIDX[c], 0)) for c in CODES}}
    rows.append([label, f'{nc:,}'] + [pcs(cnt.get(CIDX[c], 0), nc) for c in CODES])
table(['group', 'closed'] + [f'% {c}' for c in CODES], rows)
out('Codes: ' + '; '.join(f'{c} = {CNAME[c]}' for c in CODES) + '.')
out()

out('## S7. Closing codes by precinct (all eight; shares of closed complaints)')
out()
RES['S7'] = {}
rows = []
for p in sorted(set(pp[all8].tolist())):
    mc = all8 & (pp == p) & closed
    nc = int(mc.sum())
    cnt = Counter(cc[mc].tolist())
    RES['S7'][str(p)] = {'closed': nc, **{c: int(cnt.get(CIDX[c], 0)) for c in ('G1', 'G2', 'N', 'C', 'T')}}
    rows.append([('no precinct' if p < 0 else p), f'{nc:,}'] + [pcs(cnt.get(CIDX[c], 0), nc) for c in ('G1', 'G2', 'N', 'C', 'T')])
table(['precinct', 'closed', '% G1', '% G2', '% N', '% C', '% T'], rows)

# ---------------------------------------------------------------- S8, S9 (texts)
texts = load_json('*texts*.json')
if texts:
    by_year = defaultdict(Counter)
    first_last = {}
    tfiles = []
    for name, j in texts:
        tfiles.append(name)
        for x in j:
            m, t, n = x['m'][:7], x.get('t') or '', int(x['n'])
            y = int(m[:4])
            by_year[y][code_of(t)] += n
            short = (t[:80] if t else '(no text)')
            fl = first_last.setdefault(short, [m, m, 0, code_of(t)])
            fl[0], fl[1], fl[2] = min(fl[0], m), max(fl[1], m), fl[2] + n
    out(f"## S8. Closing codes by year, 2020 to 2026-11 (all Illegal Parking, all statuses; files: {', '.join(tfiles)})")
    out()
    RES['S8'] = {'by_year': {}, 'texts': {}}
    rows = []
    for y in sorted(by_year):
        tot = sum(by_year[y].values())
        RES['S8']['by_year'][y] = dict(by_year[y], total=tot)
        rows.append([y, f'{tot:,}'] + [pcs(by_year[y].get(c, 0), tot) for c in CODES])
    table(['year', 'logged'] + [f'% {c}' for c in CODES], rows)
    out('Each distinct closing text (first 80 characters), its code, first and last month of logging, and count:')
    out()
    rows = []
    for short, (f0, f1, n, c) in sorted(first_last.items(), key=lambda kv: (-kv[1][2])):
        RES['S8']['texts'][short] = {'first': f0, 'last': f1, 'n': n, 'code': c}
        rows.append([short.replace('|', '/'), c, f0, f1, f'{n:,}'])
    table(['text (first 80 characters)', 'code', 'first month', 'last month', 'complaints'], rows)

    out('## S9. The two "gone" texts apart: G1 against G2')
    out()
    rows = []
    for y in sorted(by_year):
        g1, g2 = by_year[y].get('G1', 0), by_year[y].get('G2', 0)
        rows.append([y, f'{g1:,}', f'{g2:,}', pcs(g1, g1 + g2)])
    table(['year (server)', 'G1', 'G2', '% G1 of the two'], rows)
rows = []
RES['S9'] = {}
for label, m in groups:
    g1 = int((m & (cc == CIDX['G1'])).sum())
    g2 = int((m & (cc == CIDX['G2'])).sum())
    RES['S9'][label] = {'G1': g1, 'G2': g2}
    rows.append([label, f'{g1:,}', f'{g2:,}', pcs(g1, g1 + g2)])
table(['descriptor (W12 rows)', 'G1', 'G2', '% G1 of the two'], rows)

# ---------------------------------------------------------------- S10 to S12 (where)
out('## S10. Station houses (100 m of the seven listed) against the street (all eight)')
out()
RES['S10'] = {}
rows = []
for label, m in [('at a listed station house', all8 & at_station), ('street', all8 & street), ('no place', all8 & ~hasp)]:
    mc = m & closed
    nc = int(mc.sum())
    d = dur[mc]
    ctr = int(np.isin(cc[mc], CONTRA).sum())
    tk = int((cc[mc] == CIDX['T']).sum())
    RES['S10'][label] = {'n': int(m.sum()), 'closed': nc, 'u2m': int((d < 120).sum()), 'u5m': int((d < 300).sum()),
                         'contra': ctr, 'ticketed': tk}
    rows.append([label, f'{int(m.sum()):,}', f'{nc:,}', pc(int((d < 120).sum()), nc), pc(int((d < 300).sum()), nc),
                 pc(ctr, nc), pc(tk, nc)])
table(['zone', 'logged', 'closed', 'under 2 min', 'under 5 min', 'contradicted label', 'ticketed'], rows)
rows = []
for i, s in enumerate(stations):
    m = all8 & at_station & (nearest == i)
    mc = m & closed
    nc = int(mc.sum())
    u5 = int((dur[mc] < 300).sum())
    RES['S10'][s['precinct']] = {'n': int(m.sum()), 'closed': nc, 'u5m': u5}
    rows.append([s['precinct'], f'{int(m.sum()):,}', pc(u5, nc)])
table(['station house', 'logged within 100 m', 'under 5 min'], rows)

out('## S11. At most how much a fuller station-house list could change the street figure')
out()
pk8 = pkey[all8 & hasp]
uniq, counts = np.unique(pk8, return_counts=True)
order = np.argsort(-counts, kind='stable')
top77 = uniq[order[:77]]
drop = np.isin(pkey, top77)
sb = all8 & street & closed
sa = sb & ~drop
b5, bn = int((dur[sb] < 300).sum()), int(sb.sum())
a5, an = int((dur[sa] < 300).sum()), int(sa.sum())
RES['S11'] = {'before': [b5, bn], 'after': [a5, an], 'top77_complaints': int(counts[order[:77]].sum())}
table(['street complaints (all eight)', 'under 5 min'],
      [['as the app counts them (seven station houses left out)', pc(b5, bn)],
       [f"also leaving out the 77 places with the most complaints ({int(counts[order[:77]].sum()):,} complaints)", pc(a5, an)]])

out('## S12. Places that recur (all eight, complaints with a place; no place is named)')
out()
RES['S12'] = {}
rows = []
tot_p = int(counts.sum())
cnt_of = dict(zip(uniq.tolist(), counts.tolist()))
for t in (10, 50, 100, 500):
    sel = uniq[counts >= t]
    m = all8 & hasp & np.isin(pkey, sel)
    mc, me = m & closed, all8 & hasp & ~np.isin(pkey, sel) & closed
    u_in, n_in = int((dur[mc] < 300).sum()), int(mc.sum())
    u_out, n_out = int((dur[me] < 300).sum()), int(me.sum())
    RES['S12'][t] = {'places': int(len(sel)), 'complaints': int(m.sum()), 'of': tot_p, 'u5_in': [u_in, n_in], 'u5_out': [u_out, n_out]}
    rows.append([f'{t}+', f'{len(sel):,}', pc(int(m.sum()), tot_p), pc(u_in, n_in), pc(u_out, n_out)])
table(['complaints at the place in W12', 'places', 'complaints at them', 'under 5 min there', 'under 5 min elsewhere'], rows)
out(f"Places with any complaint: {len(uniq):,}.")
out()

# ---------------------------------------------------------------- S13 (4a)
out('## S13 (4a). Visit-text closings entered less than T minutes after logging, with a place, away from the listed station houses')
out()
base = visit & closed & street
RES['S13'] = {}
rows = []
for label, m in groups:
    den = int((base & m).sum())
    nums = [int((base & m & (dur < 60 * t)).sum()) for t in (1, 2, 5)]
    RES['S13'][label] = {'den': den, 'T1': nums[0], 'T2': nums[1], 'T5': nums[2]}
    rows.append([label] + [pc(x, den) for x in nums])
table(['group', 'T = 1 min', 'T = 2 min', 'T = 5 min'], rows)
fast = {t: base & all8 & (dur < 60 * t) for t in (1, 2, 5)}
pc5 = Counter(pp[fast[5]].tolist())
rows = []
RES['S13']['precincts'] = {}
for p, n5 in pc5.most_common(15):
    den = int((base & all8 & (pp == p)).sum())
    n1, n2 = int((fast[1] & (pp == p)).sum()), int((fast[2] & (pp == p)).sum())
    RES['S13']['precincts'][str(p)] = {'den': den, 'T1': n1, 'T2': n2, 'T5': n5}
    rows.append([('no precinct' if p < 0 else p), pc(n1, den), pc(n2, den), pc(n5, den)])
table(['precinct (15 with most at T = 5)', 'T = 1', 'T = 2', 'T = 5'], rows)
anyp = {t: len({p for p in pp[fast[t]].tolist() if p >= 0}) for t in (1, 2, 5)}
RES['S13']['precincts_with_any'] = anyp
out(f"Precincts with at least one such closing: T = 1: {anyp[1]}, T = 2: {anyp[2]}, T = 5: {anyp[5]} "
    f"(of {len({p for p in pp[all8].tolist() if p >= 0})} precincts with complaints).")
out()

# ---------------------------------------------------------------- S14 (4b) batches
fast4a = {t: visit & closed & street & (dur < 60 * t) for t in (2, 5)}


def batches(tcol, pop, mode='greedy'):
    """-> list of (member index array) per batch, over precincts, on time column tcol."""
    res = []
    idx_all = np.nonzero(pop)[0]
    by_p = defaultdict(list)
    for i in idx_all.tolist():
        by_p[int(pp[i])].append(i)
    for p, idxs in by_p.items():
        idxs = np.array(idxs)
        t = tcol[idxs]
        o = np.argsort(t, kind='stable')
        idxs, t = idxs[o], t[o]
        if mode == 'minute':
            mins = np.floor(t / 60)
            starts = np.r_[0, np.nonzero(np.diff(mins))[0] + 1, len(t)]
            for a, b in zip(starts[:-1], starts[1:]):
                res.append(idxs[a:b])
        elif mode == 'second':
            starts = np.r_[0, np.nonzero(np.diff(t))[0] + 1, len(t)]
            for a, b in zip(starts[:-1], starts[1:]):
                res.append(idxs[a:b])
        else:
            i, n = 0, len(t)
            tl = t.tolist()
            while i < n:
                j = bisect.bisect_right(tl, tl[i] + 60.0, i)
                res.append(idxs[i:j])
                i = j
    return res


def spread(members):
    pk = pkey[members]
    ok = pk >= 0
    if ok.sum() < 2:
        return 0.0
    u, first = np.unique(pk[ok], return_index=True)
    sel = members[ok][first]
    if len(sel) > 200:
        sel = sel[:200]
    a, b = la[sel], lo[sel]
    best = 0.0
    for i in range(len(sel) - 1):
        best = max(best, float(np.max(hav(a[i], b[i], a[i + 1:], b[i + 1:]))))
    return best


def nplaces(members):
    pk = pkey[members]
    return len(set(pk[pk >= 0].tolist()))


def batch_table(bs, pop_n, label, with_spread=True):
    rows, r = [], {}
    info = [(m, nplaces(m)) for m in bs if len(m) >= 3]
    for k in (3, 5, 10):
        sel = [m for m, npl in info if npl >= k]
        comp = sum(len(m) for m in sel)
        precs = len({int(pp[m[0]]) for m in sel})
        strong5 = sum(1 for m in sel if fast4a[5][m].any())
        strong2 = sum(1 for m in sel if fast4a[2][m].any())
        sp = [spread(m) for m in sel] if with_spread else []
        med = round(float(np.median(sp))) if sp else None
        km1 = sum(1 for x in sp if x >= 1000)
        km3 = sum(1 for x in sp if x >= 3000)
        r[k] = {'batches': len(sel), 'complaints': comp, 'of': pop_n, 'precincts': precs, 'strong_T5': strong5,
                'strong_T2': strong2, 'spread_median_m': med, 'spread_1km': km1, 'spread_3km': km3}
        rows.append([f'{label}, k = {k}', f'{len(sel):,}', pc(comp, pop_n), precs,
                     (f'{med:,} m' if med is not None else '-') if with_spread else '-',
                     pc(km1, len(sel)) if with_spread else '-', pc(km3, len(sel)) if with_spread else '-',
                     pc(strong5, len(sel)), pc(strong2, len(sel))])
    return rows, r


out('## S14 (4b). Batch closings: visit-text closings in one precinct entered within the same 60 seconds at k or more places')
out()
pop = visit & closed & hasprec
pop_n = int(pop.sum())
RES['S14'] = {'population': pop_n}
HEAD14 = ['window, k', 'batches', 'complaints in them (share of visit-text closings with a precinct)', 'precincts',
          'median spread', 'spread >= 1 km', 'spread >= 3 km', 'strong (a member under 5 min)', 'strong (a member under 2 min)']
greedy_b = batches(cl, pop)
in_b3 = np.zeros(N, bool)
for m in greedy_b:
    if len(m) >= 3 and nplaces(m) >= 3:
        in_b3[m] = True
rows, RES['S14']['greedy'] = batch_table(greedy_b, pop_n, '60 s from the first closing')
r2, RES['S14']['minute'] = batch_table(batches(cl, pop, 'minute'), pop_n, 'same calendar minute', with_spread=False)
popu = pop & ~np.isnan(up)
r3, RES['S14']['updated'] = batch_table(batches(up, popu), int(popu.sum()), '60 s, on resolution_action_updated_date', with_spread=False)
table(HEAD14, rows + r2 + r3)
same_sec = batches(cl, pop, 'second')
ss = {}
for k in (2, 3):
    sel = [m for m in same_sec if len(m) >= k and nplaces(m) >= k]
    ss[k] = {'groups': len(sel), 'complaints': sum(len(m) for m in sel)}
RES['S14']['same_second'] = ss
table(['identical closing second, one precinct', 'groups', 'complaints in them'],
      [[f'{k}+ places', f"{ss[k]['groups']:,}", f"{ss[k]['complaints']:,}"] for k in (2, 3)])

# ---------------------------------------------------------------- S15 (4c)
out('## S15 (4c). Closings before logging, and times stamped on the exact minute')
out()
cs0 = int(((cl % 60) == 0)[closed].sum())
ks0 = int(((cr % 60) == 0).sum())
negn = int((dur[closed] < 0).sum())
RES['S15'] = {'W12': {'closed': int(closed.sum()), 'closed_sec0': cs0, 'logged': N, 'logged_sec0': ks0, 'neg': negn}}
rows = [['W12 rows', f'{negn:,}', pc(cs0, int(closed.sum())), pc(ks0, N)]]
if years:
    RES['S15']['years'] = {}
    for y in sorted({k[0] for k in ycell}):
        r = ystats([(y, d) for d in DESCS + ['OT']])
        RES['S15']['years'][y] = {k: r[k] for k in ('n', 'closed', 'cs0', 'ks0', 'neg')}
        rows.append([f'{y} (server)', f"{r['neg']:,}", pc(r['cs0'], r['closed']), pc(r['ks0'], r['n'])])
table(['period (all Illegal Parking)', 'closed before logged', 'closing on :00 seconds', 'logging on :00 seconds'], rows)
rows = []
cnt_c = Counter(pp[closed & hasprec].tolist())
shares = []
for p, n in cnt_c.items():
    if n >= 1000:
        z = int((((cl % 60) == 0) & closed & (pp == p)).sum())
        shares.append((z / n, p, z, n))
shares.sort(reverse=True)
RES['S15']['precincts_top10'] = {str(p): [z, n] for _, p, z, n in shares[:10]}
table(['precinct (10 highest of those with 1,000+ closings)', 'closings on :00 seconds'],
      [[p, pc(z, n)] for _, p, z, n in shares[:10]])
out(f"Precincts with 1,000+ closings: {len(shares)}; lowest share among them: "
    f"{pc(shares[-1][2], shares[-1][3]) if shares else '-'} (precinct {shares[-1][1] if shares else '-'}).")
out()

# ---------------------------------------------------------------- S16 (4d)
out('## S16 (4d). The same place closed as "gone or no action" again and again (all eight; no place is named)')
out()
gm = all8 & hasp & closed & np.isin(cc, GONE)
byplace = defaultdict(list)
for i in np.nonzero(gm)[0].tolist():
    byplace[int(pkey[i])].append(i)
RES['S16'] = {}
rows = []
for m_, D in ((3, 7), (5, 7), (10, 30)):
    places, comps, precs = 0, 0, Counter()
    for pk_, idxs in byplace.items():
        if len(idxs) < m_:
            continue
        t = np.sort(cr[idxs])
        if np.any(t[m_ - 1:] - t[:len(t) - m_ + 1] <= D * 86400):
            places += 1
            comps += len(idxs)
            precs[Counter(pp[idxs].tolist()).most_common(1)[0][0]] += 1
    RES['S16'][f'{m_}in{D}d'] = {'places': places, 'complaints': comps, 'precincts': dict(precs.most_common(10))}
    rows.append([f'{m_}+ within {D} days', f'{places:,}', f'{comps:,}',
                 ', '.join(f'{p}: {n}' for p, n in precs.most_common(10))])
table(['rule', 'places', 'their gone-or-no-action closings (W12)', 'precincts with most such places (precinct: places)'], rows)
out(f"Gone-or-no-action closings with a place (all eight): {int(gm.sum()):,}, at {len(byplace):,} places.")
out()

# ---------------------------------------------------------------- S17 (4e)
out('## S17 (4e). After a contradicted closing, another complaint at the same place soon after (all eight)')
out()
allp = hasp
order_c = np.lexsort((cr, pkey))
pk_sorted, cr_sorted = pkey[order_c], cr[order_c]
ctr_m = all8 & hasp & closed & np.isin(cc, CONTRA)
HITS = {X: np.zeros(N, bool) for X in (3600, 10800, 86400)}
for i in np.nonzero(ctr_m)[0].tolist():
    p_ = pkey[i]
    lo_i = np.searchsorted(pk_sorted, p_, 'left')
    hi_i = np.searchsorted(pk_sorted, p_, 'right')
    ts_ = cr_sorted[lo_i:hi_i]
    a = np.searchsorted(ts_, cl[i], 'right')
    for X in (3600, 10800, 86400):
        n_ = np.searchsorted(ts_, cl[i] + X, 'right') - a
        if cl[i] < cr[i] <= cl[i] + X:
            n_ -= 1  # itself, when closed before it was logged
        if n_ > 0:
            HITS[X][i] = True
RES['S17'] = {}
rows = []
for label, m in groups:
    sel = np.nonzero(ctr_m & m)[0]
    if not len(sel):
        continue
    res_k = {X: int(HITS[X][sel].sum()) for X in HITS}
    RES['S17'][label] = {'den': int(len(sel)), 'h1': res_k[3600], 'h3': res_k[10800], 'h24': res_k[86400]}
    rows.append([label, f'{len(sel):,}', pc(res_k[3600], len(sel)), pc(res_k[10800], len(sel)), pc(res_k[86400], len(sel))])
table(['descriptor of the closed complaint', 'contradicted closings with a place', 'new complaint there within 60 min',
       'within 3 h', 'within 24 h'], rows)

# ---------------------------------------------------------------- S18 (Q5)
out('## S18 (Q5). What a rider can catch: contradicted-label closings, how soon after logging')
out()
RES['S18'] = {}
rows = []
for label, m in groups[:-1]:
    mc = m & closed & np.isin(cc, CONTRA)
    d = dur[mc]
    nc = int(mc.sum())
    if not nc:
        continue
    w = {x: int((d < 60 * x).sum()) for x in (10, 30, 60, 180)}
    q = {p: round(float(np.percentile(d, p, method='inverted_cdf')) / 60, 1) for p in (25, 50, 75, 90)}
    RES['S18'][label] = {'den': nc, **{f'w{x}': v for x, v in w.items()}, **{f'p{p}': v for p, v in q.items()}}
    rows.append([label, f'{nc:,}'] + [pc(w[x], nc) for x in (10, 30, 60, 180)] + [q[p] for p in (25, 50, 75, 90)])
table(['descriptor', 'contradicted closings', 'within 10 min', 'within 30 min', 'within 60 min', 'within 3 h',
       'p25 min', 'p50 min', 'p75 min', 'p90 min'], rows)

# ---------------------------------------------------------------- S19 (app: same minute)
out('## S19. Base rate for the app\'s "entered within 60 seconds of N others in the precinct" sentence')
out()
allc = closed & hasprec
t_by_p = {}
for p in set(pp[allc].tolist()):
    t_by_p[p] = np.sort(cl[allc & (pp == p)])
sel = np.nonzero(all8 & closed & hasprec & np.isin(cc, CONTRA))[0]
bins = Counter()
for i in sel.tolist():
    t = t_by_p[int(pp[i])]
    n_ = int(np.searchsorted(t, cl[i] + 60, 'right') - np.searchsorted(t, cl[i] - 60, 'left')) - 1
    bins['0' if n_ == 0 else '1' if n_ == 1 else '2-3' if n_ <= 3 else '4+'] += 1
RES['S19'] = {'den': int(len(sel)), **bins}
table(['others within +-60 s in the precinct', 'contradicted closings (all eight)'],
      [[b, pc(bins.get(b, 0), len(sel))] for b in ('0', '1', '2-3', '4+')])

# ---------------------------------------------------------------- S20 (app: match ambiguity)
out('## S20. How often the app\'s time-and-place search would find more than the rider\'s own complaint')
out()
CELL_LAT, CELL_LON = 150 / 111320.0, 150 / 84400.0
cells = defaultdict(list)
idx_p = np.nonzero(hasp)[0]
cx = np.floor(la[idx_p] / CELL_LAT).astype(np.int64)
cy = np.floor(lo[idx_p] / CELL_LON).astype(np.int64)
for i, a, b in zip(idx_p.tolist(), cx.tolist(), cy.tolist()):
    cells[(a, b)].append(i)
cell_arr = {}
for kk, v in cells.items():
    v = np.array(v)
    o = np.argsort(cr[v], kind='stable')
    cell_arr[kk] = (v[o], cr[v][o])
del cells
stand = np.nonzero(all8 & hasp & (key % 100 == 0))[0]
b150, b60 = Counter(), Counter()
for i in stand.tolist():
    a, b = int(math.floor(la[i] / CELL_LAT)), int(math.floor(lo[i] / CELL_LON))
    n150 = n60 = 0
    for da in (-1, 0, 1):
        for db in (-1, 0, 1):
            c = cell_arr.get((a + da, b + db))
            if c is None:
                continue
            ids, tt = c
            lo_i, hi_i = np.searchsorted(tt, cr[i] - 900, 'left'), np.searchsorted(tt, cr[i] + 21600, 'right')
            if hi_i <= lo_i:
                continue
            cand = ids[lo_i:hi_i]
            cand = cand[cand != i]
            if not len(cand):
                continue
            dist = hav(la[i], lo[i], la[cand], lo[cand])
            n150 += int((dist <= 150).sum())
            n60 += int(((dist <= 60) & (cr[cand] <= cr[i] + 1800)).sum())
    b150['0' if n150 == 0 else '1' if n150 == 1 else '2-4' if n150 <= 4 else '5+'] += 1
    b60['0' if n60 == 0 else '1' if n60 == 1 else '2-4' if n60 <= 4 else '5+'] += 1
RES['S20'] = {'den': int(len(stand)), 'r150': dict(b150), 'r60': dict(b60)}
table(['other Illegal Parking complaints found', 'within 150 m, 15 min before to 6 h after', 'within 60 m, 15 min before to 30 min after'],
      [[b, pc(b150.get(b, 0), len(stand)), pc(b60.get(b, 0), len(stand))] for b in ('0', '1', '2-4', '5+')])
out(f"Stand-ins: {len(stand):,} complaints of the app descriptors with a place and a unique_key divisible by 100.")
out()

# ---------------------------------------------------------------- S23 (Reading 2: by month)
out('## S23 (Reading 2). By month of logging, all eight')
out()
days = (cr // 86400).astype(np.int64)
mon_of_day = {dd_: date.fromordinal(int(dd_)).strftime('%Y-%m') for dd_ in np.unique(days).tolist()}
month = np.array([mon_of_day[x] for x in days.tolist()])
RES['S23'] = {}
rows = []
sec0 = (cl % 60) == 0
for mo in sorted(set(month.tolist())):
    m = month == mo
    m8 = m & all8
    mc = m8 & closed
    nc = int(mc.sum())
    den4 = int((base & m8).sum())
    f2, f5 = int((base & m8 & (dur < 120)).sum()), int((base & m8 & (dur < 300)).sum())
    allc_m = m & closed
    z = int((sec0 & allc_m).sum())
    popm = pop & m8
    b3 = int((in_b3 & popm).sum())
    cnt = Counter(cc[mc].tolist())
    RES['S23'][mo] = {'n': int(m8.sum()), 'closed': nc, '4a_den': den4, 'T2': f2, 'T5': f5, 'sec0': [z, int(allc_m.sum())],
                      'b3': [b3, int(popm.sum())], **{c: int(cnt.get(CIDX[c], 0)) for c in ('G1', 'G2', 'N', 'C', 'T')}}
    rows.append([mo, f'{int(m8.sum()):,}', f'{nc:,}', pcs(f2, den4), pcs(f5, den4), pcs(z, int(allc_m.sum())),
                 pcs(b3, int(popm.sum()))] + [pcs(cnt.get(CIDX[c], 0), nc) for c in ('G1', 'G2', 'N', 'C', 'T')])
table(['month logged', 'logged', 'closed', '% 4a T=2', '% 4a T=5', '% closings on :00 (all IP)', '% in a k=3 batch',
       '% G1', '% G2', '% N', '% C', '% T'], rows)

# ---------------------------------------------------------------- S21, S22 (prior art)
doi = load_json('*doi*.json')
if doi:
    name, j = doi[-1]
    g = {x['g']: {k: int(v) for k, v in x.items() if k != 'g'} for x in j}
    allg = {k: sum(g[x][k] for x in g) for k in g[next(iter(g))]}
    RES['S21'] = {'file': name, 'PP': g.get('PP'), 'ALL': allg}
    out(f'## S21. DOI 2024 Tables 12 and 13 on 2020-01-01 to 2022-08-30 (file {name}; shares of closed complaints)')
    out()
    rows = []
    for label, r, doi_c in (('Illegal Parking, all', allg, (2.1, 5.6, 15.3)), ('Parking Permit Improper Use', g.get('PP'), (2.5, 5.8, 14.0))):
        if not r:
            continue
        nc = r['nc']
        for rd, (a, b, c) in (('<= N:00', (r['le5'], r['le10'], r['le20'])), ('whole minutes <= N', (r['lt6'], r['lt11'], r['lt21']))):
            cum = [100 * x / nc for x in (a, b, c)]
            band = [cum[0], cum[1] - cum[0], cum[2] - cum[1]]
            dcum = sum(abs(x - y) for x, y in zip(cum, doi_c))
            dband = sum(abs(x - y) for x, y in zip(band, doi_c))
            rows.append([label, rd, f"{r['n']:,} / {nc:,}", ' / '.join(f'{x:.1f}' for x in cum), ' / '.join(f'{x:.1f}' for x in band),
                         ' / '.join(f'{x:.1f}' for x in doi_c), f'{dcum:.1f}', f'{dband:.1f}'])
    table(['complaints', '"or less" read as', 'logged / closed', 'cumulative 5 / 10 / 20 (%)', 'bands 0-5 / 5-10 / 10-20 (%)',
           "DOI's rows (%)", 'distance, cumulative', 'distance, bands'], rows)
if years:
    out('## S22. Blocked Bike Lane closed in under 5 minutes, by year (from S5)')
    out()
    rows = []
    for y in sorted({k[0] for k in ycell}):
        r = RES['S5'].get(f'BL-{y}')
        rows.append([y, pc(r['u5m'], r['closed'])])
    table(['year', 'Blocked Bike Lane under 5 min'], rows)

open(os.path.join(OUT, 'tables.md'), 'w', encoding='utf-8', newline='\n').write('\n'.join(LINES) + '\n')
json.dump(RES, open(os.path.join(OUT, 'results.json'), 'w', encoding='utf-8'), indent=1, default=str)
print(f'wrote {len(LINES)} lines to out/tables.md; rows {N}')
