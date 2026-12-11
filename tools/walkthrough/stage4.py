from lib import *
R=Run(); pg=R.as_("aneesh")
lefts=sql("select name||' '||material||' '||thickness_mm||' '||width_mm||'x'||length_mm from leftovers where status='available' order by id")
print("seeded leftovers:",lefts.replace("\n"," | "))
def fit():
    R.nav(pg,"Leftovers"); pg.get_by_role("tab",name="Find fit").click(); box=pg.locator(".lfTools")
    field(box,"Material").select_option("SS304"); field(box,"Thickness").select_option("1.2")
    field(box,"Part width").fill("380"); field(box,"Part length").fill("590"); box.get_by_role("button",name="Find smallest fit").click(); pg.wait_for_timeout(1000)
    rows=box.locator("tbody tr").all_inner_texts(); must(rows,f"no fit; error {toast_error(pg)}")
    best=rows[0].split("\t")
    # with the 15mm? no: default margin 10mm, the piece must be at least 390 x 600 (either way round)
    w,l=[int(x) for x in re.findall(r"\d+",best[2])[:2]]; must(min(w,l)>=390 and max(w,l)>=600,f"best fit {best} is smaller than part + margin")
    return f"smallest fit {best[0].replace('Smallest fit','').strip()} {w}x{l} for a 380x590 part (+10 mm margin)"
check("Programmer: smallest leftover that fits, with the safety margin",fit,pg)
def cancel():
    R.nav(pg,"Jobs"); row=pg.locator("tr",has_text="2000-310-07")
    row.get_by_role("button",name="Cancel job").click(); pg.get_by_placeholder("Reason (required)").fill("customer cancelled, test")
    pg.get_by_role("button",name=re.compile("^Cancel job$|^Confirm|^Yes")).last.click(); pg.wait_for_timeout(1200)
    c=sql("select cancel_reason from jobs where name='2000-310-07'"); must(c=="customer cancelled, test",f"cancel_reason {c!r} {toast_error(pg)}")
    R.nav(pg,"Job Queue"); q=pg.locator("main.content").inner_text(); must("2000-310-07" not in q,"cancelled job still in the queue")
    return "cancelled with a reason and gone from the queue"
check("Programmer: cancel a job with a reason",cancel,pg)
def backups():
    ad=R.as_("jaise"); R.nav(ad,"Backups"); t=ad.locator("main.content").inner_text()
    must("Backup-FastrackInventory.ps1" in t and "Restore" in t,t[:200]); ad.context.close(); return "shows where backups go and the back up / restore steps"
check("Admin: Backups page",backups)
print("JS errors:",pg.errs); R.close()
