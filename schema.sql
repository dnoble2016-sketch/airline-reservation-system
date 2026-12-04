-- Airline Reservation System - schema (PRODUCTION)
-- Works on MySQL 8.0+ and MariaDB 10.5+. Run with:  npm run db:reset
CREATE DATABASE IF NOT EXISTS airline_reservation
  DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE airline_reservation;

CREATE TABLE users (
  user_id       INT UNSIGNED NOT NULL AUTO_INCREMENT,
  email         VARCHAR(255) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  full_name     VARCHAR(120) NOT NULL,
  role          ENUM('CUSTOMER','ADMIN') NOT NULL DEFAULT 'CUSTOMER',
  created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id),
  UNIQUE KEY uq_users_email (email)
) ENGINE=InnoDB;

CREATE TABLE airports (
  airport_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  iata_code  CHAR(3) NOT NULL,
  name       VARCHAR(120) NOT NULL,
  city       VARCHAR(80)  NOT NULL,
  country    VARCHAR(60)  NOT NULL DEFAULT 'United States',
  PRIMARY KEY (airport_id),
  UNIQUE KEY uq_airports_iata (iata_code)
) ENGINE=InnoDB;

CREATE TABLE aircraft (
  aircraft_id   INT UNSIGNED NOT NULL AUTO_INCREMENT,
  registration  VARCHAR(12) NOT NULL,
  model         VARCHAR(60) NOT NULL,
  seat_rows     TINYINT UNSIGNED NOT NULL,
  seats_per_row TINYINT UNSIGNED NOT NULL,
  business_rows TINYINT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (aircraft_id),
  UNIQUE KEY uq_aircraft_registration (registration),
  CONSTRAINT ck_aircraft_layout CHECK (seat_rows BETWEEN 1 AND 60
    AND seats_per_row BETWEEN 2 AND 6 AND business_rows <= seat_rows)
) ENGINE=InnoDB;

