# River reconstruction pipeline (ASCII-only console). End: PIPELINE_DONE / EXIT=
$ErrorActionPreference = "Continue"
try { chcp 65001 > $null } catch {}
$env:SEW_ROOT = "C:\gitcode\stellar-era-works"
$env:PYTHONUNBUFFERED = "1"
$env:RIVER_FIT_TARGET = "0.95"
$env:RIVER_FIT_ROUNDS = "6"
$env:RIVER_FIT_SAMPLES = "60"

$dir = Split-Path -Parent $MyInvocation.MyCommand.Path
$log = "C:\gitcode\stellar-era-works\temp\river_pipeline.log"
New-Item -ItemType Directory -Force -Path (Split-Path $log) | Out-Null
"" | Set-Content -LiteralPath $log -Encoding UTF8

function Run-Step([string]$Name, [string]$Py) {
    Write-Host "=== $Name ==="
    Add-Content $log "=== $Name ==="
    & python $Py 2>&1 | ForEach-Object {
        $line = "$_"
        Add-Content $log $line
        Write-Host $line
    }
    if ($LASTEXITCODE -ne 0) { throw "Step failed: $Name exit=$LASTEXITCODE" }
}

Run-Step "1 extract" (Join-Path $dir "extract_river_mask.py")
Run-Step "2+3 fit" (Join-Path $dir "fit_river_overlap.py")
# If fit failed target, still produce variants/sphere from best-so-far
Run-Step "4 variants" (Join-Path $dir "gen_river_variants.py")
Run-Step "5 sphere" (Join-Path $dir "river_strategy_sphere.py")
Write-Host "PIPELINE_DONE"
Add-Content $log "PIPELINE_DONE"
Write-Host "EXIT=0"