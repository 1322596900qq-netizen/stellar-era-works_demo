// BuildV7 · 核心程序化木板屋（严格复刻 foundation_thatch_house.html 的几何与配色）
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;

namespace BuildV7
{
    public enum RoofStyle { Shingle = 0, Turf = 1, Bark = 2 }
    public enum PartAnim { Rise, Drop, Scale }

    public class BuildPart
    {
        public GameObject obj;
        public Renderer[] renderers;
        public Material[] origMats;
        public float start;
        public float end;
        public PartAnim anim;
        public Vector3 basePos;
        public Vector3 baseScale;
        public bool dynamic;
        public bool dustFired;   // 落位粒子只触发一次
    }

    // 确定性木屑/尘土粒子（录制逐帧 Step，不依赖 Time）
    class DustParticle
    {
        public Transform t;
        public Vector3 vel;
        public float life;
        public float ttl;
        public float size0;
    }

    public class ProceduralWoodenHouse : MonoBehaviour
    {
        [Header("米制尺寸（1 Unity 单位 = 1 米）")]
        public float width = 4.6f;
        public float depth = 6.2f;
        public float wallHeight = 2.5f;
        public float roofHeight = 2.8f;
        public float doorWidth = 1.4f;
        public float doorHeight = 2.15f;
        public RoofStyle roofStyle = RoofStyle.Shingle;

        [Header("运行状态")]
        [Range(0f, 100f)] public float buildProgress;
        public bool isBlueprintMode = true;

        public GameObject Root { get; private set; }
        public BlueprintGridRenderer BlueprintGrid { get; private set; }
        public HingedDoorController Door { get; private set; }
        public float TotalHeight { get { return wallHeight + roofHeight; } }

        public readonly List<BuildPart> parts = new List<BuildPart>();
        readonly List<Renderer> ghostRenderers = new List<Renderer>();
        readonly List<DustParticle> _dust = new List<DustParticle>();
        bool _combined;

        // 原尺寸落位：短距位移，不做缩放；粒子在这一小段位移完成时触发
        const float LandDrop = 0.44f;      // 从上方落下距离（0.35~0.5m）
        const float LandOut = 0.40f;       // 从外侧滑入距离
        const float LandHold = 0.16f;      // 落位前的极短缓冲定格（归一化的动画尾段）

        // ---- 派生尺寸（与 JS 一致） ----
        float HW { get { return width * 0.5f; } }
        float HD { get { return depth * 0.5f; } }
        float RidgeY { get { return wallHeight + roofHeight; } }
        const float EaveDrop = 0.42f;
        const float EaveOut = 0.68f;
        float EaveX { get { return HW + EaveOut; } }
        float EaveY { get { return wallHeight - EaveDrop; } }
        float SlopeDx { get { return EaveX; } }
        float SlopeDy { get { return RidgeY - EaveY; } }
        float SlopeAngle { get { return Mathf.Atan2(SlopeDy, SlopeDx); } }
        float FullSlopeLen { get { return Mathf.Sqrt(SlopeDx * SlopeDx + SlopeDy * SlopeDy); } }
        public float DoorCenterX { get { return -HW * 0.18f; } }
        public float DoorLeafWidth { get { return Mathf.Min(doorWidth, width * 0.42f); } }
        public float DoorLeafHeight { get { return Mathf.Min(doorHeight, wallHeight - 0.22f); } }

        public void Build()
        {
            if (Root != null) DestroyImmediate(Root);
            parts.Clear();
            ghostRenderers.Clear();
            _combined = false;

            Root = new GameObject("ProceduralWoodenHouse");
            Root.transform.SetParent(transform, false);

            BuildDirtBase();
            BlueprintGrid = Root.AddComponent<BlueprintGridRenderer>();
            BlueprintGrid.Build(width, depth, wallHeight, roofHeight);

            BuildStage1();
            BuildStage2();
            BuildStage3();
            BuildRoof();
            BuildStage6();

            UpdateBuildState(buildProgress, isBlueprintMode);
        }

        void BuildDirtBase()
        {
            var dirt = GameObject.CreatePrimitive(PrimitiveType.Cylinder);
            dirt.name = "DirtBase";
            DestroyImmediate(dirt.GetComponent<Collider>());
            dirt.transform.SetParent(Root.transform, false);
            float r = Mathf.Max(width, depth) * 0.68f;
            dirt.transform.localPosition = new Vector3(0f, 0.015f, 0f);
            dirt.transform.localScale = new Vector3(r * 2f, 0.02f, r * 2f);
            BuildV7Primitives.SetMat(dirt, BuildV7Palette.Get("dirt"));
            var mr = dirt.GetComponent<MeshRenderer>();
            mr.shadowCastingMode = ShadowCastingMode.Off;
        }

        GameObject Reg(GameObject obj, float startPct, float endPct, PartAnim anim, bool dynamic = false)
        {
            BuildV7Primitives.SetShadows(obj, true, true);
            var rs = obj.GetComponentsInChildren<Renderer>(true);
            var mats = new Material[rs.Length];
            for (int i = 0; i < rs.Length; i++) mats[i] = rs[i].sharedMaterial;
            parts.Add(new BuildPart
            {
                obj = obj,
                renderers = rs,
                origMats = mats,
                start = startPct,
                end = endPct,
                anim = anim,
                basePos = obj.transform.localPosition,
                baseScale = obj.transform.localScale,
                dynamic = dynamic
            });
            return obj;
        }

