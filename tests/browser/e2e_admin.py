#!/usr/bin/env python3
"""Drives the administrator UI, role separation and keyboard use in Chromium. usage: e2e_admin.py <stage>"""
import sys, os, datetime
import os
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
from playwright.sync_api import sync_playwright
stage = sys.argv[1]
BASE = 'http://localhost:3000/'
OUT = f'{ROOT}/evidence/{stage}/screenshots'
os.makedirs(OUT, exist_ok=True)
log = []
def note(*a):
    s = ' '.join(str(x) for x in a); print(s); log.append(s)
iso = lambda n: (datetime.date.today() + datetime.timedelta(days=n)).isoformat()

with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={'width': 1200, 'height': 900})
    pg = ctx.new_page()
    errors = []
    pg.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
    pg.on('pageerror', lambda e: errors.append(str(e)))
    shot = lambda name, full=True: pg.screenshot(path=f'{OUT}/{name}.png', full_page=full)

    # --- anonymous visitor is sent to sign-in; API refuses
    pg.goto(BASE + 'admin.html'); pg.wait_for_url('**/login.html*')
    note('anonymous visitor opening admin.html was redirected to:', pg.url.replace(BASE, ''))
    note('anonymous GET /api/admin/summary ->', pg.evaluate("fetch('/api/admin/summary').then(r => r.status)"))

    # --- administrator signs in through the real form
    pg.fill('#email', 'admin@demo.airline'); pg.fill('#password', 'AdminDemo2026!'); pg.click('button[type=submit]')
    pg.wait_for_selector('#signout:not([hidden])'); note('signed in as', pg.inner_text('#who'), '- admin link visible:', pg.locator('.site-header nav a[href="admin.html"]').is_visible())
    pg.goto(BASE + 'admin.html'); pg.wait_for_selector('.tiles'); shot('10-admin-dashboard')
    note('dashboard tiles:', pg.locator('.tile').count())

    # --- airports
    pg.goto(BASE + 'admin-airports.html'); pg.wait_for_selector('table')
    pg.fill('#code', 'BAD'); pg.fill('#name', ''); pg.click('#save'); note('empty name message:', pg.inner_text('#form-msg'))
    pg.fill('#code', 'ABC'); pg.fill('#name', 'Alpha Bravo Field'); pg.fill('#city', 'Charlie'); pg.click('#save')
    pg.wait_for_selector('.notice.ok'); note('airport add:', pg.inner_text('.notice.ok'))
    pg.fill('#code', 'ATL'); pg.fill('#name', 'Duplicate'); pg.fill('#city', 'Atlanta'); pg.click('#save'); pg.wait_for_selector('#form-msg:not([hidden])')
    note('duplicate airport message:', pg.inner_text('#form-msg')); shot('11-admin-airports')
    pg.click('#cancel-edit') if pg.locator('#cancel-edit').is_visible() else None
    pg.click('tr:has-text("ATL") [data-del]'); pg.click('[data-yes]'); pg.wait_for_selector('#msg:not([hidden])')
    note('delete airport in use:', pg.inner_text('#msg'))
    pg.click('tr:has-text("ABC") [data-del]'); pg.click('[data-yes]'); pg.wait_for_selector('.notice.ok'); note('delete unused airport:', pg.inner_text('.notice.ok'))

    # --- aircraft
    pg.goto(BASE + 'admin-aircraft.html'); pg.wait_for_selector('table')
    pg.fill('#registration', 'N900TS'); pg.fill('#model', 'Browser test jet'); pg.fill('#seatRows', '6'); pg.fill('#seatsPerRow', '4'); pg.fill('#businessRows', '1')
    note('layout note:', pg.inner_text('#layout-note')); pg.click('#save'); pg.wait_for_selector('.notice.ok'); note('aircraft add:', pg.inner_text('.notice.ok')); shot('12-admin-aircraft')

    # --- flights, schedule, fares
    pg.goto(BASE + 'admin-flights.html'); pg.wait_for_selector('#flights table')
    pg.fill('#flightNumber', 'ar999'); pg.select_option('#originCode', 'ATL'); pg.select_option('#destinationCode', 'BOS')
    pg.fill('#scheduledDeparture', '21:15'); pg.fill('#durationMinutes', '160'); pg.fill('#baseEconomyFare', '120'); pg.fill('#baseBusinessFare', '60'); pg.click('#flight-save')
    note('business below economy message:', pg.inner_text('#flight-msg'))
    pg.fill('#baseBusinessFare', '330'); pg.click('#flight-save'); pg.wait_for_selector('#flights .notice.ok'); note('flight add:', pg.inner_text('#flights .notice.ok'))
    pg.select_option('#b-flight', label='AR999 ATL to BOS'); pg.select_option('#b-aircraft', label='N900TS - Browser test jet (24 seats)')
    pg.fill('#b-start', iso(70)); pg.fill('#b-end', iso(76)); pg.click('#batch-form button[type=submit]'); pg.wait_for_selector('#b-msg.ok')
    note('schedule departures:', pg.inner_text('#b-msg'))
    pg.click('#batch-form button[type=submit]'); pg.wait_for_selector('#b-msg:has-text("Created 0")')
    note('same range again:', pg.inner_text('#b-msg'))
    pg.wait_for_selector('#departures table'); shot('13-admin-flights')
    pg.fill('#eco' + pg.locator('#departures [data-save]').first.get_attribute('data-save'), '149.50')
    pg.locator('#departures [data-save]').first.click(); pg.wait_for_selector('#departures .notice.ok'); note('fare save:', pg.inner_text('#departures .notice.ok'))

    # --- reservations (the customer booking made by the customer flow earlier in this run)
    pg.goto(BASE + 'admin-reservations.html'); pg.wait_for_selector('#list table')
    note('reservations listed:', pg.locator('#list tbody tr').count())
    pg.locator('[data-view]').first.click(); pg.wait_for_selector('#detail section'); shot('14-admin-reservations')
    pg.select_option('#r-status', 'CANCELLED'); pg.click('#filter-form button[type=submit]'); pg.wait_for_timeout(400)
    note('cancelled-only filter rows:', pg.locator('#list tbody tr').count())
    pg.select_option('#r-status', 'CONFIRMED'); pg.fill('#r-email', 'nobody-matches-this'); pg.click('#filter-form button[type=submit]'); pg.wait_for_selector('#list .empty'); note('empty state:', pg.inner_text('#list .empty').replace('\n', ' '))

    # --- customer account: no admin link, redirected away, API 403
    cctx = b.new_context(viewport={'width': 1200, 'height': 900}); cp = cctx.new_page()
    cp.goto(BASE + 'login.html'); cp.fill('#email', 'customer@demo.airline'); cp.fill('#password', 'CustomerDemo2026!'); cp.click('button[type=submit]'); cp.wait_for_selector('#signout:not([hidden])')
    note('customer sees admin link:', cp.locator('.site-header nav a[href="admin.html"]').is_visible())
    cp.goto(BASE + 'admin-reservations.html'); cp.wait_for_url('**/index.html'); note('customer opening admin-reservations.html was redirected to:', cp.url.replace(BASE, ''))
    note('customer GET /api/admin/reservations ->', cp.evaluate("fetch('/api/admin/reservations').then(r => r.status)"))
    note('customer POST /api/admin/airports ->', cp.evaluate("fetch('/api/admin/airports', {method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({code:'ZZZ',name:'x',city:'y'})}).then(r => r.status)"))

    # --- keyboard only: skip link, then seat selection with the keyboard
    kctx = b.new_context(viewport={'width': 1200, 'height': 900}); kp = kctx.new_page()
    kp.goto(BASE); kp.keyboard.press('Tab'); focused = kp.evaluate("document.activeElement.className")
    note('first Tab focuses:', focused, '| visible:', kp.locator('.skip-link').is_visible()); kp.keyboard.press('Enter'); note('after Enter, URL hash:', kp.evaluate('location.hash'))
    kp.goto(BASE + 'login.html'); kp.fill('#email', 'customer@demo.airline'); kp.fill('#password', 'CustomerDemo2026!'); kp.keyboard.press('Enter'); kp.wait_for_url('**/index.html')
    kp.goto(BASE + f'flights.html?origin=ATL&destination=ORD&date={iso(9)}&passengers=1'); kp.wait_for_selector('.board-row a'); kp.locator('.board-row a').focus(); kp.keyboard.press('Enter')
    kp.wait_for_selector('text=Book for 1 passenger'); kp.locator('a:has-text("Book for 1 passenger")').focus(); kp.keyboard.press('Enter'); kp.wait_for_selector('#seatmap .seat')
    seat = kp.locator('button.seat[aria-label^="Seat 3C,"]'); seat.focus(); kp.keyboard.press('Space')
    note('seat 3C selected by keyboard (aria-pressed):', seat.get_attribute('aria-pressed'))

    # --- mobile admin + customer pages
    mctx = b.new_context(viewport={'width': 390, 'height': 800}, device_scale_factor=2); mp = mctx.new_page()
    mp.goto(BASE + 'login.html'); mp.fill('#email', 'admin@demo.airline'); mp.fill('#password', 'AdminDemo2026!'); mp.click('button[type=submit]'); mp.wait_for_selector('#signout:not([hidden])')
    mp.goto(BASE + 'admin.html'); mp.wait_for_selector('.tiles'); mp.screenshot(path=f'{OUT}/15-mobile-admin.png', full_page=True)
    overflow = mp.evaluate('document.documentElement.scrollWidth > document.documentElement.clientWidth')
    note('mobile admin page has horizontal page scroll:', overflow)
    for name in ['admin-flights.html', 'admin-reservations.html', 'my-bookings.html']:
        mp.goto(BASE + name); mp.wait_for_timeout(500); note(f'mobile {name} horizontal page scroll:', mp.evaluate('document.documentElement.scrollWidth > document.documentElement.clientWidth'))
    note('console errors:', errors or 'none')
    open(f'{ROOT}/evidence/{stage}/e2e-admin-run.txt', 'w').write('\n'.join(log) + '\n')
    b.close()
