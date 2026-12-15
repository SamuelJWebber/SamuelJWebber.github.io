# Results: what the city's own data shows about NYPD's closings of illegal-parking complaints

Spec: `STUDY-SPEC.md`, committed alone as 1653c33 on 2026-12-10 before any request of the study. Readings 1 and 2
(committed cbc5d69; their date rests on a file time, see the note in the spec), Deviation 1 and Reading 3 (0cf1fc0)
were all committed before any table below was computed. Source: NYC Open Data `erm2-nwe9`, complaint type Illegal
Parking. **Snapshot: 2026-12-15** (the spec said 2026-12-10; Deviation 1). Proof level of every figure: **seen on
the data** (the city's public table as it stood that afternoon), unless a line says otherwise.

## Where this stands (2026-12-15, 14:10 New York time): PART of the study
- **Computed, complete:** the tables the city's server counts: S5, S8, S9 by year, S15 by year, S21, S22, and one
  grouped count of the 12-month window by descriptor (in "Checks").
- **Not computed:** every table that needs the rows of the 12-month window: S1 to S4, S6, S7, S9 by descriptor, S10
  to S14, the window's row and the precinct list of S15, S16 to S20, S23. The rows (629,843, in 13 pages) were
  still downloading when this was written. **No figure from an unfinished download is given here.**
- To finish: `python soda.py WORKDIR rows-all [LAST_KEY]` until the last page, `python soda.py WORKDIR count
  count-after`, then `python analyze.py WORKDIR ../../geo/station-houses.json`.

## In plain words (the least flattering figure of each range first)
"Flattering" means flattering to the idea that closings are implausible. All shares are of closed complaints.
1. **Closings within minutes are rare.** In the 12 months to 2026-11-30, for the eight kinds of complaint the app
   files: under 1 minute 0.25% (1,390 of 558,410), under 2 minutes 0.75% (4,178), under 5 minutes 2.1% (11,684).
   By kind, under 5 minutes runs from 0.34% (62 of 18,172, double parked blocking a vehicle) and 0.48% (844 of
   175,146, hydrant) to 8.7% (7,879 of 90,691, sidewalk); blocked bike lane 1.6% (312 of 19,883). Two thirds of
   the under-5-minute closings (7,879 of 11,684) are sidewalk complaints.
2. **Slow is far more common than fast:** 27.7% (154,672 of 558,410) were closed 3 hours or more after logging.
3. **Fast closings have become rarer, not more common.** All Illegal Parking, under 5 minutes: 3.4% in 2020 (6,657
   of 194,277), 2.9% in 2021, 1.8% in 2025 (10,660 of 577,257), 2.0% in January to November 2026 (11,936 of
   585,561). Blocked bike lane: 6.2% in 2021 (822 of 13,362), 1.1% in 2025 (208 of 18,887), 1.6% in 2026 (301 of
   18,681). For all Illegal Parking the band holding the median moved from 30-60 minutes (2020 to 2022) to 1-3
   hours (2023 on).
4. **The closing times are not rounded by hand.** Closings stamped on :00 seconds are 1.6% to 1.7% in every year
   (1 in 60 is 1.67%), the same as the logging times. Closings stamped before the logging time: 31 in seven years.
5. **The city changed its closing texts in November 2025.** "observed no criminal violation upon their arrival"
   did not exist before: 0 complaints in 2020 to 2024, 18,170 in 2025, 153,236 in 2026 (26.2% of 585,682 logged).
   Until then two other texts were used, "upon arrival those responsible for the condition were gone" (465,628
   complaints, last in 2025-11) and "took action to fix the condition" (552,226). The spec's codes were written
   from the newest texts and put both under "other" (X): for 2020 to 2025 about 4 in 10 complaints are X (38% to
   45% a year). Across years S8 therefore compares only the summons, "no evidence" and "not necessary" texts; G1
   and C exist only from late 2025. The table of exact texts under S8 lists every text with its months.
6. **In 2026, 23.2% ended with the summons text** (135,812 of 585,682; 13.4% in 2020). The four texts the spec
   groups (G1, G2, N, C) cover 74.8% (438,181): no criminal violation upon arrival 26.2%, condition corrected
   without a summons 19.6%, police action not necessary 16.2%, no evidence of a criminal violation 12.9%.
7. **The 2024 inspector general's "nearly a quarter in 20 minutes or less" is not what this table gives.** From
   2020-01-01 to 2022-08-30: 2.9% closed in 5 minutes or less (22,147 of 775,269), 6.7% in 10 (51,886), 17.1% in
   20 (132,344). The report's three rows (2.1, 5.6, 15.3) lie nearer these running totals (3.6 points apart in
   all) than the separate bands 2.9, 3.8, 10.4 (7.4 points); adding the three rows counts complaints twice. The
   report's window began seven months earlier, which this table does not hold.
8. Streetsblog's 2021 figure for bike lanes (6%) agrees with this table's 6.2% for the calendar year 2021.

**What none of this shows.** A closing time is when a result was entered. The city does not publish whether or when
an officer came, who entered the result, or from where. Nothing here says an officer did or did not come.

## Readings and Deviations
- Reading 1, Reading 2 (2026-12-10, dated by a file time, committed 2026-12-15 before any table): choices the spec
  left open; table S23 added. Reading 3 (2026-12-15, before the code ran on a real row): nine points, in the spec.
- **Deviation 1** (2026-12-15, before any number was seen): rows and grouped tables fetched on 12-15, not 12-10.
  Reason: the 12-10 download stopped part-way; one snapshot of one day.
