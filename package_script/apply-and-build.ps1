#Requires -Version 5.1
<#
.SYNOPSIS
    拖 zip 进来：一键覆盖 Gemini 交接包，再编译运行 Unity Demo。

.EXAMPLE
    cd package_script
    .\apply-and-build.ps1 D:\Download\C4Blast_Core_And_View_Fix_v3.zip

    # 拖拽：
    .\apply-and-build.ps1 "D:\Download\xxx.zip"

.PARAMETER Source
    Gemini 的 .zip 或已解压目录（路径可带引号；支持拖拽）。

.PARAMETER SkipBuild
    只覆盖，不调用 build-run。

.PARAMETER NoClean
    覆盖后用增量打包（默认 -Clean，避免 exe 时间戳不更新）。
#>
param(
    [Parameter(Mandatory = $true, Position = 0)]
    [string]$Source,
    [switch]$SkipBuild,
    [switch]$NoClean
)

$ErrorActionPreference = 'Stop'

$Source = $Source.Trim().Trim('"').Trim("'")
if ([string]::IsNullOrWhiteSpace($Source)) {
    throw 'Usage: .\apply-and-build.ps1 <zip-or-folder>'
}
if (-not (Test-Path -LiteralPath $Source)) {
    throw "Source not found: $Source"
}

$overlay = Join-Path $PSScriptRoot 'apply_gemini_overlay.ps1'
if (-not (Test-Path -LiteralPath $overlay)) {
    throw "Missing $overlay"
}

Write-Host "==== 1/2 overlay ====" -ForegroundColor Cyan
& $overlay -Source $Source
if ($LASTEXITCODE -ne 0) {
    Write-Host "overlay failed, abort build." -ForegroundColor Red
    exit $LASTEXITCODE
}

if ($SkipBuild) {
    Write-Host "SkipBuild set, done." -ForegroundColor Yellow
    exit 0
}

$repo = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$buildRun = Join-Path $repo 'code\demo\script\unity\build-run.ps1'
if (-not (Test-Path -LiteralPath $buildRun)) {
    throw "Missing $buildRun"
}

# 覆盖后默认 Clean，避免增量构建跳过重写 exe
Get-Process Tuanjie, StellarEraWorksDemo -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Sleep -Seconds 1

Write-Host "==== 2/2 build-run ====" -ForegroundColor Cyan
if ($NoClean) {
    & $buildRun
}
else {
    & $buildRun -Clean
}
exit $LASTEXITCODE
