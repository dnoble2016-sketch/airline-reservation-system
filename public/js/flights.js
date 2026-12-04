(async () => {
  AR.loadUser();
  const q = { origin: AR.param('origin'), destination: AR.param('destination'), date: AR.param('date'), passengers: AR.param('passengers') || '1' };
  const results = document.getElementById('results');
  const msg = document.getElementById('msg');
  if (!q.origin || !q.destination || !q.date) {
    results.innerHTML = '<div class="empty">No search yet. <a href="index.html">Start a flight search</a>.</div>';
    document.getElementById('summary').textContent = '';
    return;
  }
  document.getElementById('summary').textContent = `${q.origin} to ${q.destination} on ${AR.dateLong(q.date + ' 12:00:00')} for ${q.passengers} passenger${q.passengers === '1' ? '' : 's'}`;
  try {
    const { flights } = await AR.api('/flights/search?' + new URLSearchParams(q));
    if (!flights.length) {
      results.innerHTML = '<div class="empty"><strong>No flights match this search.</strong><br>Try another date, or fewer passengers. <a href="index.html">Change search</a></div>';
      return;
    }
    results.innerHTML = flights.map((f) => `
      <article class="board-row" aria-label="Flight ${AR.esc(f.flightNumber)}">
        <div><div class="times">${AR.time12(f.departureAt)}</div><div class="meta">arrives ${AR.time12(f.arrivalAt)}</div></div>
        <div><div class="route">${AR.esc(f.originCode)} to ${AR.esc(f.destinationCode)}</div>
          <div class="meta">${AR.esc(f.originCity)} to ${AR.esc(f.destinationCity)} &middot; ${AR.esc(f.flightNumber)} &middot; ${AR.duration(f.durationMinutes)}</div></div>
        <div class="fares"><div>Economy <strong>${AR.money(f.economyFare)}</strong></div><div>Business <strong>${AR.money(f.businessFare)}</strong></div>
          <div class="meta">${f.seatsAvailable} seat${f.seatsAvailable === 1 ? '' : 's'} left</div></div>
        <a class="btn primary" href="flight-details.html?id=${f.instanceId}&passengers=${encodeURIComponent(q.passengers)}">View details</a>
      </article>`).join('');
  } catch (e) {
    results.innerHTML = '';
    AR.showMessage(msg, e.message);
  }
})();
