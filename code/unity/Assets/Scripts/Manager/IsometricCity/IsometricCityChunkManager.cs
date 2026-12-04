using System;
using System.Collections;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;

/// <summary>
/// P2 空间分块与路网拓扑管理器（含特拉维夫/现代城市玻璃幕墙高楼配色支持）：
/// 1) 将道路、路口、标线、铁路、建筑按 512m×512m 空间网格分组存储（数据与网格生成解耦）；
/// 2) 街道每个子层（步道/墨线/人行道/沥青）及铁路子层拥有独立 RenderQueue，跨 Chunk 零接缝；
/// 3) 高于 Theme.GlassTowerMinHeight 的高层塔楼自动应用钢蓝玻璃幕墙色板（1:1 还原特拉维夫蓝玻璃高楼）。
/// </summary>
public sealed class IsometricCityChunkManager
{
    public const float ChunkSize = 512f;

    public const int QueueGround = 2000;
    public const int QueueAreas = 2010;
    public const int QueueFootpaths = 2015;
    public const int QueueStreetInk = 2020;
    public const int QueueStreetSidewalk = 2022;
    public const int QueueStreetAsphalt = 2024;
    public const int QueueMarkings = 2030;
    public const int QueueRailOuter = 2036;
    public const int QueueRailInner = 2038;
    public const int QueueRailBase = 2040;
    public const int QueueRailTop = 2042;
    public const int QueueBuildings = 2050;

    public sealed class RoadRecord
    {
        public int ClassId;
        public float Width;
        public bool IsOneWay;
        public int Lanes;
        public List<Vector2> Points;
    }

    public sealed class BuildingRecord
    {
        public int Index;
        public List<Vector2> Outer;
        public List<List<Vector2>> Holes;
        public float Height;
        public int WallColorIdx;
        public int RoofColorIdx;
        public bool Pitched;
    }

    sealed class ChunkBucket
    {
        public readonly Vector2Int Coord;
        public readonly List<RoadRecord> CarRoads = new List<RoadRecord>();
        public readonly List<RoadRecord> FootPaths = new List<RoadRecord>();
        public readonly List<CityJunction> Junctions = new List<CityJunction>();
        public readonly List<List<Vector2>> Rails = new List<List<Vector2>>();
        public readonly List<BuildingRecord> Buildings = new List<BuildingRecord>();
        public readonly List<GameObject> RoadObjects = new List<GameObject>();
        public readonly List<GameObject> BuildingObjects = new List<GameObject>();

        public ChunkBucket(Vector2Int coord) { Coord = coord; }
    }

    readonly Transform _root;
    readonly Func<int, Material> _getFlatMat;
    readonly Func<Material> _getBuildingMat;

    readonly Dictionary<Vector2Int, ChunkBucket> _chunks = new Dictionary<Vector2Int, ChunkBucket>();
    readonly List<GameObject> _globalObjects = new List<GameObject>();
    IsometricCityTheme _theme;

    public int ChunkCount => _chunks.Count;

    public IsometricCityChunkManager(Transform root, Func<int, Material> getFlatMat, Func<Material> getBuildingMat)
    {
        _root = root;
        _getFlatMat = getFlatMat;
        _getBuildingMat = getBuildingMat;
    }

    public static Vector2Int WorldToChunk(Vector2 pos)
    {
        return new Vector2Int(Mathf.FloorToInt(pos.x / ChunkSize), Mathf.FloorToInt(pos.y / ChunkSize));
    }

    ChunkBucket GetOrCreateBucket(Vector2Int coord)
    {
        if (!_chunks.TryGetValue(coord, out var bucket))
        {
            bucket = new ChunkBucket(coord);
            _chunks[coord] = bucket;
        }
        return bucket;
    }

    public void ClearAll()
    {
        DestroyList(_globalObjects);
        foreach (var kv in _chunks)
        {
            DestroyList(kv.Value.RoadObjects);
            DestroyList(kv.Value.BuildingObjects);
        }
        _chunks.Clear();
    }

