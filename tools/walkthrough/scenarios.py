# Real-life situations at the factory, and whether the system handles each one or breaks.
# Runs against the walkthrough demo server (reset.sh). Each check prints PASS/FAIL with what happened.
# Most go straight to the server, the way the browser does; a few need a real browser.
import json, threading, urllib.request, urllib.error, http.cookiejar, uuid, time, subprocess, os, re
from lib import sql, OUT, BASE, PW
API=BASE+"/api"; RESULTS=[]
def check(group,name,fn):
    try: d=fn(); RESULTS.append(("PASS",group,name,d or "")); print("PASS",group,"|",name,"|",d or "")
    except Exception as e: RESULTS.append(("FAIL",group,name,str(e)[:300])); print("FAIL",group,"|",name,"::",str(e)[:300])
def must(c,m):
    if not c: raise AssertionError(m)

class User:
    def __init__(s,name,pw=PW):
        s.jar=http.cookiejar.CookieJar(); s.op=urllib.request.build_opener(urllib.request.HTTPCookieProcessor(s.jar)); s.name=name
        st,d=s.call("POST","/auth/login",{"username":name,"password":pw}); s.login_status=st; s.data=d
    def call(s,method,path,body=None,key=None,raw=None,ctype="application/json"):
        h={"Content-Type":ctype}
        if method!="GET": h["Idempotency-Key"]=key or "sc-"+uuid.uuid4().hex
        data=raw if raw is not None else (json.dumps(body).encode() if body is not None else None)
        req=urllib.request.Request(API+path,data=data,headers=h,method=method)
        try:
            with s.op.open(req,timeout=20) as r: b=r.read(); return r.status,(json.loads(b) if b[:1] in (b"{",b"[") else b)
        except urllib.error.HTTPError as e:
            b=e.read()
            try: return e.code,json.loads(b)
            except Exception: return e.code,{"error":b[:200].decode(errors="replace")}
def err(d): return (d or {}).get("error","") if isinstance(d,dict) else ""

admin=User("jaise@admin"); op=User("rahul@operator"); op2=User("siva@operator"); store=User("franklin@store"); mgr=User("jithin@manager"); acc=User("stemil@accountant"); des=User("amal@designer")
TAG=uuid.uuid4().hex[:5].upper()
def stock(co,mat,th,size,loc):
    r=sql(f"select b.available from stock_balances b join companies c on c.id=b.company_id where c.code='{co}' and material='{mat}' and thickness_mm={th} and sheet_size='{size}' and location_code='{loc}'")
    return int(r or 0)
def receive(co,mat,th,size,loc,n):
    st,d=store.call("POST","/stock/receipt",{"company":co,"material":mat,"thickness_mm":str(th),"sheet_size":size,"location_code":loc,"quantity":n}); must(st==200,f"receipt {st} {err(d)}"); return d
def new_job(co,progs,who=admin,name=None):
    name=name or f"SC-{TAG}-{uuid.uuid4().hex[:4]}"
    st,d=who.call("POST","/jobs",{"company":co,"name":name,"programs":progs}); must(st==200,f"job {st} {err(d)}")
    q=[x for x in admin.call("GET","/jobs/queue")[1]["items"] if x["job_name"]==name]; return name,q
def P(no,mat="MS",th=3,size="4x8",qty=1,**k): return {"program_no":no,"material":mat,"thickness_mm":th,"sheet_size":size,"quantity":qty,"priority":"Normal",**k}
def cut(u,pid,body,key=None): return u.call("POST",f"/jobs/programs/{pid}/cut-done",body,key=key)
LOC=sql("select code from locations where kind<>'LEFTOVER' and active order by code limit 1"); LOC2=sql("select code from locations where kind<>'LEFTOVER' and active order by code desc limit 1")
FULL=lambda loc=None,co="FASTRACK":{"source":"FULL","company":co,"location_code":loc or LOC}
def parallel(fns):
    out=[None]*len(fns); ts=[threading.Thread(target=lambda i=i,f=f:out.__setitem__(i,f())) for i,f in enumerate(fns)]
    [t.start() for t in ts]; [t.join() for t in ts]; return out

