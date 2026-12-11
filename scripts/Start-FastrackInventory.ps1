# Start the Fastrack Inventory server. Keep this window open. Press Ctrl+C to stop.
# If PowerShell refuses to run this file:
#   powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\Start-FastrackInventory.ps1
$ErrorActionPreference='Stop'
$root=Split-Path $PSScriptRoot -Parent
$envPath=Join-Path $root 'backend\.env'
if(-not(Test-Path -LiteralPath $envPath)){throw 'Not installed. Run scripts\Install-FastrackInventory.ps1 first.'}
if(-not(Test-Path -LiteralPath (Join-Path $root 'frontend\dist\index.html'))){throw 'Frontend not built. Re-run scripts\Install-FastrackInventory.ps1.'}
$portLine=((Get-Content -LiteralPath $envPath)|Where-Object{$_ -like 'PORT=*'}|Select-Object -First 1)
$port=if($portLine){$portLine.Substring(5)}else{'3001'}
Write-Host 'Starting Fastrack Inventory' -ForegroundColor Green
Write-Host ('On this PC:      http://127.0.0.1:'+$port)
$ips=Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue | Where-Object {$_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*'}
foreach($ip in $ips){Write-Host ('Other PCs:       http://'+$ip.IPAddress+':'+$port)}
Write-Host 'The app waits for PostgreSQL if it is still starting. Keep this window open.'
Push-Location (Join-Path $root 'backend')
try { & npm.cmd start } finally { Pop-Location }
