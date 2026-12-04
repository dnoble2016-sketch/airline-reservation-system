// Central server-side validation. Every rule here is enforced on the server, whatever the browser does.
const { HttpError } = require('./errors');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const NAME_RE = /^[\p{L}][\p{L}\p{M} .'-]*$/u;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isRealDate(value) {
  if (!DATE_RE.test(String(value))) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}
const todayIso = () => new Date().toISOString().slice(0, 10);

function luhnValid(digits) {
  let sum = 0; let dbl = false;
  for (let i = digits.length - 1; i >= 0; i -= 1) {
    let n = Number(digits[i]);
    if (dbl) { n *= 2; if (n > 9) n -= 9; }
    sum += n; dbl = !dbl;
  }
  return sum % 10 === 0;
}

function fail(message, fields) { throw new HttpError(400, message, fields ? { fields } : undefined); }

function cleanName(value, label) {
  const v = String(value || '').trim().replace(/\s+/g, ' ');
  if (!v) fail(`${label} is required.`);
  if (v.length > 60 || !NAME_RE.test(v)) fail(`${label} may only contain letters, spaces, hyphens, apostrophes and periods (max 60).`);
  return v;
}

function validateRegistration(body) {
  const b = body || {};
  const fullName = cleanName(b.fullName, 'Full name');
  const email = String(b.email || '').trim().toLowerCase();
  if (!EMAIL_RE.test(email) || email.length > 255) fail('Enter a valid email address.');
  const password = String(b.password || '');
  if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) fail('Password must be at least 8 characters and include a letter and a number.');
  if (password.length > 72) fail('Password must be 72 characters or fewer.');
  return { fullName, email, password };
}

function validateLogin(body) {
  const b = body || {};
  const email = String(b.email || '').trim().toLowerCase();
  const password = String(b.password || '');
  if (!email || !password) fail('Email and password are required.');
  return { email, password: password.slice(0, 72) };
}

function validateSearch(q) {
  const origin = String(q.origin || '').toUpperCase();
  const destination = String(q.destination || '').toUpperCase();
  const date = String(q.date || '');
  const passengers = Number(q.passengers || 1);
  if (!/^[A-Z]{3}$/.test(origin) || !/^[A-Z]{3}$/.test(destination)) fail('Choose an origin and a destination airport.');
  if (origin === destination) fail('Origin and destination must be different airports.');
  if (!isRealDate(date)) fail('Choose a valid travel date.');
  if (date < todayIso()) fail('The travel date cannot be in the past.');
  if (!Number.isInteger(passengers) || passengers < 1 || passengers > 6) fail('Passengers must be between 1 and 6.');
  return { origin, destination, date, passengers };
}

function validateBooking(body) {
  const b = body || {};
  if (!Number.isInteger(b.instanceId) || b.instanceId < 1) fail('Choose a flight to book.');
  if (!Array.isArray(b.passengers) || b.passengers.length < 1 || b.passengers.length > 6) fail('A booking needs between 1 and 6 passengers.');
  const seen = new Set();
  const passengers = b.passengers.map((p, i) => {
    const n = i + 1;
    if (!p || typeof p !== 'object') fail(`Passenger ${n} is missing.`);
    const firstName = cleanName(p.firstName, `Passenger ${n} first name`);
    const lastName = cleanName(p.lastName, `Passenger ${n} last name`);
    if (!isRealDate(p.dateOfBirth)) fail(`Passenger ${n}: enter a real date of birth (YYYY-MM-DD).`);
    if (p.dateOfBirth > todayIso() || p.dateOfBirth < '1900-01-01') fail(`Passenger ${n}: the date of birth is out of range.`);
    if (!Number.isInteger(p.seatId) || p.seatId < 1) fail(`Passenger ${n}: select a seat.`);
    const key = `${firstName.toLowerCase()}|${lastName.toLowerCase()}|${p.dateOfBirth}`;
    if (seen.has(key)) fail(`Passenger ${n} duplicates another passenger on this booking.`);
    seen.add(key);
    return { firstName, lastName, dateOfBirth: p.dateOfBirth, seatId: p.seatId };
  });
  const seatIds = passengers.map((p) => p.seatId);
  if (new Set(seatIds).size !== seatIds.length) fail('Each passenger needs a different seat.');
  const digits = String((b.payment && b.payment.cardNumber) || '').replace(/[\s-]/g, '');
  if (!/^\d{13,19}$/.test(digits) || !luhnValid(digits)) fail('Enter a valid fictional test card number, for example 4111 1111 1111 1111.');
  let promoCode = null;
  if (b.promoCode !== undefined && b.promoCode !== null && String(b.promoCode).trim() !== '') {
    promoCode = String(b.promoCode).trim().toUpperCase();
    if (!/^[A-Z0-9]{3,20}$/.test(promoCode)) fail('Promo codes use letters and numbers only.');
  }
  return { instanceId: b.instanceId, passengers, seatIds, cardLast4: digits.slice(-4), promoCode };
}

module.exports = { validateRegistration, validateLogin, validateSearch, validateBooking, isRealDate, luhnValid, todayIso };