CREATE TABLE seats (
  seat_id     INT UNSIGNED NOT NULL AUTO_INCREMENT,
  aircraft_id INT UNSIGNED NOT NULL,
  seat_row    TINYINT UNSIGNED NOT NULL,
  seat_letter CHAR(1) NOT NULL,
  seat_class  ENUM('ECONOMY','BUSINESS') NOT NULL DEFAULT 'ECONOMY',
  PRIMARY KEY (seat_id),
  UNIQUE KEY uq_seats_position (aircraft_id, seat_row, seat_letter),
  CONSTRAINT fk_seats_aircraft FOREIGN KEY (aircraft_id)
    REFERENCES aircraft (aircraft_id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE flights (
  flight_id              INT UNSIGNED NOT NULL AUTO_INCREMENT,
  flight_number          VARCHAR(8) NOT NULL,
  origin_airport_id      INT UNSIGNED NOT NULL,
  destination_airport_id INT UNSIGNED NOT NULL,
  scheduled_departure    TIME NOT NULL,
  duration_minutes       SMALLINT UNSIGNED NOT NULL,
  base_economy_fare      DECIMAL(10,2) NOT NULL,
  base_business_fare     DECIMAL(10,2) NOT NULL,
  PRIMARY KEY (flight_id),
  UNIQUE KEY uq_flights_number (flight_number),
  KEY ix_flights_route (origin_airport_id, destination_airport_id),
  CONSTRAINT fk_flights_origin FOREIGN KEY (origin_airport_id) REFERENCES airports (airport_id),
  CONSTRAINT fk_flights_destination FOREIGN KEY (destination_airport_id) REFERENCES airports (airport_id),
  CONSTRAINT ck_flights_route CHECK (origin_airport_id <> destination_airport_id),
  CONSTRAINT ck_flights_duration CHECK (duration_minutes > 0),
  CONSTRAINT ck_flights_fares CHECK (base_economy_fare >= 0 AND base_business_fare >= 0)
) ENGINE=InnoDB;

CREATE TABLE flight_instances (
  instance_id   INT UNSIGNED NOT NULL AUTO_INCREMENT,
  flight_id     INT UNSIGNED NOT NULL,
  aircraft_id   INT UNSIGNED NOT NULL,
  departure_at  DATETIME NOT NULL,
  arrival_at    DATETIME NOT NULL,
  economy_fare  DECIMAL(10,2) NOT NULL,
  business_fare DECIMAL(10,2) NOT NULL,
  status        ENUM('SCHEDULED','CANCELLED','DEPARTED') NOT NULL DEFAULT 'SCHEDULED',
  PRIMARY KEY (instance_id),
  UNIQUE KEY uq_instance_departure (flight_id, departure_at),
  KEY ix_instance_departure (departure_at),
  KEY ix_instance_aircraft (aircraft_id),
  CONSTRAINT fk_instance_flight FOREIGN KEY (flight_id) REFERENCES flights (flight_id),
  CONSTRAINT fk_instance_aircraft FOREIGN KEY (aircraft_id) REFERENCES aircraft (aircraft_id),
  CONSTRAINT ck_instance_times CHECK (arrival_at > departure_at),
  CONSTRAINT ck_instance_fares CHECK (economy_fare >= 0 AND business_fare >= 0)
) ENGINE=InnoDB;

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

CREATE TABLE bookings (
  booking_id        INT UNSIGNED NOT NULL AUTO_INCREMENT,
  booking_reference CHAR(8) NOT NULL,
  user_id           INT UNSIGNED NOT NULL,
  instance_id       INT UNSIGNED NOT NULL,
  status            ENUM('CONFIRMED','CANCELLED') NOT NULL DEFAULT 'CONFIRMED',
  subtotal          DECIMAL(10,2) NOT NULL,
  discount_amount   DECIMAL(10,2) NOT NULL DEFAULT 0,
  promo_id          INT UNSIGNED NULL,
  total_fare        DECIMAL(10,2) NOT NULL,
  created_at        TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  cancelled_at      TIMESTAMP NULL DEFAULT NULL,
  PRIMARY KEY (booking_id),
  UNIQUE KEY uq_bookings_reference (booking_reference),
  KEY ix_bookings_user (user_id, created_at),
  KEY ix_bookings_instance (instance_id),
  KEY ix_bookings_promo (promo_id),
  CONSTRAINT fk_bookings_promo FOREIGN KEY (promo_id) REFERENCES promo_codes (promo_id),
  CONSTRAINT fk_bookings_user FOREIGN KEY (user_id) REFERENCES users (user_id),
  CONSTRAINT fk_bookings_instance FOREIGN KEY (instance_id) REFERENCES flight_instances (instance_id),
  CONSTRAINT ck_bookings_total CHECK (subtotal >= 0 AND discount_amount >= 0 AND discount_amount <= subtotal AND total_fare = subtotal - discount_amount)
) ENGINE=InnoDB;

CREATE TABLE passengers (
  passenger_id  INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id       INT UNSIGNED NOT NULL,
  first_name    VARCHAR(60) NOT NULL,
  last_name     VARCHAR(60) NOT NULL,
  date_of_birth DATE NOT NULL,
  PRIMARY KEY (passenger_id),
  UNIQUE KEY uq_passengers_person (user_id, first_name, last_name, date_of_birth),
  CONSTRAINT fk_passengers_user FOREIGN KEY (user_id) REFERENCES users (user_id)
) ENGINE=InnoDB;

CREATE TABLE booking_passengers (
  booking_passenger_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  booking_id           INT UNSIGNED NOT NULL,
  passenger_id         INT UNSIGNED NOT NULL,
  fare_amount          DECIMAL(10,2) NOT NULL,
  PRIMARY KEY (booking_passenger_id),
  UNIQUE KEY uq_booking_passenger (booking_id, passenger_id),
  KEY ix_bp_passenger (passenger_id),
  CONSTRAINT fk_bp_booking FOREIGN KEY (booking_id) REFERENCES bookings (booking_id),
  CONSTRAINT fk_bp_passenger FOREIGN KEY (passenger_id) REFERENCES passengers (passenger_id),
  CONSTRAINT ck_bp_fare CHECK (fare_amount >= 0)
) ENGINE=InnoDB;

CREATE TABLE seat_assignments (
  assignment_id        INT UNSIGNED NOT NULL AUTO_INCREMENT,
  booking_passenger_id INT UNSIGNED NOT NULL,
  instance_id          INT UNSIGNED NOT NULL,
  seat_id              INT UNSIGNED NOT NULL,
  status               ENUM('ACTIVE','CANCELLED') NOT NULL DEFAULT 'ACTIVE',
  -- seat_id while the assignment is ACTIVE, NULL once cancelled. NULLs do not collide in a UNIQUE index,
  -- so (instance_id, active_seat_key) allows at most one ACTIVE allocation of a seat per departure.
  active_seat_key      INT UNSIGNED GENERATED ALWAYS AS (IF(status = 'ACTIVE', seat_id, NULL)) STORED,
  PRIMARY KEY (assignment_id),
  UNIQUE KEY uq_assignment_ticket (booking_passenger_id),
  UNIQUE KEY uq_active_seat (instance_id, active_seat_key),
  KEY ix_assignment_seat (instance_id, seat_id, status),
  KEY ix_assignment_seat_id (seat_id),
  CONSTRAINT fk_sa_bp FOREIGN KEY (booking_passenger_id) REFERENCES booking_passengers (booking_passenger_id),
  CONSTRAINT fk_sa_instance FOREIGN KEY (instance_id) REFERENCES flight_instances (instance_id),
  CONSTRAINT fk_sa_seat FOREIGN KEY (seat_id) REFERENCES seats (seat_id)
) ENGINE=InnoDB;

CREATE TABLE payments (
  payment_id  INT UNSIGNED NOT NULL AUTO_INCREMENT,
  booking_id  INT UNSIGNED NOT NULL,
  amount      DECIMAL(10,2) NOT NULL,
  method      ENUM('SIMULATED_CARD') NOT NULL DEFAULT 'SIMULATED_CARD',
  card_last4  CHAR(4) NOT NULL,
  status      ENUM('PAID','REFUNDED') NOT NULL DEFAULT 'PAID',
  paid_at     TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  refunded_at TIMESTAMP NULL DEFAULT NULL,
  PRIMARY KEY (payment_id),
  UNIQUE KEY uq_payments_booking (booking_id),
  CONSTRAINT fk_payments_booking FOREIGN KEY (booking_id) REFERENCES bookings (booking_id),
  CONSTRAINT ck_payments_amount CHECK (amount >= 0)
) ENGINE=InnoDB;

CREATE TABLE audit_log (
  audit_id      INT UNSIGNED NOT NULL AUTO_INCREMENT,
  admin_user_id INT UNSIGNED NOT NULL,
  action        VARCHAR(20) NOT NULL,
  entity        VARCHAR(30) NOT NULL,
  entity_id     VARCHAR(30) NULL,
  detail        VARCHAR(255) NULL,
  created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (audit_id),
  KEY ix_audit_created (created_at),
  KEY ix_audit_admin (admin_user_id),
  CONSTRAINT fk_audit_admin FOREIGN KEY (admin_user_id) REFERENCES users (user_id)
) ENGINE=InnoDB;
