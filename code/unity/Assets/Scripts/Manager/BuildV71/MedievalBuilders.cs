// BuildV7.1 · 空心石墙 / 半木构 / 双坡叠瓦 / 四坡空心顶 / 烟囱 / 楼梯（对照 JS pack）
using System.Collections.Generic;
using UnityEngine;
using BuildV7;

namespace BuildV71
{
    public struct WallOpening
    {
        public float u, y0, w, h;
        public string kind; // window | door | arch
        public WallOpening(float u, float y0, float w, float h, string kind)
        { this.u = u; this.y0 = y0; this.w = w; this.h = h; this.kind = kind; }
    }

    public class MedievalBuilders
    {
        readonly ConstructableBuildingBase _host;
        readonly Transform _root;
        static readonly string[] StoneKeys = { "stoneA", "stoneB", "stoneC" };

        public MedievalBuilders(ConstructableBuildingBase host)
        {
            _host = host;
            _root = host.Root.transform;
        }

        Material Mat(string k) => BuildV7Palette.Get(k);
        Material Stone(int i) => Mat(StoneKeys[i % StoneKeys.Length]);

        GameObject Box(string name, Vector3 pos, Vector3 size, Material mat, Quaternion? rot = null)
        {
            return BuildV7Primitives.Box(name, _root, pos, size, mat, rot);
        }

        public static List<Vector2> SubtractIntervals(float segA, float segB, List<Vector2> holes)
        {
            var res = new List<Vector2> { new Vector2(segA, segB) };
            if (holes == null) return res;
            for (int h = 0; h < holes.Count; h++)
            {
                float ha = holes[h].x, hb = holes[h].y;
                var next = new List<Vector2>();
                for (int i = 0; i < res.Count; i++)
                {
                    float a = res[i].x, b = res[i].y;
                    if (hb <= a + 0.02f || ha >= b - 0.02f) next.Add(new Vector2(a, b));
                    else
                    {
                        if (ha > a + 0.04f) next.Add(new Vector2(a, ha));
                        if (hb < b - 0.04f) next.Add(new Vector2(hb, b));
                    }
                }
                res = next;
            }
            return res;
        }

        struct WallFace
        {
            public string key;
            public Vector3 origin, dir, normal;
            public float len;
        }

        WallFace[] MakeWalls(float cx, float cz, float w, float d, float wallT)
        {
            float hw = w * 0.5f, hd = d * 0.5f;
            return new[]
            {
                new WallFace { key="front", origin=new Vector3(cx,0,cz+hd-wallT*0.5f), dir=Vector3.right, normal=Vector3.forward, len=w },
                new WallFace { key="back",  origin=new Vector3(cx,0,cz-hd+wallT*0.5f), dir=Vector3.left,  normal=Vector3.back,    len=w },
                new WallFace { key="left",  origin=new Vector3(cx-hw+wallT*0.5f,0,cz), dir=Vector3.forward, normal=Vector3.left,  len=d-wallT*2 },
                new WallFace { key="right", origin=new Vector3(cx+hw-wallT*0.5f,0,cz), dir=Vector3.back,    normal=Vector3.right, len=d-wallT*2 },
            };
        }

        List<WallOpening> Spec(Dictionary<string, List<WallOpening>> wallSpec, string key)
        {
            if (wallSpec != null && wallSpec.TryGetValue(key, out var list)) return list;
            return new List<WallOpening>();
        }

