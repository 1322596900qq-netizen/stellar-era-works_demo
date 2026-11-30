#Requires -Version 5.1
<#
.SYNOPSIS
    把 Gemini 交接包按「仓库相对路径」一键覆盖进本仓库。

.DESCRIPTION
    约定（给 Gemini 的硬约束，也是本脚本的前提）：
      1. zip / 解压根下的每个文件路径 = 相对 stellar-era-works 仓库根的路径
         例：code/demo/stellar-era-works-demo/Assets/Scripts/Manager/C4Blast/Core/C4Terrain.cs
      2. 允许新建尚不存在的目录与文件（会提示 NEW）
      3. 禁止媒体/大二进制：fbx/mp4/png/jpg/blend/zip 等（与 pack 脚本一致）
      4. 禁止覆盖 .meta（Unity GUID 由本仓库持有；Gemini 不要交 .meta）
      5. 禁止覆盖 Library/Temp/Obj/Logs/UserSettings/Build

    用法：
      powershell -ExecutionPolicy Bypass -File package_script\apply_gemini_overlay.ps1 -Source D:\Download\xxx.zip
      powershell -ExecutionPolicy Bypass -File package_script\apply_gemini_overlay.ps1 -Source D:\gitcode\...\temp\xxx
      或双击 apply_gemini_overlay.cmd 后粘贴路径

.PARAMETER Source
    Gemini zip 完整路径，或已解压目录。

.PARAMETER DryRun
    只列将要覆盖 / 新建的文件，不写盘。
#>
param(
    [Parameter(Mandatory = $true)]
    [string]$Source,
    [switch]$DryRun
)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot '_common.ps1')

$repo = Get-RepoRoot
$Source = $Source.Trim().Trim('"')
if (-not (Test-Path -LiteralPath $Source)) { throw "Source not found: $Source" }

$work = $null
$cleanup = $false
if ((Get-Item -LiteralPath $Source).PSIsContainer) {
    $work = (Resolve-Path -LiteralPath $Source).Path
}
else {
    if ([IO.Path]::GetExtension($Source) -notin @('.zip', '.ZIP')) {
        throw "Source must be a folder or .zip: $Source"
    }
    $work = Join-Path $repo ("temp\gemini_overlay_" + (Get-Date -Format 'yyyyMMdd_HHmmss'))
    New-Item -ItemType Directory -Force -Path $work | Out-Null
    Expand-Archive -LiteralPath $Source -DestinationPath $work -Force
    $cleanup = $true
    # 若 zip 里只有一层同名根目录，下钻一层
    $kids = @(Get-ChildItem -LiteralPath $work -Force)
    if ($kids.Count -eq 1 -and $kids[0].PSIsContainer) {
        $inner = $kids[0].FullName
        $probe = Get-ChildItem -LiteralPath $inner -Recurse -File -ErrorAction SilentlyContinue | Select-Object -First 1
        if ($probe) {
            $relProbe = $probe.FullName.Substring($inner.Length + 1) -replace '\\', '/'
            # 内层已经像仓库路径，则用内层当根；否则保持外层
            if ($relProbe -match '^(code|docs|art|package_script)/') { $work = $inner }
        }
    }
}

Write-Host "repo : $repo"
Write-Host "pack : $work"
Write-Host ("mode : " + ($(if ($DryRun) { 'dry-run' } else { 'apply' })))

$blockedExt = @(
    '.fbx', '.mp4', '.mov', '.avi', '.mkv', '.webm',
    '.png', '.jpg', '.jpeg', '.gif', '.webp', '.tga', '.psd',
    '.blend', '.blend1', '.zip', '.7z', '.rar', '.dll', '.unitypackage'
)

$ok = 0; $neu = 0; $skip = 0; $fail = 0
$files = Get-ChildItem -LiteralPath $work -Recurse -File
foreach ($f in $files) {
    $rel = $f.FullName.Substring($work.Length + 1) -replace '\\', '/'
    $ext = [IO.Path]::GetExtension($rel).ToLowerInvariant()
    $name = [IO.Path]::GetFileName($rel)

    if ($blockedExt -contains $ext) {
        Write-Host "SKIP media  $rel" -ForegroundColor DarkYellow
        $skip++; continue
    }
    if ($ext -eq '.meta') {
        Write-Host "SKIP meta   $rel" -ForegroundColor DarkYellow
        $skip++; continue
    }
    if ($rel -match '(^|/)(Library|Temp|Obj|Logs|UserSettings|MemoryCaptures|Recordings|Build|Builds)(/|$)') {
        Write-Host "SKIP gen    $rel" -ForegroundColor DarkYellow
        $skip++; continue
    }
    # 必须落在仓库已知树下，防止乱写盘根
    if ($rel -notmatch '^(code|docs|package_script)/') {
        Write-Host "SKIP root   $rel  (path must start with code/ docs/ or package_script/)" -ForegroundColor Red
        $fail++; continue
    }

    $dst = Join-Path $repo ($rel -replace '/', [IO.Path]::DirectorySeparatorChar)
    $exists = Test-Path -LiteralPath $dst -PathType Leaf
    $tag = if ($exists) { 'OVER' } else { 'NEW ' }
    if ($exists) { $ok++ } else { $neu++ }

    if ($DryRun) {
        Write-Host "$tag $rel"
        continue
    }

    $dir = Split-Path -Parent $dst
    if (-not (Test-Path -LiteralPath $dir)) {
        New-Item -ItemType Directory -Force -Path $dir | Out-Null
    }
    Copy-Item -LiteralPath $f.FullName -Destination $dst -Force
    Write-Host "$tag $rel"
}

Write-Host ""
Write-Host "=== overlay done ===" -ForegroundColor Green
Write-Host "overwrite=$ok  new=$neu  skip=$skip  reject=$fail"

if ($cleanup -and (Test-Path -LiteralPath (Split-Path $work -Parent))) {
    # 只清本次 Expand 的临时目录（temp\gemini_overlay_*）
    $top = Join-Path $repo 'temp'
    $leaf = Split-Path $work -Leaf
    if ($leaf -like 'gemini_overlay_*') {
        Remove-Item -LiteralPath (Join-Path $top $leaf) -Recurse -Force -ErrorAction SilentlyContinue
    }
}

if ($fail -gt 0) { exit 2 }
exit 0
