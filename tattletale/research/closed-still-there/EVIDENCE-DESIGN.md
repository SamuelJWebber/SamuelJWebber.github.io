# Evidence design: what a "closed, and still there" record is worth, and how to make it worth more

Drafted 2026-12-10, finished 2026-12-15 from `PRIOR-ART.md`, `STUDY-RESULTS.md` (S-numbers are its tables; snapshot
of 2026-12-15) and the follow-up code as it stands on 2026-12-15 (`lib/followup.js`, `lib/report.js`). Plain words,
simplest case first. Figures are "seen on the data"; proposals are opinions and are marked as such.

## The simplest case
A rider reports a car in a bike lane. Next day the city's data says NYPD closed it 20 minutes later, "observed no
criminal violation upon their arrival". The rider's second photo, 35 minutes after that closing, shows the same plate
at the same spot. What does that prove? **That at one minute, the city's row said one thing and a photo showed a
car.** It does not prove nobody came, and those words do not say the car had gone. It is a single case of something
an inspector general, the City Council and a peer-reviewed study have already shown by watching the spot (see
`PRIOR-ART.md`). Its worth is as one honest row in a count.

## 1. What the public data already shows, and the one thing it cannot
The study's tables say how fast complaints are closed (S1 to S5), with which of the city's texts (S6 to S9), where
(S10 to S12), and how results are entered: within seconds of each other for places far apart (S14), sometimes
within a minute or two of the logging (S13). **None of them can say whether the car was there.** The nearest the
public data comes is S17: how often, after a closing with one of the four no-summons texts, someone logged another
complaint at the same place within 60 minutes. Away from the seven listed station houses that happened after 3.0%
of such closings (11,368 of 380,867; bike lane 1.9%, 339 of 18,013; sidewalk 2.6%, 1,264 of 48,113). This split was
looked at afterwards and is not in the spec (STUDY-RESULTS.md, under S17). The spec's own figure over all places is
9.6% (39,843 of 413,017), but 28,475 of those 39,843 are at the seven station houses, where 88.6% of such closings
(of 32,150) were followed by another complaint within the hour; the 9.6% therefore says little about the street.
A second complaint is not a photo and need not be the same car.

**A rider's record adds exactly that missing fact, for one complaint:** a car, at the place, at a known minute
after the closing, tied to the city's row by its key. Nothing else in it is new.

## 2. What one record proves, and does not
**It shows** (as built): the city's public row (`unique_key`), its logging time, closing time and exact words; a
second photo's time (camera time or phone clock, checked against a web server) and place (GPS with accuracy), and
whether the app read the same plate in both photos; plates and faces covered; the SHA-256 of what was shared.
**It does not show**: whether or when an officer came; whether the car left and came back; that the city row is the
rider's own complaint, unless the rider picked it after comparing with 311's status page.

**What a photo can be set against, text by text** (the app now does this: it quotes the city's words and calls
only the first "at odds with" a car still parked):
- **"The condition was corrected without the need to issue a summons"** (the study's code C): a car still at the
  spot soon after is at odds with these words. It is 18.6% of the eight's closings (103,755 of 558,410; bike lane
  17.2%, 3,423 of 19,883; S6). **So the app's strongest sentence can apply to fewer than one closing in five.**
- **"Observed no criminal violation upon their arrival"** (G1, 28.0%) and **"no evidence of a criminal violation at
  that time"** (G2, 13.1%): illegal parking is not a crime, so the words can be true with the car there. A photo
  shows a car; it is not at odds with the words.
- **"Police action was not necessary"** (N, 14.8%): a judgement. A photo shows the car was there, not that action
  was needed.
- **The city no longer says "gone".** Until November 2025 the commonest no-summons text was "upon arrival those
  responsible for the condition were gone" (465,628 complaints from 2020-01 to 2025-11; S8), the text quoted from
  the Council's 2021 test. It has not been used since. The four texts above replaced it and its neighbours that
  month. A record made today is set against words that claim less than that one did.

How a sceptic (an NYPD spokesperson, an editor, an inspector) attacks one record:

| Attack | Answered today by | Cheap addition that answers it | Cannot be answered |
|---|---|---|---|
| **The words do not say that.** | The app quotes the city's words and says a car still parked is at odds only with "the condition was corrected" | Keep it so; never shorten a quote so that "criminal" drops out | What NYPD meant by its own template |
| The phone's clock was wrong | Clock check against a web server; camera time against phone time (2 minutes) | Refuse the best grade without it | That the photo was not taken earlier and re-dated: one phone cannot prove "not before" |
| It is not the same place | GPS points and accuracies, 15 to 50 m rule | Frame the second photo like the first (a faint overlay of the first photo), so a fixed object is in both | GPS spoofing on a tampered phone, except through the background |
| It is a different car | Same plate read in both photos, hidden | Keep the uncovered originals on the phone for an editor who asks | Nothing more needed when the plate is read |
| The car left and came back | 3-hour limit; best within 1 hour | The overlay shows the car in the same position; a second look | Only continuous watching or a camera |
| Wrong city row | Time-and-place match, "possible match" until the rider picks | A screenshot of 311's status page beside the record: its closing time must equal the city row's | No public table links a 311 number to `unique_key` |
| The photo was edited | SHA-256 of the record and photos | Keep the original file untouched and its hash from the moment of capture | A staged scene photographed for real |
| A rider with a grudge | Nothing | A per-pool pseudonym so concentration shows; every look counted, "car not there" too | Motive |
| "The officer was there before the photo" | The record says it does not show whether an officer came | Looks between the report and the closing narrow the gap | Whether an officer came: only NYPD's internal record shows it |

## 3. Convincing to whom
**What the verifiers actually did.** DOI filed six complaints, watched each spot until the city closed it, then
interviewed the officers and read NYPD's internal records. The Council's investigators filed 50 and waited at the
spot. Streetsblog's reporters watched one spot for three hours. "NYC Bike Lanes" compared 54 closings with a city
camera's video. Arnav and Ensari compared 558 closings with camera video. **Every one of them watched, or had
video. None relied on a single later photo.**

| Who | One record is | A pattern starts at | Must be recorded from the start |
|---|---|---|---|
| A journalist | A lead | Streetsblog ran stories on 1, 54 and 109 cases; a count in one precinct with its "car not there" looks beside it | Every look, the originals with hashes, the rider reachable through the editor |
| DOI's Inspector General for NYPD | A referral with a `unique_key` DOI can pull | DOI's own test was six complaints | The city key, exact times, the original files |
| A Council member's office | Casework | The Council's own test was 50 | Precinct, descriptor, closing words, counts with denominators |
| A community board | An anecdote | 10 or more in its precinct over a few months | The same, by precinct |
| A precinct's commanding officer | A job to look up | A handful of keys and times | The key and the minute |

**"Car not there" must be recorded too, or no share can ever be given.** One tap is enough if the offer line is the
measurement: its two answers, "still there" (photo) and "not there", each saved with time, GPS and accuracy; and a
dismissed offer saved as "passed, no answer", so the share of offers answered is known. The decision to look is
made before the closing text is known (the city publishes a day late): say so in the pool, because it removes one
selection bias for free.

## 4. What a pool of records could and could not claim
**Could claim:** "of n looks made within 3 hours after a closing with text X, at p places in q precincts over m
months, a car with the same plate was at the spot in k", with its interval; how that share differs between the four
texts and with the minutes since the closing; and each row re-checkable against the city's row by its key.
**Could not claim:** a citywide rate (riders choose where they ride and which complaints to revisit; who reports
differs by neighbourhood); whether an officer came; anything about closings nobody looked at.

How wide the answer stays, for a share near one half (95% interval, Wilson):

| looks in the pool | a share of 50% is known to within |
|--:|---|
| 10 | 24% to 76% |
| 30 | 33% to 67% |
| 100 | 40% to 60% |
| 400 | 45% to 55% |

For scale: the 2024 camera study had 558 closings at 21 fixed sites in five days; the window of this study holds
415,651 closings of the eight kinds with one of the four texts (S18). A pool of 100 looks is 0.02% of a year of
them: enough to show that it happens at many places, never enough for a rate.

**How often a rider can make a record at all** (least flattering first; S-numbers in `STUDY-RESULTS.md`):
- The strongest wording ("at odds with") needs a closing as "corrected": 18.6% of closings (S6).
- A look counts only after the closing. 35.3% of the four-text closings are entered within an hour of logging and
  69.1% within three hours (146,627 and 287,344 of 415,651; S18); bike lane 46.0% and 82.3%. A look in the first
  half hour falls after the closing in at most 17.6% of cases (73,029).
- The city row must be found. A search by time and place meets more than the rider's own complaint in at least
  39.1% of cases (2,159 of 5,526 stand-ins had another complaint within 150 m from 15 minutes before to 6 hours
  after; S20), so the rider must pick, and no public table confirms the pick.

**Running a pool with the least trust.** (1) Files to one editor, who re-fetches every city row by its key and asks
for the original photo of any row quoted. (2) A public repository of rows without the look's clock time and without
the pseudonym, a month late, with a script that re-fetches the city's side. (3) Each look's hash sent to a dated
public log when it is taken: that proves the photo existed no later than then; it cannot prove it is no earlier.
A row is only text and is cheap to invent, so a pool counts two tiers, **verified** (an editor has seen the
original and its hash matches) and **unverified**, and never adds them silently.