        public void HollowStoneStory(float cx, float cz, float w, float d, float h, float yBase,
            Dictionary<string, List<WallOpening>> wallSpec, float startPct, float endPct)
        {
            const float wallT = 0.34f;
            float y0 = yBase;
            var floor = Box("StoneFloor", new Vector3(cx, y0 + 0.05f, cz),
                new Vector3(w - wallT, 0.1f, d - wallT), Mat("floorWood"));
            _host.Reg(floor, startPct, startPct + 3f);

            var walls = MakeWalls(cx, cz, w, d, wallT);
            int courses = Mathf.Max(1, Mathf.RoundToInt(h / 0.44f));
            float courseH = h / courses;
            const float blockLen = 0.92f;

            for (int r = 0; r < courses; r++)
            {
                float yLow = r * courseH, yHigh = (r + 1) * courseH;
                float rowStart = startPct + 2f + (r / (float)courses) * (endPct - startPct - 6f);
                float rowSpan = (endPct - startPct - 4f) / courses;
                float stagger = (r % 2) * (blockLen * 0.48f);
                int bIdx = 0;

                for (int wi = 0; wi < walls.Length; wi++)
                {
                    var wl = walls[wi];
                    var ops = Spec(wallSpec, wl.key);
                    var holes = new List<Vector2>();
                    for (int o = 0; o < ops.Count; o++)
                    {
                        var op = ops[o];
                        if (op.kind == "arch" || (yHigh > op.y0 + 0.02f && yLow < op.y0 + op.h - 0.02f))
                            holes.Add(new Vector2(op.u - op.w * 0.5f, op.u + op.w * 0.5f));
                    }
                    var segs = SubtractIntervals(-wl.len * 0.5f, wl.len * 0.5f, holes);
                    float rotY = Mathf.Atan2(wl.normal.x, wl.normal.z) * Mathf.Rad2Deg;

                    for (int s = 0; s < segs.Count; s++)
                    {
                        float cur = segs[s].x, sb = segs[s].y;
                        while (cur < sb - 0.04f)
                        {
                            float nxt = Mathf.Min(sb, cur + blockLen - (Mathf.Abs(cur - segs[s].x) < 0.01f ? stagger * 0.5f : 0f));
                            if (sb - nxt < 0.22f) nxt = sb;
                            float bl = nxt - cur;
                            float uMid = (cur + nxt) * 0.5f;
                            Vector3 pos = wl.origin + wl.dir * uMid;
                            pos.y = y0 + yLow + courseH * 0.5f;
                            var stone = Box("Stone", pos, new Vector3(bl - 0.025f, courseH - 0.02f, wallT),
                                Stone(r * 5 + bIdx), Quaternion.Euler(0f, rotY, 0f));
                            float bDelay = ((bIdx % 6) / 6f) * rowSpan * 0.65f;
                            _host.Reg(stone, rowStart + bDelay, Mathf.Min(endPct, rowStart + bDelay + rowSpan * 0.75f));
                            cur = nxt; bIdx++;
                        }
                    }
                }
            }

            for (int wi = 0; wi < walls.Length; wi++)
            {
                var ops = Spec(wallSpec, walls[wi].key);
                if (ops.Count > 0) InstallOpenings(walls[wi], y0, wallT, ops, Mathf.Max(50f, endPct));
            }
        }

        public void HollowTimberStory(float cx, float cz, float w, float d, float h, float yBase,
            Dictionary<string, List<WallOpening>> wallSpec, float fStart, float fEnd, float wStart, float wEnd)
        {
            const float wallT = 0.22f, beamT = 0.16f;
            float y0 = yBase;
            var floor = Box("TimberFloor", new Vector3(cx, y0 + 0.05f, cz),
                new Vector3(w - 0.16f, 0.1f, d - 0.16f), Mat("floorWood"));
            _host.Reg(floor, fStart, fStart + 3f);

            var walls = MakeWalls(cx, cz, w, d, wallT);
            int pIdx = 0;
            for (int wi = 0; wi < walls.Length; wi++)
            {
                var wl = walls[wi];
                float rotY = Mathf.Atan2(wl.normal.x, wl.normal.z) * Mathf.Rad2Deg;
                var ops = Spec(wallSpec, wl.key);

                var topBeam = Box("TopBeam", new Vector3(wl.origin.x, y0 + h - beamT * 0.5f, wl.origin.z),
                    new Vector3(wl.len + 0.06f, beamT, beamT), Mat("timber"), Quaternion.Euler(0f, rotY, 0f));
                _host.Reg(topBeam, fStart + 10f, fEnd - 2f);

                var doorHoles = new List<Vector2>();
                for (int o = 0; o < ops.Count; o++)
                    if (ops[o].kind == "door" || ops[o].kind == "arch")
                        doorHoles.Add(new Vector2(ops[o].u - ops[o].w * 0.5f, ops[o].u + ops[o].w * 0.5f));
                foreach (var seg in SubtractIntervals(-wl.len * 0.5f, wl.len * 0.5f, doorHoles))
                {
                    Vector3 p = wl.origin + wl.dir * ((seg.x + seg.y) * 0.5f);
                    p.y = y0 + beamT * 0.5f;
                    var bot = Box("BotBeam", p, new Vector3(seg.y - seg.x, beamT, beamT), Mat("timber"), Quaternion.Euler(0f, rotY, 0f));
                    _host.Reg(bot, fStart + 1f, fStart + 6f);
                }

                int nStuds = Mathf.Max(2, Mathf.RoundToInt(wl.len / 1.4f));
                for (int i = 0; i <= nStuds; i++)
                {
                    float u = -wl.len * 0.5f + (wl.len * i) / nStuds;
                    bool hit = false;
                    for (int o = 0; o < ops.Count; o++)
                        if (u > ops[o].u - ops[o].w * 0.46f && u < ops[o].u + ops[o].w * 0.46f) { hit = true; break; }
                    if (hit) continue;
                    Vector3 pos = wl.origin + wl.dir * u;
                    pos.y = y0 + h * 0.5f;
                    var post = Box("Stud", pos, new Vector3(beamT, h, beamT), Mat("timber"), Quaternion.Euler(0f, rotY, 0f));
                    float st = fStart + 3f + ((pIdx % 8) / 8f) * (fEnd - fStart - 8f);
                    _host.Reg(post, st, st + 5f);
                    pIdx++;
                }
            }

            for (int wi = 0; wi < walls.Length; wi++)
            {
                var wl = walls[wi];
                float rotY = Mathf.Atan2(wl.normal.x, wl.normal.z) * Mathf.Rad2Deg;
                var ops = Spec(wallSpec, wl.key);
                var yCuts = new SortedSet<float> { 0.08f, h - 0.08f };
                for (int o = 0; o < ops.Count; o++)
                {
                    yCuts.Add(Mathf.Clamp(ops[o].y0, 0.08f, h - 0.08f));
                    yCuts.Add(Mathf.Clamp(ops[o].y0 + ops[o].h, 0.08f, h - 0.08f));
                }
                var cuts = new List<float>(yCuts);
                int segCounter = 0;
                for (int bi = 0; bi < cuts.Count - 1; bi++)
                {
                    float yA = cuts[bi], yB = cuts[bi + 1];
                    if (yB - yA <= 0.04f) continue;
                    var holes = new List<Vector2>();
                    for (int o = 0; o < ops.Count; o++)
                    {
                        var op = ops[o];
                        if (yB > op.y0 + 0.02f && yA < op.y0 + op.h - 0.02f)
                            holes.Add(new Vector2(op.u - op.w * 0.5f, op.u + op.w * 0.5f));
                    }
                    foreach (var seg in SubtractIntervals(-wl.len * 0.5f, wl.len * 0.5f, holes))
                    {
                        Vector3 p = wl.origin + wl.dir * ((seg.x + seg.y) * 0.5f);
                        p.y = y0 + (yA + yB) * 0.5f;
                        var panel = Box("Plaster", p, new Vector3(seg.y - seg.x, yB - yA, wallT * 0.72f),
                            Mat("plaster"), Quaternion.Euler(0f, rotY, 0f));
                        float st = wStart + (bi / (float)Mathf.Max(1, cuts.Count - 1)) * (wEnd - wStart - 6f) + (segCounter % 4) * 0.8f;
                        _host.Reg(panel, st, st + 5f);
                        segCounter++;
                    }
                }
                if (ops.Count > 0) InstallOpenings(wl, y0, wallT, ops, wStart + 6f);
            }
        }

