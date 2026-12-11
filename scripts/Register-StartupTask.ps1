# Make the server start by itself when the office PC turns on, and restart if it ever stops.
# Run PowerShell as Administrator. Usage: .\Register-StartupTask.ps1   (remove with -Remove)
param([switch]$Remove)
$ErrorActionPreference='Stop'
$name='Fastrack Inventory Server'
if($Remove){Unregister-ScheduledTask -TaskName $name -Confirm:$false -ErrorAction SilentlyContinue;Write-Host 'Startup task removed.';return}
$root=Split-Path $PSScriptRoot -Parent
$logs=Join-Path $root 'logs';New-Item -ItemType Directory -Force -Path $logs|Out-Null
$start=Join-Path $PSScriptRoot 'Start-FastrackInventory.ps1'
# Before each start, keep the log under 10 MB: the old one moves to server.old.log
$arg='-NoProfile -ExecutionPolicy Bypass -Command "$l=''{1}'';if((Test-Path $l) -and (Get-Item $l).Length -gt 10MB){{Move-Item $l ($l -replace ''\.log$'',''.old.log'') -Force}};& ''{0}'' *>> $l"' -f $start,(Join-Path $logs 'server.log')
$action=New-ScheduledTaskAction -Execute 'powershell.exe' -Argument $arg
$trigger=New-ScheduledTaskTrigger -AtStartup
$principal=New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest
$settings=New-ScheduledTaskSettingsSet -RestartCount 99 -RestartInterval (New-TimeSpan -Minutes 1) -ExecutionTimeLimit (New-TimeSpan -Seconds 0) -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
Register-ScheduledTask -TaskName $name -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Description 'Starts Fastrack Inventory when the PC boots' -Force|Out-Null
Write-Host "Done. The server now starts when this PC starts. Log: $logs\server.log" -ForegroundColor Green
Write-Host "Start it now without rebooting: Start-ScheduledTask -TaskName '$name'"
Write-Host 'Also check that the PostgreSQL service is set to Automatic (services.msc).'
