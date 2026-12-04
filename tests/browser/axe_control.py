import os
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
from playwright.sync_api import sync_playwright
BASE='http://localhost:3000/'; AXE=os.environ.get('AXE_PATH', ROOT + '/node_modules/axe-core/axe.min.js')
with sync_playwright() as p:
    b=p.chromium.launch(); ctx=b.new_context(bypass_csp=True); pg=ctx.new_page(); pg.goto(BASE); pg.wait_for_timeout(500); pg.add_script_tag(path=AXE)
    pg.evaluate("""() => { const d = document.createElement('div'); d.innerHTML = '<img src="x.png"><button></button><p style="color:#bbb;background:#fff">low contrast text</p><input type="text">'; document.querySelector('main').appendChild(d); }""")
    res=pg.evaluate("axe.run(document, {runOnly:{type:'tag',values:['wcag2a','wcag2aa']}}).then(r => r.violations.map(v => v.id))")
    print('control (deliberately broken markup) detected:', sorted(res))
    b.close()
