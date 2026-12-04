# Change log

## alpha
- Added: Express server, MySQL schema (12 tables) and synthetic seed data (9 airports, 3 aircraft, 14 flight definitions, 560 dated departures).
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
