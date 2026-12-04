using System;
using System.Collections.Generic;
using UnityEngine;

namespace Stellar.TownCharacters
{
    [Serializable]
    public class RoleColors
    {
        public string skin;
        public string eye;
        public string hair;
        public string hat;
        public string shirt;
        public string pants;
        public string shoes;
        public string accent;
    }

    [Serializable]
    public class RoleDef
    {
        public string id;
        public int num;
        public string era;
        public string name;
        public string techs;
        public string headgear;
        public string outfit;
        public string backProp;
        public RoleColors colors;
    }

    [Serializable]
    public class RoleList
    {
        public List<RoleDef> roles = new List<RoleDef>();
    }

    /// <summary>
    /// 53 职业数据：直接吃网页版导出的 all_53_roles_town_v3.json，保证 Unity / 网页同一份配色。
    /// </summary>
    public static class TownRoleCatalog
    {
        static List<RoleDef> _roles;

        public static int Count { get { Ensure(); return _roles.Count; } }

        public static RoleDef Get(int index)
        {
            Ensure();
            if (_roles.Count == 0) return null;
            return _roles[Mathf.Clamp(index, 0, _roles.Count - 1)];
        }

        public static IReadOnlyList<RoleDef> All { get { Ensure(); return _roles; } }

        static void Ensure()
        {
            if (_roles != null) return;
            _roles = new List<RoleDef>();

            var ta = Resources.Load<TextAsset>("TownCharacters/all_53_roles_town_v3");
            if (ta != null)
            {
                try
                {
                    var list = JsonUtility.FromJson<RoleList>(ta.text);
                    if (list != null && list.roles != null) _roles = list.roles;
                }
                catch (Exception e)
                {
                    Debug.LogError("[TownRoleCatalog] 解析 53 职业 JSON 失败：" + e.Message);
                }
            }
            else
            {
                Debug.LogError("[TownRoleCatalog] 找不到 Resources/TownCharacters/all_53_roles_town_v3.json");
            }

            if (_roles.Count == 0) _roles.Add(FallbackRole());
        }

        static RoleDef FallbackRole()
        {
            return new RoleDef
            {
                id = "r01_gatherer", num = 1, era = "era1", name = "采集者",
                techs = "浆果采集 / 石制工具", headgear = "headband_cloth",
                outfit = "tunic", backProp = "basket",
                colors = new RoleColors
                {
                    skin = "#f1c7a5", eye = "#3d2314", hair = "#5a3d2b", hat = "#65a30d",
                    shirt = "#4d7c0f", pants = "#57534e", shoes = "#44403c", accent = "#a16207"
                }
            };
        }

        /// <summary>#rrggbb → Color（工程是 Gamma 空间，直接用 sRGB 值即可）。</summary>
        public static Color Hex(string html, float mul = 1f)
        {
            Color c;
            if (string.IsNullOrEmpty(html) || !ColorUtility.TryParseHtmlString(html, out c)) c = Color.magenta;
            c.r *= mul; c.g *= mul; c.b *= mul;
            c.a = 1f;
            return c;
        }
    }
}
