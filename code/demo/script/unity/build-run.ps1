#Requires -Version 5.1
<#
.SYNOPSIS
    一步到位：先编译打包 stellar-era-works-demo，成功后立即运行。

.DESCRIPTION
    依次调用同目录下的 build.ps1 与 run.ps1：
      1) script\unity\build.ps1 无界面打包，输出 Build\Windows\StellarEraWorksDemo.exe
         （失败即中止，不会去运行旧 exe）；
      2) script\unity\run.ps1  启动刚打好的 exe。
    打包前必须关闭编辑器（编辑器开着本工程时工程被锁），脚本会在 build 阶段提前拦下。
    参数原样转交 build.ps1，run.ps1 无需参数。

.PARAMETER EditorPath
    团结引擎编辑器 Tuanjie.exe 的完整路径；留空则自动查找。

.PARAMETER ProjectPath
    工程目录；留空则取 script/unity 上两级的 stellar-era-works-demo。

.PARAMETER Clean
    打包前清理编译缓存（Library\Bee 与 Library\ScriptAssemblies）。

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File script\unity\build-run.ps1
    powershell -ExecutionPolicy Bypass -File script\unity\build-run.ps1 -Clean
#>
param(
    [string]$EditorPath = '',
    [string]$ProjectPath = '',
    [switch]$Clean
)

$ErrorActionPreference = 'Stop'

$buildScript = Join-Path $PSScriptRoot 'build.ps1'
$runScript = Join-Path $PSScriptRoot 'run.ps1'

if (-not (Test-Path $buildScript) -or -not (Test-Path $runScript)) {
    Write-Host '[StellarEraWorks] 缺少同目录下的 build.ps1 或 run.ps1，无法一步到位。' -ForegroundColor Red
    exit 1
}

# 参数原样转交 build.ps1
$buildArgs = @{}
if (-not [string]::IsNullOrWhiteSpace($EditorPath)) { $buildArgs.EditorPath = $EditorPath }
if (-not [string]::IsNullOrWhiteSpace($ProjectPath)) { $buildArgs.ProjectPath = $ProjectPath }
if ($Clean) { $buildArgs.Clean = $true }

& $buildScript @buildArgs
if ($LASTEXITCODE -ne 0) {
    Write-Host '[StellarEraWorks] 打包未成功，已中止，不运行旧 exe。' -ForegroundColor Red
    exit $LASTEXITCODE
}

& $runScript
exit $LASTEXITCODE
