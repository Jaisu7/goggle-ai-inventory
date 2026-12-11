# Fastrack Sheet Inventory: what was done, and how to run it

## 1. What was done in this chat

**Tested the whole site as a first-time user** (all roles: admin, designer, laser operator, store, accountant; phone and desktop). About 440 checks. Two real bugs were found and fixed:
- Typing an impossible dispatch date (month 13, day 45) crashed with a server error. It now says "That date doesn't exist".
- After signing in on a phone the dashboard opened scrolled down. It now opens at the top.

**New features you asked for**
- **Laser stopped notice**: when the operator reports a problem, the notice says what the problem is ("Laser stopped: Machine problem. Job X, program 3 (note)") and has a **View** button. View shows still stopped / solved, what happened, the job, and lets the office **Mark solved**.
- **Job Done page** (sidebar, "Laser work"): tabs "Job done" and "Not cut yet", search, progress bar per job (e.g. 2 of 3 cut), Due today / Late chips, View button. Designers get **Only my jobs**; the office can filter by designer. The dashboards link to it.
- **-Empty mode** for the Windows script: starts with no demo data so you can type in your own.

**Merged your other work** (branch `claude/exciting-heisenberg-58y4du`) into this one, so one app now has: your laser clock, the set-aside-on-problem logic, queue order, leftover names (write on the steel, no sticker), ruined-sheet photos, plus everything above. Nothing was deleted. Database changes apply automatically (`010`, `011`, `012` files, safe to run twice).

**All other branches brought in (9 Dec):**
- `zen-brown`: security fix (unzipper override), now 0 known vulnerabilities.
- `friendly-shannon`: safe retries when receiving sheets (no double booking), history per sheet, catalog resync.
- `fervent-carson`: two people with the same first name can sign in with just the name; button-press check, real-life scenario tests, test-case list.
- **Left out on purpose:** the `fervent-carson` commit that brought back pre-printed **QR leftover labels**. As decided: the name is **written on the piece with a marker**, or a plain label is printed. No QR sticker.
- `brave-davinci` and the Ponytail commit only change Claude Code settings, not the website.

**Test results on the combined app:** backend 43/43, browser smoke test 1/1, API scenarios 224/224, browser tour 147/147, new-features 41/41, empty-start 29/29.

**If you still see "1 sticker ready / Print / USB scanner"**, your PC is running an old copy: do step 3 below (pull), then start it again.

## 2. Files changed or added (main ones)

- Backend: `backend/src/jobs.js`, `backend/test/api.test.js`, `database/012_notice_links.sql`
- Frontend: `frontend/src/NoticeView.tsx` (new), `frontend/src/JobDonePage.tsx` (new), `frontend/src/App.tsx`, `RoleDashboard.tsx`, `JobsPage.tsx`, `dashboard/NotificationDropdown.tsx`, `dashboard/Sidebar.tsx`, `styles.css`
- Offline preview: `tools/preview/mockApi.ts`, `preview/index.html`
- Windows script and docs: `scripts/Demo-FastrackInventory.ps1`, `docs/USER_GUIDE.md`, `docs/SHOW_IT_ON_A_LAPTOP.md`, this file

## 3. Get the latest on your PC (once)

PowerShell:
```
cd C:\Fastrack
git status
git pull origin claude/sleepy-thompson-cybt7o
```
If `git status` lists files you changed yourself, tell me before pulling.

## 4. Turn the website ON

```
cd C:\Fastrack
powershell -ExecutionPolicy Bypass -File .\scripts\Demo-FastrackInventory.ps1 -Empty
```
- Leave that window open. It prints the addresses, e.g. `http://192.168.0.105:3002` for other PCs and phones on the network.
- This PC: open `http://localhost:3002`
- Sign in as `admin` with the admin password the script shows (demo: `DemoAdmin2026!`).
- Add `-Fresh` to wipe and start over. Without it, your data is kept.
- Other PCs/phones can open it only if the firewall rule was created (done once, as Administrator) and this PC stays on.

## 5. Turn the website OFF

- Click the PowerShell window where it is running and press **Ctrl+C**. The site stops; the data stays saved.
- If you closed the window and it is still running: open PowerShell and run
```
Get-Process node | Stop-Process
```
- To start again, repeat step 4.
