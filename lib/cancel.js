// Cancels one booking: releases its seats, marks it cancelled and refunds the simulated payment.
// Must be called inside a transaction. Returns false when the booking was already cancelled.
async function cancelBookingRows(conn, bookingId) {
  const [[b]] = await conn.execute('SELECT status FROM bookings WHERE booking_id = ? FOR UPDATE', [bookingId]);
  if (!b || b.status === 'CANCELLED') return false;
  await conn.execute(
    `UPDATE seat_assignments sa JOIN booking_passengers bp ON bp.booking_passenger_id = sa.booking_passenger_id
     SET sa.status = 'CANCELLED' WHERE bp.booking_id = ?`, [bookingId]);
  await conn.execute("UPDATE bookings SET status = 'CANCELLED', cancelled_at = NOW() WHERE booking_id = ?", [bookingId]);
  await conn.execute("UPDATE payments SET status = 'REFUNDED', refunded_at = NOW() WHERE booking_id = ? AND status = 'PAID'", [bookingId]);
  return true;
}
module.exports = { cancelBookingRows };
