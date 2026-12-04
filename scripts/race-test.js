// Fires several simultaneous bookings for the SAME seat and reports how many were accepted.
// A correct system accepts exactly one and leaves exactly one ACTIVE seat assignment.
//   node scripts/race-test.js [requests=10]
require('dotenv').config({ quiet: true });
const pool = require('../db');
const BASE = process.env.BASE_URL || 'http://localhost:3000';
const N = Number(process.argv[2] || 10);

async function login() {
  const r = await fetch(`${BASE}/api/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'customer@demo.airline', password: 'CustomerDemo2026!' }),
  });
  if (!r.ok) throw new Error('login failed: ' + r.status);
  return r.headers.get('set-cookie').split(';')[0];
}

(async () => {
  const cookie = await login();
  // Choose a departure with the seat still free: the last scheduled ATL->ORD departure.
  const [[inst]] = await pool.query(
    `SELECT fi.instance_id, fi.aircraft_id FROM flight_instances fi JOIN flights f ON f.flight_id = fi.flight_id
     WHERE f.flight_number = 'AR401' ORDER BY fi.departure_at DESC LIMIT 1`);
  const [[seat]] = await pool.query(
    `SELECT s.seat_id, CONCAT(s.seat_row, s.seat_letter) AS label FROM seats s
     WHERE s.aircraft_id = ? AND s.seat_row = 6 AND s.seat_letter = 'D'`, [inst.aircraft_id]);
  const attempts = Array.from({ length: N }, (_, i) => fetch(`${BASE}/api/bookings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify({
      instanceId: inst.instance_id,
      passengers: [{ firstName: `Racer${String.fromCharCode(65 + (i % 26))}`, lastName: 'Test', dateOfBirth: '1990-01-01', seatId: seat.seat_id }],
      payment: { cardNumber: '4111111111111111' },
    }),
  }).then((r) => r.status));
  const statuses = await Promise.all(attempts);
  const accepted = statuses.filter((s) => s === 201).length;
  const rejected = statuses.filter((s) => s === 409).length;
  const [[{ active }]] = await pool.query(
    "SELECT COUNT(*) AS active FROM seat_assignments WHERE instance_id = ? AND seat_id = ? AND status = 'ACTIVE'",
    [inst.instance_id, seat.seat_id]);
  console.log(`Seat ${seat.label} on departure ${inst.instance_id}: ${N} simultaneous requests`);
  console.log(`  accepted (201): ${accepted}   rejected (409): ${rejected}   other: ${N - accepted - rejected}`);
  console.log(`  ACTIVE assignments for that seat in MySQL: ${active}`);
  console.log(active === 1 && accepted === 1 ? 'RESULT: PASS - exactly one booking holds the seat' : 'RESULT: FAIL - the seat was allocated more than once');
  await pool.end();
  process.exit(active === 1 && accepted === 1 ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(2); });
