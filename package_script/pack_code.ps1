# Code pack for Gemini (web): Unity demo tracked sources + cursor对话.md
# + always include on-disk js_demo/ and blender/ (even if not yet git-added)
# Excludes FBX / MP4 / PNG and other large binaries.
# Output: package/stellar-era-works-code_yyyyMMdd_HHmmss.zip
#
# Usage:
#   powershell -ExecutionPolicy Bypass -File package_script\pack_code.ps1
#   or double-click pack_code.cmd

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot '_common.ps1')

$repo = Get-RepoRoot
Write-Host "repo: $repo"
Write-Host "mode: code (demo + cursor对话.md + disk js_demo/blender)"

$tracked = Get-GitTrackedFiles -RepoRoot $repo -PathSpecs @(
    'code/demo/stellar-era-works-demo'
)

$dialog = 'docs/AI/cursor对话.md'
$dialogFull = Join-Path $repo $dialog
if (-not (Test-Path -LiteralPath $dialogFull)) {
    throw "missing $dialog"
}
$trackedDialog = Get-GitTrackedFiles -RepoRoot $repo -PathSpecs @($dialog)

$diskCatalog = Get-DiskFilesUnder -RepoRoot $repo -RelativeDirs @(
    'code/demo/stellar-era-works-demo/js_demo',
    'code/demo/stellar-era-works-demo/blender'
)

$extra = @{}
$lists = @($tracked, $trackedDialog, $diskCatalog)
if ($trackedDialog.Count -eq 0) {
    $extra[$dialog] = $dialogFull
}

$files = Merge-UniquePaths -Lists $lists
Write-Host ("demo+catalog files: {0} (disk js_demo/blender extra scan included)" -f $files.Count)
$result = New-HandoffZip -RepoRoot $repo -ZipStem 'stellar-era-works-code' -RelativeFiles $files -ExtraFiles $extra
Write-PackSummary $result 'code' $files
