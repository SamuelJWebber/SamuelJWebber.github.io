# Results: what the city's own data shows about NYPD's closings of illegal-parking complaints

Spec: `STUDY-SPEC.md`, committed alone as 1653c33 on 2026-12-10 before any request of the study. Readings 1 and 2
(committed cbc5d69; their date rests on a file time, see the note in the spec), Deviation 1 (cbc5d69), Reading 3
(0cf1fc0, whose point 8 the spec also names Deviation 2) and Deviation 3 (1a8cc1d) were all committed before the
table they touch was computed; Deviation 4 was made after the tables were seen. Source: NYC Open Data
`erm2-nwe9`, complaint type Illegal Parking. **Snapshot: 2026-12-15, 13:53 to 14:13 New York time** (the spec said
2026-12-10). 27 requests, listed below. Every table S1 to S23 is computed. Proof level of every figure: **seen on the data** (the
city's public table as it stood that afternoon). The counts behind every table are in `STUDY-RESULTS.json`.
A figure or table marked **"looked at afterwards, not in the spec"** was computed after the tables had been seen, by
`afterwards.py` on the same rows; it is not part of the pre-registered study.

## In plain words (the least flattering figure of each range first)
"Least flattering" = least support for the idea that closings are implausible. Window: complaints logged 2025-12-01
to 2026-11-30. "The eight" are the kinds of complaint the app files. Shares are of closed complaints.
1. **Closings within minutes are rare.** The eight: under 1 minute 0.25% (1,390 of 558,410), under 2 minutes 0.75%
   (4,178), under 5 minutes 2.1% (11,684). Under 5 minutes by kind: double parked blocking a vehicle 0.34% (62 of
   18,172), hydrant 0.48% (844 of 175,146), bike lane 1.6% (312 of 19,883), sidewalk 8.7% (7,879 of 90,691).
   27.7% (154,672) took 3 hours or more; the middle one took 88 minutes.
2. **Nearly two thirds of those under 5 minutes (65.3%, 7,633 of 11,684) are within 100 m of seven police
   station houses**: 23.5% of closings there (of 32,451); elsewhere 0.77% (4,029 of 522,635), 0.68% without the
   77 busiest places.
3. **"Police responded" entered soon after logging, away from station houses: within 1 minute 0.06%** (285 of
   514,327, in 53 of 77 precincts), **within 2 minutes 0.19%** (970, in 71), within 5 minutes 0.74% (3,782, in 76).
   It cannot show that nobody came.
4. **Results are entered in batches.** One precinct, within 60 seconds: at 10 or more places 12 times, at 5 or more
   464 times, at 3 or more 11,930 times (41,850 complaints, 6.8% of 614,882 "responded" closings). Only 113 of
   those (0.95%) hold a result entered under 2 minutes after logging, 263 (2.2%) under 5 minutes; typed in after
   real visits looks the same.
   Chance alone gives some of these (looked at afterwards, not in the spec): with each closing time moved at random
   by up to 5 minutes inside its precinct, the same rule finds about 4,670 at 3 or more places, 135 at 5 or more
   and 2 at 10 or more; moved by up to 30 minutes, about 1,530, 23 and 0.
5. **The times are not rounded by hand**: :00 seconds in 1.65% of closings (10,411 of 629,722; 1 in 60 is 1.67%).
6. **The words.** Summons 23.8% (133,130 of 558,410; bike lane 7.6%, 1,516 of 19,883); "observed no criminal
   violation upon their arrival" 28.0%; "corrected without the need to issue a summons" 18.6%; "police action was
   not necessary" 14.8%; "no evidence of a criminal violation at that time" 13.1%. Texts in use since 2025-11 (S8).
7. **Another complaint at the same place within 60 minutes of a closing with one of those four texts.** Away from
   the seven listed station houses (looked at afterwards, not in the spec): double parked blocking a vehicle 1.1%
   (156 of 14,353), sidewalk 2.6% (1,264 of 48,113), the eight 3.0% (11,368 of 380,867). As the spec defined it,
   over all places: bike lane 1.9% (341 of 18,027), the eight 9.6% (39,843 of 413,017); 28,475 of those 39,843 are
   at the seven station houses, where 88.6% of such closings (of 32,150) were followed by another complaint within
   the hour (sidewalk 91.3%). Not shown: same car.
8. **When a later look can come after the closing**: 5.0% of those closings (20,965 of 415,651) were entered
   within 10 minutes of logging, 35.3% within an hour, 69.1% within 3 hours; half took 96 minutes or more.
9. **Earlier work.** The 2024 inspector general's report (DOI), Table 12: 15.3% of illegal-parking complaints
   closed in "20 minutes or less" (118,795), in a window that began on 2019-06-16. Its text's "nearly a quarter"
   equals the sum of the table's three rows (2.1 + 5.6 + 15.3 = 23.0%). This table starts on 2020-01-01, after
   DOI's window began; on the part of DOI's window it holds (2020-01-01 to 2022-08-30) it gives 17.1% closed in 20
   minutes or less (132,344 of 775,269), a running total like DOI's row. Under 5 minutes, all illegal parking:
   3.4% in 2020 (6,657 of 194,277), 2.0% in 2026 (11,936 of 585,561).
A closing time is when a result was entered. Nothing here says an officer did or did not come.

## The three headline figures, counted a second way
| figure | `analyze.py` | second way | agree |
|---|--:|--:|---|
| The eight, closed under 5 minutes (S1) | 11,684 of 558,410 | `second_way.py`: 11,684 of 558,410; the city's server, one grouped request: 11,684 of 558,410 | yes |
| "Responded" closings away from station houses, under 2 minutes (S13) | 970 of 514,327 | `second_way.py`: 970 of 514,327 | yes |
| Batches at three or more places (S14) | 11,930 batches, 41,850 complaints | `second_way.py`: 11,930 and 41,850 | yes |

`second_way.py` is plain Python and shares no code with `analyze.py`. Further checks, in the last section: the
server's own count of the window, before and after the download (629,843 complaints, 629,722 closed, both times,
and in the rows); every descriptor's counts against one grouped request; the closing codes against the exact texts
coded here; the 2026 rows against the server's bands. No difference in any of them.

## Against earlier work (S21, S22)
- **DOI 2024, Tables 12 and 13.** DOI's Table 12 (illegal parking generally; complaints from 2019-06-16 to
  2022-08-30, its footnote 91) gives 2.1% closed in "5 minutes or less" (16,412), 5.6% in "10 minutes or less"
  (43,410) and 15.3% in "20 minutes or less" (118,795). Its text's "nearly a quarter" closed in 20 minutes or less
  equals the sum of the three rows (2.1 + 5.6 + 15.3 = 23.0%); for placards, Table 13's rows (2.5, 5.8, 14) add to
  22.3%, which its text calls "approximately 23 percent". This table holds complaints from 2020-01-01 only, so it
  covers the part of DOI's window from 2020-01-01 to 2022-08-30, not its first six and a half months. On that part
  it gives 2.9% closed in 5 minutes or less (22,147 of 775,269), 6.7% in 10 (51,886) and 17.1% in 20 (132,344),
  each a running total, as the headings of DOI's rows read. DOI's rows are nearer these running totals (3.6 points
  apart in all) than the separate bands 2.9, 3.8, 10.4 (7.4 points), the test the spec set (S21). For placards
  (Table 13) the two readings are equally far, 6.1 points each. All of this takes "N minutes or less" as up to N:00;
  taken as whole minutes the totals are 3.6%, 7.6% and 18.2%, and the running totals are again the nearer. The
  windows differ, so the check is not like for like.
- **Streetsblog 2021** reported blocked-bike-lane closings in under 5 minutes rising from 1% to 6% between 2016
  and 2021. This table: 4.5% in 2020 (373 of 8,255), 6.2% in 2021 (822 of 13,362), then 1.1% in 2025 and 1.6% in
  2026. The 78th Precinct, which the article put at 16% for its own set of complaint kinds, has 2.5% in this
  window (300 of 11,949, the eight).

## Readings and Deviations (named and ordered as in `STUDY-SPEC.md`, with the commit that put each there)
- **Reading 1** and **Reading 2** (2026-12-10, dated by a file time; committed 2026-12-15 in cbc5d69, before any
  request of that day): choices the spec left open; Reading 2 adds table S23.
- **Deviation 1** (2026-12-15, before any number was seen; cbc5d69, before the first request): rows and grouped
  tables fetched on 12-15, not 12-10. Reason: the 12-10 download stopped part-way; one snapshot of one day.
- **Reading 3** (2026-12-15, about 14:00, before the code ran on any real row; 0cf1fc0 at 13:59:32): nine points.
  By the files' times on disk, it was committed 3 to 6 minutes after the server's first three files had arrived
  (the window's count 13:53:42, the check by descriptor 13:54:20, the yearly bands that S5 is computed from
  13:56:42) and a minute before the texts file for S8 (14:00:39): no table had been computed from them (the first
  analysis output folder was made at 13:59:46), but that no number in them had been seen cannot be shown.
- **Deviation 3** (2026-12-15, 14:07, before any row was fetched; 1a8cc1d at 14:07:11): the rows were fetched one
  month of logging at a time, not paged across the year. Reason: the year-wide page (request 06) got no byte in 300
  seconds. Same rows, same limits; the total equals the server's count.
- **Deviation 2** (a name only, for point 8 of Reading 3, which was committed in 0cf1fc0; the section giving the name
  was added to the spec in 0571e47 at 14:23, after the tables were seen): the grouped requests were sent before the
  rows, and two requests not in the plan were added (`count`, `check`). Reason: the session had a fixed end; the
  checks. Effect: the tables the server counts (S5, S8, S9 by year, S15 by year, S21, S22) were seen about fifteen
  minutes before the row tables were computed. What changed in `analyze.py` in between, all in the commit history:
  the "shows / cannot show" notes, the checks section, less memory. No rule of a table and no figure: every check
  the self-test held before still passed after.
- **Deviation 4** (2026-12-15, about 14:15, after the row tables were seen; in the spec since 0571e47 at 14:23): one
  row was removed from S17, "All Illegal Parking". It repeated the "All eight" row figure for figure, because S17's
  closings are the eight's. No figure changed.
- **After the tables** (2026-12-15, in the spec since 0571e47): the self-test was made stricter; the analysis was
  not changed (see "Scripts").
- Memory was measured on pages of the unfinished 12-10 download before the full run (brief's rule for a shared
  laptop); those outputs were deleted unread. Peak memory of the full run: 309 MB.
- **What the spec got wrong, reported as found, not repaired:** its closing codes were written from the texts in
  use since November 2025. For 2020 to 2025 they put the two commonest older texts under "other" (S8). The codes
  were not rewritten after seeing this; S8's table of exact texts lets a reader regroup them.

## Outside check (2026-12-15)
**Who.** A reviewer who built none of the study (a separate Claude Opus session), on the results as of commit
7b25fc0, read-only, with scripts of its own that import neither `analyze.py` nor `second_way.py`, on the same rows.
It made no request to the city's server.

**Recomputed and matched** (seen on the data): the rows (20 files, 629,843 rows and as many distinct keys, 629,722
closed, equal to the server's count before and after); S1 for the eight (under 1, 2 and 5 minutes, over 3 hours, the
median) and its hydrant, bike lane and sidewalk figures; S6's codes; S10 and S11; S13 (all three thresholds and the
precinct counts); S14 (batches, complaints, strong batches, precincts); S15's closings on :00 seconds; S17 as the
spec defines it; S18; the closing-code order in `soda.py`; daylight saving (no row near a threshold); every figure
cited in `EVIDENCE-DESIGN.md` section 5. It also read the commit order of the spec, the Readings, the Deviations
and the first data, and found no local path, name or e-mail in the folder.

**What it found, and what was changed in answer** (each change in its own commit, all made after the tables had
been seen; the two added tables are marked "looked at afterwards, not in the spec"):
1. S17's "another complaint at the same place within 60 minutes" is mostly seven station houses: 28,475 of the
   39,843. Added: S17 split by place (street 3.0%, at the seven station houses 88.6%). Summary item 7 and
   `EVIDENCE-DESIGN.md` section 1 now give the street figure first; the sidewalk 37.3% is split (street 2.6%,
   station houses 91.3%).
2. Summary item 9 did not give DOI's own figure. It now quotes Table 12's 15.3% in "20 minutes or less", says that
   the report's "nearly a quarter" equals the sum of its three rows (23.0%), and names both windows.
3. "Results are entered in batches" had no chance baseline. Added: S14 against chance, and one sentence in item 4.
4. Deviation 4 was in the results only (it reached the spec in 0571e47, after the commit reviewed), and the results
   named the Readings and Deviations differently from the spec. They now use the spec's names and order; a dated note
   in the spec says when Deviations 2 and 4 entered it.
5. "Least flattering first" was broken in summary items 1, 3, 4 and 7. Each now leads with its lowest figure.
6. Reading 3 was committed after the server's first files had arrived: said under Reading 3 above and in a dated note
   in the spec. "Two thirds" is now "nearly two thirds" (65.3%).

Both added tables were computed again by `afterwards.py`, not copied from the review. The S17 split's counts of
later complaints equal the reviewer's; its denominators differ by 2, because the reviewer measured the 100 m from the
rounded place and the study from the published point (no printed share changes). The reviewer's chance counts fall
within the range of the five seeds used here. One reading of the review was corrected: the texts file arrived at
14:00:39, after Reading 3 was committed, not at 13:56:42 (the time its request started).

**What the check did not reach:** S3, S4, S7, S9, S12, S16, S19, S20 (whose totals it checked only by addition) and
S23; `PRIOR-ART.md` and the Streetsblog comparison (S22) against their sources; the self-tests, which it did not
run (they were run after each change above: `selftest.py` 76 checks and `selftest_soda.py`, no failures;
fixture-proven).

## Scripts
`soda.py` (the requests; `selftest_soda.py`, no network), `analyze.py` (the tables; `selftest.py`, seventeen
hand-made rows whose answers were worked out by hand, 76 checks), `second_way.py`. Both self-tests pass:
fixture-proven. Sixteen deliberate breakages of `analyze.py` (a threshold, a window, a radius, a code order, one at
a time) each make `selftest.py` fail; two of them, the 100 m station radius and the 150 m search radius, did not
until a row was moved and a row was added on 2026-12-15 after the tables were computed (the analysis itself was
not changed by that). Raw rows are not in this repository. `afterwards.py` (added 2026-12-15, after the tables were
seen) computes the tables marked "looked at afterwards, not in the spec"; it checks its totals against the printed
tables before it prints anything.
To reproduce: `python soda.py WORKDIR count count-before`, `check`, `years`, `texts`, `doi`, `rows-months`,
`count count-after`; then `python analyze.py WORKDIR ../../geo/station-houses.json`.

## How to read the tables
- **W12**: complaints logged 2025-12-01 to 2026-11-30. **All eight**: the eight descriptors the app files (blocked
  bike lane, double parked blocking traffic, blocked hydrant, blocked crosswalk, blocked sidewalk, posted parking
  sign violation, double parked blocking vehicle, parking permit improper use).
