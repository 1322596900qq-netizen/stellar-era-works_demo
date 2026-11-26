#Requires -Version 5.1
<#
.SYNOPSIS
    编译打包 stellar-era-works-demo（团结引擎批处理模式），输出 Build\Windows\StellarEraWorksDemo.exe。

.DESCRIPTION
    自动定位团结引擎编辑器与工程目录，用 -batchmode 无界面打包 Windows 64 位玩家包。
    构建入口是 Assets/Editor/BuildPlayerTool.cs 的 BuildWin64（显式 BuildPipeline.BuildPlayer）。
    打包前必须关闭编辑器：编辑器开着本工程时工程被锁，批处理必然失败（脚本会提前拦下）。

.PARAMETER EditorPath
    团结引擎编辑器 Tuanjie.exe 的完整路径；留空则自动查找。

.PARAMETER ProjectPath
    工程目录（含 Assets 的 stellar-era-works-demo）；留空则取 script/unity 上两级的 stellar-era-works-demo。

.PARAMETER Clean
    打包前清理编译缓存（Library\Bee 与 Library\ScriptAssemblies），
    移动/重命名脚本后报 error CS2001 时用。

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File script\unity\build.ps1
    powershell -ExecutionPolicy Bypass -File script\unity\build.ps1 -Clean
    powershell -ExecutionPolicy Bypass -File script\unity\build.ps1 -EditorPath "C:\Program Files\Tuanjie\Hub\Editor\2022.3.62t16\Editor\Tuanjie.exe"
#>
param(
    [string]$EditorPath = '',
    [string]$ProjectPath = '',
    [switch]$Clean
)

$ErrorActionPreference = 'Stop'

# 本脚本在 code\demo\script\unity\ 下，demo 根目录取上两级
$demoRoot = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)

if ([string]::IsNullOrWhiteSpace($ProjectPath)) {
    $ProjectPath = Join-Path $demoRoot 'stellar-era-works-demo'
}
if (-not (Test-Path (Join-Path $ProjectPath 'Assets'))) {
    Write-Host "[StellarEraWorks] 找不到工程目录（缺少 Assets）：$ProjectPath" -ForegroundColor Red
    Write-Host '[StellarEraWorks] 请用 -ProjectPath 指定工程目录。' -ForegroundColor Red
    exit 1
}
$ProjectPath = (Resolve-Path $ProjectPath).Path

$buildDir = Join-Path $ProjectPath 'Build\Windows'
if (-not (Test-Path $buildDir)) {
    New-Item -ItemType Directory -Path $buildDir | Out-Null
}
$exePath = Join-Path $buildDir 'StellarEraWorksDemo.exe'
$logPath = Join-Path $ProjectPath 'Build\build-windows.log'
New-Item -ItemType Directory -Force -Path (Split-Path $logPath) | Out-Null

<#
.SYNOPSIS
    查找团结引擎编辑器可执行文件。
.DESCRIPTION
    依次尝试：显式参数 → 候选完整路径（本机在前、远端保留）→ 遍历安装根目录下的版本子目录（取最近修改的一个）。
    本机与远端只是候选路径不同，互不影响：谁存在就用谁。
