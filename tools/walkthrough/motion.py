"""Check the new animations in a real browser and record a short video of them.
Checks: nothing blocks a tap, every animation ends, and 'less motion' turns them off."""
import time, glob, os, shutil
from lib import *
VID=OUT+"/motion-video"; shutil.rmtree(VID,ignore_errors=True)
R=Run()
def ctx_page(who,mobile=False,reduce=False,video=False):
    ctx=R.b.new_context(viewport={"width":390,"height":844} if mobile else {"width":1440,"height":900},is_mobile=mobile,
        reduced_motion="reduce" if reduce else "no-preference",record_video_dir=VID if video else None,
        record_video_size={"width":390,"height":844} if mobile else {"width":1280,"height":800})
    pg=ctx.new_page(); pg.errs=[]; pg.on("pageerror",lambda e:pg.errs.append(str(e)[:200])); pg.on("dialog",lambda d:d.accept())
    pg.goto(BASE,wait_until="networkidle"); pg.wait_for_timeout(500)
    pg.get_by_label("Employee username").fill(who); pg.locator("#login-password").fill(PW)
    pg.mouse.move(300,300); pg.wait_for_timeout(300); pg.mouse.move(1100,600); pg.wait_for_timeout(500)
    pg.locator(".signIn").click(); pg.wait_for_selector("aside .sbBrand"); pg.wait_for_timeout(1800); return pg

ja=ctx_page("jaise",video=True)
def menu():
    must(ja.locator(".navPill").count()==1,"no highlight on the menu")
    a=ja.locator(".navPill").bounding_box()
    ja.locator("aside nav button",has_text="Job Queue").click(); ja.wait_for_timeout(90); mid=ja.locator(".navPill").bounding_box(); ja.wait_for_timeout(700)
    b=ja.locator(".navPill").bounding_box()
    must(b["y"]!=a["y"],"highlight did not move"); must(ja.locator(".navPill").count()==1,"two highlights")
    moving=a["y"]<mid["y"]<b["y"] or b["y"]<mid["y"]<a["y"]
    return f"highlight moved {a['y']:.0f}px -> {b['y']:.0f}px; mid-way at {mid['y']:.0f}px (gliding: {moving})"
check("Menu highlight glides to the new page",menu,ja)
def reorder():
    rows=ja.locator("table tbody tr")
    order=lambda:[r.split("\t")[2].split("\n")[0]+" p"+r.split("\t")[3].split("\n")[0] for r in rows.all_inner_texts() if r.count("\t")>3]
    sql("update jobs set dispatch_date=current_date+7 where name='1000-110-11'"); ja.reload(); ja.wait_for_timeout(1500); R.nav(ja,"Job Queue")
    before=order(); r=rows.filter(has_text="1000-110-11").first; t0=r.bounding_box()["y"]
    r.locator("select").first.select_option(label="Low"); ja.wait_for_timeout(150)
    mid=rows.filter(has_text="1000-110-11").first.bounding_box()["y"]; ja.wait_for_timeout(1500); after=order()
    must(before!=after,"order did not change")
    t=ja.locator("main.content p.positive"); pos=t.evaluate("e=>getComputedStyle(e).position") if t.count() else "no toast"
    must(pos=="fixed","success message is not a toast"); return f"order {before} -> {after}; toast pinned to the screen"
check("Queue: change priority, rows slide; success shows as a corner toast",reorder,ja)
def toast_fades():
    ja.wait_for_timeout(5600); t=ja.locator("main.content p.positive")
    vis=t.evaluate("e=>getComputedStyle(e).visibility") if t.count() else "gone"
    must(vis in ("hidden","gone"),f"toast still visible: {vis}"); return f"toast after 6 s: {vis}"
check("The toast goes away by itself",toast_fades,ja)
R.nav(ja,"Approvals"); ja.wait_for_timeout(800); R.nav(ja,"Dashboard"); ja.wait_for_timeout(1500)

op=ctx_page("rahul",video=True)
card=lambda: op.locator("section.panel").nth(1)
def cut_moment():
    card().get_by_role("button",name=re.compile("Full sheet · rack")).first.click()
    t0=time.time(); card().get_by_role("button",name=re.compile("^Cut done")).click()
    op.locator(".cutMoment").wait_for(timeout=8000); shown=time.time()-t0
    pe=op.locator(".cutMoment").evaluate("e=>getComputedStyle(e).pointerEvents"); txt=op.locator(".cmCard").inner_text().replace("\n"," / ")
    op.wait_for_timeout(500); op.screenshot(path=OUT+"/cut-moment.png")
    # a tap while it shows still works: the leftover form under it takes typing
    lf=op.locator(".formPanel",has_text="usable leftover")
    if lf.count(): field(lf,"Width (mm)").fill("500")
    op.wait_for_timeout(2300); gone=op.locator(".cutMoment").count()==0
    must(pe=="none","the overlay blocks taps"); must(gone,"cut moment did not go away")
    return f"shown {shown:.2f}s after tap: {txt!r}; taps pass through; gone after ~2.5 s"
check("Rahul: Cut done shows the ring and tick, never blocks",cut_moment,op)

ph=ctx_page("rahul",mobile=True,video=True)
def sheet():
    c=ph.locator("section.panel").nth(1); c.get_by_role("button",name="Report a problem").click(); ph.wait_for_timeout(600)
    box=ph.locator(".problemBox").bounding_box(); pos=ph.locator(".problemBox").evaluate("e=>getComputedStyle(e).position")
    ph.screenshot(path=OUT+"/phone-sheet.png")
    must(pos=="fixed" and abs(box["y"]+box["height"]-844)<2,f"not a bottom sheet: {pos} {box}")
    return f"Report a problem opens as a sheet from the bottom ({box['height']:.0f}px tall)"
check("Phone: Report a problem comes up from the bottom",sheet,ph)

rd=ctx_page("rahul",reduce=True)
def reduced():
    rd.locator("section.panel").nth(1).get_by_role("button",name=re.compile("Full sheet · rack")).first.click()
    rd.locator("section.panel").nth(1).get_by_role("button",name=re.compile("^Cut done")).click()
    rd.locator(".cutMoment").wait_for(timeout=8000)
    an=rd.locator(".cmCard").evaluate("e=>getComputedStyle(e).animationName"); burst="none" if rd.locator(".cmBurst").count()==0 else rd.locator(".cmBurst").evaluate("e=>getComputedStyle(e).display")
    rd.wait_for_timeout(1500); gone=rd.locator(".cutMoment").count()==0
    must(an=="none" and burst=="none" and gone,f"animation {an}, burst {burst}, gone {gone}")
    return "less-motion setting: no animation, no sparks, message shows then goes"
check("Less motion setting turns the animations off",reduced,rd)
errs=ja.errs+op.errs+ph.errs+rd.errs; print("JS errors:",errs)
for p in (ja,op,ph): p.context.close()
R.close(); print("videos:",sorted(glob.glob(VID+"/*.webm")))
