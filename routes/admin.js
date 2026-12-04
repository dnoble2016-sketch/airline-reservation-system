// Administrator API. Every route below requires a signed-in user whose role is ADMIN (403 otherwise).
const express = require('express');
const pool = require('../db');
const { withTransaction } = require('../db');
const { HttpError, asyncHandler } = require('../lib/errors');
const { requireAdmin } = require('../middleware/security');
const v = require('../lib/adminValidate');
const { audit } = require('../lib/audit');
const { cancelBookingRows } = require('../lib/cancel');
const { getBookingByReference } = require('../lib/bookingQueries');

const router = express.Router();
router.use(requireAdmin);

const inUse = (err, what) => {
  if (err.code === 'ER_ROW_IS_REFERENCED_2' || err.errno === 1451) {
    throw new HttpError(409, `This ${what} is in use by other records and cannot be deleted.`);
  }
  throw err;
};
const dupe = (err, message) => {
  if (err.code === 'ER_DUP_ENTRY') throw new HttpError(409, message);
  throw err;
};
const idParam = (req) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) throw new HttpError(404, 'Record not found.');
  return id;
};

/* ---------- Dashboard ---------- */
router.get('/summary', asyncHandler(async (req, res) => {
  const [[counts]] = await pool.query(`
    SELECT
      (SELECT COUNT(*) FROM flight_instances WHERE status = 'SCHEDULED' AND departure_at > NOW()) AS upcomingDepartures,
      (SELECT COUNT(*) FROM bookings WHERE status = 'CONFIRMED') AS confirmedBookings,
      (SELECT COUNT(*) FROM bookings WHERE status = 'CANCELLED') AS cancelledBookings,
      (SELECT COALESCE(SUM(amount), 0) FROM payments WHERE status = 'PAID') AS revenue,
      (SELECT COALESCE(SUM(amount), 0) FROM payments WHERE status = 'REFUNDED') AS refunded,
      (SELECT COUNT(*) FROM seat_assignments sa JOIN flight_instances fi ON fi.instance_id = sa.instance_id
         WHERE sa.status = 'ACTIVE' AND fi.status = 'SCHEDULED' AND fi.departure_at > NOW()) AS seatsSold,
      (SELECT COUNT(*) FROM flight_instances fi JOIN seats s ON s.aircraft_id = fi.aircraft_id
         WHERE fi.status = 'SCHEDULED' AND fi.departure_at > NOW()) AS seatCapacity,
      (SELECT COUNT(*) FROM users WHERE role = 'CUSTOMER') AS customers`);
  const [routes] = await pool.query(`
    SELECT CONCAT(o.iata_code, ' to ', d.iata_code) AS route, COUNT(*) AS bookings, SUM(b.total_fare) AS revenue
    FROM bookings b
    JOIN flight_instances fi ON fi.instance_id = b.instance_id
    JOIN flights f ON f.flight_id = fi.flight_id
    JOIN airports o ON o.airport_id = f.origin_airport_id
    JOIN airports d ON d.airport_id = f.destination_airport_id
    WHERE b.status = 'CONFIRMED' GROUP BY f.flight_id, o.iata_code, d.iata_code ORDER BY revenue DESC LIMIT 5`);
  const [recent] = await pool.query(`
    SELECT a.created_at AS at, u.email AS admin, a.action, a.entity, a.entity_id AS entityId, a.detail
    FROM audit_log a JOIN users u ON u.user_id = a.admin_user_id ORDER BY a.audit_id DESC LIMIT 10`);
  res.json({
    ...counts,
    loadFactorPercent: counts.seatCapacity ? Math.round((counts.seatsSold * 1000) / counts.seatCapacity) / 10 : 0,
    topRoutes: routes, recentActions: recent,
  });
}));

/* ---------- Airports ---------- */
router.get('/airports', asyncHandler(async (req, res) => {
  const [rows] = await pool.query(
    `SELECT a.airport_id AS id, a.iata_code AS code, a.name, a.city, a.country,
            (SELECT COUNT(*) FROM flights f WHERE f.origin_airport_id = a.airport_id OR f.destination_airport_id = a.airport_id) AS flightCount
     FROM airports a ORDER BY a.iata_code`);
  res.json({ airports: rows });
}));