    public void Ingest(IsometricCityData data, IsometricCityTheme theme)
    {
        ClearAll();
        _theme = theme;

        if (data.roads != null)
        {
            for (int i = 0; i < data.roads.Length; i++)
            {
                var r = data.roads[i];
                if (r.l == null || r.l.Length < 4) continue;
                var pts = IsometricCityMeshBuilder.ToPoints(r.l);
                if (pts == null || pts.Count < 2) continue;
                var rec = new RoadRecord
                {
                    ClassId = r.c,
                    Width = r.w,
                    IsOneWay = r.o != 0,
                    Lanes = r.n,
                    Points = pts,
                };
                Vector2 mid = pts[pts.Count / 2];
                var bucket = GetOrCreateBucket(WorldToChunk(mid));
                if (r.c == 7) bucket.FootPaths.Add(rec);
                else bucket.CarRoads.Add(rec);
            }
        }

        if (data.junctions != null)
        {
            for (int i = 0; i < data.junctions.Length; i++)
            {
                var j = data.junctions[i];
                if (j.w <= 0.5f) continue;
                GetOrCreateBucket(WorldToChunk(new Vector2(j.x, j.z))).Junctions.Add(j);
            }
        }

        if (data.rails != null)
        {
            for (int i = 0; i < data.rails.Length; i++)
            {
                var r = data.rails[i];
                if (r.l == null || r.l.Length < 4) continue;
                var pts = IsometricCityMeshBuilder.ToPoints(r.l);
                if (pts == null || pts.Count < 2) continue;
                GetOrCreateBucket(WorldToChunk(pts[pts.Count / 2])).Rails.Add(pts);
            }
        }

        if (data.buildings != null)
        {
            for (int i = 0; i < data.buildings.Length; i++)
            {
                var b = data.buildings[i];
                if (b.p == null || b.p.Length < 6) continue;
                var outer = IsometricCityMeshBuilder.ToPoints(b.p);
                if (outer == null || outer.Count < 3) continue;
                var rec = new BuildingRecord
                {
                    Index = i,
                    Outer = outer,
                    Holes = IsometricCityMeshBuilder.ToHoles(b.hl),
                    Height = b.h,
                    WallColorIdx = b.w,
                    RoofColorIdx = b.r,
                    Pitched = b.s != 0,
                };
                GetOrCreateBucket(WorldToChunk(outer[0])).Buildings.Add(rec);
            }
        }
    }

    public void BuildGlobalGroundAndAreas(IsometricCityData data)
    {
        var groundMb = new IsometricCityMeshBuilder("IsometricCity_Ground");
        const float half = 30000f;
        groundMb.AddFlatQuad(
            new Vector2(-half, -half), new Vector2(half, -half),
            new Vector2(half, half), new Vector2(-half, half),
            0f, _theme.BaseGround);
        _globalObjects.Add(SpawnMesh("Ground", groundMb.Build(), _getFlatMat(QueueGround)));

        if (data.areas != null && data.areas.Length > 0)
        {
            var areaMb = new IsometricCityMeshBuilder("IsometricCity_Areas");
            for (int i = 0; i < data.areas.Length; i++)
            {
                var a = data.areas[i];
                if (a.p == null || a.p.Length < 6) continue;
                var outer = IsometricCityMeshBuilder.ToPoints(a.p);
                var holes = IsometricCityMeshBuilder.ToHoles(a.hl);
                areaMb.AddPolygon(outer, holes, _theme.GetAreaColor(a.k), 0f);
            }
            if (!areaMb.IsEmpty)
                _globalObjects.Add(SpawnMesh("Areas", areaMb.Build(), _getFlatMat(QueueAreas)));
        }
    }

    public IEnumerator BuildAllChunksRoutine(Action<float, string> progress)
    {
        var coords = new List<Vector2Int>(_chunks.Keys);
        int total = Mathf.Max(1, coords.Count);

        for (int i = 0; i < coords.Count; i++)
        {
            RebuildRoadChunk(coords[i]);
            if ((i + 1) % 12 == 0 || i == coords.Count - 1)
            {
                float t = 0.15f + 0.30f * ((i + 1) / (float)total);
                progress?.Invoke(t, $"构建路网分块 {i + 1}/{total}");
                yield return null;
            }
        }

        for (int i = 0; i < coords.Count; i++)
        {
            RebuildBuildingChunk(coords[i]);
            if ((i + 1) % 6 == 0 || i == coords.Count - 1)
            {
                float t = 0.45f + 0.53f * ((i + 1) / (float)total);
                progress?.Invoke(t, $"构建建筑分块 {i + 1}/{total}");
                yield return null;
            }
        }
    }