#>
function Find-EditorExe {
    param([string]$Explicit)

    if (-not [string]::IsNullOrWhiteSpace($Explicit)) {
        if (Test-Path $Explicit) { return (Resolve-Path $Explicit).Path }
        return $null
    }

    # 候选完整路径：本机（D 盘）在前，远端及其它常见安装位置在后，命中即用
    $editorCandidates = @(
        'D:\Program Files\Tuanjie Hub\2022.3.62t16\Editor\Tuanjie.exe',   # 本机
        'C:\Program Files\Tuanjie\Hub\Editor\2022.3.62t16\Editor\Tuanjie.exe',  # 远端
        'C:\Program Files\Tuanjie Hub\2022.3.62t16\Editor\Tuanjie.exe',
        'E:\Program Files\Tuanjie Hub\2022.3.62t16\Editor\Tuanjie.exe',
        'D:\Program Files\Tuanjie\Hub\Editor\2022.3.62t16\Editor\Tuanjie.exe',
        'E:\Program Files\Tuanjie\Hub\Editor\2022.3.62t16\Editor\Tuanjie.exe',
        'C:\Program Files\Unity\Hub\Editor\2022.3.62t16\Editor\Unity.exe'
    )
    foreach ($p in $editorCandidates) {
        if (Test-Path $p) { return (Resolve-Path $p).Path }
    }

    # 兜底：遍历每个安装根目录（含版本子目录）找任意版本的编辑器，取最近修改的
    $hubRoots = @(
        'D:\Program Files\Tuanjie Hub',
        'D:\Program Files\Tuanjie\Hub\Editor',
        'C:\Program Files\Tuanjie\Hub\Editor',
        'C:\Program Files\Tuanjie Hub',
        'E:\Program Files\Tuanjie Hub',
        'E:\Program Files\Tuanjie\Hub\Editor',
        'C:\Program Files\Unity\Hub\Editor',
        'D:\Program Files\Unity\Hub\Editor',
        'E:\Program Files\Unity\Hub\Editor'
    )
    $hits = @()
    foreach ($root in $hubRoots) {
        if (-not (Test-Path $root)) { continue }
        foreach ($exeName in @('Tuanjie.exe', 'Unity.exe')) {
            $found = @(Get-ChildItem -Path $root -Recurse -Filter $exeName -ErrorAction SilentlyContinue |
                Where-Object { $_.DirectoryName -like '*\Editor' })
            if ($found.Count -gt 0) {
                $hits += $found
                break
            }
        }
    }
    if ($hits.Count -gt 0) {
        return ($hits | Sort-Object LastWriteTime -Descending | Select-Object -First 1).FullName
    }

    return $null
}

<#
.SYNOPSIS
    清理编译缓存（移动/重命名脚本后出现 error CS2001 时用）。
#>
function Clear-CompileCache {
    param([string]$Project)

    $targets = @(
        (Join-Path $Project 'Library\Bee'),
        (Join-Path $Project 'Library\ScriptAssemblies')
    )
    foreach ($t in $targets) {
        if (Test-Path $t) {
            Remove-Item -Path $t -Recurse -Force -ErrorAction SilentlyContinue
            Write-Host "[StellarEraWorks] 已清理：$t" -ForegroundColor Yellow
        }
    }
}

# ---------- 主流程 ----------
$editor = Find-EditorExe -Explicit $EditorPath
if (-not $editor) {
    Write-Host '[StellarEraWorks] 未找到团结引擎编辑器（Tuanjie.exe）。' -ForegroundColor Red
    Write-Host '[StellarEraWorks] 请用 -EditorPath 指定完整路径，例如：' -ForegroundColor Red
    Write-Host '[StellarEraWorks]   -EditorPath "C:\Program Files\Tuanjie\Hub\Editor\2022.3.62t16\Editor\Tuanjie.exe"' -ForegroundColor Red
    exit 1
}

# 编辑器开着本工程时工程被锁，批处理必然失败，提前拦下
$running = @(Get-Process -Name 'Tuanjie' -ErrorAction SilentlyContinue)
if ($running.Count -gt 0) {
    Write-Host '[StellarEraWorks] 检测到编辑器正在运行（Tuanjie.exe）。' -ForegroundColor Red
    Write-Host '[StellarEraWorks] 编辑器开着工程时工程被锁，批处理必然失败。请先关闭编辑器再跑本脚本。' -ForegroundColor Red
    exit 1
}

# 上次 run 留下的进程会锁住 Build 目录，导致覆盖 exe / Data 失败
$lockNames = @('StellarEraWorksDemo', 'TuanjieCrashHandler64', 'UnityCrashHandler64')
foreach ($name in $lockNames) {
    $procs = @(Get-Process -Name $name -ErrorAction SilentlyContinue)
    foreach ($p in $procs) {
        Write-Host "[StellarEraWorks] 打包前结束占用进程：$($p.Name) (PID $($p.Id))" -ForegroundColor Yellow
        Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue
    }
}
Start-Sleep -Seconds 1

Write-Host "[StellarEraWorks] 编辑器：$editor" -ForegroundColor Cyan
Write-Host "[StellarEraWorks] 工程：$ProjectPath" -ForegroundColor Cyan
Write-Host "[StellarEraWorks] 输出：$exePath" -ForegroundColor Cyan

if ($Clean) { Clear-CompileCache -Project $ProjectPath }

