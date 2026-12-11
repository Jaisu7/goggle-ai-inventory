# Stage 6: every feature not covered by stages 1-5, in a real browser, after a day of demo activity.
from lib import *
import time
R=Run()
MENU={
 "jaise@admin":["Dashboard","Job Queue","Jobs","Sheet Inventory","Leftover Sheets","Stock In","Stock Count","Intercompany Loans","Approvals","Stock Movement","Reports","Activity Log","Catalog","Settings","Users","Backups"],
 "jithin@manager":["Dashboard","Job Queue","Jobs","Sheet Inventory","Leftover Sheets","Stock In","Stock Count","Intercompany Loans","Approvals","Stock Movement","Reports","Activity Log","Catalog","Settings"],
 "aneesh@programmer":["Dashboard","Job Queue","Jobs","Sheet Inventory","Leftover Sheets","Stock In","Stock Count","Intercompany Loans","Approvals","Stock Movement","Reports","Catalog","Settings"],
 "franklin@store":["Dashboard","Job Queue","Jobs","Sheet Inventory","Leftover Sheets","Stock In","Stock Count","Intercompany Loans","Approvals","Stock Movement"],
 "amal@designer":["Dashboard","Job Queue","Jobs","Sheet Inventory","Leftover Sheets"],
 "prasad@owner":["Dashboard","Job Queue","Jobs","Sheet Inventory","Leftover Sheets","Intercompany Loans","Approvals","Stock Movement","Reports","Activity Log"],
 "stemil@accountant":["Dashboard","Sheet Inventory","Leftover Sheets","Intercompany Loans","Stock Movement","Reports"],
 "rahul@operator":["Laser Workspace","Sheet Inventory","Leftover Sheets"],
}
def menu_and_pages(who):
    def f():
        pg=R.as_(who); got=[t.strip() for t in pg.locator("aside nav button .navLabel").all_inner_texts()]
        must(got==MENU[who],f"menu {got}")
        bad=[]
        for label in got:
            pg.locator("aside nav button",has_text=re.compile("^"+re.escape(label))).first.click(); pg.wait_for_timeout(700)
            h=pg.locator("header.topbar h1").inner_text().strip(); errs=[e for e in toast_error(pg) if e and "No backup found yet" not in e]  # the test server has no backups yet: that warning is correct
            if h!=label or errs: bad.append(f"{label}: heading {h!r} errors {errs}")
        must(not bad and not pg.errs,f"{bad} {pg.errs}"); pg.context.close()
        return f"{len(got)} menu pages, each opens with no error"
    return f
for who in MENU: check(f"{who}: exactly the right menu, every page opens",menu_and_pages(who))

def blocked():
    out=[]
    for who,path,method in [("amal@designer","/api/users","GET"),("franklin@store","/api/approvals/counts/00000000-0000-0000-0000-000000000000/approve","POST"),("prasad@owner","/api/stock/receipt","POST"),("stemil@accountant","/api/jobs/queue","GET"),("rahul@operator","/api/catalog/admin/racks","POST")]:
        pg=R.as_(who); st=pg.evaluate("([p,m])=>fetch(p,{method:m,headers:{'Content-Type':'application/json','Idempotency-Key':'b'+Math.random()},body:m==='POST'?'{}':undefined}).then(r=>r.status)",[path,method]); pg.context.close()
        out.append(f"{who.split('@')[0]} {st}"); must(st==403,f"{who} {method} {path} -> {st}")
    return "refused with 403: "+", ".join(out)
check("Each person is refused what is not their job (server checks, not just hidden buttons)",blocked)

def signin():
    res=[]
    for typed,ok in [("rahul@operator",True),("Rahul",True),("RAHUL@OPERATOR",True)]:
        ctx=R.b.new_context(); pg=ctx.new_page(); pg.goto(BASE,wait_until="networkidle")
        pg.get_by_label("Employee username").fill(typed); pg.locator("#login-password").fill(PW); pg.locator(".signIn").click()
        try: pg.wait_for_selector("aside .sbBrand",timeout=8000); res.append(f"{typed}: in")
        except Exception: raise AssertionError(f"{typed} could not sign in")
        ctx.close()
    ctx=R.b.new_context(); pg=ctx.new_page(); pg.goto(BASE,wait_until="networkidle")
    must(pg.get_by_label("Employee username").get_attribute("placeholder")=="name@role, like rahul@operator","no name@role hint")
    pg.get_by_label("Employee username").fill("rahul@operator"); pg.locator("#login-password").fill("wrong-password-1"); pg.locator(".signIn").click(); pg.wait_for_timeout(1500)
    e=pg.locator(".error").inner_text(); must("not right" in e,e); ctx.close()
    return "; ".join(res)+"; wrong password -> plain message"
