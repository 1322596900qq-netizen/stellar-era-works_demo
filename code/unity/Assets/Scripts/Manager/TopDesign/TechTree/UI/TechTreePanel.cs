using System;
using System.Collections.Generic;
using UnityEngine;
using TopDesign.TechTree.Core;

namespace TopDesign.TechTree.UI
{
    /// <summary>
    /// 「顶层设计 · 科技树」Unity 玩家面板（IMGUI · 自下而上攀升 · 八边形/圆形徽标体系）：
    /// 1. 取消画布上的繁琐文字卡片，全部 143 个科技（含社会学与五大意识形态）以独一无二的专属 Logo + 八边形/圆形奖章展示；
    /// 2. 状态区分清晰不遮挡：
    ///    - 未解锁：半透明暗淡奖章；
    ///    - 可研究 / 当天正在研究：清晰可见，时代色/青金呼吸边框提示；
    ///    - 已完成解锁：完全不透明，并用醒目的翠绿色八边形/圆形边框整圈框起（无遮挡角标）；
    /// 3. 每次打开面板自动将「当前正在研究的科技」或「最新已经研究好的科技」居中置于屏幕正中央；
    /// 4. 顶部「开发者模式」开启后，点击任意科技徽标立刻解锁。
    /// </summary>
    public sealed class TechTreePanel : MonoBehaviour
    {
        static TechTreePanel _instance;

        TechTreeStateManager _state;
        bool _visible;
        Action _onClose;

        // 画布平移与缩放
        float _scale = 0.86f;
        Vector2 _pan = Vector2.zero;
        bool _pendingCenterOnOpen;
        bool _isDragging;
        bool _dragMoved;
        Vector2 _dragStartMouse;
        Vector2 _dragStartPan;

        // 交互状态
        string _selectedId;
        string _hoveredId;
        TechNodeData _activeStoryModalNode;
        string _searchText = "";
        string _toastMsg = "";
        float _toastUntil;
        Vector2 _inspScroll;

        // 缓存选中节点的上下游集合
        HashSet<string> _selUp;
        HashSet<string> _selDown;

        // 布局常量
        const float TopBarH = 52f;
        const float SubBarH = 42f;
        const float InspW = 370f;

        // IMGUI 样式
        bool _stylesReady;
        GUIStyle _titleStyle, _statStyle, _eraLabelStyle, _tooltipTitleStyle, _tooltipSubStyle;
        GUIStyle _inspTitleStyle, _inspEraStyle, _inspSectionStyle, _inspBodyStyle, _inspStoryStyle, _tagStyle, _toastStyle;
        GUIStyle _modalBadgeStyle, _modalTitleStyle, _modalEraStyle, _modalQuoteStyle, _modalPromptStyle, _modalReplyBtnStyle, _starPipStyle;

        public static void Open(Action onClose = null)
        {
            if (_instance == null)
            {
                var go = new GameObject("TopDesign_TechTreePanel");
                DontDestroyOnLoad(go);
                _instance = go.AddComponent<TechTreePanel>();
            }
            _instance._onClose = onClose;
            _instance._visible = true;
            _instance._pendingCenterOnOpen = true;
        }

        public static void Close()
        {
            if (_instance == null) return;
            _instance._visible = false;
            var cb = _instance._onClose;
            _instance._onClose = null;
            cb?.Invoke();
        }

        void Awake()
        {
            _state = new TechTreeStateManager();
        }

        void Update()
        {
            if (!_visible) return;
            if (_activeStoryModalNode != null) return;
            if (Input.GetKeyDown(KeyCode.Escape))
            {
                if (!string.IsNullOrEmpty(_selectedId))
                {
                    SelectNode(null);
                }
                else
                {
                    Close();
                }
            }
        }

        void TriggerUnlockWithStarlight(TechNodeData node, bool fromDevMode)
        {
            if (node == null) return;
            if (_state.TryUnlock(node.id))
            {
                ShowToast(fromDevMode
                    ? $"[开发者模式] 已立刻解锁：{node.title}"
                    : $"研究完成并解锁：{node.title}");
                if (!string.IsNullOrEmpty(node.story))
                {
                    _activeStoryModalNode = node;
                }
            }
        }

        void ShowToast(string msg, float duration = 2.0f)
        {
            _toastMsg = msg;
            _toastUntil = Time.realtimeSinceStartup + duration;
        }

        void SelectNode(string id)
        {
            _selectedId = id;
            if (string.IsNullOrEmpty(id))
            {
                _selUp = null;
                _selDown = null;
            }
            else
            {
                _selUp = _state.GetAncestors(id);
                _selDown = _state.GetDescendants(id);
                _inspScroll = Vector2.zero;
            }
        }

        void CenterOnNode(string nodeId, float viewW, float viewH, bool alsoSelect = false)
        {
            if (string.IsNullOrEmpty(nodeId) || !_state.NodeMap.TryGetValue(nodeId, out var node))
                return;

            float sz = node.GetSize();
            float cx = node.x + sz * 0.5f;
            float cy = node.y + sz * 0.5f;

            _pan.x = viewW * 0.5f - cx * _scale;
            _pan.y = viewH * 0.5f - cy * _scale;

            if (alsoSelect)
                SelectNode(nodeId);
        }

