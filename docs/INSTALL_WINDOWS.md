# Manual installation on Windows

Use the automated installer ([AUTOMATED_SETUP.md](AUTOMATED_SETUP.md)) unless IT wants to do each step by hand.
These commands have not yet been run on the Fastrack server.

## Prerequisites
- Windows 10/11 office PC on factory LAN
- Node.js 22 LTS with npm
- PostgreSQL 16 or newer
- Git
- A dedicated non-administrator database credential
- Reliable power and local backup storage

## 1. Clone the repository

```powershell
git clone https://github.com/Jaisu7/Fasttrack-sheet-inventory.git
cd Fasttrack-sheet-inventory
```

## 2. Set up PostgreSQL

Using `psql` as the PostgreSQL superuser:

```sql
CREATE USER fastrack WITH PASSWORD 'REPLACE-WITH-A-LONG-UNIQUE-PASSWORD';
CREATE DATABASE fastrack_inventory OWNER fastrack;
```

Then apply every database update, `001` to `009`, in order (adjust the PostgreSQL path/version as installed):

```powershell
$env:PGPASSWORD = 'REPLACE-WITH-A-LONG-UNIQUE-PASSWORD'
Get-ChildItem database\*.sql | Sort-Object Name | ForEach-Object { & 'C:\Program Files\PostgreSQL\16\bin\psql.exe' -h 127.0.0.1 -U fastrack -d fastrack_inventory -v ON_ERROR_STOP=1 -f $_.FullName }
Remove-Item Env:PGPASSWORD
```

## 3. Configure and launch backend

```powershell
cd backend
Copy-Item .env.example .env
notepad .env
npm install
$env:BOOTSTRAP_USERNAME = 'admin'
$env:BOOTSTRAP_PASSWORD = 'USE-A-STRONG-UNIQUE-PASSWORD'
$env:BOOTSTRAP_NAME = 'Inventory Administrator'
npm run bootstrap
Remove-Item Env:BOOTSTRAP_PASSWORD
npm run dev
```

Edit the `DATABASE_URL` entry in `.env` to match your real database password. The bootstrap command creates the **first** administrator only; it refuses to run if users already exist. Open `http://localhost:3001/api/health` to check database connectivity.

## 4. Launch frontend (second PowerShell)

```powershell
cd Fasttrack-sheet-inventory\frontend
npm install
npm run dev
```

Open the Vite URL printed in the terminal, usually `http://localhost:5173`, and sign in with the administrator credentials.

## 5. Basic verification

1. Stock In: add 10 Fastrack SS304 1.2 mm 4x8 sheets to A2. Sheet Inventory shows 10.
2. Jobs: add job `1000-110-11` for Fastrack, one program, 2 sheets of SS304 1.2 mm 4x8.
3. Sign in as an operator. CUT THIS FIRST shows it. Pick rack A2, press **Cut done**: 9 left, 1 of 2.
4. Press **Sheet ruined** with a reason: 8 left, the program still shows 1 of 2.
5. Add PROMED sheets and check the two companies' balances stay separate.
6. Pick a PROMED rack for the Fastrack job: Cut done says it borrows, and the loan appears.
7. Open the app on a second PC: the queue updates there without reloading.
8. Sign out, and check an operator cannot open Reports or Users.

## Before real use

`npm run dev` is for testing only. For daily use, start it with `scripts\Start-FastrackInventory.ps1` and `scripts\Register-StartupTask.ps1`, set a fixed address, add IT's HTTPS certificate (`TLS_CERT_FILE` and `TLS_KEY_FILE` in `backend\.env`), schedule backups and practise one restore. See [IT_DEPLOYMENT_REQUEST.md](IT_DEPLOYMENT_REQUEST.md).

**Do not expose PostgreSQL (5432) or the API (3001) to the public internet.**

