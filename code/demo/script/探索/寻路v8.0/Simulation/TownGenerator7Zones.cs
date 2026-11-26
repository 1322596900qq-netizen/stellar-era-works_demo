using System;
using System.Collections.Generic;
using PathfindingV8.Core;

namespace PathfindingV8.Simulation
{
    public sealed class Building
    {
        public int Id;
        public int Cx, Cy;
        public string Zone;
    }

    public sealed class TownGenerator7Zones
    {
        public readonly FlatChunkGridSpace Space;
        public readonly List<Building> AllBuildings = new List<Building>();
        public readonly Dictionary<string, List<Building>> Zones = new Dictionary<string, List<Building>>();
        public readonly List<int> RoadCells = new List<int>();
        public readonly DeterministicRng Rng;

        public TownGenerator7Zones(FlatChunkGridSpace space, DeterministicRng rng)
        {
            Space = space;
            Rng = rng;
            foreach (var z in new[] { "core", "commercial", "residential", "forest", "industrial", "agriculture", "hightech" })
                Zones[z] = new List<Building>();
        }

        public void Generate()
        {
            AllBuildings.Clear();
            RoadCells.Clear();
            foreach (var kv in Zones) kv.Value.Clear();
            int gw = Space.GridW;
            int center = gw / 2;

            for (int cy = 0; cy < gw; cy++)
            for (int cx = 0; cx < gw; cx++)
            {
                int id = Space.Idx(cx, cy);
                float distC = Hypot(cx - center, cy - center);
                float n = Fbm(cx * 0.042f + 2.1f, cy * 0.042f + 3.7f);
                float ridge = Math.Abs(Fbm(cx * 0.028f - 3.3f, cy * 0.028f + 1.9f) - 0.5f);
                TerrainType t;
                if (distC < 44) t = n > 0.66f ? TerrainType.Yellow : TerrainType.Green;
                else if (ridge < 0.030f) t = TerrainType.Red;
                else if (n > 0.69f) t = TerrainType.Red;
                else if (n > 0.53f) t = TerrainType.Yellow;
                else t = TerrainType.Green;
                Space.SetTerrain(id, t);
                Space.SetBuilding(id, false);
                Space.Type[id] = (byte)t; // ensure
                Space.Version[id] = 1;
                Space.Traffic[id] = 0;
            }

            PaintRoadRing(center, 26);
            PaintRoadRing(center, 46);
            PaintRoadLine(center, 20, center, gw - 20, 2);
            PaintRoadLine(20, center, gw - 20, center, 2);
            PaintRoadLine(60, 46, 190, 46, 1);
            PaintRoadLine(60, 204, 190, 204, 1);
            PaintRoadLine(46, 70, 46, 180, 1);
            PaintRoadLine(204, 70, 204, 180, 1);

            Spawn("core", 30, () => { SampleRing(center, 2, 18, out int sx, out int sy); return ToXY(sx, sy); });
            Spawn("commercial", 30, () => { SampleRing(center, 21, 34, out int sx, out int sy); return ToXY(sx, sy); });
            Spawn("residential", 36, () => { SampleRing(center, 38, 56, out int sx, out int sy); return ToXY(sx, sy); });
            Spawn("forest", 30, () => ToXY(Rng.RangeInt(12, 69), Rng.RangeInt(62, 189)));
            Spawn("industrial", 30, () => ToXY(Rng.RangeInt(182, 239), Rng.RangeInt(62, 189)));
            Spawn("agriculture", 30, () => ToXY(Rng.RangeInt(52, 199), Rng.RangeInt(12, 67)));
            Spawn("hightech", 30, () => ToXY(Rng.RangeInt(52, 199), Rng.RangeInt(184, 239)));

            Space.RebuildRegions();
            int mainReg = Space.GetRegion(Space.Idx(center, center));
            foreach (var z in Zones.Keys)
            {
                var list = Zones[z];
                list.RemoveAll(b => Space.GetRegion(b.Id) != mainReg);
            }
            AllBuildings.Clear();
            foreach (var kv in Zones) AllBuildings.AddRange(kv.Value);
        }

        struct XY { public int X, Y; }
        static XY ToXY(int x, int y) => new XY { X = x, Y = y };

        bool SampleRing(int center, float rMin, float rMax, out int cx, out int cy)
        {
            float a = Rng.NextFloat() * (float)(Math.PI * 2);
            float r = (float)Math.Sqrt(Rng.Range(rMin * rMin, rMax * rMax));
            cx = (int)Math.Round(center + Math.Cos(a) * r);
            cy = (int)Math.Round(center + Math.Sin(a) * r);
            return true;
        }

