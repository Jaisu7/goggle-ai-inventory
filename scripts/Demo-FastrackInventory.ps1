# Set up a DEMO of Fastrack Inventory on a laptop, with made-up data, in one command.
# Use this to show the system to people. It never touches a real installation:
# it uses its own database (fastrack_demo) and its own settings file.
#
#   powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\Demo-FastrackInventory.ps1
#
# Needs: Node.js 20+ and PostgreSQL 16, both already installed.
# Stop the demo with Ctrl+C. Run it again any time; -Fresh wipes the demo data and starts over.
#
# -Empty: no made-up data, to try the system with your own. It uses a separate database
# (fastrack_test) with the racks, materials and companies, and only the admin account.
# Sign in as admin, add people in Users, then sheets in Stock In. -Empty -Fresh empties it again.
# The demo database is left alone, and so is the real one.
param([int]$Port=3002,[switch]$Fresh,[switch]$Empty,[string]$PgUser='postgres')
$Db=if($Empty){'fastrack_test'}else{'fastrack_demo'}
$ErrorActionPreference='Stop'
function pass($m){Write-Host ('PASS  '+$m) -ForegroundColor Green}
function info($m){Write-Host ('      '+$m)}
function fail($m){Write-Host ('FAIL  '+$m) -ForegroundColor Red}
$root=Split-Path $PSScriptRoot -Parent
Set-Location -LiteralPath $root

$npm=(Get-Command npm.cmd -ErrorAction SilentlyContinue).Source
if(-not $npm){fail 'Node.js is not installed. Get it from nodejs.org (LTS), reopen PowerShell and run this again.';exit 1}
$psql=(Get-Command psql.exe -ErrorAction SilentlyContinue).Source
if(-not $psql){$psql=Get-ChildItem "$env:ProgramFiles\PostgreSQL\*\bin\psql.exe" -ErrorAction SilentlyContinue|Sort-Object FullName -Descending|Select-Object -First 1 -ExpandProperty FullName}
if(-not $psql){fail 'PostgreSQL is not installed. Get it from postgresql.org/download/windows and run this again.';exit 1}
pass 'Node.js and PostgreSQL found.'

