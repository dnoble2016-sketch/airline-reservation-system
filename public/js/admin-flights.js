(async () => {
  if (!await ADM.guard()) return;
  ADM.highlight();
  const $ = (id) => document.getElementById(id);
  const msg = $('msg');
  let flights = []; let airports = []; let aircraft = []; let editing = null; let confirmFlight = null; let cancelling = null;
  const FIELDS = ['flightNumber', 'originCode', 'destinationCode', 'scheduledDeparture', 'durationMinutes', 'baseEconomyFare', 'baseBusinessFare'];
  const today = AR.today();

  function airportOptions(sel) { return '<option value="">Choose airport</option>' + airports.map((a) => `<option value="${AR.esc(a.code)}">${AR.esc(a.code)} - ${AR.esc(a.city)}</option>`).join(''); }
  function resetFlightForm() {
    editing = null; $('flight-form').reset();
    $('flight-form-title').textContent = 'Add a flight'; $('flight-save').textContent = 'Add flight'; $('flight-reset').hidden = true; AR.showMessage($('flight-msg'), '');
  }

  async function loadFlights(notice) {
    ({ flights } = await AR.api('/admin/flights'));
    const opts = flights.map((f) => `<option value="${f.id}">${AR.esc(f.flightNumber)} ${AR.esc(f.originCode)} to ${AR.esc(f.destinationCode)}</option>`).join('');
    const keepB = $('b-flight').value; const keepF = $('f-flight').value;
    $('b-flight').innerHTML = opts; $('f-flight').innerHTML = '<option value="">All flights</option>' + opts;
    if (keepB) $('b-flight').value = keepB; if (keepF) $('f-flight').value = keepF;
    $('flights').innerHTML = (notice ? `<div class="notice ok" role="status" data-flash>${AR.esc(notice)}</div>` : '') + (flights.length ? `<div class="card table-wrap"><table>
      <thead><tr><th>Flight</th><th>Route</th><th>Departs</th><th class="num">Minutes</th><th class="num">Economy</th><th class="num">Business</th><th class="num">Departures</th><th><span class="sr-only">Actions</span></th></tr></thead><tbody>
      ${flights.map((f) => `<tr><td><strong>${AR.esc(f.flightNumber)}</strong></td><td>${AR.esc(f.originCode)} to ${AR.esc(f.destinationCode)}</td><td>${AR.esc(f.scheduledDeparture)}</td>
        <td class="num">${f.durationMinutes}</td><td class="num">${AR.money(f.baseEconomyFare)}</td><td class="num">${AR.money(f.baseBusinessFare)}</td><td class="num">${f.departureCount}</td>
        <td><div class="row-actions">${confirmFlight === f.id
          ? `<span>Delete ${AR.esc(f.flightNumber)}?</span><button type="button" class="btn danger small" data-fyes="${f.id}">Yes, delete</button><button type="button" class="btn ghost small" data-fno>Keep</button>`
          : `<button type="button" class="btn ghost small" data-fedit="${f.id}">Edit</button><button type="button" class="btn ghost small" data-fdel="${f.id}">Delete</button>`}</div></td></tr>`).join('')}
      </tbody></table></div>` : '<div class="empty"><strong>No flights yet.</strong><br>Add one with the form above.</div>');
    $('flights').querySelectorAll('[data-fedit]').forEach((b) => b.addEventListener('click', () => {
      const f = flights.find((x) => x.id === Number(b.dataset.fedit)); editing = f.id;
      FIELDS.forEach((k) => { $(k).value = f[k]; });
      $('flight-form-title').textContent = `Edit ${f.flightNumber}`; $('flight-save').textContent = 'Save changes'; $('flight-reset').hidden = false;
      AR.showMessage($('flight-msg'), f.departureCount ? 'This flight has departures: changes to fares and time apply to departures you create later; the route is locked.' : '', 'info');
      $('flightNumber').focus();
    }));
    $('flights').querySelectorAll('[data-fdel]').forEach((b) => b.addEventListener('click', () => { confirmFlight = Number(b.dataset.fdel); loadFlights(); }));
    $('flights').querySelectorAll('[data-fno]').forEach((b) => b.addEventListener('click', () => { confirmFlight = null; loadFlights(); }));
    $('flights').querySelectorAll('[data-fyes]').forEach((b) => b.addEventListener('click', async () => {
      try { await AR.api(`/admin/flights/${b.dataset.fyes}`, { method: 'DELETE' }); confirmFlight = null; await loadFlights('Flight deleted.'); }
      catch (e) { confirmFlight = null; await loadFlights(); AR.showMessage(msg, e.message); }
    }));
  }

  async function loadDepartures(notice) {
    const q = new URLSearchParams();
    if ($('f-flight').value) q.set('flightId', $('f-flight').value);
    if ($('f-from').value) q.set('from', $('f-from').value);
    if ($('f-to').value) q.set('to', $('f-to').value);
    q.set('limit', '60');
    const box = $('departures');
    try {
      const { departures } = await AR.api('/admin/departures?' + q);
      box.innerHTML = (notice ? `<div class="notice ok" role="status" data-flash>${AR.esc(notice)}</div>` : '') + (departures.length ? `<div class="card table-wrap"><table>
        <thead><tr><th>Flight</th><th>Departs</th><th>Aircraft</th><th class="num">Sold</th><th>Status</th><th>Economy $</th><th>Business $</th><th><span class="sr-only">Actions</span></th></tr></thead><tbody>
        ${departures.map((d) => `<tr><td><strong>${AR.esc(d.flightNumber)}</strong><br><span class="meta">${AR.esc(d.originCode)} to ${AR.esc(d.destinationCode)}</span></td>
          <td>${AR.dateLong(d.departureAt)}<br><span class="meta">${AR.time12(d.departureAt)}</span></td><td>${AR.esc(d.aircraft)}</td><td class="num">${d.seatsSold}/${d.seatCount}</td><td>${ADM.badge(d.status)}</td>
          <td><label class="sr-only" for="eco${d.id}">Economy fare for ${AR.esc(d.flightNumber)} ${AR.esc(d.departureAt)}</label><input id="eco${d.id}" type="number" min="0" step="0.01" value="${d.economyFare}" style="width:96px" ${d.status === 'CANCELLED' ? 'disabled' : ''}></td>
          <td><label class="sr-only" for="biz${d.id}">Business fare for ${AR.esc(d.flightNumber)} ${AR.esc(d.departureAt)}</label><input id="biz${d.id}" type="number" min="0" step="0.01" value="${d.businessFare}" style="width:96px" ${d.status === 'CANCELLED' ? 'disabled' : ''}></td>
          <td><div class="row-actions">${d.status === 'CANCELLED' ? '' : (cancelling === d.id
            ? `<span>Cancel ${d.seatsSold} booked seat(s) and refund?</span><button type="button" class="btn danger small" data-cyes="${d.id}">Yes, cancel departure</button><button type="button" class="btn ghost small" data-cno>Keep</button>`
            : `<button type="button" class="btn small" data-save="${d.id}">Save fares</button><button type="button" class="btn ghost small" data-cancel="${d.id}">Cancel departure</button>`)}</div></td></tr>`).join('')}
        </tbody></table></div>` : '<div class="empty"><strong>No departures match.</strong><br>Change the filters, or schedule departures above.</div>');
      box.querySelectorAll('[data-save]').forEach((b) => b.addEventListener('click', async () => {
        const id = b.dataset.save;
        try { await AR.api(`/admin/departures/${id}`, { method: 'PUT', body: { economyFare: Number($('eco' + id).value), businessFare: Number($('biz' + id).value) } }); await loadDepartures('Fares saved. Existing bookings keep the fare they paid.'); }
        catch (e) { AR.showMessage(msg, e.message); }
      }));
      box.querySelectorAll('[data-cancel]').forEach((b) => b.addEventListener('click', () => { cancelling = Number(b.dataset.cancel); loadDepartures(); }));
      box.querySelectorAll('[data-cno]').forEach((b) => b.addEventListener('click', () => { cancelling = null; loadDepartures(); }));
      box.querySelectorAll('[data-cyes]').forEach((b) => b.addEventListener('click', async () => {
        try { const r = await AR.api(`/admin/departures/${b.dataset.cyes}`, { method: 'PUT', body: { status: 'CANCELLED' } }); cancelling = null; await loadDepartures(`Departure cancelled. ${r.cancelledBookings} booking(s) were cancelled and refunded.`); }
        catch (e) { cancelling = null; await loadDepartures(); AR.showMessage(msg, e.message); }
      }));
    } catch (e) { box.innerHTML = ''; AR.showMessage(msg, e.message); }
  }

  try {
    [{ airports }, { aircraft }] = await Promise.all([AR.api('/admin/airports'), AR.api('/admin/aircraft')]);
    $('originCode').innerHTML = airportOptions(); $('destinationCode').innerHTML = airportOptions();
    $('b-aircraft').innerHTML = aircraft.map((a) => `<option value="${a.id}">${AR.esc(a.registration)} - ${AR.esc(a.model)} (${a.seatCount} seats)</option>`).join('');
    $('b-days').innerHTML = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d, i) => `<label style="display:inline-flex;gap:6px;align-items:center;font-weight:400"><input type="checkbox" value="${i}" checked style="width:auto;min-height:0"> ${d}</label>`).join('');
    $('b-start').min = today; $('b-end').min = today;
    await loadFlights(); await loadDepartures();
  } catch (e) { AR.showMessage(msg, e.message); return; }

  $('flight-reset').addEventListener('click', resetFlightForm);
  $('flight-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const m = $('flight-msg');
    const body = {}; FIELDS.forEach((k) => { body[k] = $(k).value.trim ? $(k).value.trim() : $(k).value; });
    ['durationMinutes', 'baseEconomyFare', 'baseBusinessFare'].forEach((k) => { body[k] = body[k] === '' ? NaN : Number(body[k]); });
    if (!/^[A-Za-z0-9]{3,8}$/.test(body.flightNumber)) { AR.showMessage(m, 'Flight number must be 3 to 8 letters or digits.'); $('flightNumber').focus(); return; }
    if (!body.originCode || !body.destinationCode) { AR.showMessage(m, 'Choose both airports.'); return; }
    if (body.originCode === body.destinationCode) { AR.showMessage(m, 'Origin and destination must be different airports.'); return; }
    if (!body.scheduledDeparture) { AR.showMessage(m, 'Enter the departure time.'); $('scheduledDeparture').focus(); return; }
    if (!(body.durationMinutes >= 20 && body.durationMinutes <= 1500)) { AR.showMessage(m, 'Duration must be from 20 to 1500 minutes.'); return; }
    if (!(body.baseEconomyFare >= 0) || !(body.baseBusinessFare >= 0)) { AR.showMessage(m, 'Enter both fares as amounts of zero or more.'); return; }
    if (body.baseBusinessFare < body.baseEconomyFare) { AR.showMessage(m, 'The business fare cannot be lower than the economy fare.'); return; }
    try {
      if (editing) await AR.api(`/admin/flights/${editing}`, { method: 'PUT', body });
      else await AR.api('/admin/flights', { method: 'POST', body });
      const verb = editing ? 'updated' : 'added'; resetFlightForm(); await loadFlights(`Flight ${body.flightNumber.toUpperCase()} ${verb}.`);
    } catch (e) { AR.showMessage(m, e.message); }
  });

  $('batch-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const m = $('b-msg');
    const weekdays = [...$('b-days').querySelectorAll('input:checked')].map((i) => Number(i.value));
    const body = { flightId: Number($('b-flight').value), aircraftId: Number($('b-aircraft').value), startDate: $('b-start').value, endDate: $('b-end').value, weekdays };
    if ($('b-eco').value !== '') body.economyFare = Number($('b-eco').value);
    if ($('b-biz').value !== '') body.businessFare = Number($('b-biz').value);
    if (!body.flightId || !body.aircraftId) { AR.showMessage(m, 'Choose a flight and an aircraft.'); return; }
    if (!body.startDate || !body.endDate) { AR.showMessage(m, 'Enter the first and last date.'); return; }
    if (body.startDate < today) { AR.showMessage(m, 'The first date cannot be in the past.'); return; }
    if (body.endDate < body.startDate) { AR.showMessage(m, 'The last date must be on or after the first date.'); return; }
    if (!weekdays.length) { AR.showMessage(m, 'Choose at least one day of the week.'); return; }
    try {
      const r = await AR.api('/admin/departures', { method: 'POST', body });
      AR.showMessage(m, `Created ${r.created} departure(s). Skipped ${r.skipped} (already scheduled or already in the past).`, 'ok');
      $('f-flight').value = String(body.flightId); $('f-from').value = body.startDate; $('f-to').value = body.endDate;
      await loadFlights(); await loadDepartures();
    } catch (e) { AR.showMessage(m, e.message); }
  });

  $('filter-form').addEventListener('submit', (ev) => { ev.preventDefault(); loadDepartures(); });
})();