        void Spawn(string zone, int count, Func<XY> sample)
        {
            int tries = 0;
            var list = Zones[zone];
            int gw = Space.GridW;
            while (list.Count < count && tries < count * 40)
            {
                tries++;
                var p = sample();
                int cx = p.X, cy = p.Y;
                if (cx < 5 || cx >= gw - 5 || cy < 5 || cy >= gw - 5) continue;
                int id = Space.Idx(cx, cy);
                if (!Space.IsPassable(id) || Space.GetTerrain(id) == TerrainType.Road || Space.IsBuilding(id)) continue;
                bool tooClose = false;
                for (int dy = -2; dy <= 2 && !tooClose; dy++)
                for (int dx = -2; dx <= 2; dx++)
                {
                    int nx = cx + dx, ny = cy + dy;
                    if (nx < 0 || nx >= gw || ny < 0 || ny >= gw) continue;
                    if (Space.IsBuilding(Space.Idx(nx, ny))) { tooClose = true; break; }
                }
                if (tooClose) continue;
                Space.SetTerrain(id, TerrainType.Green);
                Space.SetBuilding(id, true);
                var b = new Building { Id = id, Cx = cx, Cy = cy, Zone = zone };
                list.Add(b);
                AllBuildings.Add(b);
            }
        }

        void PaintRoadRing(int center, int radius)
        {
            int steps = (int)Math.Round(2 * Math.PI * radius * 2);
            int gw = Space.GridW;
            for (int s = 0; s < steps; s++)
            {
                double a = (s / (double)steps) * Math.PI * 2;
                int cx = (int)Math.Round(center + Math.Cos(a) * radius);
                int cy = (int)Math.Round(center + Math.Sin(a) * radius);
                if (cx < 2 || cx >= gw - 2 || cy < 2 || cy >= gw - 2) continue;
                int id = Space.Idx(cx, cy);
                if (Space.GetTerrain(id) != TerrainType.Road)
                {
                    Space.SetTerrain(id, TerrainType.Road);
                    RoadCells.Add(id);
                }
            }
        }

        void PaintRoadLine(int x0, int y0, int x1, int y1, int width)
        {
            int steps = Math.Max(Math.Abs(x1 - x0), Math.Abs(y1 - y0)) * 2;
            int gw = Space.GridW;
            for (int s = 0; s <= steps; s++)
            {
                float t = steps == 0 ? 0 : s / (float)steps;
                int cx = (int)Math.Round(x0 + (x1 - x0) * t);
                int cy = (int)Math.Round(y0 + (y1 - y0) * t);
                for (int dy = 0; dy < width; dy++)
                for (int dx = 0; dx < width; dx++)
                {
                    int rx = cx + dx, ry = cy + dy;
                    if (rx < 2 || rx >= gw - 2 || ry < 2 || ry >= gw - 2) continue;
                    int id = Space.Idx(rx, ry);
                    if (Space.GetTerrain(id) != TerrainType.Road)
                    {
                        Space.SetTerrain(id, TerrainType.Road);
                        RoadCells.Add(id);
                    }
                }
            }
        }

        static float Hypot(float x, float y) => (float)Math.Sqrt(x * x + y * y);

        float Hash2(int x, int y)
        {
            // 确定性噪声（与 seed 混合）
            uint n = (uint)(x * 374761393 + y * 668265263 + Rng.Seed * 1274126177);
            n = (n ^ (n >> 13)) * 1274126177u;
            return (n & 0xFFFFFF) / 16777216f;
        }

        float Noise2(float x, float y)
        {
            int ix = (int)Math.Floor(x), iy = (int)Math.Floor(y);
            float fx = x - ix, fy = y - iy;
            float ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
            float a = Hash2(ix, iy), b = Hash2(ix + 1, iy), c = Hash2(ix, iy + 1), d = Hash2(ix + 1, iy + 1);
            return (a + (b - a) * ux) + ((c + (d - c) * ux) - (a + (b - a) * ux)) * uy;
        }

        float Fbm(float x, float y) =>
            0.55f * Noise2(x, y) + 0.30f * Noise2(x * 2.1f, y * 2.1f) + 0.15f * Noise2(x * 4.3f, y * 4.3f);
    }
}
