using UnityEngine;
using UnityEngine.SceneManagement;

/// <summary>
/// Demo5 选择页（UI 层，场景入口 Page，第一层）：
/// 先选「新建世界 / 加载存档」；选加载时在本页先挑具体存档文件，确认后才进入星球页（第二层）。
/// 职责：绘制两屏界面、把选择结果写入 SaveSessionController 并切场景；只做界面与输入转发。
/// 不做：不生成星球、不解析存档内容、不直接读写文件（列表与读取调用 SaveCore 的静态查询接口）。
/// 依赖：SaveCore（List / TryLoad / SaveDir）、SaveSessionController（写入 Mode 与 Pending）、Entity 层的 SaveFileInfo / SaveData。
/// 线程：Start / Update / OnGUI 均在主线程；IMGUI 只在 OnGUI 内绘制，文件查询在按钮回调的主线程同步完成。
/// </summary>
public class Demo5EntryPage : MonoBehaviour
{
    /// <summary>存档列表每行高度（像素，含行间距）；用于计算滚动内容总高度。</summary>
    const float RowHeight = 86f;

    /// <summary>标题 / 副标题 / 卡片标题 / 卡片说明 / 按钮 / 行标题 / 行说明 / 小字 / 整行点击热区九套样式；EnsureStyles 首次调用时创建。</summary>
    GUIStyle _title, _sub, _cardTitle, _cardSub, _btn, _rowTitle, _rowSub, _small, _rowHit;

    /// <summary>是否处于第二屏（选择存档文件）；由「加载存档」按钮与 Update 的 Esc 分支写入。</summary>
    bool _picking;
    /// <summary>当前存档列表快照（按修改时间倒序；空数组表示没有存档）；由 RefreshSaves 从 SaveCore.List 写入。</summary>
    SaveFileInfo[] _saves = new SaveFileInfo[0];
    /// <summary>存档列表滚动位置（像素）；由 GUI.BeginScrollView 读写。</summary>
    Vector2 _scroll;
    /// <summary>当前选中的存档下标（-1=未选中，有效范围 -1 ~ _saves.Length-1）；由列表点击与 RefreshSaves 写入。</summary>
    int _selected = -1;
    /// <summary>界面底部错误提示（空字符串=无错误）；由 LoadSelected / EnterScene 写入，RefreshSaves 清空。</summary>
    string _error = "";

    /// <summary>
    /// 启动时加载一次存档列表。
    /// </summary>
    /// <returns>void；副作用：写入 _saves / _selected / _error 三个字段。</returns>
    void Start()
    {
        RefreshSaves();
    }

    /// <summary>
    /// 懒加载 IMGUI 样式：只在首次调用（_title 为空）时创建，之后直接返回。
    /// </summary>
    /// <returns>void；副作用：写入九个样式字段。</returns>
    void EnsureStyles()
    {
        if (_title != null) return;
        _title = new GUIStyle(GUI.skin.label)
        {
            fontSize = 40,
            fontStyle = FontStyle.Bold,
            alignment = TextAnchor.MiddleCenter,
            normal = { textColor = new Color(0.92f, 0.96f, 1f) }
        };
        _sub = new GUIStyle(GUI.skin.label)
        {
            fontSize = 16,
            alignment = TextAnchor.MiddleCenter,
            wordWrap = true,
            normal = { textColor = new Color(0.64f, 0.74f, 0.86f) }
        };
        _cardTitle = new GUIStyle(GUI.skin.label)
        {
            fontSize = 26,
            fontStyle = FontStyle.Bold,
            alignment = TextAnchor.MiddleCenter,
            normal = { textColor = Color.white }
        };
        _cardSub = new GUIStyle(GUI.skin.label)
        {
            fontSize = 13,
            alignment = TextAnchor.UpperCenter,
            wordWrap = true,
            normal = { textColor = new Color(0.72f, 0.80f, 0.90f) }
        };
        _btn = new GUIStyle(GUI.skin.button) { fontSize = 18 };
        _rowTitle = new GUIStyle(GUI.skin.label)
        {
            fontSize = 17,
            fontStyle = FontStyle.Bold,
            normal = { textColor = Color.white }
        };
        _rowSub = new GUIStyle(GUI.skin.label)
        {
            fontSize = 13,
            wordWrap = true,
            normal = { textColor = new Color(0.72f, 0.80f, 0.90f) }
        };
        _small = new GUIStyle(GUI.skin.label) { fontSize = 11, wordWrap = true };
        _small.normal.textColor = new Color(0.55f, 0.64f, 0.74f);
        // 整行点击热区：去掉按钮背景，只接收点击
        _rowHit = new GUIStyle(GUI.skin.button);
        _rowHit.normal.background = null;
        _rowHit.hover.background = null;
        _rowHit.active.background = null;
        _rowHit.border = new RectOffset();
        _rowHit.padding = new RectOffset();
    }

    /// <summary>
    /// 处理 Esc：第二屏先退回第一屏，第一屏则返回主菜单。
    /// </summary>
    /// <returns>void；副作用：写入 _picking，或复位会话并切换场景。</returns>
    void Update()
    {
        if (Input.GetKeyDown(KeyCode.Escape))
        {
            if (_picking) _picking = false;
            else BackToMenu();
        }
    }

