<# :
@echo off
cls
title classypanel backup copies
set "classypanel=%~f0"
powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "& ([scriptblock]::Create((Get-Content -LiteralPath $env:classypanel -Raw)))" %*
echo.
pause
exit /b
#>
# Sets up the daily backup copy on this PC. Double-click it. It needs no administrator rights, and it can be run again.
# Windows runs the lines above, and those hand the rest to PowerShell. It adds a folder in your local app data, a key that
# can only download backups, and one scheduled task. To undo it, see "copies on another computer" in DETAILS.md.
# Get it from the panel (settings, backups and restarts): that fills in the server's address and copy-backups.ps1.
param(
    [string]$Server,  # the address of the computer running classypanel
    [string]$User,
    [string]$Folder = "$env:USERPROFILE\classypanel-backups"
)
$ErrorActionPreference = 'Stop'
$Copier = @'
@COPIER@
'@
if ($Copier -notmatch 'function') { Write-Host 'Get this script from the panel: settings, backups and restarts, add a computer.'; exit 1 }
if (-not $Server -and '@SERVER@' -match '^[A-Za-z0-9.:-]+$') { $Server = '@SERVER@' }
if (-not $User) { $User = if ('@USER@' -match '^[a-z_][a-z0-9_-]*$') { '@USER@' } else { 'minecraft' } }
# A PC that was set up before 1.29.0 keeps its folder and task.
$App = "$env:LOCALAPPDATA\classypanel-copies"
$Task = 'classypanel backup copy'
$old = Get-ChildItem -LiteralPath $env:LOCALAPPDATA -Directory -Filter '*-backup-copy' | Where-Object { Test-Path -LiteralPath "$($_.FullName)\copy-backups.ps1" } | Select-Object -First 1
if ($old) { $App = $old.FullName; $Task = $old.Name -replace '-', ' ' }

foreach ($tool in 'ssh.exe', 'ssh-keygen.exe') {
    if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) {
        Write-Host "Windows is missing $tool. Add 'OpenSSH Client' in Windows Settings, System, Optional features. Then open this again."
        exit 1
    }
}
New-Item -ItemType Directory -Path $App -Force | Out-Null
Set-Content -LiteralPath "$App\copy-backups.ps1" -Value $Copier -Encoding ASCII
if (Test-Path -LiteralPath "$App\settings.json") {
    $settings = Get-Content -LiteralPath "$App\settings.json" -Raw -Encoding UTF8 | ConvertFrom-Json
    $Server = $settings.server
    $Folder = $settings.folder
    if ($settings.user) { $User = $settings.user }
}
function Save-Settings { @{ server = $Server; user = $User; folder = $Folder } | ConvertTo-Json | Set-Content -LiteralPath "$App\settings.json" -Encoding UTF8 }

# The key is named after this PC, so the panel can tell the computers apart.
$Name = ($env:COMPUTERNAME.ToLower() -replace '[^a-z0-9._-]', '-').TrimStart('.', '_', '-')
if ($Name.Length -gt 30) { $Name = $Name.Substring(0, 30) }
if (-not $Name) { $Name = 'windows-pc' }
if (-not (Test-Path -LiteralPath "$App\key")) {
    $arguments = '-q -t ed25519 -N "" -C ' + $Name + ' -f "' + $App + '\key"'
    Start-Process -FilePath 'ssh-keygen.exe' -ArgumentList $arguments -NoNewWindow -Wait
}
$public = (Get-Content -LiteralPath "$App\key.pub" -Raw).Trim()

# Nothing if the server lets this PC in, and otherwise what ssh said.
function Get-Refusal {
    $ErrorActionPreference = 'Continue'  # what ssh says on the side isn't a reason to stop
    $said = & ssh.exe -n -i "$App\key" -o BatchMode=yes -o IdentitiesOnly=yes -o StrictHostKeyChecking=accept-new -o ConnectTimeout=15 "$User@$Server" games 2>&1 | ForEach-Object { "$_" } | Out-String
    if ($LASTEXITCODE -eq 0) { return '' }
    return "$said".Trim() + ' '
}

while (-not $Server) { $Server = (Read-Host 'The address of the computer running classypanel, like 192.168.1.20').Trim() }
Write-Host ''
Write-Host "Looking for the computer running classypanel, at $Server..."
$told = $false
while ($refusal = Get-Refusal) {
    Write-Host ''
    if ($refusal -match 'Permission denied') {
        if ($told) { Write-Host "The panel hasn't let this PC in yet. Paste this line there and press add:" } else {
            Write-Host 'Found it. Now go back to the panel, to "add a computer", and paste this line there.'
            Write-Host "It's copied already, so you can paste it right away:"
        }
        Write-Host ''
        Write-Host "  $public"
        Write-Host ''
        try { Set-Clipboard -Value $public } catch { }
        Read-Host "Pressed add there? Then press Enter here" | Out-Null
        $told = $true
    } else {
        Write-Host "This PC can't reach it. It has to be on the same network as that computer, or on the same Tailscale."
        Write-Host "(ssh said: $($refusal.Trim()))"
        $other = (Read-Host "Press Enter to try $Server again, or type another address").Trim()
        if ($other) { $Server = $other }
    }
}
Save-Settings
Write-Host "This PC can download the backups."

# Two times a day, in case this PC is off at the first. The second does nothing if the copy is made.
# conhost --headless runs it with no window at all. -WindowStyle Hidden alone still opens one
# when Windows Terminal is the default terminal, as it is on Windows 11.
$action = New-ScheduledTaskAction -Execute 'conhost.exe' -Argument ('--headless powershell.exe -NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File "' + $App + '\copy-backups.ps1"')
$triggers = @((New-ScheduledTaskTrigger -Daily -At '12:30'), (New-ScheduledTaskTrigger -Daily -At '18:30'))
$options = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Hours 3)
Register-ScheduledTask -TaskName $Task -Action $action -Trigger $triggers -Settings $options -Force | Out-Null

Write-Host 'Making the first copy now. This can take a few minutes.'
& powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$App\copy-backups.ps1"
if ($LASTEXITCODE -ne 0) { Write-Host "The first copy did not work. What went wrong is above, and in $App\log.txt."; exit 1 }
Write-Host ''
Write-Host "All set. The copies are in $Folder, and Windows makes a new one every day."
Write-Host 'Its weekly and monthly folders fill up over the next weeks. You can close this window.'
