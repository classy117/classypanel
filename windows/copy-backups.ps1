# Copies the newest checked backup of each game from the classypanel server to this PC.
# Windows runs it every day. To run it yourself, right-click it and choose "Run with PowerShell".
#
# It keeps three copies of different ages, each in its own folder:
#   daily    the newest backup
#   weekly   replaced by the daily copy once it is 7 days old
#   monthly  replaced by the outgoing weekly copy once it is 30 days old
# So right after a swap the monthly copy is already about a week old, and never brand new.
#
# With more than one server there, each has its own copies: the first Minecraft server's are right in the folder,
# Zomboid's in "zomboid", and another one's in a folder like "minecraft2".
#
# An old copy is deleted only after a new one has been downloaded and checked, and a copy is
# checked again before it moves up. Files outside those three folders are never touched.
$ErrorActionPreference = 'Stop'
$App = $PSScriptRoot
$Settings = Get-Content -LiteralPath "$App\settings.json" -Raw -Encoding UTF8 | ConvertFrom-Json
$Main = [string]$Settings.folder
$Label = ''  # what goes before each line in the log, for a server that isn't the first Minecraft one
$Folder = $Main  # where the copies of the game it's busy with go
$User = if ($Settings.user) { [string]$Settings.user } else { 'minecraft' }  # who Minecraft runs as on the server
$WeeklyDays = 7
$MonthlyDays = 30
$NamePattern = '^server-\d{4}(-\d\d){4}\.tar\.gz$'

function Say([string]$Text) {
    $line = (Get-Date -Format 'yyyy-MM-dd HH:mm:ss') + '  ' + $Label + $Text
    Add-Content -LiteralPath "$App\log.txt" -Value $line -Encoding UTF8
    Write-Host $line
}

# Runs one command on the server. With -OutFile, the reply is saved byte for byte.
function Invoke-Server([string]$Command, [string]$OutFile) {
    $info = New-Object System.Diagnostics.ProcessStartInfo
    $info.FileName = (Get-Command ssh.exe).Source
    $info.Arguments = '-n -i "' + $App + '\key" -o BatchMode=yes -o IdentitiesOnly=yes' +
        ' -o StrictHostKeyChecking=accept-new -o ConnectTimeout=15' +
        ' -o ServerAliveInterval=15 -o ServerAliveCountMax=4' +
        ' ' + $User + '@' + $Settings.server + ' "' + $Command + '"'
    $info.UseShellExecute = $false
    $info.CreateNoWindow = $true
    $info.RedirectStandardOutput = $true
    $info.RedirectStandardError = $true
    $process = [System.Diagnostics.Process]::Start($info)
    $problem = $process.StandardError.ReadToEndAsync()
    $text = ''
    if ($OutFile) {
        $file = [System.IO.File]::Create($OutFile)
        try { $process.StandardOutput.BaseStream.CopyTo($file, 1048576) } finally { $file.Dispose() }
    } else {
        $text = $process.StandardOutput.ReadToEnd()
    }
    $process.WaitForExit()
    if ($process.ExitCode -ne 0) { throw ('The server said: ' + $problem.Result.Trim()) }
    return $text.Trim()
}

