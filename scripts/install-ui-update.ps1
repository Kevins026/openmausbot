param(
    [Parameter(Mandatory=$true)][string]$UiBuildDir,
    [string]$ExpectedVersion = '0.1.184'
)
$ErrorActionPreference = 'Stop'
$taskBuild = (Resolve-Path -LiteralPath $UiBuildDir).Path
$taskInstall = [IO.Path]::GetFullPath((Join-Path $env:LOCALAPPDATA 'Programs\openmausbot'))
$taskResources = [IO.Path]::GetFullPath((Join-Path $taskInstall 'resources'))
$taskUi = [IO.Path]::GetFullPath((Join-Path $taskResources 'ui'))
$taskStamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$taskStage = [IO.Path]::GetFullPath((Join-Path $taskResources "ui.update.$taskStamp"))
$taskBackup = [IO.Path]::GetFullPath((Join-Path $taskResources "ui.backup.$taskStamp"))
foreach ($taskPath in @($taskUi, $taskStage, $taskBackup)) {
    if (-not $taskPath.StartsWith($taskResources + '\', [StringComparison]::OrdinalIgnoreCase)) { throw "Path outside application resources: $taskPath" }
}
if (-not (Test-Path -LiteralPath (Join-Path $taskBuild 'index.html'))) { throw 'The build has no index.html.' }
if (-not (Test-Path -LiteralPath $taskUi)) { throw 'Installed UI directory is missing.' }
if ((Get-Item -LiteralPath $taskUi).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Installed UI is a reparse point.' }
if (Get-Process -Name OpenMausBot -ErrorAction SilentlyContinue) { throw 'Close OpenMausBot before updating its UI.' }
$taskVersion = Get-ItemProperty -Path 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*' -ErrorAction SilentlyContinue |
    Where-Object DisplayName -eq "OpenMausBot $ExpectedVersion"
if (-not $taskVersion) { throw "Installed version does not match $ExpectedVersion." }
$taskExe = Join-Path $taskInstall 'OpenMausBot.exe'
$taskAsar = Join-Path $taskResources 'app.asar'
$taskExeHash = (Get-FileHash -LiteralPath $taskExe -Algorithm SHA256).Hash
$taskAsarHash = (Get-FileHash -LiteralPath $taskAsar -Algorithm SHA256).Hash
$taskConfig = Join-Path $env:USERPROFILE '.openmausbot\config.json'
$taskConfigHash = (Get-FileHash -LiteralPath $taskConfig -Algorithm SHA256).Hash
try {
    $taskSaved = [IO.File]::ReadAllText($taskConfig, [Text.Encoding]::UTF8) | ConvertFrom-Json
} catch {
    throw 'Cannot parse the UTF-8 settings file; no UI files were changed.'
}
$taskConfigBackup = "$taskConfig.bak.ui-update.$taskStamp"
Copy-Item -LiteralPath $taskConfig -Destination $taskConfigBackup
Copy-Item -LiteralPath $taskBuild -Destination $taskStage -Recurse
$taskFiles = Get-ChildItem -LiteralPath $taskBuild -Recurse -File
foreach ($taskFile in $taskFiles) {
    $taskRelative = $taskFile.FullName.Substring($taskBuild.Length + 1)
    $taskCopied = Join-Path $taskStage $taskRelative
    if ((Get-FileHash -LiteralPath $taskFile.FullName -Algorithm SHA256).Hash -ne (Get-FileHash -LiteralPath $taskCopied -Algorithm SHA256).Hash) {
        throw "Staged file verification failed: $taskRelative"
    }
}
if (Get-Process -Name OpenMausBot -ErrorAction SilentlyContinue) { throw 'OpenMausBot started during staging. Close it and retry.' }
Move-Item -LiteralPath $taskUi -Destination $taskBackup
try {
    Move-Item -LiteralPath $taskStage -Destination $taskUi
} catch {
    if (-not (Test-Path -LiteralPath $taskUi)) { Move-Item -LiteralPath $taskBackup -Destination $taskUi }
    throw
}
foreach ($taskCheck in @(@($taskExe, $taskExeHash), @($taskAsar, $taskAsarHash), @($taskConfig, $taskConfigHash))) {
    if ((Get-FileHash -LiteralPath $taskCheck[0] -Algorithm SHA256).Hash -ne $taskCheck[1]) { throw "Unexpected change: $($taskCheck[0])" }
}
[PSCustomObject]@{
    ok = $true
    version = $ExpectedVersion
    ui = $taskUi
    uiBackup = $taskBackup
    configBackup = $taskConfigBackup
    verifiedFiles = $taskFiles.Count
    providerCount = @($taskSaved.instances.PSObject.Properties).Count
    workbuddy = [bool]$taskSaved.instances.workbuddy
    doubao = [bool]$taskSaved.instances.doubao
} | ConvertTo-Json -Compress
