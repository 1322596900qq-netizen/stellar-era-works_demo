using System.Numerics;
using TreeMeshCapture;

var outDir = @"d:\gitcode\stellar-era-works-cursor2\art\探索\数字孪生v3.10";
Directory.CreateDirectory(outDir);
Console.WriteLine("OUT " + outDir);

CaptureSeason(outDir, TreeSeason.SpringSummer, "preview_01_spring_summer.png",
    ground: new Vector3(0.28f, 0.48f, 0.22f), sky: new Vector3(0.55f, 0.72f, 0.90f), litter: false);
CaptureSeason(outDir, TreeSeason.Autumn, "preview_02_autumn_litter.png",
    ground: new Vector3(0.45f, 0.36f, 0.18f), sky: new Vector3(0.62f, 0.70f, 0.78f), litter: true);
CaptureSeason(outDir, TreeSeason.Winter, "preview_03_winter_snow.png",
    ground: new Vector3(0.90f, 0.93f, 0.96f), sky: new Vector3(0.72f, 0.80f, 0.90f), litter: false);

Console.WriteLine("DONE C# mesh renders");

static void CaptureSeason(string outDir, TreeSeason season, string file, Vector3 ground, Vector3 sky, bool litter)
{
    int w = 1600, h = 700;
    var raster = new SoftRaster(w, h);
    raster.Clear(sky);
    raster.DrawGround(0f, ground, litter, snow: season == TreeSeason.Winter);

    var sun = Vector3.Normalize(new Vector3(-0.45f, 0.85f, -0.35f));
    var camPos = new Vector3(0f, 11f, -40f);
    var camTarget = new Vector3(0f, 5.5f, 0f);

    var species = TreeSpeciesCatalog.All;
    float spacing = 7.0f;
    float startX = -(species.Length - 1) * spacing * 0.5f;

    for (int i = 0; i < species.Length; i++)
    {
        var sp = species[i];
        var p = TreeBuildParams.Default(season, 100 + i * 17);
        p.HeightScale = 0.50f;
        p.TrunkRadiusScale = 2.4f;
        p.CanopyScale = 1.35f;
        if (season == TreeSeason.Winter && !sp.Evergreen) p.FoliageAmount = 0.05f;
        else if (season == TreeSeason.Autumn && !sp.Evergreen) p.FoliageAmount = 0.7f;
        else p.FoliageAmount = 1f;

        var mesh = ProceduralTreeMeshBuilder.Build(sp.Id, p);
        int tris = ProceduralTreeMeshBuilder.TriangleCount(mesh);
        Console.WriteLine($"  {sp.NameZh} tris={tris} (cap={ProceduralTreeMeshBuilder.MaxTrianglesPerTree})");
        if (tris > ProceduralTreeMeshBuilder.MaxTrianglesPerTree)
            throw new Exception($"{sp.NameZh} exceeds triangle budget");
        var xform = Matrix4x4.CreateTranslation(startX + i * spacing, 0f, 0f);
        raster.DrawMesh(mesh, xform, camPos, camTarget, sun);
        raster.DrawLabel(startX + i * spacing, 0f, camPos, camTarget, $"{i + 1}.{sp.NameZh}", sp.BiomeLabel);
    }

    string title = season switch
    {
        TreeSeason.Autumn => "Autumn cloud-blob canopy <=500 tris",
        TreeSeason.Winter => "Winter cloud-blob (evergreen keep)",
        _ => "SpringSummer Chinese cloud-blob trees <=500 tris",
    };
    raster.DrawTitle(title + " | v3.10");
    var path = Path.Combine(outDir, file);
    raster.SavePng(path);
    Console.WriteLine("saved " + path);
}
