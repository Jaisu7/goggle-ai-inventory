# What we need from the IT company

One page to hand to the IT company that looks after the factory server. The Fastrack Inventory
app is a small, self-contained web application. It runs on the existing server and does not
change anything that server already does.

## What it is

| | |
|---|---|
| What | An internal stock and laser-cutting system for Fastrack Metallic and PROMED |
| Who uses it | 15 staff: office, store, designers, programmer, owner, accounts, and 4 laser operators |
| How they use it | Chrome or Edge on the office PCs, the designer PCs and the laser PC. No phones |
| Runs on | Node.js 20 or newer, with PostgreSQL 16 |
| Needs the internet | **No.** Not at any point while it is running |
| Who can reach it | Only devices on the company network |

## What we ask for

1. **A place to run it.** Node.js 20+ and PostgreSQL 16 on the server, or a VM if you prefer to
   keep it separate. Our installer creates a `fastrack_inventory` database and a `fastrack`
   login. It does not touch any existing database.
2. **One TCP port**, 3001 by default, open **inbound from the company network only**
   (Windows Firewall, Private or Domain profile). Never from the internet. Another port is
   fine; tell us which.
3. **A fixed internal address**: a reserved IP, or a DNS name such as `inventory.fastrack.local`.
   Staff will bookmark it, so it must not change.
4. **An internal HTTPS certificate** for that name or address, as two PEM files (certificate
   and private key), trusted by every PC that uses the app (push the root through Group Policy
   or install it by hand). The app reads the two files directly: no IIS or proxy is needed.
   Why: Windows only shows the app's pop-up alerts ("Job 1000-110-11 is cut") from an
   https address. Without it everything else still works, alerts just stay inside the browser tab.
5. **Start after a reboot.** Our script registers a Windows scheduled task. A service is fine too.
6. **Backups to a second place.** We write a nightly database dump and keep 30 days. We need
   a folder on a NAS or another PC (or a USB drive) to copy it to, and please include the
   server in your own backup plan. Size is small: well under 1 GB in the first year.
7. **Designer PCs.** They have no internet by company policy. They must still be allowed to
   reach this one port on the server. The app needs nothing else: no Google Fonts, no CDN,
   no external API. Everything it loads comes from the server itself.
8. **Browsers.** A current Chrome or Edge on every PC that uses it, including the laser PC.
   The laser PC screen should be at least 1366 × 768. Set the browser language to English
   (United Kingdom) or English (UAE), so date boxes read day / month / year.
9. **Correct clock** on the server (Windows time sync), because every stock movement is
   stamped with the time.
10. **A UPS on the server** if it has none, so a power cut does not stop it mid-save.

## What it will not do

- It does not change file shares, printers, existing databases or internet routing.
- It does not need an account with wide rights. A normal service account is enough.
- It does not send anything outside the building.

## Settings we will put in `backend\.env` once you answer

| Setting | Example |
|---|---|
| `HOST` / `PORT` | `0.0.0.0` / `3001` |
| `TLS_CERT_FILE` / `TLS_KEY_FILE` | `C:\Fastrack\certs\inventory.pem` / `C:\Fastrack\certs\inventory-key.pem` |
| `COOKIE_SECURE` | `true` once the certificate is in place |
| Second backup folder (backup task `-CopyTo`) | `\\nas\backups\fastrack` |

## Questions for you

1. Is the office, the laser area and the designers' area all one network, or several?
2. Is the server joined to a Windows domain? (It changes which firewall profile we open.)
3. Which address or name, and which port, should we use?
4. Can you issue the internal HTTPS certificate, and push its root to our PCs?
5. Where should the second copy of the backups go?

Contact for this project: ______________________
