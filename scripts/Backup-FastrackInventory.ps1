# Back up the Fastrack Inventory database to a dated file, and optionally to a second place
# off this machine (USB drive, NAS share, or a synced OneDrive/Google Drive folder).
#
#   .\Backup-FastrackInventory.ps1
#   .\Backup-FastrackInventory.ps1 -CopyTo 'E:\Fastrack Backups'
#   .\Backup-FastrackInventory.ps1 -CopyTo '\\NAS\backups\fastrack' -KeepDays 30
#
# If PowerShell refuses to run this file:
#   powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\Backup-FastrackInventory.ps1
param([int]$KeepDays=30,[string]$CopyTo='',[int]$Keep=0)
$ErrorActionPreference='Stop'
function pass($m){Write-Host ('PASS  '+$m) -ForegroundColor Green}
function warn($m){Write-Host ('WARN  '+$m) -ForegroundColor Yellow}
function fail($m){Write-Host ('FAIL  '+$m) -ForegroundColor Red}
if($KeepDays -lt 1 -or $KeepDays -gt 3650){throw 'KeepDays must be between 1 and 3650'}

$root=Split-Path $PSScriptRoot -Parent
$envPath=Join-Path $root 'backend\.env'
if(-not(Test-Path -LiteralPath $envPath)){fail 'Not installed: backend\.env not found'; throw 'Not installed'}
$lines=Get-Content -LiteralPath $envPath
$dbUrl=(($lines|Where-Object{$_ -like 'DATABASE_URL=*'})|Select-Object -First 1).Substring(13)
$dirLine=(($lines|Where-Object{$_ -like 'BACKUP_DIR=*'})|Select-Object -First 1)
$dir=if($dirLine){$dirLine.Substring(11)}else{Join-Path $root 'backups'}

$pgDump=(Get-Command pg_dump.exe -ErrorAction SilentlyContinue).Source
if(-not $pgDump){$pgDump=Get-ChildItem "$env:ProgramFiles\PostgreSQL\*\bin\pg_dump.exe" -ErrorAction SilentlyContinue|Sort-Object FullName -Descending|Select-Object -First 1 -ExpandProperty FullName}
if(-not $pgDump){fail 'pg_dump.exe not found. Install the PostgreSQL client tools.'; throw 'pg_dump missing'}
$pgRestore=Join-Path (Split-Path $pgDump) 'pg_restore.exe'

$u=[Uri]$dbUrl;$cred=$u.UserInfo.Split(':',2)
New-Item -ItemType Directory -Force -Path $dir|Out-Null
$name='fastrack-'+(Get-Date -Format 'yyyyMMdd-HHmmss')+'.dump'
$tmp=Join-Path $dir ($name+'.tmp');$final=Join-Path $dir $name
$env:PGPASSWORD=[Uri]::UnescapeDataString($cred[1])
try{
 & $pgDump --format=custom --no-owner -h $u.Host -p $u.Port -U ([Uri]::UnescapeDataString($cred[0])) -f $tmp $u.AbsolutePath.TrimStart('/')
 if($LASTEXITCODE -ne 0){throw "pg_dump failed (exit $LASTEXITCODE)"}
 & $pgRestore --list $tmp | Out-Null
 if($LASTEXITCODE -ne 0){throw 'Backup file failed verification'}
 Move-Item -LiteralPath $tmp -Destination $final
}catch{
 fail ('Backup failed: '+$_.Exception.Message)
 throw
}finally{
 Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue
 if(Test-Path -LiteralPath $tmp){Remove-Item -LiteralPath $tmp -Force}
}
$kb=[math]::Round((Get-Item -LiteralPath $final).Length/1KB)
pass ('Backup saved on this PC: '+$final+' ('+$kb+' KB)')

# Keep the last $KeepDays days here. -Keep is the old "number of files" option and still works.
$cutoff=(Get-Date).AddDays(-$KeepDays)
$old=@(Get-ChildItem -LiteralPath $dir -Filter 'fastrack-*.dump' | Where-Object {$_.LastWriteTime -lt $cutoff})
if($Keep -gt 0){$old=@(Get-ChildItem -LiteralPath $dir -Filter 'fastrack-*.dump'|Sort-Object LastWriteTime -Descending|Select-Object -Skip $Keep)}
# Never delete the only copy, however old it looks.
$all=@(Get-ChildItem -LiteralPath $dir -Filter 'fastrack-*.dump')
if($all.Count -gt $old.Count -and $old.Count -gt 0){
 $old | Remove-Item -Force -ErrorAction SilentlyContinue
 pass ('Removed '+$old.Count+' local backup(s) older than '+$KeepDays+' days.')
}

# Second copy, off this machine. A dead hard disk must not take the stock records with it.
if($CopyTo){
 try{
  if(-not(Test-Path -LiteralPath $CopyTo)){New-Item -ItemType Directory -Force -Path $CopyTo|Out-Null}
  $dest=Join-Path $CopyTo $name
  Copy-Item -LiteralPath $final -Destination $dest -Force
  $srcLen=(Get-Item -LiteralPath $final).Length;$dstLen=(Get-Item -LiteralPath $dest).Length
  if($srcLen -ne $dstLen){throw 'the copy is a different size from the original'}
  pass ('Second copy written to: '+$dest)
  $oldAway=@(Get-ChildItem -LiteralPath $CopyTo -Filter 'fastrack-*.dump' | Where-Object {$_.LastWriteTime -lt $cutoff})
  $allAway=@(Get-ChildItem -LiteralPath $CopyTo -Filter 'fastrack-*.dump')
  if($allAway.Count -gt $oldAway.Count -and $oldAway.Count -gt 0){
   $oldAway | Remove-Item -Force -ErrorAction SilentlyContinue
   pass ('Removed '+$oldAway.Count+' copy(ies) older than '+$KeepDays+' days from '+$CopyTo)
  }
 }catch{
  # The backup on this PC is already safe, so a missing USB drive must not fail the whole job.
  warn ('Could not write the second copy to '+$CopyTo+': '+$_.Exception.Message)
  warn 'Check that the USB drive is plugged in, or that the network folder is reachable.'
 }
}else{
 warn 'No second copy made. Use -CopyTo to send a copy to a USB drive, a NAS or a synced cloud folder.'
}