        void EnsureStyles()
        {
            if (_stylesReady) return;

            _titleStyle = new GUIStyle(GUI.skin.label)
            {
                fontSize = 18, fontStyle = FontStyle.Bold, alignment = TextAnchor.MiddleLeft,
                normal = { textColor = new Color(0.95f, 0.92f, 0.82f) }
            };
            _statStyle = new GUIStyle(GUI.skin.label)
            {
                fontSize = 13, fontStyle = FontStyle.Bold, alignment = TextAnchor.MiddleLeft,
                normal = { textColor = new Color(0.32f, 0.88f, 0.54f) }
            };
            _eraLabelStyle = new GUIStyle(GUI.skin.label)
            {
                fontSize = 13, fontStyle = FontStyle.Bold, alignment = TextAnchor.MiddleLeft,
                normal = { textColor = Color.white }
            };
            _tooltipTitleStyle = new GUIStyle(GUI.skin.label)
            {
                fontSize = 14, fontStyle = FontStyle.Bold, alignment = TextAnchor.MiddleLeft,
                normal = { textColor = new Color(0.98f, 0.95f, 0.85f) }
            };
            _tooltipSubStyle = new GUIStyle(GUI.skin.label)
            {
                fontSize = 12, alignment = TextAnchor.MiddleLeft,
                normal = { textColor = new Color(0.72f, 0.80f, 0.90f) }
            };
            _inspTitleStyle = new GUIStyle(GUI.skin.label)
            {
                fontSize = 18, fontStyle = FontStyle.Bold, wordWrap = true,
                normal = { textColor = new Color(0.98f, 0.95f, 0.86f) }
            };
            _inspEraStyle = new GUIStyle(GUI.skin.label)
            {
                fontSize = 12, fontStyle = FontStyle.Bold,
                normal = { textColor = new Color(0.35f, 0.85f, 0.98f) }
            };
            _inspSectionStyle = new GUIStyle(GUI.skin.label)
            {
                fontSize = 12, fontStyle = FontStyle.Bold,
                normal = { textColor = new Color(0.62f, 0.70f, 0.82f) }
            };
            _inspBodyStyle = new GUIStyle(GUI.skin.label)
            {
                fontSize = 13, wordWrap = true,
                normal = { textColor = new Color(0.90f, 0.93f, 0.97f) }
            };
            _inspStoryStyle = new GUIStyle(GUI.skin.label)
            {
                fontSize = 12, fontStyle = FontStyle.Italic, wordWrap = true,
                richText = true,
                padding = new RectOffset(10, 8, 8, 8),
                normal = { textColor = new Color(0.99f, 0.90f, 0.58f) }
            };
            _tagStyle = new GUIStyle(GUI.skin.label)
            {
                fontSize = 12, fontStyle = FontStyle.Bold, alignment = TextAnchor.MiddleLeft,
                wordWrap = true,
                normal = { textColor = new Color(0.45f, 0.88f, 1f) }
            };
            _toastStyle = new GUIStyle(GUI.skin.label)
            {
                fontSize = 14, fontStyle = FontStyle.Bold, alignment = TextAnchor.MiddleCenter,
                normal = { textColor = Color.white }
            };
            _modalBadgeStyle = new GUIStyle(GUI.skin.label)
            {
                fontSize = 13, fontStyle = FontStyle.Bold, alignment = TextAnchor.MiddleCenter,
                normal = { textColor = new Color(0.99f, 0.78f, 0.24f) }
            };
            _modalEraStyle = new GUIStyle(GUI.skin.label)
            {
                fontSize = 12, fontStyle = FontStyle.Bold, alignment = TextAnchor.MiddleCenter,
                normal = { textColor = new Color(0.68f, 0.78f, 0.92f) }
            };
            _modalTitleStyle = new GUIStyle(GUI.skin.label)
            {
                fontSize = 22, fontStyle = FontStyle.Bold, alignment = TextAnchor.MiddleCenter, wordWrap = true,
                normal = { textColor = new Color(1.0f, 0.96f, 0.84f) }
            };
            _modalQuoteStyle = new GUIStyle(GUI.skin.label)
            {
                fontSize = 15, fontStyle = FontStyle.Italic, wordWrap = true, richText = true,
                padding = new RectOffset(14, 14, 12, 12),
                normal = { textColor = new Color(0.99f, 0.91f, 0.62f) }
            };
            _modalPromptStyle = new GUIStyle(GUI.skin.label)
            {
                fontSize = 12, alignment = TextAnchor.MiddleCenter,
                normal = { textColor = new Color(0.62f, 0.70f, 0.82f) }
            };
            _modalReplyBtnStyle = new GUIStyle(GUI.skin.button)
            {
                fontSize = 15, fontStyle = FontStyle.Bold, wordWrap = true,
                padding = new RectOffset(16, 16, 10, 10),
                normal = { textColor = new Color(1.0f, 0.98f, 0.90f) },
                hover = { textColor = Color.white }
            };
            _starPipStyle = new GUIStyle(GUI.skin.label)
            {
                fontSize = 13, fontStyle = FontStyle.Bold, alignment = TextAnchor.MiddleCenter,
                normal = { textColor = new Color(1.0f, 0.84f, 0.28f, 0.95f) }
            };

            _stylesReady = true;
        }

        void OnGUI()
        {
            if (!_visible) return;
            EnsureStyles();

            float w = Screen.width;
            float h = Screen.height;

            // 典雅深炭蓝背景
            DrawSolidRect(new Rect(0, 0, w, h), new Color(0.082f, 0.102f, 0.142f, 1f));

            bool topModalLock = _activeStoryModalNode != null;
            if (topModalLock) GUI.enabled = false;
            // 1. 顶部主栏
            DrawTopBar(w);

            // 2. 二级导航与状态栏
            DrawSubBar(w);
            if (topModalLock) GUI.enabled = true;

            // 3. 计算画布视口
            bool hasInsp = !string.IsNullOrEmpty(_selectedId) && _state.NodeMap.ContainsKey(_selectedId);
            float canvasW = hasInsp ? Mathf.Max(220f, w - InspW) : w;
            float canvasTop = TopBarH + SubBarH;
            float canvasH = Mathf.Max(120f, h - canvasTop);
            Rect canvasRect = new Rect(0f, canvasTop, canvasW, canvasH);

            // 首次打开时：自动居中定位到「当天正在研究的科技」或「最新已经研究好的科技」
            if (_pendingCenterOnOpen)
            {
                _pendingCenterOnOpen = false;
                _scale = 0.88f;
                string focusId = _state.GetFocusTargetNodeId();
                CenterOnNode(focusId, canvasW, canvasH, false);
            }

            bool modalOpen = _activeStoryModalNode != null;
            bool prevEnabled = GUI.enabled;
            if (modalOpen) GUI.enabled = false;

            if (!modalOpen) HandleCanvasInput(canvasRect);
            DrawCanvas(canvasRect);

            // 4. 右侧详情面板（点击徽标后展开）
            if (hasInsp)
            {
                Rect inspRect = new Rect(canvasW, canvasTop, InspW, canvasH);
                DrawInspector(inspRect);
            }

            // 5. 底部图例与操作指引
            DrawSolidRect(new Rect(14f, h - 32f, 660f, 24f), new Color(0.06f, 0.08f, 0.12f, 0.92f));
            GUI.Label(new Rect(22f, h - 32f, 648f, 24f),
                _state.DeveloperMode
                    ? "【开发者模式已开启】绿框=已解锁 · ✦=人类群星闪耀彩蛋 · 点击奖章立刻解锁并触发弹窗 · Esc 返回"
                    : "绿框=已解锁 · ✦=人类群星闪耀彩蛋（解锁触发对话弹窗）· 悬停看名称 · 拖拽平移/滚轮缩放",
                _tooltipSubStyle);

            // 6. 鼠标悬停精简浮窗
            if (!modalOpen && !string.IsNullOrEmpty(_hoveredId) && _state.NodeMap.TryGetValue(_hoveredId, out var hNode))
            {
                DrawHoverTooltip(hNode, w, h);
            }

            // 7. Toast 提示
            if (!modalOpen && !string.IsNullOrEmpty(_toastMsg) && Time.realtimeSinceStartup < _toastUntil)
            {
                float tw = 400f, th = 36f;
                Rect tr = new Rect((canvasW - tw) * 0.5f, canvasTop + 14f, tw, th);
                DrawSolidRect(tr, new Color(0.08f, 0.52f, 0.76f, 0.96f));
                DrawBorder(tr, new Color(0.20f, 0.86f, 0.48f, 0.95f), 1.5f);
                GUI.Label(tr, _toastMsg, _toastStyle);
            }

            GUI.enabled = prevEnabled;

            // 8. 人类群星闪耀时 · 专属仪式感解锁彩蛋弹窗（必须点击对话回应文案关闭）
            if (modalOpen)
            {
                DrawStarlightModal(w, h);
            }
        }

