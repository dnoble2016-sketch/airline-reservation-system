// Prints observable security/validation behaviour of the running server (used as before/after evidence).
//   node scripts/behavior-check.js
require('dotenv').config({ quiet: true });
const pool = require('../db');
const BASE = process.env.BASE_URL || 'http://localhost:3000';
const json = (body, cookie) => ({ method: 'POST', headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) }, body: JSON.stringify(body) });

(async () => {
  const stamp = Date.now();
  const out = [];
  const say = (label, value) => { out.push(`${label.padEnd(58)} ${value}`); console.log(out[out.length - 1]); };

  let r = await fetch(`${BASE}/api/auth/register`, json({ fullName: 'Check User', email: 'not-an-email', password: '123456' }));
  say('Register with email "not-an-email" and password "123456":', r.status + (r.status === 201 ? ' (accepted)' : ' (rejected)'));

  r = await fetch(`${BASE}/index.html`);
  say('Header X-Powered-By on pages:', r.headers.get('x-powered-by') || 'absent');
  say('Header Content-Security-Policy on pages:', r.headers.get('content-security-policy') ? 'present' : 'absent');
  say('Header X-Content-Type-Options on pages:', r.headers.get('x-content-type-options') || 'absent');

  r = await fetch(`${BASE}/api/auth/login`, json({ email: 'customer@demo.airline', password: 'CustomerDemo2026!' }));
  const cookie = r.headers.get('set-cookie').split(';')[0];
  const [[inst]] = await pool.query(`SELECT fi.instance_id, fi.aircraft_id FROM flight_instances fi JOIN flights f ON f.flight_id=fi.flight_id WHERE f.flight_number='AR402' ORDER BY fi.departure_at DESC LIMIT 1`);
  const [[seat]] = await pool.query(`SELECT seat_id FROM seats WHERE aircraft_id=? AND seat_row=7 AND seat_letter='B'`, [inst.aircraft_id]);
  r = await fetch(`${BASE}/api/bookings`, json({ instanceId: inst.instance_id, passengers: [{ firstName: 'Check', lastName: `User${stamp}`, dateOfBirth: '1990-02-30', seatId: seat.seat_id }], payment: { cardNumber: '1234567812345678' } }, cookie));
  say('Booking with card 1234567812345678 and birth date 1990-02-30:', r.status + (r.status === 201 ? ' (accepted)' : ' (rejected)'));

  const form = await fetch(`${BASE}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ email: 'x@y.z', password: 'x' }) });
  say('POST sent as text/plain (cross-site form style):', String(form.status));

  let limited = 0;
  for (let i = 0; i < 15; i += 1) {
    const x = await fetch(`${BASE}/api/auth/login`, json({ email: 'customer@demo.airline', password: 'wrong-password-' + i }));
    if (x.status === 429) limited += 1;
  }
  say('15 wrong-password logins in a row, responses blocked (429):', String(limited));
  await pool.end();
})().catch((e) => { console.error(e); process.exit(1); });
