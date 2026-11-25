// BuildV7.1 · 16 款中世纪石木建筑（对照 medieval_building_pack_16.html buildAsset）
using System.Collections.Generic;
using UnityEngine;
using BuildV7;

namespace BuildV71
{
    public class MedievalAssetInfo
    {
        public string id, name, cost;
        public float w, d, h;
        public MedievalAssetInfo(string id, string name, float w, float d, float h, string cost)
        { this.id = id; this.name = name; this.w = w; this.d = d; this.h = h; this.cost = cost; }
    }

    public static class MedievalCatalog
    {
        public static readonly MedievalAssetInfo[] All =
        {
            new MedievalAssetInfo("01_l_cottage","01 L形木构民居",7.4f,6.4f,5.5f,"木材 34 · 石料 26 · 木瓦 28 · 玻璃 3"),
            new MedievalAssetInfo("02_stilt_gallery","02 高脚木廊仓库",7.6f,5.2f,6.4f,"木材 42 · 石料 24 · 木瓦 26 · 玻璃 2"),
            new MedievalAssetInfo("03_village_chapel","03 乡村石砌教堂",5.8f,8.6f,11.5f,"石料 68 · 木材 32 · 木瓦 34 · 青铜 12 · 玻璃 4"),
            new MedievalAssetInfo("04_manor_hall","04 三老虎窗庄园",11.2f,5.4f,6.8f,"木材 64 · 石料 40 · 木瓦 48 · 玻璃 9"),
            new MedievalAssetInfo("05_hip_cottage","05 四坡单层小屋",6.0f,5.6f,6.4f,"木材 26 · 石料 20 · 木瓦 22 · 玻璃 3"),
            new MedievalAssetInfo("06_stone_townhouse","06 石基二层镇屋",5.2f,6.2f,7.4f,"石料 60 · 木材 32 · 木瓦 26 · 玻璃 5"),
            new MedievalAssetInfo("07_watermill","07 水车磨坊",5.4f,6.4f,7.2f,"石料 38 · 木材 44 · 木瓦 26 · 铁件 8 · 玻璃 3"),
            new MedievalAssetInfo("08_tavern_shop","08 悬挑酒馆商铺",5.8f,5.6f,7.0f,"石料 52 · 木材 38 · 木瓦 24 · 铁件 6 · 玻璃 3"),
            new MedievalAssetInfo("09_stair_hip","09 侧梯石基四坡屋",6.4f,6.0f,8.0f,"石料 46 · 木材 38 · 木瓦 26 · 玻璃 4"),
            new MedievalAssetInfo("10_l_stone_manor","10 L形石基双层宅",7.8f,7.2f,7.5f,"石料 52 · 木材 48 · 木瓦 38 · 玻璃 4"),
            new MedievalAssetInfo("11_longhouse_barn","11 长条农舍仓库",8.8f,4.6f,4.7f,"木材 36 · 石料 12 · 木瓦 32 · 玻璃 3"),
            new MedievalAssetInfo("12_steep_farmhouse","12 高坡顶农庄屋",6.4f,7.2f,6.8f,"木材 40 · 石料 12 · 茅草 34 · 玻璃 3"),
            new MedievalAssetInfo("13_compact_l","13 紧凑L形小屋",6.6f,5.8f,5.2f,"木材 28 · 石料 24 · 木瓦 24 · 玻璃 1"),
            new MedievalAssetInfo("14_blacksmith","14 铁匠锻造铺",7.6f,6.4f,7.2f,"石料 70 · 木材 38 · 木瓦 28 · 铁件 14 · 玻璃 3"),
            new MedievalAssetInfo("15_twin_estate","15 双栋连体大宅",9.8f,5.8f,7.1f,"石料 58 · 木材 56 · 木瓦 42 · 玻璃 7"),
            new MedievalAssetInfo("16_chimney_stair","16 烟囱侧梯石木屋",6.2f,5.6f,6.2f,"石料 50 · 木材 34 · 木瓦 24 · 玻璃 2"),
        };
    }

    public class MedievalBuilding : ConstructableBuildingBase
    {
        public int assetIndex;