        void DrawTopBar(float w)
        {
            DrawSolidRect(new Rect(0, 0, w, TopBarH), new Color(0.065f, 0.082f, 0.118f, 1f));
            DrawSolidRect(new Rect(0, TopBarH - 1f, w, 1f), new Color(0.24f, 0.28f, 0.36f, 1f));

            GUI.Label(new Rect(16f, 8f, 220f, 36f), "顶层设计 · 科技树", _titleStyle);
            GUI.Label(new Rect(198f, 12f, 180f, 28f),
                $"已解锁：{_state.UnlockedCount} / {_state.TotalCount}", _statStyle);

            float rx = w - 16f;

            // 返回主菜单
            rx -= 112f;
            if (GUI.Button(new Rect(rx, 10f, 112f, 32f), "返回主菜单"))
            {
                Close();
                return;
            }

            // 定位当前/最新研究按钮
            rx -= 126f;
            if (GUI.Button(new Rect(rx, 10f, 118f, 32f), "定位当前/最新"))
            {
                bool hasInsp = !string.IsNullOrEmpty(_selectedId) && _state.NodeMap.ContainsKey(_selectedId);
                float canvasW = hasInsp ? Mathf.Max(220f, w - InspW) : w;
                float canvasH = Mathf.Max(120f, Screen.height - (TopBarH + SubBarH));
                string focusId = _state.GetFocusTargetNodeId();
                CenterOnNode(focusId, canvasW, canvasH, true);
                if (!string.IsNullOrEmpty(focusId) && _state.NodeMap.TryGetValue(focusId, out var fn))
                    ShowToast($"已居中定位：{fn.title}");
            }

            // 开发者模式开关按钮
            rx -= 166f;
            Color prevBg = GUI.backgroundColor;
            GUI.backgroundColor = _state.DeveloperMode
                ? new Color(0.95f, 0.56f, 0.12f, 1f)
                : new Color(0.22f, 0.27f, 0.36f, 1f);
            string devLabel = _state.DeveloperMode ? "开发者模式：开" : "开发者模式：关";
            if (GUI.Button(new Rect(rx, 10f, 158f, 32f), devLabel))
            {
                _state.DeveloperMode = !_state.DeveloperMode;
                ShowToast(_state.DeveloperMode
                    ? "开发者模式已开启：点击任意科技奖章立刻解锁"
                    : "开发者模式已关闭：恢复前置依赖研究规则");
            }
            GUI.backgroundColor = prevBg;

            // 开发者模式快捷按钮
            if (_state.DeveloperMode)
            {
                rx -= 102f;
                if (GUI.Button(new Rect(rx, 10f, 94f, 32f), "一键全解锁"))
                {
                    _state.UnlockAll();
                    ShowToast("已全部解锁所有科技");
                }

                rx -= 92f;
                if (GUI.Button(new Rect(rx, 10f, 84f, 32f), "重置解锁"))
                {
                    _state.ResetToDefault();
                    _pendingCenterOnOpen = true;
                    ShowToast("已重置为初始状态");
                }
            }
        }

        void DrawSubBar(float w)
        {
            float y = TopBarH;
            DrawSolidRect(new Rect(0, y, w, SubBarH), new Color(0.078f, 0.098f, 0.140f, 1f));
            DrawSolidRect(new Rect(0, y + SubBarH - 1f, w, 1f), new Color(0.22f, 0.26f, 0.34f, 1f));

            float x = 16f;
            GUI.Label(new Rect(x, y + 9f, 68f, 24f), "攀升定位:", _inspSectionStyle);
            x += 70f;

            string[] jumpIds = { "era1", "era2", "era3", "era4", "theory" };
            string[] jumpLabels = { "时代一(底部)", "时代二(蒸汽)", "时代三(核能)", "时代四(巅峰)", "理论科学轨" };
            float[] jumpWidths = { 98f, 98f, 98f, 98f, 98f };

            for (int i = 0; i < jumpIds.Length; i++)
            {
                Rect br = new Rect(x, y + 7f, jumpWidths[i], 28f);
                if (GUI.Button(br, jumpLabels[i]))
                {
                    JumpToEra(jumpIds[i], w);
                }
                DrawSolidRect(new Rect(br.x, br.y, 4f, br.height), TechTreeDatabase.GetEraColor(jumpIds[i]));
                x += jumpWidths[i] + 6f;
            }

            // 右侧搜索框
            float searchW = 190f;
            float sx = Mathf.Max(x + 10f, w - searchW - 16f);
            GUI.Label(new Rect(sx - 44f, y + 9f, 44f, 24f), "搜索:", _inspSectionStyle);
            _searchText = GUI.TextField(new Rect(sx, y + 8f, searchW, 26f), _searchText ?? "");
        }

        void JumpToEra(string eraId, float screenW)
        {
            bool hasInsp = !string.IsNullOrEmpty(_selectedId) && _state.NodeMap.ContainsKey(_selectedId);
            float canvasW = hasInsp ? Mathf.Max(220f, screenW - InspW) : screenW;
            float canvasH = Mathf.Max(120f, Screen.height - (TopBarH + SubBarH));

            foreach (var z in TechTreeDatabase.EraZones)
            {
                if (z.id == eraId)
                {
                    _scale = 0.84f;
                    float targetX = eraId == "theory" ? (z.x + z.w * 0.5f) : 940f;
                    float targetY = eraId == "era4" ? (z.y + 180f) : (z.y + z.h * 0.5f);
                    _pan.x = canvasW * 0.5f - targetX * _scale;
                    _pan.y = canvasH * 0.5f - targetY * _scale;
                    return;
                }
            }
        }

