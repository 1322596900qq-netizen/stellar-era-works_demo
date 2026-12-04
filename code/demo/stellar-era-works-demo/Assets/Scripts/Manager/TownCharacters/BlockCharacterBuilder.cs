using System.Collections.Generic;
using UnityEngine;

namespace Stellar.TownCharacters
{
    public class BlockPartMesh
    {
        public string key;        // legL / legR / armL / armR / torso / head
        public Mesh mesh;
        public Vector3 pivot;     // 关节位置（相对角色根）
        public bool isHead;
    }

    /// <summary>
    /// 方块人几何：1:1 复刻网页版 blockman.js（P=0.056m，32px≈1.79m），
    /// 5 个关节 + 躯干，含 53 职业的服装 / 背饰 / 头饰。
    /// </summary>
    public static class BlockCharacterBuilder
    {
        public const float P = 0.056f;

        static float PX(float n) { return n * P; }

        public static float Height(RoleDef role, bool chibi)
        {
            float legH = chibi ? 7.5f : 12f;
            float torsoH = chibi ? 9f : 12f;
            float headS = chibi ? 10.2f : 8f;
            return PX(legH + torsoH + headS);
        }

        public static List<BlockPartMesh> Build(RoleDef role, bool chibi, bool cuteFace)
        {
            var c = role.colors;
            var parts = new List<BlockPartMesh>(6);

            float legH = chibi ? 7.5f : 12f;
            float torsoH = chibi ? 9f : 12f;
            float armH = chibi ? 8.5f : 12f;
            float headS = chibi ? 10.2f : 8f;
            float waistY = legH;
            float neckY = legH + torsoH;
            float shoulderY = neckY;

            Color skin = TownRoleCatalog.Hex(c.skin);
            Color eye = TownRoleCatalog.Hex(c.eye);
            Color hair = TownRoleCatalog.Hex(c.hair);
            Color hat = TownRoleCatalog.Hex(c.hat);
            Color shirt = TownRoleCatalog.Hex(c.shirt);
            Color pants = TownRoleCatalog.Hex(c.pants);
            Color shoes = TownRoleCatalog.Hex(c.shoes);
            Color accent = TownRoleCatalog.Hex(c.accent);

            /* ---------- 1. 双腿 ---------- */
            float shoeH = chibi ? 2.4f : 3.0f;
            float pantH = legH - shoeH;
            for (int s = 0; s < 2; s++)
            {
                float sx = s == 0 ? -1f : 1f;
                var mb = new BlockMeshBuilder();
                mb.Box(PX(4), PX(1.6f), PX(4), 0, PX(0.8f), 0, pants);
                mb.Box(PX(4), PX(pantH), PX(4), 0, PX(-pantH * 0.5f), 0, pants);
                mb.Box(PX(4.2f), PX(shoeH), PX(4.5f), 0, PX(-(pantH + shoeH * 0.5f) + 0.1f), PX(0.14f), shoes);
                parts.Add(new BlockPartMesh
                {
                    key = s == 0 ? "legL" : "legR",
                    mesh = mb.ToMesh((s == 0 ? "legL_" : "legR_") + role.id),
                    pivot = new Vector3(sx * PX(2), PX(waistY), 0)
                });
            }

            /* ---------- 2. 双臂 ---------- */
            bool gloved = role.outfit == "hazmat" || role.outfit == "sci_suit" || role.outfit == "fusion_suit";
            Color handCol = gloved ? accent : skin;
            float sleeveH = armH * 0.48f;
            float skinH = armH - sleeveH;
            for (int s = 0; s < 2; s++)
            {
                float sx = s == 0 ? -1f : 1f;
                var mb = new BlockMeshBuilder();
                mb.Box(PX(4), PX(1.4f), PX(4), sx * PX(2), PX(-0.7f), 0, shirt, 0.94f);
                mb.Box(PX(4), PX(sleeveH), PX(4), sx * PX(2), PX(-sleeveH * 0.5f - 0.5f), 0, shirt, 0.94f);
                mb.Box(PX(3.8f), PX(skinH), PX(3.8f), sx * PX(2), PX(-(sleeveH + skinH * 0.5f) - 0.3f), 0, handCol);
                parts.Add(new BlockPartMesh
                {
                    key = s == 0 ? "armL" : "armR",
                    mesh = mb.ToMesh((s == 0 ? "armL_" : "armR_") + role.id),
                    pivot = new Vector3(sx * PX(4), PX(shoulderY), 0)
                });
            }

            /* ---------- 3. 躯干 + 服装 + 背饰 ---------- */
            var tb = new BlockMeshBuilder();
            tb.Box(PX(8), PX(torsoH), PX(4), 0, PX(torsoH * 0.5f), 0, shirt);
            tb.Box(PX(8.35f), PX(1.1f), PX(4.35f), 0, PX(torsoH - 0.8f), 0, shirt, 0.76f);
            tb.Box(PX(8.08f), PX(0.8f), PX(4.08f), 0, PX(0.4f), 0, shirt, 0.86f);
            AddOutfit(tb, role.outfit, torsoH, shirt, pants, shoes, accent);
            AddBackProp(tb, role.backProp, torsoH, hat, pants, shoes, accent);
            parts.Add(new BlockPartMesh
            {
                key = "torso",
                mesh = tb.ToMesh("torso_" + role.id),
                pivot = new Vector3(0, PX(waistY), 0)
            });

            /* ---------- 4. 头 + 脸 + 头饰 ---------- */
            var hb = new BlockMeshBuilder();
            hb.Box(PX(headS), PX(headS), PX(headS), 0, PX(headS * 0.5f), 0, skin);
            float hz = headS * 0.5f;
            float hs = headS / 8f;

            if (!cuteFace)
            {
                for (int s = 0; s < 2; s++)
                {
                    float sx = s == 0 ? -1f : 1f;
                    hb.Box(PX(1.8f * hs), PX(1.9f * hs), PX(0.45f), PX(sx * 2 * hs), PX(4.7f * hs), PX(hz + 0.02f), TownRoleCatalog.Hex("#f4f1e7"));
                    hb.Box(PX(0.95f * hs), PX(1.25f * hs), PX(0.5f), PX(sx * 2 * hs), PX(4.62f * hs), PX(hz + 0.16f), eye);
                }
                hb.Box(PX(2f * hs), PX(0.65f * hs), PX(0.45f), 0, PX(2.35f * hs), PX(hz + 0.04f), TownRoleCatalog.Hex("#8d5647"));
            }
            else
            {
                for (int s = 0; s < 2; s++)
                {
                    float sx = s == 0 ? -1f : 1f;
                    hb.Box(PX(1.15f * hs), PX(2.25f * hs), PX(0.42f), PX(sx * 1.95f * hs), PX(4.05f * hs), PX(hz + 0.06f), eye);
                    hb.Box(PX(0.38f * hs), PX(0.5f * hs), PX(0.16f), PX((sx * 1.95f - 0.22f) * hs), PX(4.6f * hs), PX(hz + 0.24f), TownRoleCatalog.Hex("#faf6ee"));
                }
            }

            string hg = role.headgear;
            bool noHair = hg == "astro_helmet" || hg == "helmet_frame" || hg == "clean_hood" || hg == "fur_hood";
            if (!noHair)
            {
                hb.Box(PX(headS + 0.4f), PX(1.4f * hs), PX(headS + 0.4f), 0, PX(headS - 0.65f * hs), PX(-0.1f), hair);
                hb.Box(PX(headS + 0.4f), PX(5f * hs), PX(1.1f * hs), 0, PX(4.5f * hs), PX(-(hz - 0.1f)), hair);
            }

            AddHeadgear(hb, hg, headS, hs, hat, hair, accent);
            parts.Add(new BlockPartMesh
            {
                key = "head",
                mesh = hb.ToMesh("head_" + role.id),
                pivot = new Vector3(0, PX(neckY), 0),
                isHead = true
            });

            return parts;
        }

