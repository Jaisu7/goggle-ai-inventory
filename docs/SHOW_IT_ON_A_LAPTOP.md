# Showing the system on a laptop

For demonstrating to the manager, the laser operator and anyone else, with made-up data and
phones on the same Wi-Fi. Nothing here touches the factory server or any real stock.

## What the laptop needs, once

1. **Node.js 20 or newer** — nodejs.org, take the LTS version, click through with the defaults.
2. **PostgreSQL 16** — postgresql.org/download/windows. **Write down the password you choose**;
   the script asks for it. Everything else can stay at the defaults.

Then reopen PowerShell so it picks both up.

## Get the code and start the demo

```
cd C:\
git clone https://github.com/Jaisu7/Fasttrack-sheet-inventory.git Fastrack
cd C:\Fastrack
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\Demo-FastrackInventory.ps1
```

The first run takes a few minutes: it makes a demo database, builds the screens, loads sample
stock and jobs, and opens the firewall for your Wi-Fi. When it is ready it prints the addresses.

Right-click PowerShell and choose **Run as administrator** for the first run, or the firewall
step is skipped and phones will not connect.

## Opening it

| Who | Where |
|---|---|
| You, on the laptop | `http://127.0.0.1:3002` |
| Your manager's phone, your phone, another PC | the `http://192.168.…:3002` line the script prints |

Everyone must be on the **same Wi-Fi** as the laptop. If a phone will not connect:
- the laptop's Wi-Fi must be set to **Private**, not Public, in Windows network settings
- the phone must not be on a **guest** Wi-Fi
- some routers have **AP isolation** switched on; it has to be off
- **Server PC on Ethernet, phones on Wi-Fi** (the factory setup): this works only when the Wi-Fi
  is part of the same network. On the phone open Wi-Fi details and look at its IP address: it must
  start like the PC's (for example both `192.168.0.…`). If the phone shows `192.168.1.…` or
  `10.…`, the Wi-Fi is a separate router: ask IT to set that Wi-Fi access point to
  **access point / bridge mode** on the same network as the Ethernet
- if the Windows firewall step failed, run the script once more from **Run as administrator**
- Chrome may say the connection is **not secure** (plain http). That is expected on the factory
  network; tap through and carry on

To keep it on the phone: in Chrome open the menu and choose **Add to Home screen**. It appears
as **Fastrack** with the logo.

## Who to sign in as

Everyone below uses the password `DemoPass2026!`

Sign-in names are **name@role**. Typing just the name (for example `rahul`) also works.

| Sign in as | Who | What they see |
|---|---|---|
| `rahul@operator` | Rahul, laser operator | The laser screen, on the laser PC. Also `siva@operator`, `jishan@operator`, `satya@operator`. |
| `jithin@manager` | Jithin, manager | Dashboard, approvals, borrowing, reports. |
| `jaise@admin` | Jaise, admin | Everything, plus accounts, racks, catalog and settings. |
| `prasad@owner` | Prasad, owner | The dashboard, reports and the activity log, read-only. Also `naveen@owner`. |
| `aneesh@programmer` | Aneesh, programmer | Jobs and Lantek programs, the queue, stock, leftovers, loans, approvals. |
| `amal@designer` | Amal, designer | His jobs at the laser and stock. Also `biju@designer`, `arun@designer`, `kiran@designer`. |
| `franklin@store` | Franklin, store | Receiving sheets, stock counts, loans. |
| `stemil@accountant` | Stemil, accounts | Reports and the loan ledger, read-only. |

There is also `admin` / `DemoAdmin2026!`, the account the installer makes.

**These are demo accounts sharing one password.** They are for showing people. Before any real
stock goes in, delete them and create real accounts under **Users**, each with its own
temporary password that the person changes the first time they sign in.

## A good 5-minute demonstration

1. **Rahul, on a phone**: the **CUT THIS FIRST** card. Issue a sheet, confirm the cut, then
   enter a leftover size and show the name to **write on the piece** (e.g. `FT-SS12-4`).
2. **Rahul**: tap **Scrap / failed cut**, give a reason, and point out that the program still
   needs a replacement sheet.
3. **Rahul**: open job `2000-310-07` (PROMED) and pick the Fastrack rack. The **cross-company
   warning** appears.
4. **Jithin, on the laptop**: **Borrowing & Returns** now shows PROMED owing Fastrack a sheet,
   recorded without anyone filling in a form.
5. **Jithin**: **Reports**, and **Settings** for the low-stock levels.

Ask them for the words they would actually use on the shop floor. Wording is the easiest thing
to change, and the most worth getting right.

## Starting and stopping

- Stop: **Ctrl+C** in the PowerShell window.
- Start again: run the same command. The demo data stays as you left it.
- Start clean: add `-Fresh` to wipe the demo data and reload the samples.

```
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\Demo-FastrackInventory.ps1 -Fresh
```

## Trying it with your own data (empty start)

Add `-Empty` to start with no made-up data: no stock, no jobs, and only the `admin` account.
The racks (A0 to C7, L1 to L5), the materials, thicknesses, sizes and both companies are already
there.

```
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\Demo-FastrackInventory.ps1 -Empty
```

1. Sign in as `admin` / `DemoAdmin2026!`.
2. **Users**: add each person as `name@role` with a temporary password. They choose their own
   password the first time they sign in.
3. **Stock In**: receive the sheets (or **Import from Excel**). Then **Jobs**: add a job.

It uses its own database, `fastrack_test`, so the demo data and the real factory database are
never touched. Run it again without `-Fresh` and your data is kept; `-Empty -Fresh` empties it.
Anything entered here stays on this laptop and does not move to the factory server.

## Writing down what they want changed

Keep a list as you go: screen, what is wrong, what it should say or do. Send it over and the
changes get made before anything goes on the factory server.

## This is a demonstration, not the installation

The demo uses its own database (`fastrack_demo`) on port 3002, so it can never mix with real
stock. When it is time for the real thing on the company server, follow
`docs/IT_DEPLOYMENT_REQUEST.md` and the Day 1 steps, which use a different database and port.