        public override void BuildGeometry()
        {
            var info = MedievalCatalog.All[Mathf.Clamp(assetIndex, 0, MedievalCatalog.All.Length - 1)];
            footprintW = info.w; footprintD = info.d; totalHeight = info.h;
            displayName = info.name; costLine = info.cost;
            var b = new MedievalBuilders(this);
            switch (info.id)
            {
                case "01_l_cottage": Build01(b); break;
                case "02_stilt_gallery": Build02(b); break;
                case "03_village_chapel": Build03(b); break;
                case "04_manor_hall": Build04(b); break;
                case "05_hip_cottage": Build05(b); break;
                case "06_stone_townhouse": Build06(b); break;
                case "07_watermill": Build07(b); break;
                case "08_tavern_shop": Build08(b); break;
                case "09_stair_hip": Build09(b); break;
                case "10_l_stone_manor": Build10(b); break;
                case "11_longhouse_barn": Build11(b); break;
                case "12_steep_farmhouse": Build12(b); break;
                case "13_compact_l": Build13(b); break;
                case "14_blacksmith": Build14(b); break;
                case "15_twin_estate": Build15(b); break;
                case "16_chimney_stair": Build16(b); break;
            }
        }

        static WallOpening Op(float u, float y0, float w, float h, string k) => new WallOpening(u, y0, w, h, k);

        void Build01(MedievalBuilders b)
        {
            b.HollowStoneStory(-0.5f, -0.7f, 6.2f, 3.6f, 0.45f, 0f, null, 1, 14);
            b.HollowStoneStory(1.2f, 1.6f, 3.6f, 2.4f, 0.45f, 0f, null, 6, 18);
            b.HollowTimberStory(-0.5f, -0.7f, 6.2f, 3.6f, 2.4f, 0.45f, MedievalBuilders.W(
                ("front", new[]{ Op(-1.8f,0.95f,0.9f,0.9f,"window") }),
                ("left", new[]{ Op(0f,0.95f,0.9f,0.9f,"window") })), 20, 44, 46, 65);
            b.HollowTimberStory(1.2f, 1.6f, 3.6f, 2.4f, 2.4f, 0.45f, MedievalBuilders.W(
                ("front", new[]{ Op(0.3f,0f,1.25f,2.05f,"door") }),
                ("right", new[]{ Op(0f,0.95f,0.85f,0.85f,"window") })), 26, 48, 50, 68);
            b.LayeredGableRoof(-0.5f, -0.7f, 3.6f, 6.4f, 2.35f, 2.85f, Mathf.PI * 0.5f, "shingle", false, 68, 86);
            b.LayeredGableRoof(1.2f, 1.5f, 3.6f, 2.8f, 2.35f, 2.85f, 0f, "shingle", false, 72, 88);
            b.ExteriorChimney(-4.55f, -0.7f, 0f, 5.6f, 88, 99, 1, 0);
        }

        void Build02(MedievalBuilders b)
        {
            b.HollowStoneStory(0, -0.5f, 6.4f, 3.4f, 2.1f, 0f, MedievalBuilders.W(
                ("front", new[]{ Op(-1.2f,0f,1.25f,1.9f,"door"), Op(1.4f,0.9f,0.85f,0.8f,"window") })), 1, 24);
            var deck = BuildV7Primitives.Box("Deck", Root.transform, new Vector3(0f, 2.18f, 0.3f),
                new Vector3(7.6f, 0.16f, 4.9f), BuildV7Palette.Get("floorWood"));
            Reg(deck, 24, 30);
            float[] pxs = { -3.6f, -1.8f, 0f, 1.8f, 3.6f };
            for (int i = 0; i < pxs.Length; i++)
            {
                var p = BuildV7Primitives.Box("DeckPost", Root.transform, new Vector3(pxs[i], 1.08f, 2.62f),
                    new Vector3(0.18f, 2.15f, 0.18f), BuildV7Palette.Get("timber"));
                Reg(p, 18, 26);
            }
            b.HollowTimberStory(0, -0.5f, 6.4f, 3.4f, 2.35f, 2.26f, MedievalBuilders.W(
                ("front", new[]{ Op(1.4f,0f,1.2f,2.0f,"door"), Op(-1.5f,0.95f,0.9f,0.85f,"window") })), 30, 48, 50, 68);
            b.LayeredHipRoof(0, -0.3f, 7.6f, 4.8f, 2.1f, 4.61f, 68, 87);
            var railL = BuildV7Primitives.Box("RailL", Root.transform, new Vector3(-0.91f, 2.68f, 2.68f),
                new Vector3(5.78f, 0.82f, 0.12f), BuildV7Palette.Get("timber"));
            Reg(railL, 88, 93);
            var railR = BuildV7Primitives.Box("RailR", Root.transform, new Vector3(3.51f, 2.68f, 2.68f),
                new Vector3(0.58f, 0.82f, 0.12f), BuildV7Palette.Get("timber"));
            Reg(railR, 89, 94);
            b.WoodenStairs(2.6f, 2.75f, 2.22f, 0, 1, false, 90, 99);
        }

