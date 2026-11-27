using System;
using System.Collections.Generic;
using ExcavationV82.Core;
using ExcavationV82.Nav;
using UnityEngine;

namespace ExcavationPlannerV2
{
    public enum PlanTool { Orbit, Mine, Dump, Erase }
    public enum MineSub { Flat, Down30, Up30 }
    public enum DumpSub { Level, Ramp30, Steep45 }

    public struct PlanCell
    {
        public int Ix, Iz, Id;
        public float CurH, TargetH;
        public bool Void;
        public byte DumpMode;
    }

    public sealed class PlanStroke
    {
        public int X0, X1, Z0, Z1, SpanX, SpanZ, DirX, DirZ;
        public bool RampCapped;
        public readonly List<PlanCell> Cells = new List<PlanCell>();
    }

    public sealed class FleetUnit
    {
        public string Name;
        public bool IsMega;
        public float Cap, Load, Yaw, Timer, BedTip, TailTip, SoilFill, SoilSlump;
        public Vector3 Pos;
        public string State = "toQueue";
        public int DumpIx, DumpIz, DumpId, DumpMode, DumpStand = -1;
        public bool HasDump;
        public NavPathResult Path;
        public int Goal = -2, Step;
        public int Trips;
    }

    /// <summary>
    /// 规划层 + 车队。高度场复用 LogicalTerrain，寻路复用 ExcavationGridPathfinder。
    /// 算法对照 reference_js/excavation_planner_v2_3d.html。
    /// </summary>
    public sealed class PlannerSim
    {
        public const float SeaLevel = -0.22f;
        public const float Tan28 = 0.53170943166f;
        public const float Tan30 = 0.57735026919f;
        public const float Tan45 = 1f;
        public const float Tan60 = 1.73205080757f;
        public const int MaxRampCells = 4;
        public const float MaxBenchDepth = 6.8f;
        public const float ArmReach = 8.8f;
        public const float ArmMaxDepth = 4.6f;
        public const float ArmMaxHeight = 6.5f;

        public readonly LogicalTerrain Terrain = new LogicalTerrain();
        public readonly ExcavationGridPathfinder Paths;
        public readonly byte[] MineMask;
        public readonly float[] MineTargetH;
        public readonly byte[] DumpMask;
        public readonly float[] DumpTargetH;

        public PlanTool Tool = PlanTool.Mine;
        public MineSub MineMode = MineSub.Flat;
        public DumpSub DumpMode = DumpSub.Level;
        public string SlopeAxis = "auto";
        public bool XRay = true;
        public bool ShowSlope = true;
        public bool Running;
        public string GateMessage = "";
        public float DugVol, DumpedVol, BucketVol;
        public float Speed = 20f;
        public int ReplanCount;

        public FleetUnit Excavator;
        public readonly List<FleetUnit> Trucks = new List<FleetUnit>();
        public readonly List<FleetUnit> Queue = new List<FleetUnit>();
        public FleetUnit LoadingTruck;

        readonly float[] _gScratch;

        public PlannerSim()
        {
            int n = ExcavationConstants.Vn * ExcavationConstants.Vn;
            Paths = new ExcavationGridPathfinder(Terrain);
            MineMask = new byte[n];
            MineTargetH = new float[n];
            DumpMask = new byte[n];
            DumpTargetH = new float[n];
            _gScratch = new float[n];
            ResetWorld();
        }

        public void ResetWorld()
        {
            Array.Clear(MineMask, 0, MineMask.Length);
            Array.Clear(DumpMask, 0, DumpMask.Length);
            DugVol = DumpedVol = BucketVol = 0f;
            ReplanCount = 0;
            Running = false;
            GateMessage = "";
            InitTerrain();
            InitFleet();
        }

        public void InitTerrain()
        {
            var h = Terrain.Heights;
            var soil = Terrain.ExposedSoil;
            Array.Clear(h, 0, h.Length);
            Array.Clear(soil, 0, soil.Length);
            for (int i = 0; i < Terrain.NavVersion.Length; i++) Terrain.NavVersion[i] = 1;
            const float mCx = 11.5f, mCz = 19.5f, peakH = 11.8f, hillR = 26f;
            int vn = ExcavationConstants.Vn;
            for (int iz = 0; iz < vn; iz++)
            for (int ix = 0; ix < vn; ix++)
            {
                int id = ExcavationConstants.VIdx(ix, iz);
                float dx = (ix - mCx) * ExcavationConstants.Cell;
                float dz = (iz - mCz) * ExcavationConstants.Cell;
                float ang = Mathf.Atan2(dz, dx);
                float org = 1f + 0.08f * Mathf.Sin(ang * 3f + 0.5f) + 0.05f * Mathf.Cos(ang * 5f - 0.3f);
                float dist = Mathf.Sqrt(dx * 0.95f * dx * 0.95f + dz * 0.85f * dz * 0.85f) / org;
                float hh = dist < hillR ? peakH * Mathf.Pow(1f - dist / hillR, 1.35f) : 0f;
                if (ix >= 26)
                {
                    float bayT = Mathf.Clamp01((ix - 26.2f) / 5.5f);
                    float zEdge = Mathf.Clamp01(1f - Mathf.Max(0f, Mathf.Abs(iz - 20f) - 9.5f) / 4.5f);
                    float seaDepth = -4.2f * Mathf.Sin(bayT * Mathf.PI * 0.5f) * zEdge;
                    if (seaDepth < -0.05f) hh = Mathf.Min(hh, seaDepth);
                }
                h[id] = hh;
                if (hh > 1.8f) soil[id] = 0.65f;
            }
            RebuildNav();
        }

