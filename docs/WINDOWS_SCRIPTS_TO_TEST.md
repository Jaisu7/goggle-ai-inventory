# Windows scripts to test on the server PC (open item)

The audit fixes of 11 Dec 2026 changed four PowerShell scripts. They have **not been run on Windows yet**.
Do this on the office server before entering real stock. Open PowerShell **as Administrator** in the project folder.
Tick each line, then delete this file (and its line in `CLAUDE.md`) when all pass.

## 1. Installer: SYSTEM can read `backend\.env`
- [ ] Run `scripts\Install-FastrackInventory.ps1` (or rerun it).
- [ ] Check: `icacls backend\.env` lists your user, `NT AUTHORITY\SYSTEM:(R)` and `BUILTIN\Administrators:(F)`.

## 2. Startup task survives a reboot
- [ ] Run `scripts\Register-StartupTask.ps1`.
- [ ] Restart the PC, **do not sign in**, and open the app from another PC. It must load.
- [ ] Check `logs\server.log` has no "Access denied". (When the log passes 10 MB it moves to `logs\server.old.log` at the next start.)

## 3. Backup runs with nobody signed in
- [ ] Run `scripts\Register-BackupTask.ps1 -CopyTo <USB drive or network folder>`.
- [ ] Run `Start-ScheduledTask -TaskName 'Fastrack Inventory Backup'` and check a new `fastrack-*.dump` appears in the backups folder and in the copy folder.
- [ ] If `-CopyTo` is a network share (`\\NAS\...`): the task runs as SYSTEM, so the PC's computer account (`PCNAME$`) needs write access to that share.
- [ ] Next morning: check a 02:00 backup is there even though nobody was signed in.

## 4. Health check
- [ ] Run `scripts\Test-FastrackInventory.ps1`. All lines PASS.
- [ ] If `TLS_CERT_FILE` is set in `backend\.env`, the links it prints start with `https://`.
- [ ] The "Last backup" line finds the backup in `BACKUP_DIR` from `backend\.env`.

If any step fails, copy the red error text and give it to Claude.
