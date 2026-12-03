using UnityEngine;
using SteamTrain.Core;

namespace SteamTrain.UnityView
{
    /// <summary>
    /// 港口与机场场景装配（1:1 对齐 js_demo/蒸汽火车v2.1 的 port.js / airport.js）：
    /// 南部集装箱深水港（码头坪、护岸、4 台红色岸桥、彩色堆场、2 艘货轮）
    /// 中央东侧货运机场（跑道、滑行道、机库、空管塔台、ULD 堆垛、2 架货运机）。
    /// 全部程序化方块/圆柱，沿用火车 Demo 的哑光柔彩材质。
    /// </summary>
    public static class SteamPortAirportBuilder
    {
        const float Y = 2.4f; // 站场统一台地高度

        static Material M(Color c, float smooth = 0.12f, float metallic = 0.02f) => SteamTrainConfig.CreateMatteMaterial(c, smooth, metallic);
        static Material Glow(Color c) => SteamTrainConfig.CreateUnlitColorMaterial(c);

        static GameObject Box(Transform p, string name, Vector3 pos, Vector3 size, Material m, bool shadow = true)
        {
            var go = GameObject.CreatePrimitive(PrimitiveType.Cube);
            go.name = name;
            go.transform.SetParent(p, false);
            go.transform.localPosition = pos;
            go.transform.localScale = size;
            if (!shadow) go.GetComponent<MeshRenderer>().shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
            Object.Destroy(go.GetComponent<Collider>());
            go.GetComponent<MeshRenderer>().sharedMaterial = m;
            return go;
        }

        static GameObject BoxRot(Transform p, string name, Vector3 pos, Vector3 size, Vector3 euler, Material m)
        {
            var go = Box(p, name, pos, size, m);
            go.transform.localRotation = Quaternion.Euler(euler);
            return go;
        }

        static GameObject Cyl(Transform p, string name, Vector3 pos, float diameter, float height, Material m)
        {
            var go = GameObject.CreatePrimitive(PrimitiveType.Cylinder);
            go.name = name;
            go.transform.SetParent(p, false);
            go.transform.localPosition = pos;
            go.transform.localScale = new Vector3(diameter, height * 0.5f, diameter);
            Object.Destroy(go.GetComponent<Collider>());
            go.GetComponent<MeshRenderer>().sharedMaterial = m;
            return go;
        }

        static GameObject Ball(Transform p, string name, Vector3 pos, float d, Material m)
        {
            var go = GameObject.CreatePrimitive(PrimitiveType.Sphere);
            go.name = name;
            go.transform.SetParent(p, false);
            go.transform.localPosition = pos;
            go.transform.localScale = Vector3.one * d;
            Object.Destroy(go.GetComponent<Collider>());
            go.GetComponent<MeshRenderer>().sharedMaterial = m;
            return go;
        }

        static readonly Color[] BoxColors =
        {
            SteamTrainConfig.Hex("#e8743b"), SteamTrainConfig.Hex("#2f80ed"), SteamTrainConfig.Hex("#27ae60"),
            SteamTrainConfig.Hex("#f2be3c"), SteamTrainConfig.Hex("#b83c38"), SteamTrainConfig.Hex("#9b51e0"),
            SteamTrainConfig.Hex("#56ccf2"), SteamTrainConfig.Hex("#6fcf97")
        };

