"""Self-test of soda.py with no network: the web call is replaced by a fake. Run: python selftest_soda.py

Checks the rules the spec's section 4 sets and the 2026-12-15 fix: the header sent, the 4 s gap, the cap of 60, the
STOP file at a 403 or 429, one retry of a 503, and that a body cut short is never taken for a page.
"""
import importlib.util
import io
import os
import sys
import tempfile
import urllib.error

HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('soda', os.path.join(HERE, 'soda.py'))
soda = importlib.util.module_from_spec(spec)
spec.loader.exec_module(soda)

HEAD = b'"unique_key","created_date"\n'
FAILS = []


def check(name, got, want):
    if got != want:
        FAILS.append(f'{name}: got {got!r}, want {want!r}')


class Body:
    """A fake response: yields the chunks, then raises `boom` if one is given."""
    status = 200

    def __init__(self, chunks, boom=None):
        self.chunks, self.boom = list(chunks), boom

    def read(self, n):
        if self.chunks:
            return self.chunks.pop(0)
        if self.boom:
            raise self.boom
        return b''

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False


def run(script, cmd, arg=None):
    """Run soda's main() in a fresh folder against a scripted list of answers. -> (folder, requests seen, sleeps)."""
    work = tempfile.mkdtemp(prefix='soda-selftest-')
    seen, sleeps, clock = [], [], [1000.0]
    answers = list(script)

    def fake_open(req, timeout=None):
        seen.append((req.full_url, dict(req.header_items())))
        a = answers.pop(0)
        if isinstance(a, int):
            raise urllib.error.HTTPError(req.full_url, a, 'x', {}, io.BytesIO(b'{"message":"x"}'))
        return a

    def fake_sleep(s):
        sleeps.append(round(s, 3))
        clock[0] += s

    soda.urllib.request.urlopen = fake_open
    soda.time.sleep = fake_sleep
    soda.time.time = lambda: clock[0]
    sys.argv = ['soda.py', work, cmd] + ([arg] if arg else [])
    code = 0
    try:
        soda.main()
    except SystemExit as e:
        code = e.code
    return work, seen, sleeps, code


def rows(n, first):
    return b''.join(b'"%d","x"\n' % (first + i) for i in range(n))


# 1. two pages: a full one, then a short one that ends the run
soda.PAGE = 3
work, seen, sleeps, code = run([Body([HEAD, rows(3, 100)]), Body([HEAD + rows(1, 200)])], 'rows-all')
check('1 requests', len(seen), 2)
check('1 user agent', seen[0][1].get('User-agent'), 'tattletale-nyc')
check('1 host', all(u.startswith('https://data.cityofnewyork.us/resource/erm2-nwe9.') for u, _ in seen), True)
check('1 second page starts after the last key', "unique_key%20%3E%20%27102%27" in seen[1][0], True)
check('1 gap of 4 s before the second request', sleeps, [4.0])
check('1 files', sorted(os.listdir(os.path.join(work, 'raw'))), ['01-rows-after-0.csv', '02-rows-after-102.csv'])
check('1 exit', code, 0)

# 2. a page cut short by a time-out: not a page, retried once after 60 s, then the run goes on
work, seen, sleeps, code = run([Body([HEAD, rows(2, 100)], TimeoutError('read timed out')),
                                Body([HEAD, rows(3, 100)]), Body([HEAD])], 'rows-all')
names = sorted(os.listdir(os.path.join(work, 'raw')))
check('2 files', names, ['01-rows-after-0.csv.partial', '02-rows-after-0-retry.csv', '03-rows-after-102.csv'])
check('2 the retry asks for the same page', seen[0][0], seen[1][0])
check('2 waits', sleeps, [60, 4.0])
log = open(os.path.join(work, 'requests.log'), encoding='utf-8').read().splitlines()
check('2 log lines', len(log), 3)
check('2 the cut is in the log', 'ERR TimeoutError' in log[0], True)
check('2 exit', code, 0)

# 3. cut short twice: the run stops, and nothing short is left under a page's name
work, seen, sleeps, code = run([Body([HEAD, rows(2, 100)], TimeoutError('t')), Body([HEAD, rows(1, 100)], OSError('reset'))],
                               'rows-all')
check('3 files', sorted(os.listdir(os.path.join(work, 'raw'))),
      ['01-rows-after-0.csv.partial', '02-rows-after-0-retry.csv.partial'])
check('3 exit', code, 'stopped: status 0')

# 4. a 200 body that stops in the middle of a line, with no error raised
work, seen, sleeps, code = run([Body([HEAD, b'"100","x"\n"10']), Body([HEAD, rows(2, 100)])], 'rows-all')
check('4 files', sorted(os.listdir(os.path.join(work, 'raw'))), ['01-rows-after-0.csv.partial', '02-rows-after-0-retry.csv'])
check('4 exit', code, 0)

# 5. a 503 is retried once after 60 s; a second 503 stops the run
work, seen, sleeps, code = run([503, 503], 'rows-all')
check('5 requests', len(seen), 2)
check('5 waits', sleeps, [60, 4.0][:1])
check('5 exit', code, 'stopped: status 503')

# 6. a 429 writes STOP, is not retried, and the next run refuses to start
work, seen, sleeps, code = run([429], 'rows-all')
check('6 requests', len(seen), 1)
check('6 stop file', os.path.exists(os.path.join(work, 'STOP')), True)
check('6 exit', code, 'stopped: status 429')
sys.argv = ['soda.py', work, 'count']
try:
    soda.main()
    check('6 second run', 'ran', 'refused')
except SystemExit as e:
    check('6 second run refuses', str(e.code).startswith('STOP file present'), True)

# 7. a 403 does the same
work, seen, sleeps, code = run([403], 'doi')
check('7 stop file', os.path.exists(os.path.join(work, 'STOP')), True)

# 8. the cap: with 60 lines in the log, no request is made
work = tempfile.mkdtemp(prefix='soda-selftest-')
open(os.path.join(work, 'requests.log'), 'w', encoding='utf-8').write('x\n' * 60)
called = []
soda.urllib.request.urlopen = lambda *a, **k: called.append(1)
sys.argv = ['soda.py', work, 'count']
try:
    soda.main()
except SystemExit as e:
    check('8 cap message', e.code, 'cap reached: 60 requests')
check('8 no request past the cap', called, [])

# 9. the limits themselves, and the window
check('9 cap', soda.CAP, 60)
check('9 gap', soda.GAP_S, 4.0)
check('9 window', soda.W12, ('2025-12-01T00:00:00', '2026-11-30T23:59:59'))
check('9 every url is on the one host', all(u.startswith('https://data.cityofnewyork.us/resource/erm2-nwe9.')
      for u in (soda.rows_url('0'), soda.years_url(), soda.texts_url(), soda.doi_url(), soda.count_url(), soda.check_url())), True)

print(f'selftest_soda: {len(FAILS)} failures')
for f in FAILS:
    print('  FAIL', f)
sys.exit(1 if FAILS else 0)