        static void AddOutfit(BlockMeshBuilder b, string o, float H, Color shirt, Color pants, Color shoes, Color accent)
        {
            if (o == "belt" || o == "tunic")
            {
                b.Box(PX(8.35f), PX(1.4f), PX(4.3f), 0, PX(H * 0.16f), 0, shoes);
                b.Box(PX(1.6f), PX(1.6f), PX(0.5f), 0, PX(H * 0.16f), PX(2.15f), accent);
            }
            else if (o == "apron")
            {
                b.Box(PX(8.35f), PX(1.2f), PX(4.3f), 0, PX(H * 0.22f), 0, shoes);
                b.Box(PX(6.2f), PX(H * 0.72f), PX(0.55f), 0, PX(H * 0.24f), PX(2.15f), accent);
            }
            else if (o == "vest")
            {
                b.Box(PX(8.35f), PX(H * 0.68f), PX(4.35f), 0, PX(H * 0.56f), 0, accent, 0.95f);
                b.Box(PX(1.8f), PX(H * 0.7f), PX(0.25f), 0, PX(H * 0.56f), PX(2.22f), shirt);
            }
            else if (o == "overalls")
            {
                b.Box(PX(8.35f), PX(H * 0.52f), PX(4.3f), 0, PX(H * 0.26f), 0, pants);
                b.Box(PX(1.1f), PX(H * 0.44f), PX(0.4f), PX(-2.1f), PX(H * 0.72f), PX(2.1f), pants);
                b.Box(PX(1.1f), PX(H * 0.44f), PX(0.4f), PX(2.1f), PX(H * 0.72f), PX(2.1f), pants);
            }
            else if (o == "hi_vis")
            {
                b.Box(PX(8.4f), PX(1.3f), PX(4.4f), 0, PX(H * 0.56f), 0, accent);
                b.Box(PX(8.4f), PX(1.3f), PX(4.4f), 0, PX(H * 0.24f), 0, accent);
            }
            else if (o == "stripe")
            {
                b.Box(PX(8.2f), PX(1.2f), PX(4.2f), 0, PX(H * 0.68f), 0, accent);
                b.Box(PX(8.2f), PX(1.2f), PX(4.2f), 0, PX(H * 0.36f), 0, accent);
            }
            else if (o == "doctor_coat")
            {
                b.Box(PX(1.6f), PX(H * 0.88f), PX(0.35f), 0, PX(H * 0.48f), PX(2.12f), pants);
                b.Box(PX(1.8f), PX(0.6f), PX(0.35f), PX(2f), PX(H * 0.72f), PX(2.18f), accent);
                b.Box(PX(0.6f), PX(1.8f), PX(0.35f), PX(2f), PX(H * 0.72f), PX(2.18f), accent);
            }
            else if (o == "hazmat")
            {
                b.Box(PX(8.4f), PX(1.2f), PX(4.4f), 0, PX(H * 0.24f), 0, accent);
                b.Box(PX(2.4f), PX(2f), PX(0.45f), 0, PX(H * 0.66f), PX(2.15f), accent);
            }
            else if (o == "military" || o == "coat")
            {
                b.Box(PX(8.35f), PX(1.3f), PX(4.3f), 0, PX(H * 0.22f), 0, shoes);
                b.Box(PX(0.85f), PX(0.85f), PX(0.35f), PX(-1.4f), PX(H * 0.64f), PX(2.14f), accent);
                b.Box(PX(0.85f), PX(0.85f), PX(0.35f), PX(1.4f), PX(H * 0.64f), PX(2.14f), accent);
            }
            else if (o == "armor_plate")
            {
                b.Box(PX(6.8f), PX(H * 0.58f), PX(0.75f), 0, PX(H * 0.58f), PX(2.2f), accent);
            }
            else if (o == "tech_jacket" || o == "hoodie")
            {
                b.Box(PX(0.75f), PX(H * 0.88f), PX(0.35f), 0, PX(H * 0.5f), PX(2.14f), accent);
                b.Box(PX(5.8f), PX(2.2f), PX(1.5f), 0, PX(H * 0.88f), PX(-2.6f), shirt, 0.9f);
            }
            else if (o == "sci_suit" || o == "fusion_suit")
            {
                b.Box(PX(3.6f), PX(2.2f), PX(0.55f), 0, PX(H * 0.64f), PX(2.18f), accent);
                b.Box(PX(8.35f), PX(1.2f), PX(4.3f), 0, PX(H * 0.22f), 0, pants);
            }
            else if (o == "captain_cape" || o == "eden_robe")
            {
                b.Box(PX(9.2f), PX(H * 1.45f), PX(0.7f), 0, PX(H * 0.22f), PX(-2.35f), accent, 0.92f);
                b.Box(PX(8.35f), PX(1.1f), PX(4.3f), 0, PX(H * 0.22f), 0, accent);
            }
            else if (o == "robe")
            {
                b.Box(PX(9.2f), PX(5.4f), PX(5.2f), 0, PX(-0.6f), 0, shirt, 0.92f);
                b.Box(PX(8.4f), PX(1.2f), PX(4.35f), 0, PX(H * 0.28f), 0, accent);
            }
            else if (o == "suit_tie")
            {
                b.Box(PX(1.2f), PX(H * 0.66f), PX(0.35f), 0, PX(H * 0.56f), PX(2.14f), accent);
            }
        }

