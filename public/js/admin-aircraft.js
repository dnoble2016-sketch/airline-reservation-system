(async () => {
  if (!await ADM.guard()) return;
  ADM.highlight();
  const list = document.getElementById('list');
  const form = document.getElementById('form');
  const formMsg = document.getElementById('form-msg');
  const $ = (id) => document.getElementById(id);
  let editing = null; let confirming = null; let aircraft = [];

  const note = () => { const r = Number($('seatRows').value) || 0; const p = Number($('seatsPerRow').value) || 0; $('layout-note').textContent = editing ? 'The seat layout cannot change after an aircraft is created.' : `This layout creates ${r * p} seats.`; };
  ['seatRows', 'seatsPerRow'].forEach((id) => $(id).addEventListener('input', note));

  function setLayoutDisabled(off) { ['seatRows', 'seatsPerRow', 'businessRows'].forEach((id) => { $(id).disabled = off; }); }
  function resetForm() {
    editing = null; form.reset(); setLayoutDisabled(false);
    $('form-title').textContent = 'Add an aircraft'; $('save').textContent = 'Add aircraft'; $('cancel-edit').hidden = true;
    AR.showMessage(formMsg, ''); note();
  }

  async function load(notice) {
    try {
      ({ aircraft } = await AR.api('/admin/aircraft'));
      list.innerHTML = (notice ? `<div class="notice ok" role="status" data-flash>${AR.esc(notice)}</div>` : '') + (aircraft.length ? `<div class="card table-wrap"><table>
        <thead><tr><th>Registration</th><th>Model</th><th class="num">Seats</th><th>Layout</th><th class="num">Departures</th><th><span class="sr-only">Actions</span></th></tr></thead><tbody>
        ${aircraft.map((a) => `<tr><td><strong>${AR.esc(a.registration)}</strong></td><td>${AR.esc(a.model)}</td><td class="num">${a.seatCount}</td>
          <td>${a.seatRows} rows x ${a.seatsPerRow}, ${a.businessRows} business</td><td class="num">${a.departureCount}</td>
          <td><div class="row-actions">${confirming === a.id
            ? `<span>Delete ${AR.esc(a.registration)}?</span><button type="button" class="btn danger small" data-yes="${a.id}">Yes, delete</button><button type="button" class="btn ghost small" data-no>Keep</button>`
            : `<button type="button" class="btn ghost small" data-edit="${a.id}">Edit</button><button type="button" class="btn ghost small" data-del="${a.id}">Delete</button>`}</div></td></tr>`).join('')}
        </tbody></table></div>` : '<div class="empty"><strong>No aircraft yet.</strong><br>Add one with the form above.</div>');
      list.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => {
        const a = aircraft.find((x) => x.id === Number(b.dataset.edit)); editing = a.id;
        $('registration').value = a.registration; $('model').value = a.model;
        $('seatRows').value = a.seatRows; $('seatsPerRow').value = a.seatsPerRow; $('businessRows').value = a.businessRows; setLayoutDisabled(true);
        $('form-title').textContent = `Edit ${a.registration}`; $('save').textContent = 'Save changes'; $('cancel-edit').hidden = false; note(); $('model').focus();
      }));
      list.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', () => { confirming = Number(b.dataset.del); load(); }));
      list.querySelectorAll('[data-no]').forEach((b) => b.addEventListener('click', () => { confirming = null; load(); }));
      list.querySelectorAll('[data-yes]').forEach((b) => b.addEventListener('click', async () => {
        try { await AR.api(`/admin/aircraft/${b.dataset.yes}`, { method: 'DELETE' }); confirming = null; await load('Aircraft deleted.'); }
        catch (e) { confirming = null; await load(); AR.showMessage($('msg'), e.message); }
      }));
    } catch (e) { list.innerHTML = ''; AR.showMessage($('msg'), e.message); }
  }

  $('cancel-edit').addEventListener('click', resetForm);
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const registration = $('registration').value.trim(); const model = $('model').value.trim();
    if (!/^[A-Za-z0-9-]{3,12}$/.test(registration)) { AR.showMessage(formMsg, 'Registration must be 3 to 12 letters, digits or hyphens.'); $('registration').focus(); return; }
    if (!model) { AR.showMessage(formMsg, 'Enter a model or description.'); $('model').focus(); return; }
    const body = { registration, model, seatRows: Number($('seatRows').value), seatsPerRow: Number($('seatsPerRow').value), businessRows: Number($('businessRows').value) };
    if (!editing) {
      if (!(body.seatRows >= 1 && body.seatRows <= 60)) { AR.showMessage(formMsg, 'Rows must be from 1 to 60.'); return; }
      if (!(body.seatsPerRow >= 2 && body.seatsPerRow <= 6)) { AR.showMessage(formMsg, 'Seats per row must be from 2 to 6.'); return; }
      if (!(body.businessRows >= 0 && body.businessRows <= body.seatRows)) { AR.showMessage(formMsg, 'Business rows cannot exceed the number of rows.'); return; }
    }
    try {
      if (editing) await AR.api(`/admin/aircraft/${editing}`, { method: 'PUT', body: { registration, model } });
      else await AR.api('/admin/aircraft', { method: 'POST', body });
      const verb = editing ? 'updated' : 'added'; resetForm(); await load(`Aircraft ${registration.toUpperCase()} ${verb}.`);
    } catch (e) { AR.showMessage(formMsg, e.message); }
  });
  note(); load();
})();
