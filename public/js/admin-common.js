// Shared by the administrator pages.
const ADM = {
  async guard() { return AR.requireLogin('ADMIN'); },
  highlight() {
    const here = location.pathname.split('/').pop();
    document.querySelectorAll('.subnav a').forEach((a) => { if (a.getAttribute('href') === here) a.setAttribute('aria-current', 'page'); });
  },
  badge: (status) => `<span class="badge ${String(status).toLowerCase()}">${AR.esc(status)}</span>`,
};
