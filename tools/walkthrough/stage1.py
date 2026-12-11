from lib import *
R=Run(); pg=R.as_("jithin")
# 1 Receive sheets
def receive():
    R.nav(pg,"Receive Sheets")
    f=pg.locator("section.formPanel")
    field(f,"Company").select_option(label="Fastrack Metallic") if field(f,"Company").locator("option",has_text="Fastrack Metallic").count() else None
    field(f,"Material").select_option("SS304"); field(f,"Thickness (mm)").select_option("1.2")
    field(f,"Size").select_option("4x8"); field(f,"Rack").select_option("A0"); field(f,"Quantity").fill("3")
    field(f,"Delivery note / remark").fill("DN-TEST-1")
    before=stock(1,'SS304',1.2,'4x8','A0'); pg.get_by_role("button",name="Add full sheets").click(); pg.wait_for_timeout(1200)
    after=stock(1,'SS304',1.2,'4x8','A0'); must(after=="15/0",f"A0 went {before} -> {after}, expected 15/0; errors {toast_error(pg)}"); return f"A0 {before} -> {after}"
check("Receive 3 sheets into A0",receive,pg)
# 2 Void (Correct) the receipt from History
def void():
    R.nav(pg,"History")
    must(pg.locator("tr",has_text="DN-TEST-1").count()==1,"the delivery note DN-TEST-1 is not shown in History")
    row=pg.locator("tr",has_text="DN-TEST-1").first
    row.get_by_role("button",name="Correct").click(); pg.wait_for_timeout(400)
    btns=pg.get_by_role("button").all_inner_texts()
    inp=pg.locator("input[placeholder*='eason' i], textarea, input").filter(has_not=pg.locator("[type=checkbox]"))
    pg.get_by_placeholder(re.compile("reason|why",re.I)).first.fill("Put into wrong rack, test")
    cand=[b for b in btns if re.search("confirm|take off|remove|void|correct",b,re.I)]
    pg.get_by_role("button",name=re.compile("take|confirm|void|remove",re.I)).first.click(); pg.wait_for_timeout(1200)
    after=stock(1,'SS304',1.2,'4x8','A0'); v=sql("select count(*) from stock_transactions where voided_at is not null ")
    must(after=="12/0" and v=="1",f"after void A0={after}, voided rows={v}, errors {toast_error(pg)}, buttons {cand}"); return f"A0 back to {after}"
check("Correct (void) that receipt with a reason",void,pg)
def menu():
    names=[t.strip() for t in pg.locator("aside nav button").all_inner_texts()]
    must("Issue Sheets" not in names and "Settle Issues" not in names,f"menu still has {names}"); return "Issue Sheets and Settle Issues are off the menu"
check("Old issue pages are gone from the menu",menu,pg)
print("JS errors:",pg.errs); R.close()