- **Codes** are this study's names for the city's closing texts, by the words each text holds: **T** "issued a
  summons"; **A** "made an arrest"; **W** "tow truck"; **C** "the condition was corrected without the need to issue
  a summons or effect an arrest"; **G1** "observed no criminal violation upon their arrival"; **G2** "with the
  information available observed no evidence of a criminal violation at that time"; **N** "police action was not
  necessary"; **J** not under NYPD's jurisdiction; **R** "provided additional information below"; **P** "a report
  was prepared"; **E** "unable to gain entry"; **X** any other text; **0** no text. The spec calls G1, G2, N and C
  "contradicted labels" and G1, G2, N "gone or no action"; those are the spec's names, not the city's words. None
  of the four texts says the car had gone, and illegal parking is not a crime.
- **Visit text**: the closing text holds "responded to the complaint". **Place**: the published coordinates
  rounded to 5 decimals. **Station house**: within 100 m of one of seven listed station houses; **street**: has a
  place and is not at one of them.
- A cell "2.1 (11,684)" is a share in percent and its count; the denominator is the "closed" column of the row
  unless the heading names another. "Under X" is fewer than 60 X seconds from the logging time to the closing time.

## Requests made on 2026-12-15 (all to data.cityofnewyork.us, one at a time, at least 4 s apart)

| no. | time (UTC) | what | status | bytes | note |
|--:|---|---|--:|--:|---|
| 01 | 18:53:35 | count-before | 200 | 67 |  |
| 02 | 18:53:46 | check | 200 | 1,190 |  |
| 03 | 18:54:24 | years | 200 | 50,006 |  |
| 04 | 18:56:45 | texts | 200 | 199,016 |  |
| 05 | 19:00:43 | doi | 200 | 271 |  |
| 06 | 19:01:24 | rows, first page of the whole window | 0 | 0 | no byte in 300 s (time-out); not retried, see Deviation 3 |
| 07 | 19:07:17 | rows-after-0-m2025-12 | 200 | 7,352,978 |  |
| 08 | 19:07:29 | rows-after-0-m2026-01 | 200 | 8,111,134 |  |
| 09 | 19:07:56 | rows-after-0-m2026-02 | 200 | 7,954,848 |  |
| 10 | 19:08:46 | rows-after-0-m2026-03 | 200 | 8,325,392 |  |
| 11 | 19:08:58 | rows-after-68499242-m2026-03 | 200 | 683,327 |  |
| 12 | 19:09:06 | rows-after-0-m2026-04 | 200 | 8,323,806 |  |
| 13 | 19:09:25 | rows-after-68836278-m2026-04 | 200 | 239,485 |  |
| 14 | 19:09:31 | rows-after-0-m2026-05 | 200 | 8,326,282 |  |
| 15 | 19:09:42 | rows-after-69156043-m2026-05 | 200 | 1,061,647 |  |
| 16 | 19:09:51 | rows-after-0-m2026-06 | 200 | 8,328,769 |  |
| 17 | 19:10:15 | rows-after-69506747-m2026-06 | 200 | 1,114,042 |  |
| 18 | 19:10:23 | rows-after-0-m2026-07 | 200 | 8,167,295 |  |
| 19 | 19:10:33 | rows-after-0-m2026-08 | 200 | 8,325,507 |  |
| 20 | 19:11:04 | rows-after-70253446-m2026-08 | 200 | 202,433 |  |
| 21 | 19:11:10 | rows-after-0-m2026-09 | 200 | 8,323,348 |  |
| 22 | 19:11:47 | rows-after-70582084-m2026-09 | 200 | 545,810 |  |
| 23 | 19:11:53 | rows-after-0-m2026-10 | 200 | 8,324,695 |  |
| 24 | 19:12:05 | rows-after-70910024-m2026-10 | 200 | 1,616,269 |  |
| 25 | 19:12:12 | rows-after-0-m2026-11 | 200 | 8,324,722 |  |
| 26 | 19:12:25 | rows-after-71267502-m2026-11 | 200 | 1,215,488 |  |
| 27 | 19:12:35 | count-after | 200 | 67 |  |

# The tables

W12 rows: 629,843 Illegal Parking complaints logged 2025-12-01 to 2026-11-30, from 20 files. Closed: 629,722. With a place: 625,744. With a precinct: 625,706. App descriptors (all eight): 558,515.

## S1. Minutes from logging to closing, by descriptor (W12; shares of closed complaints)

*Shows:* the time between the logging time and the closing time the city publishes for a complaint. *Cannot show:* whether or when an officer came: the closing time is when a result was entered.

| group | logged | closed | open | closed before logged | % under 1 min | % under 2 min | % under 5 min | % under 10 min | % under 30 min | % under 60 min | % over 3 h | % over 12 h | % over 24 h | median min |
|---|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|
| Blocked Bike Lane | 19,884 | 19,883 | 1 | 0 | 0.08 (15) | 0.36 (72) | 1.6 (312) | 4.1 (819) | 22.6 (4,503) | 46.7 (9,287) | 16.9 (3,360) | 1.0 (207) | 0.11 (22) | 65.7 |
| Double Parked Blocking Traffic | 34,277 | 34,267 | 10 | 0 | 0.06 (19) | 0.18 (63) | 0.79 (272) | 2.3 (783) | 16.3 (5,579) | 36.3 (12,442) | 27.0 (9,261) | 2.6 (898) | 0.31 (106) | 89.1 |
| Blocked Hydrant | 175,182 | 175,146 | 36 | 0 | 0.03 (54) | 0.12 (203) | 0.48 (844) | 1.6 (2,804) | 13.0 (22,765) | 30.8 (54,026) | 33.6 (58,798) | 4.7 (8,157) | 0.57 (990) | 108.6 |
| Blocked Crosswalk | 39,811 | 39,806 | 5 | 0 | 0.03 (11) | 0.11 (45) | 0.58 (231) | 1.9 (769) | 14.4 (5,732) | 34.2 (13,603) | 29.0 (11,536) | 3.3 (1,312) | 0.40 (158) | 94.9 |
| Blocked Sidewalk | 90,711 | 90,691 | 20 | 0 | 1.2 (1,087) | 3.5 (3,169) | 8.7 (7,879) | 14.0 (12,685) | 29.8 (27,034) | 49.4 (44,788) | 20.9 (18,966) | 2.3 (2,120) | 0.30 (271) | 61.1 |
| Posted Parking Sign Violation | 155,046 | 155,020 | 26 | 0 | 0.10 (159) | 0.31 (474) | 1.1 (1,664) | 2.8 (4,307) | 16.6 (25,748) | 37.1 (57,572) | 26.3 (40,738) | 2.9 (4,437) | 0.41 (629) | 86.9 |
| Double Parked Blocking Vehicle | 18,177 | 18,172 | 5 | 0 | 0.01 (2) | 0.08 (15) | 0.34 (62) | 1.4 (261) | 14.6 (2,652) | 34.8 (6,316) | 27.9 (5,076) | 2.7 (483) | 0.25 (45) | 91.7 |
| Parking Permit Improper Use | 25,427 | 25,425 | 2 | 0 | 0.17 (43) | 0.54 (137) | 1.7 (420) | 4.0 (1,017) | 17.9 (4,561) | 37.6 (9,568) | 27.3 (6,937) | 3.2 (817) | 0.48 (123) | 86.4 |
| All eight | 558,515 | 558,410 | 105 | 0 | 0.25 (1,390) | 0.75 (4,178) | 2.1 (11,684) | 4.2 (23,445) | 17.7 (98,574) | 37.2 (207,602) | 27.7 (154,672) | 3.3 (18,431) | 0.42 (2,344) | 88.4 |
| All Illegal Parking | 629,843 | 629,722 | 121 | 0 | 0.23 (1,425) | 0.69 (4,343) | 2.0 (12,523) | 4.1 (25,602) | 17.4 (109,313) | 36.6 (230,315) | 28.7 (180,605) | 3.5 (21,776) | 0.45 (2,804) | 90.5 |

## S2. The same by closing code (all eight)

*Shows:* the time between the logging time and the closing time the city publishes for a complaint. *Cannot show:* whether or when an officer came: the closing time is when a result was entered.

| group | logged | closed | open | closed before logged | % under 1 min | % under 2 min | % under 5 min | % under 10 min | % under 30 min | % under 60 min | % over 3 h | % over 12 h | % over 24 h | median min |
|---|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|
| T ticketed (summons) | 133,130 | 133,130 | 0 | 0 | 0.02 (21) | 0.09 (116) | 0.39 (517) | 1.4 (1,930) | 17.7 (23,591) | 42.8 (57,039) | 18.0 (23,984) | 1.1 (1,407) | 0.14 (189) | 71.6 |
| A arrest | 80 | 80 | 0 | 0 | 0.00 (0) | 2.5 (2) | 2.5 (2) | 2.5 (2) | 3.8 (3) | 16.2 (13) | 52.5 (42) | 0.00 (0) | 0.00 (0) | 197.5 |
| W towed | 4 | 4 | 0 | 0 | 0.00 (0) | 0.00 (0) | 0.00 (0) | 0.00 (0) | 25.0 (1) | 25.0 (1) | 50.0 (2) | 0.00 (0) | 0.00 (0) | 128.8 |
| C corrected without a summons | 103,755 | 103,755 | 0 | 0 | 0.52 (539) | 1.6 (1,691) | 4.3 (4,462) | 7.6 (7,872) | 24.0 (24,887) | 44.5 (46,186) | 21.4 (22,160) | 1.9 (1,981) | 0.25 (256) | 70.4 |
| G1 no criminal violation upon their arrival | 156,467 | 156,467 | 0 | 0 | 0.03 (51) | 0.11 (166) | 0.36 (569) | 1.1 (1,784) | 9.2 (14,444) | 23.9 (37,318) | 40.7 (63,618) | 6.2 (9,712) | 0.74 (1,159) | 137.1 |
| G2 no evidence of a criminal violation at that time | 72,942 | 72,942 | 0 | 0 | 0.22 (163) | 0.65 (477) | 1.7 (1,243) | 3.6 (2,594) | 13.7 (9,994) | 28.7 (20,934) | 38.6 (28,144) | 5.1 (3,738) | 0.70 (514) | 125.3 |
| N police action not necessary | 82,487 | 82,487 | 0 | 0 | 0.72 (590) | 2.0 (1,650) | 5.6 (4,614) | 10.6 (8,715) | 28.7 (23,704) | 51.1 (42,189) | 17.4 (14,385) | 1.6 (1,324) | 0.21 (175) | 58.2 |
| J not NYPD jurisdiction | 4,528 | 4,528 | 0 | 0 | 0.31 (14) | 0.88 (40) | 3.1 (141) | 6.3 (284) | 21.3 (966) | 41.3 (1,870) | 24.9 (1,126) | 2.4 (109) | 0.53 (24) | 79.6 |
| R reviewed, information below | 3,835 | 3,835 | 0 | 0 | 0.21 (8) | 0.70 (27) | 2.5 (96) | 5.2 (201) | 21.6 (829) | 45.2 (1,732) | 20.4 (782) | 2.3 (88) | 0.42 (16) | 67.2 |
| P report prepared | 590 | 590 | 0 | 0 | 0.00 (0) | 0.00 (0) | 0.68 (4) | 2.0 (12) | 7.5 (44) | 21.4 (126) | 38.6 (228) | 7.1 (42) | 1.4 (8) | 138.9 |
| E unable to gain entry | 303 | 303 | 0 | 0 | 0.00 (0) | 0.33 (1) | 5.0 (15) | 6.9 (21) | 17.5 (53) | 31.0 (94) | 32.7 (99) | 4.6 (14) | 0.99 (3) | 104.8 |
| X other text | 289 | 288 | 1 | 0 | 1.4 (4) | 2.8 (8) | 7.3 (21) | 10.4 (30) | 19.8 (57) | 34.4 (99) | 35.4 (102) | 5.6 (16) | 0.00 (0) | 106.0 |
| 0 no text | 105 | 1 | 104 | 0 | 0.00 (0) | 0.00 (0) | 0.00 (0) | 0.00 (0) | 100.0 (1) | 100.0 (1) | 0.00 (0) | 0.00 (0) | 0.00 (0) | 22.4 |

## S3. By precinct (all eight; shares of closed complaints)

*Shows:* the time between the logging time and the closing time the city publishes for a complaint. *Cannot show:* whether or when an officer came: the closing time is when a result was entered.

