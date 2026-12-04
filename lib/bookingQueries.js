// Shared read model used by the booking routes (and the confirmation page).
async function getBookingByReference(db, reference) {
  const [rows] = await db.execute(
    `SELECT b.booking_id, b.booking_reference, b.user_id, b.status, b.subtotal, b.discount_amount, b.total_fare, b.created_at, b.cancelled_at, pc.code AS promo_code,
            fi.instance_id, fi.departure_at, fi.arrival_at, f.flight_number,
            o.iata_code AS origin_code, o.city AS origin_city, o.name AS origin_name,
            d.iata_code AS destination_code, d.city AS destination_city, d.name AS destination_name,
            u.full_name AS customer_name, u.email AS customer_email
     FROM bookings b
     JOIN flight_instances fi ON fi.instance_id = b.instance_id
     JOIN flights f ON f.flight_id = fi.flight_id
     JOIN airports o ON o.airport_id = f.origin_airport_id
     JOIN airports d ON d.airport_id = f.destination_airport_id
     JOIN users u ON u.user_id = b.user_id
     LEFT JOIN promo_codes pc ON pc.promo_id = b.promo_id
     WHERE b.booking_reference = ?`, [reference]);
  if (!rows.length) return null;
  const b = rows[0];
  const [pax] = await db.execute(
    `SELECT p.first_name, p.last_name, p.date_of_birth, CONCAT(s.seat_row, s.seat_letter) AS seat_number,
            s.seat_class, bp.fare_amount, sa.status AS seat_status
     FROM booking_passengers bp
     JOIN passengers p ON p.passenger_id = bp.passenger_id
     JOIN seat_assignments sa ON sa.booking_passenger_id = bp.booking_passenger_id
     JOIN seats s ON s.seat_id = sa.seat_id
     WHERE bp.booking_id = ? ORDER BY bp.booking_passenger_id`, [b.booking_id]);
  const [pay] = await db.execute(
    'SELECT amount, method, card_last4, status, paid_at, refunded_at FROM payments WHERE booking_id = ?', [b.booking_id]);
  return {
    ownerId: b.user_id,
    reference: b.booking_reference,
    status: b.status,
    subtotal: b.subtotal,
    discountAmount: b.discount_amount,
    promoCode: b.promo_code,
    totalFare: b.total_fare,
    createdAt: b.created_at,
    cancelledAt: b.cancelled_at,
    customer: { name: b.customer_name, email: b.customer_email },
    flight: {
      instanceId: b.instance_id, flightNumber: b.flight_number, departureAt: b.departure_at, arrivalAt: b.arrival_at,
      origin: { code: b.origin_code, city: b.origin_city, name: b.origin_name },
      destination: { code: b.destination_code, city: b.destination_city, name: b.destination_name },
    },
    passengers: pax.map((p) => ({
      firstName: p.first_name, lastName: p.last_name, dateOfBirth: p.date_of_birth,
      seatNumber: p.seat_number, seatClass: p.seat_class, fare: p.fare_amount, seatStatus: p.seat_status,
    })),
    payment: pay.length ? {
      amount: pay[0].amount, method: pay[0].method, cardLast4: pay[0].card_last4,
      status: pay[0].status, paidAt: pay[0].paid_at, refundedAt: pay[0].refunded_at,
    } : null,
  };
}
module.exports = { getBookingByReference };