        public void RebuildNav()
        {
            float maxAllow = ExcavationConstants.Cell * 0.99f;
            int vn = ExcavationConstants.Vn;
            int gn = ExcavationConstants.GridN;
            var h = Terrain.Heights;
            for (int iz = 0; iz < vn; iz++)
            for (int ix = 0; ix < vn; ix++)
            {
                int id = ExcavationConstants.VIdx(ix, iz);
                float hC = h[id];
                bool dry = ix < 26 || hC >= SeaLevel - 0.35f;
                float Adj(int nx, int nz)
                {
                    float nh = h[ExcavationConstants.VIdx(nx, nz)];
                    if (dry && nx >= 26 && nh < SeaLevel - 0.35f) return Mathf.Max(nh, SeaLevel - 0.35f);
                    return nh;
                }
                float hL = ix > 0 ? Adj(ix - 1, iz) : hC;
                float hR = ix < gn ? Adj(ix + 1, iz) : hC;
                float hD = iz > 0 ? Adj(ix, iz - 1) : hC;
                float hU = iz < gn ? Adj(ix, iz + 1) : hC;
                float maxDh = Mathf.Max(Mathf.Max(Mathf.Abs(hR - hC), Mathf.Abs(hL - hC)),
                    Mathf.Max(Mathf.Abs(hU - hC), Mathf.Abs(hD - hC)));
                float slopeDeg = Mathf.Atan2(maxDh, ExcavationConstants.Cell) * Mathf.Rad2Deg;
                byte pass = (byte)(dry && maxDh <= maxAllow && ix >= 1 && ix < gn && iz >= 1 && iz < gn ? 1 : 0);
                if (Terrain.NavPassable[id] != pass)
                {
                    Terrain.NavVersion[id]++;
                    Terrain.NavSpace.BumpVersion(id);
                }
                Terrain.NavPassable[id] = pass;
                Terrain.NavCost[id] = pass != 0 ? (slopeDeg < 15f ? 1f : 1.85f) : float.PositiveInfinity;
                Terrain.NavSpace.SetTerrain(id, pass != 0
                    ? (slopeDeg < 15f ? PathfindingV8.Core.TerrainType.Green : PathfindingV8.Core.TerrainType.Yellow)
                    : PathfindingV8.Core.TerrainType.Red);
                Terrain.IsDumpZone[id] = DumpMask[id];
                Terrain.DumpTargetHeights[id] = DumpTargetH[id];
            }
        }

        public void InitFleet()
        {
            Excavator = new FleetUnit
            {
                Name = "挖掘机",
                Pos = CellPos(19, 20),
                Yaw = -Mathf.PI * 0.5f,
                State = "moveToDig"
            };
            Excavator.Pos.y = Terrain.SampleHeight(Excavator.Pos.x, Excavator.Pos.z);
            Trucks.Clear();
            Queue.Clear();
            LoadingTruck = null;
            string[] names = { "皮卡#1", "皮卡#2", "皮卡#3", "巨卡797F" };
            int[,] sp = { { 22, 24 }, { 22, 26 }, { 22, 28 }, { 24, 26 } };
            for (int i = 0; i < 4; i++)
            {
                bool mega = i == 3;
                var tr = new FleetUnit
                {
                    Name = names[i],
                    IsMega = mega,
                    Cap = mega ? ExcavationConstants.MegaCap : ExcavationConstants.PickupCap,
                    Pos = CellPos(sp[i, 0], sp[i, 1]),
                    State = "toQueue"
                };
                tr.Pos.y = Terrain.SampleHeight(tr.Pos.x, tr.Pos.z);
                Trucks.Add(tr);
                Queue.Add(tr);
            }
        }

        public static Vector3 CellPos(int ix, int iz)
        {
            return new Vector3(ExcavationConstants.GridToWorldX(ix), 0f, ExcavationConstants.GridToWorldZ(iz));
        }

        public void GetTotals(out int mineCount, out int dumpCount, out float mineVol, out float dumpVol)
        {
            mineCount = dumpCount = 0;
            mineVol = dumpVol = 0f;
            float area = ExcavationConstants.Cell * ExcavationConstants.Cell;
            int n = MineMask.Length;
            for (int i = 0; i < n; i++)
            {
                if (MineMask[i] != 0)
                {
                    float rem = Terrain.Heights[i] - MineTargetH[i];
                    if (rem > 0.08f) { mineCount++; mineVol += rem * area; }
                }
                if (DumpMask[i] != 0)
                {
                    float room = DumpTargetH[i] - Terrain.Heights[i];
                    if (room > 0.06f) { dumpCount++; dumpVol += room * area; }
                }
            }
        }

        public bool TryStart()
        {
            GetTotals(out int mine, out int dump, out _, out _);
            if (mine <= 0 || dump <= 0)
            {
                Running = false;
                GateMessage = mine <= 0 ? "没有可挖方量" : "未规划倾倒区，禁止开工";
                return false;
            }
            GateMessage = "";
            Running = !Running;
            if (Running && Excavator.State == "done") Excavator.State = "moveToDig";
            return Running;
        }

        public void ForceRun()
        {
            GetTotals(out int mine, out int dump, out _, out _);
            if (mine <= 0 || dump <= 0)
            {
                Running = false;
                GateMessage = "未规划倾倒区，禁止开工";
                return;
            }
            GateMessage = "";
            Running = true;
            if (Excavator.State == "done") Excavator.State = "moveToDig";
        }

