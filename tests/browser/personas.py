#!/usr/bin/env python3
"""Three SCRIPTED test personas (simulated, NOT human participants) that use the real pages in Chromium.

S1  first-time desktop customer       S2  phone customer (iPhone 13 emulation)       S3  administrator

Each persona makes some typical mistakes on purpose and then completes the tasks. The script records what really
happened: whether each task finished, how many actions (clicks and fills) it took, the messages the page showed, console
errors, and the database state read back through the API. It cannot record satisfaction, opinions or human time, so it
does not. usage: personas.py <stage>   (server running on localhost:3000, database freshly reset)"""
import sys, os, time, datetime, json
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
from playwright.sync_api import sync_playwright

stage = sys.argv[1]
BASE = 'http://localhost:3000/'
OUT = f'{ROOT}/evidence/{stage}/screenshots'
os.makedirs(OUT, exist_ok=True)
iso = lambda n: (datetime.date.today() + datetime.timedelta(days=n)).isoformat()
stamp = str(int(time.time()))
log = []
def note(*a):
    s = ' '.join(str(x) for x in a); print(s); log.append(s)

class Persona:
    def __init__(self, browser, code, label, **ctx):
        self.code, self.label = code, label
        self.ctx = browser.new_context(**ctx); self.pg = self.ctx.new_page()
        self.errors = []; self.actions = 0; self.tasks = []; self.cur = None
        self.pg.on('console', lambda m: self.errors.append(m.text) if m.type == 'error' else None)
        self.pg.on('pageerror', lambda e: self.errors.append(str(e)))
        self.overflow = {}
    def click(self, sel, **k): self.actions += 1; self.pg.click(sel, **k)
    def fill(self, sel, val): self.actions += 1; self.pg.fill(sel, val)
    def select(self, sel, **k): self.actions += 1; self.pg.select_option(sel, **k)
    def alerts(self, wait=450):
        self.pg.wait_for_timeout(wait)
        return ' | '.join(t.strip() for t in self.pg.eval_on_selector_all('[role=alert], .notice, .field-error, #lookup-msg',
            "els => els.filter(e => e.offsetParent !== null).map(e => e.innerText)") if t.strip())
    def check_overflow(self, name):
        self.overflow[name] = self.pg.evaluate('document.documentElement.scrollWidth > document.documentElement.clientWidth')
    def begin(self, name):
        self.cur = {'task': name, 'start_actions': self.actions, 'start_errors': len(self.errors), 'messages': [], 'done': False}
    def msg(self, label, text):
        if text: self.cur['messages'].append(f'{label}: {text}')
    def end(self, done, detail=''):
        c = self.cur; c['done'] = bool(done); c['detail'] = detail
        c['actions'] = self.actions - c.pop('start_actions'); c['console_errors'] = len(self.errors) - c.pop('start_errors')
        self.tasks.append(c)
        note(f'  [{self.code}] {c["task"]}: {"COMPLETED" if done else "NOT COMPLETED"}, {c["actions"]} actions, {c["console_errors"]} console error(s)' + (f' - {detail}' if detail else ''))
        for m in c['messages']: note(f'      message seen -> {m}')

def register(p, name, email, pw_first=None):
    p.pg.goto(BASE + 'register.html')
    if pw_first:
        p.fill('#fullName', name); p.fill('#email', email); p.fill('#password', pw_first); p.click('button[type=submit]')
        p.msg('register with weak password', p.alerts())
    p.fill('#fullName', name); p.fill('#email', email); p.fill('#password', 'Passw0rdDemo!'); p.click('button[type=submit]')
    p.pg.wait_for_url('**/index.html'); p.pg.wait_for_selector('#signout:not([hidden])')

def search(p, day, pax, dest='MIA', try_empty=False):
    if try_empty:
        p.click('text=Search flights >> nth=-1'); p.msg('search with nothing chosen', p.alerts())
    p.pg.wait_for_selector(f'#origin option[value="ATL"]', state='attached')
    p.select('#origin', value='ATL'); p.select('#destination', value=dest); p.fill('#date', day); p.fill('#passengers', str(pax))
    p.click('text=Search flights >> nth=-1'); p.pg.wait_for_selector('.board-row')
    return p.pg.locator('.board-row').count()