        /* ============================ 港口 ============================ */
        public static GameObject CreatePort(Transform parent)
        {
            var root = new GameObject("CargoPort");
            root.transform.SetParent(parent, false);

            var concrete = M(SteamTrainConfig.Hex("#c8c7c0"), 0.10f);
            var wallMat = M(SteamTrainConfig.Hex("#8e8d86"), 0.14f);
            var yellow = M(SteamTrainConfig.Hex("#ebb949"), 0.14f);
            var steel = M(SteamTrainConfig.Hex("#4b5560"), 0.30f, 0.35f);
            var craneRed = M(SteamTrainConfig.Hex("#b83c38"), 0.16f);
            var dark = M(SteamTrainConfig.Hex("#2b2e33"), 0.2f);
            var white = M(SteamTrainConfig.Hex("#ecebe6"), 0.16f);

            // 1. 码头坪 + 护岸墙
            Box(root.transform, "QuayApron", new Vector3(0f, Y - 0.25f, 178f), new Vector3(148f, 0.5f, 38f), concrete, false);
            Box(root.transform, "SeaWall", new Vector3(0f, Y - 2.85f, 196.6f), new Vector3(148.4f, 5.2f, 1.8f), wallMat);
            Box(root.transform, "SafetyLine", new Vector3(0f, Y + 0.03f, 193.4f), new Vector3(146f, 0.06f, 0.55f), yellow, false);
            Box(root.transform, "SafetyLine2", new Vector3(0f, Y + 0.03f, 191.2f), new Vector3(146f, 0.06f, 0.2f), yellow, false);

            // 岸桥行走钢轨
            Box(root.transform, "CraneRailA", new Vector3(0f, Y + 0.09f, 190.5f), new Vector3(136f, 0.12f, 0.3f), steel, false);
            Box(root.transform, "CraneRailB", new Vector3(0f, Y + 0.09f, 195.5f), new Vector3(136f, 0.12f, 0.3f), steel, false);

            // 系缆桩
            for (int i = -6; i <= 6; i++)
                Cyl(root.transform, "Bollard", new Vector3(i * 11f, Y + 0.35f, 195.2f), 0.7f, 0.7f, steel);

            // 2. 4 台红色岸桥
            float[] craneX = { -45f, -24f, 24f, 45f };
            for (int i = 0; i < craneX.Length; i++)
                BuildCrane(root.transform, craneX[i], craneRed, steel, dark, white, yellow);

            // 3. 彩色集装箱堆场（西侧进口 / 东侧出口）
            BuildYard(root.transform, -56f, 1);
            BuildYard(root.transform, 12f, 4);

            // 4. 两艘货轮（一艘满载靠泊卸货，一艘空载待装）
            BuildShip(root.transform, "InboundShip", -35f, 207f, 168f, 0.62f, SteamTrainConfig.Hex("#2f3d4d"));
            BuildShip(root.transform, "OutboundShip", 35f, 208f, 12f, 0.18f, SteamTrainConfig.Hex("#3d444a"));

            return root;
        }

        static void BuildCrane(Transform p, float x, Material red, Material steel, Material dark, Material white, Material yellow)
        {
            var g = new GameObject("GantryCrane_" + Mathf.RoundToInt(x));
            g.transform.SetParent(p, false);

            // 四条支腿（骑在两条岸桥轨上）
            for (int sx = -1; sx <= 1; sx += 2)
            {
                for (int sz = -1; sz <= 1; sz += 2)
                {
                    Box(g.transform, "Leg", new Vector3(x + sx * 4.6f, Y + 4.5f, 193f + sz * 2.5f),
                        new Vector3(0.85f, 9f, 0.85f), red);
                }
                Box(g.transform, "LegBrace", new Vector3(x + sx * 4.6f, Y + 2.2f, 193f),
                    new Vector3(0.55f, 0.55f, 5.4f), red);
            }
            // 顶部主梁 + 前后伸臂
            Box(g.transform, "Girder", new Vector3(x, Y + 9.65f, 193f), new Vector3(12.6f, 1.1f, 1.25f), red);
            Box(g.transform, "Boom", new Vector3(x, Y + 9.65f, 200.2f), new Vector3(1.15f, 1.0f, 13.4f), red);
            Box(g.transform, "CounterBoom", new Vector3(x, Y + 9.65f, 187.4f), new Vector3(1.15f, 1.0f, 8.2f), red);
            Box(g.transform, "Apex", new Vector3(x, Y + 11.4f, 193f), new Vector3(1.0f, 2.6f, 1.0f), red);
            // 斜拉杆
            BoxRot(g.transform, "TieA", new Vector3(x, Y + 10.4f, 197.6f), new Vector3(0.28f, 0.28f, 7.4f),
                new Vector3(28f, 0f, 0f), steel);
            BoxRot(g.transform, "TieB", new Vector3(x, Y + 10.4f, 188.4f), new Vector3(0.28f, 0.28f, 5.2f),
                new Vector3(-30f, 0f, 0f), steel);

            // 司机室 + 小车 + 吊具
            Box(g.transform, "Cab", new Vector3(x - 3.6f, Y + 7.5f, 193f), new Vector3(2.4f, 2.2f, 2.6f), white);
            Box(g.transform, "CabGlass", new Vector3(x - 4.75f, Y + 7.7f, 193f), new Vector3(0.12f, 1.1f, 2.2f), dark, false);
            Box(g.transform, "Trolley", new Vector3(x, Y + 8.85f, 198.2f), new Vector3(1.9f, 0.7f, 1.9f), steel);
            Box(g.transform, "CableL", new Vector3(x - 0.8f, Y + 6.6f, 198.2f), new Vector3(0.08f, 4.4f, 0.08f), dark, false);
            Box(g.transform, "CableR", new Vector3(x + 0.8f, Y + 6.6f, 198.2f), new Vector3(0.08f, 4.4f, 0.08f), dark, false);
            Box(g.transform, "Spreader", new Vector3(x, Y + 4.3f, 198.2f), new Vector3(4.2f, 0.32f, 2.3f), yellow);
        }

