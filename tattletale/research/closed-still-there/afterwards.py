"""Tables looked at afterwards: NOT in STUDY-SPEC.md. Added on 2026-12-15, after the study's tables had been seen,
in answer to an outside review of the results (STUDY-RESULTS.md, "Outside check (2026-12-15)").

usage: python afterwards.py WORKDIR STATIONS_JSON [s17-split] [batch-null]
Reads WORKDIR/raw/*rows-after-*.csv, the same files analyze.py reads, one row at a time into compact arrays (about
100 MB). Prints markdown tables of counts only: no address, no row is written out. Shares no code with analyze.py.

s17-split: S17 (another Illegal Parking complaint logged at the same place within 60 min, 3 h, 24 h after a G1, G2,
  N or C closing of the eight), split by the study's own station-house rule: the published point within 100 m
  (haversine, earth radius 6,371,009 m) of one of the seven listed points, as S10 counts it; "street" = has a place
  and is not at one of them. Same place = the published point rounded to 5 decimals, as in the spec.
batch-null: S14's greedy 60-second batches (k = 3, 5, 10 places) as entered, against the same rule after each
  closing time is moved at random by up to 5, 10 or 30 minutes inside its own precinct (five fixed seeds each): how
  many such batches a precinct that busy gives by coincidence.
Before printing, every part checks that its totals equal the figures the study printed (STUDY-RESULTS.json beside
this file); a difference stops it.
"""
import bisect
import csv
import glob
import json
import os
import sys
from array import array
from datetime import date

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
DESCS = ['BL', 'DT', 'HY', 'CW', 'SW', 'PS', 'DV', 'PP']
DNAME = {'BL': 'Blocked Bike Lane', 'DT': 'Double Parked Blocking Traffic', 'HY': 'Blocked Hydrant',
         'CW': 'Blocked Crosswalk', 'SW': 'Blocked Sidewalk', 'PS': 'Posted Parking Sign Violation',
         'DV': 'Double Parked Blocking Vehicle', 'PP': 'Parking Permit Improper Use'}
CODE_N = {'G1': 1, 'G2': 2, 'N': 3, 'C': 4, 'T': 5}  # the four "contradicted" codes; anything else is 0
R_EARTH = 6371009.0
_ord = {}


def secs(s):
    """Wall-clock string -> whole seconds; NaN when empty (an open complaint)."""
    if not s:
        return np.nan
    d = s[:10]
    o = _ord.get(d)
    if o is None:
        o = _ord[d] = date(int(d[:4]), int(d[5:7]), int(d[8:10])).toordinal()
    return float(o * 86400 + int(s[11:13]) * 3600 + int(s[14:16]) * 60 + int(s[17:19]))


def num(s):
    try:
        return float(s) if s else np.nan
    except ValueError:
        return np.nan


def load(raw):
    files = sorted(glob.glob(os.path.join(raw, '*rows-after-*.csv')))
    if not files:
        sys.exit(f'no rows files in {raw}')
    key, cr, cl = array('q'), array('d'), array('d')
    d8, cc, vv, pp, la, lo = array('b'), array('b'), array('b'), array('h'), array('d'), array('d')
    used = 0
    for path in files:
        with open(path, encoding='utf-8', newline='') as f:
            first = f.readline()
            if 'unique_key' not in first:
                continue  # an error body, not rows (as analyze.py)
            f.seek(0)
            used += 1
            for r in csv.DictReader(f):
                key.append(int(r['unique_key']))
                cr.append(secs(r['created_date']))
                cl.append(secs(r['closed_date']))
                d8.append(DESCS.index(r['d']) if r['d'] in DESCS else -1)
                cc.append(CODE_N.get(r['c'], 0))
                vv.append(1 if r['v'] == '1' else 0)
                digits = ''.join(ch for ch in (r['police_precinct'] or '') if ch.isdigit())
                pp.append(int(digits) if digits else -1)
                la.append(num(r['latitude']))
                lo.append(num(r['longitude']))
    a = {'key': np.array(key, np.int64), 'cr': np.array(cr), 'cl': np.array(cl), 'd': np.array(d8, np.int8),
         'c': np.array(cc, np.int8), 'v': np.array(vv, np.int8), 'p': np.array(pp, np.int16),
         'la': np.array(la), 'lo': np.array(lo)}
    if len(np.unique(a['key'])) != len(a['key']):
        sys.exit('a unique_key appears twice: this script assumes none (the study found none)')
    a['hasp'] = ~np.isnan(a['la']) & ~np.isnan(a['lo']) & (a['la'] != 0)
    lat_i = np.where(a['hasp'], np.round(np.nan_to_num(a['la']) * 1e5), 0).astype(np.int64)
    lon_i = np.where(a['hasp'], np.round(np.nan_to_num(a['lo']) * 1e5), 0).astype(np.int64)
    a['place'] = np.where(a['hasp'], lat_i * 100_000_000 + (lon_i + 20_000_000), -1)
    print(f'<!-- {used} rows files, {len(a["key"]):,} rows -->')
    return a