        // ================= 阶段 1（0~18%）：木料堆 + 承重立柱 =================
        void BuildStage1()
        {
            var logPile = BuildV7Primitives.Empty("LogPile", Root.transform,
                new Vector3(HW + 1.05f, 0.14f, -HD * 0.25f));
            for (int i = 0; i < 3; i++)
            {
                var lg = GameObject.CreatePrimitive(PrimitiveType.Cylinder);
                lg.name = "Log" + i;
                DestroyImmediate(lg.GetComponent<Collider>());
                lg.transform.SetParent(logPile.transform, false);
                lg.transform.localRotation = Quaternion.Euler(90f, 0f, 0f);
                lg.transform.localPosition = new Vector3((i % 2) * 0.24f, (i / 2) * 0.19f, 0f);
                lg.transform.localScale = new Vector3(0.21f, 0.75f, 0.21f);
                BuildV7Primitives.SetMat(lg, BuildV7Palette.Get("plankLight"));
            }
            Reg(logPile, 1f, 8f, PartAnim.Scale);

            var postMat = BuildV7Palette.Get("timberPost");
            int pIdx = 0;
            float[] xs = { -HW, HW };
            float[] zs = { -HD, 0f, HD };
            foreach (float sx in xs)
            {
                foreach (float pz in zs)
                {
                    var pole = BuildV7Primitives.TimberPole("Post" + pIdx, Root.transform,
                        new Vector3(sx, 0f, pz), new Vector3(sx, wallHeight + 0.14f, pz), 0.135f, postMat);
                    Reg(pole, 3f + pIdx * 2f, 11f + pIdx * 1.4f, PartAnim.Rise);
                    pIdx++;
                }
            }
            var mid = BuildV7Primitives.TimberPole("BackGableMidPost", Root.transform,
                new Vector3(0f, 0f, -HD), new Vector3(0f, RidgeY, -HD), 0.125f, postMat);
            Reg(mid, 13f, 19f, PartAnim.Rise);
        }

        // ================= 阶段 2（18~38%）：纵梁、屋脊梁、人字屋架 =================
        void BuildStage2()
        {
            var postMat = BuildV7Palette.Get("timberPost");
            var tieMat = BuildV7Palette.Get("plankLight");

            Reg(BuildV7Primitives.TimberPole("SideBeamL", Root.transform,
                new Vector3(-HW, wallHeight, -HD - 0.45f), new Vector3(-HW, wallHeight, HD + 0.65f), 0.11f, postMat),
                18f, 24f, PartAnim.Scale);
            Reg(BuildV7Primitives.TimberPole("SideBeamR", Root.transform,
                new Vector3(HW, wallHeight, -HD - 0.45f), new Vector3(HW, wallHeight, HD + 0.65f), 0.11f, postMat),
                20f, 26f, PartAnim.Scale);
            Reg(BuildV7Primitives.TimberPole("RidgeBeam", Root.transform,
                new Vector3(0f, RidgeY, -HD - 0.55f), new Vector3(0f, RidgeY, HD + 0.8f), 0.13f, postMat),
                22f, 28f, PartAnim.Scale);

            float[] tieZ = { -HD, -HD * 0.33f, HD * 0.33f, HD + 0.4f };
            for (int ti = 0; ti < tieZ.Length; ti++)
            {
                float tz = tieZ[ti];
                float st = 24f + ti * 3f;
                Reg(BuildV7Primitives.TimberPole("RafterL" + ti, Root.transform,
                    new Vector3(-EaveX, EaveY, tz), new Vector3(0.08f, RidgeY + 0.08f, tz), 0.09f, postMat),
                    st, st + 6f, PartAnim.Scale);
                Reg(BuildV7Primitives.TimberPole("RafterR" + ti, Root.transform,
                    new Vector3(EaveX, EaveY, tz), new Vector3(-0.08f, RidgeY + 0.08f, tz), 0.09f, postMat),
                    st + 1f, st + 7f, PartAnim.Scale);
                // 最前端（ti==3，z=HD+0.4）的水平拉梁横穿封闭前墙外部、压在门窗上方，去掉；
                // 室内屋架拉梁（ti<3）保留。
                if (ti != 3)
                {
                    Reg(BuildV7Primitives.TimberPole("CollarTie" + ti, Root.transform,
                        new Vector3(-HW * 0.85f, wallHeight + 0.35f, tz),
                        new Vector3(HW * 0.85f, wallHeight + 0.35f, tz), 0.075f, tieMat),
                        st + 2f, st + 7f, PartAnim.Scale);
                }
                if (ti == 3)
                {
                    Reg(BuildV7Primitives.RopeKnot("RidgeKnot", Root.transform, new Vector3(0f, RidgeY, tz), 0.16f),
                        34f, 38f, PartAnim.Scale);
                    Reg(BuildV7Primitives.RopeKnot("FrontKnotL", Root.transform, new Vector3(-HW, wallHeight, HD), 0.15f),
                        34f, 38f, PartAnim.Scale);
                    Reg(BuildV7Primitives.RopeKnot("FrontKnotR", Root.transform, new Vector3(HW, wallHeight, HD), 0.15f),
                        35f, 38f, PartAnim.Scale);
                }
            }
        }

