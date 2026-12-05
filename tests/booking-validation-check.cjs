// Exercise the real booking-page submit handler with lightweight DOM and API fixtures.
// Run from the repository root with: node tests/booking-validation-check.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

async function checkValidation() {
  const elements = new Map();
  const listeners = new Map();
  const fields = { firstName: '', lastName: '', dateOfBirth: '' };

  function element(id) {
    if (!elements.has(id)) {
      elements.set(id, {
        value: '', textContent: '', dataset: {},
        addEventListener(event, handler) { listeners.set(id + ':' + event, handler); },
        querySelectorAll() { return []; }
      });
    }
    return elements.get(id);
  }

  const document = {
    getElementById: element,
    querySelectorAll: () => [],
    querySelector(selector) {
      const field = selector.match(/data-f="([^"]+)"/)[1];
      return { value: fields[field] };
    }
  };
  const AR = {
    requireLogin: async () => ({}),
    param: key => key === 'id' ? '1' : '2',
    api: async () => ({ flight: { status: 'SCHEDULED' }, seats: [] }),
    today: () => '2026-12-05',
    esc: String, money: String, time12: String, dateLong: String,
    showMessage(element, value) { element.textContent = value; }
  };
  await vm.runInNewContext(fs.readFileSync('public/js/booking.js', 'utf8'), { document, AR });
  const submit = listeners.get('booking-form:submit');
  const cases = [
    [{}, 'Enter the first and last name.'],
    [{ firstName: 'Demo', lastName: 'User' }, 'Enter the date of birth.'],
    [{ dateOfBirth: '1990-01-01' }, 'Select a seat on the map.']
  ];
  for (const [changes, expected] of cases) {
    Object.assign(fields, changes);
    await submit({ preventDefault() {} });
    assert.equal(element('submit-msg').textContent, 'Passenger 1: ' + expected);
    console.log('PASS: ' + element('submit-msg').textContent);
  }
}
checkValidation().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
