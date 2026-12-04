import os
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
from playwright.sync_api import sync_playwright
import datetime
BASE='http://localhost:3000/'; day=(datetime.date.today()+datetime.timedelta(days=6)).isoformat()
pages=['index.html','register.html','login.html',f'flights.html?origin=ATL&destination=MIA&date={day}&passengers=1','flight-details.html?id=1','booking.html?id=1&passengers=2','my-bookings.html','admin.html','admin-flights.html','admin-reservations.html','admin-airports.html','admin-aircraft.html']
with sync_playwright() as p:
    b=p.chromium.launch(); ctx=b.new_context(viewport={'width':390,'height':800}); pg=ctx.new_page()
    pg.goto(BASE+'login.html'); pg.fill('#email','admin@demo.airline'); pg.fill('#password','AdminDemo2026!'); pg.click('button[type=submit]'); pg.wait_for_selector('#signout:not([hidden])')
    bad=0
    for name in pages:
        pg.goto(BASE+name); pg.wait_for_timeout(600)
        sw=pg.evaluate('document.documentElement.scrollWidth'); cw=pg.evaluate('document.documentElement.clientWidth')
        print(f'{name.split("?")[0]:24} scrollWidth {sw} / viewport {cw}', 'OVERFLOW' if sw>cw else 'ok'); bad += sw>cw
    print('pages with horizontal page scroll:', bad)
    b.close()
