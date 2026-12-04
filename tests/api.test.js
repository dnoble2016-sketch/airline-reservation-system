const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const path = require('node:path');
const support = require('./support');
const { Client, newCustomer, adminClient, PAX, card } = support;

let pool; let server; let base;

// ---- data helpers (read straight from MySQL so the tests do not trust the API they are testing)
async function departure(flightNumber, offsetDays) {
  const [[row]] = await pool.query(
    `SELECT fi.instance_id AS id, fi.aircraft_id AS aircraftId, fi.economy_fare AS eco, fi.business_fare AS biz
     FROM flight_instances fi JOIN flights f ON f.flight_id = fi.flight_id
     WHERE f.flight_number = ? AND DATE(fi.departure_at) = DATE_ADD(CURDATE(), INTERVAL ? DAY)`, [flightNumber, offsetDays]);
  return row;
}
async function seat(aircraftId, row, letter) {
  const [[s]] = await pool.query('SELECT seat_id AS id, seat_class AS cls FROM seats WHERE aircraft_id = ? AND seat_row = ? AND seat_letter = ?', [aircraftId, row, letter]);
  return s;
}
const count = async (table) => (await pool.query(`SELECT COUNT(*) AS n FROM ${table}`))[0][0].n;
const bookBody = (instanceId, pax, extra = {}) => ({ instanceId, passengers: pax, payment: { cardNumber: card }, ...extra });