def book(p, people, seats, card_first=None, blank_first=False, shot=None):
    p.click('.board-row a'); p.pg.wait_for_selector('table')
    p.click(f'text=Book for {len(people)} passenger' + ('s' if len(people) > 1 else '')); p.pg.wait_for_selector('#seatmap .seat')
    if shot: p.pg.screenshot(path=f'{OUT}/{shot}.png', full_page=True)
    for i, (fn, ln, dob) in enumerate(people):
        p.fill(f'#fn{i}', fn); p.fill(f'#ln{i}', '' if (blank_first and i == 0) else ln); p.fill(f'#dob{i}', dob)
    if blank_first:
        p.click('#submit-btn'); p.msg('confirm with a last name missing', p.alerts())
        p.fill('#ln0', people[0][1])
    p.click('#submit-btn') if False else None
    p.fill('#cardNumber', card_first or '4111 1111 1111 1111')
    p.click('#submit-btn'); p.msg('confirm before choosing seats', p.alerts())
    for s in seats: p.click(f'button.seat[aria-label^="Seat {s},"]')
    if card_first:
        p.click('#submit-btn'); p.msg(f'card {card_first}', p.alerts())
        p.fill('#cardNumber', '4111 1111 1111 1111')
    p.click('#submit-btn'); p.pg.wait_for_url('**/confirmation.html?ref=*'); p.pg.wait_for_selector('.pass')
    return p.pg.url.split('ref=')[1]

def api_status(p, ref):
    return p.pg.evaluate("ref => fetch('/api/bookings/' + ref).then(r => r.json()).then(j => (j.booking || j).status)", ref)

