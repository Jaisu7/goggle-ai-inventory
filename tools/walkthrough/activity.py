# Give the demo data a working day: cuts, a finished job, a ruined sheet, a loan request, a count, a laser problem.
from lib import *
R=Run(); op=R.as_("rahul")
q=op.evaluate("fetch('/api/jobs/queue').then(r=>r.json())")['items']
def post(pg,url,body):
    return pg.evaluate("([u,b])=>fetch(u,{method:'POST',headers:{'Content-Type':'application/json','Idempotency-Key':'a'+Math.random()},body:JSON.stringify(b)}).then(async r=>[r.status,await r.text()])",[url,body])
job=[p for p in q if p['job_name']=='1000-110-11']
for p in job:
    racks=op.evaluate(f"fetch('/api/jobs/programs/{p['id']}/sheets').then(r=>r.json())")['items']
    own=[x for x in racks if not x.get('cross_company')][0]
    for i in range(p['quantity']-p['cut_done']):
        print("cut",p['program_no'],post(op,f"/api/jobs/programs/{p['id']}/cut-done",{"source":"FULL","company":own['company'],"location_code":own['location_code']})[0])
other=[p for p in q if p['job_name']!='1000-110-11'][0]
racks=op.evaluate(f"fetch('/api/jobs/programs/{other['id']}/sheets').then(r=>r.json())")['items']
r=racks[0]; print("ruined",post(op,f"/api/jobs/programs/{other['id']}/cut-done",{"source":"FULL","company":r['company'],"location_code":r['location_code'],"confirm_cross_company":True,"ruined":True,"reason":"head crashed"})[0])
print("problem",post(op,f"/api/jobs/programs/{other['id']}/problem",{"kind":"no_sheet","note":"rack empty"})[0])
fr=R.as_("franklin")
print("loan",post(fr,"/api/approvals/loans",{"lender":"FASTRACK","borrower":"PROMED","material":"SS304","thickness_mm":1.5,"sheet_size":"4x8","quantity":2,"reason":"urgent PROMED job"})[0])
bal=fr.evaluate("fetch('/api/stock').then(r=>r.json())")
b=[x for x in (bal.get('items') or bal) if x['location_code']=='A3'][0]
print("count",post(fr,"/api/approvals/counts",{"balance_id":b['id'],"counted":b['available']-1,"note":"one bent","seen_available":b['available']})[0])
R.close()