before(async () => {
  support.resetDatabase();
  pool = require('../db');
  const app = require('../server');
  await new Promise((resolve) => { server = app.listen(0, resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => { await new Promise((r) => server.close(r)); await pool.end(); });

describe('authentication and validation', () => {
  test('registration rejects a bad email, a weak password and a duplicate email', async () => {
    const c = new Client(base);
    assert.equal((await c.post('/api/auth/register', { fullName: 'A B', email: 'nope', password: 'Passw0rd!x' })).status, 400);
    assert.equal((await c.post('/api/auth/register', { fullName: 'A B', email: 'ok@example.com', password: '12345678' })).status, 400, 'no letter');
    assert.equal((await c.post('/api/auth/register', { fullName: 'A B', email: 'ok@example.com', password: 'abcdefgh' })).status, 400, 'no number');
    assert.equal((await c.post('/api/auth/register', { fullName: '', email: 'ok@example.com', password: 'Passw0rd!x' })).status, 400, 'no name');
    const first = await c.post('/api/auth/register', { fullName: 'A B', email: 'dupe@example.com', password: 'Passw0rd!x' });
    assert.equal(first.status, 201);
    assert.equal((await new Client(base).post('/api/auth/register', { fullName: 'A B', email: 'DUPE@example.com', password: 'Passw0rd!x' })).status, 409);
  });

  test('passwords are stored as bcrypt hashes, never as plain text', async () => {
    const [[u]] = await pool.query("SELECT password_hash FROM users WHERE email = 'dupe@example.com'");
    assert.match(u.password_hash, /^\$2[aby]\$10\$/);
    assert.ok(!u.password_hash.includes('Passw0rd'));
  });

  test('login succeeds, fails with a generic message, and logout ends the session', async () => {
    const c = new Client(base);
    assert.equal((await c.post('/api/auth/login', { email: 'customer@demo.airline', password: 'wrong' })).status, 401);
    const unknown = await c.post('/api/auth/login', { email: 'nobody@example.com', password: 'wrong' });
    const badPw = await c.post('/api/auth/login', { email: 'customer@demo.airline', password: 'wrong' });
    assert.equal(unknown.body.error, badPw.body.error, 'same message whether or not the email exists');
    assert.equal((await c.post('/api/auth/login', { email: 'customer@demo.airline', password: 'CustomerDemo2026!' })).status, 200);
    assert.equal((await c.get('/api/auth/me')).body.user.role, 'CUSTOMER');
    await c.post('/api/auth/logout');
    assert.equal((await c.get('/api/auth/me')).body.user, null);
  });

  test('a new session id is issued at sign-in (session fixation defence)', async () => {
    const c = new Client(base);
    await c.get('/api/auth/me'); // may or may not set a cookie
    const before = c.cookie;
    await c.post('/api/auth/login', { email: 'customer@demo.airline', password: 'CustomerDemo2026!' });
    assert.ok(c.cookie && c.cookie !== before);
  });

  test('state-changing requests must be JSON', async () => {
    const c = new Client(base);
    const r = await c.req('POST', '/api/auth/login', 'email=a&password=b', { 'Content-Type': 'application/x-www-form-urlencoded' });
    assert.equal(r.status, 415);
  });

  test('security headers are present and X-Powered-By is hidden', async () => {
    const r = await fetch(base + '/index.html');
    assert.ok(r.headers.get('content-security-policy'));
    assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(r.headers.get('x-powered-by'), null);
  });

  test('flight search validates its inputs and returns matching departures', async () => {
    const c = new Client(base);
    const day = new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10);
    assert.equal((await c.get(`/api/flights/search?origin=ATL&destination=ATL&date=${day}`)).status, 400);
    assert.equal((await c.get('/api/flights/search?origin=ATL&destination=MIA&date=2020-01-01')).status, 400, 'past date');
    assert.equal((await c.get('/api/flights/search?origin=ATL&destination=MIA&date=2027-02-30')).status, 400, 'impossible date');
    assert.equal((await c.get(`/api/flights/search?origin=ATL&destination=MIA&date=${day}&passengers=9`)).status, 400);
    const ok = await c.get(`/api/flights/search?origin=ATL&destination=MIA&date=${day}&passengers=2`);
    assert.equal(ok.status, 200);
    assert.ok(ok.body.flights.length >= 1);
    assert.ok(ok.body.flights.every((f) => f.originCode === 'ATL' && f.destinationCode === 'MIA'));
    const none = await c.get(`/api/flights/search?origin=MIA&destination=SEA&date=${day}`);
    assert.deepEqual(none.body.flights, [], 'a route with no flights gives an empty list, not an error');
  });
});

describe('booking, fares and integrity', () => {
  test('booking requires sign-in', async () => {
    const d = await departure('AR101', 3);
    const s = await seat(d.aircraftId, 4, 'A');
    assert.equal((await new Client(base).post('/api/bookings', bookBody(d.id, [{ ...PAX(0), seatId: s.id }]))).status, 401);
  });

  test('a two-passenger booking totals the right fare, gets a unique reference and persists', async () => {
    const c = await newCustomer(base);
    const d = await departure('AR101', 4);
    const biz = await seat(d.aircraftId, 1, 'A'); const eco = await seat(d.aircraftId, 5, 'B');
    assert.equal(biz.cls, 'BUSINESS'); assert.equal(eco.cls, 'ECONOMY');
    const r = await c.post('/api/bookings', bookBody(d.id, [{ ...PAX(0), seatId: biz.id }, { ...PAX(1), seatId: eco.id }]));
    assert.equal(r.status, 201);
    const b = r.body.booking;
    assert.equal(Math.round(b.totalFare * 100), Math.round((d.biz + d.eco) * 100));
    assert.match(b.reference, /^[A-HJ-NP-Z2-9]{8}$/);
    assert.equal(b.status, 'CONFIRMED');
    assert.equal(b.passengers.length, 2);
    assert.equal(b.payment.cardLast4, '1111');
    const [[row]] = await pool.query('SELECT total_fare, status FROM bookings WHERE booking_reference = ?', [b.reference]);
    assert.equal(Number(row.total_fare), b.totalFare);
    const [[pay]] = await pool.query('SELECT p.amount FROM payments p JOIN bookings b ON b.booking_id = p.booking_id WHERE b.booking_reference = ?', [b.reference]);
    assert.equal(Number(pay.amount), b.totalFare);
    const again = await c.get(`/api/bookings/${b.reference}`);
    assert.equal(again.body.booking.reference, b.reference);
    const list = await c.get('/api/bookings');
    assert.equal(list.body.bookings.length, 1);
  });

  test('invalid payment and passenger details are rejected with 400 and nothing is saved', async () => {
    const c = await newCustomer(base);
    const d = await departure('AR101', 6);
    const s = await seat(d.aircraftId, 6, 'A');
    const before = await count('bookings');
    const cases = [
      ['card fails the Luhn check', bookBody(d.id, [{ ...PAX(0), seatId: s.id }], { payment: { cardNumber: '1234 5678 1234 5678' } })],
      ['impossible birth date', bookBody(d.id, [{ ...PAX(0), dateOfBirth: '1990-02-30', seatId: s.id }])],
      ['birth date in the future', bookBody(d.id, [{ ...PAX(0), dateOfBirth: '2999-01-01', seatId: s.id }])],
      ['name with digits', bookBody(d.id, [{ ...PAX(0), firstName: 'R2D2', seatId: s.id }])],
      ['no passengers', bookBody(d.id, [])],
      ['seven passengers', bookBody(d.id, Array.from({ length: 7 }, (_, i) => ({ ...PAX(i % 9), lastName: 'X' + String.fromCharCode(65 + i), seatId: s.id + i })))],
      ['same seat twice', bookBody(d.id, [{ ...PAX(0), seatId: s.id }, { ...PAX(1), seatId: s.id }])],
      ['seat from another aircraft', bookBody(d.id, [{ ...PAX(0), seatId: 999999 }])],
    ];
    for (const [label, body] of cases) {
      const r = await c.post('/api/bookings', body);
      assert.ok(r.status === 400, `${label}: expected 400, got ${r.status}`);
    }
    assert.equal(await count('bookings'), before);
  });

  test('a seat already taken gives 409 and leaves no partial records', async () => {
    const a = await newCustomer(base); const b = await newCustomer(base);
    const d = await departure('AR201', 3);
    const s1 = await seat(d.aircraftId, 7, 'A'); const s2 = await seat(d.aircraftId, 7, 'B');
    assert.equal((await a.post('/api/bookings', bookBody(d.id, [{ ...PAX(0), seatId: s1.id }]))).status, 201);
    const tables = ['bookings', 'passengers', 'booking_passengers', 'seat_assignments', 'payments'];
    const before = {}; for (const t of tables) before[t] = await count(t);
    const r = await b.post('/api/bookings', bookBody(d.id, [{ ...PAX(1), seatId: s2.id }, { ...PAX(2), seatId: s1.id }]));
    assert.equal(r.status, 409);
    for (const t of tables) assert.equal(await count(t), before[t], `${t} changed after a rejected booking`);
  });

  test('a failure in the middle of a booking rolls everything back (forced with a temporary trigger)', async () => {
    const c = await newCustomer(base);
    const d = await departure('AR201', 4);
    const s = await seat(d.aircraftId, 8, 'C');
    const tables = ['bookings', 'passengers', 'booking_passengers', 'seat_assignments', 'payments'];
    const before = {}; for (const t of tables) before[t] = await count(t);
    await pool.query("CREATE TRIGGER force_payment_failure BEFORE INSERT ON payments FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'forced failure'");
    try {
      const origError = console.error; console.error = () => {};
      const r = await c.post('/api/bookings', bookBody(d.id, [{ ...PAX(0), seatId: s.id }]));
      console.error = origError;
      assert.equal(r.status, 500);
      assert.ok(!JSON.stringify(r.body).includes('forced'), 'internal error text is not leaked to the client');
    } finally {
      await pool.query('DROP TRIGGER force_payment_failure');
    }
    for (const t of tables) assert.equal(await count(t), before[t], `${t} kept rows from a failed booking`);
    const retry = await c.post('/api/bookings', bookBody(d.id, [{ ...PAX(0), seatId: s.id }]));
    assert.equal(retry.status, 201, 'the seat is still free after the failed attempt');
  });

  test('ten simultaneous requests for one seat: exactly one succeeds', async () => {
    const d = await departure('AR401', 5);
    const s = await seat(d.aircraftId, 6, 'D');
    const users = await Promise.all(Array.from({ length: 10 }, () => newCustomer(base, 'race')));
    const results = await Promise.all(users.map((u, i) => u.post('/api/bookings', bookBody(d.id, [{ ...PAX(i % 9), seatId: s.id }]))));
    const ok = results.filter((r) => r.status === 201).length;
    const conflict = results.filter((r) => r.status === 409).length;
    assert.equal(ok, 1); assert.equal(conflict, 9);
    const [[{ n }]] = await pool.query("SELECT COUNT(*) AS n FROM seat_assignments WHERE instance_id = ? AND seat_id = ? AND status = 'ACTIVE'", [d.id, s.id]);
    assert.equal(n, 1);
  });

  test('MySQL itself refuses a second ACTIVE allocation of the same seat', async () => {
    const d = await departure('AR401', 5);
    const s = await seat(d.aircraftId, 6, 'D');
    const [[bp]] = await pool.query('SELECT booking_passenger_id AS id FROM booking_passengers LIMIT 1');
    await assert.rejects(
      pool.query("INSERT INTO seat_assignments (booking_passenger_id, instance_id, seat_id, status) VALUES (?, ?, ?, 'ACTIVE')", [bp.id, d.id, s.id]),
      (err) => err.code === 'ER_DUP_ENTRY');
  });

  test('a full flight is not offered for search and cannot be booked', async () => {
    const d = await departure('AR502', 7); // 32-seat regional jet
    const [seats] = await pool.query('SELECT seat_id FROM seats WHERE aircraft_id = ?', [d.aircraftId]);
    const filler = await newCustomer(base);
    for (let i = 0; i < seats.length; i += 6) {
      const chunk = seats.slice(i, i + 6);
      const r = await filler.post('/api/bookings', bookBody(d.id, chunk.map((s, j) => ({ ...PAX(j), lastName: `Fill${String.fromCharCode(65 + i / 6)}${String.fromCharCode(65 + j)}`, seatId: s.seat_id }))));
      assert.equal(r.status, 201, JSON.stringify(r.body));
    }
    const day = (await pool.query('SELECT DATE(departure_at) AS d FROM flight_instances WHERE instance_id = ?', [d.id]))[0][0].d;
    const search = await new Client(base).get(`/api/flights/search?origin=ATL&destination=ABY&date=${day}`);
    assert.ok(!search.body.flights.some((f) => f.instanceId === d.id), 'full flight hidden from search');
    const late = await newCustomer(base);
    assert.equal((await late.post('/api/bookings', bookBody(d.id, [{ ...PAX(0), seatId: seats[0].seat_id }]))).status, 409);
  });
});

describe('promo codes', () => {
  const run = async (code, offset, rows) => {
    const c = await newCustomer(base);
    const d = await departure('AR701', offset);
    const pax = await Promise.all(rows.map(async ([row, letter], i) => ({ ...PAX(i), seatId: (await seat(d.aircraftId, row, letter)).id })));
    return { c, d, res: await c.post('/api/bookings', bookBody(d.id, pax, { promoCode: code })) };
  };
  test('a percentage code reduces the total and is recorded on the booking', async () => {
    const { d, res } = await run('welcome10', 8, [[5, 'A'], [5, 'B']]);
    assert.equal(res.status, 201);
    const subtotal = Math.round(d.eco * 200); const discount = Math.round(subtotal * 0.10);
    assert.equal(Math.round(res.body.booking.subtotal * 100), subtotal);
    assert.equal(Math.round(res.body.booking.discountAmount * 100), discount);
    assert.equal(Math.round(res.body.booking.totalFare * 100), subtotal - discount);
    assert.equal(res.body.booking.promoCode, 'WELCOME10');
  });
  test('a fixed code applies once the minimum subtotal is met and is refused below it', async () => {
    const low = await run('SAVE50', 9, [[6, 'A']]);
    assert.equal(low.res.status, 400);
    assert.match(low.res.body.error, /at least \$300\.00/);
    const high = await run('SAVE50', 10, [[1, 'A']]);
    assert.equal(high.res.status, 201);
    assert.equal(Math.round(high.res.body.booking.totalFare * 100), Math.round(high.d.biz * 100) - 5000);
  });
  test('expired, deactivated and unknown codes are refused and nothing is booked', async () => {
    const before = await count('bookings');
    for (const code of ['EXPIRED20', 'RETIRED15', 'NOSUCHCODE']) {
      const { res } = await run(code, 11, [[7, 'A']]);
      assert.equal(res.status, 400, code);
    }
    assert.equal(await count('bookings'), before);
  });
  test('the preview endpoint agrees with the booking calculation', async () => {
    const c = await newCustomer(base);
    const r = await c.post('/api/promos/validate', { code: 'FAMILY12', subtotal: 500 });
    assert.equal(r.status, 200); assert.equal(r.body.discountAmount, 60);
    assert.equal((await c.post('/api/promos/validate', { code: 'FAMILY12', subtotal: 100 })).status, 400);
  });
});

describe('cancellation and access to other customers\' bookings', () => {
  test('cancelling releases the seat, refunds the payment and cannot be repeated', async () => {
    const c = await newCustomer(base);
    const d = await departure('AR202', 6);
    const s = await seat(d.aircraftId, 5, 'C');
    const made = await c.post('/api/bookings', bookBody(d.id, [{ ...PAX(0), seatId: s.id }]));
    const ref = made.body.booking.reference;
    const cancelled = await c.post(`/api/bookings/${ref}/cancel`);
    assert.equal(cancelled.status, 200);
    assert.equal(cancelled.body.booking.status, 'CANCELLED');
    assert.equal(cancelled.body.booking.payment.status, 'REFUNDED');
    assert.equal((await c.post(`/api/bookings/${ref}/cancel`)).status, 409);
    const other = await newCustomer(base);
    const rebook = await other.post('/api/bookings', bookBody(d.id, [{ ...PAX(1), seatId: s.id }]));
    assert.equal(rebook.status, 201, 'the released seat can be booked again');
    const [rows] = await pool.query("SELECT status FROM seat_assignments WHERE instance_id = ? AND seat_id = ? ORDER BY assignment_id", [d.id, s.id]);
    assert.deepEqual(rows.map((r) => r.status), ['CANCELLED', 'ACTIVE']);
  });

  test('another customer cannot read or cancel a booking (404, same as "not found")', async () => {
    const owner = await newCustomer(base); const intruder = await newCustomer(base);
    const d = await departure('AR202', 7);
    const s = await seat(d.aircraftId, 5, 'D');
    const ref = (await owner.post('/api/bookings', bookBody(d.id, [{ ...PAX(0), seatId: s.id }]))).body.booking.reference;
    assert.equal((await intruder.get(`/api/bookings/${ref}`)).status, 404);
    assert.equal((await intruder.post(`/api/bookings/${ref}/cancel`)).status, 404);
    assert.equal((await intruder.get('/api/bookings')).body.bookings.length, 0);
    assert.equal((await owner.get(`/api/bookings/${ref}`)).status, 200);
    assert.equal((await new Client(base).get(`/api/bookings/${ref}`)).status, 401);
  });

  test('a booking cannot be cancelled after departure', async () => {
    const c = await newCustomer(base);
    const d = await departure('AR202', 8);
    const s = await seat(d.aircraftId, 5, 'E');
    const ref = (await c.post('/api/bookings', bookBody(d.id, [{ ...PAX(0), seatId: s.id }]))).body.booking.reference;
    await pool.query("UPDATE flight_instances SET departure_at = DATE_SUB(NOW(), INTERVAL 2 HOUR), arrival_at = DATE_ADD(NOW(), INTERVAL 1 HOUR) WHERE instance_id = ?", [d.id]);
    const r = await c.post(`/api/bookings/${ref}/cancel`);
    assert.equal(r.status, 409);
    assert.match(r.body.error, /already departed/);
  });
});

describe('administrator access control', () => {
  const endpoints = [
    ['GET', '/api/admin/summary'], ['GET', '/api/admin/airports'], ['GET', '/api/admin/aircraft'], ['GET', '/api/admin/flights'],
    ['GET', '/api/admin/departures'], ['GET', '/api/admin/reservations'], ['GET', '/api/admin/reservations/ABCDEFGH'],
    ['POST', '/api/admin/airports', {}], ['PUT', '/api/admin/airports/1', {}], ['DELETE', '/api/admin/airports/1'],
    ['POST', '/api/admin/aircraft', {}], ['POST', '/api/admin/flights', {}], ['POST', '/api/admin/departures', {}],
    ['PUT', '/api/admin/departures/1', {}], ['POST', '/api/admin/reservations/ABCDEFGH/cancel', {}],
  ];
  test('anonymous visitors get 401 on every administrator endpoint', async () => {
    const c = new Client(base);
    for (const [m, url, body] of endpoints) assert.equal((await c.req(m, url, body)).status, 401, `${m} ${url}`);
  });
  test('a customer account gets 403 on every administrator endpoint', async () => {
    const c = await newCustomer(base);
    for (const [m, url, body] of endpoints) assert.equal((await c.req(m, url, body)).status, 403, `${m} ${url}`);
  });
  test('the administrator account is allowed', async () => {
    const a = await adminClient(base);
    const r = await a.get('/api/admin/summary');
    assert.equal(r.status, 200);
    assert.ok(r.body.upcomingDepartures > 0);
  });
  test('a customer cannot promote themselves by sending a role field', async () => {
    const c = new Client(base);
    const r = await c.post('/api/auth/register', { fullName: 'Sneaky One', email: `sneaky${Date.now()}@example.com`, password: 'Passw0rd!x', role: 'ADMIN' });
    assert.equal(r.body.user.role, 'CUSTOMER');
    assert.equal((await c.get('/api/admin/summary')).status, 403);
  });
});

describe('administrator maintenance', () => {
  let admin;
  before(async () => { admin = await adminClient(base); });

  test('airports: create, reject duplicates and bad codes, update, block deleting one in use', async () => {
    assert.equal((await admin.post('/api/admin/airports', { code: 'XY', name: 'Bad', city: 'Bad' })).status, 400);
    const made = await admin.post('/api/admin/airports', { code: 'tst', name: 'Test Field', city: 'Testville' });
    assert.equal(made.status, 201);
    assert.equal((await admin.post('/api/admin/airports', { code: 'TST', name: 'Dup', city: 'Dup' })).status, 409);
    assert.equal((await admin.put(`/api/admin/airports/${made.body.id}`, { code: 'TST', name: 'Test Field Intl', city: 'Testville' })).status, 200);
    assert.equal((await admin.del(`/api/admin/airports/${made.body.id}`)).status, 200);
    const list = (await admin.get('/api/admin/airports')).body.airports;
    const atl = list.find((a) => a.code === 'ATL');
    assert.ok(atl.flightCount > 0);
    const blocked = await admin.del(`/api/admin/airports/${atl.id}`);
    assert.equal(blocked.status, 409);
  });

  test('aircraft: creating one generates the full seat map; one in use cannot be deleted', async () => {
    assert.equal((await admin.post('/api/admin/aircraft', { registration: 'N900TS', model: 'Bad', seatRows: 5, seatsPerRow: 9, businessRows: 1 })).status, 400);
    const made = await admin.post('/api/admin/aircraft', { registration: 'N900TS', model: 'Test jet', seatRows: 5, seatsPerRow: 4, businessRows: 1 });
    assert.equal(made.status, 201);
    const [[{ n }]] = await pool.query('SELECT COUNT(*) AS n FROM seats WHERE aircraft_id = ?', [made.body.id]);
    const [[{ b }]] = await pool.query("SELECT COUNT(*) AS b FROM seats WHERE aircraft_id = ? AND seat_class = 'BUSINESS'", [made.body.id]);
    assert.equal(n, 20); assert.equal(b, 4);
    assert.equal((await admin.post('/api/admin/aircraft', { registration: 'N900TS', model: 'Dup', seatRows: 5, seatsPerRow: 4 })).status, 409);
    const used = (await admin.get('/api/admin/aircraft')).body.aircraft.find((a) => a.registration === 'N101DM');
    assert.equal((await admin.del(`/api/admin/aircraft/${used.id}`)).status, 409);
    assert.equal((await admin.del(`/api/admin/aircraft/${made.body.id}`)).status, 200);
    const [[{ remaining }]] = await pool.query('SELECT COUNT(*) AS remaining FROM seats WHERE aircraft_id = ?', [made.body.id]);
    assert.equal(remaining, 0, 'seats are removed with the aircraft');
  });

  test('flights: validation, duplicate numbers, and protection of flights that have departures', async () => {
    const good = { flightNumber: 'ts900', originCode: 'ATL', destinationCode: 'MIA', scheduledDeparture: '09:45', durationMinutes: 130, baseEconomyFare: 100, baseBusinessFare: 300 };
    assert.equal((await admin.post('/api/admin/flights', { ...good, baseBusinessFare: 50 })).status, 400, 'business below economy');
    assert.equal((await admin.post('/api/admin/flights', { ...good, destinationCode: 'ATL' })).status, 400, 'same airport');
    assert.equal((await admin.post('/api/admin/flights', { ...good, destinationCode: 'QQQ' })).status, 400, 'unknown airport');
    assert.equal((await admin.post('/api/admin/flights', { ...good, scheduledDeparture: '25:99' })).status, 400, 'bad time');
    const made = await admin.post('/api/admin/flights', good);
    assert.equal(made.status, 201);
    assert.equal((await admin.post('/api/admin/flights', good)).status, 409);
    const ar101 = (await admin.get('/api/admin/flights')).body.flights.find((f) => f.flightNumber === 'AR101');
    assert.equal((await admin.del(`/api/admin/flights/${ar101.id}`)).status, 409);
    assert.equal((await admin.put(`/api/admin/flights/${ar101.id}`, { ...ar101, destinationCode: 'JFK' })).status, 409, 'route locked once departures exist');
    assert.equal((await admin.del(`/api/admin/flights/${made.body.id}`)).status, 200);
  });

  test('departures: create a date range, skip duplicates, refuse past dates, honour weekdays', async () => {
    const flights = (await admin.get('/api/admin/flights')).body.flights;
    const aircraft = (await admin.get('/api/admin/aircraft')).body.aircraft;
    const f = flights.find((x) => x.flightNumber === 'AR502'); const a = aircraft.find((x) => x.registration === 'N202DM');
    const iso = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
    const batch = { flightId: f.id, aircraftId: a.id, startDate: iso(60), endDate: iso(62) };
    const first = await admin.post('/api/admin/departures', batch);
    assert.equal(first.status, 201); assert.deepEqual(first.body, { created: 3, skipped: 0 });
    const second = await admin.post('/api/admin/departures', batch);
    assert.deepEqual(second.body, { created: 0, skipped: 3 });
    assert.equal((await admin.post('/api/admin/departures', { ...batch, startDate: iso(-3) })).status, 400);
    assert.equal((await admin.post('/api/admin/departures', { ...batch, endDate: iso(59) })).status, 400);
    assert.equal((await admin.post('/api/admin/departures', { ...batch, endDate: iso(300) })).status, 400, 'over 120 days');
    const sundays = await admin.post('/api/admin/departures', { ...batch, startDate: iso(70), endDate: iso(83), weekdays: [0], economyFare: 99, businessFare: 250 });
    assert.equal(sundays.body.created, 2);
    const listed = await admin.get(`/api/admin/departures?flightId=${f.id}&from=${iso(70)}&to=${iso(83)}`);
    assert.equal(listed.body.departures.length, 2);
    assert.ok(listed.body.departures.every((d) => d.economyFare === 99 && d.businessFare === 250));
  });

  test('changing a fare affects new bookings only; existing bookings keep the price they paid', async () => {
    const c = await newCustomer(base);
    const d = await departure('AR601', 12);
    const s = await seat(d.aircraftId, 6, 'A');
    const ref = (await c.post('/api/bookings', bookBody(d.id, [{ ...PAX(0), seatId: s.id }]))).body.booking.reference;
    const paid = (await c.get(`/api/bookings/${ref}`)).body.booking.totalFare;
    assert.equal((await admin.put(`/api/admin/departures/${d.id}`, { economyFare: 999, businessFare: 1999 })).status, 200);
    assert.equal((await c.get(`/api/bookings/${ref}`)).body.booking.totalFare, paid);
    const s2 = await seat(d.aircraftId, 6, 'B');
    const c2 = await newCustomer(base);
    const fresh = await c2.post('/api/bookings', bookBody(d.id, [{ ...PAX(1), seatId: s2.id }]));
    assert.equal(fresh.body.booking.totalFare, 999);
    assert.equal((await admin.put(`/api/admin/departures/${d.id}`, { economyFare: 500, businessFare: 400 })).status, 400, 'business below economy');
    assert.equal((await admin.put(`/api/admin/departures/${d.id}`, { aircraftId: 1 })).status, 409, 'aircraft locked while seats are sold');
  });

  test('cancelling a departure cancels and refunds every booking on it and closes it to new bookings', async () => {
    const c = await newCustomer(base);
    const d = await departure('AR602', 13);
    const s = await seat(d.aircraftId, 7, 'A');
    const ref = (await c.post('/api/bookings', bookBody(d.id, [{ ...PAX(0), seatId: s.id }]))).body.booking.reference;
    const r = await admin.put(`/api/admin/departures/${d.id}`, { status: 'CANCELLED' });
    assert.equal(r.status, 200); assert.equal(r.body.cancelledBookings, 1);
    const b = (await c.get(`/api/bookings/${ref}`)).body.booking;
    assert.equal(b.status, 'CANCELLED'); assert.equal(b.payment.status, 'REFUNDED');
    const late = await newCustomer(base);
    assert.equal((await late.post('/api/bookings', bookBody(d.id, [{ ...PAX(1), seatId: s.id }]))).status, 409);
  });

  test('reservations: filter, view any customer\'s booking, cancel with refund', async () => {
    const c = await newCustomer(base, 'findme');
    const d = await departure('AR702', 14);
    const s = await seat(d.aircraftId, 5, 'A');
    const ref = (await c.post('/api/bookings', bookBody(d.id, [{ ...PAX(0), seatId: s.id }]))).body.booking.reference;
    const byMail = await admin.get(`/api/admin/reservations?email=${encodeURIComponent(c.email)}`);
    assert.equal(byMail.body.reservations.length, 1);
    assert.equal((await admin.get(`/api/admin/reservations?reference=${ref.slice(0, 4)}`)).body.reservations.some((x) => x.reference === ref), true);
    assert.equal((await admin.get(`/api/admin/reservations/${ref}`)).body.booking.customer.email, c.email);
    const cancel = await admin.post(`/api/admin/reservations/${ref}/cancel`);
    assert.equal(cancel.body.booking.payment.status, 'REFUNDED');
    assert.equal((await admin.post(`/api/admin/reservations/${ref}/cancel`)).status, 409);
    const onlyCancelled = await admin.get('/api/admin/reservations?status=CANCELLED');
    assert.ok(onlyCancelled.body.reservations.every((x) => x.status === 'CANCELLED'));
  });

  test('every administrator change is written to the audit log', async () => {
    const [rows] = await pool.query('SELECT action, entity FROM audit_log');
    const seen = new Set(rows.map((r) => `${r.action} ${r.entity}`));
    for (const expected of ['CREATE airport', 'UPDATE airport', 'DELETE airport', 'CREATE aircraft', 'DELETE aircraft', 'CREATE flight', 'CREATE departures', 'UPDATE departure', 'CANCEL departure', 'CANCEL reservation']) {
      assert.ok(seen.has(expected), `missing audit entry: ${expected}`);
    }
    const summary = (await admin.get('/api/admin/summary')).body;
    assert.ok(summary.recentActions.length > 0 && summary.topRoutes.length > 0);
  });
});

describe('persistence across a real server restart', () => {
  test('a booking made before the process is killed is still there after it restarts', async () => {
    const env = { ...process.env, PORT: '3199' };
    const start = () => new Promise((resolve, reject) => {
      const child = spawn('node', ['server.js'], { cwd: path.join(__dirname, '..'), env });
      const timer = setTimeout(() => reject(new Error('server did not start')), 8000);
      child.stdout.on('data', (d) => { if (String(d).includes('running at')) { clearTimeout(timer); resolve(child); } });
      child.on('error', reject);
    });
    const stop = (child) => new Promise((resolve) => { child.on('exit', resolve); child.kill('SIGTERM'); });
    const url = 'http://127.0.0.1:3199';

    let child = await start();
    const c = await newCustomer(url, 'restart');
    const d = await departure('AR301', 15);
    const s = await seat(d.aircraftId, 5, 'A');
    const made = await c.post('/api/bookings', bookBody(d.id, [{ ...PAX(0), seatId: s.id }]));
    assert.equal(made.status, 201);
    const ref = made.body.booking.reference; const total = made.body.booking.totalFare;
    await stop(child);

    child = await start();
    try {
      const again = new Client(url);
      assert.equal((await again.post('/api/auth/login', { email: c.email, password: 'Passw0rd!x' })).status, 200);
      const got = await again.get(`/api/bookings/${ref}`);
      assert.equal(got.status, 200);
      assert.equal(got.body.booking.totalFare, total);
      assert.equal(got.body.booking.status, 'CONFIRMED');
    } finally { await stop(child); }
  });
});