| precinct | logged | closed | % under 2 min | % under 5 min | % over 3 h | median min |
|---|--:|--:|--:|--:|--:|--:|
| 1 | 6,584 | 6,581 | 0.30 (20) | 1.5 (96) | 9.3 (610) | 41.5 |
| 5 | 3,010 | 3,010 | 0.20 (6) | 1.00 (30) | 14.0 (422) | 56.1 |
| 6 | 1,837 | 1,837 | 0.44 (8) | 2.0 (37) | 1.7 (32) | 35.1 |
| 7 | 2,264 | 2,264 | 0.22 (5) | 1.2 (27) | 4.2 (96) | 42.3 |
| 9 | 2,619 | 2,619 | 0.19 (5) | 0.50 (13) | 15.8 (413) | 63.6 |
| 10 | 2,426 | 2,426 | 0.00 (0) | 0.62 (15) | 15.3 (372) | 69.8 |
| 13 | 2,058 | 2,058 | 0.15 (3) | 2.0 (42) | 22.6 (465) | 64.8 |
| 14 | 1,519 | 1,519 | 0.13 (2) | 0.59 (9) | 9.2 (139) | 50.5 |
| 17 | 1,983 | 1,983 | 0.86 (17) | 4.0 (79) | 0.91 (18) | 22.3 |
| 18 | 5,554 | 5,554 | 0.13 (7) | 0.86 (48) | 10.2 (567) | 53.4 |
| 19 | 7,266 | 7,266 | 0.08 (6) | 0.51 (37) | 18.2 (1,320) | 70.2 |
| 20 | 3,373 | 3,373 | 0.18 (6) | 0.56 (19) | 22.0 (743) | 92.4 |
| 22 | 25 | 25 | 0.00 (0) | 0.00 (0) | 28.0 (7) | 29.2 |
| 23 | 1,745 | 1,745 | 0.11 (2) | 0.23 (4) | 17.1 (298) | 81.8 |
| 24 | 3,082 | 3,080 | 0.29 (9) | 1.4 (43) | 16.0 (492) | 57.2 |
| 25 | 2,127 | 2,127 | 0.05 (1) | 0.38 (8) | 21.4 (455) | 85.4 |
| 26 | 2,018 | 2,018 | 0.10 (2) | 0.20 (4) | 1.9 (38) | 34.3 |
| 28 | 2,995 | 2,995 | 0.70 (21) | 2.6 (78) | 26.7 (800) | 95.2 |
| 30 | 3,116 | 3,115 | 0.06 (2) | 0.58 (18) | 20.7 (645) | 81.3 |
| 32 | 2,274 | 2,274 | 0.00 (0) | 0.35 (8) | 30.7 (697) | 109.3 |
| 33 | 3,191 | 3,191 | 0.19 (6) | 0.44 (14) | 40.0 (1,276) | 141.6 |
| 34 | 6,526 | 6,526 | 0.51 (33) | 1.1 (75) | 36.8 (2,399) | 112.9 |
| 40 | 6,372 | 6,371 | 0.08 (5) | 0.28 (18) | 36.0 (2,292) | 122.0 |
| 41 | 2,004 | 2,004 | 0.00 (0) | 0.30 (6) | 23.3 (466) | 77.3 |
| 42 | 3,398 | 3,397 | 0.03 (1) | 0.21 (7) | 42.7 (1,452) | 149.1 |
| 43 | 8,486 | 8,480 | 0.12 (10) | 0.51 (43) | 41.3 (3,505) | 135.7 |
| 44 | 7,776 | 7,773 | 0.04 (3) | 0.26 (20) | 21.3 (1,657) | 83.9 |
| 45 | 9,201 | 9,201 | 0.07 (6) | 0.48 (44) | 30.5 (2,809) | 110.0 |
| 46 | 7,919 | 7,919 | 0.10 (8) | 0.43 (34) | 23.0 (1,823) | 78.8 |
| 47 | 9,756 | 9,753 | 0.09 (9) | 0.58 (57) | 17.9 (1,746) | 76.1 |
| 48 | 3,670 | 3,670 | 0.03 (1) | 0.25 (9) | 35.3 (1,296) | 105.4 |
| 49 | 7,019 | 7,018 | 0.00 (0) | 0.20 (14) | 42.1 (2,954) | 145.6 |
| 50 | 12,640 | 12,638 | 0.05 (6) | 0.26 (33) | 31.3 (3,960) | 106.0 |
| 52 | 6,371 | 6,371 | 0.11 (7) | 0.46 (29) | 25.5 (1,625) | 95.4 |
| 60 | 8,401 | 8,400 | 0.18 (15) | 1.3 (113) | 11.3 (953) | 45.8 |
| 61 | 14,874 | 14,873 | 0.07 (11) | 0.28 (42) | 37.7 (5,614) | 118.6 |
| 62 | 24,080 | 24,073 | 0.07 (16) | 0.45 (109) | 43.9 (10,567) | 148.5 |
| 63 | 6,117 | 6,117 | 0.11 (7) | 0.39 (24) | 44.4 (2,719) | 155.5 |
| 66 | 12,788 | 12,788 | 0.05 (6) | 0.27 (35) | 65.3 (8,348) | 286.0 |
| 67 | 6,546 | 6,546 | 0.29 (19) | 0.96 (63) | 15.6 (1,020) | 63.2 |
| 68 | 17,026 | 17,026 | 0.09 (15) | 0.41 (70) | 40.4 (6,870) | 138.7 |
| 69 | 2,817 | 2,817 | 0.07 (2) | 0.64 (18) | 14.7 (413) | 65.9 |
| 70 | 10,519 | 10,518 | 0.04 (4) | 0.27 (28) | 36.6 (3,850) | 129.9 |
| 71 | 6,362 | 6,361 | 0.17 (11) | 0.66 (42) | 33.4 (2,125) | 121.6 |
| 72 | 8,445 | 8,440 | 0.05 (4) | 0.23 (19) | 43.0 (3,631) | 149.6 |
| 73 | 3,045 | 3,045 | 0.00 (0) | 0.23 (7) | 9.0 (273) | 55.4 |
| 75 | 18,216 | 18,214 | 0.85 (154) | 2.2 (401) | 35.3 (6,429) | 111.6 |
| 76 | 8,874 | 8,874 | 0.52 (46) | 1.8 (164) | 4.9 (433) | 50.6 |
| 77 | 5,559 | 5,559 | 0.47 (26) | 1.6 (90) | 14.1 (784) | 67.9 |
| 78 | 11,949 | 11,949 | 0.97 (116) | 2.5 (300) | 18.0 (2,154) | 75.1 |
| 79 | 4,683 | 4,683 | 0.17 (8) | 0.90 (42) | 5.7 (268) | 47.4 |
| 81 | 2,434 | 2,433 | 0.12 (3) | 0.53 (13) | 5.9 (144) | 46.5 |
| 83 | 5,385 | 5,384 | 0.11 (6) | 0.35 (19) | 25.8 (1,391) | 102.5 |
| 84 | 16,796 | 16,793 | 0.65 (109) | 2.0 (332) | 15.4 (2,581) | 71.7 |
| 88 | 11,463 | 11,462 | 0.62 (71) | 2.1 (239) | 4.7 (540) | 45.8 |
| 90 | 7,195 | 7,195 | 0.28 (20) | 1.1 (81) | 28.6 (2,055) | 96.8 |
| 94 | 13,014 | 13,010 | 4.5 (587) | 11.1 (1,445) | 15.6 (2,025) | 51.5 |
| 100 | 3,650 | 3,650 | 0.49 (18) | 1.7 (63) | 4.3 (158) | 42.2 |
| 101 | 2,350 | 2,350 | 0.13 (3) | 0.64 (15) | 20.5 (482) | 74.3 |
| 102 | 15,754 | 15,740 | 0.04 (7) | 0.18 (29) | 38.6 (6,080) | 125.3 |
| 103 | 4,753 | 4,753 | 0.08 (4) | 0.48 (23) | 23.4 (1,111) | 83.5 |
| 104 | 20,724 | 20,719 | 0.04 (8) | 0.18 (37) | 38.3 (7,934) | 124.0 |
| 105 | 3,567 | 3,566 | 0.08 (3) | 0.39 (14) | 11.9 (426) | 62.2 |
| 106 | 11,715 | 11,710 | 0.06 (7) | 0.31 (36) | 28.0 (3,273) | 94.8 |
| 107 | 7,914 | 7,914 | 1.8 (140) | 4.3 (339) | 34.9 (2,759) | 109.5 |
| 108 | 22,180 | 22,177 | 5.2 (1,163) | 12.9 (2,858) | 22.1 (4,896) | 60.4 |
| 109 | 12,984 | 12,977 | 0.18 (24) | 0.92 (119) | 29.8 (3,862) | 94.8 |
| 110 | 6,398 | 6,398 | 0.05 (3) | 0.20 (13) | 52.1 (3,332) | 190.2 |
| 111 | 6,393 | 6,392 | 0.16 (10) | 0.83 (53) | 23.8 (1,522) | 81.1 |
| 112 | 5,901 | 5,900 | 0.22 (13) | 0.90 (53) | 18.0 (1,060) | 80.8 |
| 113 | 3,703 | 3,697 | 0.16 (6) | 0.81 (30) | 26.7 (987) | 92.5 |
| 114 | 23,074 | 23,072 | 5.4 (1,255) | 13.4 (3,083) | 24.1 (5,549) | 64.7 |
| 115 | 12,340 | 12,340 | 0.21 (26) | 0.85 (105) | 29.2 (3,599) | 95.6 |
| 120 | 3,117 | 3,114 | 0.13 (4) | 0.77 (24) | 39.0 (1,213) | 130.5 |
| 121 | 3,706 | 3,705 | 0.03 (1) | 0.62 (23) | 32.2 (1,192) | 97.9 |
| 122 | 3,539 | 3,537 | 0.20 (7) | 0.79 (28) | 34.5 (1,221) | 119.3 |
| 123 | 3,159 | 3,157 | 0.03 (1) | 0.35 (11) | 16.6 (523) | 74.8 |

Left out of the table: 2,802 all-eight complaints with no precinct.

## S4. By hour and weekday of logging (all eight)

*Shows:* the time between the logging time and the closing time the city publishes for a complaint. *Cannot show:* whether or when an officer came: the closing time is when a result was entered.

| hour logged | logged | % under 5 min | median min |
|---|--:|--:|--:|
| 00:00 | 15,136 | 0.98 (148) | 115.2 |
| 01:00 | 10,687 | 1.1 (122) | 132.0 |
| 02:00 | 7,793 | 1.0 (80) | 120.2 |
| 03:00 | 7,116 | 0.91 (65) | 118.1 |
| 04:00 | 8,478 | 1.1 (94) | 114.2 |
| 05:00 | 12,478 | 0.64 (80) | 100.8 |
| 06:00 | 20,325 | 0.54 (109) | 106.4 |
| 07:00 | 31,464 | 0.34 (106) | 103.6 |
| 08:00 | 37,109 | 1.3 (479) | 85.0 |
| 09:00 | 35,736 | 1.8 (655) | 82.4 |
| 10:00 | 31,394 | 2.5 (779) | 73.9 |
| 11:00 | 31,625 | 3.3 (1,036) | 72.3 |
| 12:00 | 30,096 | 3.5 (1,040) | 74.2 |
| 13:00 | 29,004 | 3.6 (1,052) | 67.2 |
| 14:00 | 26,894 | 3.8 (1,023) | 75.6 |
| 15:00 | 25,587 | 2.7 (698) | 92.8 |
| 16:00 | 24,927 | 2.8 (703) | 86.4 |
| 17:00 | 27,050 | 2.1 (563) | 88.6 |
| 18:00 | 27,059 | 2.1 (558) | 90.5 |
| 19:00 | 26,108 | 2.8 (724) | 88.0 |
| 20:00 | 26,294 | 3.1 (825) | 80.5 |
| 21:00 | 24,763 | 1.3 (321) | 88.3 |
| 22:00 | 23,179 | 1.2 (273) | 115.7 |
| 23:00 | 18,213 | 0.83 (151) | 117.5 |

| weekday logged | logged | % under 5 min | median min |
|---|--:|--:|--:|
| Mon | 82,054 | 2.0 (1,632) | 93.7 |
| Tue | 83,197 | 2.3 (1,893) | 80.6 |
| Wed | 81,698 | 2.3 (1,892) | 80.4 |
| Thu | 81,056 | 2.1 (1,701) | 85.0 |
| Fri | 80,996 | 1.5 (1,247) | 97.9 |
| Sat | 72,852 | 2.0 (1,434) | 93.0 |
| Sun | 76,662 | 2.5 (1,885) | 92.1 |

## S5. By year and descriptor, 2020 to 2026-11 (server bands; files: 03-years.json)

*Shows:* the time between the logging time and the closing time the city publishes for a complaint. *Cannot show:* whether or when an officer came: the closing time is when a result was entered. Counted by the city's server; 2026 is January to November.

