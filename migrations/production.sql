-- Upgrade a BETA database to PRODUCTION (adds the administrator audit log).
-- Usage: mysql -u <user> -p airline_reservation < migrations/production.sql
USE airline_reservation;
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
