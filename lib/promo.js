// Promo-code eligibility and discount calculation (all arithmetic in cents).
const { HttpError } = require('./errors');
const { toCents } = require('./money');

async function evaluatePromo(db, code, subtotalCents) {
  const [rows] = await db.execute('SELECT * FROM promo_codes WHERE code = ?', [code]);
  const promo = rows[0];
  if (!promo) throw new HttpError(400, 'That promo code was not found.');
  if (!promo.is_active) throw new HttpError(400, 'That promo code is no longer active.');
  const today = new Date().toISOString().slice(0, 10);
  if (promo.expires_on < today) throw new HttpError(400, `That promo code expired on ${promo.expires_on}.`);
  const minCents = toCents(promo.min_subtotal);
  if (subtotalCents < minCents) {
    throw new HttpError(400, `That promo code needs a fare subtotal of at least $${(minCents / 100).toFixed(2)}.`);
  }
  let discountCents = promo.discount_type === 'PERCENT'
    ? Math.round((subtotalCents * Number(promo.discount_value)) / 100)
    : toCents(promo.discount_value);
  discountCents = Math.min(discountCents, subtotalCents);
  return {
    promo: {
      id: promo.promo_id, code: promo.code, description: promo.description, discountType: promo.discount_type,
      discountValue: promo.discount_value, minSubtotal: promo.min_subtotal, expiresOn: promo.expires_on,
    },
    discountCents,
  };
}
module.exports = { evaluatePromo };
