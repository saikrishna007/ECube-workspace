# Scheduling sentences for quick-add

Drafted for Prompt 15. **For the team to confirm:** replace any sentence nobody would say with one you would, and correct the expected result. The unit tests (`src/modules/quickadd/parse.test.ts`) read the table below, so a changed row changes the test.

How to read the table:

- **Today** is taken as **Tuesday 15 Dec 2026**. People on the user list are Harsh Sample, Sree Sample, Asha Rao and Asha Menon (sample names). Companies are the sample companies.
- **Date** is YYYY-MM-DD, with its weekday. **—** means nothing should be set.
- **People** are users matched from the list. **Outside** are names kept as written because they are not users.
- **Warn** lists what the confirm screen must point out (codes below). A sentence with a warning still saves only after the person checks the screen; nothing is ever saved without it.

Warning codes: `dateOrder` 04/05 could be read either way (read day first, the Indian way) · `nextWeekday` "next Friday" read as the coming one · `sameWeekday` a weekday named on that same weekday · `guessedPm` / `guessedAm` no am or pm said · `vagueTime` "morning" and the like, no time set · `assumedToday` a time but no day · `past` the date has gone · `noDate` no date found · `samePerson` a first name two users share · `outsideName` a name not on the user list · `severalCompanies` more than one company fits · `noType` no word for the kind of entry.

| # | Sentence | Type | Date | Start | End | People | Outside | Company | Warn |
|---|---|---|---|---|---|---|---|---|---|
| 1 | Call with Harsh Thursday 4pm | call | 2026-12-17 (Thu) | 16:00 | — | Harsh Sample | — | — | — |
| 2 | Meeting with Sample Solar tomorrow at 11am | meeting | 2026-12-16 (Wed) | 11:00 | — | — | — | Sample Solar Co | — |
| 3 | Review with Sree on 04/05 at 3pm | review | 2027-05-04 (Tue) | 15:00 | — | Sree Sample | — | — | dateOrder |
| 4 | Call Mock Mobility next Friday at 3 | call | 2026-12-18 (Fri) | 15:00 | — | — | — | Mock Mobility | nextWeekday, guessedPm |
| 5 | BD call with Example Health Monday 10:30 | bd_call | 2026-12-21 (Mon) | 10:30 | — | — | — | Example Health | guessedAm |
| 6 | Catch up with Asha Rao day after tomorrow 9.30am | meeting | 2026-12-17 (Thu) | 09:30 | — | Asha Rao | — | — | — |
| 7 | Call with Asha tomorrow 5pm | call | 2026-12-16 (Wed) | 17:00 | — | — | — | — | samePerson |
| 8 | Meeting with Himani at Demo Water on 22 Dec 2pm to 3pm | meeting | 2026-12-22 (Tue) | 14:00 | 15:00 | — | Himani | Demo Water Ltd | outsideName |
| 9 | Planning session Friday morning | planning | 2026-12-18 (Fri) | — | — | — | — | — | vagueTime |
| 10 | Call with Fictional Cement in 2 days at 4 pm | call | 2026-12-17 (Thu) | 16:00 | — | — | — | Fictional Cement | — |
| 11 | Review Placeholder Foods proposal 5th Jan 11am | review | 2027-01-05 (Tue) | 11:00 | — | — | — | Placeholder Foods | — |
| 12 | Meeting with Dummy Textiles 12/01 at noon | meeting | 2027-01-12 (Tue) | 12:00 | — | — | — | Dummy Textiles | dateOrder |
| 13 | Call with Harsh and Sree today 6pm for 30 minutes | call | 2026-12-15 (Tue) | 18:00 | 18:30 | Harsh Sample, Sree Sample | — | — | — |
| 14 | Internal meeting this Friday 11 | internal | 2026-12-18 (Fri) | 11:00 | — | — | — | — | guessedAm |
| 15 | Investor call Wednesday 4pm | investor | 2026-12-16 (Wed) | 16:00 | — | — | — | — | — |
| 16 | Meet Test Agritech | meeting | — | — | — | — | — | Test Agritech | noDate |
| 17 | Call with Sree at 2:30 on 31/12 | call | 2026-12-31 (Thu) | 14:30 | — | Sree Sample | — | — | guessedPm |
| 18 | Meeting with Example Health on Monday 3 to 4pm | meeting | 2026-12-21 (Mon) | 15:00 | 16:00 | — | — | Example Health | — |
| 19 | Call with Harsh yesterday 4pm | call | 2026-12-14 (Mon) | 16:00 | — | Harsh Sample | — | — | past |
| 20 | Meeting with Kiran from Sample Solar on 25/12 at 10am | meeting | 2026-12-25 (Fri) | 10:00 | — | — | Kiran | Sample Solar Co | outsideName |

## Notes on the unclear ones

- **04/05** (row 3) is read as 4 May, the Indian way, and the screen says it could be 5 April. **12/01** (row 12) is read as 12 January and could be 1 December.
- **next Friday** (row 4) is read as the coming Friday, 18 Dec, and the screen offers 25 Dec. Decided with the user on 15 Dec.
- **A time without am or pm** is read as afternoon from 1 to 7 and morning from 8 to 11, and the screen says so.
- **Asha** (row 7) is two users, so nobody is picked until the person chooses.
- **"Friday morning"** (row 9) sets no time: the person types one or leaves it blank.
- **No date** (row 16): Save stays off until a date is chosen.
