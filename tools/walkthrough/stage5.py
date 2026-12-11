from lib import *
R=Run()
an=R.as_("aneesh")
def out_alert():
    R.nav(an,"Jobs"); f=an.locator("section.formPanel").first
    field(f,"Job name").fill("OOS-TEST")
    line=an.locator("table.jobLines tbody tr").first; line.locator("input").first.fill("77001")
    sel=line.locator("select"); sel.nth(0).select_option("SS316"); sel.nth(1).select_option("2"); sel.nth(2).select_option("4x8")
    an.get_by_role("button",name="Add job to queue").click(); an.wait_for_timeout(800)
    box=an.locator(".stockAlert"); must(box.count()==1,"no alert shown"); t=box.inner_text()
    must("out of stock" in t.lower(),t); box.screenshot(path=OUT+"/alert.png")
    must(sql("select count(*) from jobs where name='OOS-TEST'")=="0","job was added before confirming")
    an.get_by_role("button",name="Add the job anyway").click(); an.wait_for_timeout(1200)
    must(sql("select count(*) from jobs where name='OOS-TEST'")=="1",f"not added {toast_error(an)}")
    R.nav(an,"Job Queue"); row=an.locator(".qCard",has_text="OOS-TEST"); must("Out of stock" in row.inner_text(),row.inner_text())
    return "alert: "+t.split("\n")[0]+" | "+t.split("\n")[1]+" -> added after confirming; queue line says Out of stock"
check("Adding an out-of-stock job gives an alert first",out_alert,an)
op=R.as_("rahul",mobile=True); card=lambda: op.locator("section.panel").nth(1)
def report():
    card().get_by_role("button",name="Report a problem").click()
    card().get_by_role("button",name="Sheet not in the rack").click(); card().locator("input[placeholder*='Anything']").fill("A0 is empty")
    card().get_by_role("button",name="Send to the office").click(); op.wait_for_timeout(1500)
    must("set aside" in op.locator(".positive").first.inner_text(),op.locator(".positive").first.inner_text()[:200])
    c=card().inner_text(); must(not ("1000-110-11" in c and "Program 01" in c),"the set-aside program is still on the card: "+c[:200])
    held=op.locator("tr",has_text="Set aside"); must(held.count()==1 and "1000-110-11" in held.inner_text(),"no Set aside line in Next in the queue")
    op.screenshot(path=OUT+"/rahul-problem.png",full_page=True)
    pri=op.locator("select",has_text="Urgent").count()
    must(pri==0,"operator sees a priority control")
    return "sent; 1000-110-11 / 01 set aside at the end of the queue, the next program is on the card, office told; no priority control for Rahul"
check("Rahul reports a problem from the laser",report,op)
ja=R.as_("jaise")
def office():
    ja.wait_for_timeout(800); p=ja.locator(".problemsPanel"); must(p.count()==1,"no problems panel on Jaise's dashboard")
    t=p.inner_text(); p.screenshot(path=OUT+"/jaise-problem.png")
    n=sql("select count(*) from notifications n join users u on u.id=n.user_id where u.username='jaise@admin' and n.message like 'Problem at the laser%'")
    p.get_by_role("button",name="Mark solved").click(); ja.wait_for_timeout(1500)
    must(ja.locator(".problemsPanel").count()==0,"panel still there after solving")
    told=sql("select count(*) from notifications n join users u on u.id=n.user_id where u.username='rahul@operator' and n.message like 'Solved:%'")
    must(n=="1" and told=="1",f"jaise notified {n}, rahul told solved {told}")
    return "Jaise saw: "+t.split("\n")[1][:80]+" | marked solved; Rahul told"
check("Office sees it first on the dashboard and marks it solved",office,ja)
def owner():
    rid=sql("select id from programs where status<>'completed' and id not in (select program_id from laser_problems where solved_at is null) limit 1")
    pr=R.as_("prasad"); r=op.evaluate(f"fetch('/api/jobs/programs/{rid}/problem',{{method:'POST',headers:{{'Content-Type':'application/json','Idempotency-Key':'x'+Math.random()}},body:JSON.stringify({{kind:'machine'}})}}).then(r=>r.status)")
    pr.reload(); pr.wait_for_timeout(1500); p=pr.locator(".problemsPanel")
    must(r==200,f"report failed {r}"); must(p.count()==0,"owner must not see problems")
    pr.locator("aside nav button",has_text="Job Queue").click(); pr.wait_for_timeout(1200)
    must(pr.locator(".problemRow").count()==0,"owner sees a problem line in the queue")
    return "Prasad sees no problems on his dashboard or in the queue"
check("Owner does not see problems from the laser",owner)
print("JS errors:",an.errs+op.errs+ja.errs); R.close()
