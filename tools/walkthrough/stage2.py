from lib import *
import openpyxl, os
R=Run()
# ---- Excel import (Jithin)
pg=R.as_("jithin")
def template():
    R.nav(pg,"Import Stock")
    with pg.expect_download() as d: pg.get_by_role("button",name="Download Excel template").click()
    import shutil; p='/tmp/tpl.xlsx'; shutil.copy(d.value.path(),p); wb=openpyxl.load_workbook(p); hdr=[c.value for c in wb.active[1]]
    must(hdr[:6]==['Company','Material','Thickness (mm)','Size','Rack','Quantity'],f"template headers {hdr}"); return f"{d.value.suggested_filename}: {hdr}"
check("Download the Excel template",template,pg)
def mk(path,rows):
    wb=openpyxl.Workbook(); ws=wb.active; ws.append(['Company','Material','Thickness (mm)','Size','Rack','Quantity','Note'])
    for r in rows: ws.append(r)
    wb.save(path); return path
def bad_import():
    before=sql("select sum(available) from stock_balances")
    f=mk("/tmp/bad.xlsx",[["FASTRACK","SS304",1.2,"4x8","A0",2,"ok row"],["NOPE","SS304",1.2,"4x8","A0",1,""],["PROMED","UNOBTANIUM",1.2,"4x8","B5",1,""],["PROMED","MS",3,"4x8","Z9",-4,""]])
    R.nav(pg,"Import Stock"); field(pg,"Excel file").set_input_files(f); pg.wait_for_timeout(1500)
    probs=pg.locator("td.error").all_inner_texts(); rows=pg.locator("tbody tr").all_inner_texts()
    btn=pg.locator("main.content").get_by_role("button",name=re.compile(r"Fix the file|^Import \d")); dis=btn.is_disabled()
    after=sql("select sum(available) from stock_balances")
    must(len(probs)==3 and dis and before==after,f"problems {probs}, import disabled {dis}, stock {before}->{after}")
    return "3 bad rows flagged: "+" | ".join(f"{r.split(chr(9))[0]}: {p}" for r,p in zip([x for x in rows if 'OK' not in x],probs))
check("Bad Excel file: every bad row named, nothing imported",bad_import,pg)
def good_import():
    f=mk("/tmp/good.xlsx",[["FASTRACK","SS304",1.2,"4x8","A0",2,"PO-77"],["PROMED","MS",3,"4x8","B4",1,"PO-77"]])
    R.nav(pg,"Import Stock"); field(pg,"Excel file").set_input_files(f); pg.wait_for_timeout(1500)
    pg.locator("main.content").get_by_role("button",name="Import 3 sheets").click(); pg.wait_for_timeout(1500)
    a=stock(1,'SS304',1.2,'4x8','A0'); b=stock(2,'MS',3,'4x8','B4'); must(a=="14/0" and b=="10/0",f"A0 {a} B4 {b} {toast_error(pg)}"); return f"A0 {a}, B4 {b}"
check("Good Excel file imports",good_import,pg)
pg.close()
# ---- Stock count: Franklin counts, Jithin approves
fr=R.as_("franklin")
mg=R.as_("jithin")
def count():
    R.nav(fr,"Stock Count"); field(fr,"Rack line").select_option(label=re.compile(r"FASTRACK · ALUMINIUM.*A3")) if False else None
    sel=field(fr,"Rack line"); val=sel.evaluate("e=>[...e.options].find(o=>o.text.includes('ALUMINIUM')&&o.text.includes('A3')).value"); sel.select_option(val)
    field(fr,"Sheets you counted").fill("4"); field(fr,"Note").fill("one sheet bent and scrapped by store")
    fr.get_by_role("button",name="Save count").click(); fr.wait_for_timeout(1000)
    st=sql("select status from stock_counts order by id desc limit 1"); s=stock(1,'ALUMINIUM',2,'4x8','A3')
    must(st=="pending" and s=="5/0",f"count status {st}, stock {s}"); return "waiting for approval, stock unchanged at 5"
check("Store counts a rack with a difference",count,fr)
def approve_count():
    R.nav(mg,"Approvals"); line=mg.locator(".reviewLine",has_text="Stock count difference")
    must(line.count()==1,"count not in approvals"); line.get_by_role("button",name="Accept count").click(); mg.wait_for_timeout(1200)
    s=stock(1,'ALUMINIUM',2,'4x8','A3'); must(s=="4/0",f"stock {s}"); return "A3 corrected 5 -> 4"
check("Manager accepts the count",approve_count,mg)
# ---- Loan: Franklin asks, Jithin approves, Franklin repays, Jithin confirms
def ask_loan():
    R.nav(mg,"Approvals")
    R.nav(fr,"Borrowing & Returns"); fr.locator("summary",has_text="Ask to borrow").click()
    field(fr,"Who needs the sheets").select_option(label="PROMED") if field(fr,"Who needs the sheets").locator("option",has_text="PROMED").count() else None
    opts=field(fr,"Who needs the sheets").evaluate("e=>[...e.options].map(o=>o.value+'='+o.text)")
    field(fr,"Who needs the sheets").select_option(index=[i for i,o in enumerate(opts) if 'PROMED' in o.upper()][0])
    field(fr,"Who lends them").select_option(index=[i for i,o in enumerate(opts) if 'FASTRACK' in o.upper()][0])
    field(fr,"Material").select_option("SS304"); field(fr,"Thickness").select_option("1.5"); field(fr,"Size").select_option("4x8")
    field(fr,"Sheets").fill("2"); field(fr,"Why").fill("urgent PROMED job 2000-TEST")
    fr.get_by_role("button",name="Send request").click(); fr.wait_for_timeout(1000)
    st=sql("select status||' '||qty from loans order by id desc limit 1"); must(st=="requested 2",f"loan {st} {toast_error(fr)}"); return st
