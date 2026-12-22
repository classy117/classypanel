# Sets up the daily backup copy on this PC. It needs no administrator rights. Right-click it and choose
# "Run with PowerShell". It adds a folder in your local app data, a key that can only download backups,
# and one scheduled task. To undo it, see "copies on another computer" in README.md.
# Get it from the panel (settings, backup copies), so the server's address is filled in.
param(
    [string]$Server,  # the address of the computer running classypanel; asked for if not given
    [string]$User,
    [string]$Folder = "$env:USERPROFILE\classypanel-backups"
)
$ErrorActionPreference = 'Stop'
$Default = '@SERVER@'  # the panel fills these in when you download it
if ($Default -notmatch '^[A-Za-z0-9.:-]+$') { $Default = '' }
if (-not $User) { $User = if ('@USER@' -match '^[a-z_][a-z0-9_-]*$') { '@USER@' } else { 'minecraft' } }
# A PC that was set up before 1.29.0 keeps its folder and task.
$App = "$env:LOCALAPPDATA\classypanel-copies"
$Task = 'classypanel backup copy'
$old = Get-ChildItem -LiteralPath $env:LOCALAPPDATA -Directory -Filter '*-backup-copy' | Where-Object { Test-Path -LiteralPath "$($_.FullName)\copy-backups.ps1" } | Select-Object -First 1
if ($old) { $App = $old.FullName; $Task = $old.Name -replace '-', ' ' }

foreach ($tool in 'ssh.exe', 'ssh-keygen.exe') {
    if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) { throw "$tool is missing. Add 'OpenSSH Client' in Windows Settings, under Optional features." }
}
New-Item -ItemType Directory -Path $App -Force | Out-Null
Copy-Item -LiteralPath "$PSScriptRoot\copy-backups.ps1" -Destination $App -Force
if (-not (Test-Path -LiteralPath "$App\settings.json")) {
    while (-not $Server) {
        $Server = (Read-Host ('The address of the computer running classypanel' + $(if ($Default) { " [$Default]" } else { ', like 192.168.1.20' }))).Trim()
        if (-not $Server) { $Server = $Default }
    }
    @{ server = $Server; user = $User; folder = $Folder } | ConvertTo-Json | Set-Content -LiteralPath "$App\settings.json" -Encoding UTF8
}

# The key is named after this PC, so the panel can tell the computers apart.
$Name = ($env:COMPUTERNAME.ToLower() -replace '[^a-z0-9._-]', '-').TrimStart('.', '_', '-')
if ($Name.Length -gt 30) { $Name = $Name.Substring(0, 30) }
if (-not $Name) { $Name = 'windows-pc' }
if (-not (Test-Path -LiteralPath "$App\key")) {
    $arguments = '-q -t ed25519 -N "" -C ' + $Name + ' -f "' + $App + '\key"'
    Start-Process -FilePath 'ssh-keygen.exe' -ArgumentList $arguments -NoNewWindow -Wait
}
$public = (Get-Content -LiteralPath "$App\key.pub" -Raw).Trim()
Write-Host ''
Write-Host 'In the panel, open settings, then "backup copies", press "add a computer" and paste this.'
Write-Host 'It has been copied, so you can just paste it there:'
Write-Host ''
Write-Host "  $public"
Write-Host ''
Write-Host "(Or on the server: sudo /opt/classypanel/allow-copies.sh '$public')"
try { Set-Clipboard -Value $public } catch { }
Read-Host "When the panel says it's added, come back here and press Enter" | Out-Null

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
Write-Host "All set. Copies are in the daily, weekly and monthly folders in $Folder."
Write-Host 'Windows makes a new daily copy every day. The weekly and monthly folders fill up over the next week or so.'
