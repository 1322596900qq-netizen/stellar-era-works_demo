# Code pack for Gemini (web): Unity demo tracked sources + cursor对话.md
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
Write-Host "mode: code (demo + cursor对话.md)"

$files = Get-GitTrackedFiles -RepoRoot $repo -PathSpecs @(
    'code/demo/stellar-era-works-demo'
)

$dialog = 'docs/AI/cursor对话.md'
$dialogFull = Join-Path $repo $dialog
if (-not (Test-Path -LiteralPath $dialogFull)) {
    throw "missing $dialog"
}
# Prefer tracked path; if gitignored somehow, still force-include via ExtraFiles.
$trackedDialog = Get-GitTrackedFiles -RepoRoot $repo -PathSpecs @($dialog)
$extra = @{}
if ($trackedDialog.Count -eq 0) {
    $extra[$dialog] = $dialogFull
}
else {
    $files = @($files) + @($trackedDialog)
}

Write-Host ("demo files: {0}" -f $files.Count)
$result = New-HandoffZip -RepoRoot $repo -ZipStem 'stellar-era-works-code' -RelativeFiles $files -ExtraFiles $extra
Write-PackSummary $result 'code'
