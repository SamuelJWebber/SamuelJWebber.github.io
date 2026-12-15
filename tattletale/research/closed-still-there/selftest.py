"""Self-test of analyze.py on hand-made rows. Run: python selftest.py   (no network, no real row)

Seventeen invented complaints and three invented server answers, whose right answers were worked out by hand and are
written below beside each check. The rows cover: every closing code that matters, durations across midnight, a month
end and a year end, a batch of three closings within 60 s at three places, closings and loggings on :00 seconds, a
row 90 m from a listed station house (inside the 100 m) and one 120 m from another (outside), a row with no coordinates, an open complaint, a closing before the logging time, a
row with no precinct, a key fetched twice, and a "service unavailable" body under a page's name.
"""
import json
import math
import os
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
STATIONS = os.path.join(HERE, '..', '..', 'geo', 'station-houses.json')
HEAD = '"unique_key","created_date","closed_date","resolution_action_updated_date","status","d","c","v","police_precinct","latitude","longitude"'

# key, descriptor, logged, closed, code, visit text, precinct, lat, lon      (duration in seconds, worked by hand)
ROWS = [
    (100, 'BL', '2025-12-31T23:59:30', '2026-01-01T00:00:20', 'G1', 1, 'Precinct 1', '40.70000', '-74.00000'),   # 50, over a year end
    (101, 'BL', '2026-01-01T00:00:00', '2026-01-01T00:01:00', 'G1', 1, 'Precinct 1', '40.71000', '-74.00000'),   # 60: not under 1 min
    (102, 'HY', '2026-01-01T00:00:10', '2026-01-01T00:01:15', 'C', 1, 'Precinct 1', '40.70000', '-73.99000'),    # 65
    (200, 'DT', '2026-02-28T23:50:00', '2026-03-01T00:10:00', 'T', 1, 'Precinct 2', '40.75000', '-73.98000'),    # 1200, over a month end
    (201, 'PS', '2026-02-28T20:00:00', '2026-03-01T00:10:00', 'N', 1, 'Precinct 2', '40.76000', '-73.98000'),    # 15000
    (202, 'OT', '2026-02-28T23:55:00', '', '0', 0, 'Precinct 2', '40.75144', '-73.98000'),                       # open, 160 m from 200
    (300, 'SW', '2026-06-15T12:00:00', '2026-06-15T12:03:00', 'G2', 1, 'Precinct 94', '40.72780', '-73.95298'),  # 180, 90 m from a station house
    (301, 'CW', '2026-06-15T13:00:00', '2026-06-15T13:00:30', 'G1', 1, 'Precinct 94', '', ''),                   # 30, no place
    (302, 'PP', '2026-07-04T08:00:00', '', '0', 0, 'Unspecified', '40.80966', '-73.95234'),                      # open, no precinct, 120 m from a station house
    (303, 'OT', '2026-07-04T09:00:00', '2026-07-04T08:59:00', 'J', 0, 'Precinct 5', '40.60000', '-74.10000'),    # -60
    (400, 'BL', '2026-01-01T00:30:00', '2026-01-01T02:00:00', 'N', 1, 'Precinct 1', '40.70000', '-74.00000'),    # 5400, same place as 100
    (401, 'BL', '2026-01-03T10:00:00', '2026-01-03T10:20:00', 'G2', 1, 'Precinct 1', '40.70000', '-74.00000'),   # 1200, same place
    (500, 'DV', '2026-11-30T23:59:59', '2026-12-01T06:00:00', 'W', 1, 'Precinct 120', '40.55000', '-74.15000'),  # 21601
    (600, 'BL', '2026-09-01T10:00:00', '2026-09-01T11:30:00', 'T', 1, 'Precinct 47', '40.90000', '-73.85000'),   # 5400
    (601, 'OT', '2026-09-01T10:05:00', '2026-09-01T10:35:00', 'G1', 1, 'Precinct 47', '40.90126', '-73.85000'),  # 1800, 140 m from 600
    (602, 'OT', '2026-09-01T10:06:00', '', '0', 0, 'Precinct 47', '40.90144', '-73.85000'),                      # open, 160 m from 600
    (603, 'HY', '2026-09-01T09:50:00', '2026-09-01T16:00:00', 'C', 1, 'Precinct 47', '40.90050', '-73.85000'),   # 22200, 56 m from 600
]


