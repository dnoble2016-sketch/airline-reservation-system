(async () => {
  if (!await ADM.guard()) return;
  ADM.highlight();
  const $ = (id) => document.getElementById(id);
  const msg = $('msg');
  let confirming = null;

  const query = () => {
    const q = new URLSearchParams();
    [['reference', 'r-ref'], ['email', 'r-email'], ['flight', 'r-flight'], ['status', 'r-status']].forEach(([k, id]) => { if ($(id).value.trim()) q.set(k, $(id).value.trim()); });
    return q;
  };

  async function load(notice) {
    const box = $('list');
    try {
      const { reservations } = await AR.api('/admin/reservations?' + query());
      box.innerHTML = (notice ? `<div class="notice ok" role="status" data-flash>${AR.esc(notice)}</div>` : '') + (reservations.length ? `<div class="card table-wrap"><table>
        <thead><tr><th>Reference</th><th>Customer</th><th>Flight</th><th>Departure</th><th class="num">Pax</th><th class="num">Total</th><th>Status</th><th><span class="sr-only">Actions</span></th></tr></thead><tbody>
        ${reservations.map((r) => `<tr><td><strong>${AR.esc(r.reference)}</strong></td><td>${AR.esc(r.customerName)}<br><span class="meta">${AR.esc(r.customerEmail)}</span></td>
          <td>${AR.esc(r.flightNumber)}<br><span class="meta">${AR.esc(r.originCode)} to ${AR.esc(r.destinationCode)}</span></td>
          <td>${AR.dateLong(r.departureAt)}<br><span class="meta">${AR.time12(r.departureAt)}</span></td><td class="num">${r.passengerCount}</td><td class="num">${AR.money(r.totalFare)}</td><td>${ADM.badge(r.status)}</td>
          <td><div class="row-actions"><button type="button" class="btn ghost small" data-view="${AR.esc(r.reference)}">View</button>${r.status === 'CONFIRMED' && r.upcoming
            ? (confirming === r.reference
              ? `<span>Cancel and refund?</span><button type="button" class="btn danger small" data-yes="${AR.esc(r.reference)}">Yes, cancel</button><button type="button" class="btn ghost small" data-no>Keep</button>`
              : `<button type="button" class="btn ghost small" data-cancel="${AR.esc(r.reference)}">Cancel</button>`) : ''}</div></td></tr>`).join('')}
        </tbody></table></div>${reservations.length === 50 ? '<p class="hint">Showing the 50 most recent matches. Narrow the search to see others.</p>' : ''}`
        : '<div class="empty"><strong>No reservations match.</strong><br>Change the search and try again.</div>');
      box.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => view(b.dataset.view)));
      box.querySelectorAll('[data-cancel]').forEach((b) => b.addEventListener('click', () => { confirming = b.dataset.cancel; load(); }));
      box.querySelectorAll('[data-no]').forEach((b) => b.addEventListener('click', () => { confirming = null; load(); }));
      box.querySelectorAll('[data-yes]').forEach((b) => b.addEventListener('click', async () => {
        const ref = b.dataset.yes;
        try { await AR.api(`/admin/reservations/${encodeURIComponent(ref)}/cancel`, { method: 'POST' }); confirming = null; $('detail').innerHTML = ''; await load(`Reservation ${ref} was cancelled and refunded (simulated).`); }
        catch (e) { confirming = null; await load(); AR.showMessage(msg, e.message); }
      }));
    } catch (e) { box.innerHTML = ''; AR.showMessage(msg, e.message); }
  }

  async function view(ref) {
    try {
      const { booking: b } = await AR.api(`/admin/reservations/${encodeURIComponent(ref)}`);
      $('detail').innerHTML = `<section class="card" aria-label="Reservation ${AR.esc(b.reference)}">
        <h2 style="margin-top:0">${AR.esc(b.reference)} ${ADM.badge(b.status)}</h2>
        <p>${AR.esc(b.customer.name)} (${AR.esc(b.customer.email)}) &middot; ${AR.esc(b.flight.flightNumber)} ${AR.esc(b.flight.origin.code)} to ${AR.esc(b.flight.destination.code)} &middot; ${AR.dateLong(b.flight.departureAt)} ${AR.time12(b.flight.departureAt)}</p>
        <div class="table-wrap"><table><thead><tr><th>Passenger</th><th>Date of birth</th><th>Seat</th><th>Class</th><th class="num">Fare</th></tr></thead><tbody>
        ${b.passengers.map((p) => `<tr><td>${AR.esc(p.firstName)} ${AR.esc(p.lastName)}</td><td>${AR.esc(p.dateOfBirth)}</td><td>${AR.esc(p.seatNumber)}${p.seatStatus === 'CANCELLED' ? ' (released)' : ''}</td><td>${AR.esc(p.seatClass.toLowerCase())}</td><td class="num">${AR.money(p.fare)}</td></tr>`).join('')}
        </tbody><tfoot>${b.discountAmount > 0 ? `<tr><td colspan="4">Promo ${AR.esc(b.promoCode)}</td><td class="num">-${AR.money(b.discountAmount)}</td></tr>` : ''}<tr><td colspan="4">Total fare</td><td class="num">${AR.money(b.totalFare)}</td></tr></tfoot></table></div>
        <p class="meta">Payment: simulated card ending ${AR.esc(b.payment.cardLast4)} ${ADM.badge(b.payment.status)}</p></section>`;
      $('detail').scrollIntoView({ block: 'nearest' });
    } catch (e) { AR.showMessage(msg, e.message); }
  }

  $('filter-form').addEventListener('submit', (ev) => { ev.preventDefault(); load(); });
  load();
})();
