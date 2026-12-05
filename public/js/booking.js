(async () => {
  const user = await AR.requireLogin();
  if (!user) return;
  const id = AR.param('id');
  const count = Math.min(6, Math.max(1, Number(AR.param('passengers') || 1)));
  const msg = document.getElementById('msg');
  const form = document.getElementById('booking-form');
  const submitMsg = document.getElementById('submit-msg');
  let flight; let seats = []; let active = 0;
  let promo = null; // applied promo details from the server
  const chosen = new Array(count).fill(null); // seatId chosen for each passenger

  const seatById = (sid) => seats.find((s) => s.seatId === sid);
  const fareFor = (s) => (s.seatClass === 'BUSINESS' ? flight.businessFare : flight.economyFare);

  function passengerForms() {
    document.getElementById('passenger-forms').innerHTML = Array.from({ length: count }, (_, i) => `
      <fieldset class="card"><legend><strong>Passenger ${i + 1}</strong></legend>
        <div class="grid three">
          <div class="field"><label for="fn${i}">First name</label><input id="fn${i}" data-i="${i}" data-f="firstName" autocomplete="off" required></div>
          <div class="field"><label for="ln${i}">Last name</label><input id="ln${i}" data-i="${i}" data-f="lastName" autocomplete="off" required></div>
          <div class="field"><label for="dob${i}">Date of birth</label><input id="dob${i}" type="date" data-i="${i}" data-f="dateOfBirth" max="${AR.today()}" required></div>
        </div>
        <div class="field-error" id="err${i}" role="alert"></div>
      </fieldset>`).join('');
    document.querySelectorAll('#passenger-forms input').forEach((el) => el.addEventListener('input', () => { renderChooser(); renderSummary(); }));
  }

  const passengerName = (i) => {
    const fn = document.getElementById('fn' + i).value.trim();
    const ln = document.getElementById('ln' + i).value.trim();
    return fn || ln ? `${fn} ${ln}`.trim() : `Passenger ${i + 1}`;
  };

  function renderChooser() {
    const box = document.getElementById('seat-chooser');
    box.innerHTML = chosen.map((sid, i) => `<button type="button" class="btn ${i === active ? '' : 'ghost'} small" data-i="${i}" aria-pressed="${i === active}">${AR.esc(passengerName(i))}: ${sid ? AR.esc(seatById(sid).seatNumber) : 'no seat yet'}</button>`).join('');
    box.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => { active = Number(b.dataset.i); renderChooser(); }));
    document.getElementById('seat-help').textContent = `Choosing a seat for ${passengerName(active)}. Select a seat on the map; taken seats are disabled.`;
  }

  function renderSeatMap() {
    const perRow = new Set(seats.map((s) => s.seatLetter)).size;
    const split = Math.floor(perRow / 2);
    const rows = new Map();
    seats.forEach((s) => { if (!rows.has(s.seatRow)) rows.set(s.seatRow, []); rows.get(s.seatRow).push(s); });
    const map = document.getElementById('seatmap');
    map.innerHTML = [...rows.entries()].map(([row, list]) => {
      const cells = list.map((s, idx) => {
        const mine = chosen.indexOf(s.seatId);
        const label = `Seat ${s.seatNumber}, ${s.seatClass.toLowerCase()}, ${s.taken ? 'taken' : mine >= 0 ? 'selected for ' + passengerName(mine) : 'available'}`;
        return `${idx === split ? '<span class="aisle"></span>' : ''}<button type="button" class="seat ${s.seatClass === 'BUSINESS' ? 'business' : ''}" data-id="${s.seatId}" aria-pressed="${mine >= 0}" aria-label="${AR.esc(label)}" ${s.taken ? 'disabled' : ''}>${AR.esc(s.seatNumber)}</button>`;
      }).join('');
      return `<div class="seat-row"><span class="rownum">${row}</span>${cells}</div>`;
    }).join('');
    map.querySelectorAll('.seat').forEach((b) => b.addEventListener('click', () => pickSeat(Number(b.dataset.id))));
  }

  function pickSeat(sid) {
    const owner = chosen.indexOf(sid);
    if (owner === active) chosen[active] = null;
    else if (owner === -1) {
      chosen[active] = sid;
      const next = chosen.findIndex((v) => v === null);
      if (next !== -1) active = next;
    } else { active = owner; }
    renderChooser(); renderSeatMap(); renderSummary();
  }

  const subtotalCents = () => chosen.reduce((sum, sid) => sum + (sid ? Math.round(fareFor(seatById(sid)) * 100) : 0), 0);
  const discountFor = (sub) => {
    if (!promo || sub < Math.round(promo.minSubtotal * 100)) return 0;
    const d = promo.discountType === 'PERCENT' ? Math.round((sub * promo.discountValue) / 100) : Math.round(promo.discountValue * 100);
    return Math.min(d, sub);
  };

  function renderSummary() {
    let totalCents = 0;
    document.getElementById('summary-body').innerHTML = chosen.map((sid, i) => {
      const s = sid ? seatById(sid) : null;
      if (s) totalCents += Math.round(fareFor(s) * 100);
      return `<tr><td>${AR.esc(passengerName(i))}</td><td>${s ? AR.esc(s.seatNumber) : 'Not selected'}</td><td>${s ? AR.esc(s.seatClass.toLowerCase()) : '-'}</td><td class="num">${s ? AR.money(fareFor(s)) : '-'}</td></tr>`;
    }).join('');
    const disc = discountFor(totalCents);
    document.getElementById('summary-foot').innerHTML =
      `<tr><td colspan="3">Subtotal</td><td class="num">${AR.money(totalCents / 100)}</td></tr>` +
      (promo ? `<tr><td colspan="3">Promo ${AR.esc(promo.code)}${disc === 0 ? ' (needs a higher subtotal)' : ''}</td><td class="num">-${AR.money(disc / 100)}</td></tr>` : '') +
      `<tr><td colspan="3">Total fare</td><td class="num">${AR.money((totalCents - disc) / 100)}</td></tr>`;
  }

  async function loadFlight() {
    const data = await AR.api('/flights/' + encodeURIComponent(id));
    flight = data.flight; seats = data.seats;
    document.getElementById('flight-line').textContent = `${flight.flightNumber} ${flight.originCode} to ${flight.destinationCode}, ${AR.dateLong(flight.departureAt)} at ${AR.time12(flight.departureAt)}`;
  }

  try {
    await loadFlight();
    if (flight.status !== 'SCHEDULED') throw new Error('This flight is not open for booking.');
    form.hidden = false;
    passengerForms(); renderChooser(); renderSeatMap(); renderSummary();
  } catch (e) {
    AR.showMessage(msg, e.status === 404 ? 'That flight could not be found.' : e.message);
    return;
  }

  document.getElementById('promoCode').addEventListener('input', () => { promo = null; AR.showMessage(document.getElementById('promo-msg'), ''); renderSummary(); });
  document.getElementById('promo-apply').addEventListener('click', async () => {
    const pm = document.getElementById('promo-msg');
    const code = document.getElementById('promoCode').value.trim().toUpperCase();
    promo = null;
    if (!code) { AR.showMessage(pm, 'Enter a promo code first.', 'info'); renderSummary(); return; }
    if (subtotalCents() === 0) { AR.showMessage(pm, 'Select your seats first so the promo code can be checked against your fare.', 'info'); return; }
    try {
      const r = await AR.api('/promos/validate', { method: 'POST', body: { code, subtotal: subtotalCents() / 100 } });
      promo = r.promo;
      AR.showMessage(pm, `${promo.code} applied: ${promo.description}.`, 'ok');
    } catch (e) { AR.showMessage(pm, e.message, 'error'); }
    renderSummary();
  });

  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    AR.showMessage(submitMsg, '');
    let firstIssue = '';
    const passengers = [];
    for (let i = 0; i < count; i += 1) {
      const get = (f) => document.querySelector(`[data-i="${i}"][data-f="${f}"]`);
      const p = { firstName: get('firstName').value.trim(), lastName: get('lastName').value.trim(), dateOfBirth: get('dateOfBirth').value, seatId: chosen[i] };
      const err = document.getElementById('err' + i);
      err.textContent = '';
      if (!p.firstName || !p.lastName) err.textContent = 'Enter the first and last name.';
      else if (!p.dateOfBirth) err.textContent = 'Enter the date of birth.';
      else if (p.dateOfBirth > AR.today()) err.textContent = 'The date of birth cannot be in the future.';
      else if (!p.seatId) err.textContent = 'Select a seat on the map.';
      if (err.textContent && !firstIssue) firstIssue = `Passenger ${i + 1}: ${err.textContent}`;
      passengers.push(p);
    }
    if (firstIssue) { AR.showMessage(submitMsg, firstIssue); return; }
    const btn = document.getElementById('submit-btn');
    btn.disabled = true; btn.textContent = 'Booking...';
    try {
      const { booking } = await AR.api('/bookings', { method: 'POST', body: { instanceId: Number(id), passengers, payment: { cardNumber: document.getElementById('cardNumber').value }, promoCode: promo && discountFor(subtotalCents()) > 0 ? promo.code : undefined } });
      location.href = 'confirmation.html?ref=' + encodeURIComponent(booking.reference);
    } catch (e) {
      AR.showMessage(submitMsg, e.message);
      if (e.status === 409) {
        await loadFlight();
        chosen.forEach((sid, i) => { if (sid && seatById(sid).taken) chosen[i] = null; });
        active = Math.max(0, chosen.findIndex((v) => v === null));
        renderChooser(); renderSeatMap(); renderSummary();
      }
      btn.disabled = false; btn.textContent = 'Confirm booking';
    }
  });
})();