        static void AddBackProp(BlockMeshBuilder b, string prop, float H, Color hat, Color pants, Color shoes, Color accent)
        {
            if (string.IsNullOrEmpty(prop) || prop == "none") return;
            if (prop == "basket" || prop == "ore_basket")
            {
                b.Box(PX(5.6f), PX(7.2f), PX(3.4f), 0, PX(H * 0.52f), PX(-3.7f), shoes);
                if (prop == "ore_basket") b.Box(PX(4.4f), PX(1.5f), PX(2.4f), 0, PX(H * 0.88f), PX(-3.7f), accent);
            }
            else if (prop == "crate")
            {
                b.Box(PX(6.4f), PX(7.8f), PX(4.2f), 0, PX(H * 0.54f), PX(-4.1f), accent);
            }
            else if (prop == "logs")
            {
                b.Box(PX(8.4f), PX(2.2f), PX(2.2f), 0, PX(H * 0.64f), PX(-3.2f), shoes);
                b.Box(PX(8.4f), PX(2.2f), PX(2.2f), 0, PX(H * 0.40f), PX(-3.2f), accent);
            }
            else if (prop == "quiver")
            {
                b.Box(PX(2f), PX(8.8f), PX(2f), PX(1.5f), PX(H * 0.58f), PX(-3f), accent);
            }
            else if (prop == "toolpack" || prop == "ammo_pack")
            {
                b.Box(PX(5.4f), PX(6.2f), PX(2.8f), 0, PX(H * 0.48f), PX(-3.4f), shoes);
            }
            else if (prop == "tank_small" || prop == "oxygen_pack" || prop == "bio_pack")
            {
                b.Box(PX(2.2f), PX(7.6f), PX(2.4f), PX(-1.6f), PX(H * 0.54f), PX(-3.3f), hat);
                b.Box(PX(2.2f), PX(7.6f), PX(2.4f), PX(1.6f), PX(H * 0.54f), PX(-3.3f), hat);
                if (prop == "bio_pack") b.Box(PX(2.6f), PX(4f), PX(0.7f), 0, PX(H * 0.54f), PX(-4.6f), accent);
            }
            else if (prop == "antenna_pack")
            {
                b.Box(PX(5.2f), PX(6.2f), PX(2.4f), 0, PX(H * 0.52f), PX(-3.2f), pants);
                b.Box(PX(0.55f), PX(5.6f), PX(0.55f), PX(1.8f), PX(H * 1.02f), PX(-3.2f), accent);
            }
            else if (prop == "jetpack")
            {
                b.Box(PX(2.5f), PX(7.8f), PX(3f), PX(-1.9f), PX(H * 0.54f), PX(-3.5f), pants);
                b.Box(PX(2.5f), PX(7.8f), PX(3f), PX(1.9f), PX(H * 0.54f), PX(-3.5f), pants);
                b.Box(PX(1.6f), PX(1.3f), PX(1.6f), PX(-1.9f), PX(H * 0.14f), PX(-3.5f), accent);
                b.Box(PX(1.6f), PX(1.3f), PX(1.6f), PX(1.9f), PX(H * 0.14f), PX(-3.5f), accent);
            }
        }