    public void RebuildRoadChunk(Vector2Int coord)
    {
        if (!_chunks.TryGetValue(coord, out var b)) return;
        DestroyList(b.RoadObjects);

        string tag = $"C_{coord.x}_{coord.y}";

        if (b.FootPaths.Count > 0)
        {
            var fpMb = new IsometricCityMeshBuilder(tag + "_Footpaths");
            for (int i = 0; i < b.FootPaths.Count; i++)
                fpMb.AddRibbon(b.FootPaths[i].Points, b.FootPaths[i].Width * 0.5f, _theme.PathCream, 0f, true);
            EmitIfNonEmpty(tag + "_Footpaths", fpMb, _getFlatMat(QueueFootpaths), b.RoadObjects);
        }

        if (b.CarRoads.Count > 0 || b.Junctions.Count > 0)
        {
            var inkMb = new IsometricCityMeshBuilder(tag + "_Ink");
            var sideMb = new IsometricCityMeshBuilder(tag + "_Sidewalk");
            var aspMb = new IsometricCityMeshBuilder(tag + "_Asphalt");
            var markMb = new IsometricCityMeshBuilder(tag + "_Markings");

            for (int i = 0; i < b.CarRoads.Count; i++)
            {
                var r = b.CarRoads[i];
                var pts = r.Points;
                float hw = r.Width * 0.5f;
                float side = hw + 2.7f;
                float ink = hw + 2.9f;

                float inkBand = (ink - side) * 0.5f, inkOff = (side + ink) * 0.5f;
                inkMb.AddRibbon(pts, inkBand, _theme.Ink, 0f, false, inkOff);
                inkMb.AddRibbon(pts, inkBand, _theme.Ink, 0f, false, -inkOff);
                inkMb.AddDisc(pts[0], ink, 10, 0f, _theme.Ink);
                inkMb.AddDisc(pts[pts.Count - 1], ink, 10, 0f, _theme.Ink);

                float sideBand = (side - hw) * 0.5f, sideOff = (hw + side) * 0.5f;
                sideMb.AddRibbon(pts, sideBand, _theme.Sidewalk, 0f, false, sideOff);
                sideMb.AddRibbon(pts, sideBand, _theme.Sidewalk, 0f, false, -sideOff);
                sideMb.AddDisc(pts[0], side, 10, 0f, _theme.Sidewalk);
                sideMb.AddDisc(pts[pts.Count - 1], side, 10, 0f, _theme.Sidewalk);

                aspMb.AddRibbon(pts, hw, _theme.Asphalt, 0f, false);
                aspMb.AddDisc(pts[0], hw, 10, 0f, _theme.Asphalt);
                aspMb.AddDisc(pts[pts.Count - 1], hw, 10, 0f, _theme.Asphalt);

                if (r.ClassId <= 4 && r.Width >= 7f && IsometricCityMeshBuilder.PolyLength(pts) >= 25f)
                {
                    if (!r.IsOneWay) markMb.AddDashedLine(pts, 0f, 0.3f, 4f, 4f, 0f);
                    int lanes = r.Lanes > 0 ? r.Lanes : Mathf.Max(1, Mathf.RoundToInt(r.Width / 3.3f));
                    if (!r.IsOneWay && lanes >= 2)
                    {
                        int per = Mathf.Max(1, lanes / 2);
                        for (int k = 1; k < per; k++)
                        {
                            float off = k * r.Width / lanes;
                            markMb.AddDashedLine(pts, off, 0.25f, 4f, 4f, 0f);
                            markMb.AddDashedLine(pts, -off, 0.25f, 4f, 4f, 0f);
                        }
                    }
                    if (r.ClassId == 0)
                    {
                        markMb.AddRibbon(pts, 0.3f, Color.white, 0f, false, hw - 0.5f);
                        markMb.AddRibbon(pts, 0.3f, Color.white, 0f, false, -(hw - 0.5f));
                    }
                }
            }

            for (int i = 0; i < b.Junctions.Count; i++)
            {
                var j = b.Junctions[i];
                var p = new Vector2(j.x, j.z);
                float hw = j.w * 0.5f;
                inkMb.AddDisc(p, hw + 2.9f, 16, 0f, _theme.Ink);
                sideMb.AddDisc(p, hw + 2.7f, 16, 0f, _theme.Sidewalk);
                aspMb.AddDisc(p, hw, 16, 0f, _theme.Asphalt);
            }

            EmitIfNonEmpty(tag + "_Ink", inkMb, _getFlatMat(QueueStreetInk), b.RoadObjects);
            EmitIfNonEmpty(tag + "_Sidewalk", sideMb, _getFlatMat(QueueStreetSidewalk), b.RoadObjects);
            EmitIfNonEmpty(tag + "_Asphalt", aspMb, _getFlatMat(QueueStreetAsphalt), b.RoadObjects);
            EmitIfNonEmpty(tag + "_Markings", markMb, _getFlatMat(QueueMarkings), b.RoadObjects);
        }

        if (b.Rails.Count > 0)
        {
            var r0 = new IsometricCityMeshBuilder(tag + "_RailOuter");
            var r1 = new IsometricCityMeshBuilder(tag + "_RailInner");
            var r2 = new IsometricCityMeshBuilder(tag + "_RailBase");
            var r3 = new IsometricCityMeshBuilder(tag + "_RailTop");
            for (int i = 0; i < b.Rails.Count; i++)
            {
                var pts = b.Rails[i];
                r0.AddRibbon(pts, 2.5f, _theme.RailOuter, 0f, false);
                r1.AddRibbon(pts, 2.2f, _theme.RailInner, 0f, false);
                r2.AddRibbon(pts, 0.48f, _theme.RailBase, 0f, false, -0.85f);
                r2.AddRibbon(pts, 0.48f, _theme.RailBase, 0f, false, 0.85f);
                r3.AddRibbon(pts, 0.23f, _theme.RailTop, 0f, false, -0.85f);
                r3.AddRibbon(pts, 0.23f, _theme.RailTop, 0f, false, 0.85f);
            }
            EmitIfNonEmpty(tag + "_RailOuter", r0, _getFlatMat(QueueRailOuter), b.RoadObjects);
            EmitIfNonEmpty(tag + "_RailInner", r1, _getFlatMat(QueueRailInner), b.RoadObjects);
            EmitIfNonEmpty(tag + "_RailBase", r2, _getFlatMat(QueueRailBase), b.RoadObjects);
            EmitIfNonEmpty(tag + "_RailTop", r3, _getFlatMat(QueueRailTop), b.RoadObjects);
        }
    }