def line(r):
    key, d, cr, cl, c, v, prec, la, lo = r
    up = ''
    if cl:  # the updated time is 2 s after the closing time
        hh, mm, ss = int(cl[11:13]), int(cl[14:16]), int(cl[17:19]) + 2
        up = f'{cl[:11]}{hh:02d}:{mm:02d}:{ss:02d}.000'
    f = [str(key), cr + '.000', (cl + '.000') if cl else '', up, 'Closed' if cl else 'In Progress', d, c, str(v), prec, la, lo]
    return ','.join('"' + x + '"' if x else '' for x in f)


P80 = 'The Police Department responded to the complaint and after a long look decided '.ljust(80, '.')[:80]
assert len(P80) == 80
TEXTS = [
    ('2020-01', 'The Police Department responded to the complaint and took action to fix the condition.', 5),       # X
    ('2020-01', 'The Police Department issued a summons in response to the complaint.', 3),                         # T
    ('2020-02', 'The Police Department responded and upon their arrival those responsible were gone.', 4),          # G1
    ('2021-03', 'The Police Department responded and upon their arrival those responsible were gone.', 6),          # G1
    ('2021-03', 'The Police Department responded to the complaint and observed no evidence of the violation.', 2),  # G2
    ('2021-03', None, 7),                                                                                           # 0
    ('2021-03', P80 + 'that police action was not necessary.', 1),                                                  # N
    ('2021-03', P80 + 'and made an arrest.', 1),                                                                    # A, same first 80
    ('2021-03', 'The Police Department made an arrest and issued a summons.', 1),                                   # T: first match
]
BANDS_2020_BL = {'neg': 1, 'a<1m': 4, 'b1-2m': 5, 'c2-5m': 10, 'd5-10m': 20, 'e10-30m': 30, 'f30-60m': 10, 'g1-3h': 10,
                 'h3-12h': 6, 'i12-24h': 3, 'j24h+': 1, 'open': 5}
YEARS = [{'y': '2020', 'd': 'BL', 'b': b, 'n': str(n), 'cs0': '7' if b == 'a<1m' else '0', 'ks0': '3' if b == 'open' else '0',
          'neg': '1' if b == 'neg' else '0'} for b, n in BANDS_2020_BL.items()] + [
    {'y': '2021', 'd': 'BL', 'b': 'a<1m', 'n': '6', 'cs0': '0', 'ks0': '0', 'neg': '0'},
    {'y': '2021', 'd': 'BL', 'b': 'j24h+', 'n': '4', 'cs0': '0', 'ks0': '0', 'neg': '0'},
    {'y': '2020', 'd': 'OT', 'b': 'e10-30m', 'n': '100', 'cs0': '3', 'ks0': '2', 'neg': '0'}]
DOI = [{'g': 'PP', 'n': '1000', 'nc': '900', 'neg': '0', 'le5': '18', 'lt6': '27', 'le10': '63', 'lt11': '72', 'le20': '180', 'lt21': '198'},
       {'g': 'OTHER', 'n': '9000', 'nc': '8100', 'neg': '0', 'le5': '162', 'lt6': '180', 'le10': '500', 'lt11': '520', 'le20': '1800', 'lt21': '1900'}]

FAILS, CHECKS = [], [0]


def check(name, got, want):
    CHECKS[0] += 1
    if got != want:
        FAILS.append(f'{name}: got {got!r}, want {want!r}')


def run(work):
    r = subprocess.run([sys.executable, os.path.join(HERE, 'analyze.py'), work, STATIONS], capture_output=True, text=True)
    if r.returncode:
        print(r.stdout, r.stderr)
        sys.exit('analyze.py failed on the hand-made rows')
    return (json.load(open(os.path.join(work, 'out', 'results.json'), encoding='utf-8')),
            open(os.path.join(work, 'out', 'tables.md'), encoding='utf-8').read())


def write(path, text):
    with open(path, 'w', encoding='utf-8', newline='\n') as f:
        f.write(text)


