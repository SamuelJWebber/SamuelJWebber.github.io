"""Polite requests to NYC Open Data for the closures study (STUDY-SPEC.md, section 4).

usage:  python soda.py WORKDIR rows [AFTER_KEY]   one page of W12 rows (50,000), CSV, keys after AFTER_KEY
        python soda.py WORKDIR rows-all           every page of W12 rows, one after another
        python soda.py WORKDIR rows-months [YYYY-MM]   the same rows, one month of logging at a time (from YYYY-MM on)
        python soda.py WORKDIR years [YEAR]       S5/S15 grouped by year (one year if YEAR is given)
        python soda.py WORKDIR texts [YEAR]       S8 month x exact closing text (one year if YEAR is given)
        python soda.py WORKDIR doi                S21 DOI check on 2020-01-01 to 2022-08-30
        python soda.py WORKDIR count [NAME]       W12: rows, closed rows, lowest and highest key (is paging complete?)
        python soda.py WORKDIR check              W12 by descriptor, counted by the server (a second way for S1, S15)

Rules it enforces: only data.cityofnewyork.us, plain GET, User-Agent "tattletale-nyc", no token; at least 4 s between
requests (also across runs); at most 60 requests in WORKDIR/requests.log; a STOP file after the first 403 or 429; a
503 is retried once after 60 s. Every request is logged: time, number, status, bytes, URL. Bodies stream to
WORKDIR/raw/NN-name.(csv|json).

Added 2026-12-15, before the first request of that day: a body that is cut short (time-out, dropped connection, or a
CSV that does not end in a line break) is not a page. Its file is renamed NN-name.csv.partial, which analyze.py does
not read, the caller gets status 0, and it is retried once after 60 s like a 503. As found, such a body was logged as
200 and rows-all took the short page for the last one: that is how the download of 2026-12-10 ended at its 7th
request without an error. Also added: the commands count and check.
"""
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone

BASE = 'https://data.cityofnewyork.us/resource/erm2-nwe9'
UA = 'tattletale-nyc'
CAP = 60
GAP_S = 4.0
PAGE = 50000

W12 = ("2025-12-01T00:00:00", "2026-11-30T23:59:59")
WY = ("2020-01-01T00:00:00", "2026-11-30T23:59:59")
WD = ("2020-01-01T00:00:00", "2022-08-30T23:59:59")

DESC = ("case(descriptor='Blocked Bike Lane','BL',descriptor='Double Parked Blocking Traffic','DT',"
        "descriptor='Blocked Hydrant','HY',descriptor='Blocked Crosswalk','CW',descriptor='Blocked Sidewalk','SW',"
        "descriptor='Posted Parking Sign Violation','PS',descriptor='Double Parked Blocking Vehicle','DV',"
        "descriptor='Parking Permit Improper Use','PP',true,'OT')")
_U = 'upper(resolution_description)'
CODE = ("case(resolution_description IS NULL,'0',"
        + ','.join(f"{_U} like '%{pat}%','{code}'" for pat, code in [
            ('ISSUED A SUMMONS', 'T'), ('MADE AN ARREST', 'A'), ('TOW TRUCK', 'W'),
            ('CORRECTED WITHOUT THE NEED', 'C'), ('UPON THEIR ARRIVAL', 'G1'), ('NO EVIDENCE OF', 'G2'),
            ('NOT NECESSARY', 'N'), ('JURISDICTION', 'J'), ('PROVIDED ADDITIONAL INFORMATION', 'R'),
            ('REPORT WAS PREPARED', 'P'), ('UNABLE TO GAIN ENTRY', 'E')])
        + ",true,'X')")
VISIT = f"case({_U} like '%RESPONDED TO THE COMPLAINT%','1',true,'0')"
SECS = ("(date_diff_d(date_trunc_ymd(closed_date),date_trunc_ymd(created_date))*86400"
        "+(date_extract_hh(closed_date)-date_extract_hh(created_date))*3600"
        "+(date_extract_mm(closed_date)-date_extract_mm(created_date))*60"
        "+(date_extract_ss(closed_date)-date_extract_ss(created_date)))")
BANDS = [(0, 'neg'), (60, 'a<1m'), (120, 'b1-2m'), (300, 'c2-5m'), (600, 'd5-10m'), (1800, 'e10-30m'),
         (3600, 'f30-60m'), (10800, 'g1-3h'), (43200, 'h3-12h'), (86400, 'i12-24h')]
BAND = ("case(closed_date IS NULL,'open'," + ','.join(f"{SECS}<{s},'{lab}'" for s, lab in BANDS) + ",true,'j24h+')")


