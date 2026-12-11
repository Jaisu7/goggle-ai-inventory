from lib import *
R=Run()
P01="5b6480a6"; 
def prog(job,no): return sql(f"select p.cut_done||'/'||p.quantity||' '||p.status from programs p join jobs j on j.id=p.job_id where j.name='{job}' and p.program_no='{no}'")
op=R.as_("rahul",mobile=True)
card=lambda: op.locator("section.panel").nth(1)
def ok(pg): pg.locator(".positive").first.wait_for(timeout=15000)
def cut1():
    must("1000-110-11" in card().inner_text() and "Program 01" in card().inner_text(),"CUT THIS FIRST is not job 1000-110-11 program 01")
    must(stock(1,'SS304',1.2,'4x8','A0')=="12/0","stock changed before any cut")
    card().get_by_role("button",name=re.compile("Full sheet · rack A0")).click()
    card().get_by_role("button",name=re.compile("^Cut done")).click(); ok(op)
    lf=op.locator(".formPanel",has_text="usable leftover"); field(lf,"Width (mm)").fill("600"); field(lf,"Length (mm)").fill("1200")
    lf.get_by_role("button",name=re.compile("Name this leftover")).click(); op.locator(".writeCard").wait_for(timeout=15000)
    name=op.locator(".writeName").inner_text().strip(); must(re.fullmatch(r"FT-SS12-\d+",name),f"name {name!r} is not FT-SS12-n")
    p=prog('1000-110-11','01'); s=stock(1,'SS304',1.2,'4x8','A0'); must(p.startswith("1/3") and s=="11/0",f"program {p}, A0 {s}")
    return f"one tap: sheet 1 of 3 cut, A0 12 -> 11 (nothing 'issued'); leftover {name} shown to write on the piece"
check("Phone: Cut done from rack A0, name the leftover",cut1,op)
def from_leftover():
    op.reload(); op.wait_for_timeout(1500)
    field(op,"Or type the name written on a leftover").fill("ft ss12 2")
    card().get_by_role("button",name=re.compile("^Cut done")).click(); ok(op)
    st=sql("select status from leftovers where name='FT-SS12-2'"); p=prog('1000-110-11','01'); s=stock(1,'SS304',1.2,'4x8','A0')
    must(st=="used" and p.startswith("2/3") and s=="11/0",f"FT-SS12-2 {st}, program {p}, A0 {s}")
    nl=op.get_by_role("button",name="No leftover, close")
    if nl.count(): nl.click()
    return "typed 'ft ss12 2': FT-SS12-2 used, 2 of 3 cut, full-sheet stock untouched"
check("Phone: Cut done from a typed leftover",from_leftover,op)
def ruined():
    card().get_by_role("button",name=re.compile("Full sheet · rack A0")).click()
    card().get_by_role("button",name=re.compile("^Sheet ruined")).click()
    op.locator("input[placeholder*='head crashed']").fill("head crashed, test"); op.get_by_role("button",name="Confirm: sheet ruined").click(); op.wait_for_timeout(1500)
    s=stock(1,'SS304',1.2,'4x8','A0'); sc=sql("select count(*) from stock_transactions where action='SCRAP'"); p=prog('1000-110-11','01')
    must(s=="10/0" and sc=="1" and p.startswith("2/3"),f"A0 {s}, scrap rows {sc}, program {p}")
    return "ruined sheet off stock (A0 10), recorded as scrap, still 2 of 3"
check("Phone: a ruined sheet comes off stock but is not counted",ruined,op)
mg=R.as_("jithin")
def cross():
    R.nav(mg,"Job Queue"); row=mg.locator(".qCard",has_text="2000-310-07")
    row.get_by_role("button",name="Cut done…").click(); mg.wait_for_timeout(1200)
    sel=field(mg.locator("main.content"),"Sheet came from"); opts=sel.evaluate("e=>[...e.options].map(o=>o.text)")
    must(any("other company" in o for o in opts),f"options {opts}")
    warn=mg.locator(".crossWarn").inner_text()
    mg.get_by_role("button",name=re.compile("Cut done: loan from")).click(); mg.wait_for_timeout(1500)
    l=sql("select status||' '||qty||' from_laser='||from_laser from loans order by id desc limit 1"); c3=stock(1,'SS316',2,'5x10','C3'); p=prog('2000-310-07','01')
    must(l=="open 1 from_laser=true" and c3=="3/0" and p.startswith("1/2"),f"loan {l}, C3 {c3}, program {p}, errors {toast_error(mg)}")
    return f"warning shown, cut recorded, loan PROMED<-FASTRACK opened, C3 4 -> 3"
check("Queue: Cut done from the other company's rack becomes a loan",cross,mg)
def finish_job():
    op.reload(); op.wait_for_timeout(1500)
    card().get_by_role("button",name=re.compile("Full sheet · rack A0")).click(); card().get_by_role("button",name=re.compile("^Cut done")).click(); ok(op)
    nl=op.get_by_role("button",name="No leftover, close")
    if nl.count(): nl.click(); op.wait_for_timeout(500)
    op.reload(); op.wait_for_timeout(1500)
    card().get_by_role("button",name=re.compile("Full sheet · rack B2")).click(); card().get_by_role("button",name=re.compile("^Cut done")).click(); ok(op)
    a=prog('1000-110-11','01'); b=prog('1000-110-11','02'); must(a.startswith("3/3") and b.startswith("1/1"),f"P01 {a}, P02 {b}")
    return "P01 3/3 and P02 1/1 completed"
