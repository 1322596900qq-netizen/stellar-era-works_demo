using System.Collections.Generic;
using PathfindingV8.Core;

namespace PathfindingV8.Simulation
{
    public enum MutationMode
    {
        Mountain,
        Chasm,
        Road
    }

    public sealed class MutationRecovery
    {
        readonly FlatChunkGridSpace _space;
        readonly FramePathJobBarrier _barrier;
        readonly DeterministicRng _rng;
        readonly List<int> _roadCells;
        readonly List<int> _degradedRoadCells = new List<int>();
        bool _roadDegradeToggle;

        /// <summary>红格表现回调：nodeId, isPeak（true=山峰上凸，false=天堑下凹）。</summary>
        public System.Action<int, bool> OnRedVisualTag;
        /// <summary>缓坡抬升回调（山体变更）。</summary>
        public System.Action<int> OnSlopeRaised;
        public int FocusCx;
        public int FocusCy;
        public float FocusRadius = 55f;

        public MutationRecovery(FlatChunkGridSpace space, FramePathJobBarrier barrier, DeterministicRng rng, List<int> roadCells)
        {
            _space = space;
            _barrier = barrier;
            _rng = rng;
            _roadCells = roadCells;
            FocusCx = space.GridW / 2;
            FocusCy = space.GridW / 2;
        }

        public struct MutationResult
        {
            public MutationMode Mode;
            public int Changed;
            public int Relocated;
            public float RegionRebuildMs;
            public string Label;
        }

        public MutationResult Mutate10Percent(MutationMode mode, AgentNavigation agents)
        {
            _barrier.WaitAll();
            int n = _space.NodeCount;
            int gw = _space.GridW;
            int target = n / 10;
            int changed = 0;
            var sw = System.Diagnostics.Stopwatch.StartNew();

            if (mode == MutationMode.Road)
            {
                // Mutate 10% of ROAD cells (contiguous local segment), NEVER 100% of all roads.
                // FIX (2026-11-26): Track degraded road cells so ROAD_REPAIR at t=80s actually repairs
                // degraded segments instead of randomly sampling already-intact roads (changed=0 bug).
                _roadDegradeToggle = !_roadDegradeToggle;
                if (_roadCells.Count > 0)
                {
                    int patchLen = System.Math.Max(12, _roadCells.Count / 10);
                    if (_roadDegradeToggle)
                    {
                        int startIdx = _rng.RangeInt(0, _roadCells.Count);
                        for (int k = 0; k < patchLen; k++)
                        {
                            int id = _roadCells[(startIdx + k) % _roadCells.Count];
                            if (_space.IsBuilding(id)) continue;
                            if (_space.GetTerrain(id) == TerrainType.Road)
                            {
                                _space.SetTerrain(id, TerrainType.Green);
                                _space.BumpVersion(id);
                                _degradedRoadCells.Add(id);
                                changed++;
                            }
                        }
                    }
                    else
                    {
                        // Repair previously degraded road cells first so ROAD_REPAIR always takes real effect
                        int repairCount = System.Math.Min(patchLen, _degradedRoadCells.Count);
                        for (int k = repairCount - 1; k >= 0; k--)
                        {
                            int id = _degradedRoadCells[k];
                            _degradedRoadCells.RemoveAt(k);
                            if (_space.IsBuilding(id)) continue;
                            if (_space.GetTerrain(id) != TerrainType.Road)
                            {
                                _space.SetTerrain(id, TerrainType.Road);
                                _space.BumpVersion(id);
                                changed++;
                            }
                        }

                        // Fallback: if degraded list had fewer entries, scan _roadCells for any non-Road cell
                        if (changed == 0)
                        {
                            for (int k = 0; k < _roadCells.Count && changed < patchLen; k++)
                            {
                                int id = _roadCells[k];
                                if (_space.IsBuilding(id)) continue;
                                if (_space.GetTerrain(id) == TerrainType.Green)
                                {
                                    _space.SetTerrain(id, TerrainType.Road);
                                    _space.BumpVersion(id);
                                    changed++;
                                }
                            }
                        }
                    }
                }
            }
            else
            {
                // Mutate in 6 localized organic blobs/canyon ribbons (no single-vertex needle spikes!)
                const int blobs = 6;
                float radius = (float)System.Math.Sqrt((target / (double)blobs) / System.Math.PI);
                int rInt = (int)System.Math.Ceiling(radius);

                for (int b = 0; b < blobs; b++)
                {
                    int bx, by;
                    if (b < 2)
                    {
                        // Place 2 of the 6 patches near the focus town ring so overview camera sees real 3D deformation
                        float ang = _rng.NextFloat() * 6.2831853f;
                        float dist = FocusRadius * (0.55f + _rng.NextFloat() * 0.45f);
                        bx = ClampInt((int)(FocusCx + System.Math.Cos(ang) * dist), 12, gw - 13);
                        by = ClampInt((int)(FocusCy + System.Math.Sin(ang) * dist), 12, gw - 13);
                    }
                    else
                    {
                        bx = _rng.RangeInt(12, gw - 12);
                        by = _rng.RangeInt(12, gw - 12);
                    }

                    bool makeBlocked = _rng.NextFloat() < 0.65f;
                    for (int dy = -rInt; dy <= rInt; dy++)
                    {
                        for (int dx = -rInt; dx <= rInt; dx++)
                        {
                            int cx = bx + dx, cy = by + dy;
                            if (cx < 2 || cx >= gw - 2 || cy < 2 || cy >= gw - 2) continue;
                            float d2 = dx * dx + dy * dy;
                            if (d2 > radius * radius) continue;
                            int id = _space.Idx(cx, cy);
                            if (_space.IsBuilding(id) || _space.GetTerrain(id) == TerrainType.Road) continue;
                            if (Hypot(cx - FocusCx, cy - FocusCy) < 24f) continue; // Keep core town plaza intact

                            TerrainType nextT = _space.GetTerrain(id);
                            if (mode == MutationMode.Chasm)
                            {
                                // Organic diagonal canyon ribbon
                                if (System.Math.Abs(dx * 0.7f - dy * 0.7f) < radius * 0.32f)
                                {
                                    nextT = makeBlocked ? TerrainType.Red : TerrainType.Green;
                                    if (nextT != _space.GetTerrain(id))
                                    {
                                        _space.SetTerrain(id, nextT);
                                        if (nextT == TerrainType.Red) OnRedVisualTag?.Invoke(id, false);
                                        _space.BumpVersion(id);
                                        changed++;
                                    }
                                }
                            }
                            else // Mountain: smooth dome with steep rocky peak at core and walkable slopes around
                            {
                                float ratio = (float)System.Math.Sqrt(d2) / radius;
                                nextT = makeBlocked
                                    ? (ratio < 0.42f ? TerrainType.Red : TerrainType.Yellow)
                                    : TerrainType.Green;
                                if (nextT != _space.GetTerrain(id))
                                {
                                    _space.SetTerrain(id, nextT);
                                    if (nextT == TerrainType.Red) OnRedVisualTag?.Invoke(id, true);
                                    else if (nextT == TerrainType.Yellow) OnSlopeRaised?.Invoke(id);
                                    _space.BumpVersion(id);
                                    changed++;
                                }
                            }
                        }
                    }
                }
            }

            _space.RebuildRegions();
            float ms = (float)sw.Elapsed.TotalMilliseconds;
            int relocated = RelocateTrapped(agents);

            string label = mode == MutationMode.Mountain ? "MOUNTAIN"
                : mode == MutationMode.Chasm ? "CHASM"
                : (_roadDegradeToggle ? "ROAD_DEGRADE" : "ROAD_REPAIR");

            return new MutationResult
            {
                Mode = mode,
                Changed = changed,
                Relocated = relocated,
                RegionRebuildMs = ms,
                Label = label
            };
        }

