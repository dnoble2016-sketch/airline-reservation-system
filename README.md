# Airline Reservation System

Final term project (Fall 2026). Customers search a fictional airline schedule, book seats for one or more passengers on a flight, pay with a simulated card and manage their reservations. An administrator maintains airports, aircraft, flights and departures and can look up or cancel any reservation.

**Stack:** Node.js 18+ (built with 22), Express 5, MySQL 8 (MariaDB 10.5+ also works), plain HTML / CSS / JavaScript. No front-end framework.

Everything in the database is synthetic. No real passenger data is used and no real payment is taken.

## Features
- Register, sign in and sign out (bcrypt password hashes, server-side session, hardened cookie).
- Search by origin, destination, date and passenger count; flight details with a seat map.
- Book 1 to 6 passengers on one flight, choose a seat for each, apply a promo code, confirm with a simulated card (Luhn-checked, only the last four digits stored).
- Booking reference, printable boarding-pass confirmation, My bookings, look up by reference, cancel with simulated refund and seat release.
- Duplicate-seat protection enforced twice: a row lock inside the booking transaction and a unique key in MySQL.
- Administrator: dashboard, airports, aircraft (seat maps generated from rows, seats per row and business rows), flights, dated departures (batch scheduling, fare edit, cancel), reservation search, cancel with refund, audit log.