        void Build03(MedievalBuilders b)
        {
            b.HollowStoneStory(0, 0, 4.8f, 7.6f, 3.2f, 0f, MedievalBuilders.W(
                ("front", new[]{ Op(0f,1.1f,1.0f,1.5f,"window") }),
                ("left", new[]{ Op(-1.4f,1.1f,0.8f,1.3f,"window"), Op(1.4f,1.1f,0.8f,1.3f,"window") }),
                ("right", new[]{ Op(-1.6f,0f,1.5f,2.15f,"arch") })), 1, 34);
            b.HollowStoneStory(3.2f, 1.6f, 1.8f, 2.4f, 2.35f, 0f, MedievalBuilders.W(
                ("left", new[]{ Op(0f,0f,1.5f,2.15f,"arch") }),
                ("right", new[]{ Op(0f,0f,1.3f,2.05f,"door") })), 22, 42);
            b.LayeredGableRoof(0, 0, 4.8f, 7.6f, 2.5f, 3.2f, 0f, "shingle", false, 64, 82);
            b.LayeredGableRoof(3.2f, 1.6f, 2.4f, 1.8f, 1.15f, 2.35f, Mathf.PI * 0.5f, "shingle", false, 74, 84);

            var towerBase = BuildV7Primitives.Box("TowerBase", Root.transform, new Vector3(0f, 5.75f, -1.8f),
                new Vector3(2.3f, 1.3f, 2.3f), BuildV7Palette.Get("stoneA"));
            Reg(towerBase, 84, 89);
            var belfry = new GameObject("Belfry");
            belfry.transform.SetParent(Root.transform, false);
            belfry.transform.localPosition = new Vector3(0f, 6.4f, -1.8f);
            for (int sx = -1; sx <= 1; sx += 2)
                for (int sz = -1; sz <= 1; sz += 2)
                    BuildV7Primitives.Box("Post", belfry.transform, new Vector3(sx * 0.95f, 1.1f, sz * 0.95f),
                        new Vector3(0.22f, 2.2f, 0.22f), BuildV7Palette.Get("timber"));
            BuildV7Primitives.Box("TopRing", belfry.transform, new Vector3(0f, 2.2f, 0f),
                new Vector3(2.3f, 0.22f, 2.3f), BuildV7Palette.Get("timber"));
            BuildV7Primitives.Box("Yoke", belfry.transform, new Vector3(0f, 1.9f, 0f),
                new Vector3(2.0f, 0.18f, 0.18f), BuildV7Palette.Get("timber"));
            Reg(belfry, 88, 94);

            var bellPivot = new GameObject("BellPivot");
            bellPivot.transform.SetParent(Root.transform, false);
            bellPivot.transform.localPosition = new Vector3(0f, 8.25f, -1.8f);
            var bell = GameObject.CreatePrimitive(PrimitiveType.Sphere);
            Object.DestroyImmediate(bell.GetComponent<Collider>());
            bell.name = "Bell";
            bell.transform.SetParent(bellPivot.transform, false);
            bell.transform.localPosition = new Vector3(0f, -0.45f, 0f);
            bell.transform.localScale = new Vector3(0.9f, 1.1f, 0.9f);
            BuildV7Primitives.SetMat(bell, BuildV7Palette.Get("bronze"));
            var clapper = GameObject.CreatePrimitive(PrimitiveType.Sphere);
            Object.DestroyImmediate(clapper.GetComponent<Collider>());
            clapper.transform.SetParent(bellPivot.transform, false);
            clapper.transform.localPosition = new Vector3(0f, -0.96f, 0f);
            clapper.transform.localScale = Vector3.one * 0.22f;
            BuildV7Primitives.SetMat(clapper, BuildV7Palette.Get("iron"));
            var bp = Reg(bellPivot, 92, 96, true); bp.dynamic = true;
            animatedBells.Add(bellPivot.transform);

            // 四棱锥尖顶：底落在钟楼顶框上沿，与四边平行对齐（禁 Cylinder / 禁 45° 歪斜）
            var spire = MedievalBuilders.CreatePyramid("Spire", Root.transform,
                new Vector3(0f, 8.65f, -1.8f), 1.28f, 3.1f, BuildV7Palette.Get("shingleA"), 0f);
            Reg(spire, 95, 99);
            var crossV = BuildV7Primitives.Box("CrossV", Root.transform, new Vector3(0f, 11.98f, -1.8f),
                new Vector3(0.08f, 0.55f, 0.08f), BuildV7Palette.Get("timber"));
            Reg(crossV, 97, 99);
            var crossH = BuildV7Primitives.Box("CrossH", Root.transform, new Vector3(0f, 12.05f, -1.8f),
                new Vector3(0.38f, 0.08f, 0.08f), BuildV7Palette.Get("timber"));
            Reg(crossH, 97, 99);
        }

