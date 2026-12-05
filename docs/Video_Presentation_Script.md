# YouTube presentation: outline and speaking notes

Target length: 12 to 15 minutes. Say everything in your own words; these notes only give the order the assignment requires, the facts that are true of this project, and what to show on screen. Facts in brackets must be replaced with what really happened (your tools, your three testers).

## Before you record
- Run `npm run db:reset` and `npm start` so the demo data is fresh. Use the demo accounts only. Never show `.env`, passwords you use elsewhere or your email inbox. If the video shows a terminal, run `clear` first.
- Zoom the browser to 125 percent and the terminal font large enough to read on a phone. Close notifications. Use a quiet room; check audio with a 10-second test.
- Have these open in tabs or windows: the five reports, the ER diagram (`docs/figures/erd.png`), VS Code with `schema.sql` and `routes/bookings.js`, the running app, a MySQL client, the GitHub repository.
- Upload to YouTube as Public or Unlisted (not Private). Open the link in a private window to confirm it plays. Put the URL in `Links.txt`, in your resume and in your submission email.

## 1. Introduction (about 0:45)
Your name, school, course and the project: an airline reservation system with Node.js, Express, MySQL and plain HTML and CSS. One sentence on who it is for (customers who book flights, administrators who maintain the schedule).
Show: the home page of the running app.

## 2. Problem Definition and scope (about 1:30)
- The problem: finding a flight and keeping seats, fares and bookings consistent.
- Users: customers and administrators.
- Scope: one flight per booking, 1 to 6 passengers, simulated payment, fictional data.
- Excluded: real payments, connecting flights, hotels and cars.
- Success criteria SC1 to SC6 (fare, persistence, no duplicate seats, booking completes, consistent cancellation, access separation).
Show: `Problem_Definition.docx`, the success criteria table.

## 3. Problem Analysis (about 2:00)
- ER diagram: walk through users, airports, aircraft, seats, flights, flight_instances, bookings, passengers, booking_passengers, seat_assignments, payments, promo_codes, audit_log (13 tables).
- Flight versus dated departure; why `booking_passengers` is a junction table.
- Normalization: one example from the unnormalized booking sheet to 3NF and one anomaly removed.
- Keys: primary, foreign, the alternate key, a secondary index and why an index is not a foreign key.
- How a seat is identified for a departure and how `uq_active_seat` stops a second active allocation.
Show: `erd.png`, then `schema.sql` at the `active_seat_key` line.

## 4. Solution Synthesis (about 1:30)
- The 13 HTML pages, the navigation diagram, which pages need sign-in and which need the administrator role.
- Form validation messages, loading and empty states.
- How a page calls a route and how the route reads MySQL (one example: search).
Show: `Solution_Synthesis.docx` page inventory and traceability table.

## 5. Coding, Codex CLI and the three versions (about 2:00)
- The AI tool was Claude, not Codex CLI; say that plainly. Claude generated the code, SQL, tests and reports from the assignment; show `docs/Codex_Development_Log.md` (17 entries: what was generated, the errors, the corrections, the test results). [Add what you changed, debugged or decided yourself.]
- Alpha: what worked; the limitations it had (race test: 4 accepted for one seat; weak validation; no security headers).
- Beta: three improvements (security, transactions and duplicate-seat protection, discount program) plus cancellation and My bookings.
- Production: administrator interface, automated tests, audit log and dashboard, accessibility and mobile fixes; six defects found by testing and fixed.
- Show the Git tags (`git log --oneline --decorate`) and the before and after table from the Implementation Report.

## 6. Demonstration (about 3:00)
1. Customer: register or sign in as `customer@demo.airline`, search ATL to MIA for two passengers, open the flight, enter two fictional passengers, pick two seats, apply `WELCOME10`, pay with `4111 1111 1111 1111`, show the total fare and booking reference.
2. Open My bookings, open the booking, cancel it (two-step confirmation), show status CANCELLED.
3. Database: in the MySQL client show the booking, its seat assignment status and the refunded payment (`SELECT ... FROM bookings`, `seat_assignments`, `payments`).
4. Integrity: run `node scripts/race-test.js 10` in the terminal and read the result (1 accepted, 9 rejected, 1 ACTIVE row).
5. Administrator: sign in as `admin@demo.airline`, open the dashboard, add a departure date range in Flights and departures, then show a reservation in Reservations. Mention the audit log.
Keep every step on screen long enough to read.

## 7. Test and Evaluation (about 2:00)
- Test plan: 25 tests (T01 to T25), 35 automated tests, all passing; browser, mobile and accessibility checks.
- How you verified transactions and duplicate-seat protection (three layers: rollback test, 10-way race, direct duplicate insert).
- Say plainly that no human testers were available, so you ran three scripted, simulated personas (desktop customer, phone customer, administrator). Say they are not people, they gave no ratings or comments, and they do not replace real user testing. Give the result (14 of 14 scripted tasks completed) and the one wording defect they found.
- Say that success criterion SC4 (three real users) is not met. [If you do real sessions before recording, replace this with each person's participant code, ratings and actual comments.]
- Remaining limitations: sessions in memory, no aircraft overlap check, tested on MariaDB 10.11, one flight per booking.
Show: `Test_and_Evaluation.docx` results table and your filled-in user forms.

## 8. What you learned (about 1:30)
[Your own reflection. Prompts, one sentence each:]
- Systems analysis: what changed in the design once you wrote the success criteria and the ER diagram.
- Database: normalization, keys and constraints, and what the race test taught you about concurrency.
- Programming: Node.js and Express routes, transactions, validation.
- Debugging: one bug from the defects table and how you found it.
- Testing: what automated tests caught that clicking through did not.
- Communication: writing for a reader (the reports) and presenting the work.

## After uploading
Paste the YouTube URL into `Links.txt`, into the resume, and into the submission email together with the GitHub link.
