# Basic check; does not create or modify inventory records.
$ErrorActionPreference='Stop'
$root=Split-Path $PSScriptRoot -Parent
$envPath=Join-Path $root 'backend\.env'
$portLine=if(Test-Path -LiteralPath $envPath){((Get-Content -LiteralPath $envPath)|Where-Object{$_ -like 'PORT=*'}|Select-Object -First 1)}else{$null}
$port=if($portLine){$portLine.Substring(5)}else{'3001'}
$envLines=if(Test-Path -LiteralPath $envPath){Get-Content -LiteralPath $envPath}else{@()}
$tls=$envLines|Where-Object{$_ -match '^TLS_CERT_FILE=.+'}|Select-Object -First 1
$scheme=if($tls){'https'}else{'http'}
# A company certificate is made for the server's name, not 127.0.0.1, so skip the name check for this local test
if($tls -and $PSVersionTable.PSVersion.Major -lt 6){[Net.ServicePointManager]::ServerCertificateValidationCallback={$true}}
$skip=if($tls -and $PSVersionTable.PSVersion.Major -ge 6){@{SkipCertificateCheck=$true}}else{@{}}
$uri=$scheme+'://127.0.0.1:'+$port+'/api/health'
try {
 $result=Invoke-RestMethod -Uri $uri -Method Get -TimeoutSec 8 @skip
 if($result.status -eq 'ok'){Write-Host 'PASS: Local API and PostgreSQL are responding.' -ForegroundColor Green}
 else {throw 'Unexpected API health response'}
} catch {Write-Host 'FAIL: API is unavailable. Start the application and inspect its console errors.' -ForegroundColor Red; throw}
try {
 $page=Invoke-WebRequest -UseBasicParsing -Uri ($scheme+'://127.0.0.1:'+$port+'/') -TimeoutSec 8 @skip
 if($page.StatusCode -eq 200){Write-Host 'PASS: Frontend responds.' -ForegroundColor Green}
 else {throw 'Unexpected frontend response'}
} catch {Write-Host 'FAIL: Frontend is unavailable or not built.' -ForegroundColor Red; throw}
# Can other PCs on the factory network actually reach it?
$bind=if(Test-Path -LiteralPath $envPath){((Get-Content -LiteralPath $envPath)|Where-Object{$_ -like 'HOST=*'}|Select-Object -First 1)}else{$null}
if($bind -and $bind -notlike '*0.0.0.0*'){Write-Host 'FAIL: HOST in backend\.env is not 0.0.0.0, so only this PC can open the app.' -ForegroundColor Red}
else{Write-Host 'PASS: The app listens for the whole network (HOST=0.0.0.0).' -ForegroundColor Green}
$rule=Get-NetFirewallRule -DisplayName ('Fastrack Inventory (port '+$port+')') -ErrorAction SilentlyContinue
if($rule){
 $prof=($rule|Get-NetFirewallRule|Select-Object -ExpandProperty Profile) -join ', '
 Write-Host ('PASS: Firewall rule found, profiles: '+$prof) -ForegroundColor Green
 $active=(Get-NetConnectionProfile -ErrorAction SilentlyContinue|Select-Object -ExpandProperty NetworkCategory -Unique)
 foreach($a in $active){if($prof -notlike ('*'+$a+'*')){Write-Host ('WARN: this PC is on a "'+$a+'" network, which the rule does not cover.') -ForegroundColor Yellow}}
}else{Write-Host 'WARN: No firewall rule for this port. Other PCs may be blocked. Re-run the installer as Administrator.' -ForegroundColor Yellow}
$ips=Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue|Where-Object{$_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*'}
foreach($ip in $ips){Write-Host ('      Staff open: '+$scheme+'://'+$ip.IPAddress+':'+$port)}
$dirLine=$envLines|Where-Object{$_ -like 'BACKUP_DIR=*'}|Select-Object -First 1
$backupDir=if($dirLine){$dirLine.Substring(11)}else{Join-Path $root 'backups'}
$latest=Get-ChildItem -LiteralPath $backupDir -Filter 'fastrack-*.dump' -ErrorAction SilentlyContinue|Sort-Object LastWriteTime -Descending|Select-Object -First 1
if($latest){
 $age=[math]::Round(((Get-Date)-$latest.LastWriteTime).TotalHours)
 if($age -le 36){Write-Host ('PASS: Last backup '+$age+' hour(s) ago: '+$latest.Name) -ForegroundColor Green}
 else{Write-Host ('WARN: The newest backup is '+$age+' hours old. Check the backup task.') -ForegroundColor Yellow}
}else{Write-Host 'WARN: No backup found yet. Run scripts\Register-BackupTask.ps1 as Administrator.' -ForegroundColor Yellow}
Write-Host ''
Write-Host 'This is a quick check of the server itself. Day-to-day stock accuracy still depends on staff following the workflow.'
