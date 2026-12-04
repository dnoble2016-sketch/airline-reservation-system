// Server-side validation for administrator input.
const { HttpError } = require('./errors');
const { isRealDate, todayIso } = require('./validate');

const fail = (message) => { throw new HttpError(400, message); };
const text = (v, label, max) => {
  const s = String(v ?? '').trim().replace(/\s+/g, ' ');
  if (!s) fail(`${label} is required.`);
  if (s.length > max) fail(`${label} must be ${max} characters or fewer.`);
  return s;
};
const money = (v, label) => {
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0 || n > 99999) fail(`${label} must be an amount from 0 to 99,999.`);
  return Math.round(n * 100) / 100;
};
const intIn = (v, label, min, max) => {
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > max) fail(`${label} must be a whole number from ${min} to ${max}.`);
  return n;
};

function airport(b = {}) {
  const code = String(b.code ?? '').trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(code)) fail('Airport code must be 3 letters (IATA style, for example ATL).');
  return { code, name: text(b.name, 'Airport name', 120), city: text(b.city, 'City', 80), country: text(b.country || 'United States', 'Country', 60) };
}

function aircraft(b = {}) {
  const registration = String(b.registration ?? '').trim().toUpperCase();
  if (!/^[A-Z0-9-]{3,12}$/.test(registration)) fail('Registration must be 3 to 12 letters, digits or hyphens.');
  const seatRows = intIn(b.seatRows, 'Rows', 1, 60);
  const seatsPerRow = intIn(b.seatsPerRow, 'Seats per row', 2, 6);
  const businessRows = intIn(b.businessRows ?? 0, 'Business rows', 0, seatRows);
  return { registration, model: text(b.model, 'Model', 60), seatRows, seatsPerRow, businessRows };
}

function flight(b = {}) {
  const flightNumber = String(b.flightNumber ?? '').trim().toUpperCase();
  if (!/^[A-Z0-9]{3,8}$/.test(flightNumber)) fail('Flight number must be 3 to 8 letters or digits (for example AR101).');
  const originCode = String(b.originCode ?? '').toUpperCase();
  const destinationCode = String(b.destinationCode ?? '').toUpperCase();
  if (!/^[A-Z]{3}$/.test(originCode) || !/^[A-Z]{3}$/.test(destinationCode)) fail('Choose an origin and a destination airport.');
  if (originCode === destinationCode) fail('Origin and destination must be different airports.');
  const time = String(b.scheduledDeparture ?? '');
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) fail('Departure time must be HH:MM in 24-hour time.');
  const durationMinutes = intIn(b.durationMinutes, 'Duration (minutes)', 20, 1500);
  const baseEconomyFare = money(b.baseEconomyFare, 'Economy fare');
  const baseBusinessFare = money(b.baseBusinessFare, 'Business fare');
  if (baseBusinessFare < baseEconomyFare) fail('The business fare cannot be lower than the economy fare.');
  return { flightNumber, originCode, destinationCode, scheduledDeparture: `${time}:00`, durationMinutes, baseEconomyFare, baseBusinessFare };
}

function addDays(iso, n) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function departureBatch(b = {}) {
  const flightId = intIn(b.flightId, 'Flight', 1, 4294967295);
  const aircraftId = intIn(b.aircraftId, 'Aircraft', 1, 4294967295);
  if (!isRealDate(b.startDate) || !isRealDate(b.endDate)) fail('Enter a real start date and end date.');
  if (b.startDate < todayIso()) fail('The start date cannot be in the past.');
  if (b.endDate < b.startDate) fail('The end date must be on or after the start date.');
  const days = (Date.parse(b.endDate) - Date.parse(b.startDate)) / 86400000 + 1;
  if (days > 120) fail('Create at most 120 days of departures at a time.');
  let weekdays = [0, 1, 2, 3, 4, 5, 6];
  if (b.weekdays !== undefined && b.weekdays !== null) {
    if (!Array.isArray(b.weekdays) || !b.weekdays.length || b.weekdays.some((d) => !Number.isInteger(d) || d < 0 || d > 6)) fail('Choose at least one day of the week.');
    weekdays = b.weekdays;
  }
  const dates = [];
  for (let i = 0; i < days; i += 1) {
    const iso = addDays(b.startDate, i);
    if (weekdays.includes(new Date(`${iso}T00:00:00Z`).getUTCDay())) dates.push(iso);
  }
  if (!dates.length) fail('No dates fall on the chosen days of the week.');
  const hasEco = b.economyFare !== undefined && b.economyFare !== null && b.economyFare !== '';
  const hasBiz = b.businessFare !== undefined && b.businessFare !== null && b.businessFare !== '';
  const economyFare = hasEco ? money(b.economyFare, 'Economy fare') : null;
  const businessFare = hasBiz ? money(b.businessFare, 'Business fare') : null;
  if (economyFare !== null && businessFare !== null && businessFare < economyFare) fail('The business fare cannot be lower than the economy fare.');
  return { flightId, aircraftId, dates, economyFare, businessFare };
}

function departureUpdate(b = {}) {
  const out = {};
  if (b.economyFare !== undefined) out.economyFare = money(b.economyFare, 'Economy fare');
  if (b.businessFare !== undefined) out.businessFare = money(b.businessFare, 'Business fare');
  if (b.aircraftId !== undefined) out.aircraftId = intIn(b.aircraftId, 'Aircraft', 1, 4294967295);
  if (b.status !== undefined) {
    if (b.status !== 'SCHEDULED' && b.status !== 'CANCELLED') fail('Status must be SCHEDULED or CANCELLED.');
    out.status = b.status;
  }
  if (!Object.keys(out).length) fail('Nothing to update.');
  return out;
}

module.exports = { airport, aircraft, flight, departureBatch, departureUpdate, intIn };
