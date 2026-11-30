# Full pack for Gemini (web): Unity demo + entire docs/
# + always include on-disk js_demo/ and blender/ (even if not yet git-added)
# Same media exclusions as pack_code. Use when the AI needs project context.
# Output: package/stellar-era-works-full_yyyyMMdd_HHmmss.zip
#
# Usage:
#   powershell -ExecutionPolicy Bypass -File package_script\pack_full.ps1
#   or double-click pack_full.cmd

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot '_common.ps1')

$repo = Get-RepoRoot
Write-Host "repo: $repo"
Write-Host "mode: full (demo + docs/ + disk js_demo/blender)"

$tracked = Get-GitTrackedFiles -RepoRoot $repo -PathSpecs @(
    'code/demo/stellar-era-works-demo',
    'docs'
)

$diskCatalog = Get-DiskFilesUnder -RepoRoot $repo -RelativeDirs @(
    'code/demo/stellar-era-works-demo/js_demo',
    'code/demo/stellar-era-works-demo/blender'
)

$files = Merge-UniquePaths -Lists @($tracked, $diskCatalog)
Write-Host ("files after merge: {0} (git + disk js_demo/blender)" -f $files.Count)
$result = New-HandoffZip -RepoRoot $repo -ZipStem 'stellar-era-works-full' -RelativeFiles $files -ExtraFiles @{}
Write-PackSummary $result 'full' $files
