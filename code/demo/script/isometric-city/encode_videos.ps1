# 把 IsometricCityCapture 输出的 JPG 序列编码成每城两个视频（全城俯视 / 近处街景），并清理抽帧。
# 用法：powershell -ExecutionPolicy Bypass -File encode_videos.ps1
param(
    [string]$Ffmpeg = 'D:\Program\ffmpeg\bin\ffmpeg.exe'
)
$ErrorActionPreference = 'Stop'
$root = Join-Path $PSScriptRoot '../../../../art/探索/isometric-city复刻'
$root = (Resolve-Path $root).Path
$frames = Join-Path $root 'frames'
if (-not (Test-Path $frames)) { Write-Host "没有抽帧目录：$frames" -ForegroundColor Red; exit 1 }

$cities = @('tel-aviv-yafo', 'stuttgart', 'zagreb', 'wieliczka', 'krakow')
foreach ($c in $cities) {
    foreach ($kind in @('overview', 'street')) {
        $src = Join-Path $frames "${c}_$kind"
        if (-not (Test-Path $src)) { Write-Host "跳过（无序列）：$src" -ForegroundColor Yellow; continue }
        $out = Join-Path (Join-Path $root $c) "${c}_$kind.mp4"
        & $Ffmpeg -y -loglevel error -framerate 30 -i (Join-Path $src 'frame_%04d.jpg') `
            -c:v libx264 -preset medium -crf 20 -pix_fmt yuv420p -movflags +faststart $out
        if ($LASTEXITCODE -ne 0) { Write-Host "编码失败：$out" -ForegroundColor Red; continue }
        Write-Host "视频 → $out" -ForegroundColor Green
    }
}

# 抽帧只是中间产物，编码后删除（避免误认成新一轮交付）
Remove-Item -Recurse -Force $frames
Write-Host '已清理抽帧目录。' -ForegroundColor DarkGray
