# Change log

## alpha
- Added: Express server, MySQL schema (11 tables) and synthetic seed data (9 airports, 3 aircraft, 14 flight definitions, 560 dated departures).
- Added: registration, login, logout (bcrypt password hashes, server-side sessions).
- Added: flight search, flight details with seat map, multi-passenger booking with seat selection, fare totals, unique booking reference, simulated payment record, confirmation page.
- Added: transactional booking (all rows or none).
- Pages: index, register, login, flights, flight-details, booking, confirmation.
- Known limitations: two simultaneous bookings can both take one seat (reproduced by `node scripts/race-test.js`); booking reference is clipped in the boarding-pass stub; no cancellation, no my-bookings page, no admin interface; minimal input validation; no security headers or rate limiting.

## beta
Improvements (3 chosen):
1. System security: helmet security headers + CSP, login/register rate limiting, central server-side validation (real calendar dates, Luhn card check, password rule), session id regenerated on sign-in, hardened cookie, JSON-only guard on state-changing requests, equal-timing login, JSON parse errors handled.
2. Booking transactions and duplicate-seat protection: departure row locked with SELECT ... FOR UPDATE, generated column + UNIQUE (instance_id, active_seat_key) so MySQL itself rejects a second ACTIVE allocation, 409 on conflict.
3. Discount program: promo_codes table, eligibility (active flag, expiry date, minimum subtotal), server-side recalculation, discount shown in booking summary and confirmation.
Added features: cancellation with simulated refund and seat release, my-bookings page.
Fixes: booking reference clipped on the confirmation stub; impossible dates (e.g. 1990-02-30) returned HTTP 500; any 13-19 digit number accepted as a card; flights that had already departed could still be booked through the API.
Database: migrations/beta.sql upgrades an alpha database (repairs duplicate seat allocations first).
Pages added: my-bookings.

## production
Improvements (3 chosen, in addition to the beta improvements):
1. Administrator interface with role-based access control: dashboard, airports, aircraft (creating one generates its seat map), flight definitions, dated departures (single or batch by date range and weekday, fare editing, cancelling a departure cancels and refunds its bookings) and reservation search / view / cancel. Every `/api/admin/*` route returns 401 to anonymous visitors and 403 to customers; the admin pages also redirect, but the API is what enforces the rule.
2. Automated test suite and recorded evidence: 35 tests (`npm test`, separate `airline_reservation_test` database) covering validation, fares, promo codes, rollback, a 10-way seat race, cancellation, access control, admin maintenance and persistence across a real server restart. Browser scripts in `tests/browser/` drive the real pages in Chromium.
3. Accountability and reporting: `audit_log` table written by every administrator change, dashboard figures (upcoming departures, confirmed / cancelled bookings, revenue, refunds, seats sold) and reservation filters.
4. Usability and accessibility: printable boarding-pass confirmation, booking-reference lookup on My bookings, skip link, keyboard-operable seat map (checked with the keyboard), axe-core WCAG 2.0/2.1 A and AA scan with 0 violations on 12 pages in light and dark themes (plus a control run proving the scanner detects deliberately broken markup), no horizontal scrolling at 390 px on 12 pages.
Database: `migrations/production.sql` adds `audit_log` (13 tables in total).
Pages added: admin, admin-airports, admin-aircraft, admin-flights, admin-reservations (13 pages in total).
Defects found by the new tests and fixed before tagging:
- A DELETE request with no body was rejected 415 by the JSON-only guard. The guard now lets a body-less DELETE through and still requires JSON when a body is sent.
- Re-running a departure batch reported "created 3" instead of 0 because MySQL reports an updated duplicate row as changed. The batch now uses a plain insert, counts real inserts and skips `ER_DUP_ENTRY`.
- The admin pages never loaded `admin-common.js`, so the role guard did not run. All `admin*` pages now include it.
- A button with `id="reset"` inside a form shadowed `form.reset()`, so saving an airport threw an error after the data was saved. Renamed to `cancel-edit`.
- Visually hidden table cells escaped their scroll container and caused sideways scrolling on a phone-width screen. `.table-wrap` is now `position: relative`.
- A green "added" notice stayed on screen beside a later red error (found while reviewing screenshots). A new error now clears earlier success notices.
Known limitations (not fixed, stated honestly):
- One flight per booking (no connections, round trips, hotels or car rentals); payments are simulated and only the last four card digits are stored.
- Sessions use the in-memory store, so everyone is signed out when the server restarts (bookings are kept; verified by test).
- Nothing stops one aircraft being assigned to two overlapping departures.
- The admin pages are static HTML. Authorization is enforced by the API; the page redirect is a convenience.
- The login rate limit is per IP address.
- Automated tests ran against MariaDB 10.11 in the build environment, not MySQL 8; the schema uses only features common to both.
- axe-core finds only part of the accessibility problems; the confirmation page was checked by hand, not by the scan.

## After the production tag (documentation and evidence only; no application code changed)
- Added `tests/browser/personas.py`: three scripted, simulated test personas (desktop customer, phone customer, administrator). They are not human participants. Output: `evidence/production/simulated-sessions.txt` (14 of 14 scripted tasks completed).
- No human user sessions were done, so success criterion SC4 is not met; this is stated in `docs/Test_and_Evaluation.docx`.
- Open minor defect found by the personas: when only a seat is missing, the booking page summary says "Fix the highlighted passenger details before confirming" (`public/js/booking.js`). Not fixed, to keep the tagged production version unchanged.

## Post-production submission review — December 5, 2026

The booking summary now identifies the affected passenger and the corrective action for the first validation error. All 35 API tests passed on MySQL 8.0.40 and MariaDB 10.11.11. The real Chromium UI completed 14 scripted tasks against MySQL. Focused validation checks cover a missing name, birth date and seat. The original production tag retains the version used for the first evaluation.
