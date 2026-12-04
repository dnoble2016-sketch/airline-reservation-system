// MySQL connection pool and a small transaction helper.
require('dotenv').config({ quiet: true });
const mysql = require('mysql2/promise');

const pool = mysql.createPool({
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'airline_reservation',
  waitForConnections: true,
  connectionLimit: 10,
  dateStrings: true,      // return DATE/DATETIME as 'YYYY-MM-DD HH:MM:SS' strings (no timezone shifts)
  decimalNumbers: true,   // return DECIMAL columns as numbers
});

// Runs fn(connection) inside one transaction. Any thrown error rolls everything back.
async function withTransaction(fn) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const result = await fn(conn);
    await conn.commit();
    return result;
  } catch (err) {
    try { await conn.rollback(); } catch (_) { /* connection already gone */ }
    throw err;
  } finally {
    conn.release();
  }
}

module.exports = pool;
module.exports.withTransaction = withTransaction;