        void HandleCanvasInput(Rect canvasRect)
        {
            Event e = Event.current;
            if (e == null) return;

            bool inCanvas = canvasRect.Contains(e.mousePosition);

            if (e.type == EventType.ScrollWheel && inCanvas)
            {
                float factor = e.delta.y < 0 ? 1.1f : 0.9f;
                float newScale = Mathf.Clamp(_scale * factor, 0.30f, 1.55f);
                Vector2 localMouse = e.mousePosition - new Vector2(canvasRect.x, canvasRect.y);
                _pan.x = localMouse.x - (localMouse.x - _pan.x) * (newScale / _scale);
                _pan.y = localMouse.y - (localMouse.y - _pan.y) * (newScale / _scale);
                _scale = newScale;
                e.Use();
            }
            else if (e.type == EventType.MouseDown && inCanvas && (e.button == 0 || e.button == 1 || e.button == 2))
            {
                _isDragging = true;
                _dragMoved = false;
                _dragStartMouse = e.mousePosition;
                _dragStartPan = _pan;
            }
            else if (e.type == EventType.MouseDrag && _isDragging)
            {
                Vector2 delta = e.mousePosition - _dragStartMouse;
                if (delta.sqrMagnitude > 25f) _dragMoved = true;
                _pan = _dragStartPan + delta;
                e.Use();
            }
            else if (e.type == EventType.MouseUp && _isDragging)
            {
                _isDragging = false;
            }
        }