- **Deviation 2** (2026-12-15, before any number was seen): the grouped requests were sent before the rows, and
  two requests not in the plan were added (`count`, `check`). Reason: the session had a fixed end; the checks.
- No rule was changed after a number was seen. Point 5 above (the spec's codes do not fit the texts used before
  November 2025) is reported as found; the codes were not rewritten.

## Scripts
`soda.py` (the requests; `selftest_soda.py`, no network) and `analyze.py` (the tables; `selftest.py`, sixteen
hand-made rows, 75 checks). Both self-tests pass: fixture-proven. Raw rows are not in this repository.

## Requests made on 2026-12-15 (all to data.cityofnewyork.us, one at a time, at least 4 s apart)

| no. | time (UTC) | what | status | bytes | note |
|--:|---|---|--:|--:|---|
| 01 | 18:53:35 | count-before | 200 | 67 |  |
| 02 | 18:53:46 | check | 200 | 1,190 |  |
| 03 | 18:54:24 | years | 200 | 50,006 |  |
| 04 | 18:56:45 | texts | 200 | 199,016 |  |
| 05 | 19:00:43 | doi | 200 | 271 |  |

# The tables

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

## S15 (4c), by year only. Closings before logging, and times stamped on the exact minute

*Shows:* whether the closing time is typed or rounded by hand, or set by a machine (near 1 in 60, 1.67%, if a machine stamps it). *Cannot show:* who entered it.

| period (all Illegal Parking) | closed before logged | closing on :00 seconds | logging on :00 seconds |
|---|--:|--:|--:|
| 2020 (server) | 2 | 1.7% (3,213/194,277) | 1.6% (3,038/194,281) |
| 2021 (server) | 8 | 1.7% (5,381/317,982) | 1.7% (5,250/317,982) |
| 2022 (server) | 6 | 1.7% (6,739/405,923) | 1.6% (6,601/405,943) |
| 2023 (server) | 10 | 1.7% (8,098/476,809) | 1.6% (7,707/476,809) |
| 2024 (server) | 1 | 1.7% (8,400/505,728) | 1.7% (8,372/505,728) |
| 2025 (server) | 4 | 1.6% (9,475/577,257) | 1.9% (10,750/577,257) |
| 2026 (server) | 0 | 1.7% (9,679/585,561) | 1.6% (9,551/585,682) |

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

## Checks: the same figures a second way

The server's count of W12 before the pages were fetched: 629,843 complaints, 629,722 closed.

W12 by descriptor, counted by the city's server in one grouped request (file 02-check.json); durations by the spec's server formula. Shares are of closed complaints.

| descriptor | logged | closed | closed before logged | under 1 min | under 2 min | under 5 min | over 3 h | closing on :00 | logging on :00 | visit text |
|---|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|
| Blocked Bike Lane | 19,884 | 19,883 | 0 | 0.08 (15) | 0.36 (72) | 1.6 (312) | 16.9 (3,360) | 1.8 (366) | 1.6 (326) | 98.5 (19,589) |
| Double Parked Blocking Traffic | 34,277 | 34,267 | 0 | 0.06 (19) | 0.18 (63) | 0.79 (272) | 27.0 (9,261) | 1.6 (547) | 1.7 (581) | 98.7 (33,826) |
| Blocked Hydrant | 175,182 | 175,146 | 0 | 0.03 (54) | 0.12 (203) | 0.48 (844) | 33.6 (58,798) | 1.7 (2,916) | 1.6 (2,793) | 98.9 (173,317) |
| Blocked Crosswalk | 39,811 | 39,806 | 0 | 0.03 (11) | 0.11 (45) | 0.58 (231) | 29.0 (11,536) | 1.7 (660) | 1.7 (685) | 98.8 (39,348) |
| Blocked Sidewalk | 90,711 | 90,691 | 0 | 1.2 (1,087) | 3.5 (3,169) | 8.7 (7,879) | 20.9 (18,966) | 1.6 (1,444) | 1.7 (1,557) | 99.0 (89,791) |
| Posted Parking Sign Violation | 155,046 | 155,020 | 0 | 0.10 (159) | 0.31 (474) | 1.1 (1,664) | 26.3 (40,738) | 1.7 (2,570) | 1.6 (2,525) | 97.4 (151,074) |
| Double Parked Blocking Vehicle | 18,177 | 18,172 | 0 | 0.01 (2) | 0.08 (15) | 0.34 (62) | 27.9 (5,076) | 1.7 (311) | 1.7 (300) | 98.9 (17,980) |
| Parking Permit Improper Use | 25,427 | 25,425 | 0 | 0.17 (43) | 0.54 (137) | 1.7 (420) | 27.3 (6,937) | 1.6 (395) | 1.6 (412) | 98.4 (25,009) |
| Other descriptors | 71,328 | 71,312 | 0 | 0.05 (35) | 0.23 (165) | 1.2 (839) | 36.4 (25,933) | 1.7 (1,202) | 1.6 (1,167) | 96.7 (68,969) |
| All eight | 558,515 | 558,410 | 0 | 0.25 (1,390) | 0.75 (4,178) | 2.1 (11,684) | 27.7 (154,672) | 1.6 (9,209) | 1.6 (9,179) | 98.5 (549,934) |
| All Illegal Parking | 629,843 | 629,722 | 0 | 0.23 (1,425) | 0.69 (4,343) | 2.0 (12,523) | 28.7 (180,605) | 1.7 (10,411) | 1.6 (10,346) | 98.3 (618,903) |

Tables not computed in this run: S1, S2, S3, S4, S6, S7, S10, S11, S12, S13, S14, S16, S17, S18, S19, S20, S23.