        void InstallOpenings(WallFace wl, float yBase, float wallT, List<WallOpening> openings, float startPct)
        {
            float wallRotY = Mathf.Atan2(wl.normal.x, wl.normal.z) * Mathf.Rad2Deg;
            for (int i = 0; i < openings.Count; i++)
            {
                var op = openings[i];
                if (op.kind == "arch") continue; // 拱门只开洞不装门叶
                Vector3 center = wl.origin + wl.dir * op.u;
                if (op.kind == "window")
                {
                    var wg = new GameObject("Window");
                    wg.transform.SetParent(_root, false);
                    wg.transform.localPosition = new Vector3(center.x, yBase + op.y0 + op.h * 0.5f, center.z);
                    wg.transform.localRotation = Quaternion.Euler(0f, wallRotY, 0f);
                    BuildV7Primitives.Box("Sill", wg.transform, new Vector3(0f, -op.h * 0.5f, 0f),
                        new Vector3(op.w + 0.16f, 0.1f, wallT + 0.12f), Mat("timber"));
                    BuildV7Primitives.Box("Head", wg.transform, new Vector3(0f, op.h * 0.5f, 0f),
                        new Vector3(op.w + 0.14f, 0.1f, wallT + 0.08f), Mat("timber"));
                    BuildV7Primitives.Box("JambL", wg.transform, new Vector3(-op.w * 0.5f, 0f, 0f),
                        new Vector3(0.09f, op.h, wallT + 0.06f), Mat("timber"));
                    BuildV7Primitives.Box("JambR", wg.transform, new Vector3(op.w * 0.5f, 0f, 0f),
                        new Vector3(0.09f, op.h, wallT + 0.06f), Mat("timber"));
                    BuildV7Primitives.Box("Mullion", wg.transform, Vector3.zero, new Vector3(0.06f, op.h, 0.08f), Mat("timber"));
                    BuildV7Primitives.Box("Transom", wg.transform, Vector3.zero, new Vector3(op.w, 0.06f, 0.08f), Mat("timber"));
                    BuildV7Primitives.Box("Glass", wg.transform, Vector3.zero, new Vector3(op.w - 0.08f, op.h - 0.08f, 0.04f), Mat("glassPane"));
                    _host.Reg(wg, startPct, startPct + 6f);
                }
                else if (op.kind == "door")
                {
                    var fg = new GameObject("DoorFrame");
                    fg.transform.SetParent(_root, false);
                    fg.transform.localPosition = new Vector3(center.x, yBase + op.y0, center.z);
                    fg.transform.localRotation = Quaternion.Euler(0f, wallRotY, 0f);
                    BuildV7Primitives.Box("JambL", fg.transform, new Vector3(-op.w * 0.5f, op.h * 0.5f, 0f),
                        new Vector3(0.13f, op.h, wallT + 0.08f), Mat("timber"));
                    BuildV7Primitives.Box("JambR", fg.transform, new Vector3(op.w * 0.5f, op.h * 0.5f, 0f),
                        new Vector3(0.13f, op.h, wallT + 0.08f), Mat("timber"));
                    BuildV7Primitives.Box("Lintel", fg.transform, new Vector3(0f, op.h + 0.05f, 0f),
                        new Vector3(op.w + 0.24f, 0.15f, wallT + 0.1f), Mat("timber"));
                    _host.Reg(fg, startPct, startPct + 5f);

                    var pivotHolder = new GameObject("DoorPivotHolder");
                    pivotHolder.transform.SetParent(_root, false);
                    pivotHolder.transform.localPosition = new Vector3(center.x, yBase + op.y0 + 0.04f, center.z);
                    pivotHolder.transform.localRotation = Quaternion.Euler(0f, wallRotY, 0f);
                    var doorPivot = new GameObject("DoorPivot");
                    doorPivot.transform.SetParent(pivotHolder.transform, false);
                    doorPivot.transform.localPosition = new Vector3(-op.w * 0.5f + 0.05f, 0f, wallT * 0.45f);
                    float dw = op.w - 0.1f, dh = op.h - 0.06f;
                    BuildV7Primitives.Box("Leaf", doorPivot.transform, new Vector3(dw * 0.5f, dh * 0.5f, 0f),
                        new Vector3(dw, dh, 0.09f), Mat("doorWood"));
                    BuildV7Primitives.Box("Bar1", doorPivot.transform, new Vector3(dw * 0.5f, 0.35f, 0.01f),
                        new Vector3(dw - 0.12f, 0.11f, 0.12f), Mat("timber"));
                    BuildV7Primitives.Box("Bar2", doorPivot.transform, new Vector3(dw * 0.5f, dh - 0.38f, 0.01f),
                        new Vector3(dw - 0.12f, 0.11f, 0.12f), Mat("timber"));
                    var hinge = doorPivot.AddComponent<HingedDoorController>();
                    _host.doors.Add(hinge);
                    var part = _host.Reg(pivotHolder, startPct + 3f, startPct + 8f, true);
                    part.dynamic = true;
                }
            }
        }

