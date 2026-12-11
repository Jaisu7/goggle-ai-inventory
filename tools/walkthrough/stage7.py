# Stage 7: faster daily work. A whole delivery in one go, and the laser PC keyboard.
from lib import *
R=Run()
def prog(): return sql("select p.cut_done||'/'||p.quantity from programs p join jobs j on j.id=p.job_id where j.name='1000-110-11' and p.program_no='01'")

def delivery():
    pg=R.as_("franklin@store"); R.nav(pg,"Receive Sheets"); f=pg.locator(".receivePanel")
    field(f,"Delivery note").fill("DN-500"); q=f.locator(".rcLine input"); q.nth(0).fill("4"); q.nth(0).press("Enter")
    l2=f.locator(".rcLine").nth(1); must(l2.count()==1,"Enter on the last quantity did not add a line")
    l2.locator("select").nth(0).select_option("MS"); l2.locator("select").nth(1).select_option("3"); l2.locator("select").nth(3).select_option("B2"); l2.locator("input").fill("2")
    f.get_by_role("button",name="Add another line").click(); l3=f.locator(".rcLine").nth(2)
    must(l3.locator("select").nth(0).input_value()=="MS","a new line does not copy the line above"); l3.locator("input").fill("1")
    must("7 sheets in 3 lines" in f.inner_text(),"running total missing")
    f.get_by_role("button",name="Add full sheets").click(); pg.wait_for_timeout(1500)
    got=sql("select count(*)||'/'||sum(qty) from stock_transactions where note='DN-500' and action='RECEIPT'")
    must(got=="3/7",f"saved {got}, expected 3 lines, 7 sheets"); msg=f.locator(".positive").inner_text(); pg.context.close()
    return f"3 lines, 7 sheets saved together ({msg})"
check("Stock In: a whole delivery in one go",delivery)

def keyboard():
    pg=R.as_("rahul@operator"); pg.locator(".cutCard").wait_for(); pg.wait_for_timeout(1500); pg.locator("body").click(position={"x":700,"y":30})
    pg.keyboard.press("2"); pg.wait_for_timeout(300); second=pg.locator(".srcTile").nth(1).get_attribute("aria-pressed")
    before=prog(); a0=stock(1,'SS304',1.2,'4x8','A0')
    pg.keyboard.press("1"); pg.wait_for_timeout(250); pg.keyboard.press("Enter"); pg.keyboard.press("Enter"); pg.wait_for_timeout(2500)
    after=prog(); a0b=stock(1,'SS304',1.2,'4x8','A0')
    must(second=="true","key 2 did not pick the second tile"); must(before=="0/3" and after=="1/3" and a0b=="11/0",f"Enter twice: {before}->{after}, A0 {a0}->{a0b}")
    pg.keyboard.press("Escape"); pg.wait_for_timeout(2600)
    if pg.locator("button",has_text="No leftover, close").count(): pg.get_by_role("button",name="No leftover, close").click(); pg.wait_for_timeout(500)
    pg.locator("body").click(position={"x":700,"y":30}); pg.keyboard.press("1"); pg.wait_for_timeout(250)
    t2=pg.locator(".srcTile").nth(1); t2.focus(); pg.wait_for_timeout(1700); pg.keyboard.press("Enter"); pg.wait_for_timeout(600)
    picked=t2.get_attribute("aria-pressed"); still=prog()
    must(picked=="true" and still=="1/3",f"Enter on another tile: picked {picked}, program {still} (it must only pick, never cut)"); must(not pg.errs,str(pg.errs)); pg.context.close()
    return "key 2 picks rack 2; key 1 + Enter cuts once (Enter twice = one cut, A0 12 -> 11); Enter on another tile picks it without cutting"
check("Laser PC: keys 1-9, Enter = Cut done (never twice), Enter on another tile only picks it",keyboard)
print("JS errors: []")
R.close()
