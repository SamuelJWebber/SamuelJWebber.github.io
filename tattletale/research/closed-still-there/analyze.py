"""The closures study's numbers (STUDY-SPEC.md and its Readings), from the raw files soda.py wrote.

usage: python analyze.py WORKDIR STATIONS_JSON
Reads WORKDIR/raw/*rows-after-*.csv (W12 rows), *years*.json, *texts*.json, *doi*.json. Writes WORKDIR/out/tables.md
(every table, each with the rows it rests on) and WORKDIR/out/results.json. Prints nothing a table does not hold.
Counts only: no address, no row is written out.

Changed 2026-12-15 before it was run on any real row (each change is listed in STUDY-SPEC.md, Reading 3, or is a
repair that changes no rule): the tables the city's server counts (S5, S8, S9 by year, S15 by year, S21, S22) are
computed first and do not need the rows; with no rows file the row tables are left out and said to be missing.
selftest.py runs this file on hand-made rows.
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
    return (f"{v:.2f}" if v < 1 else f"{v:.1f}") + f" ({num:,})"


SECT, RES, CUR = defaultdict(list), {}, ['S0']
ORDER = ['S0'] + [f'S{i}' for i in range(1, 24)] + ['CHK']
_T = ('*Shows:* the time between the logging time and the closing time the city publishes for a complaint. *Cannot show:* '
      'whether or when an officer came: the closing time is when a result was entered.')
_W = ('*Shows:* which of the city\'s closing texts was attached to the complaint. *Cannot show:* what happened at the place.')
NOTES = {
    'S1': _T, 'S2': _T, 'S3': _T, 'S4': _T,
    'S5': _T + ' Counted by the city\'s server; 2026 is January to November.',
    'S6': _W, 'S7': _W, 'S8': _W + ' Counted by the city\'s server from each exact text; the codes are given by this study.',
    'S9': _W,
    'S10': '*Shows:* how complaints placed within 100 m of the seven listed station houses differ from the rest. *Cannot show:* '
           'anything about the other station houses: only seven are listed.',
    'S11': '*Shows:* an upper bound on what a fuller station-house list could change, as if every one of the 77 busiest places '
           'were a station house. *Cannot show:* an estimate: most of those places are not station houses.',
    'S12': '*Shows:* how much of the complaints come from places that recur. *Cannot show:* who filed them; one person may file '
           'many times.',
    'S13': '*Shows:* the time from logging to closing is an upper bound on the time between 311 logging the complaint and someone '
           'entering that police responded; under 2 minutes leaves no time to travel. *Cannot show:* that nobody came; an officer '
           'already standing at the spot, or a complaint logged late by 311, would also give it.',
    'S14': '*Shows:* the closing time is when results were entered, not when places were visited; a strong batch shows one result '
           'entered minutes after logging together with results for places far away. *Cannot show:* that the other places were '
           'not visited earlier; results typed in together after real visits look the same.',
    'S15': '*Shows:* whether the closing time is typed or rounded by hand, or set by a machine (near 1 in 60, 1.67%, if a machine '
           'stamps it). *Cannot show:* who entered it.',
    'S16': '*Shows:* a place closed with these texts again and again. *Cannot show:* that it was the same car, or that each '
           'complaint was a new one (one person may file repeatedly).',
    'S17': '*Shows:* how often the city\'s own data holds "closed, and someone complained there again soon after". *Cannot show:* '
           'that it was the same car. Complaints logged after 2026-11-30 are not in the rows, so closings at the end of the '
           'window are undercounted.',
    'S18': '*Shows:* how soon after logging these closings were entered, that is how often a person still nearby could be at the '
           'spot after the closing. *Cannot show:* whether the car was still there.',
    'S19': '*Shows:* how common it is for a precinct to enter other closings within 60 seconds of one of these. *Cannot show:* '
           'where or by whom they were entered.',
    'S20': '*Shows:* how often a search by time and place would meet more than one complaint, with the city\'s point standing in '
           'for a phone\'s position. *Cannot show:* the ambiguity a real phone meets, which is larger: a lower bound.',
    'S21': '*Shows:* which reading of the report\'s three rows is nearer this table\'s counts. *Cannot show:* the report\'s own '
           'numbers: its window began 2019-06-16, which this table does not hold.',
    'S22': '*Shows:* the share by calendar year in this table. *Cannot show:* a like-for-like check: the 2021 article ran to '
           '2021-09-27 and chose its own categories.',
    'S23': '*Shows:* whether these measures moved during the year. *Cannot show:* why; the dispatch system\'s launch date is not '
           'published.',
}
TH_MIN = [1, 2, 5, 10, 30, 60]
TH_H = [3, 12, 24]


def sec(name):
    CUR[0] = name


def out(s=''):
    SECT[CUR[0]].append(s)


def peak_mb():
    """The most memory this run held at once, in MB (Windows working set, or the Unix figure); None if unknown."""
    try:
        import ctypes
        from ctypes import wintypes

        class PMC(ctypes.Structure):
            _fields_ = [('cb', wintypes.DWORD), ('faults', wintypes.DWORD)] + [(n, ctypes.c_size_t) for n in (
                'peak_wset', 'wset', 'qpp', 'qp', 'qpnp', 'qnp', 'pagefile', 'peak_pagefile')]
        k32, psapi = ctypes.WinDLL('kernel32'), ctypes.WinDLL('psapi')
        k32.GetCurrentProcess.restype = wintypes.HANDLE
        psapi.GetProcessMemoryInfo.argtypes = [wintypes.HANDLE, ctypes.POINTER(PMC), wintypes.DWORD]
        pmc = PMC()
        pmc.cb = ctypes.sizeof(PMC)
        if psapi.GetProcessMemoryInfo(k32.GetCurrentProcess(), ctypes.byref(pmc), pmc.cb):
            return round(pmc.peak_wset / 1e6)
    except Exception:
        pass
    try:
        import resource
        return round(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1e3)
    except Exception:
        return None


def finish(n_rows):
    lines = []
    for k in ORDER:
        sl = list(SECT.get(k, []))
        if sl and k in NOTES and sl[0].startswith('## '):
            sl[1:1] = ['', NOTES[k]]
        lines += sl
    missing = [k for k in ORDER[1:-1] if not SECT.get(k)]
    if missing:
        lines += ['Tables not computed in this run: ' + ', '.join(missing) + '.', '']
    RES['not_computed'] = missing
    open(os.path.join(OUT, 'tables.md'), 'w', encoding='utf-8', newline='\n').write('\n'.join(lines) + '\n')
    json.dump(RES, open(os.path.join(OUT, 'results.json'), 'w', encoding='utf-8', newline='\n'), indent=1, default=str)
    print(f'wrote {len(lines)} lines to out/tables.md; rows {n_rows}; not computed: {missing}; peak memory {peak_mb()} MB')


def table(head, rows):
    out('| ' + ' | '.join(head) + ' |')
    out('|' + '|'.join('---' if i == 0 else '--:' for i in range(len(head))) + '|')
    for r in rows:
        out('| ' + ' | '.join(str(x) for x in r) + ' |')
    out()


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
    if len(j) >= 5000:
        sys.exit(f'{name} holds {len(j)} groups: cut at the request limit')
    for x in j:
        y, d, b, n = int(x['y']), x['d'], x['b'], int(x['n'])
        if b in ycell[(y, d)]:
            sys.exit(f'{name}: year {y}, {d}, band {b} is in two files; keep one years file per year')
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
    sec('S5')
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


S15_HEAD = ['period (all Illegal Parking)', 'closed before logged', 'closing on :00 seconds', 'logging on :00 seconds']
S15_YEAR_ROWS = []
if years:
    RES['S15'] = {'years': {}}
    for y in sorted({k[0] for k in ycell}):
        r = ystats([(y, d) for d in DESCS + ['OT']])
        RES['S15']['years'][y] = {k: r[k] for k in ('n', 'closed', 'cs0', 'ks0', 'neg')}
        S15_YEAR_ROWS.append([f'{y} (server)', f"{r['neg']:,}", pc(r['cs0'], r['closed']), pc(r['ks0'], r['n'])])

# ---------------------------------------------------------------- S8, S9 (texts)
texts = load_json('*texts*.json')
if texts:
    by_year = defaultdict(Counter)
    by_month = defaultdict(Counter)
    first_last = {}
    tfiles = []
    seen_mt = set()
    for name, j in texts:
        tfiles.append(name)
        if len(j) >= 5000:
            sys.exit(f'{name} holds {len(j)} groups: cut at the request limit')
        for x in j:
            m, t, n = x['m'][:7], x.get('t') or '', int(x['n'])
            if (m, t) in seen_mt:
                sys.exit(f'{name}: month {m} and one text are in two files; keep one texts file per year')
            seen_mt.add((m, t))
            y = int(m[:4])
            by_year[y][code_of(t)] += n
            by_month[m][code_of(t)] += n
            fl = first_last.setdefault(t, [m, m, 0, code_of(t)])  # keyed by the whole text, shown by 80 characters
            fl[0], fl[1], fl[2] = min(fl[0], m), max(fl[1], m), fl[2] + n
    sec('S8')
    out(f"## S8. Closing codes by year, 2020 to 2026-11 (all Illegal Parking, all statuses; files: {', '.join(tfiles)})")
    out()
    RES['S8'] = {'by_year': {}, 'texts': {}}
    rows = []
    for y in sorted(by_year):
        tot = sum(by_year[y].values())
        RES['S8']['by_year'][y] = dict(by_year[y], total=tot)
        rows.append([y, f'{tot:,}'] + [pcs(by_year[y].get(c, 0), tot) for c in CODES])
    table(['year', 'logged'] + [f'% {c}' for c in CODES], rows)
    RES['S8']['by_month'] = {m: dict(c) for m, c in sorted(by_month.items())}
    out('Each distinct closing text (first 80 characters, and its length), its code, first and last month of logging, '
        'and count:')
    out()
    rows = []
    for t, (f0, f1, n, c) in sorted(first_last.items(), key=lambda kv: (-kv[1][2], kv[0])):
        RES['S8']['texts'][t or '(no text)'] = {'first': f0, 'last': f1, 'n': n, 'code': c}
        rows.append([(t[:80] if t else '(no text)').replace('|', '/'), len(t), c, f0, f1, f'{n:,}'])
    table(['text (first 80 characters)', 'characters', 'code', 'first month', 'last month', 'complaints'], rows)

    sec('S9')

    out('## S9. G1 against G2')
    out()
    rows = []
    for y in sorted(by_year):
        g1, g2 = by_year[y].get('G1', 0), by_year[y].get('G2', 0)
        rows.append([y, f'{g1:,}', f'{g2:,}', pcs(g1, g1 + g2)])
    table(['year (server)', 'G1', 'G2', '% G1 of the two'], rows)
# ---------------------------------------------------------------- S21, S22 (prior art)
doi = load_json('*doi*.json')
if doi:
    name, j = doi[-1]
    g = {x['g']: {k: int(v) for k, v in x.items() if k != 'g'} for x in j}
    allg = {k: sum(g[x][k] for x in g) for k in g[next(iter(g))]}
    RES['S21'] = {'file': name, 'PP': g.get('PP'), 'ALL': allg}
    sec('S21')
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
    sec('S22')
    out('## S22. Blocked Bike Lane closed in under 5 minutes, by year (from S5)')
    out()
    rows = []
    for y in sorted({k[0] for k in ycell}):
        r = RES['S5'].get(f'BL-{y}')
        rows.append([y, pc(r['u5m'], r['closed'])])
    table(['year', 'Blocked Bike Lane under 5 min'], rows)


# ---------------------------------------------------------------- checks: W12 as the city's server counts it
def one(pattern):
    j = load_json(pattern)
    return j[-1] if j else (None, None)


CHK_F = ['n', 'nc', 'neg', 'u1', 'u2', 'u5', 'o3h', 'cs0', 'ks0', 'vis']
CHK_H = ['logged', 'closed', 'closed before logged', 'under 1 min', 'under 2 min', 'under 5 min', 'over 3 h',
         'closing on :00', 'logging on :00', 'visit text']


def checks(rows_by_d=None, n_rows=None, n_closed=None, code_rows=None, y26_rows=None):
    sec('CHK')
    out('## Checks: the same figures a second way')
    out()
    RES['CHK'] = {}
    for label, pat in (('before the pages', '*count-before*.json'), ('after the pages', '*count-after*.json')):
        name, j = one(pat)
        if j:
            n, nc = int(j[0]['n']), int(j[0]['nc'])
            RES['CHK'][label] = {'n': n, 'closed': nc, 'kmin': j[0].get('kmin'), 'kmax': j[0].get('kmax')}
            line = f"The server's count of W12 {label} were fetched: {n:,} complaints, {nc:,} closed."
            if n_rows is not None:
                line += (f" The rows hold {n_rows:,} and {n_closed:,}: "
                         + ('the same.' if (n, nc) == (n_rows, n_closed) else f'a difference of {n_rows - n:+,} and {n_closed - nc:+,}.'))
            out(line)
            out()
    name, j = one('*check*.json')
    if j:
        srv = {x['d']: {f: int(x[f]) for f in CHK_F} for x in j}
        srv['All eight'] = {f: sum(srv[d][f] for d in DESCS if d in srv) for f in CHK_F}
        srv['All Illegal Parking'] = {f: sum(srv[d][f] for d in DESCS + ['OT'] if d in srv) for f in CHK_F}
        RES['CHK']['server_by_descriptor'] = srv
        out(f"W12 by descriptor, counted by the city's server in one grouped request (file {name}); durations by the spec's "
            "server formula. Shares are of closed complaints." + (' Last column: the same counts from the rows.' if rows_by_d else ''))
        out()
        rws = []
        for k in DESCS + ['OT', 'All eight', 'All Illegal Parking']:
            if k not in srv:
                continue
            v = srv[k]
            r = [DNAME.get(k, k), f"{v['n']:,}", f"{v['nc']:,}", f"{v['neg']:,}"] + [pcs(v[f], v['nc']) for f in ('u1', 'u2', 'u5', 'o3h', 'cs0')] \
                + [pcs(v['ks0'], v['n']), pcs(v['vis'], v['n'])]
            if rows_by_d:
                diff = {f: rows_by_d[k][f] - v[f] for f in CHK_F if rows_by_d[k][f] != v[f]}
                r.append('same' if not diff else 'rows differ: ' + ', '.join(f'{CHK_H[CHK_F.index(f)]} {d:+,}' for f, d in diff.items()))
            rws.append(r)
        table(['descriptor'] + CHK_H + (['from the rows'] if rows_by_d else []), rws)
        if rows_by_d:
            RES['CHK']['rows_by_descriptor'] = rows_by_d
    if code_rows is not None and RES.get('S8', {}).get('by_month'):
        w12m = [f'2025-12'] + [f'2026-{i:02d}' for i in range(1, 12)]
        tx = Counter()
        for m in w12m:
            tx.update(RES['S8']['by_month'].get(m, {}))
        RES['CHK']['codes'] = {'texts': dict(tx), 'rows': code_rows}
        out('Closing codes of all W12 complaints, two ways: the rows carry a code set by the server\'s `case` expression; the '
            'texts request returns each exact text by month, coded here by the same ordered patterns.')
        out()
        table(['code', 'from the rows', 'from the exact texts', 'difference'],
              [[c, f"{code_rows.get(c, 0):,}", f"{tx.get(c, 0):,}", f"{code_rows.get(c, 0) - tx.get(c, 0):+,}"] for c in CODES
               if code_rows.get(c, 0) or tx.get(c, 0)])
    if y26_rows is not None and RES.get('S5', {}).get('ALL-2026'):
        sv = RES['S5']['ALL-2026']
        ks = ['n', 'closed'] + [f'u{t}m' for t in TH_MIN] + [f'o{h}h' for h in TH_H]
        RES['CHK']['y2026'] = {'server': {k: sv[k] for k in ks}, 'rows': {k: y26_rows[k] for k in ks}}
        out('All Illegal Parking logged January to November 2026, two ways: the server\'s bands (S5) and the rows.')
        out()
        table(['measure', 'server (S5)', 'rows', 'difference'],
              [[k, f'{sv[k]:,}', f'{y26_rows[k]:,}', f'{y26_rows[k] - sv[k]:+,}'] for k in ks])


# ---------------------------------------------------------------- with no rows file: the server tables only
ROW_FILES = sorted(glob.glob(os.path.join(RAW, '*rows-after-*.csv')))
if not ROW_FILES:
    sec('S0')
    out('# Tables (generated by analyze.py; every share is numerator/denominator)')
    out()
    out('No rows file was found: only the tables counted by the city\'s server are below.')
    out()
    if S15_YEAR_ROWS:
        sec('S15')
        out('## S15 (4c), by year only. Closings before logging, and times stamped on the exact minute')
        out()
        table(S15_HEAD, S15_YEAR_ROWS)
    checks()
    finish(0)
    sys.exit(0)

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
files = []
for path in ROW_FILES:
    with open(path, 'rb') as fb:
        fb.seek(0, os.SEEK_END)
        size = fb.tell()
        fb.seek(max(0, size - 1))
        last_byte = fb.read(1)
    with open(path, encoding='utf-8', newline='') as f:
        first = f.readline()
        if not first.startswith('"unique_key"') and not first.startswith('unique_key'):
            continue  # an error body (503), not rows
        if last_byte != b'\n':
            sys.exit(f'{os.path.basename(path)} does not end in a line break: a page cut short; fetch it again')
        f.seek(0)
        files.append(os.path.basename(path))
        for row in csv.DictReader(f):
            key.append(int(row['unique_key']))
            cr.append(ts(row['created_date']))
            cl.append(ts(row['closed_date']))
            up.append(ts(row['resolution_action_updated_date']))
            dd.append(DIDX.get(row['d'], DIDX['OT']))
            cc.append(CIDX.get(row['c'], CIDX['X']))
            vv.append(1 if row['v'] == '1' else 0)
            pp.append(pnum(row['police_precinct']))
            la.append(fnum(row['latitude']))
            lo.append(fnum(row['longitude']))
key, cr, cl, up = (np.frombuffer(a, dtype=t).copy() for a, t in ((key, np.int64), (cr, np.float64), (cl, np.float64), (up, np.float64)))
dd, cc, vv = (np.frombuffer(a, dtype=np.int8).copy() for a in (dd, cc, vv))
pp = np.frombuffer(pp, dtype=np.int16).copy()
la, lo = np.frombuffer(la, dtype=np.float64).copy(), np.frombuffer(lo, dtype=np.float64).copy()
_, first_seen = np.unique(key, return_index=True)  # a key fetched twice is kept once (its first row)
DUPLICATES = len(key) - len(first_seen)
if DUPLICATES:
    keep = np.sort(first_seen)
    key, cr, cl, up, dd, cc, vv, pp, la, lo = (a[keep] for a in (key, cr, cl, up, dd, cc, vv, pp, la, lo))
del first_seen
N = len(key)
closed = ~np.isnan(cl)
dur = cl - cr  # seconds; NaN when open
hasp = ~np.isnan(la) & ~np.isnan(lo) & (la != 0)
hasprec = pp >= 0
visit = vv == 1
all8 = dd != DIDX['OT']
RES['rows'] = {'files': files, 'rows': int(N), 'keys_fetched_twice': int(DUPLICATES), 'min_created': float(np.nanmin(cr)), 'max_created': float(np.nanmax(cr))}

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
nearest, near_d = np.zeros(N, np.int8), np.full(N, np.inf)
for si, s in enumerate(stations):  # one station at a time: the nearer of two wins, the first on an exact tie
    d_ = np.where(hasp, hav(la, lo, s['lat'], s['lon']), np.inf)
    closer = d_ < near_d
    nearest[closer], near_d[closer] = si, d_[closer]
    del d_, closer
at_station = hasp & (near_d <= 100.0)
street = hasp & ~at_station
del near_d

sec('S0')
out('# Tables (generated by analyze.py; every share is numerator/denominator)')
out()
out(f"W12 rows: {N:,} Illegal Parking complaints logged 2025-12-01 to 2026-11-30, from {len(files)} files. "
    f"Closed: {int(closed.sum()):,}. With a place: {int(hasp.sum()):,}. With a precinct: {int(hasprec.sum()):,}. "
    f"App descriptors (all eight): {int(all8.sum()):,}.")
out()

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
sec('S1')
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
sec('S2')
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
sec('S3')
out('## S3. By precinct (all eight; shares of closed complaints)')
out()
RES['S3'] = {}
rows = []
for p in sorted(set(pp[all8].tolist())):
    m = all8 & (pp == p)
    r = speed(m)
    RES['S3'][str(p)] = r
    if p >= 0:
        rows.append([p, f"{r['n']:,}", f"{r['closed']:,}", pcs(r['u2m'], r['closed']),
                     pcs(r['u5m'], r['closed']), pcs(r['o3h'], r['closed']), r['median_min']])
table(['precinct', 'logged', 'closed', '% under 2 min', '% under 5 min', '% over 3 h', 'median min'], rows)
NOPREC = int((all8 & ~hasprec).sum())
out(f"Left out of the table: {NOPREC:,} all-eight complaints with no precinct.")
out()

# ---------------------------------------------------------------- S4
sec('S4')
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

# ---------------------------------------------------------------- S6, S7
sec('S6')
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

sec('S7')

out('## S7. Closing codes by precinct (all eight; shares of closed complaints)')
out()
RES['S7'] = {}
rows = []
for p in sorted(set(pp[all8].tolist())):
    mc = all8 & (pp == p) & closed
    nc = int(mc.sum())
    cnt = Counter(cc[mc].tolist())
    RES['S7'][str(p)] = {'closed': nc, **{c: int(cnt.get(CIDX[c], 0)) for c in ('G1', 'G2', 'N', 'C', 'T')}}
    if p >= 0:
        rows.append([p, f'{nc:,}'] + [pcs(cnt.get(CIDX[c], 0), nc) for c in ('G1', 'G2', 'N', 'C', 'T')])
table(['precinct', 'closed', '% G1', '% G2', '% N', '% C', '% T'], rows)
out(f"Left out of the table: {int((all8 & ~hasprec & closed).sum()):,} closed all-eight complaints with no precinct.")
out()

sec('S9')
if not SECT['S9']:
    out('## S9. G1 against G2')
    out()
rows = []
RES['S9'] = {}
for label, m in groups:
    g1 = int((m & (cc == CIDX['G1'])).sum())
    g2 = int((m & (cc == CIDX['G2'])).sum())
    RES['S9'][label] = {'G1': g1, 'G2': g2}
    rows.append([label, f'{g1:,}', f'{g2:,}', pcs(g1, g1 + g2)])
table(['descriptor (W12 rows)', 'G1', 'G2', '% G1 of the two'], rows)

# ---------------------------------------------------------------- S10 to S12 (where)
sec('S10')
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
table(['zone', 'logged', 'closed', 'under 2 min', 'under 5 min', 'closed G1, G2, N or C', 'closed T (summons)'], rows)
rows = []
for i, s in enumerate(stations):
    m = all8 & at_station & (nearest == i)
    mc = m & closed
    nc = int(mc.sum())
    u5 = int((dur[mc] < 300).sum())
    RES['S10'][s['precinct']] = {'n': int(m.sum()), 'closed': nc, 'u5m': u5}
    rows.append([s['precinct'], f'{int(m.sum()):,}', pc(u5, nc)])
table(['station house', 'logged within 100 m', 'under 5 min'], rows)

sec('S11')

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

sec('S12')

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
sec('S13')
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
pc5 = Counter(p for p in pp[fast[5]].tolist() if p >= 0)
rows = []
RES['S13']['precincts'] = {}
for p, n5 in pc5.most_common(15):
    den = int((base & all8 & (pp == p)).sum())
    n1, n2 = int((fast[1] & (pp == p)).sum()), int((fast[2] & (pp == p)).sum())
    RES['S13']['precincts'][str(p)] = {'den': den, 'T1': n1, 'T2': n2, 'T5': n5}
    rows.append([p, pc(n1, den), pc(n2, den), pc(n5, den)])
table(['precinct (15 with most at T = 5)', 'T = 1', 'T = 2', 'T = 5'], rows)
negs = {lab: int((base & m & (dur < 0)).sum()) for lab, m in groups[-2:]}
RES['S13']['closed_before_logged'] = negs
RES['S13']['no_precinct_T5'] = int((fast[5] & ~hasprec).sum())
out(f"Counted in every column above, as the spec's rule for 'under X' says: closings stamped before the logging time "
    f"({negs['All eight']:,} among all eight, {negs['All Illegal Parking']:,} among all Illegal Parking). "
    f"With no precinct, and so not ranked: {RES['S13']['no_precinct_T5']:,} at T = 5.")
out()
anyp = {t: len({p for p in pp[fast[t]].tolist() if p >= 0}) for t in (1, 2, 5)}
RES['S13']['precincts_with_any'] = anyp
out(f"Precincts with at least one such closing: T = 1: {anyp[1]}, T = 2: {anyp[2]}, T = 5: {anyp[5]} "
    f"(of {len({p for p in pp[all8].tolist() if p >= 0})} precincts with complaints).")
out()

# ---------------------------------------------------------------- S14 (4b) batches
fast4a = {t: visit & closed & street & (dur < 60 * t) for t in (2, 5)}


def batches(tcol, pop, mode='greedy'):
    """-> list of (member index array) per batch of two or more, over precincts, on time column tcol.
    A closing alone in its window is a batch of one and can count at no k; it is not kept, to save memory."""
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
            for a, b in zip(starts[:-1].tolist(), starts[1:].tolist()):
                if b - a >= 2:
                    res.append(idxs[a:b].copy())
        elif mode == 'second':
            starts = np.r_[0, np.nonzero(np.diff(t))[0] + 1, len(t)]
            for a, b in zip(starts[:-1].tolist(), starts[1:].tolist()):
                if b - a >= 2:
                    res.append(idxs[a:b].copy())
        else:
            i, n = 0, len(t)
            tl = t.tolist()
            while i < n:
                j = bisect.bisect_right(tl, tl[i] + 60.0, i)
                if j - i >= 2:
                    res.append(idxs[i:j].copy())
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


sec('S14')


out('## S14 (4b). Batches: visit-text closings in one precinct entered within the same 60 seconds at k or more places')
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
del greedy_b, same_sec
table(['identical closing second, one precinct', 'groups', 'complaints in them'],
      [[f'{k}+ places', f"{ss[k]['groups']:,}", f"{ss[k]['complaints']:,}"] for k in (2, 3)])

# ---------------------------------------------------------------- S15 (4c)
sec('S15')
out('## S15 (4c). Closings before logging, and times stamped on the exact minute')
out()
cs0 = int(((cl % 60) == 0)[closed].sum())
ks0 = int(((cr % 60) == 0).sum())
negn = int((dur[closed] < 0).sum())
RES.setdefault('S15', {})['W12'] = {'closed': int(closed.sum()), 'closed_sec0': cs0, 'logged': N, 'logged_sec0': ks0,
                                    'neg': negn}
table(S15_HEAD, [['W12 rows', f'{negn:,}', pc(cs0, int(closed.sum())), pc(ks0, N)]] + S15_YEAR_ROWS)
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
sec('S16')
out('## S16 (4d). Places with repeated G1, G2 or N closings, which the spec calls "gone or no action" (all eight; no place is named)')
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
    precs.pop(-1, None)  # a place whose complaints mostly carry no precinct is counted as a place, not ranked
    top = sorted(precs.items(), key=lambda kv: (-kv[1], kv[0]))[:10]
    RES['S16'][f'{m_}in{D}d'] = {'places': places, 'complaints': comps, 'precincts': dict(top)}
    rows.append([f'{m_}+ within {D} days', f'{places:,}', f'{comps:,}', ', '.join(f'{p}: {n}' for p, n in top)])
table(['rule', 'places', 'their G1, G2 or N closings (W12)', 'precincts with most such places (precinct: places)'], rows)
out(f"G1, G2 or N closings with a place (all eight): {int(gm.sum()):,}, at {len(byplace):,} places.")
out()

# ---------------------------------------------------------------- S17 (4e)
sec('S17')
out('## S17 (4e). After a G1, G2, N or C closing, another complaint logged at the same place (all eight)')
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
for label, m in groups[:-1]:  # the population is the eight app descriptors: no separate "all Illegal Parking" row
    sel = np.nonzero(ctr_m & m)[0]
    if not len(sel):
        continue
    res_k = {X: int(HITS[X][sel].sum()) for X in HITS}
    RES['S17'][label] = {'den': int(len(sel)), 'h1': res_k[3600], 'h3': res_k[10800], 'h24': res_k[86400]}
    rows.append([label, f'{len(sel):,}', pc(res_k[3600], len(sel)), pc(res_k[10800], len(sel)), pc(res_k[86400], len(sel))])
table(['descriptor of the closed complaint', 'G1, G2, N or C closings with a place', 'new complaint there within 60 min',
       'within 3 h', 'within 24 h'], rows)

# ---------------------------------------------------------------- S18 (Q5)
sec('S18')
out('## S18 (Q5). G1, G2, N or C closings: how soon after logging')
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
table(['descriptor', 'G1, G2, N or C closings', 'within 10 min', 'within 30 min', 'within 60 min', 'within 3 h',
       'p25 min', 'p50 min', 'p75 min', 'p90 min'], rows)

# ---------------------------------------------------------------- S19 (app: same minute)
sec('S19')
out('## S19. How many other closings the precinct entered within 60 seconds of a G1, G2, N or C closing')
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
table(['other closings within +-60 s in the precinct', 'G1, G2, N or C closings (all eight)'],
      [[b, pc(bins.get(b, 0), len(sel))] for b in ('0', '1', '2-3', '4+')])

# ---------------------------------------------------------------- S20 (app: match ambiguity)
sec('S20')
out('## S20. How often the app\'s time-and-place search would find more than the rider\'s own complaint')
out()
CELL_LAT, CELL_LON = 150 / 110000.0, 150 / 82000.0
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
del cell_arr
table(['other Illegal Parking complaints found', 'within 150 m, 15 min before to 6 h after', 'within 60 m, 15 min before to 30 min after'],
      [[b, pc(b150.get(b, 0), len(stand)), pc(b60.get(b, 0), len(stand))] for b in ('0', '1', '2-4', '5+')])
out(f"Stand-ins: {len(stand):,} complaints of the app descriptors with a place and a unique_key divisible by 100.")
out()

# ---------------------------------------------------------------- S23 (Reading 2: by month)
sec('S23')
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

# ---------------------------------------------------------------- checks against the server's own counts
sec0_cl, sec0_cr = (cl % 60) == 0, (cr % 60) == 0


def chk_of(m):
    mc = m & closed
    d = dur[mc]
    return {'n': int(m.sum()), 'nc': int(mc.sum()), 'neg': int((d < 0).sum()), 'u1': int((d < 60).sum()),
            'u2': int((d < 120).sum()), 'u5': int((d < 300).sum()), 'o3h': int((d >= 10800).sum()),
            'cs0': int((sec0_cl & mc).sum()), 'ks0': int((sec0_cr & m).sum()), 'vis': int((m & visit).sum())}


rows_by_d = {k: chk_of(dd == DIDX[k]) for k in DESCS + ['OT']}
rows_by_d['All eight'] = chk_of(all8)
rows_by_d['All Illegal Parking'] = chk_of(np.ones(N, bool))
code_cnt = Counter(cc.tolist())
checks(rows_by_d, N, int(closed.sum()), {c: int(code_cnt.get(CIDX[c], 0)) for c in CODES},
       speed(cr >= ts('2026-01-01T00:00:00')))
finish(N)