def where(win, extra=''):
    w = f"complaint_type='Illegal Parking' AND created_date between '{win[0]}' and '{win[1]}'"
    return w + (' AND ' + extra if extra else '')


def url_for(fmt, params):
    return f"{BASE}.{fmt}?" + '&'.join(f"{k}={urllib.parse.quote(str(v), safe='')}" for k, v in params.items())


def rows_url(after, win=W12):
    sel = (f"unique_key,created_date,closed_date,resolution_action_updated_date,status,{DESC} as d,{CODE} as c,"
           f"{VISIT} as v,police_precinct,latitude,longitude")
    return url_for('csv', {'$select': sel, '$where': where(win, f"unique_key > '{after}'"),
                           '$order': 'unique_key', '$limit': PAGE})


def months():
    """The twelve months of W12 as (label, (first second, last second))."""
    out = []
    for y, m in [(2025, 12)] + [(2026, i) for i in range(1, 12)]:
        last = 31 if m in (1, 3, 5, 7, 8, 10, 12) else 30 if m != 2 else 28  # 2026 is not a leap year
        out.append((f'{y}-{m:02d}', (f'{y}-{m:02d}-01T00:00:00', f'{y}-{m:02d}-{last}T23:59:59')))
    return out


def years_url(year=None):
    win = (f"{year}-01-01T00:00:00", f"{year}-12-31T23:59:59" if year != 2026 else WY[1]) if year else WY
    sel = (f"date_extract_y(created_date) as y,{DESC} as d,{BAND} as b,count(*) as n,"
           "sum(case(date_extract_ss(closed_date)=0,1,true,0)) as cs0,"
           "sum(case(date_extract_ss(created_date)=0,1,true,0)) as ks0,"
           "sum(case(closed_date<created_date,1,true,0)) as neg")
    return url_for('json', {'$select': sel, '$where': where(win), '$group': 'y,d,b', '$limit': 5000})


def texts_url(year=None):
    win = (f"{year}-01-01T00:00:00", f"{year}-12-31T23:59:59" if year != 2026 else WY[1]) if year else WY
    return url_for('json', {'$select': 'date_trunc_ym(created_date) as m,resolution_description as t,count(*) as n',
                            '$where': where(win), '$group': 'm,t', '$order': 'm', '$limit': 5000})


def doi_url():
    s = lambda cond: f"sum(case({cond},1,true,0))"
    sel = (f"case(descriptor='Parking Permit Improper Use','PP',true,'OTHER') as g,count(*) as n,"
           f"count(closed_date) as nc,{s(SECS + '<0')} as neg,"
           f"{s(SECS + '<=300')} as le5,{s(SECS + '<360')} as lt6,{s(SECS + '<=600')} as le10,"
           f"{s(SECS + '<660')} as lt11,{s(SECS + '<=1200')} as le20,{s(SECS + '<1260')} as lt21")
    return url_for('json', {'$select': sel, '$where': where(WD), '$group': 'g', '$limit': 10})


def count_url():
    return url_for('json', {'$select': 'count(*) as n,count(closed_date) as nc,min(unique_key) as kmin,'
                                       'max(unique_key) as kmax', '$where': where(W12), '$limit': 10})


def check_url():
    s = lambda cond: f"sum(case({cond},1,true,0))"
    sel = (f"{DESC} as d,count(*) as n,count(closed_date) as nc,{s(SECS + '<0')} as neg,{s(SECS + '<60')} as u1,"
           f"{s(SECS + '<120')} as u2,{s(SECS + '<300')} as u5,{s(SECS + '>=10800')} as o3h,"
           f"{s('date_extract_ss(closed_date)=0')} as cs0,{s('date_extract_ss(created_date)=0')} as ks0,"
           + s(_U + " like '%RESPONDED TO THE COMPLAINT%'") + " as vis")
    return url_for('json', {'$select': sel, '$where': where(W12), '$group': 'd', '$limit': 50})


