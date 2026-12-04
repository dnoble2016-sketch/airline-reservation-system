(async () => {
  AR.loadUser();
  const origin = document.getElementById('origin');
  const destination = document.getElementById('destination');
  const date = document.getElementById('date');
  const msg = document.getElementById('msg');
  const tomorrow = new Date(Date.now() + 86400000);
  const iso = `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, '0')}-${String(tomorrow.getDate()).padStart(2, '0')}`;
  date.min = AR.today();
  date.value = iso;

  try {
    const { airports } = await AR.api('/airports');
    const options = airports.map((a) => `<option value="${AR.esc(a.code)}">${AR.esc(a.city)} (${AR.esc(a.code)}) - ${AR.esc(a.name)}</option>`).join('');
    origin.innerHTML = '<option value="">Choose airport</option>' + options;
    destination.innerHTML = '<option value="">Choose airport</option>' + options;
    const q = new URLSearchParams(location.search);
    if (q.get('origin')) origin.value = q.get('origin');
    if (q.get('destination')) destination.value = q.get('destination');
  } catch (e) {
    AR.showMessage(msg, 'Airports could not be loaded. ' + e.message);
  }

  document.getElementById('search-form').addEventListener('submit', (ev) => {
    ev.preventDefault();
    const passengers = Number(document.getElementById('passengers').value);
    let problem = '';
    if (!origin.value || !destination.value) problem = 'Choose both an origin and a destination airport.';
    else if (origin.value === destination.value) problem = 'Origin and destination must be different airports.';
    else if (!date.value) problem = 'Choose a departure date.';
    else if (date.value < AR.today()) problem = 'The departure date cannot be in the past.';
    else if (!Number.isInteger(passengers) || passengers < 1 || passengers > 6) problem = 'Passengers must be a whole number from 1 to 6.';
    if (problem) { AR.showMessage(msg, problem); return; }
    const p = new URLSearchParams({ origin: origin.value, destination: destination.value, date: date.value, passengers });
    location.href = 'flights.html?' + p;
  });
})();