        void Build04(MedievalBuilders b)
        {
            b.HollowStoneStory(0, 0, 10.6f, 4.8f, 0.5f, 0f, null, 1, 16);
            b.HollowTimberStory(0, 0, 10.6f, 4.8f, 2.4f, 0.5f, MedievalBuilders.W(
                ("front", new[]{ Op(-3.5f,0.95f,0.9f,0.9f,"window"), Op(-1.2f,0.95f,0.9f,0.9f,"window"),
                    Op(1.2f,0f,1.35f,2.1f,"door"), Op(3.6f,0.95f,0.9f,0.9f,"window") })), 18, 38, 40, 54);
            b.HollowTimberStory(0, 0, 10.8f, 5.0f, 2.2f, 2.9f, MedievalBuilders.W(
                ("front", new[]{ Op(-3.5f,0.85f,0.9f,0.9f,"window"), Op(0f,0.85f,0.9f,0.9f,"window"), Op(3.5f,0.85f,0.9f,0.9f,"window") })), 38, 52, 54, 68);
            b.LayeredGableRoof(0, 0, 5.0f, 10.8f, 2.2f, 5.1f, Mathf.PI * 0.5f, "shingle", false, 68, 86);
            float[] dxs = { -3.2f, 0f, 3.2f };
            for (int i = 0; i < dxs.Length; i++)
            {
                float dx = dxs[i];
                var dm = new GameObject("Dormer");
                dm.transform.SetParent(Root.transform, false);
                BuildV7Primitives.Box("Body", dm.transform, new Vector3(dx, 5.4f, 1.9f), new Vector3(1.45f, 1.25f, 1.35f), BuildV7Palette.Get("plaster"));
                BuildV7Primitives.Box("Win", dm.transform, new Vector3(dx, 5.4f, 2.58f), new Vector3(0.72f, 0.72f, 0.12f), BuildV7Palette.Get("glassPane"));
                // 迷你双坡顶：对称倾斜木瓦板 + 闭合三角山墙（禁止 Cylinder）
                float roofY = 6.15f;
                float slopeAng = 38f;
                BuildV7Primitives.Box("DormerRoofL", dm.transform, new Vector3(dx - 0.38f, roofY, 1.9f),
                    new Vector3(0.95f, 0.08f, 1.4f), BuildV7Palette.Get("shingleA"),
                    Quaternion.Euler(0f, 0f, slopeAng));
                BuildV7Primitives.Box("DormerRoofR", dm.transform, new Vector3(dx + 0.38f, roofY, 1.9f),
                    new Vector3(0.95f, 0.08f, 1.4f), BuildV7Palette.Get("shingleA"),
                    Quaternion.Euler(0f, 0f, -slopeAng));
                MedievalBuilders.CreateTriGable("DormerGable", dm.transform,
                    new Vector3(dx, 5.95f, 2.52f), 1.35f, 0.1f, 0.72f, BuildV7Palette.Get("plaster"));
                Reg(dm, 86 + i * 3, 95 + i);
            }
            b.ExteriorChimney(-6.28f, -0.6f, 0f, 7.2f, 88, 99, 1, 0);
        }

