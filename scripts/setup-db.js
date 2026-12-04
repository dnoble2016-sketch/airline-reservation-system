// Creates the database, tables and demo data from schema.sql and seed.sql.
//   npm run db:setup   -> run schema.sql + seed.sql (fails if tables already exist)
//   npm run db:reset   -> drop the database first, then run both files
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');

(async () => {
  const dbName = process.env.DB_NAME || 'airline_reservation';
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    multipleStatements: true,
  });
  try {
    if (process.argv.includes('--reset')) {
      await conn.query(`DROP DATABASE IF EXISTS \`${dbName}\``);
      console.log(`Dropped database ${dbName} (if it existed).`);
    }
    for (const file of ['schema.sql', 'seed.sql']) {
      let sql = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
      // Allow a custom DB_NAME without editing the SQL files.
      sql = sql.replace(/airline_reservation/g, dbName);
      await conn.query(sql);
      console.log(`Ran ${file}`);
    }
    const [[c]] = await conn.query(`SELECT COUNT(*) AS n FROM \`${dbName}\`.flight_instances`);
    console.log(`Done. ${c.n} dated departures are available.`);
  } finally {
    await conn.end();
  }
})().catch((err) => {
  console.error('Database setup failed:', err.message);
  process.exit(1);
});
