const express = require('express');
const pool = require('../db');
const { withTransaction } = require('../db');
const { HttpError, asyncHandler } = require('../lib/errors');
const { requireAuth } = require('../middleware/auth');
const { toCents, fromCents } = require('../lib/money');
const { generateReference } = require('../lib/reference');
const { getBookingByReference } = require('../lib/bookingQueries');

const router = express.Router();

function validateBody(body) {
  const { instanceId, passengers, payment } = body || {};
  if (!Number.isInteger(instanceId)) throw new HttpError(400, 'Choose a flight to book.');
  if (!Array.isArray(passengers) || passengers.length < 1 || passengers.length > 6) {
    throw new HttpError(400, 'A booking needs between 1 and 6 passengers.');
  }
  passengers.forEach((p, i) => {
    if (!p || !p.firstName || !p.lastName || !/^\d{4}-\d{2}-\d{2}$/.test(String(p.dateOfBirth || '')) || !Number.isInteger(p.seatId)) {
      throw new HttpError(400, `Passenger ${i + 1}: first name, last name, date of birth and a seat are required.`);
    }
  });
  const seatIds = passengers.map((p) => p.seatId);
  if (new Set(seatIds).size !== seatIds.length) throw new HttpError(400, 'Each passenger needs a different seat.');
  const digits = String((payment && payment.cardNumber) || '').replace(/\s+/g, '');
  if (!/^\d{13,19}$/.test(digits)) throw new HttpError(400, 'Enter a card number with 13 to 19 digits (use a fictional test number).');
  return { instanceId, passengers, cardLast4: digits.slice(-4), seatIds };
}

router.post('/', requireAuth, asyncHandler(async (req, res) => {
  const { instanceId, passengers, cardLast4, seatIds } = validateBody(req.body);

  const reference = await withTransaction(async (conn) => {
    const [[instance]] = await conn.execute(
      'SELECT instance_id, aircraft_id, economy_fare, business_fare, status, departure_at FROM flight_instances WHERE instance_id = ?', [instanceId]);
    if (!instance) throw new HttpError(404, 'Flight not found.');
    if (instance.status !== 'SCHEDULED') throw new HttpError(409, 'This flight is no longer open for booking.');

    const [seatRows] = await conn.query(
      'SELECT seat_id, seat_class FROM seats WHERE aircraft_id = ? AND seat_id IN (?)', [instance.aircraft_id, seatIds]);
    if (seatRows.length !== seatIds.length) throw new HttpError(400, 'One or more selected seats do not exist on this flight.');

    const [taken] = await conn.query(
      "SELECT seat_id FROM seat_assignments WHERE instance_id = ? AND status = 'ACTIVE' AND seat_id IN (?)", [instanceId, seatIds]);
    if (taken.length) throw new HttpError(409, 'One or more selected seats were just booked by someone else. Choose different seats.', { seatIds: taken.map((t) => t.seat_id) });

    const classBySeat = new Map(seatRows.map((s) => [s.seat_id, s.seat_class]));
    let totalCents = 0;
    const fares = passengers.map((p) => {
      const cents = toCents(classBySeat.get(p.seatId) === 'BUSINESS' ? instance.business_fare : instance.economy_fare);
      totalCents += cents;
      return cents;
    });

    let ref;
    for (let attempt = 0; attempt < 5; attempt += 1) {
      ref = generateReference();
      try {
        await conn.execute(
          'INSERT INTO bookings (booking_reference, user_id, instance_id, status, total_fare) VALUES (?, ?, ?, ?, ?)',
          [ref, req.session.user.id, instanceId, 'CONFIRMED', fromCents(totalCents)]);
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
        [req.session.user.id, String(p.firstName).trim(), String(p.lastName).trim(), p.dateOfBirth]);
      const [bp] = await conn.execute(
        'INSERT INTO booking_passengers (booking_id, passenger_id, fare_amount) VALUES (?, ?, ?)',
        [booking.booking_id, pr.insertId, fromCents(fares[i])]);
      await conn.execute(
        "INSERT INTO seat_assignments (booking_passenger_id, instance_id, seat_id, status) VALUES (?, ?, ?, 'ACTIVE')",
        [bp.insertId, instanceId, p.seatId]);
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

router.get('/:reference', requireAuth, asyncHandler(async (req, res) => {
  const booking = await getBookingByReference(pool, String(req.params.reference).toUpperCase());
  if (!booking || booking.ownerId !== req.session.user.id) throw new HttpError(404, 'Booking not found.');
  delete booking.ownerId;
  res.json({ booking });
}));

module.exports = router;
