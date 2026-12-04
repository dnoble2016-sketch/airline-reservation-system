const express = require('express');
const pool = require('../db');
const { HttpError, asyncHandler } = require('../lib/errors');
const { requireAuth } = require('../middleware/auth');
const { evaluatePromo } = require('../lib/promo');
const { toCents, fromCents } = require('../lib/money');

const router = express.Router();

// Preview only: the booking route recalculates the discount itself before saving anything.
router.post('/validate', requireAuth, asyncHandler(async (req, res) => {
  const code = String((req.body && req.body.code) || '').trim().toUpperCase();
  const subtotal = Number(req.body && req.body.subtotal);
  if (!/^[A-Z0-9]{3,20}$/.test(code)) throw new HttpError(400, 'Enter a promo code (letters and numbers).');
  if (!Number.isFinite(subtotal) || subtotal < 0) throw new HttpError(400, 'Select your seats first so the fare subtotal is known.');
  const { promo, discountCents } = await evaluatePromo(pool, code, toCents(subtotal));
  res.json({ promo, discountAmount: fromCents(discountCents) });
}));

module.exports = router;
