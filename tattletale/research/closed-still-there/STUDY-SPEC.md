# Study spec: what the city's own data shows about NYPD's closings of illegal-parking complaints

Written 2026-12-10 00:55 New York time, **before any request of this study was made and before any of its numbers
exist**. Committed alone. A later change says so in a dated "Reading" section (a rule made precise before the number
it affects is computed) or "Deviation" section (a change made after a number was seen). Nothing above those sections
is rewritten.

What was already known when this was written (not results of this study): the 90-day descriptor counts and closing
texts from 17 requests made earlier tonight; the HANDOFF figure of 266 of 19,883 bike-lane complaints closed within
5 minutes (12 months to 2026-11-30); DOI 2024, Streetsblog 2021 and Arnav and Ensari (see `PRIOR-ART.md`).

## 1. Source, window, scope
- NYC Open Data `erm2-nwe9`, "311 Service Requests from 2020 to Present", `complaint_type = 'Illegal Parking'`.
- **Main window (W12):** `created_date` from 2025-12-01 00:00:00 to 2026-11-30 23:59:59 (the last 12 complete months;
  the table runs about a day behind, so November is complete when fetched on 2026-12-10). Rows are fetched for W12.
- **Trend window (WY):** `created_date` from 2020-01-01 to 2026-11-30, by calendar year (2026 = January to November),
  as grouped counts computed by the city's server.
- **DOI check window (WD):** `created_date` from 2020-01-01 to 2022-08-30 (DOI's window began 2019-06-16, which this
  table does not hold).
- **App descriptors:** the eight descriptors the app's nine buttons file: Blocked Bike Lane (BL), Double Parked
  Blocking Traffic (DT), Blocked Hydrant (HY), Blocked Crosswalk (CW), Blocked Sidewalk (SW), Posted Parking Sign
  Violation (PS, two buttons), Double Parked Blocking Vehicle (DV), Parking Permit Improper Use (PP). Every other
  Illegal Parking descriptor is OT. Tables give each app descriptor, "all eight", and "all Illegal Parking".
- Times are New York wall-clock time as published. A complaint whose logging and closing straddle a daylight-saving
  change is off by an hour (two nights a year); this is ignored.

## 2. Definitions
- **Closing time** = `closed_date`. `resolution_action_updated_date` (seen 2 to 12 s later in 60 of 60 rows earlier
  tonight) is used only as the robustness check named in test 4b.
- **Duration** = `closed_date - created_date` in seconds. Locally from the row times; on the server as
  `date_diff_d(date_trunc_ymd(closed),date_trunc_ymd(created))*86400 + (hh diff)*3600 + (mm diff)*60 + (ss diff)`.
- **Closed** = `closed_date` present. Duration shares use closed complaints as denominator; the number still open is
  given beside them. A negative duration (closed before logged) counts in every "under X" share and is also counted
  on its own.
- **"Under X minutes"** = duration < 60X seconds. **"Over X hours"** = duration >= 3600X seconds. Thresholds: under
  1, 2, 5, 10, 30, 60 minutes; over 3, 12, 24 hours. Medians exact from rows (W12), as the band holding the median
  for server tables (WY).
