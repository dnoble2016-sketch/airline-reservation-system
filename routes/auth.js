const express = require('express');
const bcrypt = require('bcryptjs');
const pool = require('../db');
const { HttpError, asyncHandler } = require('../lib/errors');

const router = express.Router();

function publicUser(row) {
  return { id: row.user_id, email: row.email, fullName: row.full_name, role: row.role };
}

router.post('/register', asyncHandler(async (req, res) => {
  const { fullName, email, password } = req.body || {};
  if (!fullName || !email || !password || String(password).length < 6) {
    throw new HttpError(400, 'Name, email and a password of at least 6 characters are required.');
  }
  const hash = await bcrypt.hash(String(password), 10);
  try {
    const [result] = await pool.execute(
      'INSERT INTO users (email, password_hash, full_name) VALUES (?, ?, ?)',
      [String(email).toLowerCase(), hash, String(fullName).trim()]
    );
    req.session.user = { id: result.insertId, email: String(email).toLowerCase(), fullName: String(fullName).trim(), role: 'CUSTOMER' };
    res.status(201).json({ user: req.session.user });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') throw new HttpError(409, 'An account with that email already exists.');
    throw err;
  }
}));

router.post('/login', asyncHandler(async (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) throw new HttpError(400, 'Email and password are required.');
  const [rows] = await pool.execute('SELECT * FROM users WHERE email = ?', [String(email).toLowerCase()]);
  const ok = rows.length && await bcrypt.compare(String(password), rows[0].password_hash);
  if (!ok) throw new HttpError(401, 'Incorrect email or password.');
  req.session.user = publicUser(rows[0]);
  res.json({ user: req.session.user });
}));

router.post('/logout', (req, res) => {
  req.session.destroy(() => {
    res.clearCookie('connect.sid');
    res.json({ ok: true });
  });
});

router.get('/me', (req, res) => {
  res.json({ user: req.session && req.session.user ? req.session.user : null });
});

module.exports = router;
