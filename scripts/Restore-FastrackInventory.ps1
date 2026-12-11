# Restore the database from a backup file. This REPLACES all current data.
# Usage: .\Restore-FastrackInventory.ps1 -File ..\backups\fastrack-20261204-020000.dump
# Stop the server (close the Start window) before restoring.
param([Parameter(Mandatory=$true)][string]$File)
$ErrorActionPreference='Stop'
$root=Split-Path $PSScriptRoot -Parent
if(-not(Test-Path $File)){throw "File not found: $File"}
$File=(Resolve-Path $File).Path
$lines=Get-Content (Join-Path $root 'backend\.env')
$dbUrl=(($lines|Where-Object{$_ -like 'DATABASE_URL=*'})|Select-Object -First 1).Substring(13)
$pgRestore=(Get-Command pg_restore.exe -ErrorAction SilentlyContinue).Source
if(-not $pgRestore){$pgRestore=Get-ChildItem "$env:ProgramFiles\PostgreSQL\*\bin\pg_restore.exe" -ErrorAction SilentlyContinue|Sort-Object FullName -Descending|Select-Object -First 1 -ExpandProperty FullName}
if(-not $pgRestore){throw 'pg_restore.exe not found. Install PostgreSQL client tools.'}
Write-Host "This will REPLACE all current data with: $File" -ForegroundColor Yellow
if((Read-Host 'Type RESTORE to continue') -cne 'RESTORE'){Write-Host 'Cancelled.';exit 0}
Write-Host 'Saving a safety backup of the current data first...'
& (Join-Path $PSScriptRoot 'Backup-FastrackInventory.ps1') -Keep 60
$u=[Uri]$dbUrl;$cred=$u.UserInfo.Split(':',2)
$env:PGPASSWORD=[Uri]::UnescapeDataString($cred[1])
try{
 & $pgRestore --clean --if-exists --no-owner --exit-on-error -h $u.Host -p $u.Port -U ([Uri]::UnescapeDataString($cred[0])) -d $u.AbsolutePath.TrimStart('/') $File
 if($LASTEXITCODE -ne 0){throw "pg_restore failed (exit $LASTEXITCODE). The safety backup made just before is in the backups folder."}
}finally{Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue}
Write-Host 'Restore finished. Start the server again with scripts\Start-FastrackInventory.ps1' -ForegroundColor Green