router.post('/airports', asyncHandler(async (req, res) => {
  const a = v.airport(req.body);
  const id = await withTransaction(async (conn) => {
    try {
      const [r] = await conn.execute('INSERT INTO airports (iata_code, name, city, country) VALUES (?, ?, ?, ?)', [a.code, a.name, a.city, a.country]);
      await audit(conn, req.session.user.id, 'CREATE', 'airport', r.insertId, a.code);
      return r.insertId;
    } catch (err) { return dupe(err, `An airport with code ${a.code} already exists.`); }
  });
  res.status(201).json({ id });
}));

router.put('/airports/:id', asyncHandler(async (req, res) => {
  const id = idParam(req); const a = v.airport(req.body);
  await withTransaction(async (conn) => {
    try {
      const [r] = await conn.execute('UPDATE airports SET iata_code = ?, name = ?, city = ?, country = ? WHERE airport_id = ?', [a.code, a.name, a.city, a.country, id]);
      if (!r.affectedRows) {
        const [[exists]] = await conn.execute('SELECT airport_id FROM airports WHERE airport_id = ?', [id]);
        if (!exists) throw new HttpError(404, 'Airport not found.');
      }
      await audit(conn, req.session.user.id, 'UPDATE', 'airport', id, a.code);
    } catch (err) { dupe(err, `An airport with code ${a.code} already exists.`); }
  });
  res.json({ ok: true });
}));

router.delete('/airports/:id', asyncHandler(async (req, res) => {
  const id = idParam(req);
  await withTransaction(async (conn) => {
    const [[row]] = await conn.execute('SELECT iata_code FROM airports WHERE airport_id = ?', [id]);
    if (!row) throw new HttpError(404, 'Airport not found.');
    try { await conn.execute('DELETE FROM airports WHERE airport_id = ?', [id]); } catch (err) { inUse(err, 'airport'); }
    await audit(conn, req.session.user.id, 'DELETE', 'airport', id, row.iata_code);
  });
  res.json({ ok: true });
}));

/* ---------- Aircraft ---------- */
router.get('/aircraft', asyncHandler(async (req, res) => {
  const [rows] = await pool.query(
    `SELECT a.aircraft_id AS id, a.registration, a.model, a.seat_rows AS seatRows, a.seats_per_row AS seatsPerRow, a.business_rows AS businessRows,
            a.seat_rows * a.seats_per_row AS seatCount,
            (SELECT COUNT(*) FROM flight_instances fi WHERE fi.aircraft_id = a.aircraft_id) AS departureCount
     FROM aircraft a ORDER BY a.registration`);
  res.json({ aircraft: rows });
}));

router.post('/aircraft', asyncHandler(async (req, res) => {
  const a = v.aircraft(req.body);
  const id = await withTransaction(async (conn) => {
    let r;
    try {
      [r] = await conn.execute('INSERT INTO aircraft (registration, model, seat_rows, seats_per_row, business_rows) VALUES (?, ?, ?, ?, ?)',
        [a.registration, a.model, a.seatRows, a.seatsPerRow, a.businessRows]);
    } catch (err) { dupe(err, `An aircraft with registration ${a.registration} already exists.`); }
    const rows = [];
    for (let row = 1; row <= a.seatRows; row += 1) {
      for (let c = 0; c < a.seatsPerRow; c += 1) rows.push([r.insertId, row, String.fromCharCode(65 + c), row <= a.businessRows ? 'BUSINESS' : 'ECONOMY']);
    }
    await conn.query('INSERT INTO seats (aircraft_id, seat_row, seat_letter, seat_class) VALUES ?', [rows]);
    await audit(conn, req.session.user.id, 'CREATE', 'aircraft', r.insertId, `${a.registration}, ${rows.length} seats`);
    return r.insertId;
  });
  res.status(201).json({ id });
}));

