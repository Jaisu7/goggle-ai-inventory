# Schedule a daily 02:00 backup in Windows Task Scheduler. Run PowerShell as Administrator.
# Usage: .\Register-BackupTask.ps1 [-Time 02:00] [-CopyTo E:\FastrackBackups]
param([string]$Time='02:00',[string]$CopyTo='',[int]$KeepDays=30)
$ErrorActionPreference='Stop'
$script=Join-Path $PSScriptRoot 'Backup-FastrackInventory.ps1'
$arg='-NoProfile -ExecutionPolicy Bypass -File "'+$script+'"'
$arg+=' -KeepDays '+$KeepDays
if($CopyTo){$arg+=' -CopyTo "'+$CopyTo+'"'}
$action=New-ScheduledTaskAction -Execute 'powershell.exe' -Argument $arg
$trigger=New-ScheduledTaskTrigger -Daily -At $Time
$settings=New-ScheduledTaskSettingsSet -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Hours 1)
# SYSTEM so the 02:00 backup runs when nobody is signed in
$principal=New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest
Register-ScheduledTask -TaskName 'Fastrack Inventory Backup' -Action $action -Trigger $trigger -Settings $settings -Principal $principal -Description 'Daily database backup' -Force|Out-Null
Write-Host "PASS  Daily backup scheduled at $Time, keeping $KeepDays days." -ForegroundColor Green
if($CopyTo){Write-Host "      Second copy goes to: $CopyTo";if($CopyTo -like '\\*'){Write-Host '      The task runs as SYSTEM: give this PC''s computer account write access to that share, then test it with Start-ScheduledTask.' -ForegroundColor Yellow}}else{Write-Host '      WARNING: no off-machine copy. Re-run with -CopyTo "E:\FastrackBackups" so one dead disk cannot lose the stock records.' -ForegroundColor Yellow}
Write-Host "      Test it now: Start-ScheduledTask -TaskName 'Fastrack Inventory Backup'" 