        public void LayeredGableRoof(float cx, float cz, float w, float d, float roofH, float yBase,
            float rotYRad, string roofStyle, bool withFinials, float startPct, float endPct)
        {
            var root = new GameObject("GableRoof");
            root.transform.SetParent(_root, false);
            root.transform.localPosition = new Vector3(cx, yBase, cz);
            root.transform.localRotation = Quaternion.Euler(0f, rotYRad * Mathf.Rad2Deg, 0f);

            float hw = w * 0.5f, hd = d * 0.5f;
            // 山墙三角：底边贴墙顶 y=0，高度/宽度略收缩，藏在屋面垫板下不穿瓦
            float gableW = w - 0.08f;
            float gableH = Mathf.Max(0.4f, roofH - 0.06f);
            for (int i = 0; i < 2; i++)
            {
                float sz = i == 0 ? -hd + 0.06f : hd - 0.2f;
                var gb = TriPrism("Gable", root.transform, new Vector3(0f, 0f, sz),
                    gableW, 0.14f, gableH, Mat("plaster"));
                RegLocal(gb, startPct - 4f, startPct + 2f);
            }

            float eaveX = hw + 0.5f, eaveDrop = 0.32f;
            float slopeDy = roofH + eaveDrop;
            float slopeLen = Mathf.Sqrt(eaveX * eaveX + slopeDy * slopeDy);
            float slopeAng = Mathf.Atan2(slopeDy, eaveX);
            float roofDepth = d + 0.78f;

            for (int side = -1; side <= 1; side += 2)
            {
                var sub = BuildV7Primitives.Box("Underlay", root.transform,
                    new Vector3(side * eaveX * 0.5f, roofH - slopeDy * 0.5f + 0.04f, 0f),
                    new Vector3(slopeLen, 0.08f, roofDepth - 0.08f), Mat("underlay"),
                    Quaternion.Euler(0f, 0f, -side * slopeAng * Mathf.Rad2Deg));
                RegLocal(sub, startPct, startPct + 4f);
            }

            if (roofStyle == "thatch")
            {
                for (int side = -1; side <= 1; side += 2)
                {
                    var lower = BuildV7Primitives.Box("ThatchL", root.transform,
                        new Vector3(side * eaveX * 0.68f, roofH - slopeDy * 0.68f + 0.18f, 0f),
                        new Vector3(slopeLen * 0.58f, 0.28f, roofDepth), Mat("thatch"),
                        Quaternion.Euler(0f, 0f, -side * slopeAng * Mathf.Rad2Deg));
                    RegLocal(lower, startPct + 4f, startPct + 11f);
                    var upper = BuildV7Primitives.Box("ThatchU", root.transform,
                        new Vector3(side * eaveX * 0.30f, roofH - slopeDy * 0.30f + 0.28f, 0f),
                        new Vector3(slopeLen * 0.58f, 0.3f, roofDepth + 0.08f), Mat("thatch"),
                        Quaternion.Euler(0f, 0f, -side * slopeAng * Mathf.Rad2Deg));
                    RegLocal(upper, startPct + 10f, endPct - 2f);
                }
            }
            else
            {
                const int rows = 5;
                float tileLen = (slopeLen / rows) * 1.18f;
                int tilesPerRow = Mathf.Max(5, Mathf.RoundToInt(roofDepth / 0.95f));
                float tileZ = roofDepth / tilesPerRow;
                for (int r = 0; r < rows; r++)
                {
                    float frac = 1f - (r + 0.5f) / rows;
                    float rs = startPct + 3f + (r / (float)rows) * (endPct - startPct - 6f);
                    for (int side = -1; side <= 1; side += 2)
                    {
                        var rowG = new GameObject("TileRow");
                        rowG.transform.SetParent(root.transform, false);
                        for (int t = 0; t < tilesPerRow; t++)
                        {
                            float zp = -roofDepth * 0.5f + (t + 0.5f) * tileZ;
                            BuildV7Primitives.Box("Tile", rowG.transform,
                                new Vector3(0f, (t % 2) * 0.008f, zp),
                                new Vector3(tileLen, 0.075f, tileZ * 0.95f),
                                Mat((r + t) % 2 == 0 ? "shingleA" : "shingleB"));
                        }
                        float nx = side * Mathf.Sin(slopeAng), ny = Mathf.Cos(slopeAng);
                        float nLift = 0.12f + r * 0.012f;
                        rowG.transform.localPosition = new Vector3(side * eaveX * frac + nx * nLift,
                            roofH - slopeDy * frac + ny * nLift, 0f);
                        rowG.transform.localRotation = Quaternion.Euler(0f, 0f, -side * (slopeAng - 0.03f) * Mathf.Rad2Deg);
                        RegLocal(rowG, rs, rs + 5f);
                    }
                }
            }

            var ridge = BuildV7Primitives.Box("Ridge", root.transform, new Vector3(0f, roofH + 0.22f, 0f),
                new Vector3(0.32f, 0.24f, roofDepth + 0.12f), Mat("shingleCap"));
            RegLocal(ridge, endPct - 3f, endPct);

            if (withFinials)
            {
                for (float z = -hd; z <= hd + 0.01f; z += 0.95f)
                {
                    for (int s = -1; s <= 1; s += 2)
                    {
                        var fn = BuildV7Primitives.Box("Finial", root.transform,
                            new Vector3(s * 0.08f, roofH + 0.4f, z), new Vector3(0.08f, 0.52f, 0.08f), Mat("timber"),
                            Quaternion.Euler(0f, 0f, s * 0.55f * Mathf.Rad2Deg));
                        RegLocal(fn, endPct - 2f, endPct + 2f);
                    }
                }
            }

            // 整顶作为一个进度单元的父节点也登记一次，保证落位一致
            _host.Reg(root, startPct, endPct);
        }