    /// <summary>
    /// 重新枚举存档目录并清空当前选择与错误提示。
    /// </summary>
    /// <returns>void；副作用：写入 _saves / _selected / _error。</returns>
    void RefreshSaves()
    {
        _saves = SaveCore.List();
        _selected = -1;
        _error = "";
    }

    /// <summary>
    /// 绘制整页背景，并按当前状态分发到第一屏（新建 / 加载）或第二屏（选择存档文件）。
    /// </summary>
    /// <returns>void；副作用：仅绘制 IMGUI 并响应按钮，可能写入 _picking / _selected 或触发切场景。</returns>
    void OnGUI()
    {
        EnsureStyles();
        float w = Screen.width;
        float h = Screen.height;

        GUI.color = new Color(0.03f, 0.05f, 0.09f, 1f);
        GUI.DrawTexture(new Rect(0, 0, w, h), Texture2D.whiteTexture);
        GUI.color = Color.white;

        if (_picking) DrawPicker(w, h);
        else DrawChoices(w, h);
    }

    // ------------------------------------------------------------------ 第一屏：新建 / 加载

    /// <summary>
    /// 第一屏：绘制「新建世界 / 加载存档」两张卡片与「返回主菜单」按钮。
    /// </summary>
    /// <param name="w">屏幕宽度（像素），用于居中布局。</param>
    /// <param name="h">屏幕高度（像素），用于按比例定位。</param>
    /// <returns>void；副作用：点击卡片时写入会话状态或 _picking，点返回时切场景。</returns>
    void DrawChoices(float w, float h)
    {
        GUI.Label(new Rect(0, h * 0.16f, w, 60), "Demo5 · 游戏数据导入与导出（持续更新）", _title);
        GUI.Label(new Rect(0, h * 0.16f + 62f, w, 30),
            "最后更新 " + SaveCore.LastUpdated + " · 先选择进入方式，进入后左侧面板可切换「导入 / 导出」", _sub);

        float cw = Mathf.Min(400f, w * 0.3f);
        float ch = 150f;
        float gap = 40f;
        float x0 = (w - cw * 2f - gap) * 0.5f;
        float y0 = h * 0.42f;

        DrawCard(new Rect(x0, y0, cw, ch), "新建世界",
            "按当前默认数据层生成一颗新星球\n（种子 / 半径 / 水体 / 森林）",
            () => Enter(SaveSessionController.EntryMode.New));

        DrawCard(new Rect(x0 + cw + gap, y0, cw, ch), "加载存档",
            "先在这里选择具体存档文件\n再按存档数据层重建星球与视角",
            () =>
            {
                _picking = true;
                RefreshSaves();
            });

        float bw = 200f, bh = 46f;
        if (GUI.Button(new Rect((w - bw) * 0.5f, y0 + ch + 48f, bw, bh), "返回主菜单", _btn))
            BackToMenu();
    }

    /// <summary>
    /// 绘制一张入口卡片：底色、标题、说明与「进入」按钮。
    /// </summary>
    /// <param name="r">卡片矩形（屏幕像素）。</param>
    /// <param name="title">卡片标题，不能为空。</param>
    /// <param name="sub">卡片说明文本，可含换行。</param>
    /// <param name="onClick">点击「进入」时的回调，不能为 null。</param>
    /// <returns>void；副作用：点击时执行 onClick（通常写会话并切场景）。</returns>
    void DrawCard(Rect r, string title, string sub, System.Action onClick)
    {
        GUI.color = new Color(0.11f, 0.16f, 0.25f, 0.96f);
        GUI.DrawTexture(r, Texture2D.whiteTexture);
        GUI.color = Color.white;
        GUI.Label(new Rect(r.x + 16f, r.y + 22f, r.width - 32f, 36f), title, _cardTitle);
        GUI.Label(new Rect(r.x + 22f, r.y + 64f, r.width - 44f, 44f), sub, _cardSub);
        if (GUI.Button(new Rect(r.x + (r.width - 160f) * 0.5f, r.yMax - 52f, 160f, 38f), "进入", _btn))
            onClick();
    }

    // ------------------------------------------------------------------ 第二屏：选择存档文件