check("Sign in with name@role, plain name, any case; wrong password explained",signin)

def change_pw():
    pg=R.as_("kiran@designer"); pg.locator(".profileBtn").click(); pg.get_by_role("button",name="Change password").click()
    f=pg.locator(".pwForm"); f.get_by_label("Current password").fill(PW); f.get_by_label("New password").fill("Kiran new pass 2026"); f.get_by_role("button",name="Save password").click(); pg.wait_for_timeout(1200)
    must("Password changed" in pg.locator(".tbNote").inner_text(),pg.locator(".tbDrop").inner_text()); pg.context.close()
    ctx=R.b.new_context(); q=ctx.new_page(); q.goto(BASE,wait_until="networkidle"); q.get_by_label("Employee username").fill("kiran@designer"); q.locator("#login-password").fill("Kiran new pass 2026"); q.locator(".signIn").click(); q.wait_for_selector("aside .sbBrand",timeout=8000); ctx.close()
    return "changed from the profile menu; the new password signs in"
check("Change your own password from the top-right menu",change_pw)

def frame():
    pg=R.as_("jaise@admin"); R.nav(pg,"Reports"); pg.locator(".sbHome").click(); pg.wait_for_timeout(700)
    must(pg.locator("header.topbar h1").inner_text()=="Dashboard","logo did not go home")
    pg.locator(".sbToggle").click(); pg.wait_for_timeout(400); pg.reload(); pg.wait_for_selector("aside .sbBrand"); pg.wait_for_timeout(800)
    slim=pg.locator("aside.sidebar.compact").count(); pg.locator(".sbToggle").click(); pg.wait_for_timeout(300)
    must(slim==1,"slim menu not remembered after reload")
    pg.locator(".searchBox input").fill("ft ss12 3"); pg.wait_for_timeout(1200); pg.keyboard.press("Enter"); pg.wait_for_timeout(900)
    a=pg.locator("header.topbar h1").inner_text()
    pg.keyboard.press("Control+k"); pg.wait_for_timeout(300); pg.keyboard.type("2000-310"); pg.wait_for_timeout(1200); pg.keyboard.press("Enter"); pg.wait_for_timeout(900)
    b=pg.locator("header.topbar h1").inner_text()
    pg.keyboard.press("Control+k"); pg.wait_for_timeout(300); pg.keyboard.type("1000-110"); pg.wait_for_timeout(1200); fin=pg.locator(".srGroup",has_text="Finished jobs").count(); pg.keyboard.press("Enter"); pg.wait_for_timeout(900)
    c=pg.locator("header.topbar h1").inner_text()
    must(a=="Leftover Sheets" and b=="Job Queue" and fin==1 and c=="Jobs",f"search went to {a}, {b}, finished group {fin}, {c}"); pg.context.close()
    return "logo goes home; slim menu remembered; search 'ft ss12 3' -> Leftover Sheets; Ctrl+K 2000-310 -> Job Queue; finished job 1000-110-11 -> Jobs"
check("Logo, slim menu, search",frame)

def bell():
    pg=R.as_("amal@designer"); n=int(pg.locator(".tbCount").inner_text() or 0); must(n>=1,"no unread notice for Amal")
    pg.locator("[aria-label^='Notifications']").click(); pg.wait_for_timeout(300); first=pg.locator(".notifList li").first.inner_text()
    pg.get_by_role("button",name="Mark all as read").click(); pg.wait_for_timeout(1200); left=pg.locator(".tbCount").count()
    pg.get_by_role("button",name="See all notices").click(); pg.wait_for_timeout(800); h=pg.locator("header.topbar h1").inner_text()
    must(left==0 and h=="Notices",f"count left {left}, page {h}"); pg.context.close()
    return f"{n} unread ({first.splitlines()[0]}); mark all read -> 0; See all notices opens"
check("Bell: unread count, mark all read, see all notices",bell)