        void Build05(MedievalBuilders b)
        {
            b.HollowStoneStory(0, 0, 5.6f, 5.2f, 0.48f, 0f, null, 1, 16);
            b.HollowTimberStory(0, 0, 5.6f, 5.2f, 2.35f, 0.48f, MedievalBuilders.W(
                ("front", new[]{ Op(-1.3f,0.95f,0.9f,0.88f,"window"), Op(1.2f,0f,1.25f,2.05f,"door") }),
                ("left", new[]{ Op(0f,0.95f,0.9f,0.88f,"window") }),
                ("right", new[]{ Op(0f,0.95f,0.9f,0.88f,"window") })), 18, 44, 46, 66);
            b.LayeredHipRoof(0, 0, 6.0f, 5.6f, 2.1f, 2.83f, 68, 88);
            b.ExteriorChimney(0, 0, 5.18f, 6.45f, 90, 99, 0, 0);
        }

        void Build06(MedievalBuilders b)
        {
            b.HollowStoneStory(0, 0, 4.8f, 5.8f, 2.45f, 0f, MedievalBuilders.W(
                ("front", new[]{ Op(-1.1f,0.95f,0.85f,0.9f,"window"), Op(1.0f,0f,1.3f,2.1f,"door") }),
                ("right", new[]{ Op(0f,0.95f,0.9f,0.9f,"window") })), 1, 28);
            b.HollowTimberStory(0, 0, 5.2f, 6.2f, 2.35f, 2.45f, MedievalBuilders.W(
                ("front", new[]{ Op(-1.2f,0.85f,0.85f,0.9f,"window"), Op(1.2f,0.85f,0.85f,0.9f,"window") }),
                ("right", new[]{ Op(0f,0.85f,0.9f,0.9f,"window") })), 28, 48, 50, 68);
            b.LayeredGableRoof(0, 0, 5.2f, 6.2f, 2.5f, 4.8f, 0f, "shingle", false, 68, 88);
            b.ExteriorChimney(-3.58f, 0.4f, 0f, 7.6f, 88, 99, 1, 0);
        }

        void Build07(MedievalBuilders b)
        {
            b.HollowStoneStory(0, 0, 4.8f, 6.0f, 2.4f, 0f, MedievalBuilders.W(
                ("front", new[]{ Op(0.95f,0f,1.3f,2.05f,"door"), Op(-1.1f,0.95f,0.85f,0.85f,"window") })), 1, 28);
            b.HollowTimberStory(0, 0, 5.2f, 6.3f, 2.3f, 2.4f, MedievalBuilders.W(
                ("front", new[]{ Op(-1.1f,0.85f,0.85f,0.88f,"window"), Op(1.1f,0.85f,0.85f,0.88f,"window") })), 28, 48, 50, 68);
            b.LayeredGableRoof(0, 0, 5.2f, 6.3f, 2.45f, 4.7f, 0f, "shingle", false, 68, 88);
            var wheel = new GameObject("WaterWheel");
            wheel.transform.SetParent(Root.transform, false);
            wheel.transform.localPosition = new Vector3(-2.78f, 1.35f, 0.4f);
            var rim = GameObject.CreatePrimitive(PrimitiveType.Cylinder);
            Object.DestroyImmediate(rim.GetComponent<Collider>());
            rim.transform.SetParent(wheel.transform, false);
            rim.transform.localRotation = Quaternion.Euler(0f, 0f, 90f);
            rim.transform.localScale = new Vector3(2.5f, 0.14f, 2.5f);
            BuildV7Primitives.SetMat(rim, BuildV7Palette.Get("doorWood"));
            for (int k = 0; k < 8; k++)
            {
                var sp = BuildV7Primitives.Box("Spoke", wheel.transform, Vector3.zero,
                    new Vector3(0.16f, 2.45f, 0.14f), BuildV7Palette.Get("timber"),
                    Quaternion.Euler(k * 22.5f, 0f, 0f));
            }
            var wp = Reg(wheel, 88, 99, true); wp.dynamic = true;
            animatedWheels.Add(wheel.transform);
        }