        void DrawCanvas(Rect canvasRect)
        {
            GUI.BeginGroup(canvasRect);

            string kw = string.IsNullOrWhiteSpace(_searchText) ? null : _searchText.Trim().ToLowerInvariant();
            bool hasSelection = !string.IsNullOrEmpty(_selectedId);
            _hoveredId = null;

            // 1. 绘制时代分区水平/纵向背景带
            foreach (var z in TechTreeDatabase.EraZones)
            {
                Rect zr = WorldToCanvas(z.x, z.y, z.w, z.h);
                if (!Overlaps(zr, canvasRect.width, canvasRect.height)) continue;

                DrawSolidRect(zr, new Color(z.color.r, z.color.g, z.color.b, 0.03f));
                DrawBorder(zr, new Color(z.color.r, z.color.g, z.color.b, 0.22f), 1.2f);
            }

            // 2. 绘制自下而上的正交阶梯连线
            foreach (var n in TechTreeDatabase.Nodes)
            {
                if (n.prereq == null) continue;
                float nSize = n.GetSize();
                Vector2 childBottom = WorldToCanvasPoint(n.x + nSize * 0.5f, n.y + nSize);

                foreach (var pid in n.prereq)
                {
                    if (!_state.NodeMap.TryGetValue(pid, out var p)) continue;
                    float pSize = p.GetSize();
                    Vector2 parentTop = WorldToCanvasPoint(p.x + pSize * 0.5f, p.y);

                    if (Mathf.Max(parentTop.x, childBottom.x) < -40f || Mathf.Min(parentTop.x, childBottom.x) > canvasRect.width + 40f ||
                        Mathf.Max(parentTop.y, childBottom.y) < -40f || Mathf.Min(parentTop.y, childBottom.y) > canvasRect.height + 40f)
                        continue;

                    bool parentUnlocked = _state.IsUnlocked(pid);
                    bool childUnlocked = _state.IsUnlocked(n.id);
                    bool childResearching = _state.GetState(n.id) == TechNodeState.Researching;

                    // 未解锁路径：暗淡低对比度灰线；已打通路径：翠绿/暖金高亮
                    Color lineCol = new Color(0.24f, 0.29f, 0.38f, 0.38f);
                    float thickness = Mathf.Max(1.4f, 2.0f * _scale);

                    if (parentUnlocked && childUnlocked)
                    {
                        lineCol = new Color(0.18f, 0.80f, 0.44f, 0.92f);
                        thickness = Mathf.Max(2.2f, 3.4f * _scale);
                    }
                    else if (parentUnlocked && childResearching)
                    {
                        lineCol = new Color(0.28f, 0.85f, 1.00f, 0.95f);
                        thickness = Mathf.Max(2.2f, 3.2f * _scale);
                    }
                    else if (parentUnlocked)
                    {
                        lineCol = new Color(0.55f, 0.64f, 0.76f, 0.55f);
                        thickness = Mathf.Max(1.6f, 2.2f * _scale);
                    }

                    if (hasSelection)
                    {
                        bool isUp = (n.id == _selectedId || (_selUp != null && _selUp.Contains(n.id))) &&
                                    (_selUp != null && _selUp.Contains(pid));
                        bool isDown = (pid == _selectedId || (_selDown != null && _selDown.Contains(pid))) &&
                                      (_selDown != null && _selDown.Contains(n.id));
                        if (isUp)
                        {
                            lineCol = new Color(0.28f, 0.78f, 1.00f, 1f);
                            thickness = Mathf.Max(2.5f, 3.8f * _scale);
                        }
                        else if (isDown)
                        {
                            lineCol = new Color(0.98f, 0.60f, 0.24f, 1f);
                            thickness = Mathf.Max(2.5f, 3.8f * _scale);
                        }
                        else
                        {
                            lineCol.a *= 0.14f;
                        }
                    }
                    else if (kw != null)
                    {
                        lineCol.a *= 0.18f;
                    }

                    int laneSeed = (pid.GetHashCode() ^ (n.id.GetHashCode() * 397)) & 7;
                    float laneOffset = (laneSeed - 3.5f) * 3.2f * _scale;
                    DrawOrthogonalUpwardEdge(parentTop, childBottom, lineCol, thickness, laneOffset);
                }
            }

            // 3. 绘制所有纯 Logo 八边形/圆形奖章节点（彻底移除遮挡图标的对勾角标）
            bool clickedAnyNode = false;
            float pulse = 0.5f + 0.5f * Mathf.Sin(Time.realtimeSinceStartup * 4.5f);

            // 绿框标准色（已解锁完成时整圈不透明绿色框）
            Color unlockedGreenFrame = new Color(0.16f, 0.86f, 0.44f, 1.0f);

            foreach (var n in TechTreeDatabase.Nodes)
            {
                float sz = n.GetSize();
                Rect nr = WorldToCanvas(n.x, n.y, sz, sz);
                if (!Overlaps(nr, canvasRect.width, canvasRect.height)) continue;

                TechNodeState st = _state.GetState(n.id);
                Color eraCol = TechTreeDatabase.GetEraColor(n.era);

                bool dimmed = false;
                bool isSel = hasSelection && n.id == _selectedId;
                bool isUp = hasSelection && _selUp != null && _selUp.Contains(n.id);
                bool isDown = hasSelection && _selDown != null && _selDown.Contains(n.id);

                if (hasSelection && !isSel && !isUp && !isDown) dimmed = true;
                else if (!hasSelection && kw != null)
                {
                    bool match = n.title.ToLowerInvariant().Contains(kw) || n.desc.ToLowerInvariant().Contains(kw);
                    if (!match && n.unlocks != null)
                    {
                        for (int i = 0; i < n.unlocks.Length; i++)
                            if (n.unlocks[i].ToLowerInvariant().Contains(kw)) { match = true; break; }
                    }
                    if (!match) dimmed = true;
                }

                float dimFactor = dimmed ? 0.22f : 1.0f;
                bool isHovered = nr.Contains(Event.current.mousePosition);
                if (isHovered)
                {
                    _hoveredId = n.id;
                    float grow = 3.2f * _scale;
                    nr = new Rect(nr.x - grow, nr.y - grow, nr.width + grow * 2f, nr.height + grow * 2f);
                }

                // 核心视觉区分：
                // - 未解锁 (Locked)：半透明奖章（整体 alpha = 0.34f），灰暗通透；
                // - 可解锁 / 正在研究 (Available / Researching)：高可见度清晰奖章；
                // - 已解锁完成 (Unlocked)：完全不透明（alpha = 1.0f），外圈用不透明绿色八边形/圆形框整圈圈起！
                float nodeAlpha;
                Color fillCol;
                Color rimCol;
                float iconBright;

                if (st == TechNodeState.Unlocked)
                {
                    nodeAlpha = 1.0f * dimFactor;
                    fillCol = new Color(0.11f, 0.17f, 0.16f, nodeAlpha);
                    rimCol = isSel
                        ? Color.Lerp(unlockedGreenFrame, new Color(1.0f, 0.82f, 0.25f, 1f), 0.35f) * new Color(1f, 1f, 1f, dimFactor)
                        : new Color(unlockedGreenFrame.r, unlockedGreenFrame.g, unlockedGreenFrame.b, nodeAlpha);
                    iconBright = 1.0f;
                }
                else if (st == TechNodeState.Researching)
                {
                    nodeAlpha = 1.0f * dimFactor;
                    fillCol = new Color(0.11f, 0.20f, 0.28f, nodeAlpha);
                    Color pulseCol = Color.Lerp(new Color(0.22f, 0.85f, 1f, 1f), new Color(0.98f, 0.88f, 0.55f, 1f), pulse);
                    rimCol = new Color(pulseCol.r, pulseCol.g, pulseCol.b, nodeAlpha);
                    iconBright = 1.0f;
                }
                else if (st == TechNodeState.Available)
                {
                    nodeAlpha = 0.92f * dimFactor;
                    fillCol = new Color(0.12f, 0.16f, 0.23f, nodeAlpha);
                    rimCol = isSel
                        ? new Color(1.00f, 0.72f, 0.18f, dimFactor)
                        : new Color(eraCol.r * 0.85f + 0.15f, eraCol.g * 0.85f + 0.15f, eraCol.b * 0.85f + 0.15f, nodeAlpha);
                    iconBright = 0.96f;
                }
                else // Locked（未解锁：半透明奖章）
                {
                    nodeAlpha = (isHovered || isSel ? 0.62f : 0.34f) * dimFactor;
                    fillCol = new Color(0.10f, 0.12f, 0.17f, nodeAlpha);
                    rimCol = isSel
                        ? new Color(1.00f, 0.72f, 0.18f, 0.85f * dimFactor)
                        : (isUp
                            ? new Color(0.28f, 0.78f, 1.00f, 0.85f * dimFactor)
                            : (isDown
                                ? new Color(0.98f, 0.60f, 0.24f, 0.85f * dimFactor)
                                : new Color(0.36f, 0.42f, 0.52f, nodeAlpha)));
                    iconBright = 0.72f;
                }

                Texture2D haloTex = TechTreeIconGenerator.GetMedallionHalo(n.shape);
                Texture2D fillTex = TechTreeIconGenerator.GetMedallionFill(n.shape);
                Texture2D borderTex = TechTreeIconGenerator.GetMedallionBorder(n.shape);

                // 1) 外侧深色衬底光晕（隔断穿过节点背后的连线，让绿框或半透明边缘干净利落）
                DrawTintedTexture(nr, haloTex, new Color(0.05f, 0.07f, 0.10f, st == TechNodeState.Unlocked ? 0.98f * dimFactor : nodeAlpha * 0.85f));

                // 2) 奖章内部底色
                DrawTintedTexture(nr, fillTex, fillCol);

                // 3) 专属独一无二 Logo（居中完整展示，无任何角标遮挡）
                float iconInset = nr.width * 0.18f;
                Rect iconRect = new Rect(nr.x + iconInset, nr.y + iconInset, nr.width - iconInset * 2f, nr.height - iconInset * 2f);
                Texture2D iconTex = TechTreeIconGenerator.GetNodeIcon(n.id);
                DrawTintedTexture(iconRect, iconTex, new Color(iconBright, iconBright, iconBright, nodeAlpha));

                // 4) 奖章八边形/圆形外框（已解锁为不透明翠绿色整圈框！）
                DrawTintedTexture(nr, borderTex, rimCol);

                // 5) 人类群星闪耀彩蛋节点：在奖章外缘右上角点亮一枚小巧金星标记（不遮挡 Logo）
                if (!string.IsNullOrEmpty(n.story) && _scale >= 0.48f)
                {
                    float pipSz = Mathf.Clamp(16f * _scale, 11f, 18f);
                    Rect pipR = new Rect(nr.xMax - pipSz * 0.72f, nr.y - pipSz * 0.18f, pipSz, pipSz);
                    Color prevC = GUI.color;
                    GUI.color = new Color(1f, 0.85f, 0.25f, Mathf.Max(0.45f, nodeAlpha));
                    GUI.Label(pipR, "✦", _starPipStyle);
                    GUI.color = prevC;
                }

                // 点击交互
                if (_activeStoryModalNode == null && Event.current.type == EventType.MouseUp && Event.current.button == 0 &&
                    !_dragMoved && nr.Contains(Event.current.mousePosition))
                {
                    clickedAnyNode = true;
                    OnNodeClicked(n);
                    Event.current.Use();
                }
            }

            // 4. 在最上层绘制时代标签徽牌（避免被连线压住看不清）
            foreach (var z in TechTreeDatabase.EraZones)
            {
                Rect zr = WorldToCanvas(z.x, z.y, z.w, z.h);
                if (!Overlaps(zr, canvasRect.width, canvasRect.height)) continue;

                float badgeW = Mathf.Min(zr.width - 16f, 340f);
                Rect labelBg = new Rect(zr.x + 10f, zr.y + 8f, badgeW, 24f);
                DrawSolidRect(labelBg, new Color(0.06f, 0.08f, 0.12f, 0.86f));
                DrawSolidRect(new Rect(labelBg.x, labelBg.y, 4f, labelBg.height), z.color);
                _eraLabelStyle.normal.textColor = new Color(z.color.r, z.color.g, z.color.b, 0.95f);
                GUI.Label(new Rect(labelBg.x + 10f, labelBg.y, labelBg.width - 14f, 24f), z.label, _eraLabelStyle);
            }

            // 点击画布空白处收起详情面板
            if (!clickedAnyNode && Event.current.type == EventType.MouseUp && Event.current.button == 0 &&
                !_dragMoved && new Rect(0, 0, canvasRect.width, canvasRect.height).Contains(Event.current.mousePosition))
            {
                SelectNode(null);
            }

            GUI.EndGroup();
        }

