import subprocess, re, traceback, json, os
OUT=os.path.join(os.path.dirname(os.path.abspath(__file__)),"out"); os.makedirs(OUT,exist_ok=True)  # screenshots, ignored by git
from playwright.sync_api import sync_playwright, expect
BASE="http://127.0.0.1:3001"; PW="DemoPass2026!"
RESULTS=[]
def sql(q):
    return subprocess.run(["psql","-h","127.0.0.1","-U","postgres","-d","feat_test","-Atc",q],capture_output=True,text=True).stdout.strip()
def stock(co,mat,th,size,rack):
    r=sql(f"select available||'/'||issued from stock_balances where company_id={co} and material='{mat}' and thickness_mm={th} and sheet_size='{size}' and location_code='{rack}'")
    return r or "none"
class Run:
    def __init__(s): s.p=sync_playwright().start(); s.b=s.p.chromium.launch(executable_path=os.environ.get("E2E_CHROME_PATH","/usr/bin/google-chrome"),args=["--no-sandbox"])
    def as_(s,who,mobile=False):
        ctx=s.b.new_context(viewport={"width":390,"height":844} if mobile else {"width":1440,"height":900},is_mobile=mobile,accept_downloads=True)
        pg=ctx.new_page(); pg.errs=[]
        pg.on("pageerror",lambda e:pg.errs.append(str(e)[:200]))
        pg.on("dialog",lambda d:d.accept())
        pg.goto(BASE,wait_until="networkidle")
        pg.get_by_label("Employee username").fill(who); pg.locator("#login-password").fill(PW); pg.locator(".signIn").click()
        pg.wait_for_selector("aside .sbBrand"); pg.wait_for_timeout(600); return pg
    # The menu shows new names for some pages (7 Dec 2026). Notices open from the bell; Import is a tab in Stock In.
    LABEL={"Full Sheets":"Sheet Inventory","Leftovers":"Leftover Sheets","Receive Sheets":"Stock In","History":"Stock Movement","Borrowing & Returns":"Intercompany Loans"}
    def nav(s,pg,name):
        if name=="Notices":
            pg.locator("[aria-label^='Notifications']").click(); pg.get_by_role("button",name="See all notices").click(); pg.wait_for_timeout(900); return
        if name=="Import Stock":
            s.nav(pg,"Receive Sheets"); pg.get_by_role("tab",name="Import from Excel").click(); pg.wait_for_timeout(900); return
        name=s.LABEL.get(name,name)
        if pg.locator(".menuBtn").is_visible() and not pg.locator("aside.sidebar.open").count(): pg.locator(".menuBtn").click(); pg.wait_for_timeout(400)
        pg.locator("aside nav button",has_text=re.compile("^"+re.escape(name))).first.click(); pg.wait_for_timeout(900)
    def close(s): s.b.close(); s.p.stop()
def check(name,fn,pg=None):
    try:
        detail=fn(); RESULTS.append(("PASS",name,detail or "")); print("PASS",name,detail or "")
    except Exception as e:
        msg=str(e).split("\n")[0][:240]; RESULTS.append(("FAIL",name,msg)); print("FAIL",name,"::",msg)
        if pg:
            try: pg.screenshot(path=f"{OUT}/fail-{re.sub('[^a-z0-9]+','-',name.lower())[:40]}.png",full_page=True)
            except Exception: pass
def must(cond,msg):
    if not cond: raise AssertionError(msg)
def toast_error(pg):
    e=pg.locator("p.error, .error").all_inner_texts(); return [x for x in e if x.strip()]
def field(scope,label):
    """The input or select inside the <label> whose text starts with `label`."""
    return scope.locator("label",has_text=re.compile("^\\s*"+re.escape(label))).locator("select, input, textarea").first