// The seat layout is fixed once created; only the registration and model can change.
router.put('/aircraft/:id', asyncHandler(async (req, res) => {
  const id = idParam(req);
  const registration = String((req.body && req.body.registration) || '').trim().toUpperCase();
  if (!/^[A-Z0-9-]{3,12}$/.test(registration)) throw new HttpError(400, 'Registration must be 3 to 12 letters, digits or hyphens.');
  const model = String((req.body && req.body.model) || '').trim();
  if (!model || model.length > 60) throw new HttpError(400, 'Model is required (60 characters or fewer).');
  await withTransaction(async (conn) => {
    const [[exists]] = await conn.execute('SELECT aircraft_id FROM aircraft WHERE aircraft_id = ?', [id]);
    if (!exists) throw new HttpError(404, 'Aircraft not found.');
    try { await conn.execute('UPDATE aircraft SET registration = ?, model = ? WHERE aircraft_id = ?', [registration, model, id]); }
    catch (err) { dupe(err, `An aircraft with registration ${registration} already exists.`); }
    await audit(conn, req.session.user.id, 'UPDATE', 'aircraft', id, registration);
  });
  res.json({ ok: true });
}));

router.delete('/aircraft/:id', asyncHandler(async (req, res) => {
  const id = idParam(req);
  await withTransaction(async (conn) => {
    const [[row]] = await conn.execute('SELECT registration FROM aircraft WHERE aircraft_id = ?', [id]);
    if (!row) throw new HttpError(404, 'Aircraft not found.');
    try { await conn.execute('DELETE FROM aircraft WHERE aircraft_id = ?', [id]); } catch (err) { inUse(err, 'aircraft'); }
    await audit(conn, req.session.user.id, 'DELETE', 'aircraft', id, row.registration);
  });
  res.json({ ok: true });
}));

/* ---------- Flight definitions ---------- */
const airportId = async (conn, code) => {
  const [[row]] = await conn.execute('SELECT airport_id FROM airports WHERE iata_code = ?', [code]);
  if (!row) throw new HttpError(400, `Airport ${code} does not exist. Add it under Airports first.`);
  return row.airport_id;
};

router.get('/flights', asyncHandler(async (req, res) => {
  const [rows] = await pool.query(
    `SELECT f.flight_id AS id, f.flight_number AS flightNumber, o.iata_code AS originCode, d.iata_code AS destinationCode,
            TIME_FORMAT(f.scheduled_departure, '%H:%i') AS scheduledDeparture, f.duration_minutes AS durationMinutes,
            f.base_economy_fare AS baseEconomyFare, f.base_business_fare AS baseBusinessFare,
            (SELECT COUNT(*) FROM flight_instances fi WHERE fi.flight_id = f.flight_id) AS departureCount
     FROM flights f JOIN airports o ON o.airport_id = f.origin_airport_id JOIN airports d ON d.airport_id = f.destination_airport_id
     ORDER BY f.flight_number`);
  res.json({ flights: rows });
}));

router.post('/flights', asyncHandler(async (req, res) => {
  const f = v.flight(req.body);
  const id = await withTransaction(async (conn) => {
    const o = await airportId(conn, f.originCode); const d = await airportId(conn, f.destinationCode);
    try {
      const [r] = await conn.execute(
        `INSERT INTO flights (flight_number, origin_airport_id, destination_airport_id, scheduled_departure, duration_minutes, base_economy_fare, base_business_fare)
         VALUES (?, ?, ?, ?, ?, ?, ?)`, [f.flightNumber, o, d, f.scheduledDeparture, f.durationMinutes, f.baseEconomyFare, f.baseBusinessFare]);
      await audit(conn, req.session.user.id, 'CREATE', 'flight', r.insertId, f.flightNumber);
      return r.insertId;
    } catch (err) { return dupe(err, `Flight number ${f.flightNumber} already exists.`); }
  });
  res.status(201).json({ id });
}));

