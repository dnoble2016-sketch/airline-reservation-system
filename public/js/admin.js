(async () => {
  if (!await ADM.guard()) return;
  ADM.highlight();
  const box = document.getElementById('dash');
  try {
    const s = await AR.api('/admin/summary');
    const tile = (label, value) => `<div class="tile"><dt>${label}</dt><dd>${value}</dd></div>`;
    box.innerHTML = `
      <dl class="tiles">
        ${tile('Upcoming departures', s.upcomingDepartures)}
        ${tile('Confirmed bookings', s.confirmedBookings)}
        ${tile('Cancelled bookings', s.cancelledBookings)}
        ${tile('Revenue (paid, simulated)', AR.money(s.revenue))}
        ${tile('Refunded (simulated)', AR.money(s.refunded))}
        ${tile('Seats sold, upcoming', `${s.seatsSold} of ${s.seatCapacity} (${s.loadFactorPercent}%)`)}
        ${tile('Customer accounts', s.customers)}
      </dl>
      <h2>Top routes by revenue</h2>
      ${s.topRoutes.length ? `<div class="card table-wrap"><table><thead><tr><th>Route</th><th class="num">Bookings</th><th class="num">Revenue</th></tr></thead><tbody>
        ${s.topRoutes.map((r) => `<tr><td>${AR.esc(r.route)}</td><td class="num">${r.bookings}</td><td class="num">${AR.money(r.revenue)}</td></tr>`).join('')}</tbody></table></div>`
        : '<div class="empty">No confirmed bookings yet.</div>'}
      <h2>Recent administrator actions</h2>
      ${s.recentActions.length ? `<div class="card table-wrap"><table><thead><tr><th>When</th><th>Administrator</th><th>Action</th><th>Detail</th></tr></thead><tbody>
        ${s.recentActions.map((a) => `<tr><td>${AR.esc(a.at)}</td><td>${AR.esc(a.admin)}</td><td>${AR.esc(a.action)} ${AR.esc(a.entity)}${a.entityId ? ' #' + AR.esc(a.entityId) : ''}</td><td>${AR.esc(a.detail || '')}</td></tr>`).join('')}</tbody></table></div>`
        : '<div class="empty">No administrator changes recorded yet.</div>'}`;
  } catch (e) { box.innerHTML = ''; AR.showMessage(document.getElementById('msg'), e.message); }
})();
