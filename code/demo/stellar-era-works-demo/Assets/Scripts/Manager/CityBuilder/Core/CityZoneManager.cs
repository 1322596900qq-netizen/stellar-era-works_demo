using System.Collections.Generic;
using UnityEngine;

namespace CityBuilder.Core
{
    /// <summary>
    /// CS2 风格多边形分区管理：
    /// ① 三点起草 → 未确认草稿（居民完全不动工）；
    /// ② 实时自交 / 同类重叠校验，非法时 Invalid=true 供 UI 报红，松手回弹；
    /// ③ 已确认区域可二次编辑，修改前保存快照，支持「确认修改 / 撤回修改」。
    /// </summary>
    public sealed class CityZoneManager
    {
        readonly List<ZonePolygon> _zones = new List<ZonePolygon>();
        readonly List<Vector2> _dragBackup = new List<Vector2>();
        bool _dragHadPending;
        int _nextId = 1;

        public ZonePolygon Draft { get; private set; }
        public int SelectedId { get; set; } = -1;
        public int Version { get; private set; }
        public bool Dirty { get; set; }

        public IReadOnlyList<ZonePolygon> Zones => _zones;
        public int Count => _zones.Count;

        public ZonePolygon Zone(int id)
        {
            for (int i = 0; i < _zones.Count; i++)
                if (_zones[i].Id == id) return _zones[i];
            return null;
        }

        public void Reset()
        {
            _zones.Clear();
            Draft = null;
            SelectedId = -1;
            _nextId = 1;
            Version++;
            Dirty = true;
        }

        // ------------------------------------------------------------------
        // 草稿
        // ------------------------------------------------------------------
        public ZonePolygon BeginDraft(ZoneKind kind)
        {
            if (Draft != null) CancelDraft();
            Draft = new ZonePolygon { Id = -2, Kind = kind, IsDraft = true, Confirmed = false };
            SelectedId = -2;
            Dirty = true;
            Version++;
            return Draft;
        }

        public void CancelDraft()
        {
            Draft = null;
            if (SelectedId == -2) SelectedId = -1;
            Dirty = true;
            Version++;
        }

        /// <summary>删除草稿最后一个顶点（右键撤销），删到 0/1/2 点时不再做面积校验。</summary>
        public bool PopDraftPoint()
        {
            if (Draft == null || Draft.Pts.Count == 0) return false;
            Draft.Pts.RemoveAt(Draft.Pts.Count - 1);
            Draft.Invalid = false;
            Draft.BadEdges.Clear();
            Draft.InvalidReason = null;
            Dirty = true;
            Version++;
            return true;
        }

        public bool AddDraftPoint(Vector2 p, out string reason)
        {
            reason = null;
            if (Draft == null) { reason = "当前没有草稿区域"; return false; }
            if (Draft.Pts.Count >= CityConfig.MaxZoneVerts) { reason = "顶点数已达 1024 上限"; return false; }
            if (Draft.Pts.Count > 0 && Vector2.Distance(Draft.Pts[Draft.Pts.Count - 1], p) < 2f)
            {
                reason = "与上一点过近";
                return false;
            }

            if (Draft.Pts.Count >= 3)
            {
                Draft.Pts.Add(p);
                if (!ValidatePolygon(Draft.Pts, Draft.Kind, -1, out reason, Draft.BadEdges))
                {
                    Draft.Pts.RemoveAt(Draft.Pts.Count - 1);
                    // 落点被拒（同类重叠 / 越界）后草稿本身并不非法，但必须给出红态反馈，
                    // 否则玩家只会看到「点不下去」而没有任何报红提示。
                    MarkDraftInvalid(reason);
                    return false;
                }
            }
            else
            {
                Draft.Pts.Add(p);
            }

            Draft.Invalid = false;
            Dirty = true;
            Version++;
            return true;
        }

        /// <summary>整圈标红（重叠/越界这类没有具体非法边的失败也要有红态反馈）。</summary>
        void MarkDraftInvalid(string reason)
        {
            if (Draft == null) return;
            Draft.Invalid = true;
            Draft.InvalidReason = reason;
            Draft.BadEdges.Clear();
            for (int i = 0; i < Draft.Pts.Count; i++) Draft.BadEdges.Add(i);
            Dirty = true;
            Version++;
        }