        // ================= 阶段 3（38~60%）：四面木板墙 + 门 + 窗 =================
        void BuildStage3()
        {
            var plankA = BuildV7Palette.Get("plankA");
            var plankB = BuildV7Palette.Get("plankB");

            const float plankW = 0.4f;

            // 左右山墙（纵排）
            int sideCount = Mathf.FloorToInt(depth / plankW);
            for (int i = 0; i < sideCount; i++)
            {
                float pz = -HD + (i + 0.5f) * (depth / sideCount);
                float pr = 38f + (i / (float)sideCount) * 14f;
                foreach (float sx in new[] { -HW + 0.04f, HW - 0.04f })
                {
                    float ph = wallHeight - 0.04f + ((i * 17) % 5) * 0.028f;
                    var pl = BuildV7Primitives.Box("SidePlank" + i + (sx < 0 ? "L" : "R"), Root.transform,
                        new Vector3(sx, ph * 0.5f, pz),
                        new Vector3(0.11f, ph, (depth / sideCount) * 0.92f),
                        i % 2 == 1 ? plankB : plankA,
                        Quaternion.Euler(0f, 0f, ((i % 3) - 1) * 0.014f));
                    Reg(pl, pr, pr + 4f, PartAnim.Rise);
                }
            }

            // 后山墙（带三角封板）
            float RoofTopAt(float x) => wallHeight + (1f - Mathf.Abs(x) / HW) * (roofHeight - 0.06f);
            int backCount = Mathf.FloorToInt(width / plankW);
            for (int i = 0; i < backCount; i++)
            {
                float px = -HW + (i + 0.5f) * (width / backCount);
                float pw = (width / backCount) * 0.92f;
                var pl = BuildV7Primitives.PlankPrism("BackPlank" + i, Root.transform,
                    new Vector3(px, 0f, -HD + 0.04f), pw, 0.11f,
                    0f, RoofTopAt(px - pw * 0.5f), RoofTopAt(px + pw * 0.5f),
                    i % 2 == 1 ? plankA : plankB);
                Reg(pl, 48f + (i / (float)backCount) * 6f, 54f + (i / (float)backCount) * 4f, PartAnim.Rise);
            }
            // 后山墙三角封板：内侧贴合屋顶斜角，封住阶梯木板顶的透光缝
            var backSeal = BuildV7Primitives.GableSeal("BackGableSeal", Root.transform, 0f, -HD + 0.11f,
                wallHeight - 0.06f, RidgeY - 0.02f, HW + 0.02f, 0.12f, plankB);
            Reg(backSeal, 52f, 58f, PartAnim.Rise);

            // 室内木地板
            var floor = BuildV7Primitives.Box("InteriorFloor", Root.transform,
                new Vector3(0f, 0.08f, 0f), new Vector3(width - 0.16f, 0.08f, depth - 0.16f), plankB);
            Reg(floor, 8f, 16f, PartAnim.Scale);

            // 前墙 + 门洞 + 窗洞
            float doorW = DoorLeafWidth;
            float doorH = DoorLeafHeight;
            float doorLeft = DoorCenterX - doorW * 0.5f;
            float doorRight = DoorCenterX + doorW * 0.5f;
            float winCenterX = HW * 0.48f;
            const float winW = 0.78f, winH = 0.72f, winY = 1.38f;
            float winLeft = winCenterX - winW * 0.5f, winRight = winCenterX + winW * 0.5f;

            int frontCount = Mathf.FloorToInt(width / plankW);
            for (int i = 0; i < frontCount; i++)
            {
                float px = -HW + (i + 0.5f) * (width / frontCount);
                float pw = (width / frontCount) * 0.92f;
                float topL = RoofTopAt(px - pw * 0.5f);
                float topR = RoofTopAt(px + pw * 0.5f);
                float pr = 50f + (i / (float)frontCount) * 6f;
                var pMat = i % 2 == 1 ? plankA : plankB;

                if (px > doorLeft && px < doorRight)
                {
                    // 门洞上方门楣封板：顶边随屋顶斜线斜切
                    var top = BuildV7Primitives.PlankPrism("FrontLintelPlank" + i, Root.transform,
                        new Vector3(px, 0f, HD - 0.04f), pw, 0.11f, doorH, topL, topR, pMat);
                    Reg(top, pr, pr + 3f, PartAnim.Rise);
                }
                else if (px > winLeft && px < winRight)
                {
                    float botH = winY - winH * 0.5f;
                    var bot = BuildV7Primitives.Box("FrontWinBottom" + i, Root.transform,
                        new Vector3(px, botH * 0.5f, HD - 0.04f), new Vector3(pw, botH, 0.11f), pMat);
                    Reg(bot, pr, pr + 3f, PartAnim.Rise);
                    float topY = winY + winH * 0.5f;
                    var top = BuildV7Primitives.PlankPrism("FrontWinTop" + i, Root.transform,
                        new Vector3(px, 0f, HD - 0.04f), pw, 0.11f, topY, topL, topR, pMat);
                    Reg(top, pr, pr + 3f, PartAnim.Rise);
                }
                else
                {
                    var pl = BuildV7Primitives.PlankPrism("FrontPlank" + i, Root.transform,
                        new Vector3(px, 0f, HD - 0.04f), pw, 0.11f, 0f, topL, topR, pMat);
                    Reg(pl, pr, pr + 3f, PartAnim.Rise);
                }
            }
            // 前山墙三角封板：在阶梯木板内侧贴合屋顶斜角，封严左上角等透光三角缝
            var frontSeal = BuildV7Primitives.GableSeal("FrontGableSeal", Root.transform, 0f, HD - 0.11f,
                wallHeight - 0.06f, RidgeY - 0.02f, HW + 0.02f, 0.12f, plankB);
            Reg(frontSeal, 54f, 59f, PartAnim.Rise);

            // 前山墙水平结构横木：贴齐前墙外沿、两端顶到两侧主立柱，分割门窗区与上方三角山墙
            Reg(BuildV7Primitives.TimberPole("FrontGableTie", Root.transform,
                new Vector3(-HW + 0.03f, wallHeight + 0.35f, HD + 0.10f),
                new Vector3(HW - 0.03f, wallHeight + 0.35f, HD + 0.10f), 0.085f,
                BuildV7Palette.Get("timberPost")),
                52f, 57f, PartAnim.Drop);

            // 粗木门框
            var frame = BuildV7Primitives.Empty("DoorFrame", Root.transform, Vector3.zero);
            var postMat = BuildV7Palette.Get("timberPost");
            BuildV7Primitives.Box("JambL", frame.transform,
                new Vector3(doorLeft - 0.05f, doorH * 0.5f, HD - 0.02f), new Vector3(0.14f, doorH, 0.22f), postMat);
            BuildV7Primitives.Box("JambR", frame.transform,
                new Vector3(doorRight + 0.05f, doorH * 0.5f, HD - 0.02f), new Vector3(0.14f, doorH, 0.22f), postMat);
            BuildV7Primitives.Box("Lintel", frame.transform,
                new Vector3(DoorCenterX, doorH + 0.07f, HD - 0.02f), new Vector3(doorW + 0.36f, 0.18f, 0.24f), postMat);
            Reg(frame, 53f, 57f, PartAnim.Rise);

            // 暖光十字小窗
            var win = BuildV7Primitives.Empty("WindowFrame", Root.transform,
                new Vector3(winCenterX, winY, HD - 0.02f));
            BuildV7Primitives.Box("Pane", win.transform, Vector3.zero, new Vector3(winW, winH, 0.06f),
                BuildV7Palette.Get("lantern"));
            BuildV7Primitives.Box("WinTop", win.transform, new Vector3(0f, winH * 0.5f, 0f),
                new Vector3(winW + 0.14f, 0.09f, 0.18f), postMat);
            BuildV7Primitives.Box("WinBottom", win.transform, new Vector3(0f, -winH * 0.5f, 0f),
                new Vector3(winW + 0.18f, 0.1f, 0.22f), postMat);
            BuildV7Primitives.Box("MullionV", win.transform, Vector3.zero, new Vector3(0.06f, winH, 0.12f), postMat);
            BuildV7Primitives.Box("MullionH", win.transform, Vector3.zero, new Vector3(winW, 0.06f, 0.12f), postMat);
            Reg(win, 55f, 58f, PartAnim.Scale);

            // 铰链木门（动态部件，不参与合批）
            var pivot = BuildV7Primitives.Empty("HingedDoorPivot", Root.transform,
                new Vector3(doorLeft, 0.08f, HD + 0.02f));
            var leafMat = BuildV7Palette.Get("plankLight");
            BuildV7Primitives.Box("DoorLeaf", pivot.transform,
                new Vector3((doorW - 0.04f) * 0.5f, (doorH - 0.08f) * 0.5f, 0f),
                new Vector3(doorW - 0.04f, doorH - 0.08f, 0.09f), leafMat);
            float[] barYs = { 0.38f, doorH - 0.45f };
            foreach (float by in barYs)
            {
                BuildV7Primitives.Box("DoorBar", pivot.transform, new Vector3(doorW * 0.5f, by, 0.02f),
                    new Vector3(doorW - 0.16f, 0.13f, 0.13f), postMat);
                BuildV7Primitives.Box("Hinge", pivot.transform, new Vector3(0.16f, by, 0.02f),
                    new Vector3(0.32f, 0.08f, 0.15f), BuildV7Palette.Get("iron"));
            }
            BuildV7Primitives.Box("DoorBrace", pivot.transform,
                new Vector3(doorW * 0.5f, doorH * 0.5f, 0.02f), new Vector3(doorW * 0.85f, 0.11f, 0.12f),
                postMat, Quaternion.Euler(0f, 0f, 0.78f * Mathf.Rad2Deg));
            var handle = new GameObject("DoorHandle");
            handle.transform.SetParent(pivot.transform, false);
            handle.transform.localPosition = new Vector3(doorW - 0.22f, 1.02f, 0.09f);
            handle.transform.localRotation = Quaternion.Euler(90f, 0f, 0f);
            handle.AddComponent<MeshFilter>().sharedMesh = BuildV7Primitives.Torus(0.08f, 0.022f, 12, 6);
            handle.AddComponent<MeshRenderer>().sharedMaterial = BuildV7Palette.Get("iron");

            Reg(pivot, 56f, 60f, PartAnim.Scale, true);
            Door = pivot.AddComponent<HingedDoorController>();
        }