def at_station(a, stations):
    """True where the published point lies within 100 m of one of the listed points (the point, not the rounded place)."""
    best = np.full(len(a['la']), np.inf)
    p1 = np.radians(a['la'])
    for s in stations:
        p2 = np.radians(s['lat'])
        h = np.sin((p2 - p1) / 2) ** 2 + np.cos(p1) * np.cos(p2) * np.sin(np.radians(s['lon'] - a['lo']) / 2) ** 2
        dist = 2 * R_EARTH * np.arcsin(np.sqrt(np.minimum(1.0, h)))
        best = np.where(a['hasp'], np.minimum(best, dist), np.inf)
    return a['hasp'] & (best <= 100.0)


def pc(n, d):
    if not d:
        return '-'
    x = 100.0 * n / d
    s = f'{x:.1f}' if x >= 1 else f'{x:.2f}'
    return f'{s}% ({n:,}/{d:,})'


def s17_split(a, station, printed):
    """Hits by a method of its own: each place gets a dense number r, every complaint with a place the sort key
    r * 1e11 + logging second, and the complaints after a closing are counted by two binary searches."""
    hasp, place, cr, cl = a['hasp'], a['place'], a['cr'], a['cl']
    _, dense = np.unique(place[hasp], return_inverse=True)
    rank = np.full(len(place), -1, np.int64)
    rank[hasp] = dense
    big = np.int64(100_000_000_000)  # 1e11 s is about 3,170 years: a place's logging seconds never reach the next place
    comp = np.sort(rank[hasp] * big + cr[hasp].astype(np.int64))
    cand = (a['d'] >= 0) & hasp & ~np.isnan(cl) & np.isin(a['c'], [1, 2, 3, 4])
    idx = np.nonzero(cand)[0]
    base = rank[idx] * big
    t, c0 = cl[idx].astype(np.int64), cr[idx].astype(np.int64)
    after = np.searchsorted(comp, base + t, 'right')
    hits = {}
    for x in (3600, 10800, 86400):
        n = np.searchsorted(comp, base + t + x, 'right') - after
        n -= ((t < c0) & (c0 <= t + x)).astype(np.int64)  # itself, if it was closed before it was logged
        hits[x] = n > 0
    zone = station[idx]
    dcode = a['d'][idx]
    rows, res = [], {}
    for label, m in [(DNAME[k], dcode == i) for i, k in enumerate(DESCS)] + [('All eight', np.ones(len(idx), bool))]:
        r = {}
        for zname, zm in (('street', m & ~zone), ('station', m & zone)):
            r[zname] = {'den': int(zm.sum()), **{f'h{x // 3600}': int((hits[x] & zm).sum()) for x in hits}}
        want = printed[label]
        got = {f: r['street'][f2] + r['station'][f2] for f, f2 in (('den', 'den'), ('h1', 'h1'), ('h3', 'h3'), ('h24', 'h24'))}
        if got != want:
            sys.exit(f'S17 {label}: street + station {got} differs from the printed S17 {want}')
        res[label] = r
        s, st = r['street'], r['station']
        rows.append(f"| {label} | {s['den']:,} | {pc(s['h1'], s['den'])} | {pc(s['h3'], s['den'])} | {pc(s['h24'], s['den'])} "
                    f"| {st['den']:,} | {pc(st['h1'], st['den'])} | {pc(st['h3'], st['den'])} | {pc(st['h24'], st['den'])} |")
    print('| descriptor of the closed complaint | street: G1, G2, N or C closings with a place | street: new complaint '
          'there within 60 min | within 3 h | within 24 h | at the seven station houses: such closings | within 60 min '
          '| within 3 h | within 24 h |')
    print('|---|--:|--:|--:|--:|--:|--:|--:|--:|')
    print('\n'.join(rows))
    e = res['All eight']
    print()
    print(f"<!-- check: street + station equal the printed S17 in every row. All eight at the seven station houses: "
          f"{e['station']['h1']:,} of the {e['street']['h1'] + e['station']['h1']:,} hits within 60 min -->")
    return res