def get(workdir, name, url):
    """One logged GET. Returns (status, bytes, path). Refuses past the cap, after a STOP, or off the domain."""
    assert url.startswith(BASE), url
    log, stop, last = (os.path.join(workdir, f) for f in ('requests.log', 'STOP', '.last-request'))
    os.makedirs(os.path.join(workdir, 'raw'), exist_ok=True)
    if os.path.exists(stop):
        sys.exit('STOP file present: ' + open(stop, encoding='utf-8').read())
    n = sum(1 for _ in open(log, encoding='utf-8')) if os.path.exists(log) else 0
    if n >= CAP:
        sys.exit(f'cap reached: {n} requests')
    wait = (float(open(last).read()) if os.path.exists(last) else 0) + GAP_S - time.time()
    if wait > 0:
        time.sleep(wait)
    nn = f'{n + 1:02d}'
    path = os.path.join(workdir, 'raw', f"{nn}-{name}.{'csv' if '.csv?' in url else 'json'}")
    t0 = datetime.now(timezone.utc).isoformat(timespec='seconds')
    status, size, err = 0, 0, ''
    req = urllib.request.Request(url, headers={'User-Agent': UA, 'Accept': '*/*'})
    try:
        with urllib.request.urlopen(req, timeout=300) as res, open(path, 'wb') as out:
            status = res.status
            while True:
                chunk = res.read(1 << 16)
                if not chunk:
                    break
                out.write(chunk)
                size += len(chunk)
    except urllib.error.HTTPError as e:
        status = e.code
        body = e.read()
        size = len(body)
        open(path, 'wb').write(body)
    except Exception as e:  # network error: logged, counts against the cap
        err = repr(e)[:200]
    if not err and status == 200 and path.endswith('.csv'):
        with open(path, 'rb') as f:
            f.seek(0, os.SEEK_END)
            if f.tell():
                f.seek(-1, os.SEEK_END)
                if f.read(1) != b'\n':
                    err = 'body does not end in a line break'
    if err and os.path.exists(path):  # cut short: not a page
        os.replace(path, path + '.partial')
        path += '.partial'
    open(last, 'w').write(str(time.time()))
    with open(log, 'a', encoding='utf-8', newline='\n') as f:
        f.write(f"{t0}\t{nn}\t{status}\t{size}\t{url}{chr(9) + 'ERR ' + err if err else ''}\n")
    if status in (403, 429):
        open(stop, 'w', encoding='utf-8').write(f'{status} at {t0} on request {nn}\n')
    print(f'{nn} {status} {size} bytes -> {os.path.basename(path)} {err}', flush=True)
    return (0 if err else status), size, path


def polite(workdir, name, url):
    """get(), and one retry after 60 s on a 503 or on a body that was cut short (status 0)."""
    st, size, path = get(workdir, name, url)
    if st in (503, 0):
        time.sleep(60)
        st, size, path = get(workdir, name + '-retry', url)
    return st, size, path


def last_key(path):
    with open(path, encoding='utf-8') as f:
        lines = [l for l in f.read().splitlines() if l.strip()]
    return len(lines) - 1, (lines[-1].split(',')[0].strip('"') if len(lines) > 1 else None)


def main():
    workdir, cmd, arg = sys.argv[1], sys.argv[2], (sys.argv[3] if len(sys.argv) > 3 else None)
    if cmd == 'rows':
        polite(workdir, f'rows-after-{arg or 0}', rows_url(arg or '0'))
    elif cmd == 'rows-all':
        after = arg or '0'
        while True:
            st, _, path = polite(workdir, f'rows-after-{after}', rows_url(after))
            if st != 200:
                sys.exit(f'stopped: status {st}')
            n, key = last_key(path)
            print(f'   {n} rows, last key {key}', flush=True)
            if n < PAGE or not key:
                break
            after = key
    elif cmd == 'rows-months':
        for label, win in months():
            if arg and label < arg:
                continue
            after = '0'
            while True:
                st, _, path = polite(workdir, f'rows-after-{after}-m{label}', rows_url(after, win))
                if st != 200:
                    sys.exit(f'stopped: status {st} in {label}')
                n, key = last_key(path)
                print(f'   {label}: {n} rows, last key {key}', flush=True)
                if n < PAGE or not key:
                    break
                after = key
    elif cmd == 'years':
        polite(workdir, f"years{'-' + arg if arg else ''}", years_url(int(arg) if arg else None))
    elif cmd == 'texts':
        polite(workdir, f"texts{'-' + arg if arg else ''}", texts_url(int(arg) if arg else None))
    elif cmd == 'doi':
        polite(workdir, 'doi', doi_url())
    elif cmd == 'count':
        polite(workdir, arg or 'count', count_url())
    elif cmd == 'check':
        polite(workdir, 'check', check_url())
    elif cmd == 'show':
        for u in (rows_url('0'), years_url(), texts_url(), doi_url(), count_url(), check_url()):
            print(len(u), u[:300], '...')
    else:
        sys.exit(__doc__)


if __name__ == '__main__':
    main()
