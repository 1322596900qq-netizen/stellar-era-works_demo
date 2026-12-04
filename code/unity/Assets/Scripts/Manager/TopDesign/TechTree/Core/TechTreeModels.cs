using System;
using UnityEngine;

namespace TopDesign.TechTree.Core
{
    public enum TechNodeState
    {
        Locked = 0,
        Available = 1,
        Researching = 2,
        Unlocked = 3
    }

    public enum TechNodeShape
    {
        Octagon = 0,
        OctagonLarge = 1,
        Circle = 2
    }

    [Serializable]
    public sealed class TechEraZone
    {
        public string id;
        public string label;
        public Color color;
        public float x;
        public float y;
        public float w;
        public float h;

        public TechEraZone(string id, string label, string hexColor, float x, float y, float w, float h)
        {
            this.id = id;
            this.label = label;
            this.color = ParseHex(hexColor);
            this.x = x;
            this.y = y;
            this.w = w;
            this.h = h;
        }

        public static Color ParseHex(string hex)
        {
            if (ColorUtility.TryParseHtmlString(hex, out Color c)) return c;
            return new Color(0.22f, 0.74f, 0.97f, 1f);
        }
    }

    [Serializable]
    public sealed class TechNodeData
    {
        public string id;
        public string era;
        public string icon;
        public string title;
        public string desc;
        public string story;
        public string storyResponse;
        public string[] unlocks;
        public string[] prereq;
        public int col;
        public int row;
        public float x;
        public float y;
        public TechNodeShape shape;

        public TechNodeData(
            string id, string era, string icon, string title, string desc,
            string[] unlocks, string[] prereq, int col, int row, float x, float y,
            TechNodeShape shape = TechNodeShape.Octagon, string story = "", string storyResponse = "")
        {
            this.id = id;
            this.era = era;
            this.icon = icon;
            this.title = title;
            this.desc = desc;
            this.story = story ?? "";
            this.storyResponse = storyResponse ?? "";
            this.unlocks = unlocks ?? Array.Empty<string>();
            this.prereq = prereq ?? Array.Empty<string>();
            this.col = col;
            this.row = row;
            this.x = x;
            this.y = y;
            this.shape = shape;
        }

        public float GetSize()
        {
            switch (shape)
            {
                case TechNodeShape.OctagonLarge: return 92f;
                case TechNodeShape.Circle: return 74f;
                default: return 78f;
            }
        }
    }
}