check("Store asks: PROMED borrows 2 sheets from Fastrack",ask_loan,fr)
def approve_loan():
    line=mg.locator(".reviewLine",has_text="Loan request")
    try: line.wait_for(timeout=6000)
    except Exception: raise AssertionError("manager left on Approvals never saw the new request without reloading")
    line.get_by_role("button",name="Approve").click(); mg.wait_for_timeout(1200)
    a=stock(1,'SS304',1.5,'4x8','A1'); p=sql("select coalesce(sum(available),0) from stock_balances where company_id=2 and material='SS304' and thickness_mm=1.5")
    st=sql("select status from loans order by id desc limit 1"); must(st=="open" and a=="4/0" and p=="2",f"loan {st}, Fastrack A1 {a}, PROMED has {p}")
    return "Fastrack A1 6 -> 4, PROMED now holds 2"
check("Request appears live on open Approvals; approving moves the sheets",approve_loan,mg)
def repay():
    R.nav(fr,"Borrowing & Returns"); row=fr.locator("tr",has_text="Pay back").first
    row.locator("input[type=number]").fill("1"); row.get_by_role("button",name="Pay back").click(); fr.wait_for_timeout(1000)
    st=sql("select status||' pending='||repay_pending_qty from loans order by id desc limit 1"); must("repay_pending pending=1" in st,f"{st} {toast_error(fr)}")
    R.nav(mg,"Approvals"); mg.locator(".reviewLine",has_text="Repayment").get_by_role("button",name="Confirm repayment").click(); mg.wait_for_timeout(1200)
    st2=sql("select status||' repaid='||repaid_qty||'/'||qty from loans order by id desc limit 1")
    must(st2=="open repaid=1/2",f"after confirm {st2} {toast_error(mg)}"); return "partial repayment 1 of 2, still open, ledger says 1 owed"
check("Partial repayment 1 of 2, confirmed",repay,fr)
def ledger():
    R.nav(mg,"Borrowing & Returns"); t=mg.locator(".ledger").inner_text(); must(re.search(r"PROMED owes FASTRACK 1 sheet",t,re.I),t[:200]); return "PROMED owes FASTRACK 1 sheet(s)"
check("Ledger shows who owes what",ledger,mg)
# ---- Reports
def reports():
    R.nav(mg,"Reports"); out=[]
    for k in ["Day","Month","3 months","6 months","Year"]:
        mg.get_by_role("tab",name=k,exact=True).click(); mg.wait_for_timeout(500)
    mg.get_by_role("tab",name="Month",exact=True).click(); mg.wait_for_timeout(700); txt=mg.locator(".reportsPanel").inner_text()
    must("Issued" not in txt and "Returned" not in txt,"old Issue/Return wording on Reports")
    must("Opening stock" in txt and "Sheets ruined" in txt,"Reports misses opening stock or ruined sheets"); out.append("current wording, opening stock shown")
    for name,magic in [("Excel",b"PK"),("PDF",b"%PDF"),("Inventory list (Excel)",b"PK")]:
        with mg.expect_download() as d: mg.get_by_role("link",name=name,exact=True).click()
        data=open(d.value.path(),'rb').read(); must(data[:len(magic)]==magic and len(data)>1500,f"{name} bad file ({len(data)} bytes)"); out.append(f"{name} {len(data)//1024}KB")
    import shutil; shutil.copy(d.value.path(),'/tmp/inv.xlsx'); wb=openpyxl.load_workbook('/tmp/inv.xlsx'); out.append("sheets: "+",".join(wb.sheetnames)); return "; ".join(out)
check("Reports: all periods, Excel, PDF and inventory downloads",reports,mg)
# ---- Catalog + settings
def catalog():
    R.nav(mg,"Catalog"); mg.get_by_placeholder("e.g. BRASS").fill("BRASS"); mg.get_by_role("button",name="Add material").click(); mg.wait_for_timeout(900)
    must(sql("select count(*) from catalog_materials where code='BRASS'")=="1",f"not added {toast_error(mg)}")
    R.nav(mg,"Receive Sheets"); opts=field(mg.locator("section.formPanel"),"Material").evaluate("e=>[...e.options].map(o=>o.value)")
    must("BRASS" in opts,f"BRASS not offered when receiving: {opts}"); return "BRASS added and offered on Receive"
check("Catalog: add a material",catalog,mg)
def settings():
    R.nav(mg,"Settings"); field(mg,"Leftover safety margin").fill("15"); mg.get_by_role("button",name="Save settings").click(); mg.wait_for_timeout(800)
    m=sql("select value from app_settings where key='fit_margin_mm'")
    box=mg.locator("section",has_text="Low-stock level per material")
    field(box,"Material").select_option("SS316"); field(box,"Thickness").select_option("2"); field(box,"Size").select_option("5x10"); field(box,"Warn at or below").fill("5")
    mg.get_by_role("button",name="Save this level").click(); mg.wait_for_timeout(800)
    l=sql("select min_qty from low_stock_levels where material='SS316'")
    R.nav(mg,"Dashboard"); mg.wait_for_timeout(1200)
    row=mg.locator(".lowList li",has_text="SS316 2 mm").filter(has_text="5x10"); amber=row.count()
    must(m.strip('"')=="15" and l=="5" and amber>=1,f"margin {m}, level {l}, SS316 5x10 in the Low stock panel: {amber}"); return "margin 15 mm saved; SS316 2mm 5x10 (4 sheets) now marked low (amber) at level 5"
check("Settings: safety margin and a per-material low-stock level",settings,mg)
print("JS errors:",pg.errs+fr.errs+mg.errs); R.close()