        void OnNodeClicked(TechNodeData node)
        {
            SelectNode(node.id);

            // 开发者模式：点击任何科技立刻解锁（含彩蛋弹窗）
            if (_state.DeveloperMode && !_state.IsUnlocked(node.id))
            {
                TriggerUnlockWithStarlight(node, true);
            }
        }

        void DrawHoverTooltip(TechNodeData node, float screenW, float screenH)
        {
            Vector2 mp = Event.current.mousePosition;
            TechNodeState st = _state.GetState(node.id);
            string stStr = st == TechNodeState.Unlocked ? "已解锁（绿框完成）"
                : (st == TechNodeState.Researching ? "当天正在研究"
                : (st == TechNodeState.Available ? "可开始研究" : "未解锁（半透明）"));

            float tw = 270f;
            float th = 54f;
            float tx = Mathf.Clamp(mp.x + 16f, 12f, screenW - tw - 12f);
            float ty = Mathf.Clamp(mp.y - th - 10f, TopBarH + SubBarH + 8f, screenH - th - 40f);

            Rect tr = new Rect(tx, ty, tw, th);
            DrawSolidRect(tr, new Color(0.06f, 0.08f, 0.12f, 0.96f));
            Color borderC = st == TechNodeState.Unlocked
                ? new Color(0.16f, 0.86f, 0.44f, 0.95f)
                : new Color(0.95f, 0.89f, 0.70f, 0.85f);
            DrawBorder(tr, borderC, 1.5f);

            GUI.Label(new Rect(tr.x + 10f, tr.y + 5f, tr.width - 20f, 22f), node.title, _tooltipTitleStyle);
            _tooltipSubStyle.normal.textColor = TechTreeDatabase.GetEraColor(node.era);
            GUI.Label(new Rect(tr.x + 10f, tr.y + 27f, tr.width - 20f, 20f),
                $"{TechTreeDatabase.GetEraDisplayName(node.era)} · {stStr}", _tooltipSubStyle);
            _tooltipSubStyle.normal.textColor = new Color(0.72f, 0.80f, 0.90f);
        }

