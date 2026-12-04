using System;
using System.Collections.Generic;

namespace TopDesign.TechTree.Core
{
    /// <summary>
    /// 科技树运行时状态管理：
    /// 维护已解锁集合、当前正在研究的科技（CurrentResearchId）、最新已解锁科技（LastUnlockedId）、
    /// 以及开发者模式（开启后点击任意节点立刻解锁）。
    /// </summary>
    public sealed class TechTreeStateManager
    {
        public readonly Dictionary<string, TechNodeData> NodeMap = new Dictionary<string, TechNodeData>();
        public readonly Dictionary<string, List<string>> NextMap = new Dictionary<string, List<string>>();
        private readonly HashSet<string> _unlocked = new HashSet<string>();

        /// <summary>开发者模式：开启后点击任何科技节点都会立刻解锁（无视前置限制）。</summary>
        public bool DeveloperMode { get; set; }

        /// <summary>当前正在研究的科技 ID（优先作为打开面板时的居中焦点）。</summary>
        public string CurrentResearchId { get; private set; }

        /// <summary>最新已研究完成的科技 ID（无正在研究项时作为打开面板的居中焦点）。</summary>
        public string LastUnlockedId { get; private set; }

        public int UnlockedCount => _unlocked.Count;
        public int TotalCount => TechTreeDatabase.Nodes.Length;

        public TechTreeStateManager()
        {
            foreach (var n in TechTreeDatabase.Nodes)
            {
                NodeMap[n.id] = n;
                NextMap[n.id] = new List<string>();
            }
            foreach (var n in TechTreeDatabase.Nodes)
            {
                if (n.prereq == null) continue;
                foreach (var pid in n.prereq)
                {
                    if (NextMap.TryGetValue(pid, out var list))
                        list.Add(n.id);
                }
            }
            ResetToDefault();
        }

        public void ResetToDefault()
        {
            _unlocked.Clear();
            CurrentResearchId = null;
            LastUnlockedId = null;

            if (NodeMap.ContainsKey("e1_build1"))
            {
                _unlocked.Add("e1_build1");
                LastUnlockedId = "e1_build1";
            }
            // 默认将首批可研究基础科技之一设为当天正在研究的科技，打开面板即聚焦到活跃前沿
            if (NodeMap.ContainsKey("e1_storage1") && ArePrereqsMet("e1_storage1"))
            {
                CurrentResearchId = "e1_storage1";
            }
        }

        public bool IsUnlocked(string id)
        {
            return !string.IsNullOrEmpty(id) && _unlocked.Contains(id);
        }

        public bool ArePrereqsMet(string id)
        {
            if (!NodeMap.TryGetValue(id, out var node)) return false;
            if (node.prereq == null || node.prereq.Length == 0) return true;
            for (int i = 0; i < node.prereq.Length; i++)
            {
                if (!_unlocked.Contains(node.prereq[i])) return false;
            }
            return true;
        }

        public TechNodeState GetState(string id)
        {
            if (IsUnlocked(id)) return TechNodeState.Unlocked;
            if (!string.IsNullOrEmpty(CurrentResearchId) && CurrentResearchId == id)
                return TechNodeState.Researching;
            if (ArePrereqsMet(id)) return TechNodeState.Available;
            return TechNodeState.Locked;
        }

        public bool CanUnlock(string id)
        {
            if (!NodeMap.ContainsKey(id) || IsUnlocked(id)) return false;
            return DeveloperMode || ArePrereqsMet(id);
        }

        /// <summary>设为当前正在研究的科技。</summary>
        public bool SetCurrentResearch(string id)
        {
            if (!NodeMap.ContainsKey(id) || IsUnlocked(id)) return false;
            if (!DeveloperMode && !ArePrereqsMet(id)) return false;
            CurrentResearchId = id;
            return true;
        }

        /// <summary>解锁指定科技，并更新最新已解锁记录（若正好完成当前研究则自动推进下一个可研究项）。</summary>
        public bool TryUnlock(string id)
        {
            if (!NodeMap.ContainsKey(id)) return false;
            if (_unlocked.Contains(id)) return false;
            if (!DeveloperMode && !ArePrereqsMet(id)) return false;

            _unlocked.Add(id);
            LastUnlockedId = id;

            if (CurrentResearchId == id)
            {
                CurrentResearchId = null;
            }
            return true;
        }

        public void UnlockAll()
        {
            TechNodeData highest = null;
            foreach (var n in TechTreeDatabase.Nodes)
            {
                _unlocked.Add(n.id);
                if (highest == null || n.col >= highest.col)
                    highest = n;
            }
            CurrentResearchId = null;
            if (highest != null) LastUnlockedId = highest.id;
        }

        /// <summary>
        /// 获取打开科技树时的居中聚焦目标：
        /// 1. 优先聚焦当前正在研究的科技（CurrentResearchId）；
        /// 2. 否则聚焦最新已经研究好的科技（LastUnlockedId）；
        /// 3. 兜底取已解锁科技中最靠上（col 最大）的节点。
        /// </summary>
        public string GetFocusTargetNodeId()
        {
            if (!string.IsNullOrEmpty(CurrentResearchId) && NodeMap.ContainsKey(CurrentResearchId))
                return CurrentResearchId;

            if (!string.IsNullOrEmpty(LastUnlockedId) && NodeMap.ContainsKey(LastUnlockedId))
                return LastUnlockedId;

            TechNodeData best = null;
            foreach (var id in _unlocked)
            {
                if (NodeMap.TryGetValue(id, out var n))
                {
                    if (best == null || n.col > best.col)
                        best = n;
                }
            }
            if (best != null) return best.id;
            return TechTreeDatabase.Nodes.Length > 0 ? TechTreeDatabase.Nodes[0].id : null;
        }

        public HashSet<string> GetAncestors(string id)
        {
            var res = new HashSet<string>();
            var stack = new Stack<string>();
            stack.Push(id);
            while (stack.Count > 0)
            {
                string cur = stack.Pop();
                if (!NodeMap.TryGetValue(cur, out var node) || node.prereq == null) continue;
                for (int i = 0; i < node.prereq.Length; i++)
                {
                    string pid = node.prereq[i];
                    if (res.Add(pid)) stack.Push(pid);
                }
            }
            return res;
        }

        public HashSet<string> GetDescendants(string id)
        {
            var res = new HashSet<string>();
            var stack = new Stack<string>();
            stack.Push(id);
            while (stack.Count > 0)
            {
                string cur = stack.Pop();
                if (!NextMap.TryGetValue(cur, out var nexts)) continue;
                for (int i = 0; i < nexts.Count; i++)
                {
                    string nid = nexts[i];
                    if (res.Add(nid)) stack.Push(nid);
                }
            }
            return res;
        }
    }
}