def greedy(by_prec):
    """S14's batch rule on {precinct: (sorted times, places)}: a batch starts at the earliest closing not yet in one and
    takes every closing up to 60 s after it. -> {k: [batches, complaints]} for batches holding k or more places."""
    out = {3: [0, 0], 5: [0, 0], 10: [0, 0]}
    for t, pl in by_prec.values():
        tl = t.tolist()
        i, n = 0, len(tl)
        while i < n:
            j = bisect.bisect_right(tl, tl[i] + 60, i)
            if j - i >= 3:
                k = len({x for x in pl[i:j].tolist() if x >= 0})
                for kk in out:
                    if k >= kk:
                        out[kk][0] += 1
                        out[kk][1] += j - i
            i = j
    return out


def batch_null(a, printed, widths=(300, 600, 1800), seeds=(1, 2, 3, 4, 5)):
    """S14's greedy batches (k = 3, 5, 10) against the same rule on times moved at random: each visit-text closing's
    time is shifted by a whole number of seconds drawn evenly from -W to +W, independently, inside its own precinct.
    That keeps each precinct's number of closings and its rhythm over the day (to within W), and breaks entering
    together. The count on the shifted times is what a precinct that busy gives by coincidence."""
    pop = (a['v'] == 1) & ~np.isnan(a['cl']) & (a['p'] >= 0)
    if int(pop.sum()) != printed['population']:
        sys.exit(f"S14 population {int(pop.sum())} differs from the printed {printed['population']}")
    idx = np.nonzero(pop)[0]
    t0, prec, place = a['cl'][idx].astype(np.int64), a['p'][idx], a['place'][idx]
    order = np.argsort(prec, kind='stable')
    bounds = np.r_[0, np.nonzero(np.diff(prec[order]))[0] + 1, len(order)]
    groups = [order[b:e] for b, e in zip(bounds[:-1].tolist(), bounds[1:].tolist())]

    def split(times):
        res = {}
        for g in groups:
            o = np.argsort(times[g], kind='stable')
            res[int(prec[g[0]])] = (times[g][o], place[g][o])
        return res

    obs = greedy(split(t0))
    for k in (3, 5, 10):
        want = printed['greedy'][str(k)]
        if obs[k] != [want['batches'], want['complaints']]:
            sys.exit(f"S14 k = {k}: {obs[k]} differs from the printed {want['batches']}, {want['complaints']}")
    sims = {}
    for w in widths:
        sims[w] = []
        for s in seeds:
            rng = np.random.default_rng(s)
            sims[w].append(greedy(split(t0 + rng.integers(-w, w + 1, size=len(t0)))))

    def cell(w, k, f):
        v = [r[k][f] for r in sims[w]]
        return f'{round(sum(v) / len(v)):,} ({min(v):,} to {max(v):,})'

    head = ' | '.join(f'times shifted up to +-{w // 60} min' for w in widths)
    print(f'| batches at k or more places, one precinct, 60 s | as entered (S14) | {head} |')
    print('|---|--:|' + '--:|' * len(widths))
    for k in (3, 5, 10):
        print(f'| k = {k}: batches | {obs[k][0]:,} | ' + ' | '.join(cell(w, k, 0) for w in widths) + ' |')
        print(f'| k = {k}: complaints in them | {obs[k][1]:,} | ' + ' | '.join(cell(w, k, 1) for w in widths) + ' |')
    print()
    print(f'<!-- check: the "as entered" column equals the printed S14 (60 s, k = 3, 5, 10). Shifted columns: mean over '
          f'seeds {", ".join(map(str, seeds))} (numpy default_rng), lowest to highest in brackets -->')
    return obs, sims


def peak_mb():
    """Most memory held at once, in MB (Windows peak working set); None elsewhere."""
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
    return None


def main():
    if len(sys.argv) < 3:
        sys.exit(__doc__)
    wd, st_path = sys.argv[1], sys.argv[2]
    parts = sys.argv[3:] or ['s17-split', 'batch-null']
    printed = json.load(open(os.path.join(HERE, 'STUDY-RESULTS.json'), encoding='utf-8'))
    stations = json.load(open(st_path, encoding='utf-8'))['stations']
    a = load(os.path.join(wd, 'raw'))
    if 's17-split' in parts:
        print('\n### S17 split by place (looked at afterwards, not in the spec)\n')
        s17_split(a, at_station(a, stations), printed['S17'])
    if 'batch-null' in parts:
        print('\n### S14 against chance (looked at afterwards, not in the spec)\n')
        batch_null(a, printed['S14'])
    print(f'\n<!-- peak memory: {peak_mb()} MB -->')


if __name__ == '__main__':
    main()
