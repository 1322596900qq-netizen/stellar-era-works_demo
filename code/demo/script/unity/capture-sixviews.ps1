#Requires -Version 5.1
<#
.SYNOPSIS
    用 script/unity 流水线打包并跑玩家包，实机截六视图（不手动开编辑器菜单）。

.DESCRIPTION
    1) 调用 build.ps1 批处理打包
    2) 启动 StellarEraWorksDemo.exe -sixViewCapture <输出目录>，等待退出
    输出默认：仓库 art/探索/数字孪生v3.12/

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File script\unity\capture-sixviews.ps1
#>
param(
    [string]$EditorPath = '',
    [string]$ProjectPath = '',
    [string]$OutDir = '',
    [switch]$Clean,
    [switch]$NoClean,
    [switch]$SkipBuild
)

$ErrorActionPreference = 'Stop'

$unityDir = $PSScriptRoot
$demoRoot = Split-Path -Parent (Split-Path -Parent $unityDir)
if ([string]::IsNullOrWhiteSpace($ProjectPath)) {
    $ProjectPath = Join-Path $demoRoot 'stellar-era-works-demo'
}
$ProjectPath = (Resolve-Path $ProjectPath).Path

# 仓库根：demo → code → repo
$repoRoot = Split-Path -Parent (Split-Path -Parent $demoRoot)
if ([string]::IsNullOrWhiteSpace($OutDir)) {
    $OutDir = Join-Path $repoRoot 'art\探索\数字孪生v3.12'
}
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
$OutDir = (Resolve-Path $OutDir).Path

# 清掉旧图，避免「假成功」读到上次残留
Get-ChildItem -Path $OutDir -Filter '*.png' -ErrorAction SilentlyContinue | Remove-Item -Force

if (-not $SkipBuild) {
    $buildScript = Join-Path $unityDir 'build.ps1'
    $buildArgs = @{ ProjectPath = $ProjectPath }
    if (-not [string]::IsNullOrWhiteSpace($EditorPath)) { $buildArgs.EditorPath = $EditorPath }
    # 验收默认 Clean，避免沿用旧 exe；需要增量时加 -NoClean
    if (-not $NoClean) { $buildArgs.Clean = $true }
    if ($Clean) { $buildArgs.Clean = $true }
    Write-Host '[StellarEraWorks] 打包中（默认 Clean）…' -ForegroundColor Cyan
    & $buildScript @buildArgs
    if ($LASTEXITCODE -ne 0) {
        Write-Host '[StellarEraWorks] 打包失败，中止截图。' -ForegroundColor Red
        exit $LASTEXITCODE
    }
}

$exePath = Join-Path $ProjectPath 'Build\Windows\StellarEraWorksDemo.exe'
if (-not (Test-Path $exePath)) {
    Write-Host "[StellarEraWorks] 找不到 exe：$exePath" -ForegroundColor Red
    exit 1
}

Write-Host "[StellarEraWorks] 实机截图 → $OutDir" -ForegroundColor Cyan
$p = Start-Process -FilePath $exePath -ArgumentList @('-sixViewCapture', $OutDir) -PassThru -Wait
Write-Host "[StellarEraWorks] 玩家进程退出码：$($p.ExitCode)" -ForegroundColor DarkGray

$pngs = Get-ChildItem -Path $OutDir -Filter 'unity_view_*.png' -ErrorAction SilentlyContinue
if (-not $pngs -or $pngs.Count -lt 6) {
    Write-Host '[StellarEraWorks] 六视图不足，请看玩家日志：' -ForegroundColor Red
    Write-Host "  $env:USERPROFILE\AppData\LocalLow\StellarEraWorks\StellarEraWorksDemo\Player.log"
    exit 2
}

Write-Host '[StellarEraWorks] 截图完成：' -ForegroundColor Green
Get-ChildItem $OutDir -Filter '*.png' | ForEach-Object { Write-Host ("  {0}  {1:N0} KB" -f $_.Name, ($_.Length/1KB)) }
exit 0