check("Phone: finish job 1000-110-11",finish_job,op)
def notice():
    am=R.as_("amal"); R.nav(am,"Notices"); t=am.locator("main.content").inner_text()
    must("1000-110-11" in t,f"Amal's notices: {t[:200]}"); 
    jobs_edit=am.locator("text=Add a job").count(); R.nav(am,"Jobs"); jobs_edit=am.locator("text=Add a job").count()
    r=am.evaluate("fetch('/api/jobs',{method:'POST',headers:{'Content-Type':'application/json','Idempotency-Key':'x1'},body:'{}'}).then(r=>r.status)")
    must(jobs_edit==0 and r==403,f"designer sees Add a job: {jobs_edit}, POST /api/jobs -> {r}")
    am.context.close(); return "Amal told the job is finished; Amal cannot add jobs (403)"
check("Designer gets the finish notice and stays view-only",notice)
def accountant():
    ac=R.as_("stemil"); codes={}
    for path in ["/api/stock/receipt","/api/stock/issue","/api/approvals/loans","/api/approvals/counts","/api/import/commit"]:
        codes[path]=ac.evaluate(f"fetch('{path}',{{method:'POST',headers:{{'Content-Type':'application/json','Idempotency-Key':'k'+Math.random()}},body:'{{}}'}}).then(r=>r.status)")
    R.nav(ac,"Borrowing & Returns"); asks=ac.locator("summary",has_text="Ask to borrow").count()
    must(all(v==403 for v in codes.values()) and asks==0,f"{codes}, borrow form shown {asks}"); ac.context.close(); return "every write refused (403), no borrow form"
check("Accountant is read-only",accountant)
def operator_limits():
    c=op.evaluate("fetch('/api/stock/receipt',{method:'POST',headers:{'Content-Type':'application/json','Idempotency-Key':'r'+Math.random()},body:'{}'}).then(r=>r.status)")
    must(c==403,f"operator receipt -> {c}"); return "operator cannot receive stock (403)"
check("Operator cannot receive stock",operator_limits)
def users():
    ad=R.as_("jaise"); R.nav(ad,"Users")
    field(ad,"Full name").fill("Test Operator"); field(ad,"Role").select_option("operator"); sug=field(ad,"Sign-in name").input_value(); must(sug=="test@operator",f"suggested sign-in name {sug}"); field(ad,"Temporary password").fill("TempPass-2026-x")
    ad.get_by_role("button",name="Create account").click(); ad.wait_for_timeout(1000)
    must(sql("select must_change from users where username='test@operator'")=="t","account not created with must-change")
    ctx=R.b.new_context(viewport={"width":390,"height":844},is_mobile=True); n=ctx.new_page(); n.goto(BASE,wait_until="networkidle")
    n.get_by_label("Employee username").fill("test@operator"); n.locator("#login-password").fill("TempPass-2026-x"); n.locator(".signIn").click()
    n.locator("#cp-current").wait_for(timeout=10000); n.locator("#cp-current").fill("TempPass-2026-x"); n.locator("#cp-new").fill("my own long pass 42"); n.locator(".signIn").click()
    n.wait_for_selector("aside .sbBrand",state="attached",timeout=10000); h=n.locator("header.topbar h1").first.inner_text()
    must(h=="Laser Workspace",f"landed on {h}")
    ad.locator("tr",has_text="test@operator").get_by_role("button",name="Deactivate").click(); ad.wait_for_timeout(1000)
    n.reload(); n.wait_for_timeout(1500); out=n.locator("#login-username").count()
    must(out==1,"deactivated person was still signed in"); ctx.close(); ad.context.close()
    return "created -> first sign-in forced password change -> laser screen; deactivated -> thrown out at once"
check("Admin creates, then deactivates an account",users)
def banner():
    mg.route("**/api/**",lambda r:r.abort()); mg.wait_for_timeout(500)
    mg.evaluate("window.dispatchEvent(new Event('offline'))"); R.nav(mg,"Dashboard"); 
    try: mg.locator(".offlineBanner").wait_for(timeout=40000); shown=True
    except Exception: shown=False
    mg.unroute("**/api/**")
    try: mg.locator(".offlineBanner").wait_for(state="detached",timeout=40000); gone=True
    except Exception: gone=False
    must(shown and gone,f"banner shown {shown}, cleared {gone}"); return "banner appears when the server is unreachable and clears when it is back"
check("Connection-lost banner",banner,mg)
def activity():
    R.nav(mg,"Activity Log"); out=[]
    for f in ["Self-approved","Reopened programs","Scrapped sheets","Reserved leftover taken","Receipt corrections"]:
        mg.get_by_role("tab",name=f).click(); mg.wait_for_timeout(700); out.append(f"{f}: {mg.locator('main.content tbody tr').count()}")
        mg.get_by_role("tab",name="Everything").click(); mg.wait_for_timeout(300)
    must(not mg.errs,str(mg.errs)); return "; ".join(out)
check("Activity log one-click filters",activity,mg)
print("JS errors:",op.errs+mg.errs); R.close()