- **Closing code**, from `upper(resolution_description)`, first match wins in this order: `ISSUED A SUMMONS` T
  (ticketed); `MADE AN ARREST` A; `TOW TRUCK` W (towed); `CORRECTED WITHOUT THE NEED` C (moved along); `UPON THEIR
  ARRIVAL` G1 ("observed no criminal violation upon their arrival"); `NO EVIDENCE OF` G2 ("with the information
  available observed no evidence of a criminal violation at that time"); `NOT NECESSARY` N (no action needed);
  `JURISDICTION` J; `PROVIDED ADDITIONAL INFORMATION` R; `REPORT WAS PREPARED` P; `UNABLE TO GAIN ENTRY` E; no text 0;
  anything else X. G1 and G2 are always kept apart.
- **Contradicted labels** (a parked car seen after the closing contradicts them; the app's `CONTRADICTED`): G1, G2, N,
  C. **"Gone or no action"** (test 4d): G1, G2, N.
- **Visit text**: the closing text contains `RESPONDED TO THE COMPLAINT` (it says police responded, and in most codes
  what they observed). Expected to cover T, A, W, C, G1, G2, N, P, E; not J, R, 0.
- **Precinct** = digits of `police_precinct`. A row with no digits there has no precinct: it counts in citywide
  figures and is left out of precinct tables and of tests 4b and S19.
- **Place** = the published (`latitude`, `longitude`) rounded to 5 decimals (311 geocodes the address, so one address
  is one point). A row without coordinates has no place: it is left out of every place-based test (station houses,
  4a, 4b distances and places, 4d, S17, S20), and counted beside them.
- **Station house**: within 100 m (haversine, earth radius 6,371,009 m) of one of the seven points in
  `tattletale/geo/station-houses.json`, as the app does. "Street" = has a place and is not at a station house.
- **Flattering** = flattering to the claim that closings are implausible, or that the app's new feature can fire
  often. Every result leads with the **least** flattering figure of its announced range and says so.

## 3. Questions, measures and tables (S-numbers are the tables `STUDY-RESULTS.md` will hold, in this order)
**Q1 How fast.**
- S1: by descriptor (each, all eight, all Illegal Parking), W12: logged, closed, open, negative; shares under 1, 2,
  5, 10, 30, 60 min and over 3, 12, 24 h; median.
- S2: the same by closing code. S3: the same (n, under 2 and 5 min, over 3 h, median) by precinct, every precinct.
- S4: by hour of logging (0 to 23) and by weekday of logging: n, under 5 min, median.
- S5 (server): by year x descriptor, WY: n, shares in each band, the band holding the median.

**Q2 With what words.**
- S6: closing codes by descriptor, W12, shares with n. S7: G1, G2, N, C, T shares by precinct, W12.
- S8 (server): closing codes by year, WY, from monthly counts of each exact text; for each distinct text (shown by
  its first 80 characters) the first and last month it appears. S9: G1 against G2 by year and by descriptor.

**Q3 Where.**
- S10: station house / street / no place, W12, all eight: n, under 2 and 5 min, contradicted share, ticketed share;
  and each of the seven station houses: n, under 5 min.
- S11, what a fuller station-house list could change at most: drop the complaints at the 77 places with the most
  complaints (77 = the number of precincts' station houses, as if every one were among them) and recompute the street
  share under 5 minutes. An upper bound, not an estimate.
- S12: places with at least 10, 50, 100, 500 complaints in W12; complaints at them and their share; under-5-minute
  share at them and elsewhere. No place is named.

**Q4 Closings that are physically implausible or show how results are entered.** Each with what it can show.
- S13 (4a): visit-text closings with a place, away from station houses, entered less than T minutes after logging,
  T = 1, 2, 5; by descriptor and for all; numerator and denominator (visit-text closings with a place, away from
  station houses); precincts: the 15 with the most, and how many precincts have any. *Shows:* the time from logging
  to closing is an upper bound on the time between 311 logging the complaint and someone entering that police
  responded; under 2 minutes leaves no time to travel. *Cannot show:* that nobody came; an officer already standing at
  the spot, or a complaint logged late by 311, would also give it.
- S14 (4b): **batches**. Per precinct, visit-text closings sorted by closing time; a batch starts at the earliest
  closing not yet in a batch and takes every closing up to 60 s after it (greedy, non-overlapping; a chain longer
  than 60 s starts a new batch). A batch counts at k (k = 3, 5, 10) when it holds at least k different places. Per k:
  batches, complaints in them, share of all visit-text closings with a precinct, precincts with any, the spread (the
  largest distance between two of its places: median, share at least 1 km, at least 3 km), and **strong batches**:
  those holding a member that also meets 4a with T = 5 (also given for T = 2). Sensitivity rows: the same with the
  calendar minute (identical hh:mm) as the window; the same on `resolution_action_updated_date`. And same-second
  groups: visit-text closings in one precinct with an identical `closed_date` at 2+ and 3+ places. *Shows:* the
  closing time is when results were entered, not when places were visited; a strong batch shows one result entered
  minutes after logging together with results for places far away. *Cannot show:* that the other places were not
  visited earlier; results typed in together after real visits look the same.
- S15 (4c): closings before logging (count, W12 and by year); closings stamped on the exact minute (seconds = 00)
  against loggings stamped on the exact minute, W12 and by year (expected near 1 in 60 if times are machine stamps);
  the 10 precincts with the highest exact-minute share among those with at least 1,000 closings. *Shows:* whether
  the closing time is typed or rounded by hand, or set by a machine. *Cannot show:* who entered it.
- S16 (4d): places with at least 3 "gone or no action" closings logged within any 7 days, at least 5 within 7 days,
  at least 10 within 30 days: places, complaints, and the 10 precincts with the most such places. *Shows:* a spot
  closed as gone again and again. *Cannot show:* that it was the same car, or that each complaint was a new one (one
  person may file repeatedly).
- S17 (4e, added): of contradicted-label closings with a place, the share followed by another Illegal Parking
  complaint at the same place logged within 60 min, 3 h and 24 h after the closing time; by descriptor. *Shows:* how
  often the city's own data holds "closed, and someone complained there again soon after", the public counterpart of
  the app's record. *Cannot show:* that it was the same car.

**Q5 What a rider can catch.**
- S18: per descriptor and all eight, contradicted-label closings: share closed within 10, 30, 60, 180 min of logging,
  and the 25th, 50th, 75th and 90th percentile of minutes to close. That is how often a rider still nearby, or riding
  back, could be at the spot after the closing, and how long after sending they should come back.

**Checks of the app's own rules (`lib/followup.js`), added because the manager asked for them.**
- S19: for contradicted-label closings with a precinct, the number of other Illegal Parking closings in the same
  precinct within +-60 s (the app's `sameMinuteQueryUrl` sentence): shares 0, 1, 2 to 3, 4 or more.
- S20: match ambiguity. Stand-ins for riders' reports: W12 complaints of the app descriptors with a place and
  `unique_key` divisible by 100. For each: other Illegal Parking complaints within 150 m logged from 15 min before to
  6 h after it (the app's search): shares 0, 1, 2 to 4, 5 or more; and within 60 m and 30 min (the app's "strong"
  rule). The city's point stands in for the rider's GPS, which differs; so this is the ambiguity a perfect GPS would
  meet, a lower bound.

**Q6 A check against prior art.**
- S21: DOI Table 12 (illegal parking) and Table 13 (placards) on WD: shares closed within 5, 10, 20 minutes, read two
  ways: cumulative ("5 or less", "10 or less", "20 or less") and as bands (0-5, 5-10, 10-20). "Or less" is taken as
  duration <= N*60 s, and also as whole minutes <= N (duration < (N+1)*60 s). The reading whose three shares are
  nearer DOI's (smaller sum of absolute differences, in points) is called the better fit. DOI's window differs.
- S22: Blocked Bike Lane under 5 minutes in 2020 and 2021 (from S5) against Streetsblog's 2021 figures.

## 4. Request plan (NYC Open Data)
Plain HTTPS GET, `User-Agent: tattletale-nyc`, no token, no account; one request at a time, at least 4 s apart;
every request bounded by `created_date` and a `$limit`; each logged (time, URL, status, bytes) in the scratch
folder's `requests.log`. Stop at the first 403 or 429; a 503 is retried once after 60 s. **Cap: 60 requests; target:
no more than 43**, so that tonight's 17 earlier requests plus these stay within 60 too.
1. Rows, W12, CSV, paged by `unique_key` (`$order=unique_key`, `unique_key > last`), 50,000 rows a file, about 14 to
   16 files. Columns: `unique_key, created_date, closed_date, resolution_action_updated_date, status`, the descriptor
   code (server `case`), the closing code (server `case` on `upper(resolution_description)` as in section 2), the
   visit-text flag, `police_precinct, latitude, longitude`. No address column.
2. S5 and S15 by year: one grouped request (year, descriptor, duration band; counts, exact-minute and before-logging
   sums). If it fails twice, one request per year.
3. S8: one grouped request, month x exact closing text, WY. If it fails twice, one per year.
4. S21: one grouped request on WD, all Illegal Parking and placards apart, with the threshold sums.
Everything else (S1 to S4, S6, S7, S9 to S14, S16 to S20) is computed from the W12 rows on this laptop.

## 5. What no measure here can show
A closing time is when NYPD entered a result. The city does not publish whether or when an officer came, who entered
the result, or from where. No table here says an officer did or did not come; each says what the public data shows.
Repeat complaints may come from one person. Every number is "seen on the data" with its raw file; every table gives
the rows it rests on; a number not announced above appears only under "Not in the spec, looked at afterwards".

## Reading 1 (2026-12-10, about 01:15 New York time; rows were downloading, no table had been computed)
Where the text above leaves a choice open, this is the choice, made while writing the analysis code and before any
table was computed. The code is `analyze.py`; the requests are `soda.py`.
1. **Populations.** S2, S3, S4, S6, S7, S10, S11, S12, S16, S18 and S19's closings are the eight app descriptors
   together ("all eight"). S1, S6, S9, S13, S17 and S18 also give each descriptor. The batch tests (S14), the
   exact-minute test (S15), S19's "others" and S20's "others" use every Illegal Parking closing or complaint, any
   descriptor: a closing typed in the same minute counts whatever the complaint was about.
2. **S3** shows logged, closed, under 2 and 5 min, over 3 h, median; shares of closed complaints. **S4** groups by the
   hour and weekday (Monday first) of `created_date`.
3. **S6, S7**: code shares of closed complaints; open complaints are given beside, not as a code.
4. **S10**: a complaint within 100 m of two listed station houses counts for the nearer. **S11**: the 77 places are
   the 77 place keys with the most all-eight complaints (station-house places included); the street share is
   recomputed without every complaint at those places. **S12**: places and shares among all-eight complaints with a
   place; "elsewhere" = all-eight complaints with a place not at those places.
5. **S13**: the 15 precincts are ranked by their count at T = 5; "how many precincts have any" is given for T = 1, 2, 5.
6. **S14**: a batch window holds closings at t0 <= t <= t0 + 60 s. A visit-text closing with a precinct but no place
   counts as a complaint of its batch, not as a place. Spread = the largest haversine distance between two of the
   batch's places (at most its first 200 places, for time). The spread shares are of the batches counted at that k.
   Strong: at least one member is a visit-text closing with a place, away from the listed station houses, entered less
   than 5 (and 2) minutes after logging, whatever its descriptor. The calendar-minute and updated-time sensitivity rows
   give counts and strong shares, no spread. Same-second groups: identical `closed_date` to the second, one precinct,
   2+ and 3+ places.
7. **S15**: exact minute = the seconds of the time are 00. W12 from the rows (all Illegal Parking), years from the
   server's sums. Precinct list: among precincts with 1,000+ closings, the 10 highest shares, and the lowest.
8. **S16**: a place qualifies at (m, D) if m of its gone-or-no-action closings were logged within D days of each other
   (last minus first <= D x 86,400 s, sliding). "Complaints" = all gone-or-no-action closings at qualifying places in
   W12. A place's precinct = the precinct most of its complaints carry.
9. **S17**: the later complaint is any Illegal Parking complaint at the same place key, logged in (closing time,
   closing time + X], other than the closed complaint itself.
10. **S18**: "within X minutes" = duration < 60X s. Percentiles are nearest-rank, in minutes to 0.1.
11. **S19**: others = Illegal Parking closings, any descriptor and code, same precinct, closing time within +-60 s
    inclusive, the closing itself excluded.
12. **S20**: "others" have a place. The 150 m count uses logging times from 15 min before to 6 h after the stand-in's;
    the 60 m count uses 15 min before to 30 min after (the app's search starts 15 min before the send, and its strong
    rule ends 30 min after). Share with 0 others = how often the stand-in would be the only candidate.
13. **S21**: shares of closed complaints (logged given beside); "all" = placards + every other Illegal Parking
    descriptor. **S22**: full calendar years 2020 and 2021 (Streetsblog's 2021 ran to 2021-09-27).
14. Durations come from the published wall-clock strings, seconds kept, fractions dropped. A duplicate `unique_key`
    across pages is kept once. A row whose page came back as an error body is not a row.

## Reading 2 (2026-12-10, about 01:30 New York time; still downloading, no table computed): one table added
While the rows downloaded, a further search found that NYPD's commissioner announced in February 2026 a "digital
dispatch system for 311 jobs", expected to be fully working by spring 2026 (Streetsblog, 2026-02-13), and a "Q-Stat"
for 311 responses in March 2025. If it changed how results are entered, W12 straddles it. So one table is added,
from the W12 rows, defined now:
- **S23, by month of logging (2025-12 to 2026-11), all eight:** logged; closed; the 4a share at T = 2 and T = 5
  (same population as S13); closings on :00 seconds (all Illegal Parking, as S15); the share of visit-text closings
  with a precinct that fall in a batch counted at k = 3 (greedy window, as S14; each member counts in the month of
  its own logging; batches are formed over all Illegal Parking, the share is of all-eight members); and the G1, G2,
  N, C, T shares of closed complaints. *Shows:* whether these measures moved during the year. *Cannot show:* why; the
  dispatch system's launch date is not published.

## Note of 2026-12-15 on the two Readings above: what dates them
Reading 1 and Reading 2 are committed on 2026-12-15, character for character as they were found on disk, in the
commit that adds this note. Everything above this note is unchanged; the part above "Reading 1" is the spec as
committed alone on 2026-12-10 (commit 1653c33).
- **They were not committed when they were written.** The run that wrote them was cut off while rows were
  downloading, and the file stayed uncommitted for five days.
- **What dates them is a file time, not a commit time.** The file holding them was last written on 2026-12-10 at
  01:09:04 New York time, and the analysis code beside it at 01:09:39. A file time is weaker proof than a commit:
  a reader may discount the two Readings accordingly.
- The times the Readings give for themselves ("about 01:15", "about 01:30") are later than that file time. They
  were the writer's estimates, not clock readings; the file time is the better figure.
- **What the same disk shows about the state of the study then:** the request log holds 7 requests between 00:58
  and 01:17 that night (5 full pages of rows, two "service unavailable" answers, and one page cut short by a
  time-out). The analysis code writes its tables to an output folder; that folder was never created, and no results
  file exists. Whether the writer looked at the downloaded rows in any other way cannot be shown from the disk.
- They are committed on 2026-12-15 by a different worker, before any table of this study was computed and before
  the analysis code was run on any real row.

## Deviation 1 (2026-12-15, made before any number was seen): the rows are fetched on 2026-12-15, not 2026-12-10
Section 1 says the W12 rows are fetched on 2026-12-10. The download of that night stopped part-way (5 full pages
and one page cut short), and its pages are not used. The whole of W12, and the grouped tables, are fetched again on
2026-12-15 in one sitting. Reason: one snapshot of one day, not a mix of two. Effect: complaints still open on 12-10 may be closed
in this snapshot, and the city may have corrected rows in between; the window, the definitions and the tables are
unchanged.

## Reading 3 (2026-12-15, about 14:00 New York time; made while reading the code against the spec, before the code ran on any real row)
The analysis code was read line by line against the text above and made to pass a self-test on sixteen hand-made
rows (`selftest.py`, 71 checks). Where the code as found and the spec disagreed, or the spec left a choice, this is
what was decided. No table had been computed, and no real row had been through the code.
1. **A complaint with no precinct is not a precinct** (section 2). As found, the code printed "no precinct" as a row
   of S3 and S7 and could rank it in S13's and S16's lists. It is now left out of those rows and ranks, and its count
   is printed beside the table.
2. **S5, "shares in each band"**: the table gives the shares under 1, 2, 5, 10, 30, 60 minutes and over 3, 12, 24
   hours (sums of the server's bands, the same columns as S1), and the band holding the median.
3. **S8**: two closing texts are different texts when they differ anywhere, not only in their first 80 characters
   (as found, texts sharing 80 characters were merged). Each is shown by its first 80 characters and its length. The
   shares are of all complaints logged in the year; a complaint with no text is code 0.
4. **S13**: a closing stamped before the logging time counts as "less than T minutes", as section 2 says of every
   "under X"; how many there are is printed beside the table.
5. **S11**: when several places tie for the 77th rank, the lower place key is taken.
6. **S20** (a repair, no rule changed): the search grid's cells were a little under 150 m (149.8 m north to south,
   and under 150 m east to west north of about latitude 40.7), so a complaint within 150 m could have been missed;
   they are now at least 150 m everywhere in the city.
7. **Presentation**: in the wide tables each share is followed by its count in brackets, and the denominator is the
   "closed" (or stated) column of the same row. Headings name the codes (G1, G2, N, C) instead of the words
   "contradicted" and "gone"; the definitions of section 2 are unchanged.
8. **Requests**: the grouped requests (years, texts, doi) are sent before the rows, not after, because the session
   has a fixed end; and two requests not in section 4 are added: `count` (rows and closed rows in W12, sent before
   and after the pages, to check that the pages hold every row and that the table did not change meanwhile) and
   `check` (W12 by descriptor, counted by the server, a second way to S1 and S15). The limits of section 4 hold.
9. **Server files**: a result of 5,000 groups (the request's limit) or a cell found in two files stops the run
   instead of being counted. A page of rows that does not end in a line break is refused.

## Deviation 3 (2026-12-15, 14:07 New York time; before any row of the window, or any number from the rows, was seen): the rows are fetched one month of logging at a time
Section 4 pages the whole of W12 by `unique_key`. On 2026-12-15 the first such page was not answered: no byte came
in 300 seconds (request 06 of that day, logged). The same request, with the same columns, the same order and the
same 50,000-row limit, is now sent for one calendar month of `created_date` at a time: twelve windows that tile W12
second for second, and a month with more than 50,000 rows takes a second page (`soda.py rows-months`). Reason: each
request then makes the city's server read one month instead of the year, and the session has a fixed end.
Unchanged: the rows asked for, the limits of section 4, and every table. Check that nothing is lost: the total of
the rows must equal the server's own count of the window (`count`), sent before and after.

## Deviation 2 (a name only): point 8 of Reading 3 is listed as "Deviation 2" in `STUDY-RESULTS.md`
The order of the requests and the two added requests were decided before any number was seen. Their effect: the
tables the server counts were seen about fifteen minutes before the row tables were computed. Between the two,
`analyze.py` gained the "shows / cannot show" notes, the checks section and lower memory use; no rule of a table
changed, and the self-test gave the same answers before and after.

## Deviation 4 (2026-12-15, about 14:15 New York time, AFTER the row tables were seen): one repeated row removed from S17
S17's closings are those of the eight app descriptors (Reading 1, point 1). The code as run first also printed a
row "All Illegal Parking", which repeated the "All eight" row figure for figure. It was removed. No figure changed.

## After the tables (2026-12-15): the self-test was made stricter, the analysis was not changed
Sixteen deliberate breakages of `analyze.py` were tried against `selftest.py`. Fourteen made it fail at once. Two
did not: a station radius other than 100 m, and a search radius other than 150 m. One hand-made row was moved and
one added so that both now fail. This changed the test only.

## Note of 2026-12-15, after an outside review of the results (dated by the commit that adds it; nothing above is changed)
- **When Deviations 2 and 4 entered this file.** Both sections, and "After the tables", were committed together in
  0571e47 at 14:23, after the row tables had been computed. Deviation 4 is a change made after the tables were seen.
  "Deviation 2" gives a name to point 8 of Reading 3, which was committed before (0cf1fc0, 13:59:32); naming it
  changed no rule. `STUDY-RESULTS.md` lists the Readings and Deviations under the names used here, in this order.
- **Tables added afterwards.** In answer to the review, two tables were added to the results, each marked "looked at
  afterwards, not in the spec" as section 5 requires: S17 split by place (the seven listed station houses against
  the street) and S14 against chance (the batch rule on closing times moved at random). They are computed by
  `afterwards.py` and change no table above.

## Note of 2026-12-15 on when Reading 3 was committed (after the same review; dated by the commit that adds it)
By the files' times on disk, Reading 3 (0cf1fc0, 13:59:32) was committed 3 to 6 minutes after the server's first
three files had arrived (the window's count 13:53:42, the check by descriptor 13:54:20, the yearly bands that S5 is
computed from 13:56:42) and a minute before the texts file for S8 (14:00:39): no table had been computed from them
(the first analysis output folder was made at 13:59:46), but that no number in them had been seen cannot be shown.
