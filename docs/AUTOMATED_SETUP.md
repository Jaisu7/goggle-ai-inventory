# Automated setup on the Windows server

This installs the app on the office PC and makes it reachable from other PCs on the factory network (e.g. the laser-room PC) at `http://<office-PC-IP>:3001`. HTTPS, start on boot and nightly backups are separate steps below; employees are added on the Users page. Re-running the script on an installed PC only refreshes code and the web build; the database and settings are kept.

## Requirements
- Windows 10/11 with PowerShell 5.1 or newer.
- PostgreSQL 16+ installed locally and service running; the installer asks for the existing database administrator password. It does **not** install PostgreSQL automatically.
- Node.js and npm; if missing and winget is available, setup offers to install the official Node.js LTS package with your permission.
- Internet access during first installation for npm packages and optional Node.js installation.
- A Windows account authorized to create files in the project folder.

## Run
1. Download the repository ZIP from GitHub and extract it to a trusted folder, or clone it using Git.
2. Open PowerShell **in the repository root**. Inspect the installer before running it.
3. Execute:
   powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\Install-FastrackInventory.ps1
4. Confirm the setup prompt; enter your **existing** PostgreSQL administrator password when requested.
5. Create the first Fastrack administrator username/password when prompted.
6. Launch:
   powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\Start-FastrackInventory.ps1
7. Open **http://127.0.0.1:3001** on the same PC and sign in.
8. In another PowerShell window run:
   powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\Test-FastrackInventory.ps1

## Security and safeguards
- Listens on the factory network (0.0.0.0:3001); adds a Windows Firewall rule for port 3001 on Private/Domain networks (run PowerShell as Administrator). Do not expose this PC to the internet.
- The database stays on localhost with a dedicated lower-privilege account.
- Generated database password is placed only in backend/.env, excluded by .gitignore; file ACL is restricted.
- Passwords are requested on your local PC, not through ChatGPT or GitHub.
- Existing backend/.env is never overwritten.
- Database role/database creation does not drop existing data.
- If an existing Fastrack DB role already exists, re-running setup may fail credential verification. **Do not delete or reset an existing database.** Ask for assistance recovering the configuration safely.
- Never share .env or PostgreSQL backups.

## Known limitations
- The installer has not yet been run on the real server: do it, then back up and restore once, before entering real stock.
- Without a certificate the LAN traffic is plain HTTP and Windows pop-up alerts stay inside the browser tab. With IT's certificate, set `TLS_CERT_FILE`, `TLS_KEY_FILE` and `COOKIE_SECURE=true` in `backend\.env`.
- Start the app with scripts\Start-FastrackInventory.ps1; it prints the address to open on the laser PC.
- Keep the PowerShell Start window open while testing. Ctrl+C stops the app.
- If PostgreSQL uses a different port than 5432 or an existing database account named fastrack is present, setup may need administrator assistance instead of automatic execution.

## Backups

- `scripts\Backup-FastrackInventory.ps1` saves a verified, dated copy of the database in `backups\` (keeps the newest 30; add `-CopyTo E:\FastrackBackups` for a second copy on another drive).
- `scripts\Register-BackupTask.ps1` (run PowerShell as Administrator once) schedules it every night at 02:00.
- `scripts\Restore-FastrackInventory.ps1 -File backups\fastrack-DATE.dump` replaces all data with a backup. Close the server first. It takes a safety backup and asks you to type RESTORE.
- Admin sees the last backup time under **Backups** in the app.

## Loading opening stock

Manager, Admin, Programmer and Store manager can use **Stock In → Import from Excel**: download the Excel template, fill it, choose the file, check the preview and import. If any row has a problem nothing is imported. Manager, Admin and Programmer can mark an import as opening stock.


## Starting by itself, and settings
- `scripts\Register-StartupTask.ps1` (Administrator) starts the server at boot and restarts it if it stops. The log is `logs\server.log`. `-Remove` undoes it.
- Optional lines in `backend\.env`: `APP_TZ` (default `Asia/Dubai`, decides what "today" means for the queue and reports) and `LOW_STOCK_AT` (default `2`, used where Settings has no level for a material).
- Database updates `001` to `009` are applied by the installer in order; re-running it is safe.
- Guides: `docs/USER_GUIDE.md` and `docs/PILOT_CHECKLIST.md`.
