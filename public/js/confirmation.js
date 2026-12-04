(async () => {
  const user = await AR.requireLogin();
  if (!user) return;
  const ref = AR.param('ref');
  const box = document.getElementById('confirmation');
  const msg = document.getElementById('msg');
  if (!ref) { box.innerHTML = '<div class="empty">No booking reference given. <a href="index.html">Search flights</a></div>'; return; }
  try {
    const { booking: b } = await AR.api('/bookings/' + encodeURIComponent(ref));
    const f = b.flight;
    document.getElementById('title').textContent = b.status === 'CANCELLED' ? 'Booking cancelled' : 'Booking confirmed';
    document.title = `Booking ${b.reference} - Airline Reservation System`;
    box.innerHTML = `
      <section class="pass" aria-label="Itinerary">
        <div class="main">
          <p class="meta">Flight ${AR.esc(f.flightNumber)} &middot; one flight, no connections</p>
          <div class="cities"><div>${AR.esc(f.origin.code)}<small>${AR.esc(f.origin.city)}</small></div><span class="arrow" aria-hidden="true">&rarr;</span><div>${AR.esc(f.destination.code)}<small>${AR.esc(f.destination.city)}</small></div></div>
          <dl class="kv">
            <div><dt>Departs</dt><dd>${AR.dateLong(f.departureAt)}<br>${AR.time12(f.departureAt)}</dd></div>
            <div><dt>Arrives</dt><dd>${AR.dateLong(f.arrivalAt)}<br>${AR.time12(f.arrivalAt)}</dd></div>
            <div><dt>Booked by</dt><dd>${AR.esc(b.customer.name)}</dd></div>
          </dl>
        </div>
        <div class="stub">
          <div class="kv"><div><dt>Booking reference</dt><dd class="code">${AR.esc(b.reference)}</dd></div>
          <div><dt>Status</dt><dd><span class="badge ${b.status.toLowerCase()}" style="background:#fff">${AR.esc(b.status)}</span></dd></div></div>
        </div>
      </section>
      <h2>Passengers</h2>
      <div class="card table-wrap"><table>
        <thead><tr><th>Name</th><th>Date of birth</th><th>Seat</th><th>Class</th><th class="num">Fare</th></tr></thead>
        <tbody>${b.passengers.map((p) => `<tr><td>${AR.esc(p.firstName)} ${AR.esc(p.lastName)}</td><td>${AR.esc(p.dateOfBirth)}</td><td>${AR.esc(p.seatNumber)}${p.seatStatus === 'CANCELLED' ? ' (released)' : ''}</td><td>${AR.esc(p.seatClass.toLowerCase())}</td><td class="num">${AR.money(p.fare)}</td></tr>`).join('')}</tbody>
        <tfoot><tr><td colspan="4">Total fare</td><td class="num">${AR.money(b.totalFare)}</td></tr></tfoot>
      </table></div>
      <p class="meta">Payment: simulated card ending ${AR.esc(b.payment.cardLast4)} &middot; <span class="badge ${b.payment.status.toLowerCase()}">${AR.esc(b.payment.status)}</span></p>
      <div class="actions"><a class="btn primary" href="index.html">Search more flights</a></div>`;
  } catch (e) {
    box.innerHTML = '';
    AR.showMessage(msg, e.status === 404 ? 'We could not find a booking with that reference on your account.' : e.message);
  }
})();