        // ================= 阶段 4+5（58~90%）：三种屋顶 =================
        void BuildRoof()
        {
            float roofDepth = depth + 1.45f;
            if (roofStyle == RoofStyle.Shingle) BuildShingleRoof(roofDepth);
            else if (roofStyle == RoofStyle.Turf) BuildTurfRoof(roofDepth);
            else BuildBarkRoof(roofDepth);
        }

        void BuildShingleRoof(float roofDepth)
        {
            const int rows = 7;
            float rowOverlapLen = (FullSlopeLen / rows) * 1.22f;
            var matA = BuildV7Palette.Get("shingleA");
            var matB = BuildV7Palette.Get("shingleB");

            // 深棕色薄屋顶底板：托住叠压木瓦，消除排间透缝与侧视悬浮感
            var deckMat = BuildV7Palette.Get("shingleCap");
            foreach (int side in new[] { -1, 1 })
            {
                var deck = BuildV7Primitives.Box("RoofDeck" + side, Root.transform,
                    new Vector3(side * SlopeDx * 0.5f, RidgeY - SlopeDy * 0.5f + 0.08f, 0.1f),
                    new Vector3(FullSlopeLen * 1.02f, 0.06f, roofDepth),
                    deckMat,
                    Quaternion.Euler(0f, 0f, -side * SlopeAngle * Mathf.Rad2Deg));
                Reg(deck, 58f, 62f, PartAnim.Drop);
            }

            for (int r = 0; r < rows; r++)
            {
                float st = 58f + (r / (float)rows) * 18f;
                float frac = 1f - (r + 0.5f) / rows;
                foreach (int side in new[] { -1, 1 })
                {
                    var rowGroup = BuildV7Primitives.Empty("ShingleRow" + r + "_" + side, Root.transform, Vector3.zero);
                    const int tiles = 9;
                    float tileZ = roofDepth / tiles;
                    for (int t = 0; t < tiles; t++)
                    {
                        float zPos = -roofDepth * 0.5f + (t + 0.5f) * tileZ + 0.1f;
                        float jitterLen = rowOverlapLen * (0.94f + ((r * 7 + t * 13) % 5) * 0.03f);
                        BuildV7Primitives.Box("Tile" + t, rowGroup.transform,
                            new Vector3(0f, (t % 2) * 0.015f, zPos),
                            new Vector3(jitterLen, 0.085f, tileZ * 0.94f),
                            (r + t) % 2 == 0 ? matA : matB);
                    }
                    // 层叠偏移沿屋面法线（而非世界 Y 硬抬），让每排瓦紧贴上一排、不翘边
                    float lift = 0.012f * r;
                    rowGroup.transform.localPosition = new Vector3(
                        side * SlopeDx * frac + side * Mathf.Sin(SlopeAngle) * lift,
                        RidgeY - SlopeDy * frac + 0.16f + Mathf.Cos(SlopeAngle) * lift,
                        0f);
                    rowGroup.transform.localRotation = Quaternion.Euler(0f, 0f, -side * (SlopeAngle - 0.035f) * Mathf.Rad2Deg);
                    Reg(rowGroup, st, st + 5f, PartAnim.Drop);
                }
            }

            // 屋脊盖板
            var ridgeCap = BuildV7Primitives.Empty("RidgeCap", Root.transform, Vector3.zero);
            foreach (int side in new[] { -1, 1 })
            {
                BuildV7Primitives.Box("Cap" + side, ridgeCap.transform,
                    new Vector3(side * 0.16f, RidgeY + 0.34f, 0.1f),
                    new Vector3(0.42f, 0.09f, roofDepth + 0.15f),
                    BuildV7Palette.Get("shingleCap"),
                    Quaternion.Euler(0f, 0f, -side * SlopeAngle * Mathf.Rad2Deg));
            }
            Reg(ridgeCap, 78f, 84f, PartAnim.Drop);

            // 防风压木杆 + 屋脊麻绳结
            float[] poleZ = { -HD - 0.1f, 0f, HD + 0.3f };
            for (int pi = 0; pi < poleZ.Length; pi++)
            {
                float pz = poleZ[pi];
                foreach (int side in new[] { -1, 1 })
                {
                    Reg(BuildV7Primitives.TimberPole("WindPole" + pi + "_" + side, Root.transform,
                        new Vector3(side * 0.16f, RidgeY + 0.40f, pz),
                        new Vector3(side * (EaveX + 0.02f), EaveY + 0.26f, pz),
                        0.06f, BuildV7Palette.Get("timberPost")),
                        82f + pi * 2f, 88f + pi, PartAnim.Drop);
                }
                Reg(BuildV7Primitives.RopeKnot("RidgePoleKnot" + pi, Root.transform,
                    new Vector3(0f, RidgeY + 0.46f, pz), 0.13f), 86f, 90f, PartAnim.Scale);
            }
        }