        public PlanStroke ComputeStroke(int ax, int az, int bx, int bz, PlanTool tool, MineSub mine, DumpSub dump)
        {
            int ddx = bx - ax, ddz = bz - az;
            int dirX = 0, dirZ = 0;
            if (SlopeAxis == "x") dirX = ddx >= 0 ? 1 : -1;
            else if (SlopeAxis == "z") dirZ = ddz >= 0 ? 1 : -1;
            else if (Mathf.Abs(ddx) >= Mathf.Abs(ddz)) dirX = ddx >= 0 ? 1 : -1;
            else dirZ = ddz >= 0 ? 1 : -1;

            int effBx = bx, effBz = bz;
            bool capped = false;
            if (tool == PlanTool.Mine && (mine == MineSub.Down30 || mine == MineSub.Up30))
            {
                if (dirX != 0 && Mathf.Abs(bx - ax) >= MaxRampCells)
                {
                    effBx = ax + dirX * (MaxRampCells - 1);
                    capped = true;
                }
                else if (dirZ != 0 && Mathf.Abs(bz - az) >= MaxRampCells)
                {
                    effBz = az + dirZ * (MaxRampCells - 1);
                    capped = true;
                }
            }
            int gn = ExcavationConstants.GridN;
            int x0 = Mathf.Clamp(Mathf.Min(ax, effBx), 1, gn - 1);
            int x1 = Mathf.Clamp(Mathf.Max(ax, effBx), 1, gn - 1);
            int z0 = Mathf.Clamp(Mathf.Min(az, effBz), 1, gn - 1);
            int z1 = Mathf.Clamp(Mathf.Max(az, effBz), 1, gn - 1);
            float raw = Terrain.Heights[ExcavationConstants.VIdx(
                Mathf.Clamp(ax, 0, gn), Mathf.Clamp(az, 0, gn))];
            float dumpAnchor = raw < 0.05f ? 0.25f : Mathf.Round(raw * 2f) / 2f;
            float mineAnchor = Mathf.Round(raw * 2f) / 2f;
            float cx = (x0 + x1) * 0.5f, cz = (z0 + z1) * 0.5f;
            float halfSpan = Mathf.Max(1.5f, Mathf.Max(x1 - x0, z1 - z0) * 0.5f) * ExcavationConstants.Cell;
            var stroke = new PlanStroke
            {
                X0 = x0, X1 = x1, Z0 = z0, Z1 = z1,
                SpanX = x1 - x0 + 1, SpanZ = z1 - z0 + 1,
                DirX = dirX, DirZ = dirZ, RampCapped = capped
            };
            for (int iz = z0; iz <= z1; iz++)
            for (int ix = x0; ix <= x1; ix++)
            {
                int id = ExcavationConstants.VIdx(ix, iz);
                float cur = Terrain.Heights[id];
                float target = cur;
                byte mode = 0;
                if (tool == PlanTool.Mine)
                {
                    int step = (ix - ax) * dirX + (iz - az) * dirZ;
                    step = Mathf.Clamp(step, 0, MaxRampCells - 1);
                    if (mine == MineSub.Flat) target = mineAnchor;
                    else if (mine == MineSub.Down30)
                    {
                        target = mineAnchor - step * ExcavationConstants.Cell * Tan28;
                        target = Mathf.Max(cur - MaxBenchDepth, target);
                    }
                    else target = mineAnchor + step * ExcavationConstants.Cell * Tan28;
                    target = Mathf.Clamp(target, -14f, 12.5f);
                }
                else if (tool == PlanTool.Dump)
                {
                    if (dump == DumpSub.Level) { target = dumpAnchor; mode = 1; }
                    else if (dump == DumpSub.Ramp30)
                    {
                        int step = Mathf.Max(0, (ix - ax) * dirX + (iz - az) * dirZ);
                        int span = dirX != 0 ? (x1 - x0) : (z1 - z0);
                        int back = Mathf.Max(0, span - step);
                        int side = dirX != 0 ? Mathf.Min(iz - z0, z1 - iz) : Mathf.Min(ix - x0, x1 - ix);
                        float hFront = Mathf.Max(0f, step + 0.4f) * ExcavationConstants.Cell * Tan30;
                        float hBack = Mathf.Max(0f, back + 0.5f) * ExcavationConstants.Cell * Tan60;
                        float hSide = Mathf.Max(0f, side + 0.6f) * ExcavationConstants.Cell * 0.90f;
                        target = Mathf.Max(cur, Mathf.Min(12f, dumpAnchor + Mathf.Min(hFront, Mathf.Min(hBack, hSide))));
                        mode = 2;
                    }
                    else
                    {
                        float dist = Mathf.Sqrt(Mathf.Pow((ix - cx) * ExcavationConstants.Cell, 2f) + Mathf.Pow((iz - cz) * ExcavationConstants.Cell, 2f));
                        float cone = Mathf.Max(0f, (halfSpan + 1.5f - dist) * Tan45);
                        target = Mathf.Max(cur, Mathf.Min(13.5f, dumpAnchor + cone));
                        mode = 3;
                    }
                }
                stroke.Cells.Add(new PlanCell
                {
                    Ix = ix, Iz = iz, Id = id, CurH = cur, TargetH = target,
                    Void = tool == PlanTool.Mine && cur <= target + 0.08f,
                    DumpMode = mode
                });
            }
            return stroke;
        }

        public PlanStroke Commit(int ax, int az, int bx, int bz)
        {
            var s = ComputeStroke(ax, az, bx, bz, Tool, MineMode, DumpMode);
            if (Tool == PlanTool.Erase)
            {
                foreach (var c in s.Cells) { MineMask[c.Id] = 0; DumpMask[c.Id] = 0; }
            }
            else if (Tool == PlanTool.Mine)
            {
                foreach (var c in s.Cells)
                {
                    MineMask[c.Id] = 1;
                    MineTargetH[c.Id] = c.TargetH;
                    DumpMask[c.Id] = 0;
                }
            }
            else if (Tool == PlanTool.Dump)
            {
                foreach (var c in s.Cells)
                {
                    DumpMask[c.Id] = c.DumpMode == 0 ? (byte)1 : c.DumpMode;
                    DumpTargetH[c.Id] = c.TargetH;
                    MineMask[c.Id] = 0;
                }
            }
            RebuildNav();
            return s;
        }

        public void ApplyPresetSea()
        {
            ResetWorld();
            Tool = PlanTool.Mine; MineMode = MineSub.Flat;
            Commit(18, 17, 11, 22);
            Tool = PlanTool.Dump; DumpMode = DumpSub.Level;
            Commit(27, 16, 33, 24);
            Tool = PlanTool.Orbit;
        }

