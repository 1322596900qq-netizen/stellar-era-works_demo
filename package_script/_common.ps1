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
    # Unity generated / local caches that should never ship even if gitignored was bypassed
    $norm = $RelativePath -replace '\\', '/'
    if ($norm -match '/(Library|Temp|Obj|Logs|UserSettings|MemoryCaptures|Recordings|Build|Builds)/') { return $true }
    if ($name -match '\.(csproj|sln|userprefs|suo|pidb|booproj|opendb|VC\.db)$') { return $true }
    if ($name -match '\.log$') { return $true }
    return $false
}

function Get-GitTrackedFiles {
    param(
        [string]$RepoRoot,
        [string[]]$PathSpecs
    )
    Push-Location $RepoRoot
    try {
        $args = @('ls-files', '-z', '--') + $PathSpecs
        $raw = & git @args
        if ($LASTEXITCODE -ne 0) { throw "git ls-files failed ($LASTEXITCODE)" }
        if ([string]::IsNullOrEmpty($raw)) { return @() }
        $parts = $raw -split "`0" | Where-Object { $_ -ne '' }
        $out = New-Object System.Collections.Generic.List[string]
        foreach ($p in $parts) {
            if (Test-ExcludedPath $p) { continue }
            $full = Join-Path $RepoRoot $p
            if (-not (Test-Path -LiteralPath $full -PathType Leaf)) { continue }
            $out.Add($p)
        }
        return $out.ToArray()
    }
    finally {
        Pop-Location
    }
}

function New-HandoffZip {
    param(
        [string]$RepoRoot,
        [string]$ZipStem,
        [string[]]$RelativeFiles,
        [hashtable]$ExtraFiles  # dest-in-zip => absolute source path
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
        foreach ($rel in $RelativeFiles) {
            $src = Join-Path $RepoRoot $rel
            $entryName = ($rel -replace '\\', '/')
            [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile(
                $zip, $src, $entryName,
                [System.IO.Compression.CompressionLevel]::Optimal
            ) | Out-Null
            $added++
            $bytes += (Get-Item -LiteralPath $src).Length
        }
        if ($ExtraFiles) {
            foreach ($dest in $ExtraFiles.Keys) {
                $src = $ExtraFiles[$dest]
                if (-not (Test-Path -LiteralPath $src -PathType Leaf)) { continue }
                if (Test-ExcludedPath $dest) { continue }
                $entryName = ($dest -replace '\\', '/')
                [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile(
                    $zip, $src, $entryName,
                    [System.IO.Compression.CompressionLevel]::Optimal
                ) | Out-Null
                $added++
                $bytes += (Get-Item -LiteralPath $src).Length
            }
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
    param($Result, [string]$Mode)
    $mb = [math]::Round($Result.ZipBytes / 1MB, 2)
    $srcMb = [math]::Round($Result.Bytes / 1MB, 2)
    Write-Host ""
    Write-Host "=== pack $Mode done ===" -ForegroundColor Green
    Write-Host "zip : $($Result.ZipPath)"
    Write-Host "files: $($Result.FileCount)  source: ${srcMb} MB  zip: ${mb} MB"
}
