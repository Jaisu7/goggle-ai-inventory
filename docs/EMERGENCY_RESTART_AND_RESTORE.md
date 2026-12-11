# Emergency restart and restore

Print this page and keep it next to the server. One page, in order of what to try first.

Server PC name: ____________________  Address staff use: `http://______________:3001`

---

## 1. Nobody can open the app

Work down this list. Stop as soon as it works.

| # | Check | What to do |
|---|---|---|
| 1 | Is the server PC on? | Switch it on and wait 3 minutes. The app starts by itself. |
| 2 | Can you open it **on the server itself**? | Open `http://127.0.0.1:3001`. If that works, the problem is the network, not the app — go to step 5. |
| 3 | Is the app running? | On the server, open PowerShell and run:<br>`powershell -NoProfile -ExecutionPolicy Bypass -File C:\Fastrack\scripts\Test-FastrackInventory.ps1` |
| 4 | Restart the app | `Stop-ScheduledTask -TaskName 'Fastrack Inventory Server'`<br>`Start-ScheduledTask -TaskName 'Fastrack Inventory Server'`<br>Wait 1 minute, then try again. |
| 5 | Network | Check the server's network cable and that its address has not changed: run `ipconfig` on the server and compare with the address at the top of this page. |
| 6 | Database | Open `services.msc`, find **postgresql-x64-16**, and make sure it says Running and Automatic. Start it if it is stopped, then restart the app as in step 4. |
| 7 | Still stuck | Restart the whole server PC. It all starts again by itself. |

While it is down, staff use the **paper log** on the next page. Nothing is lost: it is typed in afterwards.

---

## 2. Restoring yesterday's data

Only do this if the data is wrong or lost. **It replaces everything with the backup.**

1. Stop the app: `Stop-ScheduledTask -TaskName 'Fastrack Inventory Server'`
2. See what backups exist: `dir C:\Fastrack\backups`
3. Restore the one you want:
   ```
   powershell -NoProfile -ExecutionPolicy Bypass -File C:\Fastrack\scripts\Restore-FastrackInventory.ps1 -File C:\Fastrack\backups\fastrack-YYYYMMDD-HHMMSS.dump
   ```
   Type `RESTORE` when asked. It saves a copy of the current data first, so this can be undone.
4. Start the app again: `Start-ScheduledTask -TaskName 'Fastrack Inventory Server'`
5. Check it: run `Test-FastrackInventory.ps1`, then sign in and look at the stock figures.

If the server PC itself is dead, the same backups are on the USB drive or NAS folder. Install the app on another Windows PC with `Install-FastrackInventory.ps1`, then do the restore above with the copied file.

---

## 3. Everyday checks

| When | What |
|---|---|
| Every morning | The app opens, and the backup from last night is there (`dir C:\Fastrack\backups`). |
| Every month | Take the newest backup, restore it onto a spare PC, and sign in. **A backup nobody has restored is not yet a backup.** |
| Every month | Check the USB drive or NAS copy is still being written. |

---

## 4. Paper fallback log

Photocopy this. Fill one line per sheet while the system is down, then type it in afterwards. Hand the sheets to the Manager.

Date: ______________  Written by: ______________________

| Time | Company (Fastrack / PROMED) | Job no. | Program | Material and thickness | Size | Rack or FT no. | Sheets | What happened (cut / ruined / received) | Leftover size left over |
|---|---|---|---|---|---|---|---|---|---|
|  |  |  |  |  |  |  |  |  |  |
|  |  |  |  |  |  |  |  |  |  |
|  |  |  |  |  |  |  |  |  |  |
|  |  |  |  |  |  |  |  |  |  |
|  |  |  |  |  |  |  |  |  |  |
|  |  |  |  |  |  |  |  |  |  |
|  |  |  |  |  |  |  |  |  |  |
|  |  |  |  |  |  |  |  |  |  |
|  |  |  |  |  |  |  |  |  |  |
|  |  |  |  |  |  |  |  |  |  |
|  |  |  |  |  |  |  |  |  |  |
|  |  |  |  |  |  |  |  |  |  |

**Leftover pieces:** do not invent FT numbers on paper. Write the size and where you put it; the system gives the real number when it is typed in.

Typed into the system by: ______________________  Date: ______________