        public void ApplyPresetPit()
        {
            ResetWorld();
            Tool = PlanTool.Mine; MineMode = MineSub.Down30;
            SlopeAxis = "auto";
            Commit(21, 29, 18, 33);
            Tool = PlanTool.Dump; DumpMode = DumpSub.Ramp30;
            Commit(22, 7, 29, 13);
            Tool = PlanTool.Orbit;
        }

        public void ApplyPresetUp()
        {
            ResetWorld();
            Tool = PlanTool.Mine; MineMode = MineSub.Up30;
            Commit(17, 14, 11, 17);
            Tool = PlanTool.Dump; DumpMode = DumpSub.Steep45;
            Commit(22, 6, 28, 12);
            Tool = PlanTool.Orbit;
        }

        public void Step(float dt)
        {
            if (!Running) return;
            GetTotals(out _, out int dumpCount, out _, out _);
            bool anyDumping = false;
            foreach (var t in Trucks)
                if (t.State == "dumping" || t.State == "toDump") anyDumping = true;
            // 当倾倒区已完全填满且没有车辆正在倾倒/前往倾倒时立即正常停机，避免半载卡车空等死循环
            if (dumpCount == 0 && !anyDumping)
            {
                Running = false;
                GateMessage = "倾倒区已填满，请扩展倾倒区继续施工";
                return;
            }

            int sub = Mathf.Max(1, Mathf.CeilToInt(Speed));
            float subDt = (dt * Speed) / sub;
            for (int s = 0; s < sub; s++) StepOnce(subDt, dumpCount);

            bool idle = Excavator.State == "done";
            if (idle)
            {
                foreach (var t in Trucks)
                    if (t.Load >= 0.05f || t.State == "dumping" || t.State == "toDump") idle = false;
            }
            if (idle) Running = false;
        }