if (Test-Path $logPath) {
    # 日志可能被杀毒/索引占用导致删不掉：删不掉不算错，编辑器会用 -logFile 覆盖写
    try { Remove-Item -Path $logPath -Force -ErrorAction Stop }
    catch { Write-Host "[StellarEraWorks] 旧日志删不掉（被占用），交由编辑器覆盖：$logPath" -ForegroundColor Yellow }
}
$arguments = "-batchmode -nographics -projectPath `"$ProjectPath`" -executeMethod BuildPlayerTool.BuildWin64 -logFile `"$logPath`""
Write-Host '[StellarEraWorks] 打包中（首次或清缓存后需全量导入，耗时较长）...' -ForegroundColor Yellow

# 记下开始时间，用于结尾判断 exe 是否真的被重写
$buildStart = Get-Date

# 必须 -Wait：用 & 直接调用会立刻返回，打包其实还在后台跑
$proc = Start-Process -FilePath $editor -ArgumentList $arguments -Wait -PassThru -NoNewWindow

# 必须显式 -Encoding UTF8：Windows PowerShell 5.1 读无 BOM 文件时默认按 GBK 解码，
# 会把 Unity 写的 UTF-8 日志里的中文解码成乱码，导致匹配『命令行构建结果：Succeeded』失败。
$logText = if (Test-Path $logPath) { Get-Content -Path $logPath -Raw -Encoding UTF8 -ErrorAction SilentlyContinue } else { '' }

if ([string]::IsNullOrEmpty($logText)) {
    Write-Host "[StellarEraWorks] 未生成日志：$logPath" -ForegroundColor Red
}
else {
    $errs = @(Select-String -Path $logPath -Pattern 'error CS', 'Unhandled exception' -Encoding UTF8 -ErrorAction SilentlyContinue)
    if ($errs.Count -gt 0) {
        Write-Host '[StellarEraWorks] 日志中的报错：' -ForegroundColor Red
        $errs | Select-Object -First 20 | ForEach-Object { Write-Host ("  " + $_.Line) -ForegroundColor Red }
    }
    Write-Host '[StellarEraWorks] 日志末尾：' -ForegroundColor DarkGray
    Get-Content -Path $logPath -Tail 5 -Encoding UTF8 -ErrorAction SilentlyContinue |
        ForEach-Object { Write-Host ("  " + $_) -ForegroundColor DarkGray }
}

# 判定成功以「日志里的构建结果」为准：进程异常时退出码可能仍是 0，
# 而 "exe 存在" 在上一次打包成功过之后就永远成立——只看它们会把旧 exe 当成新产物。
$succeeded = $logText -match '命令行构建结果：Succeeded'

if (-not $succeeded -or -not (Test-Path $exePath)) {
    Write-Host "[StellarEraWorks] 打包失败（退出码 $($proc.ExitCode)）：日志里没有『命令行构建结果：Succeeded』。" -ForegroundColor Red
    Write-Host '[StellarEraWorks] 本次没有产出新的 StellarEraWorksDemo.exe，请勿运行旧产物。' -ForegroundColor Red
    if ($logText -match 'error CS2001') {
        Write-Host '[StellarEraWorks] 日志含 error CS2001（找不到源文件）：脚本被移动或重命名后编译缓存残留了旧路径。' -ForegroundColor Yellow
        Write-Host '[StellarEraWorks] 清缓存重跑：powershell -ExecutionPolicy Bypass -File script\unity\build.ps1 -Clean' -ForegroundColor Yellow
    }
    Write-Host "[StellarEraWorks] 完整日志：$logPath" -ForegroundColor Red
    exit 1
}

# 增量构建在代码没变时会跳过重写 exe（时间戳不变），属正常，这里只提示不判失败
$exeTime = (Get-Item $exePath).LastWriteTime
if ($exeTime -lt $buildStart) {
    Write-Host "[StellarEraWorks] 提示：exe 时间戳未更新（$exeTime），本次为增量构建、跳过了重写，属正常。" -ForegroundColor DarkGray
}
else {
    Write-Host "[StellarEraWorks] 新 exe 时间戳：$exeTime" -ForegroundColor DarkGray
}

Write-Host "[StellarEraWorks] 打包成功：$exePath" -ForegroundColor Green
exit 0
