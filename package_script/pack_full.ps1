# Full pack for Gemini (web): Unity demo + entire docs/ (incl. cursor对话.md)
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
Write-Host "mode: full (demo + docs/)"

$files = Get-GitTrackedFiles -RepoRoot $repo -PathSpecs @(
    'code/demo/stellar-era-works-demo',
    'docs'
)

Write-Host ("tracked files after media filter: {0}" -f $files.Count)
$result = New-HandoffZip -RepoRoot $repo -ZipStem 'stellar-era-works-full' -RelativeFiles $files -ExtraFiles @{}
Write-PackSummary $result 'full'