        void StepOnce(float subDt, int dumpCount)
        {
            int loadNode = SafeLoadNode();
            var ex = Excavator;
            if (ex.State == "moveToDig")
            {
                bool bad = ex.DumpStand < 0 || MineMask[ex.DumpId] == 0
                    || Terrain.Heights[ex.DumpId] - MineTargetH[ex.DumpId] <= 0.08f
                    || Terrain.NavPassable[ex.DumpStand] == 0;
                // DumpStand/DumpId reused as locked dig stand / cell while moving. HasDump marks lock.
                if (!ex.HasDump || bad)
                {
                    if (!TryLockDig(ex)) ex.State = "done";
                }
                if (ex.State != "done")
                {
                    if (dumpCount == 0) ex.State = "done";
                    else
                    {
                        var tp = CellPos(ex.DumpIx, ex.DumpIz);
                        float horiz = Horiz(tp, ex.Pos);
                        float vertDown = ex.Pos.y - Terrain.Heights[ex.DumpId];
                        float vertUp = Terrain.Heights[ex.DumpId] - ex.Pos.y;
                        if (horiz >= 1.5f && horiz <= ArmReach && vertDown <= ArmMaxDepth + 0.4f && vertUp <= ArmMaxHeight + 0.4f)
                        {
                            ex.Yaw = Mathf.Atan2(tp.x - ex.Pos.x, tp.z - ex.Pos.z);
                            ex.State = "digging"; ex.Timer = 0f;
                        }
                        else
                        {
                            var res = Follow(ex, ex.DumpStand, 8.5f, subDt);
                            if (ex.Path == null) ex.HasDump = false;
                            else if (!res.arrived) ex.Yaw = res.yaw;
                            else
                            {
                                float hd = Horiz(tp, ex.Pos);
                                float vd = ex.Pos.y - Terrain.Heights[ex.DumpId];
                                if (hd <= ArmReach + 0.4f && vd <= ArmMaxDepth + 0.4f)
                                {
                                    ex.Yaw = Mathf.Atan2(tp.x - ex.Pos.x, tp.z - ex.Pos.z);
                                    ex.State = "digging"; ex.Timer = 0f;
                                }
                                else ex.HasDump = false;
                            }
                        }
                    }
                }
            }
            else if (ex.State == "digging")
            {
                ex.Timer += subDt;
                ex.TailTip += (0f - ex.TailTip) * Mathf.Min(1f, subDt * 6f); // turret
                ex.BedTip = Mathf.Sin(ex.Timer * 4.5f) * 0.28f + 0.15f; // boom
                ex.SoilSlump = -Mathf.Sin(ex.Timer * 4.5f) * 0.35f; // stick
                if (ex.Timer >= 0.72f && ex.HasDump)
                {
                    float scooped = ExcavateScoop(ex.DumpIx, ex.DumpIz, ex.DumpId, MineTargetH[ex.DumpId], ExcavationConstants.ScoopVol);
                    if (scooped > 0.01f)
                    {
                        RebuildNav();
                        DugVol += scooped;
                        BucketVol = scooped;
                        ex.SoilFill = 1f;
                        ex.State = "waitTruck";
                    }
                    else ex.State = "moveToDig";
                }
            }
            else if (ex.State == "waitTruck")
            {
                ex.BedTip += (-0.28f - ex.BedTip) * Mathf.Min(1f, subDt * 6f);
                ex.SoilSlump += (0.12f - ex.SoilSlump) * Mathf.Min(1f, subDt * 6f);
                var tr = LoadingTruck;
                if (tr != null)
                {
                    float desired = Mathf.Atan2(tr.Pos.x - ex.Pos.x, tr.Pos.z - ex.Pos.z) - ex.Yaw;
                    ex.TailTip += Mathf.DeltaAngle(ex.TailTip * Mathf.Rad2Deg, desired * Mathf.Rad2Deg) * Mathf.Deg2Rad * Mathf.Min(1f, subDt * 6f);
                    if (tr.State == "loading" && Horiz(tr.Pos, ex.Pos) <= ArmReach + 1.2f)
                    { ex.State = "pouring"; ex.Timer = 0f; }
                }
            }
            else if (ex.State == "pouring")
            {
                var tr = LoadingTruck;
                if (tr == null) ex.State = "waitTruck";
                else
                {
                    float desired = Mathf.Atan2(tr.Pos.x - ex.Pos.x, tr.Pos.z - ex.Pos.z) - ex.Yaw;
                    float norm = Mathf.DeltaAngle(ex.TailTip * Mathf.Rad2Deg, desired * Mathf.Rad2Deg) * Mathf.Deg2Rad;
                    ex.TailTip += norm * Mathf.Min(1f, subDt * 10f);
                    float boomT = tr.IsMega ? -0.36f : -0.05f;
                    float stickT = tr.IsMega ? -0.35f : -0.10f;
                    ex.BedTip += (boomT - ex.BedTip) * Mathf.Min(1f, subDt * 8f);
                    ex.SoilSlump += (stickT - ex.SoilSlump) * Mathf.Min(1f, subDt * 8f);
                    if (Mathf.Abs(norm) < 0.25f) ex.Timer += subDt;
                    if (ex.Timer >= 0.42f)
                    {
                        float take = Mathf.Min(BucketVol, tr.Cap - tr.Load);
                        tr.Load += take; BucketVol -= take; tr.SoilFill = tr.Load / tr.Cap;
                        if (tr.Load >= tr.Cap - 0.15f || !HasAnyReachableDig())
                        {
                            if (FindNextDump(tr.Pos, out int ix, out int iz, out int id, out int mode))
                            {
                                tr.DumpIx = ix; tr.DumpIz = iz; tr.DumpId = id; tr.DumpMode = mode; tr.HasDump = true;
                                tr.DumpStand = ReachableDumpStand(ix, iz, tr.Pos);
                                tr.State = "toDump";
                                LoadingTruck = null;
                            }
                        }
                        if (BucketVol <= 0.05f) { BucketVol = 0f; ex.SoilFill = 0f; ex.State = "moveToDig"; }
                        else ex.State = "waitTruck";
                    }
                }
            }
            else if (ex.State == "done")
            {
                if (dumpCount > 0 && TryLockDig(ex)) ex.State = "moveToDig";
            }

            if (LoadingTruck == null && ex.State != "done")
            {
                while (Queue.Count > 0 && Queue[0].State != "toQueue") Queue.RemoveAt(0);
                if (Queue.Count > 0) { LoadingTruck = Queue[0]; Queue.RemoveAt(0); }
            }

            int vn = ExcavationConstants.Vn;
            foreach (var tr in Trucks)
            {
                if (tr.State == "toQueue")
                {
                    if (LoadingTruck == tr)
                    {
                        var res = Follow(tr, loadNode, tr.IsMega ? 11.5f : 14.5f, subDt);
                        tr.Yaw = res.yaw;
                        float d = Horiz(tr.Pos, ex.Pos);
                        if ((res.arrived && d <= ArmReach + 0.5f) || d <= 6.4f) tr.State = "loading";
                    }
                    else
                    {
                        if (!Queue.Contains(tr)) Queue.Add(tr);
                        int qi = Queue.IndexOf(tr);
                        int wn = Paths.FindNearestPassable((loadNode % vn) + 3 + qi * 2, (loadNode / vn) + 3, 10);
                        var res = Follow(tr, wn, tr.IsMega ? 10.5f : 12.5f, subDt);
                        if (!res.arrived) tr.Yaw = res.yaw;
                    }
                }
                else if (tr.State == "loading")
                {
                    tr.Pos.y = Terrain.SampleHeight(tr.Pos.x, tr.Pos.z);
                    float d = Horiz(tr.Pos, ex.Pos);
                    if (d > ArmReach + 0.8f && ex.State != "done") { LoadingTruck = tr; tr.State = "toQueue"; }
                    else if (ex.State == "done" && tr.Load > 0.05f && FindNextDump(tr.Pos, out int ix, out int iz, out int id, out int mode))
                    {
                        tr.DumpIx = ix; tr.DumpIz = iz; tr.DumpId = id; tr.DumpMode = mode; tr.HasDump = true;
                        tr.DumpStand = ReachableDumpStand(ix, iz, tr.Pos);
                        tr.State = "toDump";
                        if (LoadingTruck == tr) LoadingTruck = null;
                    }
                }
                else if (tr.State == "toDump")
                {
                    if (!tr.HasDump && !FindNextDump(tr.Pos, out tr.DumpIx, out tr.DumpIz, out tr.DumpId, out tr.DumpMode))
                    { tr.State = "return"; continue; }
                    tr.HasDump = true;
                    var res = Follow(tr, tr.DumpStand, 15f, subDt);
                    if (tr.Path == null)
                    {
                        tr.DumpStand = ReachableDumpStand(tr.DumpIx, tr.DumpIz, tr.Pos);
                        res = Follow(tr, tr.DumpStand, 15f, subDt);
                    }
                    tr.Yaw = res.yaw;
                    if (res.arrived)
                    {
                        var dp = CellPos(tr.DumpIx, tr.DumpIz);
                        if (Horiz(tr.Pos, dp) > 0.2f) tr.Yaw = Mathf.Atan2(tr.Pos.x - dp.x, tr.Pos.z - dp.z);
                        tr.State = "dumping"; tr.Timer = 0f;
                    }
                }
                else if (tr.State == "dumping")
                {
                    tr.Timer += subDt;
                    float tip = Mathf.Clamp01(tr.Timer / 0.68f);
                    tr.BedTip = -tip * 0.72f;
                    tr.TailTip = tip * 0.72f;
                    tr.SoilFill = (tr.Load / tr.Cap) * (1f - tip * 0.85f);
                    tr.SoilSlump = tip;
                    if (tr.Timer >= 0.68f)
                    {
                        Deposit(tr.Load, tr.DumpIx, tr.DumpIz, tr.DumpId);
                        RebuildNav();
                        DumpedVol += tr.Load;
                        tr.Load = 0f; tr.SoilFill = 0f; tr.SoilSlump = 0f; tr.Trips++;
                        tr.State = "return"; tr.HasDump = false;
                    }
                }
                else if (tr.State == "return")
                {
                    tr.BedTip = Mathf.Min(0f, tr.BedTip + subDt * 2.2f);
                    tr.TailTip = -tr.BedTip;
                    int mid = Paths.FindNearestPassable((loadNode % vn) + 3, (loadNode / vn) + 2, 10);
                    var res = Follow(tr, mid, 16f, subDt);
                    tr.Yaw = res.yaw;
                    if (res.arrived) { tr.State = "toQueue"; if (!Queue.Contains(tr)) Queue.Add(tr); }
                }
            }
        }

