# Every button, tab and link: for each person, open every menu page and press everything on it.
# Fails on a JavaScript error, a server error (5xx) or a page that stops working.
# Buttons that delete, scrap, sign out or restore are not pressed (their confirm is cancelled anyway),
# and a pressed button that only asks "are you sure?" is answered "no".
from lib import *
import json
OUT_JSON=os.path.join(OUT,"buttons.json")
SKIP=re.compile(r"sign out|log ?out|switch employee|delete|remove|restore|scrap|ruined|deactivate|reset password|cancel job|cancel this job|^print$",re.I)
R=Run()
ROLES=["jaise@admin","jithin@manager","aneesh@programmer","franklin@store","amal@designer","prasad@owner","stemil@accountant","rahul@operator"]
import sys
if len(sys.argv)>1: ROLES=sys.argv[1:]   # e.g. python3 buttons.py rahul@operator
CONTROLS="main.content button:visible, main.content [role=tab]:visible, main.content a[href]:visible, .drawer button:visible"
report=[]

def login(who):
    ctx=R.b.new_context(viewport={"width":1440,"height":900},accept_downloads=True)
    ctx.add_init_script("window.print=()=>{window.__printed=(window.__printed||0)+1}")
    pg=ctx.new_page(); pg.errs=[]; pg.bad=[]
    pg.on("pageerror",lambda e:pg.errs.append(str(e)[:200]))
    pg.on("console",lambda m:m.type=="error" and "Failed to load resource" not in m.text and pg.errs.append("console: "+m.text[:200]))
    pg.on("response",lambda r:r.status>=500 and pg.bad.append(f"{r.status} {r.request.method} {r.url.split('/api')[-1][:80]}"))
    pg.on("dialog",lambda d:d.dismiss()); pg.unclickable=[]
    pg.on("download",lambda d:report.append(("download",who,d.suggested_filename)))
    pg.goto(BASE,wait_until="networkidle")
    pg.get_by_label("Employee username").fill(who); pg.locator("#login-password").fill(PW); pg.locator(".signIn").click()
    pg.wait_for_selector("aside .sbBrand"); pg.wait_for_timeout(600); return pg

def key(el):
    t=(el.get_attribute("aria-label") or el.inner_text() or el.get_attribute("title") or "").strip()
    return re.sub(r"\s+"," ",re.sub(r"\d+","#",t))[:60]

def open_page(pg,label):
    pg.keyboard.press("Escape")
    pg.locator("aside nav button",has_text=re.compile("^"+re.escape(label))).first.click(); pg.wait_for_timeout(700)

def press_all(pg,who,label):
    done=set(); pressed=0; skipped=[]
    for _ in range(80):   # a page never has more than this; stops at the first unpressed control
        els=pg.locator(CONTROLS).all(); nxt=None
        for el in els:
            try: k=key(el)
            except Exception: continue
            if not k or k in done: continue
            done.add(k)
            if SKIP.search(k): skipped.append(k); continue
            try:
                if el.is_disabled(): continue
            except Exception: continue
            nxt=(el,k); break
        if not nxt: break
        el,k=nxt
        try: el.click(timeout=3000)
        except Exception as e: pg.unclickable.append(f"{label}: {k}")
        pressed+=1; pg.wait_for_timeout(250)
        # a side panel or menu it opened would cover the next buttons: close it
        if pg.locator(".drawer, .drawerBackdrop").count(): pg.keyboard.press("Escape"); pg.wait_for_timeout(200)
        h=pg.locator("header.topbar h1")
        if not h.count() or h.inner_text().strip()!=label:   # it went to another page: come back
            if not pg.locator("aside nav").count(): raise AssertionError(f"pressing {k!r} left the app")
            open_page(pg,label)
    # the first row of a table opens its detail
    row=pg.locator("main.content tr.invRow:visible, main.content tr[tabindex]:visible").first
    if row.count():
        row.click(); pg.wait_for_timeout(500); pressed+=1
        for el in pg.locator(".drawer button:visible").all()[:8]:
            try:
                k=key(el)
                if SKIP.search(k) or el.is_disabled(): continue
                el.click(timeout=3000); pressed+=1; pg.wait_for_timeout(200)
            except Exception: pass
        pg.keyboard.press("Escape")
    return pressed,skipped

def role(who):
    def f():
        pg=login(who); pages=[t.strip() for t in pg.locator("aside nav button .navLabel").all_inner_texts()]; total=0; problems=[]
        # the top bar: bell, search, the user menu
        for sel in ["[aria-label^='Notifications']",".menuBtn"]:
            b=pg.locator(sel).first
            if b.count() and b.is_visible(): b.click(); pg.wait_for_timeout(300); pg.keyboard.press("Escape"); total+=1
        for label in pages:
            open_page(pg,label); e0,b0=len(pg.errs),len(pg.bad)
            try: n,sk=press_all(pg,who,label)
            except Exception as e: problems.append(f"{label}: {str(e)[:160]}"); continue
            total+=n; report.append(("page",who,label,n,sk))
            if len(pg.errs)>e0 or len(pg.bad)>b0: problems.append(f"{label}: {pg.errs[e0:]} {pg.bad[b0:]}")
            if not pg.locator("aside nav").count(): problems.append(f"{label}: the app stopped"); break
        stuck=pg.unclickable; pg.context.close()
        must(not problems,"; ".join(problems))
        if stuck: print("  covered by something else, not pressed:",stuck[:10],flush=True)
        return f"{len(pages)} pages, {total} buttons/tabs/links pressed, no error"
    return f
for who in ROLES: check(f"{who}: every button on every page",role(who))
json.dump(report,open(OUT_JSON,"w"),indent=1)
R.close()
