# Change log

## alpha
- Added: Express server, MySQL schema (12 tables) and synthetic seed data (9 airports, 3 aircraft, 14 flight definitions, 560 dated departures).
- Added: registration, login, logout (bcrypt password hashes, server-side sessions).
- Added: flight search, flight details with seat map, multi-passenger booking with seat selection, fare totals, unique booking reference, simulated payment record, confirmation page.
- Added: transactional booking (all rows or none).
- Pages: index, register, login, flights, flight-details, booking, confirmation.
- Known limitations: two simultaneous bookings can both take one seat (reproduced by `node scripts/race-test.js`); booking reference is clipped in the boarding-pass stub; no cancellation, no my-bookings page, no admin interface; minimal input validation; no security headers or rate limiting.