| descriptor, year | logged | closed | % under 1 min | % under 2 min | % under 5 min | % under 10 min | % under 30 min | % under 60 min | % over 3 h | % over 12 h | % over 24 h | median band |
|---|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|
| Blocked Bike Lane 2020 | 8,255 | 8,255 | 0.22 (18) | 1.2 (98) | 4.5 (373) | 11.0 (908) | 35.8 (2,953) | 55.6 (4,588) | 18.8 (1,554) | 1.2 (95) | 0.00 (0) | f30-60m |
| Blocked Bike Lane 2021 | 13,362 | 13,362 | 0.40 (54) | 1.7 (224) | 6.2 (822) | 13.5 (1,810) | 43.5 (5,818) | 71.1 (9,504) | 5.5 (733) | 0.16 (21) | 0.05 (7) | f30-60m |
| Blocked Bike Lane 2022 | 20,642 | 20,642 | 0.38 (78) | 1.4 (280) | 4.3 (897) | 9.5 (1,968) | 34.8 (7,181) | 63.1 (13,035) | 7.8 (1,600) | 0.29 (59) | 0.04 (8) | f30-60m |
| Blocked Bike Lane 2023 | 28,127 | 28,127 | 0.69 (193) | 1.8 (498) | 5.4 (1,518) | 12.2 (3,430) | 42.4 (11,928) | 69.5 (19,550) | 6.8 (1,909) | 0.37 (104) | 0.07 (20) | f30-60m |
| Blocked Bike Lane 2024 | 23,548 | 23,548 | 0.62 (147) | 1.6 (377) | 4.1 (966) | 8.6 (2,021) | 33.7 (7,932) | 60.7 (14,282) | 12.4 (2,912) | 1.1 (262) | 0.22 (52) | f30-60m |
| Blocked Bike Lane 2025 | 18,887 | 18,887 | 0.08 (16) | 0.32 (61) | 1.1 (208) | 3.6 (684) | 24.5 (4,622) | 51.5 (9,730) | 14.0 (2,648) | 0.88 (167) | 0.12 (23) | f30-60m |
| Blocked Bike Lane 2026 | 18,682 | 18,681 | 0.08 (15) | 0.37 (70) | 1.6 (301) | 4.1 (774) | 22.4 (4,176) | 46.2 (8,635) | 17.2 (3,213) | 1.1 (197) | 0.12 (22) | g1-3h |
| Double Parked Blocking Traffic 2020 | 13,592 | 13,591 | 0.40 (55) | 1.4 (191) | 4.1 (561) | 9.8 (1,333) | 39.9 (5,420) | 63.3 (8,608) | 15.8 (2,146) | 2.4 (324) | 0.88 (120) | f30-60m |
| Double Parked Blocking Traffic 2021 | 22,811 | 22,811 | 0.23 (52) | 0.85 (195) | 3.0 (674) | 7.3 (1,666) | 33.4 (7,621) | 64.1 (14,621) | 8.1 (1,847) | 0.34 (78) | 0.12 (27) | f30-60m |
| Double Parked Blocking Traffic 2022 | 24,162 | 24,162 | 0.19 (45) | 0.63 (152) | 2.3 (544) | 5.6 (1,341) | 25.3 (6,111) | 52.0 (12,564) | 14.5 (3,502) | 0.87 (211) | 0.14 (35) | f30-60m |
| Double Parked Blocking Traffic 2023 | 25,175 | 25,175 | 0.15 (39) | 0.55 (138) | 2.0 (491) | 5.3 (1,333) | 27.1 (6,821) | 52.4 (13,189) | 18.4 (4,634) | 1.7 (438) | 0.23 (57) | f30-60m |
| Double Parked Blocking Traffic 2024 | 26,717 | 26,717 | 0.06 (16) | 0.30 (81) | 1.1 (303) | 3.3 (877) | 19.3 (5,161) | 42.1 (11,240) | 25.8 (6,895) | 3.3 (889) | 0.63 (167) | g1-3h |
| Double Parked Blocking Traffic 2025 | 29,988 | 29,988 | 0.03 (10) | 0.19 (56) | 0.71 (212) | 2.1 (644) | 15.5 (4,646) | 35.9 (10,769) | 28.1 (8,417) | 3.5 (1,047) | 0.81 (242) | g1-3h |
| Double Parked Blocking Traffic 2026 | 31,929 | 31,919 | 0.06 (18) | 0.19 (62) | 0.81 (260) | 2.3 (743) | 16.3 (5,214) | 36.3 (11,589) | 27.0 (8,625) | 2.6 (833) | 0.31 (99) | g1-3h |
| Blocked Hydrant 2020 | 64,346 | 64,344 | 0.14 (87) | 0.62 (397) | 2.4 (1,527) | 6.1 (3,909) | 33.4 (21,459) | 58.1 (37,399) | 18.9 (12,144) | 2.8 (1,826) | 0.92 (593) | f30-60m |
| Blocked Hydrant 2021 | 105,155 | 105,155 | 0.12 (125) | 0.49 (516) | 2.0 (2,061) | 4.9 (5,145) | 27.1 (28,536) | 58.5 (61,480) | 10.2 (10,765) | 0.42 (437) | 0.11 (120) | f30-60m |
| Blocked Hydrant 2022 | 127,751 | 127,737 | 0.08 (106) | 0.37 (467) | 1.4 (1,764) | 3.6 (4,617) | 21.1 (26,966) | 48.7 (62,198) | 15.1 (19,309) | 0.60 (762) | 0.07 (90) | g1-3h |
| Blocked Hydrant 2023 | 134,377 | 134,377 | 0.11 (145) | 0.36 (488) | 1.3 (1,705) | 3.3 (4,476) | 20.1 (27,040) | 43.5 (58,467) | 23.9 (32,066) | 2.2 (2,962) | 0.24 (329) | g1-3h |
| Blocked Hydrant 2024 | 134,025 | 134,025 | 0.10 (136) | 0.30 (400) | 0.96 (1,289) | 2.3 (3,138) | 13.8 (18,442) | 32.1 (43,068) | 34.3 (45,941) | 4.9 (6,603) | 0.99 (1,329) | g1-3h |
| Blocked Hydrant 2025 | 165,466 | 165,466 | 0.04 (58) | 0.12 (206) | 0.47 (784) | 1.4 (2,342) | 12.3 (20,330) | 30.3 (50,106) | 34.6 (57,176) | 5.0 (8,203) | 1.2 (1,968) | g1-3h |
| Blocked Hydrant 2026 | 161,931 | 161,895 | 0.03 (52) | 0.11 (186) | 0.48 (779) | 1.6 (2,607) | 13.0 (21,051) | 30.8 (49,877) | 33.7 (54,562) | 4.8 (7,753) | 0.60 (971) | g1-3h |
| Blocked Crosswalk 2020 | 0 | 0 | - | - | - | - | - | - | - | - | - | None |
| Blocked Crosswalk 2021 | 2,343 | 2,343 | 0.17 (4) | 0.55 (13) | 2.1 (50) | 5.8 (135) | 28.3 (663) | 58.8 (1,378) | 8.3 (194) | 0.34 (8) | 0.00 (0) | f30-60m |
| Blocked Crosswalk 2022 | 24,194 | 24,194 | 0.15 (36) | 0.55 (134) | 2.2 (534) | 5.5 (1,325) | 23.9 (5,791) | 51.0 (12,328) | 14.2 (3,437) | 0.64 (154) | 0.14 (34) | f30-60m |
| Blocked Crosswalk 2023 | 26,663 | 26,663 | 0.09 (25) | 0.44 (117) | 1.5 (398) | 4.1 (1,095) | 24.0 (6,407) | 49.1 (13,100) | 19.6 (5,217) | 1.7 (454) | 0.18 (48) | g1-3h |
| Blocked Crosswalk 2024 | 29,864 | 29,864 | 0.11 (32) | 0.32 (97) | 1.1 (333) | 2.8 (827) | 16.6 (4,951) | 38.1 (11,373) | 29.1 (8,697) | 3.4 (1,017) | 0.67 (199) | g1-3h |
| Blocked Crosswalk 2025 | 31,312 | 31,312 | 0.05 (17) | 0.14 (44) | 0.51 (160) | 1.6 (498) | 13.9 (4,361) | 33.7 (10,567) | 29.8 (9,333) | 4.0 (1,258) | 0.92 (288) | g1-3h |
| Blocked Crosswalk 2026 | 37,190 | 37,185 | 0.03 (11) | 0.11 (42) | 0.59 (220) | 1.9 (724) | 14.5 (5,395) | 34.1 (12,698) | 29.1 (10,823) | 3.3 (1,225) | 0.40 (150) | g1-3h |
| Blocked Sidewalk 2020 | 25,981 | 25,981 | 0.25 (64) | 0.87 (227) | 3.0 (790) | 7.2 (1,867) | 31.9 (8,283) | 54.4 (14,140) | 22.0 (5,723) | 3.4 (881) | 1.1 (296) | f30-60m |
| Blocked Sidewalk 2021 | 40,982 | 40,982 | 0.11 (44) | 0.56 (231) | 2.2 (887) | 5.6 (2,297) | 28.1 (11,522) | 58.8 (24,110) | 10.2 (4,193) | 0.42 (172) | 0.10 (39) | f30-60m |
| Blocked Sidewalk 2022 | 41,565 | 41,562 | 0.23 (96) | 0.87 (360) | 2.9 (1,199) | 6.0 (2,481) | 24.0 (9,973) | 50.0 (20,799) | 15.1 (6,270) | 0.64 (268) | 0.05 (22) | f30-60m |
| Blocked Sidewalk 2023 | 56,651 | 56,651 | 0.41 (231) | 1.4 (804) | 4.2 (2,380) | 8.7 (4,945) | 29.9 (16,923) | 53.7 (30,437) | 17.5 (9,917) | 1.7 (966) | 0.25 (143) | f30-60m |
| Blocked Sidewalk 2024 | 61,635 | 61,635 | 0.42 (256) | 1.2 (739) | 3.2 (1,955) | 6.3 (3,904) | 21.9 (13,480) | 43.3 (26,672) | 25.6 (15,760) | 3.6 (2,236) | 0.68 (420) | g1-3h |
| Blocked Sidewalk 2025 | 83,628 | 83,628 | 1.1 (903) | 3.0 (2,488) | 7.3 (6,117) | 12.3 (10,265) | 28.9 (24,182) | 50.8 (42,454) | 20.4 (17,021) | 2.8 (2,311) | 0.68 (570) | f30-60m |
| Blocked Sidewalk 2026 | 85,582 | 85,562 | 1.2 (1,042) | 3.6 (3,043) | 8.9 (7,609) | 14.3 (12,264) | 30.2 (25,857) | 49.7 (42,513) | 20.8 (17,797) | 2.3 (2,010) | 0.31 (264) | g1-3h |
| Posted Parking Sign Violation 2020 | 45,721 | 45,721 | 0.21 (96) | 1.0 (464) | 3.7 (1,686) | 8.3 (3,817) | 33.5 (15,320) | 57.6 (26,313) | 19.3 (8,812) | 2.8 (1,266) | 0.75 (343) | f30-60m |
| Posted Parking Sign Violation 2021 | 78,581 | 78,581 | 0.26 (204) | 1.0 (808) | 3.4 (2,706) | 7.7 (6,021) | 31.0 (24,340) | 61.2 (48,100) | 8.7 (6,837) | 0.25 (198) | 0.06 (47) | f30-60m |
| Posted Parking Sign Violation 2022 | 92,528 | 92,527 | 0.25 (229) | 0.77 (714) | 2.5 (2,318) | 5.7 (5,295) | 23.8 (22,000) | 50.4 (46,638) | 14.3 (13,271) | 0.66 (612) | 0.10 (91) | f30-60m |
| Posted Parking Sign Violation 2023 | 109,890 | 109,890 | 0.36 (392) | 0.84 (925) | 2.5 (2,738) | 5.9 (6,453) | 26.3 (28,872) | 52.0 (57,152) | 16.9 (18,585) | 1.5 (1,626) | 0.18 (202) | f30-60m |
| Posted Parking Sign Violation 2024 | 119,226 | 119,226 | 0.25 (301) | 0.71 (848) | 2.0 (2,336) | 4.2 (5,035) | 19.7 (23,436) | 42.1 (50,220) | 25.3 (30,187) | 3.6 (4,281) | 0.72 (857) | g1-3h |
| Posted Parking Sign Violation 2025 | 133,012 | 133,012 | 0.13 (175) | 0.39 (514) | 1.2 (1,575) | 2.9 (3,832) | 16.4 (21,831) | 38.0 (50,481) | 26.5 (35,194) | 3.4 (4,520) | 0.79 (1,055) | g1-3h |
| Posted Parking Sign Violation 2026 | 144,690 | 144,664 | 0.11 (153) | 0.31 (454) | 1.1 (1,583) | 2.8 (4,067) | 16.7 (24,130) | 37.2 (53,851) | 26.3 (38,028) | 2.9 (4,179) | 0.43 (618) | g1-3h |
| Double Parked Blocking Vehicle 2020 | 6,298 | 6,298 | 0.19 (12) | 0.64 (40) | 2.2 (138) | 6.1 (382) | 30.9 (1,945) | 54.3 (3,418) | 20.3 (1,279) | 3.2 (204) | 1.1 (70) | f30-60m |
| Double Parked Blocking Vehicle 2021 | 12,048 | 12,048 | 0.10 (12) | 0.45 (54) | 1.7 (207) | 4.9 (590) | 28.4 (3,423) | 60.0 (7,231) | 9.6 (1,154) | 0.55 (66) | 0.17 (21) | f30-60m |
| Double Parked Blocking Vehicle 2022 | 13,775 | 13,773 | 0.02 (3) | 0.21 (29) | 1.1 (156) | 3.0 (418) | 20.4 (2,803) | 45.4 (6,248) | 19.6 (2,702) | 1.6 (226) | 0.29 (40) | g1-3h |
| Double Parked Blocking Vehicle 2023 | 14,183 | 14,183 | 0.07 (10) | 0.27 (39) | 1.1 (161) | 3.3 (474) | 23.1 (3,273) | 48.2 (6,842) | 22.6 (3,211) | 3.4 (478) | 0.71 (100) | g1-3h |
| Double Parked Blocking Vehicle 2024 | 14,636 | 14,636 | 0.07 (10) | 0.18 (26) | 0.74 (109) | 2.2 (323) | 17.5 (2,566) | 40.9 (5,980) | 26.6 (3,898) | 3.5 (507) | 0.66 (97) | g1-3h |
| Double Parked Blocking Vehicle 2025 | 15,931 | 15,931 | 0.03 (4) | 0.13 (21) | 0.50 (80) | 1.6 (253) | 14.1 (2,243) | 35.0 (5,578) | 30.0 (4,776) | 4.0 (635) | 0.92 (147) | g1-3h |
| Double Parked Blocking Vehicle 2026 | 16,745 | 16,740 | 0.01 (2) | 0.08 (14) | 0.34 (57) | 1.4 (240) | 14.7 (2,455) | 34.7 (5,803) | 28.0 (4,684) | 2.6 (441) | 0.26 (43) | g1-3h |
| Parking Permit Improper Use 2020 | 6,269 | 6,269 | 0.14 (9) | 0.88 (55) | 2.6 (160) | 5.6 (351) | 24.7 (1,546) | 46.4 (2,909) | 26.0 (1,630) | 3.6 (224) | 1.3 (80) | g1-3h |
| Parking Permit Improper Use 2021 | 9,298 | 9,298 | 0.31 (29) | 0.96 (89) | 3.6 (337) | 8.3 (769) | 32.7 (3,038) | 61.8 (5,747) | 9.8 (913) | 0.32 (30) | 0.08 (7) | f30-60m |
| Parking Permit Improper Use 2022 | 9,793 | 9,793 | 0.19 (19) | 0.79 (77) | 3.0 (296) | 7.0 (690) | 27.2 (2,664) | 54.0 (5,284) | 13.1 (1,284) | 0.53 (52) | 0.04 (4) | f30-60m |
| Parking Permit Improper Use 2023 | 11,655 | 11,655 | 0.29 (34) | 1.2 (141) | 3.6 (420) | 8.7 (1,013) | 31.9 (3,720) | 56.6 (6,591) | 15.5 (1,804) | 1.2 (138) | 0.14 (16) | f30-60m |
| Parking Permit Improper Use 2024 | 20,922 | 20,922 | 0.47 (98) | 1.3 (268) | 3.4 (705) | 6.8 (1,414) | 23.4 (4,899) | 45.9 (9,611) | 23.2 (4,855) | 3.6 (750) | 0.87 (182) | g1-3h |
| Parking Permit Improper Use 2025 | 24,631 | 24,631 | 0.39 (96) | 1.1 (277) | 2.6 (649) | 5.4 (1,328) | 20.2 (4,968) | 41.4 (10,197) | 24.9 (6,121) | 3.6 (879) | 0.97 (240) | g1-3h |
| Parking Permit Improper Use 2026 | 23,299 | 23,297 | 0.15 (36) | 0.53 (123) | 1.6 (370) | 3.9 (902) | 17.8 (4,147) | 37.4 (8,721) | 27.2 (6,338) | 3.2 (750) | 0.49 (115) | g1-3h |
| All eight 2020 | 170,462 | 170,459 | 0.20 (341) | 0.86 (1,472) | 3.1 (5,235) | 7.4 (12,567) | 33.4 (56,926) | 57.1 (97,375) | 19.5 (33,288) | 2.8 (4,820) | 0.88 (1,502) | f30-60m |
| All eight 2021 | 284,580 | 284,580 | 0.18 (524) | 0.75 (2,130) | 2.7 (7,744) | 6.5 (18,433) | 29.9 (84,961) | 60.5 (172,171) | 9.4 (26,636) | 0.35 (1,010) | 0.09 (268) | f30-60m |
| All eight 2022 | 354,410 | 354,390 | 0.17 (612) | 0.62 (2,213) | 2.2 (7,708) | 5.1 (18,135) | 23.6 (83,489) | 50.5 (179,094) | 14.5 (51,375) | 0.66 (2,344) | 0.09 (324) | f30-60m |
| All eight 2023 | 406,721 | 406,721 | 0.26 (1,069) | 0.77 (3,150) | 2.4 (9,811) | 5.7 (23,219) | 25.8 (104,984) | 50.5 (205,328) | 19.0 (77,343) | 1.8 (7,166) | 0.22 (915) | f30-60m |
| All eight 2024 | 430,573 | 430,573 | 0.23 (996) | 0.66 (2,836) | 1.9 (7,996) | 4.1 (17,539) | 18.8 (80,867) | 40.1 (172,446) | 27.7 (119,145) | 3.8 (16,545) | 0.77 (3,303) | g1-3h |
| All eight 2025 | 502,855 | 502,855 | 0.25 (1,279) | 0.73 (3,667) | 1.9 (9,785) | 3.9 (19,846) | 17.3 (87,183) | 37.8 (189,882) | 28.0 (140,686) | 3.8 (19,020) | 0.90 (4,533) | g1-3h |
| All eight 2026 | 520,048 | 519,943 | 0.26 (1,329) | 0.77 (3,994) | 2.2 (11,179) | 4.3 (22,321) | 17.8 (92,425) | 37.3 (193,687) | 27.7 (144,070) | 3.3 (17,388) | 0.44 (2,282) | g1-3h |
| All Illegal Parking 2020 | 194,281 | 194,277 | 0.24 (467) | 0.98 (1,907) | 3.4 (6,657) | 7.9 (15,409) | 33.8 (65,590) | 57.0 (110,718) | 19.9 (38,751) | 2.9 (5,561) | 0.92 (1,785) | f30-60m |
| All Illegal Parking 2021 | 317,982 | 317,982 | 0.19 (597) | 0.78 (2,489) | 2.9 (9,238) | 6.8 (21,774) | 30.2 (96,136) | 60.4 (192,211) | 9.7 (30,690) | 0.37 (1,166) | 0.10 (311) | f30-60m |
| All Illegal Parking 2022 | 405,943 | 405,923 | 0.17 (702) | 0.63 (2,571) | 2.3 (9,146) | 5.3 (21,413) | 23.6 (95,733) | 50.2 (203,935) | 14.9 (60,581) | 0.68 (2,751) | 0.09 (361) | f30-60m |
| All Illegal Parking 2023 | 476,809 | 476,809 | 0.25 (1,192) | 0.77 (3,674) | 2.5 (11,796) | 5.8 (27,622) | 25.6 (122,212) | 49.9 (237,933) | 19.7 (94,109) | 1.8 (8,515) | 0.23 (1,090) | g1-3h |
| All Illegal Parking 2024 | 505,728 | 505,728 | 0.22 (1,116) | 0.64 (3,235) | 1.9 (9,464) | 4.1 (20,868) | 18.7 (94,624) | 39.5 (199,841) | 28.7 (144,972) | 4.0 (20,215) | 0.82 (4,157) | g1-3h |
| All Illegal Parking 2025 | 577,257 | 577,257 | 0.23 (1,331) | 0.67 (3,893) | 1.8 (10,660) | 3.8 (22,030) | 17.1 (98,599) | 37.2 (214,962) | 28.8 (166,265) | 3.9 (22,664) | 0.94 (5,413) | g1-3h |
| All Illegal Parking 2026 | 585,682 | 585,561 | 0.23 (1,364) | 0.71 (4,138) | 2.0 (11,936) | 4.1 (24,284) | 17.5 (102,245) | 36.6 (214,417) | 28.7 (168,094) | 3.5 (20,542) | 0.47 (2,727) | g1-3h |