        void Build08(MedievalBuilders b)
        {
            b.HollowStoneStory(-0.6f, 0, 4.2f, 5.2f, 2.4f, 0f, MedievalBuilders.W(
                ("front", new[]{ Op(0.2f,0f,1.3f,2.05f,"door"), Op(-1.2f,0.95f,0.8f,0.85f,"window") })), 1, 26);
            foreach (float pz in new[] { -2.4f, 2.4f })
            {
                var p = BuildV7Primitives.Box("JettyPost", Root.transform, new Vector3(2.55f, 1.2f, pz),
                    new Vector3(0.22f, 2.4f, 0.22f), BuildV7Palette.Get("timber"));
                Reg(p, 22, 30);
            }
            b.HollowTimberStory(0, 0, 5.6f, 5.5f, 2.3f, 2.4f, MedievalBuilders.W(
                ("front", new[]{ Op(-1.4f,0.85f,0.85f,0.88f,"window"), Op(1.3f,0.85f,1.0f,0.88f,"window") })), 28, 48, 50, 68);
            b.LayeredGableRoof(0, 0, 5.6f, 5.5f, 2.35f, 4.7f, 0f, "shingle", false, 68, 88);
            var sign = new GameObject("Sign");
            sign.transform.SetParent(Root.transform, false);
            BuildV7Primitives.Box("Arm", sign.transform, new Vector3(3.2f, 4.2f, 2.4f), new Vector3(1.1f, 0.1f, 0.1f), BuildV7Palette.Get("iron"));
            BuildV7Primitives.Box("Board", sign.transform, new Vector3(3.45f, 3.7f, 2.4f), new Vector3(0.8f, 0.65f, 0.08f), BuildV7Palette.Get("doorWood"));
            Reg(sign, 90, 99);
            b.ExteriorChimney(-3.78f, -0.8f, 0f, 7.2f, 88, 99, 1, 0);
        }

        void Build09(MedievalBuilders b)
        {
            b.HollowStoneStory(0, 0, 5.6f, 5.4f, 2.0f, 0f, MedievalBuilders.W(
                ("front", new[]{ Op(-1.1f,0.7f,0.85f,0.75f,"window"), Op(1.1f,0.7f,0.85f,0.75f,"window") })), 1, 26);
            b.HollowTimberStory(0, 0, 5.8f, 5.6f, 2.3f, 2.0f, MedievalBuilders.W(
                ("front", new[]{ Op(-1.2f,0.85f,0.85f,0.88f,"window"), Op(1.2f,0.85f,0.85f,0.88f,"window") }),
                ("left", new[]{ Op(0.4f,0f,1.2f,1.98f,"door") })), 28, 48, 50, 68);
            b.LayeredHipRoof(0, 0, 6.2f, 6.0f, 2.2f, 4.3f, 68, 88);
            b.ExteriorChimney(0, 0, 6.76f, 8.05f, 88, 96, 0, 0);
            b.WoodenStairs(-3.5f, 0.4f, 2.0f, 0, 1, true, 88, 99);
        }

        void Build10(MedievalBuilders b)
        {
            b.HollowStoneStory(-0.6f, -1.0f, 6.4f, 4.0f, 2.35f, 0f, MedievalBuilders.W(
                ("front", new[]{ Op(-1.6f,0.9f,0.9f,0.9f,"window") })), 1, 24);
            b.HollowStoneStory(1.4f, 1.8f, 3.8f, 3.2f, 2.35f, 0f, MedievalBuilders.W(
                ("front", new[]{ Op(0f,0f,1.3f,2.05f,"door") })), 8, 28);
            b.HollowTimberStory(-0.6f, -1.0f, 6.8f, 4.3f, 2.35f, 2.35f, MedievalBuilders.W(
                ("front", new[]{ Op(-1.8f,0.85f,0.9f,0.9f,"window") })), 28, 48, 50, 66);
            b.HollowTimberStory(1.4f, 1.8f, 4.1f, 3.5f, 2.35f, 2.35f, MedievalBuilders.W(
                ("front", new[]{ Op(0f,0.85f,0.95f,0.9f,"window") })), 32, 50, 52, 68);
            b.LayeredGableRoof(-0.6f, -1.0f, 4.3f, 6.8f, 2.4f, 4.7f, Mathf.PI * 0.5f, "shingle", false, 68, 86);
            b.LayeredGableRoof(1.4f, 1.6f, 4.1f, 3.8f, 2.4f, 4.7f, 0f, "shingle", false, 74, 92);
        }

