-- Upgrade an ALPHA database to BETA without losing data.
-- Usage: mysql -u <user> -p airline_reservation < migrations/beta.sql
USE airline_reservation;

-- 1. Discount program: promo codes and the booking columns that record a discount.
CREATE TABLE promo_codes (
  promo_id       INT UNSIGNED NOT NULL AUTO_INCREMENT,
  code           VARCHAR(20) NOT NULL,
  description    VARCHAR(120) NOT NULL,
  discount_type  ENUM('PERCENT','FIXED') NOT NULL,
  discount_value DECIMAL(10,2) NOT NULL,
  min_subtotal   DECIMAL(10,2) NOT NULL DEFAULT 0,
  expires_on     DATE NOT NULL,
  is_active      TINYINT(1) NOT NULL DEFAULT 1,
  PRIMARY KEY (promo_id),
  UNIQUE KEY uq_promo_code (code),
  CONSTRAINT ck_promo_value CHECK (discount_value > 0 AND (discount_type <> 'PERCENT' OR discount_value <= 100)),
  CONSTRAINT ck_promo_min CHECK (min_subtotal >= 0)
) ENGINE=InnoDB;

INSERT INTO promo_codes (code, description, discount_type, discount_value, min_subtotal, expires_on, is_active) VALUES
 ('WELCOME10', '10% off any booking',                    'PERCENT', 10.00,   0.00, '2027-12-31', 1),
 ('SAVE50',    '$50 off bookings of $300 or more',        'FIXED',   50.00, 300.00, '2027-12-31', 1),
 ('FAMILY12',  '12% off bookings of $400 or more',        'PERCENT', 12.00, 400.00, '2027-12-31', 1),
 ('EXPIRED20', '20% off (expired demo code)',             'PERCENT', 20.00,   0.00, '2026-01-31', 1),
 ('RETIRED15', '15% off (deactivated demo code)',         'PERCENT', 15.00,   0.00, '2027-12-31', 0);

ALTER TABLE bookings
  ADD COLUMN subtotal        DECIMAL(10,2) NOT NULL DEFAULT 0 AFTER status,
  ADD COLUMN discount_amount DECIMAL(10,2) NOT NULL DEFAULT 0 AFTER subtotal,
  ADD COLUMN promo_id        INT UNSIGNED NULL AFTER discount_amount,
  ADD KEY ix_bookings_promo (promo_id),
  ADD CONSTRAINT fk_bookings_promo FOREIGN KEY (promo_id) REFERENCES promo_codes (promo_id);
UPDATE bookings SET subtotal = total_fare, discount_amount = 0;
ALTER TABLE bookings DROP CONSTRAINT ck_bookings_total;
ALTER TABLE bookings
  ADD CONSTRAINT ck_bookings_total CHECK (subtotal >= 0 AND discount_amount >= 0 AND discount_amount <= subtotal AND total_fare = subtotal - discount_amount);

-- 2. Duplicate-seat protection.
-- 2a. Repair: alpha could allocate one seat twice under simultaneous requests. Keep the earliest
--     ACTIVE allocation of each seat, release the rest, then cancel and refund bookings left with no seat.
UPDATE seat_assignments sa
JOIN (SELECT instance_id, seat_id, MIN(assignment_id) AS keep_id
      FROM seat_assignments WHERE status = 'ACTIVE'
      GROUP BY instance_id, seat_id HAVING COUNT(*) > 1) dup
  ON dup.instance_id = sa.instance_id AND dup.seat_id = sa.seat_id
SET sa.status = 'CANCELLED'
WHERE sa.status = 'ACTIVE' AND sa.assignment_id <> dup.keep_id;

UPDATE bookings b
SET b.status = 'CANCELLED', b.cancelled_at = NOW()
WHERE b.status = 'CONFIRMED' AND NOT EXISTS (
  SELECT 1 FROM booking_passengers bp
  JOIN seat_assignments sa ON sa.booking_passenger_id = bp.booking_passenger_id
  WHERE bp.booking_id = b.booking_id AND sa.status = 'ACTIVE');

UPDATE payments p JOIN bookings b ON b.booking_id = p.booking_id
SET p.status = 'REFUNDED', p.refunded_at = NOW()
WHERE b.status = 'CANCELLED' AND p.status = 'PAID';

-- 2b. Constraint: at most one ACTIVE allocation of a seat per departure.
ALTER TABLE seat_assignments
  ADD COLUMN active_seat_key INT UNSIGNED GENERATED ALWAYS AS (IF(status = 'ACTIVE', seat_id, NULL)) STORED,
  ADD UNIQUE KEY uq_active_seat (instance_id, active_seat_key);