Write-Host ''
Write-Host 'Enter the password you chose when you installed PostgreSQL.' -ForegroundColor Yellow
$sec=Read-Host ("Password for PostgreSQL user '"+$PgUser+"'") -AsSecureString
$p=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec)
try{$env:PGPASSWORD=[Runtime.InteropServices.Marshal]::PtrToStringBSTR($p)}
finally{[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($p)}

try{
 & $psql -X -q -h 127.0.0.1 -U $PgUser -d postgres -c 'SELECT 1' | Out-Null
 if($LASTEXITCODE -ne 0){throw 'Could not sign in to PostgreSQL. Check the password and that the service is running.'}
 pass 'Signed in to PostgreSQL.'

 if($Fresh){
  & $psql -X -q -h 127.0.0.1 -U $PgUser -d postgres -c "DROP DATABASE IF EXISTS $Db" | Out-Null
  pass ('Old data removed from '+$Db+'.')
 }
 $exists=(& $psql -X -t -A -h 127.0.0.1 -U $PgUser -d postgres -c "SELECT 1 FROM pg_database WHERE datname='$Db'")
 if(-not $exists){
  & $psql -X -q -h 127.0.0.1 -U $PgUser -d postgres -c "CREATE DATABASE $Db" | Out-Null
  if($LASTEXITCODE -ne 0){throw ('Could not create the database '+$Db)}
  pass ('Database '+$Db+' created.')
 } else { pass ('Database '+$Db+' already there, keeping what is in it.') }

 foreach($f in Get-ChildItem (Join-Path $root 'database') -Filter '*.sql' | Sort-Object Name){
  & $psql -X -q -v ON_ERROR_STOP=1 -h 127.0.0.1 -U $PgUser -d $Db -f $f.FullName
  if($LASTEXITCODE -ne 0){throw ('Database setup failed at '+$f.Name)}
 }
 pass 'Database tables are up to date.'

 $envFile=Join-Path $root 'backend\.env.demo'
 $pw=[Uri]::EscapeDataString($env:PGPASSWORD)
 $envLines=@(
  "PORT=$Port"
  'HOST=0.0.0.0'
  'SERVE_FRONTEND=true'
  'COOKIE_SECURE=false'
  'DB_WAIT_SECONDS=120'
  'APP_TZ=Asia/Dubai'
  "DATABASE_URL=postgresql://${PgUser}:$pw@127.0.0.1:5432/$Db"
 )
 # The file is locked to the Windows user who last started the demo. If someone else starts it now,
 # take it back (works from an Administrator window) instead of failing with "access denied".
 try { $envLines | Set-Content -LiteralPath $envFile -Encoding UTF8 -ErrorAction Stop }
 catch {
  & takeown.exe /f $envFile /a | Out-Null
  & icacls.exe $envFile /grant '*S-1-5-32-544:(F)' | Out-Null
  Remove-Item -LiteralPath $envFile -Force -ErrorAction SilentlyContinue
  try { $envLines | Set-Content -LiteralPath $envFile -Encoding UTF8 -ErrorAction Stop }
  catch { throw ('backend\.env.demo belongs to another Windows user. Start this window with "Run as administrator" and try again.') }
 }
 # Readable by this user and by administrators only (it holds the database password).
 & icacls.exe $envFile /inheritance:r /grant:r ($env:USERNAME+':(R,W)') '*S-1-5-32-544:(F)' | Out-Null
 pass 'Demo settings written to backend\.env.demo'

 Push-Location (Join-Path $root 'backend')
 try{
  & $npm install --no-audit --no-fund --silent
  if($LASTEXITCODE -ne 0){throw 'Installing the server parts failed'}
 } finally { Pop-Location }
 Push-Location (Join-Path $root 'frontend')
 try{
  & $npm install --no-audit --no-fund --silent
  if($LASTEXITCODE -ne 0){throw 'Installing the screen parts failed'}
  & $npm run build
  if($LASTEXITCODE -ne 0){throw 'Building the screens failed'}
 } finally { Pop-Location }
 pass 'App built.'

 Push-Location (Join-Path $root 'backend')
 try{
  $env:DOTENV_CONFIG_PATH=$envFile
  $hasAdmin=(& $psql -X -t -A -h 127.0.0.1 -U $PgUser -d $Db -c "SELECT 1 FROM users WHERE role='admin' LIMIT 1")
  if(-not $hasAdmin){
   $env:BOOTSTRAP_USERNAME='admin'
   $env:BOOTSTRAP_NAME='Demo Admin'
   $env:BOOTSTRAP_PASSWORD='DemoAdmin2026!'
   & $npm run bootstrap --silent | Out-Null
   pass 'Admin account created: admin / DemoAdmin2026!'
  } else { pass 'Admin account already there.' }
  if($Empty){pass 'No made-up data: the database is empty apart from racks, materials and the admin.'}
  else{& $npm run seed:demo --silent}
 } finally {
  Pop-Location
  foreach($v in @('BOOTSTRAP_USERNAME','BOOTSTRAP_NAME','BOOTSTRAP_PASSWORD')){Remove-Item ('Env:'+$v) -ErrorAction SilentlyContinue}
 }

 $rule='Fastrack Inventory DEMO (port '+$Port+')'
 try{
  Get-NetFirewallRule -DisplayName $rule -ErrorAction SilentlyContinue | Remove-NetFirewallRule -ErrorAction SilentlyContinue
  New-NetFirewallRule -DisplayName $rule -Direction Inbound -Protocol TCP -LocalPort $Port -Profile Private -Action Allow -ErrorAction Stop | Out-Null
  pass ('Firewall opened on port '+$Port+' for your private network, so phones can reach it.')
 } catch {
  Write-Host ('WARN  Could not open the firewall. Phones may not connect. Close this, right-click PowerShell, "Run as administrator", and run this script again.') -ForegroundColor Yellow
 }

 Write-Host ''
 Write-Host '============================================================' -ForegroundColor Green
 Write-Host ' The demo is ready. Open these addresses:' -ForegroundColor Green
 Write-Host '============================================================' -ForegroundColor Green
 Write-Host ('  On this laptop:   http://127.0.0.1:'+$Port)
 $ips=Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue | Where-Object {$_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*'}
 foreach($ip in $ips){Write-Host ('  Phones / others:  http://'+$ip.IPAddress+':'+$Port) -ForegroundColor Cyan}
 Write-Host ''
 info 'Everyone must be on the same Wi-Fi as this laptop.'
 if($Empty){
  info 'Sign in:  admin / DemoAdmin2026!'
  info 'Then: Users (add people), Stock In (add sheets), Jobs (add jobs).'
 } else {
  info 'Sign in:  admin / DemoAdmin2026!   or any demo name below / DemoPass2026!'
  info '  jithin@manager  aneesh@programmer  rahul@operator  franklin@store'
  info '  stemil@accountant  prasad@owner  amal@designer  jaise@admin'
 }
 Write-Host ''
 info 'Press Ctrl+C to stop the demo.'
 Write-Host ''

 Push-Location (Join-Path $root 'backend')
 try{
  $env:DOTENV_CONFIG_PATH=$envFile
  & node -r dotenv/config src/server.js
 } finally { Pop-Location }

} catch {
 fail $_.Exception.Message
 exit 1
} finally {
 Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue
 Remove-Item Env:DOTENV_CONFIG_PATH -ErrorAction SilentlyContinue
}