        public int RelocateTrapped(AgentNavigation agents)
        {
            int moved = 0;
            var q = new int[_space.NodeCount];
            foreach (var ag in agents.Agents)
            {
                if (_space.IsPassable(ag.Node)) continue;
                int found = BfsNearestPassable(ag.Node, q);
                if (found >= 0)
                {
                    ag.Node = found;
                    ag.Path = null;
                    ag.Waiting = false;
                    moved++;
                    agents.RequestNext(ag);
                }
                else
                {
                    ag.BlockedCooldown = 1.5f;
                }
            }
            return moved;
        }

        int BfsNearestPassable(int start, int[] q)
        {
            int n = _space.NodeCount;
            var seen = new byte[n];
            int h = 0, t = 0;
            q[t++] = start;
            seen[start] = 1;
            while (h < t)
            {
                int cur = q[h++];
                if (_space.IsPassable(cur)) return cur;
                _space.NodeToXY(cur, out int cx, out int cy);
                Try(cx - 1, cy); Try(cx + 1, cy); Try(cx, cy - 1); Try(cx, cy + 1);
                void Try(int x, int y)
                {
                    if (x < 0 || x >= _space.GridW || y < 0 || y >= _space.GridW) return;
                    int id = _space.Idx(x, y);
                    if (seen[id] != 0) return;
                    seen[id] = 1;
                    q[t++] = id;
                }
            }
            return -1;
        }

        static int ClampInt(int v, int lo, int hi) => v < lo ? lo : (v > hi ? hi : v);
        static float Hypot(int x, int y) => (float)System.Math.Sqrt(x * x + y * y);
    }
}