        void RegLocal(GameObject go, float s, float e) => _host.Reg(go, s, e);

        static GameObject TriPrism(string name, Transform parent, Vector3 pos, float width, float thickness, float height, Material mat)
            => CreateTriGable(name, parent, pos, width, thickness, height, mat);

        /// <summary>三角山墙柱体（底边贴墙顶）。</summary>
        public static GameObject CreateTriGable(string name, Transform parent, Vector3 pos, float width, float thickness, float height, Material mat)
        {
            var go = new GameObject(name);
            go.transform.SetParent(parent, false);
            go.transform.localPosition = pos;
            float hw = width * 0.5f, ht = thickness * 0.5f;
            var v = new Vector3[]
            {
                new Vector3(-hw, 0f, -ht), new Vector3(hw, 0f, -ht), new Vector3(0f, height, -ht),
                new Vector3(-hw, 0f,  ht), new Vector3(hw, 0f,  ht), new Vector3(0f, height,  ht)
            };
            int[] tris =
            {
                0,1,2, 3,5,4,
                0,2,5, 0,5,3,
                1,4,5, 1,5,2,
                0,3,4, 0,4,1
            };
            var mesh = new Mesh { name = name };
            mesh.vertices = v; mesh.triangles = tris;
            mesh.RecalculateNormals(); mesh.RecalculateBounds();
            go.AddComponent<MeshFilter>().sharedMesh = mesh;
            go.AddComponent<MeshRenderer>().sharedMaterial = mat;
            return go;
        }