        bool TryLockDig(FleetUnit ex)
        {
            if (!NextDig(out int ix, out int iz, out int id, out int stand))
            {
                ex.HasDump = false;
                return false;
            }
            ex.DumpIx = ix; ex.DumpIz = iz; ex.DumpId = id; ex.DumpStand = stand; ex.HasDump = true;
            return true;
        }

        bool HasAnyReachableDig() => NextDig(out _, out _, out _, out _);

        bool NextDig(out int ix, out int iz, out int id, out int stand)
        {
            ix = iz = id = 0; stand = -1;
            var cands = new List<(int ix, int iz, int id, int stand, float score)>();
            int gn = ExcavationConstants.GridN;
            for (int z = 1; z < gn; z++)
            for (int x = 1; x < gn; x++)
            {
                int cid = ExcavationConstants.VIdx(x, z);
                if (MineMask[cid] == 0) continue;
                float cur = Terrain.Heights[cid];
                if (cur - MineTargetH[cid] <= 0.08f) continue;
                int st = ReachableDigStand(x, z, cur);
                if (st < 0) continue;
                var wp = CellPos(x, z);
                float dist = Horiz(wp, Excavator.Pos);
                float score = -cur * 8f + dist * 0.65f;
                cands.Add((x, z, cid, st, score));
            }
            if (cands.Count == 0) return false;
            cands.Sort((a, b) => a.score.CompareTo(b.score));
            int start = WorldNode(Excavator.Pos);
            int limit = Mathf.Min(6, cands.Count);
            for (int i = 0; i < limit; i++)
            {
                if (Paths.FindPath(start, cands[i].stand) != null)
                {
                    ix = cands[i].ix; iz = cands[i].iz; id = cands[i].id; stand = cands[i].stand;
                    return true;
                }
            }
            ix = cands[0].ix; iz = cands[0].iz; id = cands[0].id; stand = cands[0].stand;
            return true;
        }

        int ReachableDigStand(int tx, int tz, float cellH)
        {
            int best = -1; float bestScore = 1e9f;
            var cell = CellPos(tx, tz);
            int gn = ExcavationConstants.GridN;
            for (int dz = -2; dz <= 2; dz++)
            for (int dx = -2; dx <= 2; dx++)
            {
                if (dx == 0 && dz == 0) continue;
                int sx = tx + dx, sz = tz + dz;
                if (sx < 1 || sx >= gn || sz < 1 || sz >= gn) continue;
                int sid = ExcavationConstants.VIdx(sx, sz);
                if (Terrain.NavPassable[sid] == 0) continue;
                var sp = CellPos(sx, sz);
                float horiz = Horiz(sp, cell);
                if (horiz > ArmReach) continue;
                float standH = Terrain.Heights[sid];
                if (standH - cellH > ArmMaxDepth + 0.4f) continue;
                if (cellH - standH > ArmMaxHeight + 0.4f) continue;
                float dExc = Horiz(sp, Excavator.Pos);
                float sc = dExc + Mathf.Abs(horiz - 5.2f) * 1.2f;
                if (sc < bestScore) { bestScore = sc; best = sid; }
            }
            return best;
        }

        int ReachableDumpStand(int gx, int gz, Vector3 from)
        {
            int start = WorldNode(from);
            var cands = new List<(int nid, float score)>();
            int gn = ExcavationConstants.GridN;
            for (int r = 0; r <= 12; r++)
            {
                for (int dz = -r; dz <= r; dz++)
                for (int dx = -r; dx <= r; dx++)
                {
                    if (r > 0 && Mathf.Abs(dx) != r && Mathf.Abs(dz) != r) continue;
                    int nx = gx + dx, nz = gz + dz;
                    if (nx < 1 || nx >= gn || nz < 1 || nz >= gn) continue;
                    int nid = ExcavationConstants.VIdx(nx, nz);
                    if (Terrain.NavPassable[nid] == 0) continue;
                    float dGoal = Mathf.Sqrt(dx * dx + dz * dz);
                    var p = CellPos(nx, nz);
                    float dTruck = Horiz(p, from);
                    cands.Add((nid, dGoal * 4f + dTruck * 0.15f));
                }
                if (cands.Count >= 12) break;
            }
            cands.Sort((a, b) => a.score.CompareTo(b.score));
            int lim = Mathf.Min(12, cands.Count);
            for (int i = 0; i < lim; i++)
                if (Paths.FindPath(start, cands[i].nid) != null) return cands[i].nid;
            return Paths.FindNearestPassable(gx, gz, 14);
        }

        bool FindNextDump(Vector3 from, out int ix, out int iz, out int id, out int mode)
        {
            ix = iz = id = mode = 0;
            float best = 1e9f; bool any = false;
            int gn = ExcavationConstants.GridN;
            for (int z = 1; z < gn; z++)
            for (int x = 1; x < gn; x++)
            {
                int cid = ExcavationConstants.VIdx(x, z);
                int m = DumpMask[cid];
                if (m == 0 || DumpTargetH[cid] - Terrain.Heights[cid] <= 0.06f) continue;
                bool adj = Terrain.NavPassable[ExcavationConstants.VIdx(x - 1, z)] != 0
                    || Terrain.NavPassable[ExcavationConstants.VIdx(x + 1, z)] != 0
                    || Terrain.NavPassable[ExcavationConstants.VIdx(x, z - 1)] != 0
                    || Terrain.NavPassable[ExcavationConstants.VIdx(x, z + 1)] != 0;
                float dist = Horiz(CellPos(x, z), from);
                float score = (adj ? 0f : 60f) + dist * 0.35f + (m == 1 ? 0f : Terrain.Heights[cid] * 2.5f);
                if (score < best) { best = score; ix = x; iz = z; id = cid; mode = m; any = true; }
            }
            return any;
        }