        void Build11(MedievalBuilders b)
        {
            b.HollowStoneStory(0, 0, 8.4f, 4.2f, 0.45f, 0f, null, 1, 16);
            b.HollowTimberStory(0, 0, 8.4f, 4.2f, 2.35f, 0.45f, MedievalBuilders.W(
                ("front", new[]{ Op(-2.8f,0.95f,0.85f,0.88f,"window"), Op(-0.9f,0.95f,0.85f,0.88f,"window"),
                    Op(1.0f,0.95f,0.85f,0.88f,"window"), Op(2.8f,0f,1.3f,2.05f,"door") })), 18, 46, 48, 68);
            b.LayeredGableRoof(0, 0, 4.2f, 8.4f, 2.05f, 2.8f, Mathf.PI * 0.5f, "shingle", false, 68, 94);
        }

        void Build12(MedievalBuilders b)
        {
            b.HollowStoneStory(0, 0, 5.8f, 6.8f, 0.45f, 0f, null, 1, 16);
            b.HollowTimberStory(0, 0, 5.8f, 6.8f, 2.4f, 0.45f, MedievalBuilders.W(
                ("front", new[]{ Op(-1.3f,0.95f,0.9f,0.9f,"window"), Op(1.2f,0f,1.3f,2.05f,"door") }),
                ("left", new[]{ Op(-1.4f,0.95f,0.9f,0.9f,"window"), Op(1.4f,0.95f,0.9f,0.9f,"window") })), 18, 46, 48, 68);
            b.LayeredGableRoof(0, 0, 5.8f, 6.8f, 3.85f, 2.85f, 0f, "thatch", true, 68, 96);
        }

        void Build13(MedievalBuilders b)
        {
            b.HollowStoneStory(-0.5f, -0.6f, 5.4f, 3.4f, 0.45f, 0f, null, 1, 14);
            b.HollowStoneStory(0.9f, 1.4f, 3.2f, 2.2f, 0.45f, 0f, null, 6, 18);
            b.HollowTimberStory(-0.5f, -0.6f, 5.4f, 3.4f, 2.3f, 0.45f, MedievalBuilders.W(
                ("front", new[]{ Op(-1.4f,0.9f,0.85f,0.85f,"window") })), 20, 44, 46, 65);
            b.HollowTimberStory(0.9f, 1.4f, 3.2f, 2.2f, 2.3f, 0.45f, MedievalBuilders.W(
                ("front", new[]{ Op(0.15f,0f,1.2f,2.0f,"door") })), 26, 48, 50, 68);
            b.LayeredGableRoof(-0.5f, -0.6f, 3.4f, 5.6f, 2.15f, 2.75f, Mathf.PI * 0.5f, "shingle", false, 68, 86);
            b.LayeredGableRoof(0.9f, 1.3f, 3.2f, 2.6f, 2.15f, 2.75f, 0f, "shingle", false, 72, 88);
            b.ExteriorChimney(-4.18f, -0.6f, 0f, 5.3f, 88, 99, 1, 0);
        }

        void Build14(MedievalBuilders b)
        {
            b.HollowStoneStory(-1.0f, -0.4f, 4.6f, 5.2f, 2.4f, 0f, MedievalBuilders.W(
                ("front", new[]{ Op(-0.8f,0.95f,0.85f,0.85f,"window"), Op(0.9f,0f,1.25f,2.05f,"door") })), 1, 28);
            b.HollowTimberStory(-1.0f, -0.4f, 4.9f, 5.5f, 2.3f, 2.4f, MedievalBuilders.W(
                ("front", new[]{ Op(-1.0f,0.85f,0.85f,0.85f,"window"), Op(1.0f,0.85f,0.85f,0.85f,"window") })), 28, 48, 50, 68);
            b.LayeredGableRoof(-1.0f, -0.4f, 4.9f, 5.5f, 2.35f, 4.7f, 0f, "shingle", false, 68, 86);
            b.ExteriorChimney(2.45f, -0.6f, 0f, 7.6f, 84, 94, -1, 0);
            var hearth = BuildV7Primitives.Box("Hearth", Root.transform, new Vector3(2.8f, 0.52f, 1.2f),
                new Vector3(1.4f, 1.05f, 1.4f), BuildV7Palette.Get("stoneA"));
            Reg(hearth, 88, 93);
            var embers = BuildV7Primitives.Box("Embers", Root.transform, new Vector3(2.8f, 1.1f, 1.2f),
                new Vector3(0.9f, 0.14f, 0.9f), BuildV7Palette.Get("forgeGlow"));
            Reg(embers, 93, 96);
            foreach (var pz in new[] { new Vector2(1.9f, 2.7f), new Vector2(4.1f, 2.7f), new Vector2(4.1f, -0.3f) })
            {
                var p = BuildV7Primitives.Box("ForgePost", Root.transform, new Vector3(pz.x, 1.15f, pz.y),
                    new Vector3(0.2f, 2.3f, 0.2f), BuildV7Palette.Get("timber"));
                Reg(p, 90, 95);
            }
            var roof = BuildV7Primitives.Box("ForgeRoof", Root.transform, new Vector3(3.0f, 2.55f, 1.2f),
                new Vector3(2.8f, 0.16f, 3.8f), BuildV7Palette.Get("shingleA"), Quaternion.Euler(0f, 0f, -18f));
            Reg(roof, 94, 99);
        }