        /// <summary>四棱锥尖顶：底为正方形、顶点在中轴，yawDeg 常取 45° 对齐屋脊。</summary>
        public static GameObject CreatePyramid(string name, Transform parent, Vector3 pos, float halfBase, float height, Material mat, float yawDeg = 45f)
        {
            var go = new GameObject(name);
            go.transform.SetParent(parent, false);
            go.transform.localPosition = pos;
            go.transform.localRotation = Quaternion.Euler(0f, yawDeg, 0f);
            float hb = halfBase;
            // 底心在 y=0，顶点在 y=height；底面四个角
            var v = new Vector3[]
            {
                new Vector3(-hb, 0f, -hb),
                new Vector3( hb, 0f, -hb),
                new Vector3( hb, 0f,  hb),
                new Vector3(-hb, 0f,  hb),
                new Vector3(0f, height, 0f)
            };
            int[] tris =
            {
                0,1,2, 0,2,3,          // 底面封口
                0,4,1, 1,4,2, 2,4,3, 3,4,0 // 四面
            };
            var mesh = new Mesh { name = name };
            mesh.vertices = v; mesh.triangles = tris;
            mesh.RecalculateNormals(); mesh.RecalculateBounds();
            go.AddComponent<MeshFilter>().sharedMesh = mesh;
            go.AddComponent<MeshRenderer>().sharedMaterial = mat;
            return go;
        }

        public void LayeredHipRoof(float cx, float cz, float w, float d, float roofH, float yBase, float startPct, float endPct)
        {
            float rw = w + 0.76f, rd = d + 0.76f;
            float hw = rw * 0.5f, hd = rd * 0.5f;
            float y0 = yBase - 0.12f, yTop = yBase + roofH;
            // 简化：四块倾斜坡板 + 脊 + 角椽，保持矩形底、空心视觉
            Vector3 rA, rB;
            if (rw >= rd)
            {
                float rHalf = Mathf.Max(0.35f, (rw - rd) * 0.5f + 0.45f);
                rA = new Vector3(cx - rHalf, yTop, cz);
                rB = new Vector3(cx + rHalf, yTop, cz);
            }
            else
            {
                float rHalf = Mathf.Max(0.35f, (rd - rw) * 0.5f + 0.45f);
                rA = new Vector3(cx, yTop, cz - rHalf);
                rB = new Vector3(cx, yTop, cz + rHalf);
            }
            Vector3 cFL = new Vector3(cx - hw, y0, cz + hd);
            Vector3 cFR = new Vector3(cx + hw, y0, cz + hd);
            Vector3 cBR = new Vector3(cx + hw, y0, cz - hd);
            Vector3 cBL = new Vector3(cx - hw, y0, cz - hd);

            // 角椽
            Vector3[] cornersFrom = { cFL, cFR, cBR, cBL };
            Vector3[] cornersTo = rw >= rd
                ? new[] { rA, rB, rB, rA }
                : new[] { rB, rB, rA, rA };
            for (int ci = 0; ci < 4; ci++)
            {
                Vector3 p1 = cornersFrom[ci], p2 = cornersTo[ci];
                Vector3 mid = (p1 + p2) * 0.5f;
                float len = Vector3.Distance(p1, p2);
                var beam = GameObject.CreatePrimitive(PrimitiveType.Cylinder);
                beam.name = "HipRafter";
                Object.DestroyImmediate(beam.GetComponent<Collider>());
                beam.transform.SetParent(_root, false);
                beam.transform.localPosition = mid;
                beam.transform.localScale = new Vector3(0.16f, len * 0.5f, 0.16f);
                beam.transform.up = (p2 - p1).normalized;
                BuildV7Primitives.SetMat(beam, Mat("timber"));
                _host.Reg(beam, startPct + ci * 1.2f, startPct + 4f + ci * 1.2f);
            }

            // 真正共顶点空心薄壳：短边三角板 + 长边梯形板
            const float plateT = 0.14f;
            Vector3[] long1, long2, short1, short2;
            if (rw >= rd)
            {
                long1 = new[] { cFL, cFR, rB, rA };
                long2 = new[] { cBR, cBL, rA, rB };
                short1 = new[] { cBL, cFL, rA };
                short2 = new[] { cFR, cBR, rB };
            }
            else
            {
                long1 = new[] { cBL, cFL, rB, rA };
                long2 = new[] { cFR, cBR, rA, rB };
                short1 = new[] { cFL, cFR, rB };
                short2 = new[] { cBR, cBL, rA };
            }
            _host.Reg(CreateThinRoofPlate("HipShort1", short1, plateT, Mat("shingleB"), _root), startPct + 5f, startPct + 11f);
            _host.Reg(CreateThinRoofPlate("HipShort2", short2, plateT, Mat("shingleB"), _root), startPct + 8f, startPct + 14f);
            _host.Reg(CreateThinRoofPlate("HipLong1", long1, plateT, Mat("shingleA"), _root), startPct + 11f, endPct - 3f);
            _host.Reg(CreateThinRoofPlate("HipLong2", long2, plateT, Mat("shingleA"), _root), startPct + 13f, endPct - 1f);

            Vector3 ridgeMid = (rA + rB) * 0.5f + Vector3.up * (plateT + 0.04f);
            float ridgeLen = Vector3.Distance(rA, rB) + 0.24f;
            var ridge = Box("HipRidge", ridgeMid, new Vector3(ridgeLen, 0.2f, 0.28f), Mat("shingleCap"),
                rd > rw ? Quaternion.Euler(0f, 90f, 0f) : Quaternion.identity);
            _host.Reg(ridge, endPct - 2f, endPct + 1f);
        }

