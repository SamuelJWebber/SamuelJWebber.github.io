"""Three headline figures of the closures study, counted a second way: plain Python, no numpy, none of analyze.py's code.

usage: python second_way.py WORKDIR STATIONS_JSON      (reads WORKDIR/raw/*rows-after-*.csv, prints the three figures)
1. all eight app descriptors: closed, and closed in under 5 minutes (S1)
2. test 4a at T = 2: visit-text closings with a place, away from the listed station houses, under 2 minutes (S13)
3. batches at k = 3: 60 s from the first closing, one precinct, three or more places (S14), and the complaints in them
"""
import csv
import glob
import json
import math
import os
import sys
from datetime import datetime

work, stations_json = sys.argv[1], sys.argv[2]
stations = [(s['lat'], s['lon']) for s in json.load(open(stations_json, encoding='utf-8'))['stations']]


def metres(a, b, c, d):
    p1, p2 = math.radians(a), math.radians(c)
    x = math.sin((p2 - p1) / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(math.radians(d - b) / 2) ** 2
    return 2 * 6371009.0 * math.asin(math.sqrt(x))


seen, closed8, under5, den4a, num4a, by_precinct = set(), 0, 0, 0, 0, {}
for path in sorted(glob.glob(os.path.join(work, 'raw', '*rows-after-*.csv'))):
    with open(path, encoding='utf-8', newline='') as f:
        if 'unique_key' not in f.readline():
            continue
        f.seek(0)
        for r in csv.DictReader(f):
            if r['unique_key'] in seen or not r['closed_date']:
                seen.add(r['unique_key'])
                continue
            seen.add(r['unique_key'])
            t0 = datetime.strptime(r['created_date'][:19], '%Y-%m-%dT%H:%M:%S')
            t1 = datetime.strptime(r['closed_date'][:19], '%Y-%m-%dT%H:%M:%S')
            secs = (t1 - t0).total_seconds()
            place = None
            if r['latitude'] and r['longitude']:
                la, lo = float(r['latitude']), float(r['longitude'])
                place = (round(la * 1e5), round(lo * 1e5))
            if r['d'] != 'OT':
                closed8 += 1
                under5 += secs < 300
            if r['v'] == '1':
                if place and all(metres(la, lo, a, b) > 100 for a, b in stations) and r['d'] != 'OT':
                    den4a += 1
                    num4a += secs < 120
                digits = ''.join(ch for ch in r['police_precinct'] if ch.isdigit())
                if digits:
                    by_precinct.setdefault(int(digits), []).append((t1, place))

batches = members = 0
for p, lst in by_precinct.items():
    lst.sort(key=lambda x: x[0])
    i = 0
    while i < len(lst):
        j = i
        places = set()
        while j < len(lst) and (lst[j][0] - lst[i][0]).total_seconds() <= 60:
            if lst[j][1]:
                places.add(lst[j][1])
            j += 1
        if len(places) >= 3:
            batches += 1
            members += j - i
        i = j

print(json.dumps({'all_eight_closed': closed8, 'all_eight_under_5_min': under5, '4a_T2_den_all_eight': den4a,
                  '4a_T2_all_eight': num4a, 'batches_k3': batches, 'complaints_in_batches_k3': members}))