def hav(a, b):
    p1, p2 = math.radians(a[0]), math.radians(b[0])
    x = math.sin((p2 - p1) / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(math.radians(b[1] - a[1]) / 2) ** 2
    return 2 * 6371009.0 * math.asin(math.sqrt(x))


work = tempfile.mkdtemp(prefix='analyze-selftest-')
raw = os.path.join(work, 'raw')
os.makedirs(raw)
write(os.path.join(raw, '03-years.json'), json.dumps(YEARS))
write(os.path.join(raw, '04-texts.json'), json.dumps([dict({'m': m + '-01T00:00:00.000', 'n': str(n)}, **({'t': t} if t else {}))
                                                      for m, t, n in TEXTS]))
write(os.path.join(raw, '05-doi.json'), json.dumps(DOI))
write(os.path.join(raw, '02-years-503.json'), '{"message":"Service unavailable","errorCode":"service-unavailable","data":{}}')

# ---------------------------------------------------------------- A. no rows file: the server tables only
R, T = run(work)
check('A not computed', R['not_computed'], ['S1', 'S2', 'S3', 'S4', 'S6', 'S7', 'S10', 'S11', 'S12', 'S13', 'S14', 'S16',
                                            'S17', 'S18', 'S19', 'S20', 'S23'])
b = R['S5']['BL-2020']
check('S5 BL 2020 logged, closed, open', (b['n'], b['closed'], b['open']), (105, 100, 5))
check('S5 BL 2020 under 1, 2, 5, 10, 30, 60 min', [b[f'u{t}m'] for t in (1, 2, 5, 10, 30, 60)], [5, 10, 20, 40, 70, 80])
check('S5 BL 2020 over 3, 12, 24 h', [b[f'o{h}h'] for h in (3, 12, 24)], [10, 4, 1])
check('S5 BL 2020 median band', b['median_band'], 'e10-30m')
check('S5 BL 2021', (R['S5']['BL-2021']['closed'], R['S5']['BL-2021']['u5m'], R['S5']['BL-2021']['median_band']), (10, 6, 'a<1m'))
check('S5 all eight 2020 = BL only', R['S5']['ALL8-2020']['closed'], 100)
check('S5 all Illegal Parking 2020', (R['S5']['ALL-2020']['closed'], R['S5']['ALL-2020']['u5m'], R['S5']['ALL-2020']['u30m']), (200, 20, 170))
check('S15 year 2020', R['S15']['years']['2020'], {'n': 205, 'closed': 200, 'cs0': 10, 'ks0': 5, 'neg': 1})
check('S8 codes 2020', R['S8']['by_year']['2020'], {'X': 5, 'T': 3, 'G1': 4, 'total': 12})
check('S8 codes 2021', R['S8']['by_year']['2021'], {'G1': 6, 'G2': 2, '0': 7, 'N': 1, 'A': 1, 'T': 1, 'total': 18})
g = R['S8']['texts']['The Police Department responded and upon their arrival those responsible were gone.']
check('S8 one text: first and last month, count, code', g, {'first': '2020-02', 'last': '2021-03', 'n': 10, 'code': 'G1'})
check('S8 two texts with the same first 80 characters stay apart',
      (R['S8']['texts'][P80 + 'that police action was not necessary.']['code'], R['S8']['texts'][P80 + 'and made an arrest.']['code']), ('N', 'A'))
check('S8 no text', R['S8']['texts']['(no text)']['n'], 7)
check('S21 all = placards + the rest', (R['S21']['ALL']['n'], R['S21']['ALL']['nc'], R['S21']['ALL']['le5'], R['S21']['ALL']['le20']),
      (10000, 9000, 180, 1980))
# cumulative 180, 563, 1980 of 9000 = 2.0, 6.3, 22.0; bands 2.0, 4.3, 15.7; distances from DOI's 2.1, 5.6, 15.3: 7.5 and 1.9
check('S21 row as printed', '| 10,000 / 9,000 | 2.0 / 6.3 / 22.0 | 2.0 / 4.3 / 15.7 | 2.1 / 5.6 / 15.3 | 7.5 | 1.9 |' in T, True)
check('S22 printed', '| 2020 | 20.0% (20/100) |' in T and '| 2021 | 60.0% (6/10) |' in T, True)

# ---------------------------------------------------------------- B. with the rows
body = [line(r) for r in ROWS]
write(os.path.join(raw, '06-rows-after-0.csv'), HEAD + '\n' + '\n'.join(body[:10]) + '\n')
write(os.path.join(raw, '07-rows-after-303.csv'), '{"message":"Service unavailable","errorCode":"service-unavailable","data":{}}')
write(os.path.join(raw, '08-rows-after-303-retry.csv'), HEAD + '\n' + body[0] + '\n' + '\n'.join(body[10:]) + '\n')  # key 100 twice
write(os.path.join(raw, '09-rows-after-603.csv.partial'), HEAD + '\n"999","2026-0')
# 202 is 160 m from stand-in 200 and 602 is 160 m from stand-in 600: neither counts at 150 m (S20 below)
# the server's own counts, as soda.py count and check return them: bike lane right, hydrant one too many logged
write(os.path.join(raw, '01-count-before.json'), json.dumps([{'n': '17', 'nc': '14', 'kmin': '100', 'kmax': '603'}]))
write(os.path.join(raw, '02-check.json'), json.dumps([
    {'d': 'BL', 'n': '5', 'nc': '5', 'neg': '0', 'u1': '1', 'u2': '2', 'u5': '2', 'o3h': '0', 'cs0': '4', 'ks0': '4', 'vis': '5'},
    {'d': 'HY', 'n': '3', 'nc': '2', 'neg': '0', 'u1': '0', 'u2': '1', 'u5': '1', 'o3h': '1', 'cs0': '1', 'ks0': '1', 'vis': '2'}]))
R, T = run(work)
check('check: the count of the window agrees', "17 complaints, 14 closed. The rows hold 17 and 14: the same." in T, True)
check('check: bike lane agrees with the server', [l for l in T.splitlines() if l.startswith('| Blocked Bike Lane | 5 | 5 | 0 |')][-1].endswith('| same |'), True)
check('check: a server count that differs is shown', [l for l in T.splitlines() if l.startswith('| Blocked Hydrant | 3 |')][0].endswith('| rows differ: logged -1 |'), True)
check('check: codes two ways', R['CHK']['codes']['rows'].get('G1'), 4)
check('rows: 17, the key fetched twice counted once', (R['rows']['rows'], R['rows']['keys_fetched_twice']), (17, 1))
check('rows: files read', R['rows']['files'], ['06-rows-after-0.csv', '08-rows-after-303-retry.csv'])
check('nothing left out', R['not_computed'], [])


def sp(r, keys):
    return [r[k] for k in keys]


K = ['n', 'closed', 'open', 'neg', 'u1m', 'u2m', 'u5m', 'u10m', 'u30m', 'u60m', 'o3h', 'o12h', 'o24h', 'median_min']
# all eight: 13 logged, 12 closed; durations 30 50 60 65 180 1200 1200 5400 5400 15000 21601 22200; median 1200 s
check('S1 all eight', sp(R['S1']['All eight'], K), [13, 12, 1, 0, 2, 4, 5, 5, 7, 7, 3, 0, 0, 20.0])
# all: adds -60 (counts under every X) and 1800 (not under 30 min)
check('S1 all Illegal Parking', sp(R['S1']['All Illegal Parking'], K), [17, 14, 3, 1, 3, 5, 6, 6, 8, 9, 3, 0, 0, 20.0])
check('S1 bike lane', sp(R['S1']['Blocked Bike Lane'], K), [5, 5, 0, 0, 1, 2, 2, 2, 3, 3, 0, 0, 0, 20.0])
check('S2 G1: 30, 50, 60 s', sp(R['S2']['G1'], ['n', 'closed', 'u1m', 'u2m', 'median_min']), [3, 3, 2, 3, 0.8])
check('S2 C: 65 and 22200 s', sp(R['S2']['C'], ['n', 'closed', 'median_min']), [2, 2, 185.5])
check('S2 no text: one open complaint', sp(R['S2']['0'], ['n', 'closed', 'open', 'median_min']), [1, 0, 1, None])
check('S3 precinct 1: 50 60 65 1200 5400', sp(R['S3']['1'], ['n', 'closed', 'u2m', 'u5m', 'o3h', 'median_min']), [5, 5, 3, 3, 0, 1.1])
check('S3 table has no row for "no precinct"', 'no precinct |' in T, False)
check('S3 says how many were left out', 'Left out of the table: 1 all-eight complaints with no precinct.' in T, True)
check('S4 hour 23: three logged, one under 5 min', sp(R['S4']['hour']['23'], ['n', 'u5m', 'median_min']), [3, 1, 20.0])
check('S4 hour 0', sp(R['S4']['hour']['0'], ['n', 'u5m', 'median_min']), [3, 2, 1.1])
check('S4 weekdays logged', [R['S4']['weekday'][d]['n'] for d in ('Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun')], [3, 2, 1, 3, 0, 4, 0])
check('S4 Monday: 180, 30, 21601 s', sp(R['S4']['weekday']['Mon'], ['closed', 'u5m', 'median_min']), [3, 2, 3.0])
check('S6 all eight', {k: v for k, v in R['S6']['All eight'].items() if v}, {'closed': 12, 'open': 1, 'T': 2, 'W': 1, 'C': 2, 'G1': 3, 'G2': 2, 'N': 2})
check('S6 all', {k: v for k, v in R['S6']['All Illegal Parking'].items() if v},
      {'closed': 14, 'open': 3, 'T': 2, 'W': 1, 'C': 2, 'G1': 4, 'G2': 2, 'N': 2, 'J': 1})
check('S7 precinct 1', R['S7']['1'], {'closed': 5, 'G1': 2, 'G2': 1, 'N': 1, 'C': 1, 'T': 0})
check('S9 all eight', R['S9']['All eight'], {'G1': 3, 'G2': 2})
check('S10 station house', R['S10']['at a listed station house'], {'n': 1, 'closed': 1, 'u2m': 0, 'u5m': 1, 'contra': 1, 'ticketed': 0})
check('S10 street', R['S10']['street'], {'n': 11, 'closed': 10, 'u2m': 3, 'u5m': 3, 'contra': 7, 'ticketed': 2})
check('S10 no place', R['S10']['no place'], {'n': 1, 'closed': 1, 'u2m': 1, 'u5m': 1, 'contra': 1, 'ticketed': 0})
check('S10 94th', R['S10']['94th Precinct'], {'n': 1, 'closed': 1, 'u5m': 1})
check('S10 other station houses', sum(R['S10'][k]['n'] for k in R['S10'] if k.endswith('Precinct')), 1)
check('S11: every place is among the 77, nothing is left', (R['S11']['before'], R['S11']['after'], R['S11']['top77_complaints']), ([3, 10], [0, 0], 12))
check('S12 at 10+', (R['S12']['10']['places'], R['S12']['10']['complaints'], R['S12']['10']['of'], R['S12']['10']['u5_out']), (0, 0, 12, [4, 11]))
check('S12 places with any complaint', 'Places with any complaint: 10.' in T, True)
check('S13 all eight', R['S13']['All eight'], {'den': 10, 'T1': 1, 'T2': 3, 'T5': 3})
check('S13 all', R['S13']['All Illegal Parking'], {'den': 11, 'T1': 1, 'T2': 3, 'T5': 3})
check('S13 bike lane', R['S13']['Blocked Bike Lane'], {'den': 5, 'T1': 1, 'T2': 2, 'T5': 2})
check('S13 precincts', R['S13']['precincts'], {'1': {'den': 5, 'T1': 1, 'T2': 3, 'T5': 3}})
check('S13 precincts with any', R['S13']['precincts_with_any'], {'1': 1, '2': 1, '5': 1})
# S14: precinct 1 closes at 00:00:20, 00:01:00, 00:01:15 at three places: one batch. Farthest pair: 101 and 102.
far = round(hav((40.71, -74.0), (40.70, -73.99)))
check('hand distances to the station houses: 90 m and 120 m', (round(hav((40.72780, -73.95298), (40.72699, -73.95298))),
                                                               round(hav((40.80966, -73.95234), (40.80858, -73.95234)))), (90, 120))
check('S14 hand distance is about 1.4 km', 1390 < far < 1400, True)
g3 = R['S14']['greedy']['3']
check('S14 population', R['S14']['population'], 13)
check('S14 k=3', g3, {'batches': 1, 'complaints': 3, 'of': 13, 'precincts': 1, 'strong_T5': 1, 'strong_T2': 1,
                      'spread_median_m': far, 'spread_1km': 1, 'spread_3km': 0})
check('S14 k=5', R['S14']['greedy']['5']['batches'], 0)
check('S14 calendar minute: 00:00 holds one, 00:01 two', R['S14']['minute']['3']['batches'], 0)
check('S14 on the updated time (each 2 s later)', (R['S14']['updated']['3']['batches'], R['S14']['updated']['3']['complaints']), (1, 3))
check('S14 same second: 200 and 201', R['S14']['same_second'], {'2': {'groups': 1, 'complaints': 2}, '3': {'groups': 0, 'complaints': 0}})
check('S15 W12', R['S15']['W12'], {'closed': 14, 'closed_sec0': 11, 'logged': 17, 'logged_sec0': 14, 'neg': 1})
check('S15 keeps the years', R['S15']['years']['2020']['cs0'], 10)
check('S16 3 in 7 days: the place of 100, 400, 401', R['S16']['3in7d'], {'places': 1, 'complaints': 3, 'precincts': {'1': 1}})
check('S16 5 in 7 days', R['S16']['5in7d']['places'], 0)
check('S16 population', 'G1, G2 or N closings with a place (all eight): 6, at 4 places.' in T, True)
check('S17 all eight: only 100 is followed (by 400, 29 min 40 s later)', R['S17']['All eight'], {'den': 8, 'h1': 1, 'h3': 1, 'h24': 1})
check('S17 bike lane', R['S17']['Blocked Bike Lane'], {'den': 4, 'h1': 1, 'h3': 1, 'h24': 1})
# S18: 30 50 60 65 180 1200 5400 15000 22200; nearest rank: 3rd, 5th, 7th, 9th
check('S18 all eight', R['S18']['All eight'], {'den': 9, 'w10': 5, 'w30': 6, 'w60': 6, 'w180': 7, 'p25': 1.0, 'p50': 3.0, 'p75': 90.0, 'p90': 370.0})
check('S19', {k: R['S19'].get(k, 0) for k in ('den', '0', '1', '2-3', '4+')}, {'den': 9, '0': 5, '1': 1, '2-3': 3, '4+': 0})
check('S20', R['S20'], {'den': 6, 'r150': {'1': 1, '0': 4, '2-4': 1}, 'r60': {'0': 5, '1': 1}})
check('S23 2025-12', R['S23']['2025-12'], {'n': 1, 'closed': 1, '4a_den': 1, 'T2': 1, 'T5': 1, 'sec0': [0, 1], 'b3': [1, 1],
                                           'G1': 1, 'G2': 0, 'N': 0, 'C': 0, 'T': 0})
check('S23 2026-01', R['S23']['2026-01'], {'n': 4, 'closed': 4, '4a_den': 4, 'T2': 2, 'T5': 2, 'sec0': [3, 4], 'b3': [2, 4],
                                           'G1': 1, 'G2': 1, 'N': 1, 'C': 1, 'T': 0})
check('S23 months', sorted(R['S23']), ['2025-12', '2026-01', '2026-02', '2026-06', '2026-07', '2026-09', '2026-11'])

# ---------------------------------------------------------------- C. a page cut short under a page's name is refused
write(os.path.join(raw, '10-rows-after-603.csv'), HEAD + '\n"999","2026-0')
r = subprocess.run([sys.executable, os.path.join(HERE, 'analyze.py'), work, STATIONS], capture_output=True, text=True)
check('a cut page stops the run', (r.returncode != 0, 'cut short' in (r.stderr + r.stdout)), (True, True))

print(f'selftest: {CHECKS[0]} checks, {len(FAILS)} failures')
for f in FAILS:
    print('  FAIL', f)
sys.exit(1 if FAILS else 0)