        void DrawInspector(Rect r)
        {
            var n = _state.NodeMap[_selectedId];
            TechNodeState st = _state.GetState(n.id);
            Color eraCol = TechTreeDatabase.GetEraColor(n.era);

            DrawSolidRect(r, new Color(0.065f, 0.084f, 0.122f, 0.99f));
            DrawSolidRect(new Rect(r.x, r.y, 2f, r.height),
                st == TechNodeState.Unlocked ? new Color(0.16f, 0.86f, 0.44f, 0.75f) : new Color(0.95f, 0.89f, 0.70f, 0.45f));

            GUILayout.BeginArea(new Rect(r.x + 16f, r.y + 14f, r.width - 32f, r.height - 28f));

            // 头部：所属时代 + 关闭按钮
            GUILayout.BeginHorizontal();
            _inspEraStyle.normal.textColor = eraCol;
            GUILayout.Label(TechTreeDatabase.GetEraDisplayName(n.era), _inspEraStyle);
            if (GUILayout.Button("✕", GUILayout.Width(30f), GUILayout.Height(24f)))
            {
                SelectNode(null);
                GUILayout.EndHorizontal();
                GUILayout.EndArea();
                return;
            }
            GUILayout.EndHorizontal();

            GUILayout.Space(6f);

            // 详情顶部：大号专属 Logo 预览（同步展示已解锁绿框 / 未解锁半透明效果）
            GUILayout.BeginHorizontal();
            Rect previewBox = GUILayoutUtility.GetRect(78f, 78f, GUILayout.Width(78f), GUILayout.Height(78f));
            float prevAlpha = st == TechNodeState.Locked ? 0.42f : 1.0f;
            Color prevRim = st == TechNodeState.Unlocked
                ? new Color(0.16f, 0.86f, 0.44f, 1.0f)
                : (st == TechNodeState.Locked
                    ? new Color(0.38f, 0.44f, 0.54f, prevAlpha)
                    : new Color(0.95f, 0.89f, 0.70f, 1.0f));
            DrawTintedTexture(previewBox, TechTreeIconGenerator.GetMedallionFill(n.shape), new Color(0.12f, 0.17f, 0.22f, prevAlpha));
            Rect iconPrev = new Rect(previewBox.x + 14f, previewBox.y + 14f, 50f, 50f);
            DrawTintedTexture(iconPrev, TechTreeIconGenerator.GetNodeIcon(n.id), new Color(1f, 1f, 1f, prevAlpha));
            DrawTintedTexture(previewBox, TechTreeIconGenerator.GetMedallionBorder(n.shape), prevRim);

            GUILayout.Space(10f);
            GUILayout.BeginVertical();
            GUILayout.Label(n.title, _inspTitleStyle);
            string stateBadge = st == TechNodeState.Unlocked ? "状态：已解锁（绿框完成）"
                : (st == TechNodeState.Researching ? "状态：当天正在研究"
                : (st == TechNodeState.Available ? "状态：前置已满足，可研究" : "状态：未解锁（前置未完成）"));
            GUILayout.Label(stateBadge, _statStyle);
            GUILayout.EndVertical();
            GUILayout.EndHorizontal();

            GUILayout.Space(10f);

            // 操作按钮区
            Color prevBg = GUI.backgroundColor;
            if (st == TechNodeState.Unlocked)
            {
                GUI.backgroundColor = new Color(0.12f, 0.68f, 0.34f, 1f);
                GUILayout.Button("✓ 该科技已研究解锁", GUILayout.Height(34f));
            }
            else if (_state.DeveloperMode)
            {
                GUI.backgroundColor = new Color(0.95f, 0.56f, 0.12f, 1f);
                if (GUILayout.Button("⚡ 开发者模式：立刻解锁", GUILayout.Height(36f)))
                {
                    TriggerUnlockWithStarlight(n, true);
                }
            }
            else if (_state.CanUnlock(n.id))
            {
                GUILayout.BeginHorizontal();
                if (st != TechNodeState.Researching)
                {
                    GUI.backgroundColor = new Color(0.08f, 0.54f, 0.78f, 1f);
                    if (GUILayout.Button("🔬 设为当前研究", GUILayout.Height(34f)))
                    {
                        if (_state.SetCurrentResearch(n.id))
                            ShowToast($"已设为当前研究：{n.title}");
                    }
                }
                GUI.backgroundColor = new Color(0.13f, 0.66f, 0.36f, 1f);
                if (GUILayout.Button("🔓 完成研究（解锁）", GUILayout.Height(34f)))
                {
                    TriggerUnlockWithStarlight(n, false);
                }
                GUILayout.EndHorizontal();
            }
            else
            {
                GUI.backgroundColor = new Color(0.24f, 0.28f, 0.35f, 1f);
                GUILayout.Button("🔒 需先解锁全部上游前置科技", GUILayout.Height(34f));
            }
            GUI.backgroundColor = prevBg;

            GUILayout.Space(10f);

            _inspScroll = GUILayout.BeginScrollView(_inspScroll);

            // 科技说明
            GUILayout.Label("科技详情与定位", _inspSectionStyle);
            GUILayout.Space(4f);
            GUILayout.Label(n.desc, _inspBodyStyle);

            // 科技之外的故事 · 人类群星闪耀时（斜体引言块）
            if (!string.IsNullOrEmpty(n.story))
            {
                GUILayout.Space(8f);
                string quoted = "<i>“" + n.story + "”</i>";
                float contentW = r.width - 54f;
                float storyH = _inspStoryStyle.CalcHeight(new GUIContent(quoted), contentW);
                Rect storyRect = GUILayoutUtility.GetRect(contentW, storyH + 4f);
                DrawSolidRect(storyRect, new Color(0.96f, 0.62f, 0.04f, 0.10f));
                DrawSolidRect(new Rect(storyRect.x, storyRect.y, 3f, storyRect.height), new Color(0.96f, 0.68f, 0.16f, 0.95f));
                GUI.Label(storyRect, quoted, _inspStoryStyle);
                GUILayout.Space(5f);
                Color prevSb = GUI.backgroundColor;
                GUI.backgroundColor = new Color(0.88f, 0.58f, 0.14f, 1f);
                if (GUILayout.Button("✦ 弹出「人类群星闪耀」彩蛋对话", GUILayout.Height(28f)))
                {
                    _activeStoryModalNode = n;
                }
                GUI.backgroundColor = prevSb;
            }
            GUILayout.Space(12f);

            // 解锁内容
            GUILayout.Label("解锁建筑 / 物品 / 机制", _inspSectionStyle);
            GUILayout.Space(4f);
            if (n.unlocks != null && n.unlocks.Length > 0)
            {
                for (int i = 0; i < n.unlocks.Length; i++)
                    GUILayout.Label("• " + n.unlocks[i], _tagStyle);
            }
            else
            {
                GUILayout.Label("无", _inspBodyStyle);
            }
            GUILayout.Space(12f);

            // 上游前置科技
            GUILayout.Label("上游前置科技（点击定位）", _inspSectionStyle);
            GUILayout.Space(4f);
            if (n.prereq == null || n.prereq.Length == 0)
            {
                GUILayout.Label("无（初始起点）", _inspBodyStyle);
            }
            else
            {
                foreach (var pid in n.prereq)
                {
                    string pTitle = _state.NodeMap.TryGetValue(pid, out var pn) ? pn.title : pid;
                    bool pUnlocked = _state.IsUnlocked(pid);
                    string prefix = pUnlocked ? "[已解锁] " : "[未解锁] ";
                    if (GUILayout.Button(prefix + pTitle, GUILayout.Height(26f)))
                    {
                        CenterOnNode(pid, Screen.width - InspW, Screen.height - (TopBarH + SubBarH), true);
                    }
                }
            }
            GUILayout.Space(12f);

            // 下游解锁科技
            GUILayout.Label("下游解锁科技（点击定位）", _inspSectionStyle);
            GUILayout.Space(4f);
            if (_state.NextMap.TryGetValue(n.id, out var nexts) && nexts.Count > 0)
            {
                foreach (var nid in nexts)
                {
                    string nTitle = _state.NodeMap.TryGetValue(nid, out var nn) ? nn.title : nid;
                    bool nUnlocked = _state.IsUnlocked(nid);
                    string prefix = nUnlocked ? "[已解锁] " : "";
                    if (GUILayout.Button(prefix + nTitle, GUILayout.Height(26f)))
                    {
                        CenterOnNode(nid, Screen.width - InspW, Screen.height - (TopBarH + SubBarH), true);
                    }
                }
            }
            else
            {
                GUILayout.Label("当前路线巅峰终点", _inspBodyStyle);
            }

            GUILayout.EndScrollView();
            GUILayout.EndArea();
        }

