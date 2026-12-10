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