// Editing a flight definition changes the defaults for departures created later. Existing departures keep their own fares.
router.put('/flights/:id', asyncHandler(async (req, res) => {
  const id = idParam(req); const f = v.flight(req.body);
  await withTransaction(async (conn) => {
    const [[exists]] = await conn.execute('SELECT flight_id FROM flights WHERE flight_id = ?', [id]);
    if (!exists) throw new HttpError(404, 'Flight not found.');
    const o = await airportId(conn, f.originCode); const d = await airportId(conn, f.destinationCode);
    const [[used]] = await conn.execute('SELECT COUNT(*) AS n FROM flight_instances WHERE flight_id = ?', [id]);
    if (used.n > 0) {
      const [[cur]] = await conn.execute('SELECT origin_airport_id, destination_airport_id FROM flights WHERE flight_id = ?', [id]);
      if (cur.origin_airport_id !== o || cur.destination_airport_id !== d) throw new HttpError(409, 'The route cannot change once departures exist. Create a new flight instead.');
    }
    try {
      await conn.execute(
        `UPDATE flights SET flight_number = ?, origin_airport_id = ?, destination_airport_id = ?, scheduled_departure = ?, duration_minutes = ?,
           base_economy_fare = ?, base_business_fare = ? WHERE flight_id = ?`,
        [f.flightNumber, o, d, f.scheduledDeparture, f.durationMinutes, f.baseEconomyFare, f.baseBusinessFare, id]);
    } catch (err) { dupe(err, `Flight number ${f.flightNumber} already exists.`); }
    await audit(conn, req.session.user.id, 'UPDATE', 'flight', id, f.flightNumber);
  });
  res.json({ ok: true });
}));

router.delete('/flights/:id', asyncHandler(async (req, res) => {
  const id = idParam(req);
  await withTransaction(async (conn) => {
    const [[row]] = await conn.execute('SELECT flight_number FROM flights WHERE flight_id = ?', [id]);
    if (!row) throw new HttpError(404, 'Flight not found.');
    try { await conn.execute('DELETE FROM flights WHERE flight_id = ?', [id]); } catch (err) { inUse(err, 'flight (it has departures)'); }
    await audit(conn, req.session.user.id, 'DELETE', 'flight', id, row.flight_number);
  });
  res.json({ ok: true });
}));

/* ---------- Dated departures (schedule + fares) ---------- */
router.get('/departures', asyncHandler(async (req, res) => {
  const where = []; const args = [];
  if (req.query.flightId) { where.push('fi.flight_id = ?'); args.push(Number(req.query.flightId)); }
  if (req.query.from) { if (!/^\d{4}-\d{2}-\d{2}$/.test(String(req.query.from))) throw new HttpError(400, 'Enter a valid from date.'); where.push('DATE(fi.departure_at) >= ?'); args.push(req.query.from); }
  if (req.query.to) { if (!/^\d{4}-\d{2}-\d{2}$/.test(String(req.query.to))) throw new HttpError(400, 'Enter a valid to date.'); where.push('DATE(fi.departure_at) <= ?'); args.push(req.query.to); }
  const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 50));
  const [rows] = await pool.query(
    `SELECT fi.instance_id AS id, f.flight_number AS flightNumber, o.iata_code AS originCode, d.iata_code AS destinationCode,
            fi.departure_at AS departureAt, fi.status, fi.economy_fare AS economyFare, fi.business_fare AS businessFare,
            a.registration AS aircraft, fi.aircraft_id AS aircraftId,
            (SELECT COUNT(*) FROM seats s WHERE s.aircraft_id = fi.aircraft_id) AS seatCount,
            (SELECT COUNT(*) FROM seat_assignments sa WHERE sa.instance_id = fi.instance_id AND sa.status = 'ACTIVE') AS seatsSold
     FROM flight_instances fi
     JOIN flights f ON f.flight_id = fi.flight_id
     JOIN airports o ON o.airport_id = f.origin_airport_id JOIN airports d ON d.airport_id = f.destination_airport_id
     JOIN aircraft a ON a.aircraft_id = fi.aircraft_id
     ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
     ORDER BY fi.departure_at, f.flight_number LIMIT ${limit}`, args);
  res.json({ departures: rows });
}));

