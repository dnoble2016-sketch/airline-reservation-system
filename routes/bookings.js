const express = require('express');
const pool = require('../db');
const { withTransaction } = require('../db');
const { HttpError, asyncHandler } = require('../lib/errors');
const { requireAuth } = require('../middleware/auth');
const { toCents, fromCents } = require('../lib/money');
const { generateReference } = require('../lib/reference');
const { getBookingByReference } = require('../lib/bookingQueries');
const { validateBooking } = require('../lib/validate');
const { evaluatePromo } = require('../lib/promo');

const router = express.Router();

// Create a booking. Everything below runs in ONE transaction: any failure leaves no partial records.
router.post('/', requireAuth, asyncHandler(async (req, res) => {
  const { instanceId, passengers, seatIds, cardLast4, promoCode } = validateBooking(req.body);

  const reference = await withTransaction(async (conn) => {
    // Lock this departure so concurrent bookings for it are processed one at a time.
    const [[instance]] = await conn.execute(
      `SELECT instance_id, aircraft_id, economy_fare, business_fare, status, departure_at,
              departure_at > NOW() AS is_future
       FROM flight_instances WHERE instance_id = ? FOR UPDATE`, [instanceId]);
    if (!instance) throw new HttpError(404, 'Flight not found.');
    if (instance.status !== 'SCHEDULED' || !instance.is_future) throw new HttpError(409, 'This flight is no longer open for booking.');

    const [seatRows] = await conn.query(
      'SELECT seat_id, seat_class FROM seats WHERE aircraft_id = ? AND seat_id IN (?)', [instance.aircraft_id, seatIds]);
    if (seatRows.length !== seatIds.length) throw new HttpError(400, 'One or more selected seats do not exist on this flight.');

    const [taken] = await conn.query(
      "SELECT seat_id FROM seat_assignments WHERE instance_id = ? AND status = 'ACTIVE' AND seat_id IN (?)", [instanceId, seatIds]);
    if (taken.length) throw new HttpError(409, 'One or more selected seats were just booked by someone else. Choose different seats.', { seatIds: taken.map((t) => t.seat_id) });

    const classBySeat = new Map(seatRows.map((s) => [s.seat_id, s.seat_class]));
    let subtotalCents = 0;
    const fares = passengers.map((p) => {
      const cents = toCents(classBySeat.get(p.seatId) === 'BUSINESS' ? instance.business_fare : instance.economy_fare);
      subtotalCents += cents;
      return cents;
    });

    let discountCents = 0;
    let promoId = null;
    if (promoCode) {
      const result = await evaluatePromo(conn, promoCode, subtotalCents);
      discountCents = result.discountCents;
      promoId = result.promo.id;
    }
    const totalCents = subtotalCents - discountCents;

    let ref;
    for (let attempt = 0; attempt < 5; attempt += 1) {
      ref = generateReference();
      try {
        await conn.execute(
          `INSERT INTO bookings (booking_reference, user_id, instance_id, status, subtotal, discount_amount, promo_id, total_fare)
           VALUES (?, ?, ?, 'CONFIRMED', ?, ?, ?, ?)`,
          [ref, req.session.user.id, instanceId, fromCents(subtotalCents), fromCents(discountCents), promoId, fromCents(totalCents)]);
        break;
      } catch (err) {
        if (err.code !== 'ER_DUP_ENTRY' || attempt === 4) throw err;
      }
    }
    const [[booking]] = await conn.execute('SELECT booking_id FROM bookings WHERE booking_reference = ?', [ref]);

    for (let i = 0; i < passengers.length; i += 1) {
      const p = passengers[i];
      const [pr] = await conn.execute(
        `INSERT INTO passengers (user_id, first_name, last_name, date_of_birth) VALUES (?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE passenger_id = LAST_INSERT_ID(passenger_id)`,
        [req.session.user.id, p.firstName, p.lastName, p.dateOfBirth]);
      const [bp] = await conn.execute(
        'INSERT INTO booking_passengers (booking_id, passenger_id, fare_amount) VALUES (?, ?, ?)',
        [booking.booking_id, pr.insertId, fromCents(fares[i])]);
      try {
        await conn.execute(
          "INSERT INTO seat_assignments (booking_passenger_id, instance_id, seat_id, status) VALUES (?, ?, ?, 'ACTIVE')",
          [bp.insertId, instanceId, p.seatId]);
      } catch (err) {
        // The unique index on (instance_id, active_seat_key) is the last line of defence.
        if (err.code === 'ER_DUP_ENTRY') throw new HttpError(409, 'One or more selected seats were just booked by someone else. Choose different seats.');
        throw err;
      }
    }
    await conn.execute(
      "INSERT INTO payments (booking_id, amount, method, card_last4, status) VALUES (?, ?, 'SIMULATED_CARD', ?, 'PAID')",
      [booking.booking_id, fromCents(totalCents), cardLast4]);
    return ref;
  });

  const booking = await getBookingByReference(pool, reference);
  delete booking.ownerId;
  res.status(201).json({ booking });
}));

