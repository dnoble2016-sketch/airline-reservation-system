(async () => {
  const user = await AR.requireLogin();
  if (!user) return;
  const list = document.getElementById('list');
  const msg = document.getElementById('msg');
  let confirming = null;

  async function load(notice) {
    try {
      const { bookings } = await AR.api('/bookings');
      if (!bookings.length) {
        list.innerHTML = '<div class="empty"><strong>No bookings yet.</strong><br><a href="index.html">Search flights</a> to make your first reservation.</div>';
        return;
      }
      list.innerHTML = (notice ? `<div class="notice ok" role="status" data-flash>${AR.esc(notice)}</div>` : '') + `<div class="card table-wrap"><table>
        <thead><tr><th>Reference</th><th>Flight</th><th>Departure</th><th class="num">Passengers</th><th class="num">Total</th><th>Status</th><th><span class="sr-only">Actions</span></th></tr></thead>
        <tbody>${bookings.map((b) => `<tr>
          <td><a href="confirmation.html?ref=${encodeURIComponent(b.reference)}"><strong>${AR.esc(b.reference)}</strong></a></td>
          <td>${AR.esc(b.flightNumber)}<br><span class="meta">${AR.esc(b.originCode)} to ${AR.esc(b.destinationCode)}</span></td>
          <td>${AR.dateLong(b.departureAt)}<br><span class="meta">${AR.time12(b.departureAt)}</span></td>
          <td class="num">${b.passengerCount}</td><td class="num">${AR.money(b.totalFare)}</td>
          <td><span class="badge ${b.status.toLowerCase()}">${AR.esc(b.status)}</span></td>
          <td>${b.status === 'CONFIRMED' && b.upcoming
            ? (confirming === b.reference
              ? `<div class="row-actions"><span>Cancel ${AR.esc(b.reference)}?</span><button type="button" class="btn danger small" data-yes="${AR.esc(b.reference)}">Yes, cancel</button><button type="button" class="btn ghost small" data-no>Keep</button></div>`
              : `<button type="button" class="btn ghost small" data-cancel="${AR.esc(b.reference)}">Cancel booking</button>`)
            : ''}</td></tr>`).join('')}</tbody></table></div>`;
      list.querySelectorAll('[data-cancel]').forEach((el) => el.addEventListener('click', () => { confirming = el.dataset.cancel; load(); }));
      list.querySelectorAll('[data-no]').forEach((el) => el.addEventListener('click', () => { confirming = null; load(); }));
      list.querySelectorAll('[data-yes]').forEach((el) => el.addEventListener('click', async () => {
        try {
          await AR.api(`/bookings/${encodeURIComponent(el.dataset.yes)}/cancel`, { method: 'POST' });
          const ref = el.dataset.yes; confirming = null; await load(`Booking ${ref} was cancelled and refunded (simulated).`);
        } catch (e) { AR.showMessage(msg, e.message); confirming = null; }
      }));
    } catch (e) { list.innerHTML = ''; AR.showMessage(msg, e.message); }
  }
  document.getElementById('lookup-form').addEventListener('submit', (ev) => {
    ev.preventDefault();
    const ref = document.getElementById('lookup').value.trim().toUpperCase();
    const out = document.getElementById('lookup-msg');
    if (!/^[A-Z0-9]{8}$/.test(ref)) { out.textContent = 'A booking reference has 8 letters and digits, for example Z2D4G7RS.'; return; }
    out.textContent = '';
    location.href = 'confirmation.html?ref=' + encodeURIComponent(ref);
  });
  load();
})();
