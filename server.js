require('dotenv').config({ quiet: true });
const path = require('path');
const express = require('express');
const session = require('express-session');
const helmet = require('helmet');
const { requireJson } = require('./middleware/security');

const app = express();
app.disable('x-powered-by');

// Security headers. The default Content-Security-Policy allows only same-origin scripts and styles.
// 'upgrade-insecure-requests' is switched off so the app also works over plain http://localhost.
const csp = helmet.contentSecurityPolicy.getDefaultDirectives();
delete csp['upgrade-insecure-requests'];
app.use(helmet({ contentSecurityPolicy: { directives: csp } }));

if (process.env.TRUST_PROXY === 'true') app.set('trust proxy', 1);
app.use(express.json({ limit: '50kb' }));
app.use(session({
  name: 'ars.sid',
  secret: process.env.SESSION_SECRET || 'dev-only-secret',
  resave: false,
  saveUninitialized: false,
  rolling: true,
  cookie: {
    httpOnly: true,                                   // not readable from page scripts
    sameSite: 'lax',                                  // not sent on cross-site POSTs
    secure: process.env.COOKIE_SECURE === 'true',     // set true when served over HTTPS
    maxAge: 2 * 60 * 60 * 1000,                       // 2 hours of inactivity
  },
}));
app.use('/api', requireJson);
app.use(express.static(path.join(__dirname, 'public')));

app.use('/api/auth', require('./routes/auth'));
app.use('/api/bookings', require('./routes/bookings'));
app.use('/api/promos', require('./routes/promos'));
app.use('/api/admin', require('./routes/admin'));
app.use('/api', require('./routes/flights'));

app.use('/api', (req, res) => res.status(404).json({ error: 'Not found.' }));

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'The request body is not valid JSON.' });
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'The request is too large.' });
  if (err.status && err.status < 500) return res.status(err.status).json({ error: err.message, details: err.details });
  console.error(err);
  return res.status(500).json({ error: 'Something went wrong on the server. Please try again.' });
});

if (require.main === module) {
  const port = Number(process.env.PORT || 3000);
  app.listen(port, () => console.log(`Airline Reservation System running at http://localhost:${port}`));
}
module.exports = app;