        float ExcavateScoop(int ix, int iz, int id, float targetH, float maxVol)
        {
            float budget = maxVol, harvested = 0f;
            float area = ExcavationConstants.Cell * ExcavationConstants.Cell;
            float maxDiff = targetH < -0.2f ? ExcavationConstants.Cell * 0.94f : ExcavationConstants.Cell * Tan60;
            int gn = ExcavationConstants.GridN;
            int[] dxs = { 1, -1, 0, 0 };
            int[] dzs = { 0, 0, 1, -1 };
            for (int k = 0; k < 4; k++)
            {
                if (budget <= 0.05f) break;
                int nx = ix + dxs[k], nz = iz + dzs[k];
                if (nx < 1 || nx >= gn || nz < 1 || nz >= gn) continue;
                int nid = ExcavationConstants.VIdx(nx, nz);
                if (DumpMask[nid] != 0) continue;
                float excess = (Terrain.Heights[nid] - Terrain.Heights[id]) - maxDiff;
                if (excess > 0.05f)
                {
                    float takeH = Mathf.Min(excess, budget / area);
                    Terrain.Heights[nid] -= takeH;
                    Terrain.ExposedSoil[nid] = 1f;
                    harvested += takeH * area; budget -= takeH * area;
                }
            }
            if (budget > 0.05f)
            {
                float rem = Terrain.Heights[id] - targetH;
                if (rem > 0.02f)
                {
                    float takeH = Mathf.Min(rem, budget / area);
                    Terrain.Heights[id] -= takeH;
                    Terrain.ExposedSoil[id] = 1f;
                    harvested += takeH * area;
                }
            }
            return harvested;
        }

        void Deposit(float vol, int ix, int iz, int id)
        {
            int mode = DumpMask[id] == 0 ? 1 : DumpMask[id];
            float area = ExcavationConstants.Cell * ExcavationConstants.Cell;
            if (mode == 1)
            {
                float rem = vol;
                int n = DumpMask.Length;
                var visited = new byte[n];
                var queue = new Queue<int>();
                queue.Enqueue(id); visited[id] = 1;
                int gn = ExcavationConstants.GridN;
                int vn = ExcavationConstants.Vn;
                while (queue.Count > 0 && rem > 0.01f)
                {
                    int cur = queue.Dequeue();
                    if (DumpMask[cur] == 1 && Terrain.Heights[cur] < DumpTargetH[cur] - 0.005f)
                    {
                        float cap = (DumpTargetH[cur] - Terrain.Heights[cur]) * area;
                        float take = Mathf.Min(rem, cap);
                        Terrain.Heights[cur] += take / area;
                        Terrain.ExposedSoil[cur] = 1f;
                        rem -= take;
                    }
                    int cx = cur % vn, cz = cur / vn;
                    for (int k = 0; k < 4; k++)
                    {
                        int nx = cx + (k == 0 ? 1 : k == 1 ? -1 : 0);
                        int nz = cz + (k == 2 ? 1 : k == 3 ? -1 : 0);
                        if (nx < 1 || nx >= gn || nz < 1 || nz >= gn) continue;
                        int nid = ExcavationConstants.VIdx(nx, nz);
                        if (visited[nid] == 0 && DumpMask[nid] == 1) { visited[nid] = 1; queue.Enqueue(nid); }
                    }
                }
                if (rem > 0.01f)
                {
                    for (int i = 0; i < n && rem > 0.01f; i++)
                    {
                        if (DumpMask[i] != 0 && Terrain.Heights[i] < DumpTargetH[i] - 0.005f)
                        {
                            float take = Mathf.Min(rem, (DumpTargetH[i] - Terrain.Heights[i]) * area);
                            Terrain.Heights[i] += take / area;
                            Terrain.ExposedSoil[i] = 1f;
                            rem -= take;
                        }
                    }
                }
                return;
            }

            float left = vol;
            float room = Mathf.Max(0f, (DumpTargetH[id] - Terrain.Heights[id]) * area);
            float direct = Mathf.Min(left, Mathf.Max(room, vol * 0.55f));
            Terrain.Heights[id] += direct / area;
            Terrain.ExposedSoil[id] = 1f;
            left -= direct;
            int gn2 = ExcavationConstants.GridN;
            if (left > 0.01f)
            {
                int[] dxs = { 1, -1, 0, 0 }, dzs = { 0, 0, 1, -1 };
                for (int k = 0; k < 4 && left > 0.01f; k++)
                {
                    int nx = ix + dxs[k], nz = iz + dzs[k];
                    if (nx < 1 || nx >= gn2 || nz < 1 || nz >= gn2) continue;
                    int nid = ExcavationConstants.VIdx(nx, nz);
                    if (DumpMask[nid] == 0) continue;
                    float nr = Mathf.Max(0f, (DumpTargetH[nid] - Terrain.Heights[nid]) * area);
                    float take = Mathf.Min(left, nr > 0.05f ? nr : left);
                    Terrain.Heights[nid] += take / area;
                    Terrain.ExposedSoil[nid] = 1f;
                    left -= take;
                }
                if (left > 0.01f) Terrain.Heights[id] += left / area;
            }
            float repose = mode == 2 ? ExcavationConstants.Cell * Tan30 : ExcavationConstants.Cell * Tan45;
            for (int iter = 0; iter < 5; iter++)
            for (int z = 1; z < gn2; z++)
            for (int x = 1; x < gn2; x++)
            {
                int cid = ExcavationConstants.VIdx(x, z);
                if (DumpMask[cid] < 2) continue;
                int[] dxs = { 1, -1, 0, 0 }, dzs = { 0, 0, 1, -1 };
                for (int k = 0; k < 4; k++)
                {
                    int nx = x + dxs[k], nz = z + dzs[k];
                    if (nx < 1 || nx >= gn2 || nz < 1 || nz >= gn2) continue;
                    int nid = ExcavationConstants.VIdx(nx, nz);
                    if (DumpMask[nid] < 2) continue;
                    float excess = (Terrain.Heights[cid] - Terrain.Heights[nid]) - repose;
                    if (excess > 0.04f)
                    {
                        float trn = excess * 0.45f;
                        Terrain.Heights[cid] -= trn;
                        Terrain.Heights[nid] += trn;
                        Terrain.ExposedSoil[nid] = 1f;
                    }
                }
            }
        }