## S6. Closing codes by descriptor (W12; shares of closed complaints)

*Shows:* which of the city's closing texts was attached to the complaint. *Cannot show:* what happened at the place.

| group | closed | % T | % A | % W | % C | % G1 | % G2 | % N | % J | % R | % P | % E | % X | % 0 |
|---|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|
| Blocked Bike Lane | 19,883 | 7.6 (1,516) | 0.02 (3) | 0.01 (1) | 17.2 (3,423) | 46.1 (9,173) | 17.0 (3,388) | 10.4 (2,067) | 0.42 (83) | 1.1 (211) | 0.02 (4) | 0.06 (12) | 0.01 (2) | 0.00 (0) |
| Double Parked Blocking Traffic | 34,267 | 16.5 (5,644) | 0.05 (16) | 0.00 (0) | 23.9 (8,197) | 34.7 (11,885) | 15.0 (5,145) | 8.4 (2,881) | 0.52 (178) | 0.75 (256) | 0.09 (30) | 0.06 (19) | 0.04 (15) | 0.00 (1) |
| Blocked Hydrant | 175,146 | 33.8 (59,158) | 0.01 (22) | 0.00 (1) | 12.5 (21,913) | 32.8 (57,415) | 11.9 (20,831) | 7.8 (13,657) | 0.52 (916) | 0.51 (888) | 0.10 (170) | 0.05 (93) | 0.05 (82) | 0.00 (0) |
| Blocked Crosswalk | 39,806 | 25.1 (9,972) | 0.01 (4) | 0.00 (0) | 15.2 (6,050) | 31.6 (12,569) | 14.5 (5,755) | 12.4 (4,933) | 0.50 (201) | 0.61 (244) | 0.08 (31) | 0.07 (29) | 0.05 (18) | 0.00 (0) |
| Blocked Sidewalk | 90,691 | 11.5 (10,399) | 0.01 (9) | 0.00 (0) | 27.3 (24,731) | 19.1 (17,288) | 12.5 (11,371) | 28.5 (25,853) | 0.48 (433) | 0.50 (452) | 0.07 (65) | 0.06 (54) | 0.04 (36) | 0.00 (0) |
| Posted Parking Sign Violation | 155,020 | 24.5 (38,027) | 0.02 (24) | 0.00 (2) | 20.4 (31,652) | 22.1 (34,198) | 12.8 (19,781) | 17.4 (26,991) | 1.6 (2,465) | 0.93 (1,435) | 0.16 (255) | 0.05 (70) | 0.08 (120) | 0.00 (0) |
| Double Parked Blocking Vehicle | 18,172 | 17.8 (3,242) | 0.01 (2) | 0.00 (0) | 16.8 (3,051) | 39.6 (7,194) | 18.6 (3,383) | 5.9 (1,081) | 0.39 (71) | 0.65 (118) | 0.06 (11) | 0.07 (13) | 0.03 (6) | 0.00 (0) |
| Parking Permit Improper Use | 25,425 | 20.3 (5,172) | 0.00 (0) | 0.00 (0) | 18.6 (4,738) | 26.5 (6,745) | 12.9 (3,288) | 19.8 (5,024) | 0.71 (181) | 0.91 (231) | 0.09 (24) | 0.05 (13) | 0.04 (9) | 0.00 (0) |
| All eight | 558,410 | 23.8 (133,130) | 0.01 (80) | 0.00 (4) | 18.6 (103,755) | 28.0 (156,467) | 13.1 (72,942) | 14.8 (82,487) | 0.81 (4,528) | 0.69 (3,835) | 0.11 (590) | 0.05 (303) | 0.05 (288) | 0.00 (1) |
| All Illegal Parking | 629,722 | 23.4 (147,403) | 0.01 (94) | 0.00 (5) | 19.4 (122,462) | 26.1 (164,577) | 12.9 (81,019) | 16.2 (101,886) | 0.96 (6,032) | 0.74 (4,658) | 0.13 (850) | 0.05 (339) | 0.06 (396) | 0.00 (1) |

Codes: T = ticketed (summons); A = arrest; W = towed; C = corrected without a summons; G1 = no criminal violation upon their arrival; G2 = no evidence of a criminal violation at that time; N = police action not necessary; J = not NYPD jurisdiction; R = reviewed, information below; P = report prepared; E = unable to gain entry; X = other text; 0 = no text.

## S7. Closing codes by precinct (all eight; shares of closed complaints)

*Shows:* which of the city's closing texts was attached to the complaint. *Cannot show:* what happened at the place.

| precinct | closed | % G1 | % G2 | % N | % C | % T |
|---|--:|--:|--:|--:|--:|--:|
| 1 | 6,581 | 27.3 (1,796) | 8.6 (569) | 14.8 (975) | 16.6 (1,091) | 30.8 (2,028) |
| 5 | 3,010 | 28.8 (866) | 11.9 (359) | 10.2 (307) | 26.3 (791) | 20.6 (621) |
| 6 | 1,837 | 24.8 (455) | 14.0 (257) | 15.7 (289) | 31.0 (569) | 14.1 (259) |
| 7 | 2,264 | 33.6 (761) | 20.3 (459) | 8.4 (191) | 22.1 (500) | 15.1 (342) |
| 9 | 2,619 | 30.5 (800) | 26.3 (689) | 11.6 (304) | 23.0 (603) | 7.9 (206) |
| 10 | 2,426 | 26.9 (653) | 19.8 (480) | 12.9 (312) | 18.6 (452) | 19.6 (476) |
| 13 | 2,058 | 46.2 (950) | 11.1 (228) | 12.0 (247) | 17.9 (369) | 11.9 (244) |
| 14 | 1,519 | 33.4 (507) | 19.2 (291) | 13.1 (199) | 14.5 (221) | 18.9 (287) |
| 17 | 1,983 | 23.9 (474) | 10.9 (217) | 17.2 (342) | 29.3 (581) | 18.2 (360) |
| 18 | 5,554 | 31.4 (1,742) | 10.9 (605) | 13.4 (745) | 16.8 (931) | 26.3 (1,459) |
| 19 | 7,266 | 28.1 (2,040) | 16.4 (1,193) | 11.4 (826) | 16.5 (1,197) | 24.0 (1,744) |
| 20 | 3,373 | 29.4 (993) | 14.6 (494) | 6.9 (234) | 26.4 (891) | 21.8 (735) |
| 22 | 25 | 24.0 (6) | 40.0 (10) | 16.0 (4) | 16.0 (4) | 0.00 (0) |
| 23 | 1,745 | 18.6 (325) | 20.2 (353) | 9.2 (160) | 24.1 (420) | 26.9 (469) |
| 24 | 3,080 | 13.4 (413) | 31.7 (976) | 11.1 (342) | 16.9 (521) | 26.3 (810) |
| 25 | 2,127 | 13.7 (291) | 24.4 (519) | 9.0 (192) | 32.1 (683) | 19.5 (415) |
| 26 | 2,018 | 18.5 (374) | 7.9 (159) | 9.2 (186) | 23.1 (466) | 40.3 (813) |
| 28 | 2,995 | 19.1 (572) | 15.7 (471) | 29.6 (888) | 17.8 (534) | 14.8 (444) |
| 30 | 3,115 | 25.4 (792) | 12.1 (378) | 8.7 (272) | 19.3 (601) | 33.8 (1,053) |
| 32 | 2,274 | 10.9 (247) | 32.2 (732) | 9.1 (208) | 24.1 (547) | 20.2 (459) |
| 33 | 3,191 | 15.8 (503) | 35.1 (1,121) | 5.6 (179) | 16.0 (509) | 25.1 (801) |
| 34 | 6,526 | 31.0 (2,022) | 19.0 (1,239) | 10.1 (660) | 12.9 (841) | 21.3 (1,388) |
| 40 | 6,371 | 24.6 (1,570) | 21.5 (1,367) | 4.6 (294) | 18.8 (1,198) | 29.3 (1,867) |
| 41 | 2,004 | 14.1 (283) | 24.5 (491) | 7.1 (142) | 24.2 (484) | 29.1 (583) |
| 42 | 3,397 | 27.7 (940) | 20.0 (681) | 6.4 (217) | 20.2 (687) | 24.0 (814) |
| 43 | 8,480 | 35.8 (3,036) | 12.6 (1,066) | 11.6 (980) | 17.8 (1,506) | 20.9 (1,771) |
| 44 | 7,773 | 26.4 (2,053) | 16.0 (1,243) | 10.8 (842) | 9.6 (744) | 31.2 (2,429) |
| 45 | 9,201 | 32.1 (2,958) | 12.8 (1,180) | 7.7 (712) | 17.0 (1,562) | 28.6 (2,628) |
| 46 | 7,919 | 28.8 (2,277) | 21.8 (1,727) | 10.2 (806) | 10.5 (828) | 25.7 (2,039) |
| 47 | 9,753 | 23.1 (2,252) | 12.0 (1,171) | 13.7 (1,339) | 13.5 (1,321) | 33.1 (3,224) |
| 48 | 3,670 | 29.1 (1,068) | 19.1 (700) | 7.4 (271) | 17.3 (636) | 22.4 (821) |
| 49 | 7,018 | 35.3 (2,480) | 10.8 (760) | 8.1 (567) | 14.2 (994) | 30.5 (2,139) |
| 50 | 12,638 | 33.2 (4,196) | 10.0 (1,266) | 13.5 (1,710) | 8.1 (1,021) | 32.8 (4,142) |
| 52 | 6,371 | 36.0 (2,292) | 10.8 (689) | 6.5 (415) | 15.8 (1,007) | 28.8 (1,836) |
| 60 | 8,400 | 23.2 (1,950) | 7.1 (598) | 6.8 (567) | 26.0 (2,188) | 34.9 (2,928) |
| 61 | 14,873 | 43.8 (6,515) | 5.3 (787) | 10.4 (1,551) | 10.3 (1,526) | 29.5 (4,390) |
| 62 | 24,073 | 42.5 (10,232) | 7.7 (1,864) | 12.5 (3,007) | 4.4 (1,050) | 32.3 (7,766) |
| 63 | 6,117 | 35.2 (2,155) | 7.1 (433) | 11.3 (693) | 26.9 (1,648) | 18.7 (1,144) |
| 66 | 12,788 | 42.1 (5,378) | 10.7 (1,372) | 9.9 (1,264) | 14.9 (1,906) | 21.2 (2,714) |
| 67 | 6,546 | 11.6 (757) | 6.0 (394) | 7.0 (461) | 48.5 (3,174) | 26.2 (1,714) |
| 68 | 17,026 | 39.7 (6,752) | 6.1 (1,038) | 8.0 (1,365) | 11.7 (1,984) | 33.4 (5,693) |
| 69 | 2,817 | 21.7 (610) | 8.7 (246) | 9.7 (273) | 24.8 (699) | 33.3 (938) |
| 70 | 10,518 | 35.0 (3,685) | 12.9 (1,357) | 4.6 (486) | 20.0 (2,100) | 26.6 (2,802) |
| 71 | 6,361 | 29.4 (1,867) | 12.8 (814) | 10.2 (649) | 27.9 (1,773) | 19.1 (1,215) |
| 72 | 8,440 | 28.2 (2,384) | 19.5 (1,647) | 10.3 (866) | 20.4 (1,719) | 20.9 (1,767) |
| 73 | 3,045 | 14.2 (433) | 12.6 (384) | 11.5 (349) | 24.9 (757) | 34.7 (1,058) |
| 75 | 18,214 | 19.6 (3,575) | 14.5 (2,636) | 25.4 (4,631) | 11.0 (2,009) | 25.7 (4,675) |
| 76 | 8,874 | 11.9 (1,058) | 6.5 (577) | 51.7 (4,586) | 17.7 (1,570) | 11.4 (1,010) |
| 77 | 5,559 | 33.4 (1,859) | 10.8 (603) | 14.2 (790) | 19.5 (1,083) | 21.6 (1,201) |
| 78 | 11,949 | 30.5 (3,648) | 12.7 (1,512) | 19.0 (2,268) | 26.3 (3,148) | 10.3 (1,231) |
| 79 | 4,683 | 17.1 (801) | 21.2 (993) | 8.0 (375) | 26.2 (1,226) | 24.4 (1,141) |
| 81 | 2,433 | 15.5 (376) | 11.8 (287) | 7.1 (172) | 29.2 (710) | 34.4 (838) |
| 83 | 5,384 | 25.6 (1,377) | 14.0 (752) | 9.9 (535) | 20.1 (1,082) | 28.9 (1,557) |
| 84 | 16,793 | 32.1 (5,387) | 7.4 (1,250) | 20.0 (3,351) | 22.5 (3,774) | 16.5 (2,775) |
| 88 | 11,462 | 16.7 (1,912) | 12.6 (1,444) | 34.3 (3,937) | 18.2 (2,091) | 17.7 (2,026) |
| 90 | 7,195 | 31.1 (2,239) | 11.8 (852) | 14.7 (1,059) | 18.4 (1,325) | 22.5 (1,622) |
| 94 | 13,010 | 15.4 (2,008) | 20.0 (2,596) | 39.1 (5,087) | 16.3 (2,117) | 8.1 (1,056) |
| 100 | 3,650 | 11.8 (429) | 17.6 (642) | 7.4 (269) | 31.5 (1,151) | 25.8 (942) |
| 101 | 2,350 | 22.3 (523) | 15.4 (362) | 6.9 (163) | 20.2 (475) | 31.8 (747) |
| 102 | 15,740 | 33.1 (5,214) | 14.6 (2,293) | 13.2 (2,078) | 11.9 (1,879) | 26.6 (4,184) |
| 103 | 4,753 | 15.2 (723) | 22.0 (1,047) | 12.8 (608) | 23.8 (1,130) | 24.7 (1,173) |
| 104 | 20,719 | 36.0 (7,461) | 9.4 (1,956) | 12.5 (2,596) | 11.8 (2,439) | 29.4 (6,083) |
| 105 | 3,566 | 21.6 (772) | 13.0 (465) | 5.6 (199) | 29.1 (1,036) | 29.5 (1,051) |
| 106 | 11,710 | 28.0 (3,281) | 11.2 (1,312) | 16.3 (1,908) | 12.5 (1,469) | 29.6 (3,465) |
| 107 | 7,914 | 21.1 (1,669) | 13.5 (1,066) | 28.9 (2,287) | 18.4 (1,454) | 17.6 (1,391) |
| 108 | 22,177 | 16.3 (3,621) | 15.3 (3,389) | 31.2 (6,911) | 20.3 (4,509) | 14.6 (3,239) |
| 109 | 12,977 | 31.2 (4,047) | 6.5 (841) | 23.5 (3,044) | 13.5 (1,746) | 21.9 (2,837) |
| 110 | 6,398 | 26.5 (1,693) | 28.6 (1,832) | 6.2 (397) | 19.8 (1,266) | 18.5 (1,183) |
| 111 | 6,392 | 33.3 (2,127) | 10.9 (695) | 13.5 (865) | 19.6 (1,252) | 22.0 (1,408) |
| 112 | 5,900 | 25.0 (1,476) | 26.1 (1,539) | 11.2 (662) | 16.0 (945) | 19.0 (1,120) |
| 113 | 3,697 | 15.7 (579) | 21.7 (804) | 5.6 (207) | 30.5 (1,128) | 18.2 (674) |
| 114 | 23,072 | 26.8 (6,190) | 8.2 (1,886) | 13.8 (3,175) | 34.8 (8,030) | 16.0 (3,686) |
| 115 | 12,340 | 25.3 (3,116) | 13.2 (1,635) | 6.8 (841) | 22.4 (2,759) | 31.2 (3,855) |
| 120 | 3,114 | 24.8 (773) | 18.4 (573) | 7.3 (226) | 33.8 (1,051) | 14.0 (435) |
| 121 | 3,705 | 25.7 (951) | 15.1 (561) | 9.9 (366) | 25.1 (929) | 22.5 (835) |
| 122 | 3,537 | 20.8 (735) | 15.3 (540) | 5.2 (185) | 38.2 (1,351) | 19.2 (678) |
| 123 | 3,157 | 21.7 (684) | 15.1 (478) | 18.2 (575) | 28.4 (896) | 15.7 (497) |