router.post('/departures', asyncHandler(async (req, res) => {
  const b = v.departureBatch(req.body);
  const result = await withTransaction(async (conn) => {
    const [[flight]] = await conn.execute('SELECT flight_id, flight_number, base_economy_fare, base_business_fare, duration_minutes FROM flights WHERE flight_id = ?', [b.flightId]);
    if (!flight) throw new HttpError(404, 'Flight not found.');
    const [[plane]] = await conn.execute('SELECT aircraft_id FROM aircraft WHERE aircraft_id = ?', [b.aircraftId]);
    if (!plane) throw new HttpError(404, 'Aircraft not found.');
    const eco = b.economyFare ?? flight.base_economy_fare;
    const biz = b.businessFare ?? flight.base_business_fare;
    if (biz < eco) throw new HttpError(400, 'The business fare cannot be lower than the economy fare.');
    let created = 0;
    for (const date of b.dates) {
      try {
        // Inserts nothing (affectedRows 0) when the departure time is already in the past.
        const [r] = await conn.execute(
          `INSERT INTO flight_instances (flight_id, aircraft_id, departure_at, arrival_at, economy_fare, business_fare)
           SELECT f.flight_id, ?, TIMESTAMP(?, f.scheduled_departure), DATE_ADD(TIMESTAMP(?, f.scheduled_departure), INTERVAL f.duration_minutes MINUTE), ?, ?
           FROM flights f WHERE f.flight_id = ? AND TIMESTAMP(?, f.scheduled_departure) > NOW()`,
          [b.aircraftId, date, date, eco, biz, b.flightId, date]);
        created += r.affectedRows;
      } catch (err) {
        // A departure already exists for this flight at this time: skip it. (InnoDB rolls back only that statement.)
        if (err.code !== 'ER_DUP_ENTRY') throw err;
      }
    }
    const skipped = b.dates.length - created;
    await audit(conn, req.session.user.id, 'CREATE', 'departures', b.flightId, `${flight.flight_number}: ${created} created, ${skipped} skipped (${b.dates[0]} to ${b.dates[b.dates.length - 1]})`);
    return { created, skipped };
  });
  res.status(201).json(result);
}));

router.put('/departures/:id', asyncHandler(async (req, res) => {
  const id = idParam(req); const u = v.departureUpdate(req.body);
  const out = await withTransaction(async (conn) => {
    const [[fi]] = await conn.execute('SELECT instance_id, status, economy_fare, business_fare, aircraft_id FROM flight_instances WHERE instance_id = ? FOR UPDATE', [id]);
    if (!fi) throw new HttpError(404, 'Departure not found.');
    const eco = u.economyFare ?? fi.economy_fare; const biz = u.businessFare ?? fi.business_fare;
    if (biz < eco) throw new HttpError(400, 'The business fare cannot be lower than the economy fare.');
    if (u.aircraftId !== undefined && u.aircraftId !== fi.aircraft_id) {
      const [[plane]] = await conn.execute('SELECT aircraft_id FROM aircraft WHERE aircraft_id = ?', [u.aircraftId]);
      if (!plane) throw new HttpError(404, 'Aircraft not found.');
      const [[sold]] = await conn.execute("SELECT COUNT(*) AS n FROM seat_assignments WHERE instance_id = ? AND status = 'ACTIVE'", [id]);
      if (sold.n > 0) throw new HttpError(409, 'The aircraft cannot change while seats are booked on this departure. Cancel the bookings first.');
    }
    let cancelledBookings = 0;
    if (u.status === 'CANCELLED' && fi.status !== 'CANCELLED') {
      const [bookings] = await conn.execute("SELECT booking_id FROM bookings WHERE instance_id = ? AND status = 'CONFIRMED'", [id]);
      for (const bk of bookings) { if (await cancelBookingRows(conn, bk.booking_id)) cancelledBookings += 1; }
    }
    if (u.status === 'SCHEDULED' && fi.status === 'CANCELLED') { /* reopening is allowed; bookings stay cancelled */ }
    await conn.execute(
      'UPDATE flight_instances SET economy_fare = ?, business_fare = ?, aircraft_id = ?, status = ? WHERE instance_id = ?',
      [eco, biz, u.aircraftId ?? fi.aircraft_id, u.status ?? fi.status, id]);
    await audit(conn, req.session.user.id, u.status === 'CANCELLED' ? 'CANCEL' : 'UPDATE', 'departure', id,
      u.status === 'CANCELLED' ? `${cancelledBookings} booking(s) cancelled and refunded` : `fares ${eco}/${biz}`);
    return { cancelledBookings };
  });
  res.json({ ok: true, ...out });
}));

