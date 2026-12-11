# Fastrack Sheet Inventory

Stock and laser-cutting system for Fastrack Metallic and PROMED. It runs on the company server and
is used from Chrome or Edge on the office PCs, the designer PCs and the laser PC. It needs no
internet: no fonts, no CDN, no outside service.

**Status (9 Dec 2026): v1.0 with the field-review changes, ready for the factory pilot.** 43 server tests, a browser smoke test,
browser feature checks, a press-every-button check for all roles and real-life situations pass
(see [docs/TEST_CASES.md](docs/TEST_CASES.md)), with 0 type errors and 0 known vulnerabilities. The Windows
PowerShell scripts have not yet been run on the real server: install, back up and restore there
before entering real stock.

## How the factory uses it

1. **Store** receives full sheets into racks A, B and C (Stock In), or imports opening stock from Excel.
2. **Office** (Aneesh, Jithin, Jaise) adds a job from the Lantek program: company, programs, sheets,
   dispatch date, priority. It warns at once if the sheet is not in stock.
3. **Job Queue** decides what is cut first: priority, then the order the office sets with ▲ ▼ and **Top**,
   then dispatch date. The priority the office picks is the one used. The office can **Edit** a program
   (number, sheet, sheets) after a problem, and mark the problem solved in the same save.
4. **Laser operator** sees one card, **CUT THIS FIRST**, picks where the sheet came from (a rack, a
   leftover, or a **bigger sheet** when the right size is out) and presses **Cut done**. One sheet comes
   off stock at that moment. **Sheet ruined** and **Report a problem** are on the same card. A missing
   sheet or a program problem sets that program aside and the next one comes up, so the laser never
   waits. If a sheet is missing or damaged, the operator can pick another job with **Cut this now**;
   the office sees it as cut out of order.
5. **Leftovers** get a name from their material and thickness: `FT-SS05-1` (SS304 0.5 mm), `FT-SS1-4`,
   `FT-MS3-2`, `FT-AL2-1`, `FT-SS316-12-1`. Each name counts on its own and is never reused. The name,
   material, thickness and size are written on the piece with a marker (no sticker, no phone), and it
   goes into a section L1 to L5. Typed names are found however they are written (`ft ss1 4`).
   The leftover finder suggests the smallest piece that fits, with a safety margin.
6. When a job is fully cut, the designer and the office are told (bell, and a Windows pop-up on https).
7. **Between companies:** taking a sheet from the other company's rack becomes a loan automatically.
   Loans, repayments (also partial) and stock-count differences wait for approval.
8. **Reports** for a day, month, 3 months, 6 months or a year, with Excel and PDF downloads.

## Who sees what

Sign-in names are `name@role`, for example `rahul@operator` or `franklin@store`. The plain name
also works when only one person has it. Everyone has the same dashboard structure and sees only
what their job needs.

| Role | Main use |
|---|---|
| Admin | Everything, plus users, racks, settings and backups |
| Manager, Programmer | Jobs, queue, stock, approvals, loans, reports, catalog |
| Store manager | Stock In, Stock Count, borrowing requests |
| Designer | Their jobs and when they are cut (read-only stock) |
| Owner | Everything to look at, nothing to change |
| Accountant | Stock list, all report periods, loan ledger (read-only) |
| Operator | Laser Workspace only |

## Stack

React 18 + TypeScript (Vite), Node.js 20+ with Express, PostgreSQL 16, WebSocket live updates.
Every stock change runs in one database transaction, is safe to repeat, and can never take stock
below zero. Optional HTTPS straight from IT's certificate files (`TLS_CERT_FILE`, `TLS_KEY_FILE`).

## Folders

| Folder | What is in it |
|---|---|
| `backend/` | Server and its tests (`npm test`) |
| `frontend/` | The web app |
| `database/` | Database updates `001` to `010`, applied in order by the installer |
| `scripts/` | Windows PowerShell: install, start on boot, backup, restore, demo, self-test |
| `e2e/` | Browser smoke test (Playwright) |
| `preview/` | The whole app as one offline file with sample data: double-click `index.html` |
| `tools/` | Feature walkthroughs, the preview builder, and the user guide and training deck builders |
| `docs/` | Install, IT request, emergency restore, pilot checklist, user guide (PDF) and training deck |

## Getting started

- **Show it on a laptop** with made-up data: [docs/SHOW_IT_ON_A_LAPTOP.md](docs/SHOW_IT_ON_A_LAPTOP.md), one command:
  `powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\Demo-FastrackInventory.ps1`
- **What the IT company must provide:** [docs/IT_DEPLOYMENT_REQUEST.md](docs/IT_DEPLOYMENT_REQUEST.md)
- **Install on the server:** [docs/AUTOMATED_SETUP.md](docs/AUTOMATED_SETUP.md) (manual steps: [docs/INSTALL_WINDOWS.md](docs/INSTALL_WINDOWS.md))
- **First two weeks:** [docs/PILOT_CHECKLIST.md](docs/PILOT_CHECKLIST.md)
- **If the server stops:** [docs/EMERGENCY_RESTART_AND_RESTORE.md](docs/EMERGENCY_RESTART_AND_RESTORE.md)
- **For staff:** [docs/USER_GUIDE.md](docs/USER_GUIDE.md) and the printable `docs/Fastrack Inventory User Guide.pdf`

## Rules for this repository

Keep it private. Never commit passwords, `.env` files, real factory stock, customer records, DXF
files or database backups. GitHub holds the source only: the app and its data live on the company
server, which must never be reachable from the internet.
