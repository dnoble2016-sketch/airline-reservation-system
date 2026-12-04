(async () => {
  AR.loadUser();
  const id = AR.param('id');
  const passengers = AR.param('passengers') || '1';
  const box = document.getElementById('details');
  const msg = document.getElementById('msg');
  try {
    const { flight: f, seats } = await AR.api('/flights/' + encodeURIComponent(id));
    const free = (cls) => seats.filter((s) => s.seatClass === cls && !s.taken).length;
    const total = (cls) => seats.filter((s) => s.seatClass === cls).length;
    document.getElementById('title').textContent = `${f.flightNumber}: ${f.originCity} to ${f.destinationCity}`;
    const open = f.status === 'SCHEDULED' && f.seatsAvailable >= Number(passengers);
    box.innerHTML = `
      <div class="card">
        <p><span class="badge ${f.status.toLowerCase()}">${AR.esc(f.status)}</span></p>
        <dl class="kv">
          <div><dt>Departs</dt><dd>${AR.esc(f.originName)} (${AR.esc(f.originCode)})<br>${AR.dateLong(f.departureAt)}, ${AR.time12(f.departureAt)}</dd></div>
          <div><dt>Arrives</dt><dd>${AR.esc(f.destinationName)} (${AR.esc(f.destinationCode)})<br>${AR.dateLong(f.arrivalAt)}, ${AR.time12(f.arrivalAt)}</dd></div>
          <div><dt>Duration</dt><dd>${AR.duration(f.durationMinutes)}</dd></div>
          <div><dt>Itinerary</dt><dd>One flight, no connections</dd></div>
        </dl>
      </div>
      <div class="card table-wrap"><table>
        <thead><tr><th>Cabin</th><th class="num">Fare per passenger</th><th class="num">Seats left</th></tr></thead>
        <tbody>
          <tr><td>Economy</td><td class="num">${AR.money(f.economyFare)}</td><td class="num">${free('ECONOMY')} of ${total('ECONOMY')}</td></tr>
          <tr><td>Business</td><td class="num">${AR.money(f.businessFare)}</td><td class="num">${free('BUSINESS')} of ${total('BUSINESS')}</td></tr>
        </tbody></table></div>
      ${open
        ? `<a class="btn primary" href="booking.html?id=${encodeURIComponent(id)}&passengers=${encodeURIComponent(passengers)}">Book for ${passengers} passenger${passengers === '1' ? '' : 's'}</a>`
        : `<div class="notice info">This flight cannot be booked for ${AR.esc(passengers)} passenger(s): it is ${f.status === 'SCHEDULED' ? 'short on seats' : AR.esc(f.status.toLowerCase())}.</div>`}
      <a class="btn ghost" href="index.html" id="back">Back to results</a>`;
    document.getElementById('back').addEventListener('click', (ev) => { if (history.length > 1) { ev.preventDefault(); history.back(); } });
  } catch (e) {
    box.innerHTML = '';
    AR.showMessage(msg, e.status === 404 ? 'That flight could not be found. Search again to see current flights.' : e.message);
  }
})();