        static void BuildYard(Transform p, float startX, int seed)
        {
            var root = new GameObject("ContainerYard");
            root.transform.SetParent(p, false);
            int idx = 0;
            for (int tier = 0; tier < 3; tier++)
            {
                for (int row = 0; row < 4; row++)
                {
                    for (int col = 0; col < 4; col++)
                    {
                        idx++;
                        if ((idx * 7 + seed) % 10 < 3) continue;              // 留出空位，堆场不呆板
                        if (tier == 2 && (idx + seed) % 3 != 0) continue;     // 第三层只堆一部分
                        var mat = M(BoxColors[(idx * 5 + seed) % BoxColors.Length], 0.16f);
                        Box(root.transform, "Container",
                            new Vector3(startX + col * 11.2f + (row % 2) * 4.5f, Y + 1.05f + tier * 1.9f, 177.2f + row * 3.1f),
                            new Vector3(4.1f, 1.85f, 2.15f), mat);
                    }
                }
            }
        }

        static void BuildShip(Transform p, string name, float x, float z, float yaw, float load, Color hullColor)
        {
            var g = new GameObject(name);
            g.transform.SetParent(p, false);
            g.transform.localPosition = new Vector3(x, 0f, z);
            g.transform.localRotation = Quaternion.Euler(0f, yaw, 0f);

            var hull = M(hullColor, 0.22f);
            var deck = M(SteamTrainConfig.Hex("#5a5c5e"), 0.18f);
            var white = M(SteamTrainConfig.Hex("#e6e5e0"), 0.16f);
            var glass = M(SteamTrainConfig.Hex("#294251"), 0.25f);
            var funnel = M(SteamTrainConfig.Hex("#b83c38"), 0.18f);

            // 船体 + 艏部
            Box(g.transform, "Hull", new Vector3(0f, 1.05f, 0f), new Vector3(30f, 3.6f, 9f), hull);
            BoxRot(g.transform, "Bow", new Vector3(16.2f, 1.05f, 0f), new Vector3(5.5f, 3.6f, 9f), new Vector3(0f, 45f, 0f), hull);
            Box(g.transform, "Deck", new Vector3(0f, 2.95f, 0f), new Vector3(29f, 0.3f, 8.6f), deck);

            // 甲板集装箱
            int cols = 5, rows = 2;
            for (int c = 0; c < cols; c++)
            {
                for (int r = 0; r < rows; r++)
                {
                    if (c / (float)cols > load) continue;
                    var mat = M(BoxColors[(c * 3 + r * 5 + 2) % BoxColors.Length], 0.16f);
                    Box(g.transform, "ShipContainer", new Vector3(-7.5f + c * 4.4f, 4.05f, -2.1f + r * 4.2f),
                        new Vector3(4.1f, 1.85f, 2.15f), mat);
                    if ((c + r) % 3 == 0)
                        Box(g.transform, "ShipContainer2", new Vector3(-7.5f + c * 4.4f, 5.95f, -2.1f + r * 4.2f),
                            new Vector3(4.1f, 1.85f, 2.15f), mat);
                }
            }

            // 尾部驾驶楼 + 烟囱
            Box(g.transform, "Bridge", new Vector3(-12.6f, 6.1f, 0f), new Vector3(5.6f, 6.4f, 7.6f), white);
            Box(g.transform, "BridgeGlass", new Vector3(-12.6f, 8.1f, 0f), new Vector3(5.75f, 1.3f, 7.75f), glass, false);
            Cyl(g.transform, "Funnel", new Vector3(-13.4f, 10.6f, 0f), 2.2f, 3.4f, funnel);
            Box(g.transform, "Mast", new Vector3(-15.2f, 12.2f, 0f), new Vector3(0.25f, 5.2f, 0.25f), white, false);
            Ball(g.transform, "MastLight", new Vector3(-15.2f, 14.9f, 0f), 0.5f, Glow(SteamTrainConfig.Hex("#ff5a4e")));
        }