        void BuildTurfRoof(float roofDepth)
        {
            foreach (int side in new[] { -1, 1 })
            {
                var deck = BuildV7Primitives.Box("TurfDeck" + side, Root.transform,
                    new Vector3(side * SlopeDx * 0.5f, RidgeY - SlopeDy * 0.5f + 0.1f, 0.1f),
                    new Vector3(FullSlopeLen, 0.12f, roofDepth),
                    BuildV7Palette.Get("plankB"),
                    Quaternion.Euler(0f, 0f, -side * SlopeAngle * Mathf.Rad2Deg));
                Reg(deck, 58f, 65f, PartAnim.Drop);

                var sod = BuildV7Primitives.Box("TurfSod" + side, Root.transform,
                    new Vector3(side * SlopeDx * 0.5f, RidgeY - SlopeDy * 0.5f + 0.32f, 0.1f),
                    new Vector3(FullSlopeLen * 0.96f, 0.36f, roofDepth * 0.96f),
                    BuildV7Palette.Get("turf"),
                    Quaternion.Euler(0f, 0f, -side * SlopeAngle * Mathf.Rad2Deg));
                Reg(sod, 66f + (side > 0 ? 3f : 0f), 76f + (side > 0 ? 2f : 0f), PartAnim.Drop);

                var flowers = BuildV7Primitives.Empty("TurfFlowers" + side, Root.transform, Vector3.zero);
                for (int f = 0; f < 8; f++)
                {
                    float frac = 0.22f + ((f * 37) % 60) / 100f;
                    float fz = -HD * 0.8f + (f / 7f) * depth * 0.85f;
                    var fl = GameObject.CreatePrimitive(PrimitiveType.Sphere);
                    fl.name = "Flower" + f;
                    DestroyImmediate(fl.GetComponent<Collider>());
                    fl.transform.SetParent(flowers.transform, false);
                    fl.transform.localPosition = new Vector3(side * SlopeDx * frac, RidgeY - SlopeDy * frac + 0.56f, fz);
                    fl.transform.localScale = Vector3.one * 0.16f;
                    BuildV7Primitives.SetMat(fl, BuildV7Palette.Get("flower"));
                }
                Reg(flowers, 75f, 79f, PartAnim.Scale);
            }

            Reg(BuildV7Primitives.TimberPole("TurfRidgePole", Root.transform,
                new Vector3(0f, RidgeY + 0.45f, -HD - 0.65f), new Vector3(0f, RidgeY + 0.45f, HD + 0.85f),
                0.16f, BuildV7Palette.Get("timberPost")), 78f, 84f, PartAnim.Drop);

            foreach (int side in new[] { -1, 1 })
            {
                Reg(BuildV7Primitives.TimberPole("TurfEavePole" + side, Root.transform,
                    new Vector3(side * (EaveX - 0.08f), EaveY + 0.25f, -HD - 0.6f),
                    new Vector3(side * (EaveX - 0.08f), EaveY + 0.25f, HD + 0.8f),
                    0.13f, BuildV7Palette.Get("timberPost")), 80f, 86f, PartAnim.Drop);
            }

            var chimney = BuildV7Primitives.Box("StoneChimney", Root.transform,
                new Vector3(HW * 0.35f, RidgeY - 0.15f, -HD * 0.35f), new Vector3(0.75f, 2.2f, 0.75f),
                BuildV7Palette.Get("stone"));
            Reg(chimney, 84f, 90f, PartAnim.Rise);
        }

