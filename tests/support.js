// Test support: isolated database, an HTTP client with a cookie jar, and data helpers.
process.env.DB_NAME = 'airline_reservation_test';
process.env.AUTH_RATE_LIMIT = '1000';
process.env.SESSION_SECRET = 'test-secret';

const { execFileSync } = require('node:child_process');
const path = require('node:path');
const root = path.join(__dirname, '..');

function resetDatabase() {
  execFileSync('node', ['scripts/setup-db.js', '--reset'], { cwd: root, env: process.env, stdio: 'pipe' });
}

class Client {
  constructor(base) { this.base = base; this.cookie = ''; }
  async req(method, url, body, headers = {}) {
    const res = await fetch(this.base + url, {
      method,
      headers: { 'Content-Type': 'application/json', ...(this.cookie ? { Cookie: this.cookie } : {}), ...headers },
      body: body === undefined ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)),
    });
    const set = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
    if (set.length) this.cookie = set.map((c) => c.split(';')[0]).join('; ');
    let data = null;
    try { data = await res.json(); } catch (e) { /* no body */ }
    return { status: res.status, body: data, headers: res.headers };
  }
  get(url) { return this.req('GET', url); }
  post(url, body) { return this.req('POST', url, body === undefined ? {} : body); }
  put(url, body) { return this.req('PUT', url, body); }
  del(url) { return this.req('DELETE', url); }
}

let counter = 0;
async function newCustomer(base, tag = 'user') {
  counter += 1;
  const c = new Client(base);
  const email = `${tag}.${Date.now()}.${counter}@example.com`;
  const r = await c.post('/api/auth/register', { fullName: 'Test Person', email, password: 'Passw0rd!x' });
  if (r.status !== 201) throw new Error('register failed ' + JSON.stringify(r.body));
  c.email = email;
  return c;
}
async function adminClient(base) {
  const c = new Client(base);
  const r = await c.post('/api/auth/login', { email: 'admin@demo.airline', password: 'AdminDemo2026!' });
  if (r.status !== 200) throw new Error('admin login failed');
  return c;
}

const PAX = (n, extra = {}) => ({ firstName: 'Alex', lastName: `Tester${String.fromCharCode(65 + n)}`, dateOfBirth: '1990-05-1' + n, ...extra });
const card = '4111 1111 1111 1111';

module.exports = { resetDatabase, Client, newCustomer, adminClient, PAX, card };
