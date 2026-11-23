#Requires -Version 5.1
<#
.SYNOPSIS
    运行已打包的 stellar-era-works-demo（Build\Windows\StellarEraWorksDemo.exe）。

.DESCRIPTION
    启动打包结果。exe 不存在时提示先去打包，不会自动打包。
    玩家日志：%USERPROFILE%\AppData\LocalLow\StellarEraWorks\StellarEraWorksDemo\Player.log，
    运行异常先看这里。

.PARAMETER ProjectPath
    工程目录；留空则取 script/unity 上两级的 stellar-era-works-demo。

.PARAMETER Wait
    等待游戏进程退出后再返回（默认不等待，启动后立即返回）。

.PARAMETER ArgumentList
    传给 exe 的额外参数（如 -sixViewCapture 输出目录）。

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File script\unity\run.ps1
    powershell -ExecutionPolicy Bypass -File script\unity\run.ps1 -Wait
    powershell -ExecutionPolicy Bypass -File script\unity\run.ps1 -Wait -ArgumentList '-sixViewCapture','D:\gitcode\stellar-era-works-cursor2\art\探索\数字孪生v3.12'
#>
param(
    [string]$ProjectPath = '',
    [switch]$Wait,
    [string[]]$ArgumentList = @()
)

$ErrorActionPreference = 'Stop'

# 本脚本在 code\demo\script\unity\ 下，demo 根目录取上两级
$demoRoot = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)

if ([string]::IsNullOrWhiteSpace($ProjectPath)) {
    $ProjectPath = Join-Path $demoRoot 'stellar-era-works-demo'
}
$ProjectPath = (Resolve-Path $ProjectPath).Path
$exePath = Join-Path $ProjectPath 'Build\Windows\StellarEraWorksDemo.exe'

if (-not (Test-Path $exePath)) {
    Write-Host "[StellarEraWorks] 找不到打包结果：$exePath" -ForegroundColor Red
    Write-Host '[StellarEraWorks] 请先打包：powershell -ExecutionPolicy Bypass -File script\unity\build.ps1' -ForegroundColor Red
    Write-Host '[StellarEraWorks] 或一步到位：powershell -ExecutionPolicy Bypass -File script\unity\build-run.ps1' -ForegroundColor Red
    exit 1
}

Write-Host "[StellarEraWorks] 启动：$exePath $($ArgumentList -join ' ')" -ForegroundColor Cyan
if ($Wait) {
    if ($ArgumentList.Count -gt 0) {
        Start-Process -FilePath $exePath -ArgumentList $ArgumentList -Wait | Out-Null
    } else {
        Start-Process -FilePath $exePath -Wait | Out-Null
    }
}
else {
    if ($ArgumentList.Count -gt 0) {
        Start-Process -FilePath $exePath -ArgumentList $ArgumentList | Out-Null
    } else {
        Start-Process -FilePath $exePath | Out-Null
    }
    Write-Host '[StellarEraWorks] 已启动。' -ForegroundColor Green
    Write-Host "[StellarEraWorks] 玩家日志：$env:USERPROFILE\AppData\LocalLow\StellarEraWorks\StellarEraWorksDemo\Player.log" -ForegroundColor DarkGray
}
exit 0