        void BuildBarkRoof(float roofDepth)
        {
            const int cols = 6;
            float slabZ = roofDepth / cols;
            for (int c = 0; c < cols; c++)
            {
                float st = 58f + (c / (float)cols) * 18f;
                float pz = -roofDepth * 0.5f + (c + 0.5f) * slabZ + 0.1f;
                foreach (int side in new[] { -1, 1 })
                {
                    var slab = BuildV7Primitives.Box("BarkSlab" + c + "_" + side, Root.transform,
                        new Vector3(side * SlopeDx * 0.5f, RidgeY - SlopeDy * 0.5f + 0.16f + (c % 2) * 0.05f, pz),
                        new Vector3(FullSlopeLen * (0.95f + ((c * 11) % 4) * 0.04f), 0.14f, slabZ * 1.06f),
                        (c + (side > 0 ? 1 : 0)) % 2 == 0 ? BuildV7Palette.Get("barkA") : BuildV7Palette.Get("barkB"),
                        Quaternion.Euler(0f, ((c % 3) - 1) * 0.04f * Mathf.Rad2Deg, -side * SlopeAngle * Mathf.Rad2Deg));
                    Reg(slab, st, st + 6f, PartAnim.Drop);
                }
            }

            float[] fracs = { 0.35f, 0.68f };
            foreach (int side in new[] { -1, 1 })
            {
                foreach (float frac in fracs)
                {
                    float px = side * SlopeDx * frac;
                    float py = RidgeY - SlopeDy * frac + 0.34f;
                    Reg(BuildV7Primitives.TimberPole("BarkPole" + side + frac, Root.transform,
                        new Vector3(px, py, -HD - 0.45f), new Vector3(px, py, HD + 0.65f),
                        0.08f, BuildV7Palette.Get("timberPost")), 79f, 85f, PartAnim.Drop);

                    foreach (float sz in new[] { -HD * 0.55f, 0.15f, HD * 0.65f })
                    {
                        var rock = GameObject.CreatePrimitive(PrimitiveType.Sphere);
                        rock.name = "Rock";
                        DestroyImmediate(rock.GetComponent<Collider>());
                        rock.transform.SetParent(Root.transform, false);
                        rock.transform.localPosition = new Vector3(px + side * 0.12f, py + 0.14f, sz);
                        rock.transform.localScale = new Vector3(0.53f, 0.32f, 0.44f);
                        BuildV7Primitives.SetMat(rock, BuildV7Palette.Get("stone"));
                        Reg(rock, 84f, 90f, PartAnim.Drop);
                    }
                }
            }
        }

