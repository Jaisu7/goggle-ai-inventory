import os, sys
from playwright.sync_api import sync_playwright
HERE=os.path.dirname(os.path.abspath(__file__)); OUT=sys.argv[1] if len(sys.argv)>1 else os.path.join(HERE,"Fastrack Inventory User Guide.pdf")
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=os.environ.get("E2E_CHROME_PATH","/usr/bin/google-chrome"),args=["--no-sandbox"]); pg=b.new_page()
    pg.goto("file://"+os.path.join(HERE,"guide.html"),wait_until="networkidle"); pg.wait_for_timeout(800)
    pg.pdf(path=OUT,format="A4",print_background=True,prefer_css_page_size=True,
      display_header_footer=True,header_template="<span></span>",
      footer_template='<div style="width:100%;font-family:Arial;font-size:8px;color:#7a857f;padding:0 16mm;display:flex;justify-content:space-between"><span>Fastrack Inventory · User guide</span><span><span class="pageNumber"></span> / <span class="totalPages"></span></span></div>',
      margin={"top":"16mm","bottom":"18mm","left":"16mm","right":"16mm"})
    b.close()