        /// <summary>空心薄壳屋面板（三角或梯形），四角共顶点闭合。</summary>
        static GameObject CreateThinRoofPlate(string name, Vector3[] pts, float thickness, Material mat, Transform parent)
        {
            var go = new GameObject(name);
            go.transform.SetParent(parent, false);
            if (pts == null || pts.Length < 3) return go;

            Vector3 e1 = pts[1] - pts[0];
            Vector3 e2 = pts[2] - pts[0];
            Vector3 normal = Vector3.Cross(e1, e2).normalized;
            var ordered = (Vector3[])pts.Clone();
            if (normal.y < 0f)
            {
                System.Array.Reverse(ordered);
                normal = -normal;
            }

            int n = ordered.Length;
            var bot = ordered;
            var top = new Vector3[n];
            for (int i = 0; i < n; i++) top[i] = bot[i] + normal * thickness;

            var verts = new System.Collections.Generic.List<Vector3>();
            var tris = new System.Collections.Generic.List<int>();
            void PushTri(Vector3 a, Vector3 b, Vector3 c)
            {
                int i0 = verts.Count;
                verts.Add(a); verts.Add(b); verts.Add(c);
                tris.Add(i0); tris.Add(i0 + 1); tris.Add(i0 + 2);
            }
            for (int i = 1; i < n - 1; i++)
            {
                PushTri(top[0], top[i], top[i + 1]);
                PushTri(bot[0], bot[i + 1], bot[i]);
            }
            for (int i = 0; i < n; i++)
            {
                int j = (i + 1) % n;
                PushTri(bot[i], bot[j], top[j]);
                PushTri(bot[i], top[j], top[i]);
            }

            var mesh = new Mesh { name = name };
            mesh.SetVertices(verts);
            mesh.SetTriangles(tris, 0);
            mesh.RecalculateNormals();
            mesh.RecalculateBounds();
            go.AddComponent<MeshFilter>().sharedMesh = mesh;
            go.AddComponent<MeshRenderer>().sharedMaterial = mat;
            return go;
        }