        public bool ValidatePolygon(IList<Vector2> pts, ZoneKind kind, int excludeId,
            out string reason, List<int> badEdges)
        {
            reason = null;
            badEdges?.Clear();
            if (pts.Count < 3)
            {
                reason = "至少需要 3 个顶点";
                return false;
            }
            if (CityGeometry.Area(pts) < 25f)
            {
                reason = "区域面积过小（< 25㎡）";
                return false;
            }
            if (CityGeometry.HasSelfIntersection(pts, badEdges))
            {
                reason = "多边形自相交";
                return false;
            }

            for (int i = 0; i < _zones.Count; i++)
            {
                var z = _zones[i];
                if (z.Id == excludeId || z.Kind != kind) continue;
                if (CityGeometry.PolygonsOverlap(pts, z.Pts))
                {
                    reason = "与同类区域重叠";
                    // 重叠没有「哪条边非法」的概念，整圈标红才能让玩家看清是哪块区域冲突。
                    badEdges?.Clear();
                    if (badEdges != null) for (int k = 0; k < pts.Count; k++) badEdges.Add(k);
                    return false;
                }
            }

            // 与世界边界留 5m 安全边
            float lim = CityConfig.WorldHalf - 5f;
            for (int i = 0; i < pts.Count; i++)
            {
                Vector2 p = pts[i];
                if (Mathf.Abs(p.x) > lim || Mathf.Abs(p.y) > lim)
                {
                    reason = "超出世界边界";
                    return false;
                }
            }
            return true;
        }

        public bool ConfirmDraft()
        {
            if (Draft == null) return false;
            if (!ValidatePolygon(Draft.Pts, Draft.Kind, -1, out string reason, Draft.BadEdges))
            {
                Draft.Invalid = true;
                Draft.InvalidReason = reason;
                Dirty = true;
                return false;
            }
            var z = new ZonePolygon
            {
                Id = _nextId++,
                Kind = Draft.Kind,
                Confirmed = true,
                IsDraft = false,
                Style = Draft.Style,
            };
            z.Pts.AddRange(Draft.Pts);
            _zones.Add(z);
            Draft = null;
            SelectedId = z.Id;
            Dirty = true;
            Version++;
            return true;
        }

        // ------------------------------------------------------------------
        // 编辑
        // ------------------------------------------------------------------
        public ZonePolygon BeginEdit(int id)
        {
            var z = Zone(id);
            if (z == null) return null;
            SelectedId = id;
            Dirty = true;
            return z;
        }

        void MarkEdit(ZonePolygon z)
        {
            if (z.IsDraft) return;
            if (!z.HasPendingEdit)
            {
                z.SnapshotPts.Clear();
                z.SnapshotPts.AddRange(z.Pts);
                z.SnapshotStyle = z.Style;
                z.HasPendingEdit = true;
            }
        }

        public void BeginDrag(ZonePolygon z)
        {
            _dragBackup.Clear();
            _dragHadPending = z != null && z.HasPendingEdit;
            if (z != null) _dragBackup.AddRange(z.Pts);
        }

        public bool SetVertexLive(ZonePolygon z, int idx, Vector2 p)
        {
            if (z == null || idx < 0 || idx >= z.Pts.Count) return false;
            MarkEdit(z);
            z.Pts[idx] = p;
            bool ok = ValidatePolygon(z.Pts, z.Kind, z.Id, out string reason, z.BadEdges);
            z.Invalid = !ok;
            z.InvalidReason = reason;
            Dirty = true;
            Version++;
            return ok;
        }

        /// <summary>松手：非法则回弹到拖拽前坐标（新插入点一并撤销）。</summary>
        public void EndDrag(ZonePolygon z)
        {
            if (z == null) return;
            if (z.Invalid)
            {
                z.Pts.Clear();
                z.Pts.AddRange(_dragBackup);
                z.Invalid = false;
                z.BadEdges.Clear();
                z.InvalidReason = null;
                // 回弹到拖拽前形态：如果拖拽前本来就没有未提交修改，这里要把「待提交」标记一并清掉，
                // 否则该区域会永久处于编辑中状态，城镇生长会一直跳过它（100 人卡死的隐藏原因）。
                if (!_dragHadPending)
                {
                    z.HasPendingEdit = false;
                    z.SnapshotPts.Clear();
                }
                Dirty = true;
                Version++;
            }
            _dragBackup.Clear();
        }

        public bool TryInsertVertex(ZonePolygon z, int edgeIdx, Vector2 p, out int newIdx)
        {
            newIdx = -1;
            if (z == null) return false;
            if (z.Pts.Count >= CityConfig.MaxZoneVerts) return false;
            int n = z.Pts.Count;
            if (edgeIdx < 0 || edgeIdx >= n) return false;
            newIdx = edgeIdx + 1;
            z.Pts.Insert(newIdx, p);
            MarkEdit(z);
            bool ok = ValidatePolygon(z.Pts, z.Kind, z.Id, out string reason, z.BadEdges);
            z.Invalid = !ok;
            z.InvalidReason = reason;
            Dirty = true;
            Version++;
            return ok;
        }

