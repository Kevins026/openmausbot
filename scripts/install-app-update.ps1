param(
    [Parameter(Mandatory=$true)][string]$UiBuildDir,
    [Parameter(Mandatory=$true)][string]$ServerBuildDir,
    [string]$AppAsarBuildPath,
    [string]$ExpectedVersion = '0.1.187'
)
$ErrorActionPreference = 'Stop'
$taskUiBuild = (Resolve-Path -LiteralPath $UiBuildDir).Path
$taskServerBuild = (Resolve-Path -LiteralPath $ServerBuildDir).Path
$taskInstall = [IO.Path]::GetFullPath((Join-Path $env:LOCALAPPDATA 'Programs\openmausbot'))
$taskResources = [IO.Path]::GetFullPath((Join-Path $taskInstall 'resources'))
$taskStamp = Get-Date -Format 'yyyyMMdd-HHmmss'
if (-not (Test-Path -LiteralPath (Join-Path $taskUiBuild 'index.html'))) { throw 'The UI build is missing.' }
if (-not (Test-Path -LiteralPath (Join-Path $taskServerBuild 'index.js'))) { throw 'The server build is missing.' }
foreach ($taskName in @('workbuddy-acp.mjs', 'doubao-acp.mjs', 'desktop-agent-auth.mjs', 'workbuddy-acp-bridge.mjs', 'doubao-acp-bridge.mjs', 'workbuddy-install.mjs')) {
    if (-not (Test-Path -LiteralPath (Join-Path $taskServerBuild "desktop-agents\$taskName"))) { throw "Missing account helper: $taskName" }
}
if (Get-Process -Name OpenMausBot -ErrorAction SilentlyContinue) { throw 'Close OpenMausBot before updating.' }
$taskVersion = Get-ItemProperty -Path 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*' -ErrorAction SilentlyContinue |
    Where-Object DisplayName -eq "OpenMausBot $ExpectedVersion"
