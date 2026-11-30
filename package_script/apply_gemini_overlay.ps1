#Requires -Version 5.1
<#
.SYNOPSIS
    把 Gemini 交接包按「仓库相对路径」一键覆盖进本仓库。

.DESCRIPTION
    约定：
      1. zip 内业务文件路径 = 相对仓库根（code/ docs/ package_script/）
      2. 允许新建目录与文件
      3. 禁止媒体与 .meta、Library/Temp 等
      4. 根目录清单（不进仓库，由本脚本执行）：
         - CLEAN_DIRS_BEFORE_EXTRACT.txt  先整目录删除（每行一个相对路径）
         - DELETE_FILES.txt               覆盖后删除文件（可含 .meta）
         - PATCH_README.md / README.txt   说明文档，仅打印摘要，不复制

.PARAMETER Source
    Gemini zip 或已解压目录。

.PARAMETER DryRun
    只预览，不写盘。
#>
param(
    [Parameter(Mandatory = $true)]
    [string]$Source,
    [switch]$DryRun
)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot '_common.ps1')

$repo = Get-RepoRoot
$Source = $Source.Trim().Trim('"').Trim("'")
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
    $kids = @(Get-ChildItem -LiteralPath $work -Force)
    if ($kids.Count -eq 1 -and $kids[0].PSIsContainer) {
        $inner = $kids[0].FullName
        $probe = Get-ChildItem -LiteralPath $inner -Recurse -File -ErrorAction SilentlyContinue | Select-Object -First 1
        if ($probe) {
            $relProbe = $probe.FullName.Substring($inner.Length + 1) -replace '\\', '/'
            if ($relProbe -match '^(code|docs|package_script)/' -or
                $relProbe -match '^(DELETE_FILES|CLEAN_DIRS_BEFORE_EXTRACT|PATCH_README)') {
                $work = $inner
            }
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

$manifestNames = @(
    'DELETE_FILES.txt',
    'CLEAN_DIRS_BEFORE_EXTRACT.txt',
    'PATCH_README.md',
    'README.txt',
    'README.md'
)

function Read-ManifestLines {
    param([string]$Path)
    if (-not (Test-Path -LiteralPath $Path)) { return @() }
    Get-Content -LiteralPath $Path -Encoding UTF8 |
        ForEach-Object { $_.Trim() } |
        Where-Object { $_ -ne '' -and $_ -notmatch '^\s*#' }
}

function Assert-SafeRepoRelPath {
    param([string]$Rel, [switch]$AllowMeta)
    $n = ($Rel -replace '\\', '/')
    if ($n -match '\.\.' ) { throw "Unsafe path (contains ..): $Rel" }
    if ($n -notmatch '^(code|docs|package_script)/') {
        throw "Path must start with code/ docs/ or package_script/: $Rel"
    }
    if ($n -match '(^|/)(Library|Temp|Obj|Logs|UserSettings|MemoryCaptures|Recordings|Build|Builds)(/|$)') {
        throw "Refusing generated path: $Rel"
    }
    $ext = [IO.Path]::GetExtension($n).ToLowerInvariant()
    if (-not $AllowMeta -and $ext -eq '.meta') { throw "Refusing .meta via clean/delete unless listed for delete: $Rel" }
    return $n
}

# ---- 1) CLEAN dirs first ----
$cleanFile = Join-Path $work 'CLEAN_DIRS_BEFORE_EXTRACT.txt'
$cleaned = 0
foreach ($line in (Read-ManifestLines $cleanFile)) {
    $rel = Assert-SafeRepoRelPath $line
    $abs = Join-Path $repo ($rel -replace '/', [IO.Path]::DirectorySeparatorChar)
    if ($DryRun) {
        Write-Host "CLEAN dir  $rel"
    }
    elseif (Test-Path -LiteralPath $abs) {
        Remove-Item -LiteralPath $abs -Recurse -Force
        Write-Host "CLEAN dir  $rel" -ForegroundColor Yellow
        $cleaned++
    }
    else {
        Write-Host "CLEAN miss $rel" -ForegroundColor DarkYellow
    }
}

# ---- 2) Copy code/docs/package_script files ----
$ok = 0; $neu = 0; $skip = 0; $fail = 0; $manifestSkip = 0
$files = Get-ChildItem -LiteralPath $work -Recurse -File
foreach ($f in $files) {
    $rel = $f.FullName.Substring($work.Length + 1) -replace '\\', '/'
    $ext = [IO.Path]::GetExtension($rel).ToLowerInvariant()
    $name = [IO.Path]::GetFileName($rel)

    # zip 根清单：不复制进仓库
    if (($rel -notmatch '/') -and ($manifestNames -contains $name)) {
        Write-Host "MANIFEST  $rel"
        $manifestSkip++
        continue
    }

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

# ---- 3) DELETE listed files (after overlay) ----
$delFile = Join-Path $work 'DELETE_FILES.txt'
$deleted = 0
foreach ($line in (Read-ManifestLines $delFile)) {
    $rel = Assert-SafeRepoRelPath $line -AllowMeta
    $abs = Join-Path $repo ($rel -replace '/', [IO.Path]::DirectorySeparatorChar)
    if ($DryRun) {
        Write-Host "DELETE     $rel"
    }
    elseif (Test-Path -LiteralPath $abs) {
        Remove-Item -LiteralPath $abs -Force
        Write-Host "DELETE     $rel" -ForegroundColor Yellow
        $deleted++
    }
    else {
        Write-Host "DELETE miss $rel" -ForegroundColor DarkYellow
    }
}

Write-Host ""
Write-Host "=== overlay done ===" -ForegroundColor Green
Write-Host "overwrite=$ok  new=$neu  skip=$skip  reject=$fail  manifests=$manifestSkip  cleanedDirs=$cleaned  deleted=$deleted"

if ($cleanup) {
    $leaf = Split-Path $work -Leaf
    if ($leaf -like 'gemini_overlay_*') {
        Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue
    }
}

if ($fail -gt 0) { exit 2 }
exit 0
