(() => {
  AR.loadUser();
  const msg = document.getElementById('msg');
  document.getElementById('register-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const fullName = document.getElementById('fullName').value.trim();
    const email = document.getElementById('email').value.trim();
    const password = document.getElementById('password').value;
    if (!fullName || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { AR.showMessage(msg, 'Enter your name and a valid email address.'); return; }
    if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) { AR.showMessage(msg, 'Password must be at least 8 characters and include a letter and a number.'); return; }
    try {
      await AR.api('/auth/register', { method: 'POST', body: { fullName, email, password } });
      location.href = AR.safeNext(AR.param('next'));
    } catch (e) { AR.showMessage(msg, e.message); }
  });
})();
