#!/usr/bin/env python3
"""Drives the real UI with Chromium and saves screenshots. usage: e2e.py <stage> """
import sys, os, datetime
import os
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
from playwright.sync_api import sync_playwright
stage = sys.argv[1]
BASE = 'http://localhost:3000/'
OUT = f'{ROOT}/evidence/{stage}/screenshots'
os.makedirs(OUT, exist_ok=True)
day = (datetime.date.today() + datetime.timedelta(days=6)).isoformat()
log = []
def note(*a):
    s = ' '.join(str(x) for x in a); print(s); log.append(s)

with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={'width': 1200, 'height': 900})
    pg = ctx.new_page()
    errors = []
    pg.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
    pg.on('pageerror', lambda e: errors.append(str(e)))
    shot = lambda name, full=True: pg.screenshot(path=f'{OUT}/{name}.png', full_page=full)

    pg.goto(BASE); pg.wait_for_selector('#origin option[value="ATL"]', state='attached')
    shot('01-home')
    pg.goto(BASE + 'register.html'); shot('02-register')
    pg.fill('#fullName', 'Sam Rivera'); pg.fill('#email', f'sam.{stage}@example.com'); pg.fill('#password', 'Passw0rdDemo!')
    pg.click('button[type=submit]'); pg.wait_for_url('**/index.html'); pg.wait_for_selector('#signout:not([hidden])')
    note('registered and signed in as', pg.inner_text('#who'))

    pg.select_option('#origin', 'ATL'); pg.select_option('#destination', 'MIA'); pg.fill('#date', day); pg.fill('#passengers', '2')
    pg.click('text=Search flights >> nth=-1'); pg.wait_for_selector('.board-row')
    note('search results:', pg.locator('.board-row').count(), 'flight(s)'); shot('03-results')
    pg.click('.board-row a'); pg.wait_for_selector('table'); shot('04-flight-details')
    pg.click('text=Book for 2 passengers'); pg.wait_for_selector('#seatmap .seat')
    for i, (fn, ln, dob) in enumerate([('Sam', 'Rivera', '1999-03-14'), ('Jordan', 'Rivera', '2011-07-02')]):
        pg.fill(f'#fn{i}', fn); pg.fill(f'#ln{i}', ln); pg.fill(f'#dob{i}', dob)
    pg.click('button.seat[aria-label^="Seat 1A,"]'); pg.click('button.seat[aria-label^="Seat 4C,"]')
    pg.fill('#cardNumber', '4111 1111 1111 1111')
    if stage != 'alpha':
        pg.fill('#promoCode', 'EXPIRED20'); pg.click('#promo-apply'); pg.wait_for_selector('#promo-msg:not([hidden])')
        note('expired promo message:', pg.inner_text('#promo-msg'))
        pg.fill('#promoCode', 'WELCOME10'); pg.click('#promo-apply'); pg.wait_for_selector('#promo-msg.ok')
        note('valid promo message:', pg.inner_text('#promo-msg'))
    shot('05-booking-seats')
    total_text = pg.inner_text('#summary-foot'); note('summary footer:', total_text.replace('\n', ' '))
    pg.click('#submit-btn'); pg.wait_for_url('**/confirmation.html?ref=*'); pg.wait_for_selector('.pass')
    ref = pg.url.split('ref=')[1]; note('booking reference', ref, '|', pg.inner_text('.stub').replace('\n', ' '))
    shot('06-confirmation')
    if stage != 'alpha':
        note('confirmation footer:', pg.inner_text('tfoot').replace('\n', ' | ').replace('\t', ' '))
        pg.goto(BASE + 'my-bookings.html'); pg.wait_for_selector('table'); shot('06b-my-bookings')
        pg.click(f'a[href*="{ref}"]'); pg.wait_for_selector('#cancel-start'); pg.click('#cancel-start'); shot('06c-cancel-confirm')
        pg.click('#cancel-yes'); pg.wait_for_selector('.badge.cancelled', state='attached'); note('after cancel:', pg.inner_text('.stub').replace('\n', ' ')); shot('06d-cancelled')

    # validation / error states
    pg.goto(BASE + 'login.html'); pg.click('#signout') if False else None
    pg.goto(BASE + f'flights.html?origin=ATL&destination=MIA&date={(datetime.date.today()+datetime.timedelta(days=500)).isoformat()}&passengers=1')
    pg.wait_for_selector('.empty'); shot('07-no-results'); note('no-results state shown')

    # mobile layout
    mctx = b.new_context(viewport={'width': 390, 'height': 800}, device_scale_factor=2)
    mp = mctx.new_page()
    mp.goto(BASE + f'flights.html?origin=ATL&destination=MIA&date={day}&passengers=1'); mp.wait_for_selector('.board-row')
    mp.screenshot(path=f'{OUT}/08-mobile-results.png', full_page=True)
    note('console errors:', errors or 'none')
    open(f'{ROOT}/evidence/{stage}/e2e-run.txt', 'w').write('\n'.join(log) + '\n')
    b.close()
