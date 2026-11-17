# Open .blend / .fbx in Blender with Material Preview (avoid Solid gray)
# Usage:
#   .\open_in_blender.ps1
#   .\open_in_blender.ps1 "C:\gitcode\stellar-era-works\resource\探索\m0_little_planet_r1000.fbx"
param(
    [string]$Path = "C:\gitcode\stellar-era-works\resource\探索\m0_little_planet_r1000.blend",
    [string]$Blender = "C:\Program Files\Blender Foundation\Blender 5.2\blender.exe"
)

$ErrorActionPreference = "Stop"
try {
    [Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
    $OutputEncoding = [System.Text.UTF8Encoding]::new($false)
    chcp 65001 > $null
} catch {}

if (-not (Test-Path -LiteralPath $Path)) {
    throw "File not found: $Path"
}
if (-not (Test-Path -LiteralPath $Blender)) {
    throw "Blender not found: $Blender"
}

$full = (Resolve-Path -LiteralPath $Path).Path
$ext = [IO.Path]::GetExtension($full).ToLowerInvariant()

# FBX has no lights/cameras; prefer sibling .blend when present
if ($ext -eq ".fbx") {
    $sibling = [IO.Path]::ChangeExtension($full, ".blend")
    if (Test-Path -LiteralPath $sibling) {
        Write-Host "Sibling blend found, opening: $sibling"
        Write-Host "(FBX has no Sun/cameras; use blend for lookdev. Unity uses FBX.)"
        $full = $sibling
        $ext = ".blend"
    }
}

$py = Join-Path $env:TEMP ("sew_open_blender_{0}.py" -f ([guid]::NewGuid().ToString("N")))
$pyBody = @"
import bpy
import os

path = r'''$full'''
ext = os.path.splitext(path)[1].lower()

def set_material_preview():
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type != 'VIEW_3D':
                continue
            for space in area.spaces:
                if space.type != 'VIEW_3D':
                    continue
                space.shading.type = 'MATERIAL'
                try:
                    space.overlay.show_overlays = False
                except Exception:
                    pass
                try:
                    bpy.ops.view3d.view_all(center=False)
                except Exception:
                    pass

if ext == '.blend':
    bpy.ops.wm.open_mainfile(filepath=path)
else:
    bpy.ops.wm.read_homefile(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=path)
    sun_data = bpy.data.lights.new(name='Sun', type='SUN')
    sun_data.energy = 3.4
    sun_data.color = (1.0, 0.97, 0.92)
    sun = bpy.data.objects.new('Sun', sun_data)
    bpy.context.scene.collection.objects.link(sun)
    fill_data = bpy.data.lights.new(name='Fill', type='SUN')
    fill_data.energy = 0.18
    fill_data.color = (0.62, 0.74, 1.0)
    fill = bpy.data.objects.new('Fill', fill_data)
    bpy.context.scene.collection.objects.link(fill)

set_material_preview()
print('OPENED', path, 'shading=MATERIAL')
"@
Set-Content -LiteralPath $py -Value $pyBody -Encoding UTF8

Write-Host "Blender: $Blender"
Write-Host "Opening: $full"
Start-Process -FilePath $Blender -ArgumentList @("--python", $py)
Write-Host "Started. Viewport should be Material Preview (2nd sphere). If still gray: press Z -> Material Preview."