# ASCII-only launcher for sphere river Blender preview
param(
    [string]$SewRoot = "C:\gitcode\stellar-era-works",
    [string]$ArtDate = "",
    [string]$Blender = "C:\Program Files\Blender Foundation\Blender 5.2\blender.exe"
)

$ErrorActionPreference = "Continue"
$env:SEW_ROOT = $SewRoot
$env:PYTHONUNBUFFERED = "1"
if ([string]::IsNullOrWhiteSpace($ArtDate)) {
    $ArtDate = Get-Date -Format "yyyy-MM-dd"
}
$env:SEW_ART_DATE = $ArtDate

$pyResolve = "import os; from pathlib import Path; root=Path(os.environ['SEW_ROOT']); script=next(p for p in (root/'code'/'demo'/'script').iterdir() if p.is_dir() and (p/'river_strategy_sphere.py').exists()); res=next(p for p in (root/'resource').iterdir() if p.is_dir() and (p/'m0_little_planet_r1000.blend').exists()); print(script); print(res/'m0_little_planet_r1000.blend'); print(script/'river_strategy_sphere.py'); print(script/'preview_sphere_river_blender.py')"
$out = & python -c $pyResolve
$lines = @($out | ForEach-Object { "$_".Trim() } | Where-Object { $_ })
$dir = $lines[0]
$blend = $lines[1]
$spherePy = $lines[2]
$previewPy = $lines[3]
$log = Join-Path $SewRoot "temp\sphere_river_blender.log"
New-Item -ItemType Directory -Force -Path (Join-Path $SewRoot "temp") | Out-Null

Write-Host "SPHERE_PREVIEW $ArtDate"
Write-Host "BLEND $blend"
if (-not (Test-Path -LiteralPath $Blender)) { throw "Blender missing" }
if (-not (Test-Path -LiteralPath $blend)) { throw "Blend missing" }

python $spherePy 2>&1 | Tee-Object -FilePath $log
& $Blender -b $blend -P $previewPy 2>&1 | Tee-Object -FilePath $log -Append
Write-Host "SPHERE_PREVIEW_DONE"
Select-String -Path $log -Pattern "SPHERE_RIVER|RENDERED|WROTE_BLEND|DONE_OK|Error|Traceback|center_dist"
