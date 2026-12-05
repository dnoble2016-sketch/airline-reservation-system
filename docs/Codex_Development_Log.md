# AI development log (the "Codex development log" required by the assignment)

## Disclosure: which tool was used

This project was developed with **Claude** (Anthropic's AI coding assistant, working in a Claude Code session, model Claude Sonnet 5.5). **Codex CLI was not used.** The assignment names Codex CLI; the student reports that the instructor encourages AI use, and this log records the AI tool that was actually used. The student should tell the instructor which tool was used when submitting.

The alpha and beta versions were first written earlier in the same conversation. A workspace reset then lost the files (see entry 10), so alpha and beta were rebuilt on **4 December 2026** from the code in the conversation, and the production stage was built after that. For that reason every Git commit is dated 4 or 5 December 2026 (the last ones are documentation commits), and the commit author is a placeholder ("Airline Reservation Project"). The history records the three stages; it is not a record of weeks of work.

## What the student typed

The assistant planned and carried out the work in stages after these instructions. The table below describes each sub-task; those descriptions are **not** prompts the student typed.

1. Attached the assignment file, `Airline Reservation System Final Term Project.docx` (no other text).
2. "could you finish the assinment"
3. "lets continue" (after the working environment was reset and the session continued)
4. "just finish as much as you can he encourages ai use"

## Development log

| # | Stage | Tool | Sub-task | Generated or changed | Error or problem | Correction | Test run and result |
|---|---|---|---|---|---|---|---|
| 1 | Planning | Claude | Read the assignment; decide scope | Design decisions: one flight per booking, 1 to 6 passengers; flights separate from dated departures; seat per aircraft; stack Node 22, Express 5, mysql2, MariaDB for testing | None | None | None |
| 2 | Alpha | Claude | Schema, seed data, server, booking | `schema.sql` (11 tables), `seed.sql` (9 airports, 3 aircraft, 14 flights, 560 departures), `server.js`, `routes/`, 7 HTML pages, CSS | None blocking | None | `e2e.py alpha`: ATL to MIA, 2 passengers, seats 1A and 4C, total $538.00, status CONFIRMED |
| 3 | Alpha | Claude | Prove the alpha limitations instead of hiding them | `scripts/race-test.js`, `scripts/behavior-check.js` | Duplicate seat: 10 simultaneous requests gave 4 accepted and 4 ACTIVE rows; weak validation (HTTP 201 for bad email and "123456", HTTP 500 for 1990-02-30); no security headers; reference clipped on the stub | Recorded as alpha limitations; fixed in beta | `evidence/alpha/race-test.txt` (FAIL), `behavior-check.txt` |
| 4 | Alpha | Claude | Stage record | `CHANGELOG.md` | The change log said "12 tables" for alpha | Corrected to 11 | Table count checked against `schema.sql` |
| 5 | Beta | Claude | Improvement 1: security | `helmet` and CSP, rate limit, central validator (`lib/validate.js`), Luhn check, session regeneration, hardened cookie, JSON-only guard | None blocking | None | `behavior-check.txt` on beta: 400, header absent, CSP present, `nosniff`, 415, 7 of 15 blocked |
| 6 | Beta | Claude | Improvement 2: transactions and duplicate-seat protection | `SELECT ... FOR UPDATE` on the departure row; generated column `active_seat_key` with `UNIQUE (instance_id, active_seat_key)` | None blocking | None | Race test: 1 accepted, 9 rejected, 1 ACTIVE row; repeated 5 times, same result |
| 7 | Beta | Claude | Improvement 3: discount program; cancellation; My bookings | `promo_codes` table, `lib/promo.js`, `lib/cancel.js`, `my-bookings.html` | Past departures could still be booked through the API; any 13 to 19 digits accepted as a card | Added departure check and Luhn validation | `e2e.py beta`: expired code refused; WELCOME10 gives -$53.80 and $484.20; booking cancelled and refunded |
| 8 | Beta | Claude | Upgrade a live alpha database | `migrations/beta.sql` | The alpha database held one seat allocated four times, so the unique key could not be created | The migration cancels and refunds the extra bookings first, then adds the key | `evidence/beta/migration-run.txt`: 5 CONFIRMED became 2 CONFIRMED + 3 CANCELLED; 0 duplicate groups |
| 9 | Production | Claude | Administrator interface and role checks | `routes/admin.js`, `requireAdmin`, `lib/adminValidate.js`, 5 admin pages, `migrations/production.sql` | None blocking | None | Anonymous 401 and customer 403 on every admin endpoint |
| 10 | Environment | Claude | Continue after the session reset (this happened after entries 2 to 8 were first done, before production) | Alpha and beta were rebuilt from the code written earlier in the conversation, then re-tested and re-tagged; the evidence in the repository is from the rebuild | The workspace files were lost in a reset | Rebuilt and re-ran every alpha and beta evidence script | Evidence files regenerated; tags `alpha`, `beta`, `production` recreated |
| 11 | Production | Claude | Automated tests | `tests/api.test.js` (35 tests), `tests/support.js` | Test 1: a DELETE request with no body was rejected 415. Test 2: re-running a departure batch reported "created 3" | Guard allows a body-less DELETE. Batch uses a plain insert, counts real inserts and skips `ER_DUP_ENTRY` | `npm test`: 35 passed, 0 failed |
| 12 | Production | Claude | Browser tests of the real pages | `tests/browser/*.py` | Admin pages never loaded `admin-common.js`; a button with `id="reset"` hid `form.reset()`; hidden table cells caused sideways scroll on a phone | Script added to every admin page; button renamed `cancel-edit`; `.table-wrap` made `position: relative` | `e2e-admin-run.txt`; `mobile-check.txt`: 12 of 12 pages fit 390 px |
| 13 | Production | Claude | Review screenshots | `public/js/common.js`, admin and confirmation scripts | A green "added" notice stayed beside a later red error; the first fix removed every `.notice.ok`, which would also have removed the promo message | Notices marked `data-flash`; only those are removed when an error is shown | Browser run and unit tests re-run: all pass |
| 14 | Production | Claude | Accessibility check | `tests/browser/axe_run.py` | None | A control page with deliberately broken markup shows the scanner detects problems | `accessibility-axe.txt`: 0 violations on 12 pages in light and dark themes |
| 15 | Production | Claude | Clean-environment check | `evidence/production/clean-install-check.txt` | None | None | Clone of the `production` tag, `npm ci` (0 vulnerabilities), `npm run db:reset`, start, 35 of 35 tests |
| 16 | Reports | Claude | Five stage reports, README, figures | `docs/*.docx`, `docs/figures/` | Problem Definition ran to 2 pages; Problem Analysis ran 7, then 6 pages; the navigation diagram was unreadable; a caption quoted an old booking reference | Wording cut until 1 and 5 pages; diagram redrawn; caption updated | Page counts checked by rendering; numbers in the reports checked against `evidence/` |
| 17 | Reports | Claude | Fact-check of the Implementation Report | `docs/Implementation_Report.docx` | One sentence said the tests had passed "on two consecutive runs" without evidence for that | Reworded to what the evidence shows | Re-read against the evidence files |

## Summary

Claude produced the code, SQL, HTML, CSS, tests, evidence and reports from the assignment text. Every defect in the table above was found by running something: a script, a test, a browser run or a look at a screenshot. The student has not yet recorded anything about hand edits; if you changed or debugged anything yourself, add it here in your own words, with the date.

## Code explanation (draft answers for study)

These answers describe what the code does. Read the code beside each one, make sure you understand it, and put it in your own words before you present it.

1. **How two things together prevent two active allocations of one seat.** The booking transaction first runs `SELECT ... FOR UPDATE` on the departure row (`routes/bookings.js`). A second booking for the same departure waits for the first to commit, then checks the seats and sees them taken, so it returns 409. If that code were ever wrong, the table `seat_assignments` has a generated column `active_seat_key = IF(status = 'ACTIVE', seat_id, NULL)` and `UNIQUE (instance_id, active_seat_key)`, so MySQL refuses a second ACTIVE row for the same seat on the same departure.
2. **What happens if the payment insert fails.** All writes (bookings, passengers, booking_passengers, seat_assignments, payments) are in one transaction (`withTransaction()` in `db.js`). An error rolls back everything and the route returns 500 with no internal text. The test counts rows in all five tables before and after and finds them unchanged.
3. **How `requireAdmin` separates customers from administrators** (`middleware/security.js`). No signed-in user gives 401; a signed-in user whose role is not ADMIN gives 403. `routes/admin.js` applies it once with `router.use(requireAdmin)`, so no admin route can forget it. The admin pages also redirect, but only the API enforces the rule.
4. **Why a cancelled seat can be booked again.** Cancelling sets the assignment status to CANCELLED, which makes `active_seat_key` NULL. NULL values never collide in a unique key, so the seat can receive a new ACTIVE row.
5. **How money is handled.** Fares are stored as `DECIMAL(10,2)`. The server converts to whole cents (`lib/money.js`), adds and applies discounts there, and converts back, so totals have no floating-point error. The `ck_bookings_total` rule requires `total_fare = subtotal - discount_amount`.
6. **Flight and flight instance.** A `flights` row is the reusable definition (number, route, time of day, duration, base fares). A `flight_instances` row is one dated departure of it, with its own aircraft, fares and status. Bookings and seats refer to the dated departure.

## December 5 submission review

Demetric requested a rubric review and preparation of a separate repository. Codex in ChatGPT Work reviewed the supplied implementation. This was a post-production review; the original three release tags retain their recorded provenance. The review corrected the booking form’s first-error summary and added a focused validation check. The MySQL and MariaDB runs each passed all 35 API tests. Chromium completed the 14 scripted persona tasks using MySQL. The evaluation report and release notes distinguish these runs from human sessions.