    /// <summary>
    /// 第二屏：绘制存档列表、选中行高亮与「加载所选存档 / 刷新 / 返回」按钮。
    /// </summary>
    /// <param name="w">屏幕宽度（像素），用于计算列表宽度。</param>
    /// <param name="h">屏幕高度（像素），用于计算列表高度。</param>
    /// <returns>void；副作用：更新 _scroll / _selected / _error，加载成功时切场景。</returns>
    void DrawPicker(float w, float h)
    {
        GUI.Label(new Rect(0, 34f, w, 48f), "Demo5 · 选择要加载的存档", _title);
        GUI.Label(new Rect(0, 86f, w, 26f),
            "存档目录：" + SaveCore.SaveDir + "　·　选中一条后点「加载所选存档」", _sub);

        float listW = Mathf.Min(1200f, w * 0.78f);
        float listX = (w - listW) * 0.5f;
        float listY = 140f;
        float listH = h - listY - 140f;

        _scroll = GUI.BeginScrollView(new Rect(listX, listY, listW, listH), _scroll,
            new Rect(0, 0, listW - 20f, Mathf.Max(listH, _saves.Length * RowHeight)));

        if (_saves.Length == 0)
        {
            GUI.Label(new Rect(10, 12, listW - 40, 40), "存档目录里还没有文件。先「新建世界」进入 Demo5 导出一次。", _rowSub);
        }

        for (int i = 0; i < _saves.Length; i++)
        {
            var f = _saves[i];
            var r = new Rect(0, i * RowHeight, listW - 20f, RowHeight - 10f);

            GUI.color = i == _selected
                ? new Color(0.16f, 0.34f, 0.46f, 0.98f)
                : new Color(0.10f, 0.14f, 0.21f, 0.96f);
            GUI.DrawTexture(r, Texture2D.whiteTexture);
            GUI.color = Color.white;

            if (GUI.Button(r, GUIContent.none, _rowHit)) _selected = i;

            GUI.Label(new Rect(r.x + 14f, r.y + 8f, r.width - 28f, 22f), f.fileName, _rowTitle);
            GUI.Label(new Rect(r.x + 14f, r.y + 32f, r.width - 28f, 20f), f.summary, _rowSub);
            GUI.Label(new Rect(r.x + 14f, r.y + 54f, r.width - 28f, 18f),
                (string.IsNullOrEmpty(f.savedAt) ? f.modifiedLocal : f.savedAt) + " · " +
                (f.sizeBytes / 1024f).ToString("0.0") + " KB", _small);
        }
        GUI.EndScrollView();

        float y = listY + listH + 18f;
        float bw = 220f, bh = 46f;
        bool canLoad = _selected >= 0 && _selected < _saves.Length && _saves[_selected].valid;
        bool old = GUI.enabled;
        GUI.enabled = canLoad;
        if (GUI.Button(new Rect((w - bw) * 0.5f - 150f, y, bw, bh), "加载所选存档", _btn))
            LoadSelected();
        GUI.enabled = old;

        if (GUI.Button(new Rect((w - bw) * 0.5f + 90f, y, 160f, bh), "刷新", _btn))
            RefreshSaves();
        if (GUI.Button(new Rect((w - bw) * 0.5f + 270f, y, 160f, bh), "返回", _btn))
            _picking = false;

        if (!string.IsNullOrEmpty(_error))
            GUI.Label(new Rect(0, y + bh + 8f, w, 24f), _error, _sub);
        else if (!canLoad)
            GUI.Label(new Rect(0, y + bh + 8f, w, 24f), "请先在列表中选择一条存档", _sub);
    }

    /// <summary>
    /// 读取当前选中的存档：成功后写入 SaveSessionController 并进入星球页，失败则把原因写到底部提示。
    /// </summary>
    /// <returns>void；副作用：写入 _error 或 SaveSessionController 的 Mode / Pending，并切换场景。</returns>
    void LoadSelected()
    {
        if (_selected < 0 || _selected >= _saves.Length) return;
        SaveData data;
        string err;
        if (!SaveCore.TryLoad(_saves[_selected].path, out data, out err))
        {
            _error = "读取失败：" + err;
            return;
        }

        SaveSessionController.Pending = data;
        SaveSessionController.Mode = SaveSessionController.EntryMode.Load;
        EnterScene();
    }

    /// <summary>
    /// 以「新建世界」方式进入：写入进入方式、清空待套用存档后切场景。
    /// </summary>
    /// <param name="mode">进入方式（New 或 Load），写入 SaveSessionController.Mode。</param>
    /// <returns>void；副作用：改写 SaveSessionController 的 Mode / Pending 并切换场景。</returns>
    void Enter(SaveSessionController.EntryMode mode)
    {
        SaveSessionController.Mode = mode;
        SaveSessionController.Pending = null;
        EnterScene();
    }

    /// <summary>
    /// 加载星球页场景（Demo5SaveLoad）；场景未注册时把提示写入 _error 并打警告。
    /// </summary>
    /// <returns>void；副作用：成功时切换场景，失败时写入 _error 并输出日志。</returns>
    void EnterScene()
    {
        if (Application.CanStreamedLevelBeLoaded("Demo5SaveLoad"))
        {
            SceneManager.LoadScene("Demo5SaveLoad");
            return;
        }
        _error = "Demo5SaveLoad 未加入 Build Settings（执行 Stellar Era/Setup Demo5 Save Load Scene）";
        Debug.LogWarning("[Demo5] " + _error);
    }

    /// <summary>
    /// 返回主菜单：先复位会话状态，再在场景已注册时加载 MainMenu。
    /// </summary>
    /// <returns>void；副作用：清空 SaveSessionController，并可能切换场景。</returns>
    void BackToMenu()
    {
        SaveSessionController.Reset();
        if (Application.CanStreamedLevelBeLoaded("MainMenu"))
            SceneManager.LoadScene("MainMenu");
    }
}
