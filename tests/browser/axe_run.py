import json, datetime, sys
import os
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
from playwright.sync_api import sync_playwright
BASE='http://localhost:3000/'; AXE=os.environ.get('AXE_PATH', ROOT + '/node_modules/axe-core/axe.min.js')
day=(datetime.date.today()+datetime.timedelta(days=6)).isoformat()
pages=[('index.html','guest'),('register.html','guest'),('login.html','guest'),(f'flights.html?origin=ATL&destination=MIA&date={day}&passengers=1','guest'),
 ('flight-details.html?id=1','guest'),('booking.html?id=2&passengers=2','customer'),('my-bookings.html','customer'),
 ('admin.html','admin'),('admin-flights.html','admin'),('admin-reservations.html','admin'),('admin-airports.html','admin'),('admin-aircraft.html','admin')]
creds={'customer':('customer@demo.airline','CustomerDemo2026!'),'admin':('admin@demo.airline','AdminDemo2026!')}
out=[]; total=0
with sync_playwright() as p:
    b=p.chromium.launch()
    for scheme in ['light','dark']:
        ctxs={}
        for role in ['guest','customer','admin']:
            ctx=b.new_context(viewport={'width':1200,'height':900}, color_scheme=scheme, bypass_csp=True); pg=ctx.new_page()
            if role!='guest':
                pg.goto(BASE+'login.html'); pg.fill('#email',creds[role][0]); pg.fill('#password',creds[role][1]); pg.click('button[type=submit]'); pg.wait_for_selector('#signout:not([hidden])')
            ctxs[role]=pg
        for name,role in pages:
            pg=ctxs[role]; pg.goto(BASE+name); pg.wait_for_timeout(900)
            pg.add_script_tag(path=AXE)
            res=pg.evaluate("axe.run(document, {runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}}).then(r => r.violations.map(v => ({id:v.id, impact:v.impact, help:v.help, nodes:v.nodes.length, sample:v.nodes.slice(0,2).map(n=>n.target.join(' ')+' :: '+(n.any[0]&&n.any[0].message||'').slice(0,110))})))")
            line=f'[{scheme:5}] {name.split("?")[0]:24} violations: {len(res)}'
            out.append(line); print(line)
            for v in res:
                total+=1; msg=f'      - {v["id"]} ({v["impact"]}), {v["nodes"]} node(s): {v["help"]}'; out.append(msg); print(msg)
                for s in v['sample']: out.append('          '+s); print('          '+s)
    b.close()
out.append(f'TOTAL violation types across all pages and both themes: {total}'); print(out[-1])
open(ROOT + '/evidence/production/accessibility-axe.txt','w').write('axe-core WCAG 2.0/2.1 A and AA automated scan (login pages, public pages, customer pages, admin pages; light and dark theme)\n'+'\n'.join(out)+'\n')