        void Build15(MedievalBuilders b)
        {
            b.HollowStoneStory(-2.7f, 0.2f, 3.8f, 5.2f, 2.25f, 0f, MedievalBuilders.W(
                ("front", new[]{ Op(0f,0.9f,0.85f,0.85f,"window") })), 1, 22);
            b.HollowStoneStory(2.6f, -0.2f, 4.0f, 5.0f, 2.25f, 0f, MedievalBuilders.W(
                ("front", new[]{ Op(0f,0.9f,0.85f,0.85f,"window") })), 6, 26);
            b.HollowStoneStory(0, 0.1f, 2.0f, 3.0f, 2.15f, 0f, MedievalBuilders.W(
                ("front", new[]{ Op(0f,0f,1.2f,1.98f,"door") })), 12, 28);
            b.HollowTimberStory(-2.7f, 0.2f, 4.1f, 5.4f, 2.25f, 2.25f, MedievalBuilders.W(
                ("front", new[]{ Op(-0.8f,0.85f,0.8f,0.85f,"window"), Op(0.8f,0.85f,0.8f,0.85f,"window") })), 28, 46, 48, 64);
            b.HollowTimberStory(2.6f, -0.2f, 4.3f, 5.2f, 2.25f, 2.25f, MedievalBuilders.W(
                ("front", new[]{ Op(-0.8f,0.85f,0.8f,0.85f,"window"), Op(0.8f,0.85f,0.8f,0.85f,"window") })), 32, 48, 50, 66);
            b.HollowTimberStory(0, 0.1f, 2.0f, 3.0f, 1.65f, 2.15f, MedievalBuilders.W(
                ("front", new[]{ Op(0f,0.5f,0.75f,0.75f,"window") })), 36, 50, 52, 68);
            b.LayeredGableRoof(-2.7f, 0.2f, 4.1f, 5.4f, 2.3f, 4.5f, 0f, "shingle", false, 68, 84);
            b.LayeredGableRoof(2.6f, -0.2f, 4.3f, 5.2f, 2.3f, 4.5f, 0f, "shingle", false, 72, 88);
            b.LayeredGableRoof(0, 0.1f, 3.0f, 2.4f, 1.3f, 3.8f, Mathf.PI * 0.5f, "shingle", false, 80, 94);
        }

        void Build16(MedievalBuilders b)
        {
            b.HollowStoneStory(0, 0, 5.4f, 4.8f, 2.1f, 0f, MedievalBuilders.W(
                ("front", new[]{ Op(0.8f,0f,1.25f,1.98f,"door") })), 1, 26);
            b.HollowTimberStory(0, 0, 5.7f, 5.1f, 2.2f, 2.1f, MedievalBuilders.W(
                ("front", new[]{ Op(0.8f,0.8f,0.9f,0.88f,"window"), Op(-1.4f,0.8f,0.85f,0.88f,"window") })), 28, 48, 50, 68);
            b.LayeredGableRoof(0, 0, 5.1f, 5.7f, 2.15f, 4.3f, Mathf.PI * 0.5f, "shingle", false, 68, 88);
            b.ExteriorChimney(-1.5f, 3.55f, 0f, 6.6f, 86, 96, 0, -1);
            b.WoodenStairs(-3.45f, 0.2f, 2.1f, 0, 1, true, 88, 99);
        }
    }
}
