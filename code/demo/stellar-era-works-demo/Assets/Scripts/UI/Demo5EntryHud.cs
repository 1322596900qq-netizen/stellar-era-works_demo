using UnityEngine;
using UnityEngine.SceneManagement;

/// <summary>
/// Demo5 选择页（第一层）：先选「新建世界 / 加载存档」；
/// 选加载时在本页先挑具体存档文件，确认后才进入星球页（第二层）。
/// 只负责选模式 / 选文件并跳场景，本身不生成星球。
/// </summary>
public class Demo5EntryHud : MonoBehaviour
{
    const float RowHeight = 86f;

    GUIStyle _title, _sub, _cardTitle, _cardSub, _btn, _rowTitle, _rowSub, _small, _rowHit;

    bool _picking;
    SaveFileInfo[] _saves = new SaveFileInfo[0];
    Vector2 _scroll;
    int _selected = -1;
    string _error = "";

    void Start()
    {
        RefreshSaves();
    }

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

    void Update()
    {
        if (Input.GetKeyDown(KeyCode.Escape))
        {
            if (_picking) _picking = false;
            else BackToMenu();
        }
    }

    void RefreshSaves()
    {
        _saves = SaveService.List();
        _selected = -1;
        _error = "";
    }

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

    void DrawChoices(float w, float h)
    {
        GUI.Label(new Rect(0, h * 0.16f, w, 60), "Demo5 · 游戏数据导入与导出（持续更新）", _title);
        GUI.Label(new Rect(0, h * 0.16f + 62f, w, 30),
            "最后更新 " + SaveService.LastUpdated + " · 先选择进入方式，进入后左侧面板可切换「导入 / 导出」", _sub);

        float cw = Mathf.Min(400f, w * 0.3f);
        float ch = 150f;
        float gap = 40f;
        float x0 = (w - cw * 2f - gap) * 0.5f;
        float y0 = h * 0.42f;

        DrawCard(new Rect(x0, y0, cw, ch), "新建世界",
            "按当前默认数据层生成一颗新星球\n（种子 / 半径 / 水体 / 森林）",
            () => Enter(Demo5Session.EntryMode.New));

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

    void DrawPicker(float w, float h)
    {
        GUI.Label(new Rect(0, 34f, w, 48f), "Demo5 · 选择要加载的存档", _title);
        GUI.Label(new Rect(0, 86f, w, 26f),
            "存档目录：" + SaveService.SaveDir + "　·　选中一条后点「加载所选存档」", _sub);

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

    void LoadSelected()
    {
        if (_selected < 0 || _selected >= _saves.Length) return;
        SaveData data;
        string err;
        if (!SaveService.TryLoad(_saves[_selected].path, out data, out err))
        {
            _error = "读取失败：" + err;
            return;
        }

        Demo5Session.Pending = data;
        Demo5Session.Mode = Demo5Session.EntryMode.Load;
        EnterScene();
    }

    void Enter(Demo5Session.EntryMode mode)
    {
        Demo5Session.Mode = mode;
        Demo5Session.Pending = null;
        EnterScene();
    }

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

    void BackToMenu()
    {
        Demo5Session.Reset();
        if (Application.CanStreamedLevelBeLoaded("MainMenu"))
            SceneManager.LoadScene("MainMenu");
    }
}