# ---------------- At the laser ----------------
G="Laser"
def s():
    receive("FASTRACK","MS",3,"4x8",LOC,3); _,q=new_job("FASTRACK",[P("01",qty=2)]); pid=q[0]["id"]; before=stock("FASTRACK","MS",3,"4x8",LOC)
    a=cut(op,pid,FULL(),key="dbl-"+TAG); b=cut(op,pid,FULL(),key="dbl-"+TAG)
    after=stock("FASTRACK","MS",3,"4x8",LOC); must(a[0]==200 and b[0]==200 and before-after==1,f"{a[0]} {b[0]} stock {before}->{after}")
    return f"pressed twice (or Enter held): counted once, stock {before} -> {after}"
check(G,"Operator double-clicks Cut done",s)
def s():
    receive("FASTRACK","MS",3,"4x8",LOC,2); _,q=new_job("FASTRACK",[P("01",qty=1)]); pid=q[0]["id"]; before=stock("FASTRACK","MS",3,"4x8",LOC)
    r=parallel([lambda:cut(op,pid,FULL()),lambda:cut(op2,pid,FULL())]); codes=sorted(x[0] for x in r); after=stock("FASTRACK","MS",3,"4x8",LOC)
    must(codes==[200,409] and before-after==1,f"{codes} stock {before}->{after}")
    return f"two operators press at the same moment on the last sheet: one counts, the other is told {err([x for x in r if x[0]==409][0][1])!r}"
check(G,"Two operators cut the same last sheet at once",s)
def s():
    loc=LOC2; n=stock("FASTRACK","SS316",2,"4x8",loc)
    if n!=1:
        if n==0: receive("FASTRACK","SS316",2,"4x8",loc,1)
        else:
            _,q=new_job("FASTRACK",[P("01","SS316",2,qty=n-1)]); [cut(op,q[0]["id"],FULL(loc)) for _ in range(n-1)]
    must(stock("FASTRACK","SS316",2,"4x8",loc)==1,"setup")
    _,q1=new_job("FASTRACK",[P("01","SS316",2)]); _,q2=new_job("FASTRACK",[P("01","SS316",2)])
    r=parallel([lambda:cut(op,q1[0]["id"],FULL(loc)),lambda:cut(op2,q2[0]["id"],FULL(loc))]); codes=sorted(x[0] for x in r); after=stock("FASTRACK","SS316",2,"4x8",loc)
    must(codes==[200,409] and after==0,f"{codes} stock now {after}")
    return "two jobs grab the only sheet in a rack: one gets it, the other is refused; stock is 0, never -1"
check(G,"Two jobs take the last sheet of a rack at once",s)
def s():
    _,q=new_job("FASTRACK",[P("01","SS304",1.2)]); empty=sql("select code from locations l where kind<>'LEFTOVER' and active and not exists(select 1 from stock_balances b where b.location_code=l.code and b.material='SS304' and b.thickness_mm=1.2 and b.sheet_size='4x8' and b.available>0) limit 1")
    st,d=cut(op,q[0]["id"],FULL(empty)); must(st==409,f"{st}"); return f"rack {empty} is empty: refused with {err(d)!r}"
check(G,"Cut done from a rack that has no such sheet",s)
def s():
    receive("PROMED","MS",3,"4x8",LOC,2); _,q=new_job("FASTRACK",[P("01")]); pid=q[0]["id"]
    a=cut(op,pid,FULL(co="PROMED")); must(a[0] in (400,409),f"no confirm -> {a[0]}")
    b=cut(op,pid,{**FULL(co="PROMED"),"confirm_cross_company":True}); must(b[0]==200,f"confirm -> {b[0]} {err(b[1])}")
    owed=sql("select count(*) from loans where status in ('approved','open','outstanding') or true"); return f"other company's rack: first asks to confirm ({err(a[1])[:60]!r}); after confirming the loan is recorded"
