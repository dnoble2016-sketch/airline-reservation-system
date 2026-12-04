const express = require('express');
const pool = require('../db');
const { HttpError, asyncHandler } = require('../lib/errors');

const router = express.Router();

router.get('/airports', asyncHandler(async (req, res) => {
  const [rows] = await pool.execute(
    'SELECT iata_code AS code, name, city, country FROM airports ORDER BY city, iata_code');
  res.json({ airports: rows });
}));

const FLIGHT_COLUMNS = `
  fi.instance_id AS instanceId, f.flight_number AS flightNumber, fi.status,
  o.iata_code AS originCode, o.city AS originCity, o.name AS originName,
  d.iata_code AS destinationCode, d.city AS destinationCity, d.name AS destinationName,
  fi.departure_at AS departureAt, fi.arrival_at AS arrivalAt, f.duration_minutes AS durationMinutes,
  fi.economy_fare AS economyFare, fi.business_fare AS businessFare,
  (SELECT COUNT(*) FROM seats s WHERE s.aircraft_id = fi.aircraft_id)
    - (SELECT COUNT(*) FROM seat_assignments sa WHERE sa.instance_id = fi.instance_id AND sa.status = 'ACTIVE')
    AS seatsAvailable`;
const FLIGHT_JOINS = `
  FROM flight_instances fi
  JOIN flights f ON f.flight_id = fi.flight_id
  JOIN airports o ON o.airport_id = f.origin_airport_id
  JOIN airports d ON d.airport_id = f.destination_airport_id`;

router.get('/flights/search', asyncHandler(async (req, res) => {
  const origin = String(req.query.origin || '').toUpperCase();
  const destination = String(req.query.destination || '').toUpperCase();
  const date = String(req.query.date || '');
  const passengers = Number(req.query.passengers || 1);
  if (!/^[A-Z]{3}$/.test(origin) || !/^[A-Z]{3}$/.test(destination)) throw new HttpError(400, 'Choose an origin and a destination airport.');
  if (origin === destination) throw new HttpError(400, 'Origin and destination must be different airports.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new HttpError(400, 'Choose a travel date.');
  if (!Number.isInteger(passengers) || passengers < 1 || passengers > 6) throw new HttpError(400, 'Passengers must be between 1 and 6.');

  const [rows] = await pool.execute(
    `SELECT ${FLIGHT_COLUMNS} ${FLIGHT_JOINS}
     WHERE o.iata_code = ? AND d.iata_code = ? AND DATE(fi.departure_at) = ?
       AND fi.status = 'SCHEDULED' AND fi.departure_at > NOW()
     HAVING seatsAvailable >= ?
     ORDER BY fi.departure_at`,
    [origin, destination, date, passengers]);
  res.json({ flights: rows });
}));

router.get('/flights/:instanceId', asyncHandler(async (req, res) => {
  const id = Number(req.params.instanceId);
  if (!Number.isInteger(id) || id < 1) throw new HttpError(404, 'Flight not found.');
  const [rows] = await pool.execute(`SELECT ${FLIGHT_COLUMNS}, fi.aircraft_id AS aircraftId ${FLIGHT_JOINS} WHERE fi.instance_id = ?`, [id]);
  if (!rows.length) throw new HttpError(404, 'Flight not found.');
  const flight = rows[0];
  const [seats] = await pool.execute(
    `SELECT s.seat_id AS seatId, CONCAT(s.seat_row, s.seat_letter) AS seatNumber, s.seat_row AS seatRow,
            s.seat_letter AS seatLetter, s.seat_class AS seatClass, (sa.assignment_id IS NOT NULL) AS taken
     FROM seats s
     LEFT JOIN seat_assignments sa ON sa.seat_id = s.seat_id AND sa.instance_id = ? AND sa.status = 'ACTIVE'
     WHERE s.aircraft_id = ?
     ORDER BY s.seat_row, s.seat_letter`,
    [id, flight.aircraftId]);
  delete flight.aircraftId;
  res.json({ flight, seats: seats.map((s) => ({ ...s, taken: Boolean(s.taken) })) });
}));

module.exports = router;