Left out of the table: 2,801 closed all-eight complaints with no precinct.

## S8. Closing codes by year, 2020 to 2026-11 (all Illegal Parking, all statuses; files: 04-texts.json)

*Shows:* which of the city's closing texts was attached to the complaint. *Cannot show:* what happened at the place. Counted by the city's server from each exact text; the codes are given by this study.

| year | logged | % T | % A | % W | % C | % G1 | % G2 | % N | % J | % R | % P | % E | % X | % 0 |
|---|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|
| 2020 | 194,281 | 13.4 (26,073) | 0.01 (13) | 0.00 (0) | 0.00 (0) | 0.00 (0) | 22.4 (43,548) | 18.6 (36,042) | 1.2 (2,325) | 3.6 (7,030) | 0.15 (300) | 0.04 (75) | 40.5 (78,593) | 0.15 (282) |
| 2021 | 317,982 | 18.4 (58,589) | 0.01 (16) | 0.00 (0) | 0.00 (0) | 0.00 (0) | 18.1 (57,451) | 16.9 (53,643) | 1.8 (5,697) | 3.8 (11,931) | 0.08 (269) | 0.04 (114) | 41.0 (130,254) | 0.01 (18) |
| 2022 | 405,943 | 19.5 (79,113) | 0.01 (24) | 0.00 (0) | 0.00 (0) | 0.00 (0) | 18.5 (75,283) | 16.5 (67,054) | 1.7 (6,855) | 3.1 (12,666) | 0.09 (384) | 0.03 (102) | 40.5 (164,424) | 0.01 (38) |
| 2023 | 476,809 | 17.1 (81,596) | 0.01 (59) | 0.00 (0) | 0.00 (0) | 0.00 (0) | 17.0 (81,083) | 17.9 (85,529) | 1.8 (8,541) | 2.4 (11,451) | 0.13 (628) | 0.05 (236) | 43.6 (207,672) | 0.00 (14) |
| 2024 | 505,728 | 18.4 (93,260) | 0.01 (58) | 0.00 (0) | 0.00 (0) | 0.00 (0) | 17.3 (87,626) | 16.4 (83,090) | 1.4 (6,990) | 1.7 (8,719) | 0.09 (445) | 0.05 (260) | 44.5 (225,267) | 0.00 (13) |
| 2025 | 577,257 | 22.7 (131,166) | 0.01 (80) | 0.00 (4) | 2.2 (12,593) | 3.1 (18,170) | 15.4 (88,716) | 16.2 (93,390) | 1.0 (5,868) | 0.98 (5,684) | 0.13 (759) | 0.06 (332) | 38.2 (220,493) | 0.00 (2) |
| 2026 | 585,682 | 23.2 (135,812) | 0.02 (88) | 0.00 (3) | 19.6 (114,613) | 26.2 (153,236) | 12.9 (75,265) | 16.2 (95,067) | 0.97 (5,693) | 0.74 (4,363) | 0.14 (792) | 0.05 (305) | 0.06 (325) | 0.02 (120) |

Each distinct closing text (first 80 characters, and its length), its code, first and last month of logging, and count:

| text (first 80 characters) | characters | code | first month | last month | complaints |
|---|--:|--:|--:|--:|--:|
| The Police Department responded to the complaint and took action to fix the cond | 86 | X | 2020-01 | 2025-11 | 552,226 |
| The Police Department responded and upon arrival those responsible for the condi | 95 | X | 2020-01 | 2025-11 | 465,628 |
| The Police Department issued a summons in response to the complaint. | 68 | T | 2020-01 | 2025-11 | 450,771 |
| The Police Department responded to the complaint and with the information availa | 135 | G2 | 2020-01 | 2025-11 | 424,428 |
| The Police Department responded to the complaint and determined that police acti | 101 | N | 2020-01 | 2025-11 | 408,547 |
| The New York City Police Department responded to the complaint and observed no c | 434 | G1 | 2025-11 | 2026-11 | 171,406 |
| The New York City Police Department responded to the complaint and their investi | 366 | T | 2025-11 | 2026-11 | 154,838 |
| The New York City Police Department responded to the complaint and their investi | 700 | C | 2025-09 | 2026-11 | 127,206 |
| The New York City Police Department responded to the complaint and their investi | 452 | N | 2025-11 | 2026-11 | 105,253 |
| The New York City Police Department responded to the complaint and with the info | 593 | G2 | 2025-11 | 2026-11 | 84,544 |
| The Police Department reviewed your complaint and provided additional informatio | 88 | R | 2020-01 | 2026-11 | 61,844 |
| This complaint does not fall under the Police Department's jurisdiction. | 72 | J | 2020-01 | 2025-11 | 35,729 |
| Your request can not be processed at this time because of insufficient contact i | 185 | X | 2020-01 | 2025-10 | 8,686 |
| Your complaint has been received but does not fall under the jurisdiction of the | 370 | J | 2025-11 | 2026-11 | 6,240 |
| The Police Department responded to the complaint and a report was prepared. | 75 | P | 2020-01 | 2025-11 | 2,680 |
| The Police Department responded to the complaint but officers were unable to gai | 106 | E | 2020-01 | 2025-11 | 1,070 |
| The New York City Police Department responded to the complaint and a report was  | 301 | P | 2025-11 | 2026-11 | 897 |
| (no text) | 0 | 0 | 2020-03 | 2026-11 | 487 |
| The New York City Police Department responded to the complaint but officers were | 515 | E | 2025-11 | 2026-11 | 354 |
| The New York City Police Department responded to the complaint and their investi | 368 | X | 2025-11 | 2026-05 | 265 |
| The Police Department made an arrest in response to the complaint. | 66 | A | 2020-01 | 2025-11 | 239 |
| Your service request cannot be processed at this time because of insufficient co | 385 | X | 2025-11 | 2026-05 | 135 |
| The New York City Police Department responded to the complaint and their investi | 364 | A | 2025-11 | 2026-11 | 99 |
| Your complaint has been received by the Police Department and additional informa | 109 | X | 2020-01 | 2025-10 | 67 |
| The New York City Police Department responded to the complaint and their investi | 350 | N | 2025-11 | 2026-05 | 15 |
| The New York City Police Department responded to the complaint and observed no e | 429 | X | 2026-03 | 2026-09 | 13 |
| The New York City Police Department responded to the complaint and requested a t | 298 | W | 2025-11 | 2026-04 | 7 |
| The New York City Police Department responded to the complaint and observed an e | 476 | X | 2025-11 | 2026-07 | 3 |
| Your complaint has been received by the New York City Police Department and assi | 405 | X | 2026-04 | 2026-07 | 3 |
| Your complaint has been received by the Police Department and it has been determ | 214 | X | 2020-08 | 2020-09 | 2 |

## S9. G1 against G2

*Shows:* which of the city's closing texts was attached to the complaint. *Cannot show:* what happened at the place.

| year (server) | G1 | G2 | % G1 of the two |
|---|--:|--:|--:|
| 2020 | 0 | 43,548 | 0.00 (0) |
| 2021 | 0 | 57,451 | 0.00 (0) |
| 2022 | 0 | 75,283 | 0.00 (0) |
| 2023 | 0 | 81,083 | 0.00 (0) |
| 2024 | 0 | 87,626 | 0.00 (0) |
| 2025 | 18,170 | 88,716 | 17.0 (18,170) |
| 2026 | 153,236 | 75,265 | 67.1 (153,236) |

| descriptor (W12 rows) | G1 | G2 | % G1 of the two |
|---|--:|--:|--:|
| Blocked Bike Lane | 9,173 | 3,388 | 73.0 (9,173) |
| Double Parked Blocking Traffic | 11,885 | 5,145 | 69.8 (11,885) |
| Blocked Hydrant | 57,415 | 20,831 | 73.4 (57,415) |
| Blocked Crosswalk | 12,569 | 5,755 | 68.6 (12,569) |
| Blocked Sidewalk | 17,288 | 11,371 | 60.3 (17,288) |
| Posted Parking Sign Violation | 34,198 | 19,781 | 63.4 (34,198) |
| Double Parked Blocking Vehicle | 7,194 | 3,383 | 68.0 (7,194) |
| Parking Permit Improper Use | 6,745 | 3,288 | 67.2 (6,745) |
| All eight | 156,467 | 72,942 | 68.2 (156,467) |
| All Illegal Parking | 164,577 | 81,019 | 67.0 (164,577) |

## S10. Station houses (100 m of the seven listed) against the street (all eight)

*Shows:* how complaints placed within 100 m of the seven listed station houses differ from the rest. *Cannot show:* anything about the other station houses: only seven are listed.

| zone | logged | closed | under 2 min | under 5 min | closed G1, G2, N or C | closed T (summons) |
|---|--:|--:|--:|--:|--:|--:|
| at a listed station house | 32,452 | 32,451 | 9.6% (3,131/32,451) | 23.5% (7,633/32,451) | 99.1% (32,150/32,451) | 0.64% (208/32,451) |
| street | 522,738 | 522,635 | 0.20% (1,043/522,635) | 0.77% (4,029/522,635) | 72.9% (380,867/522,635) | 25.3% (132,330/522,635) |
| no place | 3,325 | 3,324 | 0.12% (4/3,324) | 0.66% (22/3,324) | 79.2% (2,634/3,324) | 17.8% (592/3,324) |

| station house | logged within 100 m | under 5 min |
|---|--:|--:|
| 94th Precinct | 5,917 | 23.2% (1,370/5,916) |
| 108th Precinct | 8,244 | 33.1% (2,729/8,244) |
| 114th Precinct | 6,740 | 44.6% (3,007/6,740) |
| 76th Precinct | 4,148 | 3.2% (131/4,148) |
| 88th Precinct | 3,726 | 3.7% (137/3,726) |
| 84th Precinct | 2,878 | 6.6% (189/2,878) |
| 28th Precinct | 799 | 8.8% (70/799) |

## S11. At most how much a fuller station-house list could change the street figure

*Shows:* an upper bound on what a fuller station-house list could change, as if every one of the 77 busiest places were a station house. *Cannot show:* an estimate: most of those places are not station houses.

| street complaints (all eight) | under 5 min |
|---|--:|
| as the app counts them (seven station houses left out) | 0.77% (4,029/522,635) |
| also leaving out the 77 places with the most complaints (56,598 complaints) | 0.68% (3,374/497,897) |

## S12. Places that recur (all eight, complaints with a place; no place is named)

*Shows:* how much of the complaints come from places that recur. *Cannot show:* who filed them; one person may file many times.

| complaints at the place in W12 | places | complaints at them | under 5 min there | under 5 min elsewhere |
|---|--:|--:|--:|--:|
| 10+ | 8,660 | 51.6% (286,707/555,190) | 3.6% (10,213/286,669) | 0.54% (1,449/268,417) |
| 50+ | 1,058 | 25.2% (140,153/555,190) | 6.6% (9,195/140,135) | 0.59% (2,467/414,951) |
| 100+ | 317 | 16.2% (90,061/555,190) | 9.7% (8,731/90,047) | 0.63% (2,931/465,039) |
| 500+ | 14 | 6.6% (36,810/555,190) | 21.2% (7,806/36,805) | 0.74% (3,856/518,281) |

Places with any complaint: 151,322.

## S13 (4a). Visit-text closings entered less than T minutes after logging, with a place, away from the listed station houses

*Shows:* the time from logging to closing is an upper bound on the time between 311 logging the complaint and someone entering that police responded; under 2 minutes leaves no time to travel. *Cannot show:* that nobody came; an officer already standing at the spot, or a complaint logged late by 311, would also give it.