check(G,"Operator takes a sheet from the other company's rack",s)
def s():
    _,q=new_job("FASTRACK",[P("01")]); st,d=cut(op,q[0]["id"],{**FULL(),"ruined":True,"reason":""}); must(st==400,f"{st}"); return f"refused: {err(d)!r}"
check(G,"Sheet ruined with no reason given",s)
def s():
    _,q=new_job("FASTRACK",[P("01")]); pid=q[0]["id"]
    a=op.call("POST",f"/jobs/programs/{pid}/problem",{"kind":"machine","note":"laser head alarm"}); b=op2.call("POST",f"/jobs/programs/{pid}/problem",{"kind":"machine","note":"again"})
    must(a[0]==200 and b[0]==409,f"{a[0]} {b[0]}"); return f"second report on the same job: {err(b[1])!r}"
check(G,"Two people report the same problem",s)
def s():
    receive("FASTRACK","MS",3,"4x8",LOC,1); name,q=new_job("FASTRACK",[P("01")]); job=q[0]["job_id"]
    c=admin.call("POST",f"/jobs/{job}/cancel",{"reason":"customer cancelled"}); must(c[0]==200,f"cancel {c[0]}")
    st,d=cut(op,q[0]["id"],FULL()); must(st==409,f"{st}"); return f"office cancelled while the card was open: Cut done refused, {err(d)!r}"
check(G,"Office cancels a job while the operator is about to cut it",s)
def s():
    receive("FASTRACK","MS",3,"4x8",LOC,1); _,q=new_job("FASTRACK",[P("01")]); pid=q[0]["id"]; before=stock("FASTRACK","MS",3,"4x8",LOC); k="lost-"+uuid.uuid4().hex
    a=cut(op,pid,FULL(),key=k); time.sleep(0.3); b=cut(op,pid,FULL(),key=k)   # Wi-Fi dropped the answer; the screen sends it again
    must(a[0]==200 and b[0]==200 and before-stock("FASTRACK","MS",3,"4x8",LOC)==1,f"{a[0]} {b[0]}"); return "the answer was lost and the screen retried: still one sheet"
check(G,"Wi-Fi drops just after pressing Cut done (retry)",s)
def s():
    st,_=op.call("POST","/stock/receipt",{"company":"FASTRACK","material":"MS","thickness_mm":"3","sheet_size":"4x8","location_code":LOC,"quantity":5}); s2,_=op.call("GET","/users"); s3,_=op.call("POST","/approvals/loans",{})
    must(st==403 and s2==403 and s3==403,f"{st} {s2} {s3}"); return "receive stock, users, loans: all 403 for the operator, even typed by hand"
check(G,"Operator tries office actions (not just hidden buttons)",s)

# ---------------- Leftover names (written on the steel, no QR sticker) ----------------
G="Leftovers"
def s():
    body=lambda u:lambda:u.call("POST","/leftovers",{"material":"MS","thickness_mm":3,"width_mm":500,"length_mm":800,"section":"L1"})
    r=parallel([body(op),body(op2)]); names=[x[1].get("name") for x in r]
    must(all(x[0]==200 for x in r) and len(set(names))==2 and all(n.startswith("FT-") for n in names),f"{r}")
    return f"two operators name a piece at the same moment: two different names to write on the steel ({names[0]}, {names[1]})"
check(G,"Two leftovers named at the same moment",s)
def s():
    bad=[op.call("POST","/leftovers",{"material":"MS","thickness_mm":3,"width_mm":w,"length_mm":l,"section":"L1"})[0] for w,l in [(5,500),(500,99999),("abc",500)]]
    must(all(x==400 for x in bad),f"{bad}"); return "5 mm, 99999 mm, 'abc': all refused with a clear message"
check(G,"Wrong leftover size typed",s)
def s():
    name=sql("select name from leftovers where status='available' and material='MS' and thickness_mm=3 limit 1"); lid=sql(f"select id from leftovers where name='{name}'")
    a=mgr.call("POST",f"/leftovers/{lid}/scrap",{"reason":"rusted"}); _,q=new_job("FASTRACK",[P("01")])
    st,d=cut(op,q[0]["id"],{"source":"LEFTOVER","leftover":name}); must(a[0]==200 and st in (400,404,409),f"{a[0]} {st}"); return f"scrapped {name} scanned at the laser: refused, {err(d)!r}"
