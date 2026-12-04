(() => {
  AR.loadUser();
  const msg = document.getElementById('msg');
  document.getElementById('login-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const email = document.getElementById('email').value.trim();
    const password = document.getElementById('password').value;
    if (!email || !password) { AR.showMessage(msg, 'Enter your email and password.'); return; }
    try {
      await AR.api('/auth/login', { method: 'POST', body: { email, password } });
      location.href = AR.safeNext(AR.param('next'));
    } catch (e) { AR.showMessage(msg, e.message); }
  });
})();