        public void ExteriorChimney(float x, float z, float bottomY, float topY, float startPct, float endPct,
            float connectDirX, float connectDirZ)
        {
            float totalH = topY - bottomY;
            int courses = Mathf.Max(3, Mathf.RoundToInt(totalH / 0.44f));
            float ch = totalH / courses;
            const float wallT = 0.16f;

            if ((Mathf.Abs(connectDirX) > 0.01f || Mathf.Abs(connectDirZ) > 0.01f) && bottomY < 0.5f)
            {
                float bridgeH = Mathf.Min(2.1f, totalH * 0.4f);
                float bx = x + connectDirX * 0.52f, bz = z + connectDirZ * 0.52f;
                float bw = Mathf.Abs(connectDirX) > 0.01f ? 0.65f : 0.88f;
                float bd = Mathf.Abs(connectDirZ) > 0.01f ? 0.65f : 0.88f;
                var hearth = Box("ChimneyHearth", new Vector3(bx, bottomY + bridgeH * 0.5f, bz),
                    new Vector3(bw, bridgeH, bd), Mat("stoneB"));
                _host.Reg(hearth, startPct, startPct + 4f);
            }

            for (int r = 0; r < courses; r++)
            {
                float frac = r / (float)courses;
                float outer = (bottomY < 0.5f && frac < 0.28f) ? 0.94f : (r == courses - 1 ? 0.90f : 0.78f);
                float inner = outer - wallT * 2f;
                float cy = bottomY + (r + 0.5f) * ch;
                var ring = new GameObject("ChimneyRing");
                ring.transform.SetParent(_root, false);
                ring.transform.localPosition = new Vector3(x, cy, z);
                for (int sz = -1; sz <= 1; sz += 2)
                {
                    BuildV7Primitives.Box("W", ring.transform, new Vector3(0f, 0f, sz * (outer * 0.5f - wallT * 0.5f)),
                        new Vector3(outer, ch - 0.015f, wallT), Stone(r));
                }
                for (int sx = -1; sx <= 1; sx += 2)
                {
                    BuildV7Primitives.Box("W", ring.transform, new Vector3(sx * (outer * 0.5f - wallT * 0.5f), 0f, 0f),
                        new Vector3(wallT, ch - 0.015f, inner), Stone(r + 1));
                }
                if (r == 0)
                {
                    BuildV7Primitives.Box("Soot", ring.transform, new Vector3(0f, -ch * 0.35f, 0f),
                        new Vector3(inner, 0.06f, inner), Mat("flueDark"));
                }
                float st = startPct + (r / (float)courses) * (endPct - startPct - 3f);
                _host.Reg(ring, st, st + 4f);
            }
        }

        public void WoodenStairs(float topX, float topZ, float topY, float dirX, float dirZ,
            bool withLanding, float startPct, float endPct)
        {
            var g = new GameObject("Stairs");
            g.transform.SetParent(_root, false);
            g.transform.localPosition = new Vector3(topX, 0f, topZ);
            g.transform.localRotation = Quaternion.Euler(0f, Mathf.Atan2(dirX, dirZ) * Mathf.Rad2Deg, 0f);

            float wStair = 1.05f;
            float zOffset = 0f;
            if (withLanding)
            {
                BuildV7Primitives.Box("Land", g.transform, new Vector3(0f, topY - 0.07f, 0f),
                    new Vector3(wStair + 0.16f, 0.14f, 1.15f), Mat("floorWood"));
                for (int s = -1; s <= 1; s += 2)
                    BuildV7Primitives.Box("LP", g.transform, new Vector3(s * wStair * 0.48f, topY * 0.5f, 0.45f),
                        new Vector3(0.14f, topY, 0.14f), Mat("timber"));
                zOffset = 0.58f;
            }
            const int steps = 8;
            float run = topY * 1.12f;
            float stepD = run / steps;
            for (int i = 0; i < steps; i++)
            {
                float fracDown = (i + 0.5f) / steps;
                float sy = topY * (1f - fracDown);
                float sz = zOffset + fracDown * run;
                BuildV7Primitives.Box("Tread", g.transform, new Vector3(0f, sy, sz),
                    new Vector3(wStair, 0.12f, stepD + 0.06f), Mat("doorWood"));
            }
            float slopeLen = Mathf.Sqrt(topY * topY + run * run);
            float slopePitch = Mathf.Atan2(topY, run) * Mathf.Rad2Deg;
            for (int s = -1; s <= 1; s += 2)
            {
                float sx = s * wStair * 0.48f;
                var str = BuildV7Primitives.Box("Stringer", g.transform,
                    new Vector3(sx, topY * 0.5f - 0.08f, zOffset + run * 0.5f),
                    new Vector3(0.11f, 0.22f, slopeLen), Mat("timber"),
                    Quaternion.Euler(slopePitch, 0f, 0f));
                BuildV7Primitives.Box("Rail", g.transform,
                    new Vector3(sx, topY * 0.5f + 0.72f, zOffset + run * 0.5f),
                    new Vector3(0.08f, 0.09f, slopeLen), Mat("timber"),
                    Quaternion.Euler(slopePitch, 0f, 0f));
                BuildV7Primitives.Box("BotPost", g.transform, new Vector3(sx, 0.42f, zOffset + run),
                    new Vector3(0.1f, 0.85f, 0.1f), Mat("timber"));
            }
            _host.Reg(g, startPct, endPct);
        }

        public static Dictionary<string, List<WallOpening>> W(params (string face, WallOpening[] ops)[] entries)
        {
            var d = new Dictionary<string, List<WallOpening>>();
            for (int i = 0; i < entries.Length; i++)
                d[entries[i].face] = new List<WallOpening>(entries[i].ops);
            return d;
        }
    }
}
