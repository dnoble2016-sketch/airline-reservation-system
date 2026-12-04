-- Airline Reservation System - synthetic demo data (fictional; no real people or payments)
USE airline_reservation;

-- Demo accounts. Passwords are listed in README.md (bcrypt hashes below).
INSERT INTO users (email, password_hash, full_name, role) VALUES
 ('admin@demo.airline',    '$2b$10$Gv/kStJ6uVymB1QqeO9hKu72caC0LUa5oALu0cM4QAwXcwAofZgya', 'Demo Administrator', 'ADMIN'),
 ('customer@demo.airline', '$2b$10$gnQbVxkU.xUye56qktrmy.h07g/G2xcP4qQjUkDg/WQ9QkfIT2j32', 'Demo Customer',      'CUSTOMER');

INSERT INTO airports (iata_code, name, city, country) VALUES
 ('ATL','Hartsfield-Jackson Atlanta International','Atlanta','United States'),
 ('ABY','Southwest Georgia Regional','Albany','United States'),
 ('MIA','Miami International','Miami','United States'),
 ('JFK','John F. Kennedy International','New York','United States'),
 ('LAX','Los Angeles International','Los Angeles','United States'),
 ('ORD','O''Hare International','Chicago','United States'),
 ('DFW','Dallas/Fort Worth International','Dallas','United States'),
 ('SEA','Seattle-Tacoma International','Seattle','United States'),
 ('BOS','Logan International','Boston','United States');

INSERT INTO aircraft (registration, model, seat_rows, seats_per_row, business_rows) VALUES
 ('N101DM','Narrowbody demo layout (60 seats)',10,6,2),
 ('N202DM','Regional jet demo layout (32 seats)', 8,4,1),
 ('N303DM','Large narrowbody demo layout (72 seats)',12,6,3);

-- Generate every seat of every aircraft: rows 1..seat_rows, letters A..seats_per_row.
INSERT INTO seats (aircraft_id, seat_row, seat_letter, seat_class)
SELECT a.aircraft_id, r.n, l.c, IF(r.n <= a.business_rows, 'BUSINESS', 'ECONOMY')
FROM aircraft a
JOIN (SELECT 1 n UNION ALL SELECT 2 UNION ALL SELECT 3 UNION ALL SELECT 4 UNION ALL SELECT 5
      UNION ALL SELECT 6 UNION ALL SELECT 7 UNION ALL SELECT 8 UNION ALL SELECT 9 UNION ALL SELECT 10
      UNION ALL SELECT 11 UNION ALL SELECT 12 UNION ALL SELECT 13 UNION ALL SELECT 14 UNION ALL SELECT 15
      UNION ALL SELECT 16 UNION ALL SELECT 17 UNION ALL SELECT 18 UNION ALL SELECT 19 UNION ALL SELECT 20) r
  ON r.n <= a.seat_rows
JOIN (SELECT 'A' c UNION ALL SELECT 'B' UNION ALL SELECT 'C' UNION ALL SELECT 'D'
      UNION ALL SELECT 'E' UNION ALL SELECT 'F') l
  ON ASCII(l.c) - 64 <= a.seats_per_row;

-- Reusable flight definitions (time of day, duration, default fares).
INSERT INTO flights (flight_number, origin_airport_id, destination_airport_id, scheduled_departure, duration_minutes, base_economy_fare, base_business_fare)
SELECT v.fn, o.airport_id, d.airport_id, v.dep, v.mins, v.eco, v.biz
FROM (
  SELECT 'AR101' fn,'ATL' oc,'MIA' dc,'08:30:00' dep,120 mins,129.00 eco,349.00 biz UNION ALL
  SELECT 'AR102','MIA','ATL','11:00:00',120,129.00,349.00 UNION ALL
  SELECT 'AR201','ATL','JFK','07:15:00',135,159.00,429.00 UNION ALL
  SELECT 'AR202','JFK','ATL','10:00:00',140,159.00,429.00 UNION ALL
  SELECT 'AR301','ATL','LAX','09:00:00',285,249.00,689.00 UNION ALL
  SELECT 'AR302','LAX','ATL','13:30:00',255,249.00,689.00 UNION ALL
  SELECT 'AR401','ATL','ORD','14:20:00',125,139.00,389.00 UNION ALL
  SELECT 'AR402','ORD','ATL','17:45:00',120,139.00,389.00 UNION ALL
  SELECT 'AR501','ABY','ATL','06:45:00', 55, 89.00,229.00 UNION ALL
  SELECT 'AR502','ATL','ABY','19:10:00', 55, 89.00,229.00 UNION ALL
  SELECT 'AR601','DFW','SEA','12:00:00',235,219.00,599.00 UNION ALL
  SELECT 'AR602','SEA','DFW','16:20:00',215,219.00,599.00 UNION ALL
  SELECT 'AR701','BOS','ATL','15:10:00',170,149.00,409.00 UNION ALL
  SELECT 'AR702','ATL','BOS','18:05:00',165,149.00,409.00
) v
JOIN airports o ON o.iata_code = v.oc
JOIN airports d ON d.iata_code = v.dc;

-- Dated departures: the next 40 days for every flight definition.
-- Economy fare rises $10 (business $20) in a 4-day cycle so fare totals vary by date.
INSERT INTO flight_instances (flight_id, aircraft_id, departure_at, arrival_at, economy_fare, business_fare)
SELECT f.flight_id,
       (SELECT aircraft_id FROM aircraft WHERE registration =
          CASE WHEN f.flight_number LIKE 'AR5%' THEN 'N202DM'
               WHEN f.flight_number LIKE 'AR3%' OR f.flight_number LIKE 'AR6%' THEN 'N303DM'
               ELSE 'N101DM' END),
       TIMESTAMP(DATE_ADD(CURDATE(), INTERVAL d.n DAY), f.scheduled_departure),
       DATE_ADD(TIMESTAMP(DATE_ADD(CURDATE(), INTERVAL d.n DAY), f.scheduled_departure), INTERVAL f.duration_minutes MINUTE),
       f.base_economy_fare  + (d.n MOD 4) * 10,
       f.base_business_fare + (d.n MOD 4) * 20
FROM flights f
JOIN (SELECT a.n * 10 + b.n + 1 AS n
      FROM (SELECT 0 n UNION ALL SELECT 1 UNION ALL SELECT 2 UNION ALL SELECT 3 UNION ALL SELECT 4
            UNION ALL SELECT 5 UNION ALL SELECT 6 UNION ALL SELECT 7 UNION ALL SELECT 8 UNION ALL SELECT 9) b
      CROSS JOIN (SELECT 0 n UNION ALL SELECT 1 UNION ALL SELECT 2 UNION ALL SELECT 3) a) d;

-- Promo codes for the discount program (eligibility = active flag, expiry date, minimum fare subtotal).
INSERT INTO promo_codes (code, description, discount_type, discount_value, min_subtotal, expires_on, is_active) VALUES
 ('WELCOME10', '10% off any booking',                    'PERCENT', 10.00,   0.00, '2027-12-31', 1),
 ('SAVE50',    '$50 off bookings of $300 or more',        'FIXED',   50.00, 300.00, '2027-12-31', 1),
 ('FAMILY12',  '12% off bookings of $400 or more',        'PERCENT', 12.00, 400.00, '2027-12-31', 1),
 ('EXPIRED20', '20% off (expired demo code)',             'PERCENT', 20.00,   0.00, '2026-01-31', 1),
 ('RETIRED15', '15% off (deactivated demo code)',         'PERCENT', 15.00,   0.00, '2027-12-31', 0);
