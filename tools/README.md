# Tools

Everything used to check and explain the app. None of it runs on the factory server.

| Folder | What it is | Run it |
|---|---|---|
| `walkthrough/` | Browser feature checks in seven stages, plus motion checks. Each stage starts from a fresh demo database (`reset.sh`); stage 6 first plays a busy day (`activity.py`). Results and screenshots go to `walkthrough/out/` (not committed). | `bash tools/walkthrough/run-all.sh` |
| `preview/` | Builds `preview/index.html`, the whole app as one offline file. `mockApi.ts` is a pretend server with sample data; `PreviewComments.tsx` lets reviewers comment on a part of a screen. | `bash tools/preview/build.sh` |
| `guide/` | Source of `docs/Fastrack Inventory User Guide.pdf`. `topdf.py` prints `guide.html` to A4 with page numbers. | `python3 tools/guide/topdf.py` |
| `deck/` | Source of `docs/Fastrack Inventory Training.pptx` (pptxgenjs). | `node tools/deck/build.js` |

The walkthroughs and builders were written for the Linux build machine: PostgreSQL on 127.0.0.1
with user `postgres`, Chrome at `/usr/bin/google-chrome` (or set `E2E_CHROME_PATH`), Python 3
with Playwright, and Node 20+.

The screenshots and screen recordings that the guide and the deck use are not kept here (about
30 MB); they are inside the finished PDF and PowerPoint in `docs/`. To rebuild those two, take new
screenshots into `guide/img/` and `deck/img/`, and recordings into `deck/` (`laser.mp4`,
`dashboard.mp4`, `addjob.mp4`, `store.mp4`).

The demo password in the walkthroughs (`DemoPass2026!`) belongs to the made-up demo people from
`backend/scripts/seed-demo.js`. Never use it on the real server.