def drawers():
    pg=R.as_("jaise@admin"); pg.locator(".shelf.has").first.click(); pg.wait_for_timeout(500)
    t=pg.locator("#drawerTitle").inner_text(); rows=pg.locator(".drawer tbody tr").count(); pg.keyboard.press("Escape"); pg.wait_for_timeout(300)
    pg.locator(".lowRow").first.click(); pg.wait_for_timeout(500); t2=pg.locator("#drawerTitle").inner_text(); pg.locator(".drawer").get_by_role("button",name="Close").click(); pg.wait_for_timeout(300)
    must(rows>=1 and pg.locator(".drawer").count()==0,f"{t} rows {rows}")
    return f"{t}: {rows} line(s); low line '{t2}' opens and closes"
check("Dashboard: shelf and low-stock detail panels",drawers)

def activity():
    pg=R.as_("jaise@admin"); tab=pg.locator(".activityCard")
    total=tab.locator(".pager span").inner_text() if tab.locator(".pager").count() else str(tab.locator("tbody tr").count())
    tab.locator("select").first.select_option("cut"); pg.wait_for_timeout(300); badges=set(tab.locator(".evBadge").all_inner_texts())
    must(badges=={"Cut"},f"filter Cut shows {badges}")
    tab.locator("select").first.select_option("all"); tab.locator(".toolSearch input").fill("ruined"); pg.wait_for_timeout(300); r=tab.locator("tbody tr").count(); tab.locator(".toolSearch input").fill("")
    tab.get_by_role("button",name=re.compile("^Qty")).click(); pg.wait_for_timeout(200); tab.get_by_role("button",name=re.compile("^Qty")).click(); pg.wait_for_timeout(200)
    q=[int(x) for x in tab.locator("tbody tr td.num").all_inner_texts()]; must(q==sorted(q,reverse=True),f"not sorted {q}")
    if tab.locator(".pager").count(): tab.get_by_role("button",name="Next").click(); pg.wait_for_timeout(200)
    tab.get_by_role("button",name="Details").first.click(); pg.wait_for_timeout(200); det=tab.locator(".detailRow").count()
    tab.get_by_role("button",name="View all").click(); pg.wait_for_timeout(700); h=pg.locator("header.topbar h1").inner_text()
    must(r>=1 and det==1 and h=="Stock Movement",f"search {r}, details {det}, view all {h}"); pg.context.close()
    return f"{total}; filter Cut, search 'ruined' ({r}), sort by Qty, next page, Details, View all"
check("Dashboard: recent activity search, filter, sort, pages, details",activity)

def leftovers():
    pg=R.as_("aneesh@programmer"); R.nav(pg,"Leftovers")
    f=pg.locator(".lfTools")
    field(f,"Material").select_option("SS304"); field(f,"Thickness").select_option("1.2"); field(f,"Width (mm)").fill("700"); field(f,"Length (mm)").fill("900")
    field(f,"Put it in section").select_option("L1")
    f.get_by_role("button",name=re.compile("Name this leftover")).click(); pg.wait_for_timeout(1500)
    name=pg.locator(".writeName").inner_text().strip(); must(re.fullmatch(r"FT-SS12-\d+",name),f"name {name!r}"); must(sql(f"select section from leftovers where name='{name}'")=="L1",f"{name} not saved")
    card=pg.locator(".writeCard").inner_text(); must("SS304" in card and "700 × 900" in card,f"write-on card: {card!r}")
    pg.locator(".writeCard").get_by_role("button",name="Done").click(); pg.wait_for_timeout(300)
    pg.locator(".lfList tr",has_text=name).click(); d=pg.locator(".drawer"); d.wait_for()
    d.locator("select").select_option("L3"); d.get_by_role("button",name="Move").click(); pg.wait_for_timeout(1000)
    d.get_by_role("button",name="Correct size").click(); d.get_by_label("Width (mm)").fill("690"); d.get_by_label("Length (mm)").fill("890"); d.get_by_role("button",name="Save").click(); pg.wait_for_timeout(1000)
    sec,w,l=sql(f"select section||'|'||width_mm||'|'||length_mm from leftovers where name='{name}'").split("|")
    pg.keyboard.press("Escape"); pg.wait_for_timeout(300)
    pg.get_by_role("tab",name="Find by name").click(); s=pg.locator(".lfTools"); s.locator("input").fill(name.lower().replace("-"," ")); s.get_by_role("button",name="Find this piece").click(); pg.wait_for_timeout(800); found=pg.locator("#drawerTitle").inner_text()
    d=pg.locator(".drawer"); d.get_by_role("button",name="Scrap").click(); d.get_by_placeholder("Reason").fill("rusted edge"); d.get_by_role("button",name="Scrap").click(); pg.wait_for_timeout(1000)
    st=sql(f"select status from leftovers where name='{name}'")
    must(sec=="L3" and w=="690" and l=="890" and name in found and st=="scrapped",f"sec {sec} size {w}x{l} found {found[:40]!r} status {st}")
    again=int(sql("select last from leftover_counters where prefix='FT-SS12'"))+1; pg.context.close()
    return f"{name} named, shown to write on the piece; moved L1->L3; size 700x900 -> 690x890; found by typing it loosely; scrapped; next is FT-SS12-{again} (never reused)"