        /* ============================ 机场 ============================ */
        public static GameObject CreateAirport(Transform parent)
        {
            var root = new GameObject("CargoAirport");
            root.transform.SetParent(parent, false);

            const float cx = 34f;
            const float runwayZ = -40f;
            const float apronZ = -23f;

            var asphalt = M(SteamTrainConfig.Hex("#3f464f"), 0.18f);
            var concrete = M(SteamTrainConfig.Hex("#c9c8c0"), 0.12f);
            var white = M(SteamTrainConfig.Hex("#f3f4f6"), 0.14f);
            var yellow = M(SteamTrainConfig.Hex("#f2be3c"), 0.14f);
            var hangarWall = M(SteamTrainConfig.Hex("#e7e4da"), 0.12f);
            var hangarRoof = M(SteamTrainConfig.Hex("#4b6884"), 0.22f);
            var glass = M(SteamTrainConfig.Hex("#4cb8d8"), 0.30f, 0.25f);
            var warmLight = Glow(SteamTrainConfig.Hex("#ffe484"));
            var blueLight = Glow(SteamTrainConfig.Hex("#38e8ff"));

            // 1. 混凝土停机坪 + 主跑道
            Box(root.transform, "ApronPad", new Vector3(cx, Y - 0.17f, -31f), new Vector3(108f, 0.34f, 34f), concrete, false);
            Box(root.transform, "Runway", new Vector3(cx, Y + 0.05f, runwayZ), new Vector3(104f, 0.22f, 13.5f), asphalt, false);

            // 跑道端头斑马线 + 中线虚线
            for (int e = -1; e <= 1; e += 2)
            {
                for (int k = -4; k <= 4; k++)
                {
                    Box(root.transform, "ThresholdBar", new Vector3(cx + e * 46f, Y + 0.18f, runwayZ + k * 1.8f),
                        new Vector3(5.2f, 0.05f, 0.75f), white, false);
                }
            }
            for (int dx = -36; dx <= 36; dx += 8)
            {
                Box(root.transform, "CenterDash", new Vector3(cx + dx, Y + 0.18f, runwayZ),
                    new Vector3(4.2f, 0.05f, 0.45f), white, false);
            }
            // 跑道边灯
            for (int dx = -48; dx <= 48; dx += 12)
            {
                for (int s = -1; s <= 1; s += 2)
                {
                    Ball(root.transform, "EdgeLight", new Vector3(cx + dx, Y + 0.35f, runwayZ + s * 7.2f), 0.42f,
                        Mathf.Abs(dx) >= 48 ? blueLight : warmLight);
                }
            }

            // 2. 平行滑行道 + 两条联络道 + 停机位黄线
            Box(root.transform, "Taxiway", new Vector3(cx, Y + 0.04f, apronZ), new Vector3(82f, 0.18f, 5.2f), asphalt, false);
            for (int s = -1; s <= 1; s += 2)
            {
                Box(root.transform, "TaxiConnector", new Vector3(cx + s * 34f, Y + 0.04f, (runwayZ + apronZ) * 0.5f),
                    new Vector3(5.5f, 0.18f, 16f), asphalt, false);
            }
            for (int s = -1; s <= 1; s += 2)
            {
                Box(root.transform, "GateMark", new Vector3(cx + s * 24f, Y + 0.16f, apronZ), new Vector3(20f, 0.05f, 0.45f), yellow, false);
                Box(root.transform, "GateStop", new Vector3(cx + s * 24f + 8f, Y + 0.16f, apronZ), new Vector3(0.45f, 0.05f, 7.5f), yellow, false);
            }

            // 3. 货运机库 + ULD 集装箱堆垛
            Box(root.transform, "HangarBody", new Vector3(cx - 2f, Y + 3.2f, -14.8f), new Vector3(24f, 6.4f, 9.2f), hangarWall);
            Box(root.transform, "HangarRoof", new Vector3(cx - 2f, Y + 6.7f, -14.8f), new Vector3(25.2f, 0.9f, 10.4f), hangarRoof);
            Box(root.transform, "HangarRidge", new Vector3(cx - 2f, Y + 7.35f, -14.8f), new Vector3(25.6f, 0.35f, 1.0f), hangarRoof);
            Box(root.transform, "HangarDoor", new Vector3(cx - 2f, Y + 2.6f, -10.1f), new Vector3(11f, 5.2f, 0.3f), hangarRoof, false);
            for (int i = 0; i < 8; i++)
            {
                var mat = M(BoxColors[i % BoxColors.Length], 0.16f);
                Box(root.transform, "ULD", new Vector3(cx - 26f + (i % 4) * 3.4f, Y + 0.95f + (i / 4) * 1.75f, -16.2f),
                    new Vector3(2.6f, 1.7f, 2.0f), mat);
            }

            // 4. 空管塔台（带雷达 + 红色防撞信标）
            Cyl(root.transform, "TowerShaft", new Vector3(cx + 24f, Y + 7f, -15.5f), 3.4f, 14f, hangarWall);
            Cyl(root.transform, "TowerCabBase", new Vector3(cx + 24f, Y + 14.3f, -15.5f), 5.6f, 1.4f, hangarRoof);
            Cyl(root.transform, "TowerCab", new Vector3(cx + 24f, Y + 16.2f, -15.5f), 6.4f, 2.6f, glass);
            Cyl(root.transform, "TowerRoof", new Vector3(cx + 24f, Y + 17.7f, -15.5f), 7.2f, 0.55f, hangarRoof);
            Box(root.transform, "RadarBar", new Vector3(cx + 24f, Y + 18.8f, -15.5f), new Vector3(3.6f, 0.35f, 0.4f), white);
            Ball(root.transform, "Beacon", new Vector3(cx + 24f, Y + 19.6f, -15.5f), 0.55f, Glow(SteamTrainConfig.Hex("#ff3b4e")));

            // 5. 两架货运机（一架在 A 位装卸，一架在 B 位待发）
            BuildPlane(root.transform, new Vector3(cx - 24f, Y, apronZ - 1f), 180f, SteamTrainConfig.Hex("#2f80ed"));
            BuildPlane(root.transform, new Vector3(cx + 24f, Y, apronZ - 1f), 0f, SteamTrainConfig.Hex("#e85d3b"));

            return root;
        }

