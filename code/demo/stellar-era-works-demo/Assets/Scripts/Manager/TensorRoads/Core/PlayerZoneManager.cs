using System.Collections.Generic;
using UnityEngine;

namespace TensorRoads.Core
{
    /// <summary>
    /// 1:1 移植 planning/player_zone.js：玩家禁建区多边形与工业大道接驳口管理器。
    /// </summary>
    public sealed class PlayerZoneManager
    {
        public sealed class PlayerZone
        {
            public int id;
            public string name;
            public List<Vec2> pts = new List<Vec2>();
        }

        public readonly List<PlayerZone> zones = new List<PlayerZone>();
        public readonly List<RoadLine> roads = new List<RoadLine>();
        int _nextId = 1;

        public void Clear()
        {
            zones.Clear();
            roads.Clear();
        }

        public PlayerZone GetOrCreateActiveZone()
        {
            if (zones.Count == 0)
            {
                zones.Add(new PlayerZone { id = _nextId++, name = "玩家禁建区" });
            }
            return zones[zones.Count - 1];
        }

        public PlayerZone AddZoneVertex(float x, float y)
        {
            var z = GetOrCreateActiveZone();
            z.pts.Add(new Vec2(x, y));
            return z;
        }

        public bool InPlayerZone(float x, float y, float pad = 0f)
        {
            for (int i = 0; i < zones.Count; i++)
            {
                var pts = zones[i].pts;
                if (pts == null || pts.Count < 3) continue;
                if (TensorPolyClip.PointInPoly(x, y, pts)) return true;
                if (pad > 0f && TensorPolyClip.DistToPolyEdges(x, y, pts) < pad) return true;
            }
            return false;
        }

        public List<RoadPortal> GetRoadPortals()
        {
            var portals = new List<RoadPortal>();
            for (int i = 0; i < roads.Count; i++)
            {
                var pts = roads[i].pts;
                if (pts == null || pts.Count < 2) continue;
                var a = pts[0]; var a1 = pts[1];
                var b = pts[pts.Count - 1]; var b1 = pts[pts.Count - 2];
                float la = Vec2.Hypot(a.x - a1.x, a.y - a1.y); if (la < 1e-4f) la = 1f;
                float lb = Vec2.Hypot(b.x - b1.x, b.y - b1.y); if (lb < 1e-4f) lb = 1f;
                portals.Add(new RoadPortal
                {
                    x = a.x, y = a.y,
                    dx = (a.x - a1.x) / la, dy = (a.y - a1.y) / la,
                    outside = !InPlayerZone(a.x, a.y, -2f),
                });
                portals.Add(new RoadPortal
                {
                    x = b.x, y = b.y,
                    dx = (b.x - b1.x) / lb, dy = (b.y - b1.y) / lb,
                    outside = !InPlayerZone(b.x, b.y, -2f),
                });
            }
            return portals;
        }
    }
}