// The signed-in customer's own bookings, newest first.
router.get('/', requireAuth, asyncHandler(async (req, res) => {
  const [rows] = await pool.execute(
    `SELECT b.booking_reference AS reference, b.status, b.total_fare AS totalFare, b.created_at AS createdAt,
            f.flight_number AS flightNumber, fi.departure_at AS departureAt, fi.departure_at > NOW() AS upcoming,
            o.iata_code AS originCode, d.iata_code AS destinationCode,
            (SELECT COUNT(*) FROM booking_passengers bp WHERE bp.booking_id = b.booking_id) AS passengerCount
     FROM bookings b
     JOIN flight_instances fi ON fi.instance_id = b.instance_id
     JOIN flights f ON f.flight_id = fi.flight_id
     JOIN airports o ON o.airport_id = f.origin_airport_id
     JOIN airports d ON d.airport_id = f.destination_airport_id
     WHERE b.user_id = ? ORDER BY b.created_at DESC, b.booking_id DESC`, [req.session.user.id]);
  res.json({ bookings: rows.map((r) => ({ ...r, upcoming: Boolean(r.upcoming) })) });
}));

router.get('/:reference', requireAuth, asyncHandler(async (req, res) => {
  const booking = await getBookingByReference(pool, String(req.params.reference).toUpperCase());
  // A customer can never read someone else's booking; the response is the same as "not found".
  if (!booking || booking.ownerId !== req.session.user.id) throw new HttpError(404, 'Booking not found.');
  delete booking.ownerId;
  res.json({ booking });
}));

router.post('/:reference/cancel', requireAuth, asyncHandler(async (req, res) => {
  const reference = String(req.params.reference).toUpperCase();
  await withTransaction(async (conn) => {
    const [[b]] = await conn.execute(
      `SELECT b.booking_id, b.user_id, b.status, fi.departure_at > NOW() AS is_future
       FROM bookings b JOIN flight_instances fi ON fi.instance_id = b.instance_id
       WHERE b.booking_reference = ? FOR UPDATE`, [reference]);
    if (!b || b.user_id !== req.session.user.id) throw new HttpError(404, 'Booking not found.');
    if (b.status === 'CANCELLED') throw new HttpError(409, 'This booking is already cancelled.');
    if (!b.is_future) throw new HttpError(409, 'This flight has already departed, so the booking can no longer be cancelled.');
    await conn.execute(
      `UPDATE seat_assignments sa JOIN booking_passengers bp ON bp.booking_passenger_id = sa.booking_passenger_id
       SET sa.status = 'CANCELLED' WHERE bp.booking_id = ?`, [b.booking_id]);
    await conn.execute("UPDATE bookings SET status = 'CANCELLED', cancelled_at = NOW() WHERE booking_id = ?", [b.booking_id]);
    await conn.execute("UPDATE payments SET status = 'REFUNDED', refunded_at = NOW() WHERE booking_id = ? AND status = 'PAID'", [b.booking_id]);
  });
  const booking = await getBookingByReference(pool, reference);
  delete booking.ownerId;
  res.json({ booking });
}));

module.exports = router;