if (-not $taskVersion) { throw "Installed version does not match $ExpectedVersion." }
$taskConfig = Join-Path $env:USERPROFILE '.openmausbot\config.json'
$taskUnchanged = @((Join-Path $taskInstall 'OpenMausBot.exe'), $taskConfig)
$taskAsarReport = $null
if ($AppAsarBuildPath) {
    $taskAsarBuild = (Resolve-Path -LiteralPath $AppAsarBuildPath).Path
    $taskAsarReport = Get-Content -LiteralPath "$taskAsarBuild.manifest.json" -Raw | ConvertFrom-Json
    if ($taskAsarReport.version -ne $ExpectedVersion -or $taskAsarReport.sourceSha256 -ne (Get-FileHash -LiteralPath (Join-Path $taskResources 'app.asar') -Algorithm SHA256).Hash -or $taskAsarReport.resultSha256 -ne (Get-FileHash -LiteralPath $taskAsarBuild -Algorithm SHA256).Hash) { throw 'Application language package does not match this installation.' }
    if (-not $taskAsarReport.customUpdatesProtected) { throw 'Custom update protection is required.' }
    foreach ($taskChanged in $taskAsarReport.changed) { if ($taskChanged -notin @('src/locales/en.json','src/locales/zh.json','electron/main.mjs','electron/save-file.mjs','electron/context-menu.mjs','electron/preload.cjs','electron/updater.mjs','electron/custom-build.json')) { throw 'Unexpected application package change.' } }
} else { $taskUnchanged += (Join-Path $taskResources 'app.asar') }
$taskHashes = @{}
foreach ($taskFile in $taskUnchanged) { $taskHashes[$taskFile] = (Get-FileHash -LiteralPath $taskFile -Algorithm SHA256).Hash }
Copy-Item -LiteralPath $taskConfig -Destination "$taskConfig.bak.accounts-update.$taskStamp"
$taskJobs = @()
foreach ($taskSpec in @(@('ui', $taskUiBuild), @('server', $taskServerBuild))) {
    $taskTarget = [IO.Path]::GetFullPath((Join-Path $taskResources $taskSpec[0]))
    $taskStage = [IO.Path]::GetFullPath((Join-Path $taskResources "$($taskSpec[0]).update.$taskStamp"))
    $taskBackup = [IO.Path]::GetFullPath((Join-Path $taskResources "$($taskSpec[0]).backup.$taskStamp"))
    foreach ($taskPath in @($taskTarget, $taskStage, $taskBackup)) {
        if (-not $taskPath.StartsWith($taskResources + '\', [StringComparison]::OrdinalIgnoreCase)) { throw 'Update path outside application resources.' }
    }
    if ((Get-Item -LiteralPath $taskTarget).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'The installed directory is a reparse point.' }
    if ($taskSpec[0] -eq 'server') { Copy-Item -LiteralPath $taskTarget -Destination $taskStage -Recurse }
    else { New-Item -ItemType Directory -Path $taskStage | Out-Null }
    foreach ($taskChild in (Get-ChildItem -LiteralPath $taskSpec[1] -Force)) { Copy-Item -LiteralPath $taskChild.FullName -Destination $taskStage -Recurse -Force }
    foreach ($taskFile in (Get-ChildItem -LiteralPath $taskSpec[1] -Recurse -File)) {
        $taskRelative = $taskFile.FullName.Substring($taskSpec[1].Length + 1)
        if ((Get-FileHash -LiteralPath $taskFile.FullName -Algorithm SHA256).Hash -ne (Get-FileHash -LiteralPath (Join-Path $taskStage $taskRelative) -Algorithm SHA256).Hash) { throw "Staged verification failed: $taskRelative" }
    }
    $taskJobs += [PSCustomObject]@{ Target=$taskTarget; Stage=$taskStage; Backup=$taskBackup; Swapped=$false }
}
if ($taskAsarReport) {
    $taskAsarStage = Join-Path $taskResources "app.asar.update.$taskStamp"
    Copy-Item -LiteralPath $taskAsarBuild -Destination $taskAsarStage
    if ((Get-FileHash -LiteralPath $taskAsarStage -Algorithm SHA256).Hash -ne $taskAsarReport.resultSha256) { throw 'Application package staging failed.' }
    $taskJobs += [PSCustomObject]@{ Target=(Join-Path $taskResources 'app.asar'); Stage=$taskAsarStage; Backup=(Join-Path $taskResources "app.asar.backup.$taskStamp"); Swapped=$false }
}
if (Get-Process -Name OpenMausBot -ErrorAction SilentlyContinue) { throw 'OpenMausBot started during staging. Close it and retry.' }
try {
    foreach ($taskJob in $taskJobs) {
        Move-Item -LiteralPath $taskJob.Target -Destination $taskJob.Backup
        Move-Item -LiteralPath $taskJob.Stage -Destination $taskJob.Target
        $taskJob.Swapped = $true
    }
} catch {
    foreach ($taskJob in $taskJobs) {
        if ($taskJob.Swapped) { Move-Item -LiteralPath $taskJob.Target -Destination "$($taskJob.Target).failed.$taskStamp" }
        if (Test-Path -LiteralPath $taskJob.Backup) { Move-Item -LiteralPath $taskJob.Backup -Destination $taskJob.Target }
    }
    throw
}
$taskUpdateFeed = Join-Path $taskResources 'app-update.yml'
if ($taskAsarReport.customUpdatesProtected -and (Test-Path -LiteralPath $taskUpdateFeed)) {
    Move-Item -LiteralPath $taskUpdateFeed -Destination "$taskUpdateFeed.disabled.$taskStamp"
}
foreach ($taskFile in $taskUnchanged) { if ((Get-FileHash -LiteralPath $taskFile -Algorithm SHA256).Hash -ne $taskHashes[$taskFile]) { throw 'Unexpected change to the executable, application package or user settings.' } }
[PSCustomObject]@{ ok=$true; version=$ExpectedVersion; backups=@($taskJobs | ForEach-Object { $_.Backup }); configUnchanged=$true } | ConvertTo-Json -Compress