        // ================= 阶段 6（90~100%）：雨棚、木桶、杂物 =================
        void BuildStage6()
        {
            var awning = BuildV7Primitives.Empty("SideAwning", Root.transform, Vector3.zero);
            float awX = -HW - 0.52f;
            float awZ = HD * 0.32f;
            var postMat = BuildV7Palette.Get("timberPost");
            foreach (float dz in new[] { -0.85f, 0.85f })
            {
                var pole = BuildV7Primitives.TimberPole("AwningPost", awning.transform,
                    new Vector3(awX - 0.52f, 0f, awZ + dz), new Vector3(awX - 0.52f, 1.22f, awZ + dz),
                    0.065f, postMat);
                pole.transform.SetParent(awning.transform, true);
            }
            var awMat = roofStyle == RoofStyle.Turf ? BuildV7Palette.Get("turf")
                : (roofStyle == RoofStyle.Bark ? BuildV7Palette.Get("barkA") : BuildV7Palette.Get("shingleA"));
            BuildV7Primitives.Box("AwningRoof", awning.transform,
                new Vector3(awX - 0.05f, 1.46f, awZ), new Vector3(1.3f, 0.12f, 2.1f), awMat,
                Quaternion.Euler(0f, 0f, 0.42f * Mathf.Rad2Deg));
            Reg(awning, 90f, 95f, PartAnim.Rise);

            var barrels = BuildV7Primitives.Empty("Barrels", Root.transform, Vector3.zero);
            BuildV7Primitives.Barrel("Barrel0", barrels.transform, new Vector3(-HW - 0.72f, 0.37f, awZ - 0.36f));
            BuildV7Primitives.Barrel("Barrel1", barrels.transform, new Vector3(-HW - 0.72f, 0.37f, awZ + 0.36f));
            BuildV7Primitives.Barrel("Barrel2", barrels.transform, new Vector3(-HW - 0.72f, 1.11f, awZ + 0.0f));
            Reg(barrels, 93f, 98f, PartAnim.Scale);

            var props = BuildV7Primitives.Empty("Props", Root.transform, Vector3.zero);
            BuildV7Primitives.Box("Crate", props.transform,
                new Vector3(HW - 0.52f, 0.26f, HD - 0.62f), new Vector3(0.62f, 0.52f, 0.62f),
                BuildV7Palette.Get("plankLight"));
            BuildV7Primitives.Box("Lantern", props.transform,
                new Vector3(0f, wallHeight - 0.2f, HD * 0.3f), new Vector3(0.22f, 0.3f, 0.22f),
                BuildV7Palette.Get("lantern"));
            Reg(props, 95f, 100f, PartAnim.Scale);
        }

        // ================= 进度刷新（蓝图虚影 / rise / drop / scale） =================
        public void UpdateBuildState(float pct, bool blueprintMode)
        {
            buildProgress = Mathf.Clamp(pct, 0f, 100f);
            isBlueprintMode = blueprintMode;

            var ghost = BuildV7Palette.Get("blueprintGhost");
            foreach (var part in parts)
            {
                if (part.obj == null) continue;
                bool unbuilt = buildProgress <= part.start;
                if (unbuilt)
                {
                    if (blueprintMode)
                    {
                        part.obj.SetActive(true);
                        part.obj.transform.localPosition = part.basePos;
                        part.obj.transform.localScale = part.baseScale;
                        for (int i = 0; i < part.renderers.Length; i++)
                        {
                            if (part.renderers[i] == null) continue;
                            part.renderers[i].sharedMaterial = ghost;
                            part.renderers[i].shadowCastingMode = ShadowCastingMode.Off;
                        }
                    }
                    else
                    {
                        part.obj.SetActive(false);
                    }
                }
                else
                {
                    part.obj.SetActive(true);
                    float localT = Mathf.Clamp01((buildProgress - part.start) / Mathf.Max(0.1f, part.end - part.start));
                    // 全程保持 100% 真实尺寸；用短距位移表现“落位”，尾段极短缓冲定格。
                    float ease = EaseLand(localT);
                    var t = part.obj.transform;
                    t.localScale = part.baseScale;   // 不再从小变大，也不闪现
                    switch (part.anim)
                    {
                        case PartAnim.Rise:   // 立柱/墙板：从正上方短距落下
                            t.localPosition = part.basePos + new Vector3(0f, (1f - ease) * LandDrop, 0f);
                            break;
                        case PartAnim.Drop:   // 屋瓦：从外上方落入
                            t.localPosition = part.basePos + new Vector3((1f - ease) * LandOut * 0.35f,
                                (1f - ease) * LandDrop, (1f - ease) * LandOut * 0.35f);
                            break;
                        default:              // 梁/绳结/杂物：从外侧水平滑入
                            t.localPosition = part.basePos + new Vector3((1f - ease) * LandOut,
                                (1f - ease) * LandDrop * 0.35f, 0f);
                            break;
                    }
                    for (int i = 0; i < part.renderers.Length; i++)
                    {
                        if (part.renderers[i] == null) continue;
                        part.renderers[i].sharedMaterial = part.origMats[i];
                        part.renderers[i].shadowCastingMode = ShadowCastingMode.On;
                    }

                    // 落位完成（短距位移到位）时，附带一次轻微木屑/尘土反馈
                    if (localT >= 1f - 0.001f && !part.dustFired)
                    {
                        part.dustFired = true;
                        SpawnDust(part.obj.transform.position, part.anim == PartAnim.Drop ? 9 : 7);
                    }
                }
            }

            if (BlueprintGrid != null) BlueprintGrid.SetVisible(blueprintMode);
        }

