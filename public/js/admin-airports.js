(async () => {
  if (!await ADM.guard()) return;
  ADM.highlight();
  const list = document.getElementById('list');
  const form = document.getElementById('form');
  const formMsg = document.getElementById('form-msg');
  const F = { code: document.getElementById('code'), name: document.getElementById('name'), city: document.getElementById('city'), country: document.getElementById('country') };
  let editing = null; let confirming = null; let airports = [];

  function resetForm() {
    editing = null; form.reset(); F.country.value = 'United States';
    document.getElementById('form-title').textContent = 'Add an airport';
    document.getElementById('save').textContent = 'Add airport';
    document.getElementById('cancel-edit').hidden = true; AR.showMessage(formMsg, '');
  }

  async function load(notice) {
    try {
      ({ airports } = await AR.api('/admin/airports'));
      list.innerHTML = (notice ? `<div class="notice ok" role="status" data-flash>${AR.esc(notice)}</div>` : '') + (airports.length ? `<div class="card table-wrap"><table>
        <thead><tr><th>Code</th><th>Name</th><th>City</th><th>Country</th><th class="num">Flights</th><th><span class="sr-only">Actions</span></th></tr></thead><tbody>
        ${airports.map((a) => `<tr><td><strong>${AR.esc(a.code)}</strong></td><td>${AR.esc(a.name)}</td><td>${AR.esc(a.city)}</td><td>${AR.esc(a.country)}</td><td class="num">${a.flightCount}</td>
          <td><div class="row-actions">${confirming === a.id
            ? `<span>Delete ${AR.esc(a.code)}?</span><button type="button" class="btn danger small" data-yes="${a.id}">Yes, delete</button><button type="button" class="btn ghost small" data-no>Keep</button>`
            : `<button type="button" class="btn ghost small" data-edit="${a.id}">Edit</button><button type="button" class="btn ghost small" data-del="${a.id}">Delete</button>`}</div></td></tr>`).join('')}
        </tbody></table></div>` : '<div class="empty"><strong>No airports yet.</strong><br>Add one with the form above.</div>');
      list.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => {
        const a = airports.find((x) => x.id === Number(b.dataset.edit)); editing = a.id;
        F.code.value = a.code; F.name.value = a.name; F.city.value = a.city; F.country.value = a.country;
        document.getElementById('form-title').textContent = `Edit ${a.code}`; document.getElementById('save').textContent = 'Save changes';
        document.getElementById('cancel-edit').hidden = false; F.name.focus();
      }));
      list.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', () => { confirming = Number(b.dataset.del); load(); }));
      list.querySelectorAll('[data-no]').forEach((b) => b.addEventListener('click', () => { confirming = null; load(); }));
      list.querySelectorAll('[data-yes]').forEach((b) => b.addEventListener('click', async () => {
        try { await AR.api(`/admin/airports/${b.dataset.yes}`, { method: 'DELETE' }); confirming = null; await load('Airport deleted.'); }
        catch (e) { confirming = null; await load(); AR.showMessage(document.getElementById('msg'), e.message); }
      }));
    } catch (e) { list.innerHTML = ''; AR.showMessage(document.getElementById('msg'), e.message); }
  }

  document.getElementById('cancel-edit').addEventListener('click', resetForm);
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const body = { code: F.code.value.trim(), name: F.name.value.trim(), city: F.city.value.trim(), country: F.country.value.trim() };
    if (!/^[A-Za-z]{3}$/.test(body.code)) { AR.showMessage(formMsg, 'Airport code must be exactly 3 letters.'); F.code.focus(); return; }
    if (!body.name || !body.city) { AR.showMessage(formMsg, 'Enter the airport name and the city.'); return; }
    try {
      if (editing) await AR.api(`/admin/airports/${editing}`, { method: 'PUT', body });
      else await AR.api('/admin/airports', { method: 'POST', body });
      const verb = editing ? 'updated' : 'added'; resetForm(); await load(`Airport ${body.code.toUpperCase()} ${verb}.`);
    } catch (e) { AR.showMessage(formMsg, e.message); }
  });
  load();
})();
