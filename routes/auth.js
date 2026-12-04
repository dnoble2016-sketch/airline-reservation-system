const express = require('express');
const bcrypt = require('bcryptjs');
const rateLimit = require('express-rate-limit');
const pool = require('../db');
const { HttpError, asyncHandler } = require('../lib/errors');
const { validateRegistration, validateLogin } = require('../lib/validate');

const router = express.Router();

// Throttle credential guessing and account spam: AUTH_RATE_LIMIT attempts per 15 minutes per IP.
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: Number(process.env.AUTH_RATE_LIMIT || 10),
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => res.status(429).json({ error: 'Too many attempts. Wait a few minutes and try again.' }),
});

// Compared against when the email is unknown so response time does not reveal which emails exist.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 10);

const publicUser = (row) => ({ id: row.user_id, email: row.email, fullName: row.full_name, role: row.role });

// A fresh session id on every sign-in prevents session fixation.
const startSession = (req, user) => new Promise((resolve, reject) => {
  req.session.regenerate((err) => {
    if (err) return reject(err);
    req.session.user = user;
    return resolve(user);
  });
});

router.post('/register', authLimiter, asyncHandler(async (req, res) => {
  const { fullName, email, password } = validateRegistration(req.body);
  const hash = await bcrypt.hash(password, 10);
  try {
    const [result] = await pool.execute(
      'INSERT INTO users (email, password_hash, full_name) VALUES (?, ?, ?)', [email, hash, fullName]);
    const user = await startSession(req, { id: result.insertId, email, fullName, role: 'CUSTOMER' });
    res.status(201).json({ user });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') throw new HttpError(409, 'An account with that email already exists.');
    throw err;
  }
}));

router.post('/login', authLimiter, asyncHandler(async (req, res) => {
  const { email, password } = validateLogin(req.body);
  const [rows] = await pool.execute('SELECT * FROM users WHERE email = ?', [email]);
  const ok = await bcrypt.compare(password, rows.length ? rows[0].password_hash : DUMMY_HASH);
  if (!rows.length || !ok) throw new HttpError(401, 'Incorrect email or password.');
  const user = await startSession(req, publicUser(rows[0]));
  res.json({ user });
}));

router.post('/logout', (req, res) => {
  req.session.destroy(() => {
    res.clearCookie('ars.sid');
    res.json({ ok: true });
  });
});

router.get('/me', (req, res) => {
  res.json({ user: req.session && req.session.user ? req.session.user : null });
});

module.exports = router;