        // 落位缓动：easeOutCubic 平滑接近，末段极轻过冲回弹形成"咔哒"定格（全程无缩放）
        static float EaseLand(float t)
        {
            t = Mathf.Clamp01(t);
            float e = 1f - Mathf.Pow(1f - t, 3f);
            if (t > 1f - LandHold)
            {
                float k = (t - (1f - LandHold)) / LandHold;   // 0→1
                e += Mathf.Sin(k * Mathf.PI) * 0.02f;         // 轻过冲后回到 1
            }
            return e;
        }

        void SpawnDust(Vector3 worldPos, int count)
        {
            var dustMat = BuildV7Palette.Get("dust");
            var chipMat = BuildV7Palette.Get("chip");
            for (int i = 0; i < count; i++)
            {
                var go = GameObject.CreatePrimitive(PrimitiveType.Sphere);
                DestroyImmediate(go.GetComponent<Collider>());
                go.name = i % 3 == 0 ? "Chip" : "Dust";
                go.transform.SetParent(Root.transform, false);
                go.transform.position = worldPos + new Vector3(
                    Random.Range(-0.12f, 0.12f), Random.Range(-0.06f, 0.08f), Random.Range(-0.12f, 0.12f));
                float s = Random.Range(0.05f, 0.11f);
                go.transform.localScale = Vector3.one * s;
                go.GetComponent<MeshRenderer>().sharedMaterial = (i % 3 == 0) ? chipMat : dustMat;
                go.GetComponent<MeshRenderer>().shadowCastingMode = ShadowCastingMode.Off;
                _dust.Add(new DustParticle
                {
                    t = go.transform,
                    vel = new Vector3(Random.Range(-0.7f, 0.7f), Random.Range(0.5f, 1.3f), Random.Range(-0.7f, 0.7f)),
                    life = 0f,
                    ttl = Random.Range(0.6f, 1.0f),
                    size0 = s
                });
            }
        }

        // 由导演 Step 以固定 dt 驱动，保证录制确定性
        public void TickDust(float dt)
        {
            if (_dust.Count == 0) return;
            for (int i = _dust.Count - 1; i >= 0; i--)
            {
                var p = _dust[i];
                if (p.t == null) { _dust.RemoveAt(i); continue; }
                p.life += dt;
                float k = p.life / p.ttl;
                if (k >= 1f)
                {
                    DestroyImmediate(p.t.gameObject);
                    _dust.RemoveAt(i);
                    continue;
                }
                p.vel.y -= 2.4f * dt;                    // 轻重力
                p.t.position += p.vel * dt;
                float s = p.size0 * (1f - k) * (1f - k * 0.3f);   // 逐渐消散
                p.t.localScale = Vector3.one * Mathf.Max(0.001f, s);
            }
        }

        /// <summary>完工后按材质合并静态网格，保留铰链门独立可动。</summary>
        public void FinalizeAndCombineStaticMeshes()
        {
            if (_combined) return;
            _combined = true;

            var byMat = new Dictionary<Material, List<CombineInstance>>();
            foreach (var part in parts)
            {
                if (part.dynamic || part.obj == null) continue;
                foreach (var r in part.renderers)
                {
                    if (r == null) continue;
                    var mf = r.GetComponent<MeshFilter>();
                    if (mf == null || mf.sharedMesh == null) continue;
                    var mat = r.sharedMaterial;
                    if (mat == null) continue;
                    if (!byMat.TryGetValue(mat, out var list))
                    {
                        list = new List<CombineInstance>();
                        byMat[mat] = list;
                    }
                    list.Add(new CombineInstance
                    {
                        mesh = mf.sharedMesh,
                        transform = Root.transform.worldToLocalMatrix * r.transform.localToWorldMatrix
                    });
                }
            }

            foreach (var kv in byMat)
            {
                var go = new GameObject("Combined_" + kv.Key.name);
                go.transform.SetParent(Root.transform, false);
                var mesh = new Mesh { name = "CombinedMesh", indexFormat = UnityEngine.Rendering.IndexFormat.UInt32 };
                mesh.CombineMeshes(kv.Value.ToArray(), true, true);
                go.AddComponent<MeshFilter>().sharedMesh = mesh;
                var mr = go.AddComponent<MeshRenderer>();
                mr.sharedMaterial = kv.Key;
                mr.shadowCastingMode = ShadowCastingMode.On;
                mr.receiveShadows = true;
            }

            foreach (var part in parts)
            {
                if (part.dynamic || part.obj == null) continue;
                DestroyImmediate(part.obj);
            }
            parts.RemoveAll(p => !p.dynamic && (p.obj == null || p.obj.Equals(null)));
        }
    }
}