**Additional link:** a separate Replit deployment, [Aero - Airline Reservations](https://flight-booking-hub.replit.app). The system documented and tested in this repository is the code here.

## Screenshots
Taken from the running production version (more in `evidence/production/screenshots/`).

| Search results | Seat selection and fare | Confirmation |
|---|---|---|
| ![Search results](evidence/production/screenshots/03-results.png) | ![Booking](evidence/production/screenshots/05-booking-seats.png) | ![Confirmation](evidence/production/screenshots/06-confirmation.png) |

| My bookings | Admin dashboard | Phone width |
|---|---|---|
| ![My bookings](evidence/production/screenshots/06b-my-bookings.png) | ![Admin dashboard](evidence/production/screenshots/10-admin-dashboard.png) | ![Mobile results](evidence/production/screenshots/08-mobile-results.png) |

## Architecture
Browser (static HTML, CSS and JavaScript in `public/`) calls JSON routes in Express (`routes/`) with `fetch`. Routes validate input (`lib/`), check the session and role (`middleware/`), and read or write MySQL through a mysql2 connection pool (`db.js`). A booking runs in one transaction that locks the departure row, checks the seats, and writes bookings, passengers, seat assignments and the simulated payment together. The design documents in `docs/` explain every page, route and table.

## Requirements
- Node.js 18 or newer and npm
- MySQL 8 (or MariaDB 10.5+) running locally with an account that may create a database

## Setup
```
cp .env.example .env        # then edit DB_USER, DB_PASSWORD and SESSION_SECRET
npm ci
npm run db:reset            # creates the database, applies schema.sql and seed.sql
npm start                   # http://localhost:3000
```
`npm run db:setup` does the same but stops with an error if the tables already exist; `npm run db:reset` drops the database and rebuilds it.

Never commit `.env`. `.env.example` lists every setting:

| Setting | Meaning |
|---|---|
| PORT | Web server port (default 3000) |
| DB_HOST, DB_PORT | MySQL address |
| DB_USER, DB_PASSWORD | MySQL account (needs permission to create databases) |
| DB_NAME | Database name (default `airline_reservation`) |
| SESSION_SECRET | Long random text used to sign session cookies |
| AUTH_RATE_LIMIT | Optional. Sign-in / register attempts allowed per IP in 15 minutes (default 10) |

## Demo accounts (fictional)
| Role | Email | Password |
|---|---|---|
| Administrator | admin@demo.airline | AdminDemo2026! |
| Customer | customer@demo.airline | CustomerDemo2026! |

Demo promo codes (valid until 2027-12-31): `WELCOME10` (10% off), `SAVE50` ($50 off a subtotal of $300 or more), `FAMILY12` (12% off a subtotal of $400 or more). `EXPIRED20` (expired) and `RETIRED15` (deactivated) exist to show the error messages.

Seed data: 9 airports (ATL, ABY, MIA, JFK, LAX, ORD, DFW, SEA, BOS), 3 aircraft, 14 flights and 560 dated departures starting from the day you run `db:reset` and covering the next 40 days. Try ATL to MIA a few days ahead.

## Project layout
```
server.js              Express app, security headers, sessions, routes
db.js                  MySQL connection pool and withTransaction()
routes/                auth, flights, bookings, promos, admin
middleware/            requireAuth, requireAdmin, JSON-only guard
lib/                   validation, money (integer cents), booking references, promo rules, audit, cancellation
public/                HTML pages, css/styles.css, js/ page scripts
schema.sql, seed.sql   database definition and synthetic data
migrations/            beta.sql (alpha to beta) and production.sql (beta to production)
scripts/               setup-db.js, race-test.js, behavior-check.js
tests/api.test.js      35 automated tests (npm test)
tests/browser/         Chromium scripts (Playwright) for end-to-end, mobile and accessibility checks
evidence/              saved output and screenshots for alpha, beta and production
docs/                  the five stage reports (Word), figures, Codex development log, video script
CHANGELOG.md           what changed in each stage
```

## Tests
```
npm test
```
Runs 35 tests against a separate database, `airline_reservation_test` (created and reset automatically; your main database is not touched). The account in `.env` must be allowed to create it.

Browser checks (optional; need Python 3, Playwright with Chromium, the server running and `npm i --no-save axe-core` for the accessibility scan):
```
python3 tests/browser/e2e.py production
python3 tests/browser/e2e_admin.py production
python3 tests/browser/allpages.py
python3 tests/browser/axe_run.py
python3 tests/browser/personas.py production   # three scripted, simulated test personas (not human participants)
```
`node scripts/race-test.js 10` sends ten simultaneous bookings for one seat; exactly one must succeed.

## Documentation
| Report | File |
|---|---|
| 1 Problem Definition | `docs/Problem_Definition.docx` |
| 2 Problem Analysis | `docs/Problem_Analysis.docx` |
| 3 Solution Synthesis | `docs/Solution_Synthesis.docx` |
| 4 Implementation Report | `docs/Implementation_Report.docx` |
| 5 Test and Evaluation | `docs/Test_and_Evaluation.docx` |
| AI development log (the assignment's Codex log; the tool used was Claude) | `docs/Codex_Development_Log.md` |
| Change log | `CHANGELOG.md` |

## Version history
Git tags mark the three stages: `alpha`, `beta`, `production`. See CHANGELOG.md for each stage, the defects found and the fixes. To upgrade an alpha database in place use `migrations/beta.sql` then `migrations/production.sql`; a fresh install only needs `schema.sql`.

## Known limitations
- One flight per booking: no connections, round trips, hotels or car rentals.
- Payments are simulated.
- Sessions are held in memory and are lost when the server restarts; bookings are not.
- Nothing prevents the same aircraft being scheduled on two overlapping departures.
- Admin pages are static HTML; the API enforces who may do what.
- Sign-in rate limiting is per IP address.

## Independent verification of the reviewed version

On December 5, 2026, Node.js 24.22.3 ran all 35 API tests successfully against MySQL 8.0.40 and MariaDB 10.11.11. Chromium 158 completed the 14 scripted persona tasks against MySQL. These were automated sessions. The professor approved simulated feedback. The evaluation and professional reflection are in docs/. The presentation recording is pending. The reviewed code is on main; the alpha, beta and production tags preserve the three original releases.

See [MySQL results](evidence/review/mysql8-api-tests.txt), [MariaDB results](evidence/review/mariadb-api-tests.txt) and [browser results](evidence/review/simulated-sessions.txt). Run the focused form check with `node tests/booking-validation-check.cjs`.