        struct FollowRes { public bool arrived; public float yaw; }

        FollowRes Follow(FleetUnit unit, int goal, float spd, float dt)
        {
            if (goal < 0) return new FollowRes { arrived = false, yaw = unit.Yaw };
            if (unit.Path == null || unit.Goal != goal)
            {
                unit.Path = Paths.FindPath(WorldNode(unit.Pos), goal);
                unit.Goal = goal; unit.Step = 0;
                if (unit.Path == null) return new FollowRes { arrived = false, yaw = unit.Yaw };
            }
            var p = unit.Path;
            int checkTo = Mathf.Min(unit.Step + 5, p.Nodes.Count);
            for (int i = unit.Step; i < checkTo; i++)
            {
                int node = p.Nodes[i];
                if (Terrain.NavPassable[node] == 0 || Terrain.NavVersion[node] != p.Versions[i])
                {
                    ReplanCount++;
                    unit.Path = Paths.FindPath(WorldNode(unit.Pos), goal);
                    unit.Step = 0;
                    if (unit.Path == null) return new FollowRes { arrived = false, yaw = unit.Yaw };
                    p = unit.Path;
                    break;
                }
            }
            if (unit.Step >= p.Nodes.Count - 1)
            {
                // 寻路认为已经站在目标格，但车身可能还在格子边缘。不拉到格心的话，
                // 臂长用的是格心距离，车会停在够不到的位置并反复解锁同一落脚点。
                int end = p.Nodes[p.Nodes.Count - 1];
                int evn = ExcavationConstants.Vn;
                float ex = ExcavationConstants.GridToWorldX(end % evn);
                float ez = ExcavationConstants.GridToWorldZ(end / evn);
                unit.Pos.x = ex;
                unit.Pos.z = ez;
                unit.Pos.y = Terrain.SampleHeight(ex, ez);
                return new FollowRes { arrived = true, yaw = unit.Yaw };
            }
            int next = p.Nodes[Mathf.Min(unit.Step + 1, p.Nodes.Count - 1)];
            int vn = ExcavationConstants.Vn;
            float tx = ExcavationConstants.GridToWorldX(next % vn);
            float tz = ExcavationConstants.GridToWorldZ(next / vn);
            float dx = tx - unit.Pos.x, dz = tz - unit.Pos.z;
            float dist = Mathf.Sqrt(dx * dx + dz * dz);
            float step = spd * dt;
            if (dist <= step + 0.18f)
            {
                unit.Pos.x = tx; unit.Pos.z = tz;
                unit.Pos.y = Terrain.SampleHeight(tx, tz);
                unit.Step++;
                return new FollowRes { arrived = unit.Step >= p.Nodes.Count - 1, yaw = Mathf.Atan2(dx, dz) };
            }
            unit.Pos.x += dx / dist * step;
            unit.Pos.z += dz / dist * step;
            unit.Pos.y = Terrain.SampleHeight(unit.Pos.x, unit.Pos.z);
            return new FollowRes { arrived = false, yaw = Mathf.Atan2(dx, dz) };
        }

        int SafeLoadNode()
        {
            int ex = Mathf.RoundToInt(ExcavationConstants.WorldToGridF(Excavator.Pos.x));
            int ez = Mathf.RoundToInt(ExcavationConstants.WorldToGridF(Excavator.Pos.z));
            int best = -1; float bestD = 1e9f;
            int[] ox = { 2, 1, 1, 0, 0, -1, -1, -2, 2, 2 };
            int[] oz = { 0, 1, -1, 2, -2, 1, -1, 0, 1, -1 };
            int gn = ExcavationConstants.GridN;
            for (int i = 0; i < ox.Length; i++)
            {
                int cx = ex + ox[i], cz = ez + oz[i];
                if (cx < 1 || cx >= gn || cz < 1 || cz >= gn) continue;
                int nid = ExcavationConstants.VIdx(cx, cz);
                if (Terrain.NavPassable[nid] == 0) continue;
                var p = CellPos(cx, cz);
                float d = Horiz(p, Excavator.Pos);
                if (d >= 5.2f && d <= ArmReach && d < bestD) { bestD = d; best = nid; }
            }
            return best >= 0 ? best : Paths.FindNearestPassable(ex + 2, ez, 10);
        }

        int WorldNode(Vector3 p)
        {
            int gn = ExcavationConstants.GridN;
            int ix = Mathf.Clamp(Mathf.RoundToInt(ExcavationConstants.WorldToGridF(p.x)), 1, gn - 1);
            int iz = Mathf.Clamp(Mathf.RoundToInt(ExcavationConstants.WorldToGridF(p.z)), 1, gn - 1);
            return ExcavationConstants.VIdx(ix, iz);
        }

        static float Horiz(Vector3 a, Vector3 b)
        {
            float dx = a.x - b.x, dz = a.z - b.z;
            return Mathf.Sqrt(dx * dx + dz * dz);
        }

        public float HeldVolume()
        {
            float v = BucketVol;
            foreach (var t in Trucks) v += t.Load;
            return v;
        }
    }
}