function Get-Hash([string]$Path) { return (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToLower() }

function Get-When([string]$Name) {
    return [datetime]::ParseExact($Name.Substring(7, 16), 'yyyy-MM-dd-HH-mm', [Globalization.CultureInfo]::InvariantCulture)
}

# The finished copies in one folder, newest first. Each has a .sha256 file beside it.
function Get-Copies([string]$Slot) {
    Get-ChildItem -LiteralPath (Join-Path $Folder $Slot) -File |
        Where-Object { $_.Name -match $NamePattern -and (Test-Path -LiteralPath ($_.FullName + '.sha256')) } |
        Sort-Object Name -Descending
}

function Get-Copy([string]$Slot) { return @(Get-Copies $Slot)[0] }

# Compare a saved copy with its fingerprint. A damaged one is set aside, so it is never moved up.
function Test-Copy($Copy) {
    $wanted = (Get-Content -LiteralPath ($Copy.FullName + '.sha256') -Raw).Trim()
    if ((Get-Hash $Copy.FullName) -eq $wanted -or (Get-Hash $Copy.FullName) -eq $wanted) { return $true }
    Say ('DAMAGED: ' + $Copy.Name + ' in ' + $Copy.Directory.Name + ' no longer matches. It was renamed to .damaged')
    Move-Item -LiteralPath $Copy.FullName -Destination ($Copy.FullName + '.damaged') -Force
    Remove-Item -LiteralPath ($Copy.FullName + '.sha256')
    return $false
}

function Move-Copy($Copy, [string]$Slot) {
    $to = Join-Path (Join-Path $Folder $Slot) $Copy.Name
    Move-Item -LiteralPath $Copy.FullName -Destination $to -Force
    Move-Item -LiteralPath ($Copy.FullName + '.sha256') -Destination ($to + '.sha256') -Force
    Say ($Copy.Name + ' is now the ' + $Slot + ' copy')
}

# One game. The suffix goes after each command, so the server knows which game it's about.
function Copy-Game([string]$Suffix, [bool]$Several) {
    $Slots = 'daily', 'weekly', 'monthly'
    foreach ($slot in $Slots) { New-Item -ItemType Directory -Path (Join-Path $Folder $slot) -Force | Out-Null }

    # Once a week, read every saved copy again to be sure it is still good.
    $marker = "$App\last-recheck" + ($Suffix -replace ' ', '-') + ".txt"
    $due = (-not (Test-Path -LiteralPath $marker)) -or ((Get-Item -LiteralPath $marker).LastWriteTime -lt (Get-Date).AddDays(-7))
    $damaged = 0
    if ($due) {
        foreach ($slot in $Slots) {
            foreach ($copy in @(Get-Copies $slot)) { if (-not (Test-Copy $copy)) { $damaged++ } }
        }
        Set-Content -LiteralPath $marker -Value (Get-Date -Format 's')
        Say ('Rechecked the saved copies. Damaged: ' + $damaged)
    }

    try {
        $answer = Invoke-Server ('newest' + $Suffix)
    } catch {
        # With two games, one that was never played has nothing to copy.
        if ($Several -and $_.Exception.Message -match 'no checked backup yet') { Say "There's no backup yet"; return }
        throw
    }
    $name, $size, $hash = $answer.Split(' ')
    if ($name -notmatch $NamePattern -or $size -notmatch '^\d+$' -or $hash -notmatch '^[0-9a-f]{64}$') {
        throw 'The server sent something unexpected'
    }
    $target = Join-Path (Join-Path $Folder 'daily') $name

    if (Test-Path -LiteralPath ($target + '.sha256')) {
        Say ('Already have the newest backup, ' + $name)
    } else {
        $free = (New-Object System.IO.DriveInfo ([System.IO.Path]::GetPathRoot($Folder))).AvailableFreeSpace
        if ($free -lt ([long]$size + 5GB)) { throw 'not enough free space on this PC' }
        $part = Join-Path $Folder 'download.part'
        $good = $false
        foreach ($try in 1..3) {
            Say ('Downloading ' + $name + ', try ' + $try)
            Invoke-Server ('get ' + $name + $Suffix) $part | Out-Null
            if ((Get-Item -LiteralPath $part).Length -eq [long]$size -and (Get-Hash $part) -eq $hash) { $good = $true; break }
            Say 'The download did not match the original.'
        }
        if (-not $good) { Remove-Item -LiteralPath $part; throw 'three downloads in a row did not match' }

        # The new backup is safely here. Now move the older copies up, if it is time.
        $daily = Get-Copy 'daily'
        $weekly = Get-Copy 'weekly'
        $monthly = Get-Copy 'monthly'
        $now = Get-When $name
        $weeklyDue = (-not $weekly) -or (($now - (Get-When $weekly.Name)).TotalDays -ge $WeeklyDays)
        $monthlyDue = (-not $monthly) -or (($now - (Get-When $monthly.Name)).TotalDays -ge $MonthlyDays)
        if ($daily -and $weeklyDue -and (Test-Copy $daily)) {
            if ($weekly -and $monthlyDue -and (Test-Copy $weekly)) { Move-Copy $weekly 'monthly' }
            Move-Copy $daily 'weekly'
        }
        Move-Item -LiteralPath $part -Destination $target -Force
        Set-Content -LiteralPath ($target + '.sha256') -Value $hash -Encoding ASCII
        Say ('OK: ' + $name + ' is copied and matches the original')
    }

    # Everything is in place, so each folder only needs its newest copy.
    $count = 0
    foreach ($slot in $Slots) {
        foreach ($old in @(Get-Copies $slot | Select-Object -Skip 1)) {
            Remove-Item -LiteralPath $old.FullName
            Remove-Item -LiteralPath ($old.FullName + '.sha256')
            Say ('Removed ' + $old.Name + ' from ' + $slot)
        }
        Get-ChildItem -LiteralPath (Join-Path $Folder $slot) -File |
            Where-Object { $_.Name -match '^server-\d{4}(-\d\d){4}\.tar\.gz\.damaged$' } | Remove-Item
        $count += @(Get-Copies $slot).Count
    }

    Invoke-Server ('done ' + $name + ' ' + $count + $Suffix) | Out-Null
}

# Every server that computer has backups of. A server from before 1.51.0 doesn't know the question, and only has Minecraft's.
try { $games = @((Invoke-Server 'games') -split '\s+' | Where-Object { $_ }) } catch { $games = @('minecraft') }
if (-not $games) { $games = @('minecraft') }
$code = 0
foreach ($game in $games) {
    if ($game -eq 'minecraft') { $suffix = ''; $Label = ''; $Folder = $Main }
    elseif ($game -cmatch '^[a-z]{1,20}[0-9]{0,2}$' -and $game -notin 'daily', 'weekly', 'monthly') { $suffix = ' ' + $game; $Label = $game + ': '; $Folder = Join-Path $Main $game }
    else { continue }
    try {
        Copy-Game $suffix ($games.Count -gt 1)
    } catch {
        Say ('ERROR: ' + $_.Exception.Message)
        try { Invoke-Server ('failed' + $suffix) | Out-Null } catch { }
        $code = 1
    }
}
exit $code