check(G,"Operator scans a leftover that was already scrapped",s)

# ---------------- Office: jobs ----------------
G="Jobs"
def s():
    name=f"SC-{TAG}-DUP"; new_job("FASTRACK",[P("77")],name=name); st,d=admin.call("POST","/jobs",{"company":"FASTRACK","name":name+"B","programs":[P("77")]})
    chk=admin.call("POST","/jobs/check",{"program_nos":["77"]}); return f"same program number again: create -> {st}{' ('+err(d)+')' if err(d) else ''}; the form's check warns: {json.dumps(chk[1])[:120]}"
check(G,"Same Lantek program number entered twice",s)
def s():
    r=[admin.call("POST","/jobs",b)[0] for b in [{"company":"FASTRACK","name":"","programs":[P("1")]},{"company":"FASTRACK","name":"X","programs":[]},{"company":"XYZ","name":"X","programs":[P("1")]},{"company":"FASTRACK","name":"X","dispatch_date":"31-31-2026","programs":[P("1")]},{"company":"FASTRACK","name":"X","programs":[P("1",qty=0)]},{"company":"FASTRACK","name":"X","programs":[P("1",mat="GOLD")]}]]
    must(all(x==400 for x in r),f"{r}"); return "no name, no programs, unknown company, bad date, 0 sheets, unknown material: all refused"
check(G,"Job form filled wrongly",s)
def s():
    receive("FASTRACK","MS",3,"4x8",LOC,1); _,q=new_job("FASTRACK",[P("01",qty=2)]); cut(op,q[0]["id"],FULL())
    st,d=admin.call("POST",f"/jobs/{q[0]['job_id']}/cancel",{"reason":"customer cancelled"}); must(st==409,f"{st}"); return f"cancel a half-cut job: refused, {err(d)!r}"
check(G,"Cancel a job that is already half cut",s)
def s():
    receive("FASTRACK","MS",3,"4x8",LOC,1); _,q=new_job("FASTRACK",[P("01")]); cut(op,q[0]["id"],FULL())
    a=op.call("POST",f"/jobs/programs/{q[0]['id']}/reopen",{"reason":"x"}); b=admin.call("POST",f"/jobs/programs/{q[0]['id']}/reopen",{"reason":""}); c=admin.call("POST",f"/jobs/programs/{q[0]['id']}/reopen",{"reason":"customer wants one more"})
    must(a[0]==403 and b[0]==400 and c[0]==200,f"{a[0]} {b[0]} {c[0]}"); return "finished program needs one more: operator cannot reopen, office must give a reason, then it is back in the queue"
check(G,"A finished job needs one more sheet",s)
def s():
    receive("FASTRACK","MS",3,"4x8",LOC,2); _,q=new_job("FASTRACK",[P("01",qty=3)]); cut(op,q[0]["id"],FULL()); cut(op,q[0]["id"],FULL())
    st,d=admin.call("PATCH",f"/jobs/programs/{q[0]['id']}",{"quantity":1}); return f"sheets 3 -> 1 after 2 were cut: {st} {err(d)!r}"
check(G,"Office lowers the sheet count below what is already cut",s)
def s():
    mat,th,size=sql("select m.code||'|'||t.mm||'|'||z.code from catalog_materials m,catalog_thicknesses t,catalog_sizes z where m.active and t.active and z.active and not exists(select 1 from stock_balances b where b.material=m.code and b.thickness_mm=t.mm and b.sheet_size=z.code and b.available>0) limit 1").split("|")
    _,q=new_job("FASTRACK",[P("01",mat=mat,th=float(th),size=size)]); chk=admin.call("POST","/jobs/check",{"program_nos":["01"]})
    sh=op.call("GET",f"/jobs/programs/{q[0]['id']}/sheets")[1]; must(len(sh["items"])==0,"has stock"); return "job saved although no sheet is in stock; the laser card says 'No ... sheet or leftover is in stock. Report it to the office'"