        static void AddHeadgear(BlockMeshBuilder b, string type, float S, float hs, Color hat, Color hair, Color accent)
        {
            if (string.IsNullOrEmpty(type) || type == "none" || type == "classic_hair") return;
            float hz = S * 0.5f;

            if (type == "headband_cloth")
            {
                b.Box(PX(S + 0.65f), PX(1.4f * hs), PX(S + 0.65f), 0, PX(S - 1.4f * hs), 0, hat);
            }
            else if (type == "cap_cloth" || type == "medieval_cap")
            {
                b.Box(PX(S + 0.8f), PX(1.8f * hs), PX(S + 0.8f), 0, PX(S + 0.3f * hs), 0, hat);
                b.Box(PX(S * 0.72f), PX(1.4f * hs), PX(S * 0.72f), 0, PX(S + 1.8f * hs), 0, hat, 0.94f);
            }
            else if (type == "straw_hat" || type == "felt_hat")
            {
                b.Box(PX(S + 3.2f * hs), PX(0.85f * hs), PX(S + 3.2f * hs), 0, PX(S + 0.25f * hs), 0, hat);
                b.Box(PX(S * 0.82f), PX(2.5f * hs), PX(S * 0.82f), 0, PX(S + 1.9f * hs), 0, hat, 0.92f);
            }
            else if (type == "chef_hat")
            {
                b.Box(PX(S + 0.4f), PX(1.5f * hs), PX(S + 0.4f), 0, PX(S + 0.5f * hs), 0, hat);
                b.Box(PX(S + 1.4f * hs), PX(3.2f * hs), PX(S + 1.4f * hs), 0, PX(S + 2.8f * hs), 0, hat);
            }
            else if (type == "fur_hood" || type == "clean_hood")
            {
                float r = 1.25f * hs;
                b.Box(PX(S + r * 2), PX(r * 1.2f), PX(S + r * 1.6f), 0, PX(S + r * 0.45f), PX(-0.1f), hat);
                b.Box(PX(r), PX(S + r * 0.3f), PX(S + r * 1.4f), PX(-(hz + r * 0.5f)), PX(hz), PX(-0.1f), hat);
                b.Box(PX(r), PX(S + r * 0.3f), PX(S + r * 1.4f), PX(hz + r * 0.5f), PX(hz), PX(-0.1f), hat);
                b.Box(PX(S + r * 1.8f), PX(S + r * 0.3f), PX(r), 0, PX(hz), PX(-(hz + r * 0.5f)), hat);
            }
            else if (type == "goggle_band")
            {
                b.Box(PX(2.4f * hs), PX(1.6f * hs), PX(0.9f * hs), PX(-1.9f * hs), PX(S - 0.5f * hs), PX(hz + 0.45f), hat);
                b.Box(PX(2.4f * hs), PX(1.6f * hs), PX(0.9f * hs), PX(1.9f * hs), PX(S - 0.5f * hs), PX(hz + 0.45f), hat);
            }
            else if (type == "braids_band")
            {
                b.Box(PX(S + 0.7f), PX(1.9f * hs), PX(S + 0.7f), 0, PX(S - 0.2f * hs), 0, hat);
                b.Box(PX(1.4f * hs), PX(5.4f * hs), PX(1.4f * hs), PX(-(hz + 0.7f * hs)), PX(3f * hs), PX(0.3f), hair);
                b.Box(PX(1.4f * hs), PX(5.4f * hs), PX(1.4f * hs), PX(hz + 0.7f * hs), PX(3f * hs), PX(0.3f), hair);
            }
            else if (type == "sailor_cap")
            {
                b.Box(PX(S + 1.2f * hs), PX(1.9f * hs), PX(S + 1.2f * hs), 0, PX(S + 0.9f * hs), 0, hat);
                b.Box(PX(S + 0.6f), PX(0.8f * hs), PX(S + 0.6f), 0, PX(S + 0.1f * hs), 0, hair);
            }
            else if (type == "hard_hat" || type == "miner_lamp")
            {
                b.Box(PX(S + 1.1f * hs), PX(2.3f * hs), PX(S + 1.1f * hs), 0, PX(S + 0.5f * hs), 0, hat);
                b.Box(PX(S + 0.5f * hs), PX(0.65f * hs), PX(1.8f * hs), 0, PX(S - 0.4f * hs), PX(hz + 0.85f * hs), hat);
                if (type == "miner_lamp") b.Box(PX(2f * hs), PX(1.4f * hs), PX(1f * hs), 0, PX(S + 0.8f * hs), PX(hz + 0.85f * hs), accent);
            }
            else if (type == "officer_cap" || type == "baseball_cap")
            {
                b.Box(PX(S + 0.9f * hs), PX(1.9f * hs), PX(S + 0.9f * hs), 0, PX(S + 0.5f * hs), 0, hat);
                b.Box(PX(S * 0.88f), PX(0.6f * hs), PX(2.3f * hs), 0, PX(S - 0.4f * hs), PX(hz + 1.1f * hs), hat, 0.72f);
                if (type == "officer_cap") b.Box(PX(1.5f * hs), PX(1.1f * hs), PX(0.35f), 0, PX(S + 0.7f * hs), PX(hz + 0.55f * hs), accent);
            }
            else if (type == "nurse_cap")
            {
                b.Box(PX(S * 0.68f), PX(2.1f * hs), PX(1.8f * hs), 0, PX(S + 1f * hs), PX(0.4f), hat);
                b.Box(PX(1.5f * hs), PX(0.45f * hs), PX(0.3f), 0, PX(S + 1f * hs), PX(1.35f * hs), accent);
                b.Box(PX(0.45f * hs), PX(1.5f * hs), PX(0.3f), 0, PX(S + 1f * hs), PX(1.35f * hs), accent);
            }
            else if (type == "headset")
            {
                b.Box(PX(1.1f * hs), PX(2.8f * hs), PX(2.4f * hs), PX(-(hz + 0.55f * hs)), PX(hz), 0, accent);
                b.Box(PX(1.1f * hs), PX(2.8f * hs), PX(2.4f * hs), PX(hz + 0.55f * hs), PX(hz), 0, accent);
            }
            else if (type == "visor_band")
            {
                b.Box(PX(S + 0.6f), PX(0.95f * hs), PX(0.75f * hs), 0, PX(S - 0.9f * hs), PX(hz + 0.35f), accent);
            }
            else if (type == "astro_helmet" || type == "helmet_frame")
            {
                float ft = 1.15f * hs;
                b.Box(PX(S + ft * 2), PX(ft * 1.25f), PX(S + ft * 2), 0, PX(S + ft * 0.5f), 0, hat);
                b.Box(PX(ft), PX(S + ft), PX(S + ft * 2), PX(-(hz + ft * 0.5f)), PX(hz), 0, hat);
                b.Box(PX(ft), PX(S + ft), PX(S + ft * 2), PX(hz + ft * 0.5f), PX(hz), 0, hat);
                b.Box(PX(S + ft * 2), PX(S + ft), PX(ft), 0, PX(hz), PX(-(hz + ft * 0.5f)), hat);
                if (type == "astro_helmet") b.Box(PX(0.6f * hs), PX(3.2f * hs), PX(0.6f * hs), PX(hz * 0.85f), PX(S + 2.4f * hs), PX(-0.6f), accent);
            }
            else if (type == "cyber_crown" || type == "halo_crown")
            {
                b.Box(PX(S * 0.8f), PX(0.8f * hs), PX(S * 0.8f), 0, PX(S + 1.8f * hs), 0, accent);
            }
            else if (type == "mortarboard")
            {
                b.Box(PX(S * 0.88f), PX(1.3f * hs), PX(S * 0.88f), 0, PX(S + 0.5f * hs), 0, hat);
                b.Box(PX(S + 3.4f * hs), PX(0.6f * hs), PX(S + 3.4f * hs), 0, PX(S + 1.45f * hs), 0, hat);
                b.Box(PX(0.55f * hs), PX(2.4f * hs), PX(0.55f * hs), PX(hz + 1.2f * hs), PX(S + 0.2f * hs), PX(0.9f), accent);
            }
            else if (type == "wizard_hat")
            {
                b.Box(PX(S + 3.4f * hs), PX(0.75f * hs), PX(S + 3.4f * hs), 0, PX(S + 0.25f * hs), 0, hat);
                b.Box(PX(S * 0.72f), PX(2.5f * hs), PX(S * 0.72f), 0, PX(S + 1.8f * hs), 0, hat);
                b.Box(PX(S * 0.36f), PX(2.2f * hs), PX(S * 0.36f), 0, PX(S + 4f * hs), 0, hat);
            }
        }
    }
}