        static void BuildPlane(Transform p, Vector3 origin, float yaw, Color stripeColor)
        {
            var g = new GameObject("CargoPlane");
            g.transform.SetParent(p, false);
            g.transform.localPosition = origin;
            g.transform.localRotation = Quaternion.Euler(0f, yaw, 0f);

            var body = M(SteamTrainConfig.Hex("#eef0f2"), 0.20f);
            var stripe = M(stripeColor, 0.18f);
            var dark = M(SteamTrainConfig.Hex("#2e3338"), 0.2f);
            var metal = M(SteamTrainConfig.Hex("#8d949b"), 0.35f, 0.4f);

            Box(g.transform, "Fuselage", new Vector3(0f, 2.25f, 0f), new Vector3(20f, 2.6f, 2.7f), body);
            Box(g.transform, "Nose", new Vector3(10.8f, 2.55f, 0f), new Vector3(1.9f, 2.2f, 2.3f), body);
            Box(g.transform, "Cockpit", new Vector3(10.5f, 3.2f, 0f), new Vector3(0.4f, 0.9f, 1.7f), dark, false);
            Box(g.transform, "Stripe", new Vector3(0f, 2.25f, 0f), new Vector3(20.1f, 0.5f, 2.75f), stripe, false);

            Box(g.transform, "Wing", new Vector3(0.8f, 2.25f, 0f), new Vector3(3.6f, 0.4f, 26f), body);
            Box(g.transform, "TailFin", new Vector3(-9.6f, 4.6f, 0f), new Vector3(0.4f, 4.2f, 3.6f), stripe);
            Box(g.transform, "TailPlane", new Vector3(-9.6f, 2.9f, 0f), new Vector3(2.8f, 0.3f, 7f), body);

            for (int s = -1; s <= 1; s += 2)
            {
                Box(g.transform, "Engine", new Vector3(1.8f, 1.55f, s * 7.6f), new Vector3(4.2f, 1.6f, 1.6f), metal);
                Box(g.transform, "EngineCowl", new Vector3(3.9f, 1.55f, s * 7.6f), new Vector3(0.45f, 1.75f, 1.75f), dark, false);
            }
            // 起落架
            Cyl(g.transform, "Gear", new Vector3(1.6f, 0.45f, 0f), 0.55f, 0.9f, dark);
            for (int s = -1; s <= 1; s += 2)
                Box(g.transform, "GearLeg", new Vector3(0.4f, 0.85f, s * 2.2f), new Vector3(0.3f, 1.7f, 0.3f), metal);
        }
    }
}