**Privacy even without plates.** The city row named by the key carries the complaint's address; a pool row adds
that someone stood there again some minutes after the closing. A rider who reports near home can be placed. So: no
clock time of the look, no pseudonym and a month's delay in any public copy; row-level data stays with the editor;
public tables are counts by precinct.

## 5. What the results mean for the app's own words and thresholds (proposals; no app file was changed)
Each line: the sentence, label or number in the app, what the table says, and a proposal. "Supported" means no
change is proposed.
1. **The same-minute sentence** (`sameMinuteSentence`: "entered within 60 seconds of N other illegal-parking
   complaints in the same precinct"). S19: 37.9% of four-text closings have at least one other closing in the
   precinct within 60 seconds (156,672 of 413,606); one other, 22.6%; two or three, 11.7%; four or more, 3.6%
   (14,928). *Proposal:* the sentence is true of more than a third of closings and reads as if it were unusual.
   Add the base rate to it ("as do 38 in 100 such closings"), or print it only from four others up.
2. **The precinct sentence** (`precinctSentence`: "X% within 5 minutes of 311 logging them"). S3 and S10: the three
   precincts with the highest shares (114th 13.4%, 108th 12.9%, 94th 11.1%) are the three whose station houses hold
   most of the fast closings (3,007, 2,729 and 1,370 under 5 minutes within 100 m of them, against 3,083, 2,858
   and 1,445 in the whole precinct). *Proposal:* leave the listed station houses out of this sentence too, as the
   Stats page does, and say so in it. In those precincts the figure for the eight together is mostly one address.
   The sentence is per descriptor, and S3 and S10 do not split by descriptor, so how far this holds for each
   descriptor is unverified.
3. **"Within 5 minutes" in `lib/report.js`** (`MINS_SQL` compares clock minutes and drops the seconds). Not in the
   spec, looked at afterwards on the same rows: the app's rule counts 10,659 of the eight's closings; exact seconds
   give 11,684 (S1). It never counts one that took 5 minutes or more, and misses 1,025 (8.8%) that took less.
   *Proposal:* add the seconds term (the spec's server formula does) or say "by the clock's minutes". Low priority:
   the error makes the figure smaller.
4. **The station-house split on the Stats page** (seven station houses, 100 m). Supported, strongly: 23.5% under 5
   minutes at them against 0.77% elsewhere (S10); leaving out the 77 busiest places as well moves the street figure
   only to 0.68% (S11), so a longer list would change little.
5. **The match rule** (`CITY` 150 m, 15 minutes before to 6 hours after; `MATCH` strong = the only candidate, within
   60 m and 30 minutes). S20: the stand-in was the only complaint in the wide search 60.9% of the time (3,367 of
   5,526), and another complaint lay within 60 m and 30 minutes 19.9% of the time (1,101). The app's wording
   ("possible match, not confirmed") is supported. *Proposal:* none to the numbers; keep "strong" only for the
   only candidate, as now, and keep the grade below the best until the rider confirms against 311's status page.
6. **When to look again** (`OFFER` from 15 minutes after sending; `AFTER` up to 3 hours after the closing). S18:
   half of the four-text closings are entered 96 minutes or more after logging (bike lane 67 minutes; a quarter
   take over 3.7 hours). A look 15 to 30 minutes after sending is before the closing in more than 8 cases in 10.
   *Proposal:* keep the early offer but call such a look what it will usually be, a look before the closing (it
   narrows "the officer came before the photo"), and offer again at about 2 to 3 hours, when 56.9% to 69.1% of
   these closings have been entered (236,343 and 287,344 of 415,651; the 2-hour count is not a cell of S18 and
   was counted afterwards on the same rows).
7. **The labels** "Police saw no criminal violation" (G1 and G2 together: 41.1% of closings, 229,409 of 558,410),
   "Corrected, no ticket" (18.6%) and "at odds with" only for the second. Supported by S6 and S8: the words are the
   city's, and since November 2025 no text says the car had gone. `bucket()` fits the texts in use: reading its
   patterns against S8's list of texts, in 2026 only 325 of 585,682 complaints carry a text it would call "Other"
   (read from the code, not run).
8. **Older reports.** Texts used before November 2025 ("upon arrival those responsible for the condition were
   gone", "took action to fix the condition", "no evidence of the violation at that time") are not in `bucket()`
   and would show as "Other". They cannot occur for a complaint filed with the app, which did not exist then; they
   matter only if a Stats window ever reaches back past 2025-11.
9. **Changes to the app ranked by what they add to the evidence** (from sections 2 to 4): record "car not there"
   and "passed, no answer" (the denominator); a saved status-page screenshot (a confirmed match); the original
   file's hash at capture; looks before the closing; the overlay for framing; a per-pool pseudonym; no clock time
   of the look in any public copy.