    public void RebuildBuildingChunk(Vector2Int coord)
    {
        if (!_chunks.TryGetValue(coord, out var b)) return;
        DestroyList(b.BuildingObjects);
        if (b.Buildings.Count == 0) return;

        string name = $"C_{coord.x}_{coord.y}_Buildings";
        var mb = new IsometricCityMeshBuilder(name);
        var walls = _theme.Walls;
        var roofs = _theme.Roofs;
        bool hasGlass = _theme.GlassTowerMinHeight > 0f &&
                        _theme.GlassWalls != null && _theme.GlassWalls.Length > 0 &&
                        _theme.GlassRoofs != null && _theme.GlassRoofs.Length > 0;

        for (int i = 0; i < b.Buildings.Count; i++)
        {
            var rec = b.Buildings[i];
            Color wall, roof;
            bool isGlassTower = hasGlass && rec.Height >= _theme.GlassTowerMinHeight;
            if (isGlassTower)
            {
                wall = _theme.GlassWalls[Mathf.Abs(rec.Index) % _theme.GlassWalls.Length];
                roof = _theme.GlassRoofs[Mathf.Abs(rec.Index) % _theme.GlassRoofs.Length];
            }
            else
            {
                wall = walls[Mathf.Clamp(rec.WallColorIdx, 0, walls.Length - 1)];
                roof = roofs[Mathf.Clamp(rec.RoofColorIdx, 0, roofs.Length - 1)];
            }

            float j = Hash(rec.Index * 3.17f) - 0.5f;
            wall = new Color(wall.r * (1f + 0.05f * j), wall.g * (1f + 0.05f * j), wall.b * (1f + 0.05f * j), 1f);
            roof = new Color(roof.r * (1f + 0.08f * j), roof.g * (1f + 0.08f * j), roof.b * (1f + 0.08f * j), 1f);
            mb.AddBuilding(rec.Outer, rec.Holes, rec.Height, wall, roof, isGlassTower ? false : rec.Pitched);
        }

        EmitIfNonEmpty(name, mb, _getBuildingMat(), b.BuildingObjects);
    }

    void EmitIfNonEmpty(string name, IsometricCityMeshBuilder mb, Material mat, List<GameObject> targetList)
    {
        if (mb.IsEmpty) return;
        targetList.Add(SpawnMesh(name, mb.Build(), mat));
    }

    GameObject SpawnMesh(string name, Mesh mesh, Material material)
    {
        var go = new GameObject(name);
        go.transform.SetParent(_root, false);
        go.AddComponent<MeshFilter>().sharedMesh = mesh;
        var mr = go.AddComponent<MeshRenderer>();
        mr.sharedMaterial = material;
        mr.shadowCastingMode = ShadowCastingMode.Off;
        mr.receiveShadows = false;
        return go;
    }

    static void DestroyList(List<GameObject> list)
    {
        for (int i = 0; i < list.Count; i++)
        {
            var go = list[i];
            if (go == null) continue;
            var mf = go.GetComponent<MeshFilter>();
            if (mf != null && mf.sharedMesh != null)
            {
                if (Application.isPlaying) UnityEngine.Object.Destroy(mf.sharedMesh);
                else UnityEngine.Object.DestroyImmediate(mf.sharedMesh);
            }
            if (Application.isPlaying) UnityEngine.Object.Destroy(go);
            else UnityEngine.Object.DestroyImmediate(go);
        }
        list.Clear();
    }

    static float Hash(float n)
    {
        float x = Mathf.Sin(n * 12.9898f) * 43758.5453f;
        return x - Mathf.Floor(x);
    }
}
