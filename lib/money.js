// Money is added in whole cents so totals never suffer floating-point drift.
const toCents = (amount) => Math.round(Number(amount) * 100);
const fromCents = (cents) => cents / 100;
module.exports = { toCents, fromCents };