note(f'SIMULATED test personas (scripted, not human participants). Run {datetime.datetime.now().isoformat(timespec="seconds")}')
refs = {}
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_EXECUTABLE') or None)

    # ---------------- S1: first-time desktop customer ----------------
    note('\nS1 - first-time desktop customer (Chromium 1200x900)')
    s1 = Persona(b, 'S1', 'desktop customer', viewport={'width': 1200, 'height': 900})
    s1.begin('Register and sign in'); register(s1, 'Simulated Tester One', f'sim.s1.{stamp}@example.com'); s1.end(True)
    s1.begin('1 Search for a flight (ATL to MIA, 2 passengers)')
    n = search(s1, iso(6), 2, try_empty=True); s1.end(n >= 1, f'{n} flight(s) found')
    s1.begin('2 Reserve (2 passengers, seats 1A and 4C)')
    ref = book(s1, [('Sam', 'Rivera', '1999-03-14'), ('Jordan', 'Rivera', '2011-07-02')], ['1A', '4C'], card_first='4111 1111 1111 1112')
    refs['S1'] = ref; total = s1.pg.inner_text('tfoot').replace('\n', ' | ')
    s1.end(True, f'reference {ref}; ' + total)
    s1.begin('3 Retrieve the confirmation (home, My bookings, open it)')
    s1.pg.goto(BASE); s1.click('nav a[href="my-bookings.html"]'); s1.pg.wait_for_selector('table'); s1.click(f'a[href*="{ref}"]'); s1.pg.wait_for_selector('.pass')
    s1.end(ref in s1.pg.inner_text('.stub'), 'same reference shown on the reopened confirmation')
    s1.begin('4 Cancel the booking')
    s1.click('#cancel-start'); s1.click('#cancel-yes'); s1.pg.wait_for_selector('.badge.cancelled', state='attached')
    st = api_status(s1, ref); s1.end(st == 'CANCELLED', f'status read back through the API: {st}')

    # ---------------- S2: phone customer ----------------
    note('\nS2 - phone customer (iPhone 13 emulation, touch)')
    s2 = Persona(b, 'S2', 'phone customer', **pw.devices['iPhone 13'])
    s2.begin('Register and sign in (weak password first)'); register(s2, 'Simulated Tester Two', f'sim.s2.{stamp}@example.com', pw_first='abc'); s2.check_overflow('register'); s2.end(True)
    s2.begin('1 Search for a flight (ATL to MIA, 1 passenger)'); n = search(s2, iso(8), 1); s2.check_overflow('results'); s2.end(n >= 1, f'{n} flight(s) found')
    s2.begin('2 Reserve (1 passenger, seat 3C, last name left blank first)')
    ref = book(s2, [('Alex', 'Morgan', '1995-11-23')], ['3C'], blank_first=True, shot='sim-s2-phone-booking')
    refs['S2'] = ref; s2.check_overflow('confirmation'); s2.end(True, f'reference {ref}')
    s2.begin('3 Retrieve the confirmation (look up by reference on My bookings)')
    s2.pg.goto(BASE + 'my-bookings.html'); s2.pg.wait_for_selector('#lookup'); s2.check_overflow('my-bookings')
    s2.fill('#lookup', '12'); s2.click('#lookup-form button'); s2.msg('lookup with a too-short reference', s2.alerts())
    s2.fill('#lookup', ref.lower()); s2.click('#lookup-form button'); s2.pg.wait_for_selector('.pass')
    s2.end(ref in s2.pg.inner_text('.stub'), 'lower-case reference accepted')
    s2.begin('4 Cancel the booking')
    s2.click('#cancel-start'); s2.click('#cancel-yes'); s2.pg.wait_for_selector('.badge.cancelled', state='attached')
    st = api_status(s2, ref); s2.end(st == 'CANCELLED', f'status read back through the API: {st}')
    note('  [S2] horizontal page scroll on phone, by page:', json.dumps(s2.overflow))

    # ---------------- S3: administrator ----------------
    note('\nS3 - administrator (Chromium 1200x900, demo administrator account)')
    s3 = Persona(b, 'S3', 'administrator', viewport={'width': 1200, 'height': 900})
    s3.pg.goto(BASE + 'login.html'); s3.fill('#email', 'admin@demo.airline'); s3.fill('#password', 'AdminDemo2026!'); s3.click('button[type=submit]'); s3.pg.wait_for_selector('#signout:not([hidden])')
    s3.begin('A Open the dashboard'); s3.pg.goto(BASE + 'admin.html'); s3.pg.wait_for_selector('.tiles')
    tiles = ' | '.join(t.replace('\n', ' ') for t in s3.pg.locator('.tile').all_inner_texts()); s3.end(s3.pg.locator('.tile').count() > 0, tiles)
    s3.begin('B Schedule departures for a date range')
    s3.pg.goto(BASE + 'admin-flights.html'); s3.pg.wait_for_selector('#flights table')
    s3.select('#b-flight', index=1); s3.select('#b-aircraft', index=1); s3.fill('#b-start', iso(120)); s3.fill('#b-end', iso(126)); s3.click('#batch-form button[type=submit]'); s3.pg.wait_for_selector('#b-msg.ok')
    first = s3.pg.inner_text('#b-msg')
    s3.click('#batch-form button[type=submit]'); s3.pg.wait_for_selector('#b-msg:has-text("Created 0")'); again = s3.pg.inner_text('#b-msg')
    s3.msg('first run', first); s3.msg('same range again', again); s3.end('Created' in first and 'Created 0' in again)
    s3.begin('C Find a customer reservation by reference and read its status')
    s3.pg.goto(BASE + 'admin-reservations.html'); s3.pg.wait_for_selector('#list table'); s3.fill('#r-ref', refs['S1']); s3.click('#filter-form button[type=submit]'); s3.pg.wait_for_timeout(500)
    rows = s3.pg.locator('#list tbody tr').count(); s3.click('[data-view] >> nth=0'); s3.pg.wait_for_selector('#detail section')
    s3.pg.screenshot(path=f'{OUT}/sim-s3-admin-reservation.png', full_page=True)
    s3.end(rows == 1 and 'CANCELLED' in s3.pg.inner_text('#detail'), f'{rows} row(s) for {refs["S1"]}; detail shows CANCELLED')
    s3.begin('D Check the change was recorded (dashboard recent actions)')
    s3.pg.goto(BASE + 'admin.html'); s3.pg.wait_for_selector('.tiles'); txt = s3.pg.inner_text('main')
    s3.end('departure' in txt.lower(), 'dashboard lists the new departures among recent actions')
    c = b.new_context(viewport={'width': 1200, 'height': 900}).new_page()
    c.goto(BASE + 'login.html'); c.fill('#email', 'customer@demo.airline'); c.fill('#password', 'CustomerDemo2026!'); c.click('button[type=submit]'); c.wait_for_selector('#signout:not([hidden])')
    c.goto(BASE + 'admin.html'); c.wait_for_url('**/index.html')
    note('  [S3] a signed-in customer opening admin.html was redirected to:', c.url.replace(BASE, ''), '| API status for the same customer:', c.evaluate("fetch('/api/admin/summary').then(r => r.status)"))

    for s in (s1, s2, s3):
        note(f'  [{s.code}] total console errors: {len(s.errors)}' + ('' if not s.errors else ' -> ' + ' ; '.join(sorted(set(s.errors)))))
    b.close()

done = sum(1 for s in (s1, s2, s3) for t in s.tasks if t['done']); total = sum(len(s.tasks) for s in (s1, s2, s3))
note(f'\nSUMMARY: {done} of {total} scripted tasks completed. No satisfaction ratings or opinions were collected: these personas are scripts.')
open(f'{ROOT}/evidence/{stage}/simulated-sessions.txt', 'w').write('\n'.join(log) + '\n')
