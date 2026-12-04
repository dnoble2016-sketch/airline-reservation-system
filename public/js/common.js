// Shared helpers: API calls, header/auth state, formatting.
const AR = (() => {
  async function api(path, options = {}) {
    const init = { credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, method: options.method || 'GET' };
    if (options.body !== undefined) init.body = JSON.stringify(options.body);
    else if (init.method !== 'GET') init.body = '{}';
    let res;
    try { res = await fetch('/api' + path, init); }
    catch (e) { const err = new Error('Cannot reach the server. Check your connection and try again.'); err.status = 0; throw err; }
    let data = null;
    try { data = await res.json(); } catch (e) { /* non-JSON body */ }
    if (!res.ok) {
      const err = new Error((data && data.error) || 'Something went wrong. Please try again.');
      err.status = res.status; err.details = data && data.details;
      throw err;
    }
    return data;
  }

  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const money = (n) => Number(n).toLocaleString('en-US', { style: 'currency', currency: 'USD' });
  const parts = (s) => { const [d, t = '00:00:00'] = String(s).split(' '); return { d, t: t.slice(0, 5) }; };
  const time12 = (s) => { const { t } = parts(s); const [h, m] = t.split(':').map(Number); return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };
  const dateLong = (s) => new Date(parts(s).d + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
  const duration = (m) => `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`;
  const param = (name) => new URLSearchParams(location.search).get(name);
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const safeNext = (n) => (n && /^[a-z0-9-]+\.html(\?[\w=&%-]*)?$/i.test(n) ? n : 'index.html');

  function showMessage(el, text, kind = 'error') {
    // A new error replaces any success notice left over from an earlier action, so the two never show together.
    if (text && kind === 'error') document.querySelectorAll('[data-flash]').forEach((n) => n.remove());
    el.hidden = !text;
    el.className = 'notice ' + kind;
    el.textContent = text || '';
  }

  let currentUser = null;
  async function loadUser() {
    try { currentUser = (await api('/auth/me')).user; } catch (e) { currentUser = null; }
    document.querySelectorAll('[data-show]').forEach((el) => {
      const need = el.dataset.show;
      el.hidden = !((need === 'guest' && !currentUser) || (need === 'user' && currentUser) || (need === 'admin' && currentUser && currentUser.role === 'ADMIN'));
    });
    const who = document.getElementById('who');
    if (who && currentUser) who.textContent = currentUser.fullName;
    const here = location.pathname.split('/').pop() || 'index.html';
    document.querySelectorAll('.site-header nav a').forEach((a) => { if (a.getAttribute('href') === here) a.setAttribute('aria-current', 'page'); });
    return currentUser;
  }

  // Redirects to sign-in when the page needs a session (optionally an admin one).
  async function requireLogin(role) {
    const user = await loadUser();
    if (!user) { location.replace('login.html?next=' + encodeURIComponent(location.pathname.split('/').pop() + location.search)); return null; }
    if (role === 'ADMIN' && user.role !== 'ADMIN') { location.replace('index.html'); return null; }
    return user;
  }

  document.addEventListener('DOMContentLoaded', () => {
    const out = document.getElementById('signout');
    if (out) out.addEventListener('click', async () => { try { await api('/auth/logout', { method: 'POST' }); } finally { location.href = 'index.html'; } });
  });

  return { api, esc, money, time12, dateLong, duration, param, today, safeNext, showMessage, loadUser, requireLogin, parts };
})();