| group | T = 1 min | T = 2 min | T = 5 min |
|---|--:|--:|--:|
| Blocked Bike Lane | 0.08% (15/19,549) | 0.36% (71/19,549) | 1.6% (309/19,549) |
| Double Parked Blocking Traffic | 0.05% (18/33,238) | 0.17% (55/33,238) | 0.74% (247/33,238) |
| Blocked Hydrant | 0.03% (45/172,535) | 0.11% (183/172,535) | 0.45% (779/172,535) |
| Blocked Crosswalk | 0.03% (11/39,250) | 0.11% (42/39,250) | 0.56% (219/39,250) |
| Blocked Sidewalk | 0.03% (19/58,515) | 0.14% (80/58,515) | 0.61% (357/58,515) |
| Posted Parking Sign Violation | 0.10% (148/149,629) | 0.29% (441/149,629) | 1.0% (1,540/149,629) |
| Double Parked Blocking Vehicle | 0.01% (2/17,552) | 0.07% (13/17,552) | 0.32% (56/17,552) |
| Parking Permit Improper Use | 0.11% (27/24,059) | 0.35% (85/24,059) | 1.1% (275/24,059) |
| All eight | 0.06% (285/514,327) | 0.19% (970/514,327) | 0.74% (3,782/514,327) |
| All Illegal Parking | 0.05% (316/582,522) | 0.19% (1,122/582,522) | 0.78% (4,558/582,522) |

| precinct (15 with most at T = 5) | T = 1 | T = 2 | T = 5 |
|---|--:|--:|--:|
| 75 | 0.32% (55/17,186) | 0.76% (130/17,186) | 2.0% (352/17,186) |
| 107 | 0.67% (53/7,854) | 1.8% (139/7,854) | 4.3% (338/7,854) |
| 78 | 0.40% (47/11,758) | 0.99% (116/11,758) | 2.5% (298/11,758) |
| 84 | 0.05% (7/13,650) | 0.24% (33/13,650) | 1.0% (138/13,650) |
| 62 | 0.01% (3/23,974) | 0.07% (16/23,974) | 0.45% (109/23,974) |
| 109 | 0.02% (3/12,514) | 0.18% (22/12,514) | 0.87% (109/12,514) |
| 108 | 0.03% (4/13,386) | 0.15% (20/13,386) | 0.79% (106/13,386) |
| 115 | 0.02% (3/12,157) | 0.21% (26/12,157) | 0.83% (101/12,157) |
| 88 | 0.05% (4/7,695) | 0.19% (15/7,695) | 1.3% (101/7,695) |
| 60 | 0.01% (1/8,226) | 0.16% (13/8,226) | 1.1% (91/8,226) |
| 77 | 0.11% (6/5,511) | 0.47% (26/5,511) | 1.6% (90/5,511) |
| 1 | 0.08% (5/6,426) | 0.28% (18/6,426) | 1.3% (86/6,426) |
| 17 | 0.10% (2/1,947) | 0.87% (17/1,947) | 4.1% (79/1,947) |
| 90 | 0.03% (2/7,075) | 0.28% (20/7,075) | 1.1% (79/7,075) |
| 114 | 0.01% (2/16,143) | 0.10% (16/16,143) | 0.46% (75/16,143) |

Counted in every column above, as the spec's rule for 'under X' says: closings stamped before the logging time (0 among all eight, 0 among all Illegal Parking). With no precinct, and so not ranked: 13 at T = 5.

Precincts with at least one such closing: T = 1: 53, T = 2: 71, T = 5: 76 (of 77 precincts with complaints).

## S14 (4b). Batches: visit-text closings in one precinct entered within the same 60 seconds at k or more places

*Shows:* the closing time is when results were entered, not when places were visited; a strong batch shows one result entered minutes after logging together with results for places far away. *Cannot show:* that the other places were not visited earlier; results typed in together after real visits look the same.

| window, k | batches | complaints in them (share of visit-text closings with a precinct) | precincts | median spread | spread >= 1 km | spread >= 3 km | strong (a member under 5 min) | strong (a member under 2 min) |
|---|--:|--:|--:|--:|--:|--:|--:|--:|
| 60 s from the first closing, k = 3 | 11,930 | 6.8% (41,850/614,882) | 76 | 854 m | 45.6% (5,440/11,930) | 7.7% (924/11,930) | 2.2% (263/11,930) | 0.95% (113/11,930) |
| 60 s from the first closing, k = 5 | 464 | 0.52% (3,211/614,882) | 52 | 867 m | 46.8% (217/464) | 9.3% (43/464) | 7.3% (34/464) | 3.2% (15/464) |
| 60 s from the first closing, k = 10 | 12 | 0.03% (211/614,882) | 6 | 1,167 m | 50.0% (6/12) | 16.7% (2/12) | 8.3% (1/12) | 8.3% (1/12) |
| same calendar minute, k = 3 | 6,099 | 3.6% (21,831/614,882) | 75 | - | - | - | 2.8% (171/6,099) | 1.1% (70/6,099) |
| same calendar minute, k = 5 | 270 | 0.32% (1,939/614,882) | 44 | - | - | - | 8.1% (22/270) | 2.6% (7/270) |
| same calendar minute, k = 10 | 10 | 0.03% (173/614,882) | 5 | - | - | - | 10.0% (1/10) | 10.0% (1/10) |
| 60 s, on resolution_action_updated_date, k = 3 | 11,986 | 6.8% (42,090/614,882) | 76 | - | - | - | 2.2% (264/11,986) | 0.93% (111/11,986) |
| 60 s, on resolution_action_updated_date, k = 5 | 471 | 0.53% (3,238/614,882) | 53 | - | - | - | 7.4% (35/471) | 3.4% (16/471) |
| 60 s, on resolution_action_updated_date, k = 10 | 11 | 0.03% (195/614,882) | 6 | - | - | - | 9.1% (1/11) | 9.1% (1/11) |

| identical closing second, one precinct | groups | complaints in them |
|---|--:|--:|
| 2+ places | 4,789 | 10,524 |
| 3+ places | 409 | 1,353 |

### S14 against chance: looked at afterwards, not in the spec (2026-12-15)

Added after the tables were seen, in answer to an outside review that asked how many of these batches a busy precinct
would give by coincidence. Each visit-text closing time was moved by a whole number of seconds drawn at random,
evenly, from minus W to plus W, each closing on its own, inside its own precinct; then the same greedy 60-second rule
was run. That keeps how many closings each precinct enters and, to within W, when in the day; it breaks any entering
together. Five fixed seeds for each W; the cell is the mean, with the lowest and highest of the five in brackets.
Computed by `afterwards.py batch-null`; the "as entered" column equals S14 above (the script stops otherwise).
*Shows:* how far the batches exceed what the precincts' volume and daily rhythm give by chance. *Cannot show:* which
batches are coincidence; with W = 5 minutes, results entered a few minutes apart can still fall together, so that
column is the higher baseline and W = 30 minutes the lower.

| batches at k or more places, one precinct, 60 s | as entered (S14) | times shifted up to +-5 min | times shifted up to +-10 min | times shifted up to +-30 min |
|---|--:|--:|--:|--:|
| k = 3: batches | 11,930 | 4,674 (4,575 to 4,788) | 3,019 (2,988 to 3,065) | 1,528 (1,469 to 1,584) |
| k = 3: complaints in them | 41,850 | 15,336 (15,013 to 15,715) | 9,732 (9,655 to 9,860) | 4,793 (4,611 to 4,965) |
| k = 5: batches | 464 | 135 (125 to 149) | 67 (63 to 72) | 23 (20 to 27) |
| k = 5: complaints in them | 3,211 | 810 (762 to 880) | 418 (396 to 454) | 130 (113 to 147) |
| k = 10: batches | 12 | 2 (1 to 4) | 1 (0 to 2) | 0 (0 to 0) |
| k = 10: complaints in them | 211 | 31 (11 to 54) | 18 (0 to 28) | 0 (0 to 0) |

## S15 (4c). Closings before logging, and times stamped on the exact minute

*Shows:* whether the closing time is typed or rounded by hand, or set by a machine (near 1 in 60, 1.67%, if a machine stamps it). *Cannot show:* who entered it.

| period (all Illegal Parking) | closed before logged | closing on :00 seconds | logging on :00 seconds |
|---|--:|--:|--:|
| W12 rows | 0 | 1.7% (10,411/629,722) | 1.6% (10,346/629,843) |
| 2020 (server) | 2 | 1.7% (3,213/194,277) | 1.6% (3,038/194,281) |
| 2021 (server) | 8 | 1.7% (5,381/317,982) | 1.7% (5,250/317,982) |
| 2022 (server) | 6 | 1.7% (6,739/405,923) | 1.6% (6,601/405,943) |
| 2023 (server) | 10 | 1.7% (8,098/476,809) | 1.6% (7,707/476,809) |
| 2024 (server) | 1 | 1.7% (8,400/505,728) | 1.7% (8,372/505,728) |
| 2025 (server) | 4 | 1.6% (9,475/577,257) | 1.9% (10,750/577,257) |
| 2026 (server) | 0 | 1.7% (9,679/585,561) | 1.6% (9,551/585,682) |

| precinct (10 highest of those with 1,000+ closings) | closings on :00 seconds |
|---|--:|
| 23 | 2.6% (47/1,836) |
| 101 | 2.3% (61/2,665) |
| 5 | 2.1% (66/3,181) |
| 17 | 2.1% (43/2,093) |
| 121 | 2.0% (102/5,071) |
| 123 | 1.9% (80/4,141) |
| 40 | 1.9% (128/6,708) |
| 24 | 1.9% (64/3,436) |
| 68 | 1.9% (347/18,675) |
| 26 | 1.8% (40/2,204) |

Precincts with 1,000+ closings: 76; lowest share among them: 1.2% (33/2,690) (precinct 81).

## S16 (4d). Places with repeated G1, G2 or N closings, which the spec calls "gone or no action" (all eight; no place is named)

*Shows:* a place closed with these texts again and again. *Cannot show:* that it was the same car, or that each complaint was a new one (one person may file repeatedly).

| rule | places | their G1, G2 or N closings (W12) | precincts with most such places (precinct: places) |
|---|--:|--:|--:|
| 3+ within 7 days | 7,209 | 141,997 | 62: 348, 104: 303, 78: 301, 61: 267, 114: 244, 68: 239, 75: 236, 102: 232, 109: 220, 84: 218 |
| 5+ within 7 days | 1,967 | 90,064 | 78: 128, 62: 113, 75: 94, 84: 81, 61: 77, 104: 77, 114: 73, 102: 63, 66: 55, 68: 53 |
| 10+ within 30 days | 1,172 | 79,905 | 62: 75, 75: 64, 78: 58, 61: 52, 84: 51, 102: 44, 104: 44, 114: 41, 50: 38, 66: 36 |

G1, G2 or N closings with a place (all eight): 310,065, at 107,427 places.

## S17 (4e). After a G1, G2, N or C closing, another complaint logged at the same place (all eight)

*Shows:* how often the city's own data holds "closed, and someone complained there again soon after". *Cannot show:* that it was the same car. Complaints logged after 2026-11-30 are not in the rows, so closings at the end of the window are undercounted.

| descriptor of the closed complaint | G1, G2, N or C closings with a place | new complaint there within 60 min | within 3 h | within 24 h |
|---|--:|--:|--:|--:|
| Blocked Bike Lane | 18,027 | 1.9% (341/18,027) | 3.1% (560/18,027) | 9.6% (1,729/18,027) |
| Double Parked Blocking Traffic | 27,599 | 2.1% (569/27,599) | 3.5% (979/27,599) | 11.7% (3,229/27,599) |
| Blocked Hydrant | 113,399 | 3.0% (3,357/113,399) | 5.5% (6,251/113,399) | 21.7% (24,563/113,399) |
| Blocked Crosswalk | 29,262 | 2.4% (700/29,262) | 4.0% (1,180/29,262) | 13.7% (4,021/29,262) |
| Blocked Sidewalk | 78,965 | 37.3% (29,419/78,965) | 38.8% (30,630/78,965) | 48.1% (37,967/78,965) |
| Posted Parking Sign Violation | 111,639 | 3.9% (4,396/111,639) | 6.5% (7,242/111,639) | 20.4% (22,820/111,639) |
| Double Parked Blocking Vehicle | 14,361 | 1.1% (156/14,361) | 1.6% (225/14,361) | 5.3% (760/14,361) |
| Parking Permit Improper Use | 19,765 | 4.6% (905/19,765) | 7.4% (1,463/19,765) | 18.8% (3,706/19,765) |
| All eight | 413,017 | 9.6% (39,843/413,017) | 11.8% (48,530/413,017) | 23.9% (98,795/413,017) |

### S17, split by place: looked at afterwards, not in the spec (2026-12-15)

Added after the tables were seen, in answer to an outside review: 28,475 of the 39,843 closings followed by another
complaint within 60 minutes are at the seven listed station houses. The split uses the study's own station-house rule
(the published point within 100 m of one of the seven listed points, as S10); "street" = has a place and is not at
one of them. Computed by `afterwards.py s17-split`, which shares no code with `analyze.py`; street plus station
equals the S17 row above in every row and column (the script stops otherwise). *Shows:* where the S17 figures come
from. *Cannot show:* why the share is so high at the station houses, or that it was the same car.

| descriptor of the closed complaint | street: G1, G2, N or C closings with a place | street: new complaint there within 60 min | within 3 h | within 24 h | at the seven station houses: such closings | within 60 min | within 3 h | within 24 h |
|---|--:|--:|--:|--:|--:|--:|--:|--:|
| Blocked Bike Lane | 18,013 | 1.9% (339/18,013) | 3.1% (558/18,013) | 9.6% (1,726/18,013) | 14 | 14.3% (2/14) | 14.3% (2/14) | 21.4% (3/14) |
| Double Parked Blocking Traffic | 27,582 | 2.1% (566/27,582) | 3.5% (976/27,582) | 11.7% (3,225/27,582) | 17 | 17.6% (3/17) | 17.6% (3/17) | 23.5% (4/17) |
| Blocked Hydrant | 113,292 | 3.0% (3,354/113,292) | 5.5% (6,247/113,292) | 21.7% (24,550/113,292) | 107 | 2.8% (3/107) | 3.7% (4/107) | 12.1% (13/107) |
| Blocked Crosswalk | 29,219 | 2.4% (698/29,219) | 4.0% (1,178/29,219) | 13.7% (4,016/29,219) | 43 | 4.7% (2/43) | 4.7% (2/43) | 11.6% (5/43) |
| Blocked Sidewalk | 48,113 | 2.6% (1,264/48,113) | 4.4% (2,112/48,113) | 15.1% (7,242/48,113) | 30,852 | 91.3% (28,155/30,852) | 92.4% (28,518/30,852) | 99.6% (30,725/30,852) |
| Posted Parking Sign Violation | 111,440 | 3.9% (4,384/111,440) | 6.5% (7,227/111,440) | 20.4% (22,770/111,440) | 199 | 6.0% (12/199) | 7.5% (15/199) | 25.1% (50/199) |
| Double Parked Blocking Vehicle | 14,353 | 1.1% (156/14,353) | 1.6% (225/14,353) | 5.3% (759/14,353) | 8 | 0.00% (0/8) | 0.00% (0/8) | 12.5% (1/8) |
| Parking Permit Improper Use | 18,855 | 3.2% (607/18,855) | 5.0% (951/18,855) | 15.0% (2,825/18,855) | 910 | 32.7% (298/910) | 56.3% (512/910) | 96.8% (881/910) |
| All eight | 380,867 | 3.0% (11,368/380,867) | 5.1% (19,474/380,867) | 17.6% (67,113/380,867) | 32,150 | 88.6% (28,475/32,150) | 90.4% (29,056/32,150) | 98.5% (31,682/32,150) |

