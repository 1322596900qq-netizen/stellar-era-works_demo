# Generate radius=1000m (diameter 2km) with percent progress bar
# Log: C:\gitcode\stellar-era-works\temp\build_m0_r1000.log
# Done when: DONE_OK or EXIT=
# Progress line: PROGRESS 42% [########------------] forests instance 500/9000
# NOTE: console messages are ASCII-only to avoid GBK/UTF-8 mojibake on Windows PowerShell 5.1
$ErrorActionPreference = "Continue"
try {
    [Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
    $OutputEncoding = [System.Text.UTF8Encoding]::new($false)
    chcp 65001 > $null
} catch {}

$env:SEW_ROOT = "C:\gitcode\stellar-era-works"
$env:LP_ROOT = "C:\gitcode\little-planet"
$env:LP_RADIUS = "1000"
$env:LP_SUFFIX = "_r1000"
$env:LP_ENABLE_GRASS = "0"
$env:LP_RIVER = "auto"
$env:LP_TREE_SCALE = "0.45"
$env:LP_RIVER_WIDTH_START = "10"
$env:LP_RIVER_WIDTH_END = "18"
$env:PYTHONUNBUFFERED = "1"

$blender = "C:\Program Files\Blender Foundation\Blender 5.2\blender.exe"
$script = Join-Path $PSScriptRoot "build_m0_planet.py"
$log = "C:\gitcode\stellar-era-works\temp\build_m0_r1000.log"
New-Item -ItemType Directory -Force -Path (Split-Path $log) | Out-Null
"" | Set-Content -LiteralPath $log -Encoding UTF8

Write-Host "Blender: $blender"
Write-Host "Script:  $script"
Write-Host "RADIUS=$($env:LP_RADIUS) SUFFIX=$($env:LP_SUFFIX)"
Write-Host "LOG=$log"
Write-Host "Progress bar = this window. Full log = path above. End marks: DONE_OK / EXIT="
Write-Host ""

$sw = [Diagnostics.Stopwatch]::StartNew()

function Show-Bar([int]$Percent, [string]$Phase) {
    $Percent = [Math]::Max(0, [Math]::Min(100, $Percent))
    $w = 30
    $filled = [int]([Math]::Floor($w * $Percent / 100.0))
    $bar = ("#" * $filled) + ("-" * ($w - $filled))
    $elapsed = $sw.Elapsed.ToString("mm\:ss")
    Write-Host ("`r[{0}] {1,3}% | {2,-40} | {3}   " -f $bar, $Percent, $Phase, $elapsed) -NoNewline
    try {
        Write-Progress -Activity "Planet build R=$($env:LP_RADIUS)" -Status "$Phase" -PercentComplete $Percent
    } catch {}
}

Show-Bar 0 "starting"

& $blender --background --python $script 2>&1 | ForEach-Object {
    $line = "$_"
    Add-Content -LiteralPath $log -Value $line
    if ($line -match 'PROGRESS\s+(\d+)%\s+\[[^\]]*\]\s+(\S+)(?:\s+(.*))?') {
        $pct = [int]$Matches[1]
        $phase = $Matches[2]
        $detail = $Matches[3]
        if ($detail) { $phase = "$phase $detail" }
        if ($phase.Length -gt 40) { $phase = $phase.Substring(0, 40) }
        Show-Bar $pct $phase
    }
    elseif ($line -match 'DONE_OK') {
        Show-Bar 100 "DONE_OK"
        Write-Host ""
        Write-Host $line
    }
    elseif ($line -match 'Traceback|RuntimeError|Error:') {
        Write-Host ""
        Write-Host $line -ForegroundColor Red
    }
}

$exit = $LASTEXITCODE
Write-Host ""
try { Write-Progress -Activity "Planet build" -Completed } catch {}
Write-Host "EXIT=$exit"
Get-Item "$env:SEW_ROOT\art\generated\m0_little_planet_r1000.*" -ErrorAction SilentlyContinue | Format-Table Name,Length
Get-Item "$env:SEW_ROOT\resource\探索\m0_little_planet_r1000.*" -ErrorAction SilentlyContinue | Format-Table Name,Length
if ($exit -ne 0) { exit $exit }