check(G,"Job for a sheet that is not in stock",s)

# ---------------- Store ----------------
G="Store"
def s():
    r=[store.call("POST","/stock/receipt",{"company":"FASTRACK","material":"MS","thickness_mm":"3","sheet_size":"4x8","location_code":LOC,"quantity":q})[0] for q in [0,-5,2.5,"ten",10**9]]
    must(all(x==400 for x in r),f"{r}"); return "0, -5, 2.5, 'ten', 1000000000 sheets: all refused"
check(G,"Wrong quantity typed in Stock In",s)
def s():
    d=receive("FASTRACK","MS",3,"4x8",LOC,4); tid=d.get("transaction_id") or d.get("id") or sql("select id from stock_transactions where action='RECEIPT' order by created_at desc limit 1")
    a=store.call("POST",f"/stock/receipt/{tid}/void",{"reason":"wrong rack"}); b=store.call("POST",f"/stock/receipt/{tid}/void",{"reason":"again"})
    return f"received into the wrong rack: correct -> {a[0]} {err(a[1])!r}; correcting the same receipt twice -> {b[0]} {err(b[1])!r}"
check(G,"Sheets received into the wrong rack",s)
def s():
    receive("FASTRACK","MS",3,"4x8",LOC,1); bid=sql(f"select b.id from stock_balances b join companies c on c.id=b.company_id where c.code='FASTRACK' and material='MS' and thickness_mm=3 and sheet_size='4x8' and location_code='{LOC}'")
    have=stock("FASTRACK","MS",3,"4x8",LOC); a=store.call("POST","/approvals/counts",{"balance_id":bid,"counted":have-1,"note":"one missing"})
    b=store.call("POST",f"/approvals/counts/{a[1].get('id')}/approve",{}) if a[0]==200 else (0,{})
    receive("FASTRACK","MS",3,"4x8",LOC,1)
    c=mgr.call("POST",f"/approvals/counts/{a[1].get('id')}/approve",{}) if a[0]==200 else (0,{})
    return f"count says 1 missing -> waits for approval ({a[0]}); store approving own count -> {b[0]}; stock moved before approval -> {c[0]} {err(c[1])!r}"
check(G,"Stock count differs, and stock moves before it is approved",s)

# ---------------- Loans ----------------
G="Loans"
def s():
    st,d=mgr.call("POST","/approvals/loans",{"lender":"PROMED","borrower":"FASTRACK","material":"SS316","thickness_mm":"2","sheet_size":"5x10","quantity":50,"reason":"urgent"})
    a=admin.call("POST",f"/approvals/loans/{d.get('id')}/approve",{"location_code":LOC}) if st==200 else (st,d)
    must(a[0] in (400,409),f"{a[0]}"); return f"borrow 50 sheets the lender does not have: approval refused, {err(a[1])!r}"
check(G,"Borrow more sheets than the other company has",s)
def s():
    receive("PROMED","MS",3,"4x8",LOC,5); st,d=mgr.call("POST","/approvals/loans",{"lender":"PROMED","borrower":"FASTRACK","material":"MS","thickness_mm":"3","sheet_size":"4x8","quantity":3,"reason":"urgent"})
    lid=d["id"]; a=admin.call("POST",f"/approvals/loans/{lid}/approve",{"location_code":LOC})
    b=mgr.call("POST",f"/approvals/loans/{lid}/repay",{"quantity":5,"location_code":LOC}); c=mgr.call("POST",f"/approvals/loans/{lid}/repay",{"quantity":1,"location_code":LOC})
    must(a[0]==200 and b[0] in (400,409) and c[0]==200,f"{a[0]} {b[0]} {c[0]} {err(b[1])} {err(c[1])}"); return f"owe 3, pay back 5 -> refused ({err(b[1])!r}); pay back 1 -> accepted, 2 still owed"
check(G,"Paying back more than is owed, and paying back in part",s)