        void DrawStarlightModal(float screenW, float screenH)
        {
            var node = _activeStoryModalNode;
            if (node == null) return;

            // 全屏暗幕，阻断背后点击（必须点击下方对话式回应按钮）
            DrawSolidRect(new Rect(0f, 0f, screenW, screenH), new Color(0.02f, 0.03f, 0.06f, 0.84f));

            Color eraCol = TechTreeDatabase.GetEraColor(node.era);
            Color goldCol = new Color(0.98f, 0.78f, 0.24f, 1f);

            float cardW = Mathf.Min(620f, screenW - 48f);
            float innerW = cardW - 56f;
            string quoted = "<i>“" + node.story + "”</i>";
            float quoteH = Mathf.Max(78f, _modalQuoteStyle.CalcHeight(new GUIContent(quoted), innerW - 12f) + 12f);

            string replyText = string.IsNullOrEmpty(node.storyResponse)
                ? "我们已听见群星的回响。"
                : node.storyResponse;
            string btnLabel = "「" + replyText + "」";
            float btnH = Mathf.Max(46f, _modalReplyBtnStyle.CalcHeight(new GUIContent(btnLabel), innerW) + 14f);

            float cardH = 268f + quoteH + btnH;
            cardH = Mathf.Min(cardH, screenH - 40f);
            Rect cardR = new Rect((screenW - cardW) * 0.5f, (screenH - cardH) * 0.5f, cardW, cardH);

            // 外光晕与卡片本体
            DrawSolidRect(new Rect(cardR.x - 4f, cardR.y - 4f, cardR.width + 8f, cardR.height + 8f), new Color(goldCol.r, goldCol.g, goldCol.b, 0.16f));
            DrawSolidRect(cardR, new Color(0.065f, 0.090f, 0.145f, 0.99f));
            DrawBorder(cardR, new Color(goldCol.r, goldCol.g, goldCol.b, 0.85f), 2f);
            DrawSolidRect(new Rect(cardR.x + 2f, cardR.y + 2f, cardR.width - 4f, 4f), eraCol);

            float y = cardR.y + 18f;

            // 顶标
            GUI.Label(new Rect(cardR.x + 20f, y, cardW - 40f, 22f), "✦  人 类 群 星 闪 耀 时  ✦", _modalBadgeStyle);
            y += 28f;

            // 大号发光奖章
            float medSz = 84f;
            Rect medR = new Rect(cardR.x + (cardW - medSz) * 0.5f, y, medSz, medSz);
            DrawTintedTexture(medR, TechTreeIconGenerator.GetMedallionHalo(node.shape), new Color(goldCol.r, goldCol.g, goldCol.b, 0.25f));
            DrawTintedTexture(medR, TechTreeIconGenerator.GetMedallionFill(node.shape), new Color(0.11f, 0.17f, 0.22f, 1f));
            Rect iconR = new Rect(medR.x + 15f, medR.y + 15f, medSz - 30f, medSz - 30f);
            DrawTintedTexture(iconR, TechTreeIconGenerator.GetNodeIcon(node.id), Color.white);
            DrawTintedTexture(medR, TechTreeIconGenerator.GetMedallionBorder(node.shape), goldCol);
            y += medSz + 8f;

            // 时代标签 + 科技标题
            _modalEraStyle.normal.textColor = eraCol;
            GUI.Label(new Rect(cardR.x + 24f, y, cardW - 48f, 20f), TechTreeDatabase.GetEraDisplayName(node.era), _modalEraStyle);
            y += 22f;

            GUI.Label(new Rect(cardR.x + 24f, y, cardW - 48f, 34f), node.title, _modalTitleStyle);
            y += 40f;

            // 斜体史诗文案块
            Rect quoteR = new Rect(cardR.x + 28f, y, innerW, quoteH);
            DrawSolidRect(quoteR, new Color(0.96f, 0.62f, 0.04f, 0.10f));
            DrawSolidRect(new Rect(quoteR.x, quoteR.y, 4f, quoteR.height), goldCol);
            GUI.Label(quoteR, quoted, _modalQuoteStyle);
            y += quoteH + 12f;

            // 引导语
            GUI.Label(new Rect(cardR.x + 28f, y, innerW, 20f), "—— 作为文明的领航者，你将如何回应这段历史？", _modalPromptStyle);
            y += 24f;

            // 对话式回应按钮（点击回应并关闭弹窗）
            Rect btnR = new Rect(cardR.x + 28f, y, innerW, btnH);
            Color prevBg = GUI.backgroundColor;
            GUI.backgroundColor = new Color(0.86f, 0.56f, 0.12f, 1f);
            if (GUI.Button(btnR, btnLabel, _modalReplyBtnStyle))
            {
                _activeStoryModalNode = null;
            }
            GUI.backgroundColor = prevBg;
            DrawBorder(btnR, new Color(goldCol.r, goldCol.g, goldCol.b, 0.95f), 1.5f);
        }

        // ==================== 坐标与绘制辅助 ====================

        Rect WorldToCanvas(float wx, float wy, float ww, float wh)
        {
            return new Rect(wx * _scale + _pan.x, wy * _scale + _pan.y, ww * _scale, wh * _scale);
        }

        Vector2 WorldToCanvasPoint(float wx, float wy)
        {
            return new Vector2(wx * _scale + _pan.x, wy * _scale + _pan.y);
        }

        static bool Overlaps(Rect r, float viewW, float viewH)
        {
            return r.xMax >= -30f && r.x <= viewW + 30f && r.yMax >= -30f && r.y <= viewH + 30f;
        }

        static void DrawSolidRect(Rect r, Color col)
        {
            Color prev = GUI.color;
            GUI.color = col;
            GUI.DrawTexture(r, Texture2D.whiteTexture);
            GUI.color = prev;
        }

        static void DrawTintedTexture(Rect r, Texture2D tex, Color col)
        {
            if (tex == null) return;
            Color prev = GUI.color;
            GUI.color = col;
            GUI.DrawTexture(r, tex, ScaleMode.StretchToFill, true);
            GUI.color = prev;
        }

        static void DrawBorder(Rect r, Color col, float t)
        {
            DrawSolidRect(new Rect(r.x, r.y, r.width, t), col);
            DrawSolidRect(new Rect(r.x, r.yMax - t, r.width, t), col);
            DrawSolidRect(new Rect(r.x, r.y, t, r.height), col);
            DrawSolidRect(new Rect(r.xMax - t, r.y, t, r.height), col);
        }

        /// <summary>绘制自下而上的正交阶梯母线（垂直上升 ➔ 水平总线 ➔ 垂直接入子节点）。</summary>
        static void DrawOrthogonalUpwardEdge(Vector2 bottomParent, Vector2 topChild, Color col, float thickness, float laneOffset)
        {
            float half = thickness * 0.5f;
            if (Mathf.Abs(bottomParent.x - topChild.x) < 2f)
            {
                float yMin = Mathf.Min(bottomParent.y, topChild.y);
                float yMax = Mathf.Max(bottomParent.y, topChild.y);
                DrawSolidRect(new Rect(bottomParent.x - half, yMin, thickness, yMax - yMin), col);
                return;
            }

            float midY = Mathf.Lerp(bottomParent.y, topChild.y, 0.5f) + laneOffset;

            // 1. 从父节点顶部垂直向上至 midY
            float v1Min = Mathf.Min(bottomParent.y, midY);
            float v1Max = Mathf.Max(bottomParent.y, midY);
            DrawSolidRect(new Rect(bottomParent.x - half, v1Min, thickness, v1Max - v1Min + half), col);

            // 2. 沿 midY 水平横移至子节点 X
            float hMin = Mathf.Min(bottomParent.x, topChild.x);
            float hMax = Mathf.Max(bottomParent.x, topChild.x);
            DrawSolidRect(new Rect(hMin - half, midY - half, (hMax - hMin) + thickness, thickness), col);

            // 3. 从 midY 垂直向上接入子节点底部
            float v2Min = Mathf.Min(midY, topChild.y);
            float v2Max = Mathf.Max(midY, topChild.y);
            DrawSolidRect(new Rect(topChild.x - half, v2Min, thickness, v2Max - v2Min + half), col);
        }
    }
}
