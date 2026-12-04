(() => {
  AR.loadUser();
  const msg = document.getElementById('msg');
  document.getElementById('register-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const fullName = document.getElementById('fullName').value.trim();
    const email = document.getElementById('email').value.trim();
    const password = document.getElementById('password').value;
    if (!fullName || !email || password.length < 6) {
      AR.showMessage(msg, 'Enter your name, a valid email and a password of at least 6 characters.');
      return;
    }
    try {
      await AR.api('/auth/register', { method: 'POST', body: { fullName, email, password } });
      location.href = AR.safeNext(AR.param('next'));
    } catch (e) { AR.showMessage(msg, e.message); }
  });
})();