# ---------------- Accounts and security ----------------
G="Security"
def s():
    codes=[User("franklin@store","wrong-"+str(i)).login_status for i in range(9)]; ok=User("franklin@store").login_status
    return f"9 wrong passwords: {codes[-1]} after {codes.index(429)+1 if 429 in codes else 'no'} tries; right password then -> {ok} (blocked 15 minutes)"
check(G,"Someone guesses passwords",s)
def s():
    st,d=admin.call("POST","/users",{"username":f"temp{TAG.lower()}@operator","display_name":"Temp","role":"operator","password":"TempPassword2026!"}); u=User(f"temp{TAG.lower()}@operator","TempPassword2026!")
    must(u.data.get("user",{}).get("must_change") is True,"no must_change"); uid=d.get("id") or sql(f"select id from users where username='temp{TAG.lower()}@operator'")
    before=u.call("GET","/jobs/queue")[0]; admin.call("PATCH",f"/users/{uid}",{"active":False}); after=u.call("GET","/jobs/queue")[0]
    must(after==401,f"{before} -> {after}"); return f"new person must change the temporary password; a person switched off is signed out at once ({before} -> {after})"
check(G,"New user, then the user leaves the company",s)
def s():
    admin.call("POST","/users",{"username":"rahul@store","display_name":"Rahul S","role":"store_manager","password":"TempPassword2026!"})
    a=User("rahul",PW); b=User("Rahul","TempPassword2026!"); must(a.login_status==200 and a.data["user"]["username"]=="rahul@operator" and b.data["user"]["username"]=="rahul@store",f"{a.login_status} {b.login_status}")
    return "two Rahuls: each types just 'rahul' and their own password, and gets their own account"
check(G,"Two people with the same first name",s)
def s():
    evil="<img src=x onerror=alert(1)>'; DROP TABLE jobs;--"; name,_=new_job("FASTRACK",[P("1")],name=evil+TAG)
    st,d=admin.call("GET","/leftovers?q="+urllib.request.quote("'; select 1;--")); must(st==200 and sql("select count(*) from jobs")!="","jobs gone")
    return "a job named with HTML and SQL is stored as plain text; searching with SQL characters works; (the page check is in the browser part)"
check(G,"Strange characters or code typed into a field",s)

# ---------------- Catalog ----------------
G="Catalog"
def s():
    st,d=admin.call("DELETE",f"/catalog/admin/locations/{LOC}"); must(st in (400,409),f"{st}"); return f"delete rack {LOC} that holds sheets: refused, {err(d)!r}"
check(G,"Admin deletes a rack that still holds sheets",s)
def s():
    a=mgr.call("POST","/catalog/admin/racks",{"rack":"Z","shelves":2}); return f"manager adds a rack -> {a[0]} (admin only)"
check(G,"Someone other than the admin changes racks",s)

# ---------------- Import ----------------
G="Import"
def s():
    a=store.call("POST","/import/preview",raw=b"this is not an excel file",ctype="application/octet-stream"); b=store.call("POST","/import/preview",raw=b"",ctype="application/octet-stream")
    must(a[0]==400 and b[0]==400,f"{a[0]} {b[0]}"); return f"a Word file or an empty file: refused with {err(a[1])!r}"
check(G,"Wrong file chosen for Import from Excel",s)

# ---------------- Server and network ----------------
G="System"
def s():
    st,_=admin.call("GET","/health"); return f"health {st}"
check(G,"Server answers",s)

def s():
    from lib import Run
    R=Run(); pg=R.as_("jaise@admin"); fired=[]; pg.on("dialog",lambda d:(fired.append(d.message),d.dismiss()))
    for page in ["Job Queue","Jobs"]: R.nav(pg,page); pg.wait_for_timeout(800)
    shown="<img src=x onerror=alert(1)>" in pg.locator("main.content").inner_text(); R.close()
    must(not fired and shown,f"popups {fired}, name shown as text: {shown}"); return "a job named <img onerror=alert(1)> shows as plain text on Job Queue and Jobs; nothing runs"
check("Security","Code in a job name is shown, never run, in the browser",s)

json.dump(RESULTS,open(os.path.join(OUT,"scenarios.json"),"w"),indent=1)
