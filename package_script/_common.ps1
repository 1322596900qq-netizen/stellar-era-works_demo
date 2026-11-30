# Shared helpers for Gemini handoff packs.
# Run from pack_code.ps1 / pack_full.ps1 only.

$ErrorActionPreference = 'Stop'

function Get-RepoRoot {
    (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
}

function Get-PackageDir {
    param([string]$RepoRoot)
    $dir = Join-Path $RepoRoot 'package'
    New-Item -ItemType Directory -Force -Path $dir | Out-Null
    $dir
}

# Media / binary blobs Gemini does not need. Always strip even if somehow tracked.
$script:ExcludeExt = @(
    '.fbx', '.FBX',
    '.mp4', '.mov', '.avi', '.mkv', '.webm',
    '.png', '.jpg', '.jpeg', '.gif', '.webp', '.tga', '.psd', '.exr', '.hdr',
    '.blend', '.blend1', '.blend2', '.blend3', '.blend4', '.blend5',
    '.wav', '.mp3', '.ogg', '.aiff',
    '.zip', '.7z', '.rar',
    '.dll', '.so', '.dylib',
    '.pdb', '.mdb',
    '.unitypackage', '.apk', '.aab',
    '.planet.bin'
)

function Test-ExcludedPath {
    param([string]$RelativePath)
    $name = [IO.Path]::GetFileName($RelativePath)
    $ext = [IO.Path]::GetExtension($RelativePath)
    if ($script:ExcludeExt -contains $ext) { return $true }
    $norm = ($RelativePath -replace '\\', '/')
    if ($norm -match '/(Library|Temp|Obj|Logs|UserSettings|MemoryCaptures|Recordings|Build|Builds)/') { return $true }
    if ($name -match '\.(csproj|sln|userprefs|suo|pidb|booproj|opendb|VC\.db)$') { return $true }
    if ($name -match '\.log$') { return $true }
    return $false
}

function ConvertTo-RepoRelative {
    param([string]$RepoRoot, [string]$FullPath)
    $root = (Resolve-Path -LiteralPath $RepoRoot).Path.TrimEnd('\', '/')
    $full = (Resolve-Path -LiteralPath $FullPath).Path
    if (-not $full.StartsWith($root, [StringComparison]::OrdinalIgnoreCase)) {
        throw "Path outside repo: $FullPath"
    }
    return ($full.Substring($root.Length).TrimStart('\', '/') -replace '\\', '/')
}

<#
.SYNOPSIS
    UTF-8 安全地列出 git 已跟踪文件。
.DESCRIPTION
    Windows PowerShell 5.1 直接捕获 git 输出时，中文路径常被按系统代码页误解码，
    导致 Test-Path 失败、中文目录（js_demo/挖掘…、docs/产品设计…）整批进不了 zip。
    这里改成 git 重定向写临时 UTF-8 文件再读回。
#>
function Get-GitTrackedFiles {
    param(
        [string]$RepoRoot,
        [string[]]$PathSpecs
    )
    $tmp = Join-Path ([IO.Path]::GetTempPath()) ("stellar_pack_git_" + [guid]::NewGuid().ToString('N') + '.txt')
    Push-Location $RepoRoot
    try {
        $argList = @('-c', 'core.quotepath=false', 'ls-files', '--') + $PathSpecs
        $p = Start-Process -FilePath 'git' -ArgumentList $argList `
            -WorkingDirectory $RepoRoot `
            -RedirectStandardOutput $tmp `
            -NoNewWindow -Wait -PassThru
        if ($p.ExitCode -ne 0) { throw "git ls-files failed ($($p.ExitCode))" }

        # git 写的是 UTF-8 无 BOM；用 UTF8 读
        $lines = Get-Content -LiteralPath $tmp -Encoding UTF8 -ErrorAction Stop
        $out = New-Object System.Collections.Generic.List[string]
        foreach ($pLine in $lines) {
            if ([string]::IsNullOrWhiteSpace($pLine)) { continue }
            $rel = ($pLine.Trim() -replace '\\', '/')
            if (Test-ExcludedPath $rel) { continue }
            $full = Join-Path $RepoRoot ($rel -replace '/', [IO.Path]::DirectorySeparatorChar)
            if (-not (Test-Path -LiteralPath $full -PathType Leaf)) { continue }
            $out.Add($rel)
        }
        return $out.ToArray()
    }
    finally {
        Pop-Location
        Remove-Item -LiteralPath $tmp -Force -ErrorAction SilentlyContinue
    }
}

<#
.SYNOPSIS
    按磁盘扫描目录（含未 git add 的新 web），补进打包列表。
.DESCRIPTION
    js_demo / blender 经常是 overlay 刚放上、尚未提交；只打 git ls-files 会漏最新网页。
#>
function Get-DiskFilesUnder {
    param(
        [string]$RepoRoot,
        [string[]]$RelativeDirs
    )
    $out = New-Object System.Collections.Generic.List[string]
    foreach ($rd in $RelativeDirs) {
        $abs = Join-Path $RepoRoot ($rd -replace '/', [IO.Path]::DirectorySeparatorChar)
        if (-not (Test-Path -LiteralPath $abs -PathType Container)) { continue }
        Get-ChildItem -LiteralPath $abs -Recurse -File -Force | ForEach-Object {
            $rel = ConvertTo-RepoRelative -RepoRoot $RepoRoot -FullPath $_.FullName
            if (-not (Test-ExcludedPath $rel)) { $out.Add($rel) }
        }
    }
    return $out.ToArray()
}

function Merge-UniquePaths {
    # 传入任意个 string[] / object[]，按出现顺序去重合并
    param([Parameter(Mandatory = $true)][object[]]$Lists)
    $set = New-Object 'System.Collections.Generic.HashSet[string]' ([StringComparer]::OrdinalIgnoreCase)
    $ordered = New-Object System.Collections.Generic.List[string]
    foreach ($list in $Lists) {
        if ($null -eq $list) { continue }
        foreach ($p in @($list)) {
            if ([string]::IsNullOrWhiteSpace([string]$p)) { continue }
            $n = ([string]$p -replace '\\', '/')
            if ($set.Add($n)) { $ordered.Add($n) }
        }
    }
    return $ordered.ToArray()
}

function New-HandoffZip {
    param(
        [string]$RepoRoot,
        [string]$ZipStem,
        [string[]]$RelativeFiles,
        [hashtable]$ExtraFiles
    )

    $packageDir = Get-PackageDir $RepoRoot
    $stamp = Get-Date -Format 'yyyyMMdd_HHmmss'
    $zipPath = Join-Path $packageDir ($ZipStem + '_' + $stamp + '.zip')
    if (Test-Path -LiteralPath $zipPath) { Remove-Item -LiteralPath $zipPath -Force }

    Add-Type -AssemblyName System.IO.Compression
    Add-Type -AssemblyName System.IO.Compression.FileSystem

    $zip = [System.IO.Compression.ZipFile]::Open($zipPath, [System.IO.Compression.ZipArchiveMode]::Create)
    try {
        $added = 0
        $bytes = [long]0
        $failed = New-Object System.Collections.Generic.List[string]
        foreach ($rel in $RelativeFiles) {
            $src = Join-Path $RepoRoot ($rel -replace '/', [IO.Path]::DirectorySeparatorChar)
            if (-not (Test-Path -LiteralPath $src -PathType Leaf)) {
                $failed.Add("missing $rel")
                continue
            }
            $entryName = ($rel -replace '\\', '/')
            try {
                [void][System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile(
                    $zip, $src, $entryName,
                    [System.IO.Compression.CompressionLevel]::Optimal
                )
                $added++
                $bytes += (Get-Item -LiteralPath $src).Length
            }
            catch {
                $failed.Add("$rel :: $($_.Exception.Message)")
            }
        }
        if ($ExtraFiles) {
            foreach ($dest in $ExtraFiles.Keys) {
                $src = $ExtraFiles[$dest]
                if (-not (Test-Path -LiteralPath $src -PathType Leaf)) { continue }
                if (Test-ExcludedPath $dest) { continue }
                $entryName = ($dest -replace '\\', '/')
                [void][System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile(
                    $zip, $src, $entryName,
                    [System.IO.Compression.CompressionLevel]::Optimal
                )
                $added++
                $bytes += (Get-Item -LiteralPath $src).Length
            }
        }
        if ($failed.Count -gt 0) {
            Write-Host ("WARN zip skip {0} files:" -f $failed.Count) -ForegroundColor Yellow
            $failed | Select-Object -First 20 | ForEach-Object { Write-Host ("  " + $_) -ForegroundColor Yellow }
        }
    }
    finally {
        $zip.Dispose()
    }

    [pscustomobject]@{
        ZipPath = $zipPath
        FileCount = $added
        Bytes = $bytes
        ZipBytes = (Get-Item -LiteralPath $zipPath).Length
    }
}

function Write-PackSummary {
    param(
        $Result,
        [string]$Mode,
        [string[]]$RelativeFiles
    )
    $mb = [math]::Round($Result.ZipBytes / 1MB, 2)
    $srcMb = [math]::Round($Result.Bytes / 1MB, 2)
    $js = @($RelativeFiles | Where-Object { $_ -match '(?i)/js_demo/' })
    $bl = @($RelativeFiles | Where-Object { $_ -match '(?i)/blender/' })
    $zh = @($RelativeFiles | Where-Object { $_ -match '[\u4e00-\u9fff]' })
    Write-Host ""
    Write-Host "=== pack $Mode done ===" -ForegroundColor Green
    Write-Host "zip : $($Result.ZipPath)"
    Write-Host "files: $($Result.FileCount)  source: ${srcMb} MB  zip: ${mb} MB"
    Write-Host ("js_demo: {0}  blender: {1}  chinese-path: {2}" -f $js.Count, $bl.Count, $zh.Count)
    if ($js.Count -gt 0) {
        Write-Host "js_demo folders:"
        $js | ForEach-Object {
            if ($_ -match 'js_demo/([^/]+)/') { $Matches[1] }
        } | Sort-Object -Unique | ForEach-Object { Write-Host ("  - " + $_) }
    }
}