        public bool RemoveVertex(ZonePolygon z, int idx, out string reason)
        {
            reason = null;
            if (z == null) return false;
            if (z.Pts.Count <= 3) { reason = "至少保留 3 个顶点"; return false; }
            if (idx < 0 || idx >= z.Pts.Count) return false;
            Vector2 removed = z.Pts[idx];
            z.Pts.RemoveAt(idx);
            MarkEdit(z);
            if (!ValidatePolygon(z.Pts, z.Kind, z.Id, out reason, z.BadEdges))
            {
                z.Pts.Insert(idx, removed);
                return false;
            }
            z.Invalid = false;
            Dirty = true;
            Version++;
            return true;
        }

        public void SetStyle(ZonePolygon z, TownRoadStyle style)
        {
            if (z == null || z.Style == style) return;
            if (!z.IsDraft) MarkEdit(z);
            z.Style = style;
            Dirty = true;
            Version++;
        }

        public void ConfirmEdit(ZonePolygon z)
        {
            if (z == null) return;
            z.SnapshotPts.Clear();
            z.HasPendingEdit = false;
            z.Invalid = false;
            z.BadEdges.Clear();
            Dirty = true;
            Version++;
        }

        public void RevertEdit(ZonePolygon z)
        {
            if (z == null || !z.HasPendingEdit) return;
            z.Pts.Clear();
            z.Pts.AddRange(z.SnapshotPts);
            z.Style = z.SnapshotStyle;
            z.SnapshotPts.Clear();
            z.HasPendingEdit = false;
            z.Invalid = false;
            z.BadEdges.Clear();
            Dirty = true;
            Version++;
        }

        // ------------------------------------------------------------------
        // 查询
        // ------------------------------------------------------------------
        public int ZoneAt(Vector2 p, ZoneKind? kind = null)
        {
            for (int i = _zones.Count - 1; i >= 0; i--)
            {
                var z = _zones[i];
                if (kind.HasValue && z.Kind != kind.Value) continue;
                if (CityGeometry.PointInPolygon(p, z.Pts)) return z.Id;
            }
            return -1;
        }

        public bool IsInsideConfirmed(Vector2 p, ZoneKind kind)
        {
            return ZoneAt(p, kind) >= 0;
        }

        public int VertexNear(ZonePolygon z, Vector2 p, float radius)
        {
            if (z == null) return -1;
            int best = -1;
            float bestD = radius;
            for (int i = 0; i < z.Pts.Count; i++)
            {
                float d = Vector2.Distance(z.Pts[i], p);
                if (d < bestD) { bestD = d; best = i; }
            }
            return best;
        }

        public int EdgeNear(ZonePolygon z, Vector2 p, float radius, out Vector2 proj)
        {
            proj = p;
            if (z == null) return -1;
            int best = -1;
            float bestD = radius;
            int n = z.Pts.Count;
            for (int i = 0; i < n; i++)
            {
                Vector2 a = z.Pts[i], b = z.Pts[(i + 1) % n];
                float d = CityGeometry.DistPointSegment(p, a, b, out Vector2 c);
                if (d < bestD) { bestD = d; best = i; proj = c; }
            }
            return best;
        }

        /// <summary>已确认区域（含未确认草稿之外的所有区域），供规划器遍历。</summary>
        public List<ZonePolygon> ConfirmedResidential()
        {
            var list = new List<ZonePolygon>();
            for (int i = 0; i < _zones.Count; i++)
                if (_zones[i].Confirmed && _zones[i].Kind == ZoneKind.Residential) list.Add(_zones[i]);
            return list;
        }

        public List<ZonePolygon> ConfirmedTrees()
        {
            var list = new List<ZonePolygon>();
            for (int i = 0; i < _zones.Count; i++)
                if (_zones[i].Confirmed && _zones[i].Kind == ZoneKind.Tree) list.Add(_zones[i]);
            return list;
        }

        /// <summary>手机/电脑通用的「选区编辑」：在已确认区域间轮选。</summary>
        public int CycleSelected()
        {
            if (_zones.Count == 0) return -1;
            int idx = -1;
            for (int i = 0; i < _zones.Count; i++) if (_zones[i].Id == SelectedId) { idx = i; break; }
            idx = (idx + 1) % _zones.Count;
            SelectedId = _zones[idx].Id;
            Dirty = true;
            return SelectedId;
        }
    }
}