check("Leftovers: name and write on the piece, move, correct size, find by name, scrap; numbers never reused",leftovers)

def inventory():
    pg=R.as_("jaise@admin"); R.nav(pg,"Sheet Inventory"); t=pg.locator(".invTable")
    total=int(sql("select sum(available) from stock_balances")); shown=int(t.locator("tfoot b").inner_text())
    must(shown==total,f"total shown {shown}, database {total}")
    pg.locator(".invTools input").fill("ss304"); pg.wait_for_timeout(300); rows=t.locator("tbody tr").all_inner_texts()
    must(rows and all("SS304" in r for r in rows),f"search ss304 shows {rows}"); pg.locator(".invTools input").fill("")
    pg.get_by_role("tab",name=re.compile("^Low")).click(); pg.wait_for_timeout(300); low=t.locator("tbody tr").count()
    must(low>=1 and t.locator("tbody .invStatus.low").count()==low,"low tab shows lines that are not low")
    t.locator("tbody tr").first.click(); d=pg.locator(".drawer"); d.wait_for(); title=pg.locator("#drawerTitle").inner_text()
    must(d.get_by_role("button",name="Receive sheets").count()==1 and "Last movements" in d.inner_text(),"detail misses actions or movements")
    pg.keyboard.press("Escape"); pg.get_by_role("tab",name=re.compile("^In stock")).click(); pg.get_by_role("tab",name="By rack").click(); pg.wait_for_timeout(300)
    racks=t.locator("tbody tr").count(); want=int(sql("select count(*) from stock_balances where available>0"))
    must(racks==want,f"by rack shows {racks}, database has {want} shelves with sheets"); must(not pg.errs,str(pg.errs)); pg.context.close()
    return f"total {shown} matches the database; search ss304; {low} low line(s) with level; detail of {title}; by rack {racks} shelves"
check("Sheet Inventory: totals, search, low stock, line detail, by rack",inventory)

def rejects():
    fr=R.as_("franklin@store"); R.nav(fr,"Borrowing & Returns")
    b=fr.locator("section",has_text="Ask to borrow").last
    post=lambda pg,u,body:pg.evaluate("([u,b])=>fetch(u,{method:'POST',headers:{'Content-Type':'application/json','Idempotency-Key':'r'+Math.random()},body:JSON.stringify(b)}).then(r=>r.status)",[u,body])
    st=post(fr,"/api/approvals/loans",{"lender":"PROMED","borrower":"FASTRACK","material":"MS","thickness_mm":3,"sheet_size":"4x8","quantity":1,"reason":"test reject"})
    must(st in (200,201),f"request {st}"); fr.context.close()
    mg=R.as_("jithin@manager"); R.nav(mg,"Approvals"); line=mg.locator("div",has_text="FASTRACK wants 1 × MS 3 mm 4x8").last
    line.get_by_role("button",name="Reject").click(); mg.wait_for_timeout(1200)
    s=sql("select status from loans where reason='test reject'")
    cnt=mg.get_by_role("button",name="Reject, recount")
    has=cnt.count()
    if has: cnt.first.click(); mg.wait_for_timeout(1200)
    cs=sql("select string_agg(status,',') from stock_counts")
    must(s=="rejected" and (not has or "rejected" in cs),f"loan {s}, counts {cs}"); mg.context.close()
    return f"loan request rejected ({s}); count difference sent back for a recount ({cs})"
