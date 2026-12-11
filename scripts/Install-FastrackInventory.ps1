# Fastrack Inventory setup. Safe to re-run: if backend\.env exists, only dependencies,
# the web build and the database updates are refreshed.
#
#   .\Install-FastrackInventory.ps1                      office PC, Private network only
#   .\Install-FastrackInventory.ps1 -AllowDomainProfile  company server joined to a Windows domain
#   .\Install-FastrackInventory.ps1 -Port 3001
#
# PowerShell blocks scripts by default. If it refuses to run this file, start it with:
#   powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\Install-FastrackInventory.ps1
param([int]$Port=3001,[switch]$AllowDomainProfile)
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
Set-Location -LiteralPath $root
if($Port -lt 1 -or $Port -gt 65535){throw 'Port must be between 1 and 65535'}
function pass($m){Write-Host ('PASS  '+$m) -ForegroundColor Green}
function warn($m){Write-Host ('WARN  '+$m) -ForegroundColor Yellow}
function fail($m){Write-Host ('FAIL  '+$m) -ForegroundColor Red}
function reveal($s) {
 $p=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($s)
 try {[Runtime.InteropServices.Marshal]::PtrToStringBSTR($p)}
 finally {[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($p)}
}
function check($label) {if($LASTEXITCODE -ne 0){throw "$label failed (exit $LASTEXITCODE)"}}
function privateFile($path,$text) {
 [IO.File]::WriteAllText($path,$text,[Text.UTF8Encoding]::new($false))
 $account=$env:USERNAME+':(R,W)'
 # The startup and backup tasks run as SYSTEM (S-1-5-18); Administrators (S-1-5-32-544) can fix it later
 & icacls.exe $path /inheritance:r /grant:r $account '*S-1-5-18:(R)' '*S-1-5-32-544:(F)' | Out-Null
 check 'Apply file permissions'
}
function ensureTool($name,$id) {
 $c=Get-Command $name -ErrorAction SilentlyContinue
 if($c){return $c.Source}
 if(-not(Get-Command winget -ErrorAction SilentlyContinue)){throw "Install $id, reopen PowerShell and rerun"}
 if((Read-Host "Allow winget install of $id? (Y/N)") -ne 'Y'){throw "Missing $name"}
 & winget install --id $id --exact --source winget --accept-package-agreements --accept-source-agreements
 check "winget install $id"
 $env:Path=[Environment]::GetEnvironmentVariable('Path','Machine')+';'+[Environment]::GetEnvironmentVariable('Path','User')
 $c=Get-Command $name -ErrorAction SilentlyContinue
 if(-not $c){throw "Restart PowerShell and rerun setup"}
 return $c.Source
}
Write-Host 'FASTRACK Inventory setup (factory network)' -ForegroundColor Green
if((Read-Host 'Type YES to continue') -cne 'YES'){exit 0}
$node=ensureTool 'node.exe' 'OpenJS.NodeJS.LTS'
$npm=ensureTool 'npm.cmd' 'OpenJS.NodeJS.LTS'
if(Test-Path (Join-Path $root 'backend\.env')){
 Write-Host 'Existing installation found: keeping database and settings, refreshing code and applying database updates.' -ForegroundColor Yellow
 $psqlU=(Get-Command psql.exe -ErrorAction SilentlyContinue).Source
 if(-not $psqlU){$psqlU=Get-ChildItem "$env:ProgramFiles\PostgreSQL\*\bin\psql.exe" -ErrorAction SilentlyContinue | Sort-Object FullName -Descending | Select-Object -First 1 -ExpandProperty FullName}
 if(-not $psqlU){throw 'psql.exe not found; cannot apply database updates'}
 $dbUrl=((Get-Content (Join-Path $root 'backend\.env')) | Where-Object {$_ -like 'DATABASE_URL=*'}).Substring(13)
 foreach($f in Get-ChildItem (Join-Path $root 'database') -Filter '*.sql' | Sort-Object Name){& $psqlU -X -v ON_ERROR_STOP=1 $dbUrl -f $f.FullName; check ('Database update '+$f.Name)}
 Push-Location (Join-Path $root 'backend'); try {& $npm install --no-audit --no-fund; check 'Backend install'} finally {Pop-Location}
 Push-Location (Join-Path $root 'frontend'); try {& $npm install --no-audit --no-fund; check 'Frontend install'; & $npm run build; check 'Frontend build'} finally {Pop-Location}
 pass 'Code, web build and database are up to date.'
 Write-Host 'Start with scripts\Start-FastrackInventory.ps1'
 exit 0
}
$psql=(Get-Command psql.exe -ErrorAction SilentlyContinue).Source
if(-not $psql){$psql=Get-ChildItem "$env:ProgramFiles\PostgreSQL\*\bin\psql.exe" -ErrorAction SilentlyContinue | Sort-Object FullName -Descending | Select-Object -First 1 -ExpandProperty FullName}
if(-not $psql){throw 'Install PostgreSQL 16+ from postgresql.org/download/windows and rerun'}
$pgUser=Read-Host 'PostgreSQL superuser (Enter for postgres)'
if(-not $pgUser){$pgUser='postgres'}
if($pgUser -notmatch '^[a-zA-Z_][a-zA-Z0-9_]{0,62}$'){throw 'Invalid superuser name'}
$adminPass=reveal (Read-Host 'PostgreSQL superuser password' -AsSecureString)
$dbPass=[Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(36)).Replace('+','-').Replace('/','_').TrimEnd('=')
$temp=Join-Path $env:TEMP ('fastrack-'+[guid]::NewGuid().ToString('N')+'.sql')
try {
 # Create the role, or reset its password if a previous install left one behind,
 # otherwise the new .env password would not match and nothing could log in.
 $sql="SELECT 'CREATE ROLE fastrack LOGIN PASSWORD ''"+$dbPass+"''' WHERE NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='fastrack') \gexec"
 $sql += [Environment]::NewLine + "ALTER ROLE fastrack LOGIN PASSWORD '"+$dbPass+"';"
 $sql += [Environment]::NewLine + "SELECT 'CREATE DATABASE fastrack_inventory OWNER fastrack' WHERE NOT EXISTS(SELECT 1 FROM pg_database WHERE datname='fastrack_inventory') \gexec"
 privateFile $temp $sql
 $env:PGPASSWORD=$adminPass
 & $psql -X -v ON_ERROR_STOP=1 -h 127.0.0.1 -U $pgUser -d postgres -f $temp
 check 'Database creation'
} finally {
 Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue
 $adminPass=$null
 Remove-Item $temp -Force -ErrorAction SilentlyContinue
}
$env:PGPASSWORD=$dbPass
try {
 & $psql -X -v ON_ERROR_STOP=1 -h 127.0.0.1 -U fastrack -d fastrack_inventory -c 'SELECT current_user;'
 check 'Verify dedicated database credentials'
 foreach($f in Get-ChildItem (Join-Path $root 'database') -Filter '*.sql' | Sort-Object Name){& $psql -X -v ON_ERROR_STOP=1 -h 127.0.0.1 -U fastrack -d fastrack_inventory -f $f.FullName; check ('Schema migration '+$f.Name)}
} finally {Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue}
# HOST=0.0.0.0 makes the app answer other PCs on the factory network, not just this machine.
$settings=@'
PORT=__PORT__
HOST=0.0.0.0
SERVE_FRONTEND=true
COOKIE_SECURE=false
DB_WAIT_SECONDS=180
BACKUP_DIR=__BACKUPS__
DATABASE_URL=postgresql://fastrack:__PASSWORD__@127.0.0.1:5432/fastrack_inventory
'@
privateFile (Join-Path $root 'backend\.env') ($settings.Replace('__PASSWORD__',$dbPass).Replace('__PORT__',[string]$Port).Replace('__BACKUPS__',(Join-Path $root 'backups')))
try {
 Push-Location (Join-Path $root 'backend')
 try {& $npm install --no-audit --no-fund; check 'Backend install'} finally {Pop-Location}
 Push-Location (Join-Path $root 'frontend')
 try {& $npm install --no-audit --no-fund; check 'Frontend install'; & $npm run build; check 'Frontend build'} finally {Pop-Location}
 $env:BOOTSTRAP_USERNAME=Read-Host 'First admin username (Enter for admin)'
 if(-not $env:BOOTSTRAP_USERNAME){$env:BOOTSTRAP_USERNAME='admin'}
 $env:BOOTSTRAP_NAME=Read-Host 'Admin name (Enter for Inventory Administrator)'
 if(-not $env:BOOTSTRAP_NAME){$env:BOOTSTRAP_NAME='Inventory Administrator'}
 $env:BOOTSTRAP_PASSWORD=reveal (Read-Host 'Choose admin password, 12+ characters' -AsSecureString)
 if($env:BOOTSTRAP_PASSWORD.Length -lt 12){throw 'Admin password too short'}
 Push-Location (Join-Path $root 'backend')
 try {& $npm run bootstrap; check 'Admin bootstrap'} finally {Pop-Location}
 # Open the port for the office network only. Never for Public networks.
 $profiles=if($AllowDomainProfile){'Private','Domain'}else{,'Private'}
 $ruleName='Fastrack Inventory (port '+$Port+')'
 try {
  Get-NetFirewallRule -DisplayName $ruleName -ErrorAction SilentlyContinue | Remove-NetFirewallRule -ErrorAction SilentlyContinue
  New-NetFirewallRule -DisplayName $ruleName -Direction Inbound -Protocol TCP -LocalPort $Port -Profile $profiles -Action Allow -ErrorAction Stop | Out-Null
  pass ('Firewall opened for port '+$Port+' on: '+($profiles -join ', ')+' (never Public).')
  $active=(Get-NetConnectionProfile -ErrorAction SilentlyContinue | Select-Object -ExpandProperty NetworkCategory -Unique)
  foreach($a in $active){
   if($profiles -notcontains [string]$a){
    warn ('This PC is on a "'+$a+'" network, which the rule above does not cover, so other PCs may not reach the app.')
    if([string]$a -eq 'Domain'){Write-Host '      This is a domain-joined machine: re-run with -AllowDomainProfile'}
    if([string]$a -eq 'Public'){Write-Host '      Set the office network to Private in Windows network settings, then re-run.'}
   } else {pass ('The active network profile ('+$a+') is covered by the rule.')}
  }
 } catch {fail ('Could not open the firewall. Run PowerShell as Administrator and re-run, or add an inbound TCP '+$Port+' rule for the Private profile by hand.')}
 pass 'Setup finished.'
 Write-Host ''
 Write-Host 'Next steps:'
 Write-Host '  1. scripts\Start-FastrackInventory.ps1          start it now'
 Write-Host '  2. scripts\Register-StartupTask.ps1             start it automatically after a reboot (as Administrator)'
 Write-Host '  3. scripts\Register-BackupTask.ps1 -CopyTo E:\FastrackBackups   daily backup to a USB drive or NAS (as Administrator)'
 Write-Host '  4. scripts\Test-FastrackInventory.ps1           check it answers'
} finally {
 foreach($v in @('BOOTSTRAP_USERNAME','BOOTSTRAP_NAME','BOOTSTRAP_PASSWORD')){Remove-Item ('Env:'+$v) -ErrorAction SilentlyContinue}
}