/* ---------- Reservations ---------- */
router.get('/reservations', asyncHandler(async (req, res) => {
  const where = []; const args = [];
  if (req.query.status === 'CONFIRMED' || req.query.status === 'CANCELLED') { where.push('b.status = ?'); args.push(req.query.status); }
  if (req.query.reference) { where.push('b.booking_reference LIKE ?'); args.push(`${String(req.query.reference).toUpperCase().replace(/[%_]/g, '')}%`); }
  if (req.query.email) { where.push('u.email LIKE ?'); args.push(`%${String(req.query.email).toLowerCase().replace(/[%_]/g, '')}%`); }
  if (req.query.flight) { where.push('f.flight_number = ?'); args.push(String(req.query.flight).toUpperCase()); }
  const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 50));
  const [rows] = await pool.query(
    `SELECT b.booking_reference AS reference, b.status, b.total_fare AS totalFare, b.created_at AS createdAt,
            u.email AS customerEmail, u.full_name AS customerName, f.flight_number AS flightNumber,
            o.iata_code AS originCode, d.iata_code AS destinationCode, fi.departure_at AS departureAt,
            fi.departure_at > NOW() AS upcoming,
            (SELECT COUNT(*) FROM booking_passengers bp WHERE bp.booking_id = b.booking_id) AS passengerCount
     FROM bookings b JOIN users u ON u.user_id = b.user_id
     JOIN flight_instances fi ON fi.instance_id = b.instance_id JOIN flights f ON f.flight_id = fi.flight_id
     JOIN airports o ON o.airport_id = f.origin_airport_id JOIN airports d ON d.airport_id = f.destination_airport_id
     ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
     ORDER BY b.created_at DESC, b.booking_id DESC LIMIT ${limit}`, args);
  res.json({ reservations: rows.map((r) => ({ ...r, upcoming: Boolean(r.upcoming) })) });
}));

router.get('/reservations/:reference', asyncHandler(async (req, res) => {
  const booking = await getBookingByReference(pool, String(req.params.reference).toUpperCase());
  if (!booking) throw new HttpError(404, 'Reservation not found.');
  delete booking.ownerId;
  res.json({ booking });
}));

router.post('/reservations/:reference/cancel', asyncHandler(async (req, res) => {
  const reference = String(req.params.reference).toUpperCase();
  await withTransaction(async (conn) => {
    const [[b]] = await conn.execute(
      `SELECT b.booking_id, b.status, fi.departure_at > NOW() AS is_future
       FROM bookings b JOIN flight_instances fi ON fi.instance_id = b.instance_id WHERE b.booking_reference = ? FOR UPDATE`, [reference]);
    if (!b) throw new HttpError(404, 'Reservation not found.');
    if (b.status === 'CANCELLED') throw new HttpError(409, 'This reservation is already cancelled.');
    if (!b.is_future) throw new HttpError(409, 'This flight has already departed, so the reservation cannot be cancelled.');
    await cancelBookingRows(conn, b.booking_id);
    await audit(conn, req.session.user.id, 'CANCEL', 'reservation', reference, 'cancelled by administrator, payment refunded');
  });
  const booking = await getBookingByReference(pool, reference);
  delete booking.ownerId;
  res.json({ booking });
}));

module.exports = router;