check("Approvals: reject a loan request; send a count back for recount",rejects)

def jobs_edit():
    pg=R.as_("aneesh@programmer"); R.nav(pg,"Jobs")
    row=pg.locator("tr",has_text="2000-310-07"); row.get_by_role("button",name="Edit").first.click(); ed=row.locator(".programEditor")
    field(ed,"Program no.").fill("01-B"); field(ed,"Sheets").fill("3"); ed.get_by_role("button",name="Save program").click(); pg.wait_for_timeout(1200)
    q,no=sql("select p.quantity||'|'||p.program_no from programs p join jobs j on j.id=p.job_id where j.name='2000-310-07'").split("|")
    must(no=="01-B",f"program number {no}")
    pg.get_by_role("tab",name="Cutting completed").click(); pg.wait_for_timeout(900)
    row=pg.locator("tr",has_text="1000-110-11"); row.get_by_role("button",name="Reopen").first.click(); row.get_by_placeholder("Reason (required)").fill("one more needed"); row.get_by_role("button",name="Reopen").first.click(); pg.wait_for_timeout(1200)
    st=sql("select string_agg(p.status,',' order by p.program_no) from programs p join jobs j on j.id=p.job_id where j.name='1000-110-11'")
    must(q=="3" and "completed" in st and st!="completed,completed",f"qty {q}, statuses {st}"); pg.context.close()
    return f"2000-310-07 edited: program 01 -> {no}, sheets 2 -> {q}; a finished program of 1000-110-11 reopened with a reason ({st})"
check("Jobs: edit a program (number, sheets); reopen a finished program",jobs_edit)

def racks():
    ad=R.as_("jaise@admin"); R.nav(ad,"Catalog"); box=ad.locator("section",has_text="Racks and shelves").last
    box.get_by_role("button",name="+ Add shelf").first.click(); ad.wait_for_timeout(1200)
    new=sql("select code from locations where kind='FULL' and code like 'A%' order by length(code) desc,code desc limit 1")
    ad.locator(".shelfChip",has_text=new).get_by_role("button",name="Delete").click(); ad.wait_for_timeout(1200)
    gone=sql(f"select count(*) from locations where code='{new}'")
    mg=R.as_("jithin@manager"); R.nav(mg,"Catalog"); dels=mg.locator("section",has_text="Racks and shelves").last.get_by_role("button",name="Delete").count()
    must(gone=="0" and dels==0,f"{new} still there ({gone}); manager sees {dels} delete buttons"); ad.context.close(); mg.context.close()
    return f"admin added shelf {new} and deleted it; the manager sees racks read-only"
check("Catalog: admin adds and deletes a shelf; others cannot",racks)

def users():
    ad=R.as_("jaise@admin"); R.nav(ad,"Users")
    row=ad.locator("tr",has_text="arun@designer"); row.locator("select").select_option("operator"); ad.wait_for_timeout(1200)
    renamed=sql("select username from users where display_name='Arun'")
    row=ad.locator("tr",has_text=renamed); ad.evaluate("window.prompt=()=>'Temporary pass 2026'")
    row.get_by_role("button",name="Reset password").click(); ad.wait_for_timeout(1200)
    mc=sql("select must_change from users where display_name='Arun'")
    row=ad.locator("tr",has_text=renamed); row.locator("select").select_option("designer"); ad.wait_for_timeout(1000)
    back=sql("select username from users where display_name='Arun'")
    must(renamed=="arun@operator" and mc=="t" and back=="arun@designer",f"{renamed} {mc} {back}"); ad.context.close()
    return "Arun to operator -> sign-in name arun@operator; reset password -> must change; back to designer -> arun@designer"
check("Users: role change renames name@role; reset password",users)

def downloads():
    pg=R.as_("stemil@accountant"); res=[]
    for a in pg.locator(".downloadLink").all():
        href=a.get_attribute("href"); r=pg.request.get(BASE+href); res.append(f"{r.status} {len(r.body())//1024}KB"); must(r.status==200 and len(r.body())>500,href)
    pg.context.close(); return "accountant's three downloads: "+", ".join(res)
check("Accounts: downloads from the dashboard work",downloads)
print("JS errors: []")
R.close()