## S18 (Q5). G1, G2, N or C closings: how soon after logging

*Shows:* how soon after logging these closings were entered, that is how often a person still nearby could be at the spot after the closing. *Cannot show:* whether the car was still there.

| descriptor | G1, G2, N or C closings | within 10 min | within 30 min | within 60 min | within 3 h | p25 min | p50 min | p75 min | p90 min |
|---|--:|--:|--:|--:|--:|--:|--:|--:|--:|
| Blocked Bike Lane | 18,051 | 4.3% (782/18,051) | 22.5% (4,065/18,051) | 46.0% (8,306/18,051) | 82.3% (14,861/18,051) | 32.5 | 67.5 | 139.4 | 257.2 |
| Double Parked Blocking Traffic | 28,108 | 2.3% (643/28,108) | 15.5% (4,352/28,108) | 34.1% (9,594/28,108) | 70.6% (19,840/28,108) | 44.0 | 96.8 | 208.4 | 394.7 |
| Blocked Hydrant | 113,816 | 1.6% (1,838/113,816) | 10.7% (12,204/113,816) | 25.6% (29,159/113,816) | 59.4% (67,625/113,816) | 58.6 | 134.6 | 300.6 | 576.2 |
| Blocked Crosswalk | 29,307 | 2.1% (601/29,307) | 13.5% (3,952/29,307) | 31.2% (9,144/29,307) | 67.1% (19,657/29,307) | 48.4 | 106.8 | 235.9 | 457.6 |
| Blocked Sidewalk | 79,243 | 15.7% (12,465/79,243) | 31.6% (25,056/79,243) | 50.4% (39,963/79,243) | 78.7% (62,362/79,243) | 21.0 | 59.2 | 152.6 | 338.6 |
| Posted Parking Sign Violation | 112,622 | 3.1% (3,537/112,622) | 16.0% (17,971/112,622) | 34.4% (38,754/112,622) | 70.2% (79,094/112,622) | 43.6 | 96.4 | 211.8 | 418.6 |
| Double Parked Blocking Vehicle | 14,709 | 1.4% (206/14,709) | 12.9% (1,902/14,709) | 31.3% (4,600/14,709) | 68.5% (10,070/14,709) | 49.0 | 103.7 | 223.6 | 428.6 |
| Parking Permit Improper Use | 19,795 | 4.5% (893/19,795) | 17.8% (3,527/19,795) | 35.9% (7,107/19,795) | 69.9% (13,835/19,795) | 40.4 | 93.5 | 215.0 | 428.7 |
| All eight | 415,651 | 5.0% (20,965/415,651) | 17.6% (73,029/415,651) | 35.3% (146,627/415,651) | 69.1% (287,344/415,651) | 41.6 | 96.5 | 222.1 | 446.7 |

## S19. How many other closings the precinct entered within 60 seconds of a G1, G2, N or C closing

*Shows:* how common it is for a precinct to enter other closings within 60 seconds of one of these. *Cannot show:* where or by whom they were entered.

| other closings within +-60 s in the precinct | G1, G2, N or C closings (all eight) |
|---|--:|
| 0 | 62.1% (256,934/413,606) |
| 1 | 22.6% (93,395/413,606) |
| 2-3 | 11.7% (48,349/413,606) |
| 4+ | 3.6% (14,928/413,606) |

## S20. How often the app's time-and-place search would find more than the rider's own complaint

*Shows:* how often a search by time and place would meet more than one complaint, with the city's point standing in for a phone's position. *Cannot show:* the ambiguity a real phone meets, which is larger: a lower bound.

| other Illegal Parking complaints found | within 150 m, 15 min before to 6 h after | within 60 m, 15 min before to 30 min after |
|---|--:|--:|
| 0 | 60.9% (3,367/5,526) | 80.1% (4,425/5,526) |
| 1 | 19.0% (1,050/5,526) | 12.7% (702/5,526) |
| 2-4 | 12.7% (703/5,526) | 6.0% (331/5,526) |
| 5+ | 7.3% (406/5,526) | 1.2% (68/5,526) |

Stand-ins: 5,526 complaints of the app descriptors with a place and a unique_key divisible by 100.

## S21. DOI 2024 Tables 12 and 13 on 2020-01-01 to 2022-08-30 (file 05-doi.json; shares of closed complaints)

*Shows:* which reading of the report's three rows is nearer this table's counts. *Cannot show:* the report's own numbers: its window began 2019-06-16, which this table does not hold.

| complaints | "or less" read as | logged / closed | cumulative 5 / 10 / 20 (%) | bands 0-5 / 5-10 / 10-20 (%) | DOI's rows (%) | distance, cumulative | distance, bands |
|---|--:|--:|--:|--:|--:|--:|--:|
| Illegal Parking, all | <= N:00 | 775,293 / 775,269 | 2.9 / 6.7 / 17.1 | 2.9 / 3.8 / 10.4 | 2.1 / 5.6 / 15.3 | 3.6 | 7.4 |
| Illegal Parking, all | whole minutes <= N | 775,293 / 775,269 | 3.6 / 7.6 / 18.2 | 3.6 / 4.0 / 10.7 | 2.1 / 5.6 / 15.3 | 6.4 | 7.7 |
| Parking Permit Improper Use | <= N:00 | 22,107 / 22,107 | 3.3 / 7.4 / 17.8 | 3.3 / 4.2 / 10.3 | 2.5 / 5.8 / 14.0 | 6.1 | 6.1 |
| Parking Permit Improper Use | whole minutes <= N | 22,107 / 22,107 | 3.9 / 8.4 / 18.9 | 3.9 / 4.4 / 10.5 | 2.5 / 5.8 / 14.0 | 8.9 | 6.3 |

## S22. Blocked Bike Lane closed in under 5 minutes, by year (from S5)

*Shows:* the share by calendar year in this table. *Cannot show:* a like-for-like check: the 2021 article ran to 2021-09-27 and chose its own categories.

| year | Blocked Bike Lane under 5 min |
|---|--:|
| 2020 | 4.5% (373/8,255) |
| 2021 | 6.2% (822/13,362) |
| 2022 | 4.3% (897/20,642) |
| 2023 | 5.4% (1,518/28,127) |
| 2024 | 4.1% (966/23,548) |
| 2025 | 1.1% (208/18,887) |
| 2026 | 1.6% (301/18,681) |

## S23 (Reading 2). By month of logging, all eight

*Shows:* whether these measures moved during the year. *Cannot show:* why; the dispatch system's launch date is not published.

| month logged | logged | closed | % 4a T=2 | % 4a T=5 | % closings on :00 (all IP) | % in a k=3 batch | % G1 | % G2 | % N | % C | % T |
|---|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|
| 2025-12 | 38,467 | 38,467 | 0.14 (51) | 0.60 (219) | 1.7 (732) | 5.7 (2,157) | 27.8 (10,682) | 13.2 (5,079) | 13.5 (5,200) | 16.6 (6,401) | 27.3 (10,496) |
| 2026-01 | 43,608 | 43,608 | 0.22 (88) | 0.76 (306) | 1.6 (797) | 6.3 (2,694) | 25.5 (11,121) | 11.9 (5,187) | 14.9 (6,498) | 18.7 (8,134) | 27.5 (11,973) |
| 2026-02 | 43,915 | 43,915 | 0.15 (60) | 0.57 (229) | 1.6 (770) | 7.1 (3,075) | 24.9 (10,946) | 12.2 (5,368) | 15.0 (6,607) | 19.1 (8,387) | 27.1 (11,905) |
| 2026-03 | 47,733 | 47,733 | 0.22 (97) | 0.70 (315) | 1.7 (921) | 7.2 (3,367) | 26.9 (12,856) | 13.4 (6,396) | 13.7 (6,544) | 18.4 (8,806) | 25.8 (12,310) |
| 2026-04 | 45,431 | 45,431 | 0.17 (69) | 0.54 (221) | 1.6 (843) | 7.1 (3,148) | 27.1 (12,333) | 13.6 (6,184) | 15.3 (6,939) | 19.5 (8,845) | 22.8 (10,336) |
| 2026-05 | 49,853 | 49,853 | 0.20 (92) | 0.68 (309) | 1.7 (944) | 7.2 (3,528) | 27.8 (13,836) | 14.0 (6,956) | 15.4 (7,653) | 18.3 (9,130) | 22.9 (11,433) |
| 2026-06 | 50,004 | 50,004 | 0.15 (67) | 0.63 (287) | 1.6 (910) | 7.6 (3,706) | 28.9 (14,435) | 13.8 (6,910) | 15.2 (7,612) | 18.6 (9,323) | 21.6 (10,802) |
| 2026-07 | 43,118 | 43,014 | 0.24 (96) | 0.82 (330) | 1.7 (840) | 5.8 (2,434) | 28.4 (12,221) | 13.0 (5,593) | 15.1 (6,496) | 18.8 (8,083) | 22.9 (9,845) |
| 2026-08 | 45,015 | 45,015 | 0.14 (57) | 0.84 (340) | 1.6 (831) | 5.8 (2,554) | 28.7 (12,911) | 13.6 (6,107) | 15.1 (6,798) | 20.0 (9,025) | 20.9 (9,416) |
| 2026-09 | 47,023 | 47,023 | 0.17 (76) | 0.75 (335) | 1.6 (855) | 5.8 (2,674) | 31.5 (14,802) | 12.3 (5,770) | 13.4 (6,284) | 18.0 (8,470) | 23.2 (10,887) |
| 2026-10 | 53,180 | 53,179 | 0.22 (108) | 0.92 (448) | 1.7 (1,011) | 6.7 (3,500) | 29.5 (15,711) | 12.5 (6,658) | 15.0 (7,976) | 18.6 (9,912) | 22.5 (11,951) |
| 2026-11 | 51,168 | 51,168 | 0.23 (109) | 0.95 (443) | 1.7 (957) | 7.1 (3,563) | 28.6 (14,613) | 13.2 (6,734) | 15.4 (7,880) | 18.1 (9,239) | 23.0 (11,776) |

## Checks: the same figures a second way

The server's count of W12 before the pages were fetched: 629,843 complaints, 629,722 closed. The rows hold 629,843 and 629,722: the same.

The server's count of W12 after the pages were fetched: 629,843 complaints, 629,722 closed. The rows hold 629,843 and 629,722: the same.

W12 by descriptor, counted by the city's server in one grouped request (file 02-check.json); durations by the spec's server formula. Shares are of closed complaints. Last column: the same counts from the rows.

| descriptor | logged | closed | closed before logged | under 1 min | under 2 min | under 5 min | over 3 h | closing on :00 | logging on :00 | visit text | from the rows |
|---|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|
| Blocked Bike Lane | 19,884 | 19,883 | 0 | 0.08 (15) | 0.36 (72) | 1.6 (312) | 16.9 (3,360) | 1.8 (366) | 1.6 (326) | 98.5 (19,589) | same |
| Double Parked Blocking Traffic | 34,277 | 34,267 | 0 | 0.06 (19) | 0.18 (63) | 0.79 (272) | 27.0 (9,261) | 1.6 (547) | 1.7 (581) | 98.7 (33,826) | same |
| Blocked Hydrant | 175,182 | 175,146 | 0 | 0.03 (54) | 0.12 (203) | 0.48 (844) | 33.6 (58,798) | 1.7 (2,916) | 1.6 (2,793) | 98.9 (173,317) | same |
| Blocked Crosswalk | 39,811 | 39,806 | 0 | 0.03 (11) | 0.11 (45) | 0.58 (231) | 29.0 (11,536) | 1.7 (660) | 1.7 (685) | 98.8 (39,348) | same |
| Blocked Sidewalk | 90,711 | 90,691 | 0 | 1.2 (1,087) | 3.5 (3,169) | 8.7 (7,879) | 20.9 (18,966) | 1.6 (1,444) | 1.7 (1,557) | 99.0 (89,791) | same |
| Posted Parking Sign Violation | 155,046 | 155,020 | 0 | 0.10 (159) | 0.31 (474) | 1.1 (1,664) | 26.3 (40,738) | 1.7 (2,570) | 1.6 (2,525) | 97.4 (151,074) | same |
| Double Parked Blocking Vehicle | 18,177 | 18,172 | 0 | 0.01 (2) | 0.08 (15) | 0.34 (62) | 27.9 (5,076) | 1.7 (311) | 1.7 (300) | 98.9 (17,980) | same |
| Parking Permit Improper Use | 25,427 | 25,425 | 0 | 0.17 (43) | 0.54 (137) | 1.7 (420) | 27.3 (6,937) | 1.6 (395) | 1.6 (412) | 98.4 (25,009) | same |
| Other descriptors | 71,328 | 71,312 | 0 | 0.05 (35) | 0.23 (165) | 1.2 (839) | 36.4 (25,933) | 1.7 (1,202) | 1.6 (1,167) | 96.7 (68,969) | same |
| All eight | 558,515 | 558,410 | 0 | 0.25 (1,390) | 0.75 (4,178) | 2.1 (11,684) | 27.7 (154,672) | 1.6 (9,209) | 1.6 (9,179) | 98.5 (549,934) | same |
| All Illegal Parking | 629,843 | 629,722 | 0 | 0.23 (1,425) | 0.69 (4,343) | 2.0 (12,523) | 28.7 (180,605) | 1.7 (10,411) | 1.6 (10,346) | 98.3 (618,903) | same |

Closing codes of all W12 complaints, two ways: the rows carry a code set by the server's `case` expression; the texts request returns each exact text by month, coded here by the same ordered patterns.

| code | from the rows | from the exact texts | difference |
|---|--:|--:|--:|
| T | 147,403 | 147,403 | +0 |
| A | 94 | 94 | +0 |
| W | 5 | 5 | +0 |
| C | 122,462 | 122,462 | +0 |
| G1 | 164,577 | 164,577 | +0 |
| G2 | 81,019 | 81,019 | +0 |
| N | 101,886 | 101,886 | +0 |
| J | 6,032 | 6,032 | +0 |
| R | 4,659 | 4,659 | +0 |
| P | 850 | 850 | +0 |
| E | 339 | 339 | +0 |
| X | 397 | 397 | +0 |
| 0 | 120 | 120 | +0 |

All Illegal Parking logged January to November 2026, two ways: the server's bands (S5) and the rows.

| measure | server (S5) | rows | difference |
|---|--:|--:|--:|
| n | 585,682 | 585,682 | +0 |
| closed | 585,561 | 585,561 | +0 |
| u1m | 1,364 | 1,364 | +0 |
| u2m | 4,138 | 4,138 | +0 |
| u5m | 11,936 | 11,936 | +0 |
| u10m | 24,284 | 24,284 | +0 |
| u30m | 102,245 | 102,245 | +0 |
| u60m | 214,417 | 214,417 | +0 |
| o3h | 168,094 | 168,094 | +0 |
| o12h | 20,542 | 20,542 | +0 |
| o24h | 2,727 | 2,727 | +0 |
