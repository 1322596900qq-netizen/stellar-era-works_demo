using System.Collections;
using System.IO;
using UnityEngine;
using UnityEngine.SceneManagement;

/// <summary>
/// Demo5 星球页（第二层，IMGUI）：左侧常驻面板，顶部切换「导入 / 导出」。
/// 进入方式由 Demo5EntryHud 通过 Demo5Session 传入：新建世界→导出页，加载存档→导入页。
/// 星球只导出数据层；导入后按数据层重新生成星球与视角，不读取任何网格或场景对象。
/// 标题固定带「持续更新」与「最后更新」，新增字段时同步改 SaveService.LastUpdated。
/// </summary>
public class Demo5SaveHud : MonoBehaviour
{
    public ProceduralPlanet planet;
    public PlanetCameraRig rig;

    enum Tab { Import, Export }

    const float RowHeight = 92f;

    Tab _tab = Tab.Export;
    SaveFileInfo[] _files = new SaveFileInfo[0];
    Vector2 _scroll;
    string _status = "";
    float _statusUntil;
    bool _importing;
    Rect _panelRect;

    // 导出进度（导出同样是耗时操作：采集 → 序列化 → 写文件 → 校验）
    bool _exporting;
    string _exportStage = "";
    float _exportShown;
    float _exportTarget;

    GUIStyle _title, _sub, _info, _rowTitle, _rowSub, _btn, _tabOn, _tabOff, _small, _stage, _percent;
    Texture2D _spinner;
    float _spin;
    float _shown;

    void Awake()
    {
        if (planet == null) planet = FindObjectOfType<ProceduralPlanet>();
        if (rig == null) rig = FindObjectOfType<PlanetCameraRig>();
        if (planet == null) Debug.LogError("[Demo5] 场景里没有 ProceduralPlanet，存档无法工作。");
    }

    void Start()
    {
        RefreshList();

        if (Demo5Session.HasPending)
        {
            // 选择页已选好存档：先套数据再生成，避免「先生成默认星球、再重建」的双倍等待
            _tab = Tab.Import;
            var data = Demo5Session.TakePending();
            string label = data.meta != null && !string.IsNullOrEmpty(data.meta.createdAt)
                ? "存档 " + data.meta.createdAt : "所选存档";
            StartCoroutine(BuildRoutine(data, label));
            return;
        }

        _tab = Demo5Session.Mode == Demo5Session.EntryMode.Load ? Tab.Import : Tab.Export;
        if (planet != null)
        {
            _shown = 0f;
            planet.RebuildAsync();
        }
    }

    void OnDestroy()
    {
        PlanetCameraInput.SuspendCameraControls = false;
        if (_spinner != null) Destroy(_spinner);
    }

    // ------------------------------------------------------------------ 数据操作

    void RefreshList()
    {
        _files = SaveService.List();
    }

    void ExportCurrent()
    {
        if (planet == null || planet.IsGenerating || _exporting) return;
        StartCoroutine(ExportRoutine());
    }

    /// <summary>导出分阶段推进：采集 → 序列化 → 写文件 → 校验，全程显示进度条。</summary>
    IEnumerator ExportRoutine()
    {
        _exporting = true;
        _exportShown = 0f;
        _exportTarget = 0f;
        PlanetCameraInput.SuspendCameraControls = true;

        SetExportStage("采集数据层（地图 + 玩家状态）", 12f);
        yield return null;
        var data = SaveService.Capture(planet, rig);
        yield return WaitExportShown(0.08f);

        SetExportStage("序列化 JSON", 40f);
        yield return null;
        string json = JsonUtility.ToJson(data, true);
        yield return WaitExportShown(0.08f);

        SetExportStage("写入存档文件", 65f);
        yield return null;
        string path = SaveService.WriteSerialized(json);
        yield return WaitExportShown(0.08f);

        if (path == null)
        {
            EndExport();
            SetStatus("导出失败，详见 Player.log");
            yield break;
        }

        SetExportStage("校验文件", 90f);
        yield return null;
        SaveData check;
        string err;
        bool ok = SaveService.TryLoad(path, out check, out err);
        yield return WaitExportShown(0.08f);

        SetExportStage(ok ? "导出完成" : "已写入，但校验失败", 100f);
        yield return WaitExportShown(0.45f);

        EndExport();
        RefreshList();
        SetStatus((ok ? "已导出：" : "已导出（校验失败 " + err + "）：") + Path.GetFileName(path));
    }

    void SetExportStage(string stage, float percent)
    {
        _exportStage = stage;
        _exportTarget = percent;
    }

    IEnumerator WaitExportShown(float minSeconds)
    {
        float t0 = Time.unscaledTime;
        while (Time.unscaledTime - t0 < minSeconds || _exportShown < _exportTarget - 0.5f)
            yield return null;
    }

    void EndExport()
    {
        _exporting = false;
        PlanetCameraInput.SuspendCameraControls = false;
    }

    void Import(string path, string fileName)
    {
        if (planet == null || _importing) return;

        SaveData data;
        string err;
        if (!SaveService.TryLoad(path, out data, out err))
        {
            SetStatus("导入失败：" + err);
            return;
        }

        StartCoroutine(ImportRoutine(data, fileName));
    }

    IEnumerator ImportRoutine(SaveData data, string fileName)
    {
        yield return BuildRoutine(data, fileName);
        SetStatus("导入完成：" + fileName);
    }

    /// <summary>套用数据层 → 重建星球 → 恢复视角；进入页和导入按钮共用。</summary>
    IEnumerator BuildRoutine(SaveData data, string label)
    {
        _importing = true;
        SetStatus("正在加载：" + label);

        if (data != null)
        {
            SaveService.ApplyMap(data.map, planet);
            // 半径可能变化：大气穹顶按新半径重建，否则边缘辉光厚度不同步
            var atmo = planet.GetComponent<PlanetAtmosphere>();
            if (atmo != null) atmo.Build();
        }

        _shown = 0f;
        planet.RebuildAsync();
        while (planet.IsGenerating || !planet.IsBuilt) yield return null;

        if (data != null) SaveService.ApplyPlayer(data.player, rig);

        _importing = false;
    }

    void Delete(string path, string fileName)
    {
        SaveService.Delete(path);
        RefreshList();
        SetStatus("已删除：" + fileName);
    }

    void SetStatus(string text)
    {
        _status = text;
        _statusUntil = Time.unscaledTime + 6f;
    }

    void BackToEntry()
    {
        Demo5Session.Reset();
        if (Application.CanStreamedLevelBeLoaded("Demo5Entry"))
            SceneManager.LoadScene("Demo5Entry");
    }

    void BackToMenu()
    {
        Demo5Session.Reset();
        if (Application.CanStreamedLevelBeLoaded("MainMenu"))
            SceneManager.LoadScene("MainMenu");
    }

    // ------------------------------------------------------------------ 绘制

    void EnsureStyles()
    {
        if (_title != null) return;
        _title = new GUIStyle(GUI.skin.label)
        {
            fontSize = 26,
            fontStyle = FontStyle.Bold,
            wordWrap = true,
            normal = { textColor = new Color(0.90f, 0.96f, 1f) }
        };
        _sub = new GUIStyle(GUI.skin.label)
        {
            fontSize = 14,
            wordWrap = true,
            normal = { textColor = new Color(0.62f, 0.74f, 0.86f) }
        };
        _info = new GUIStyle(GUI.skin.label)
        {
            fontSize = 14,
            wordWrap = true,
            normal = { textColor = new Color(0.78f, 0.86f, 0.94f) }
        };
        _rowTitle = new GUIStyle(GUI.skin.label)
        {
            fontSize = 15,
            fontStyle = FontStyle.Bold,
            normal = { textColor = Color.white }
        };
        _rowSub = new GUIStyle(GUI.skin.label)
        {
            fontSize = 12,
            wordWrap = true,
            normal = { textColor = new Color(0.70f, 0.78f, 0.88f) }
        };
        _btn = new GUIStyle(GUI.skin.button) { fontSize = 15 };
        _tabOn = new GUIStyle(GUI.skin.button) { fontSize = 17, fontStyle = FontStyle.Bold };
        _tabOn.normal.textColor = new Color(0.55f, 0.95f, 1f);
        _tabOff = new GUIStyle(GUI.skin.button) { fontSize = 17 };
        _small = new GUIStyle(GUI.skin.label) { fontSize = 11, wordWrap = true };
        _small.normal.textColor = new Color(0.55f, 0.64f, 0.74f);
        _stage = new GUIStyle(GUI.skin.label)
        {
            fontSize = 24,
            fontStyle = FontStyle.Bold,
            alignment = TextAnchor.MiddleCenter,
            normal = { textColor = new Color(0.86f, 0.94f, 1f) }
        };
        _percent = new GUIStyle(GUI.skin.label)
        {
            fontSize = 13,
            alignment = TextAnchor.MiddleCenter,
            normal = { textColor = new Color(0.62f, 0.74f, 0.84f) }
        };
        _spinner = BuildSpinnerTexture();
    }

    void Update()
    {
        if (planet == null) return;

        if (_exporting)
        {
            float dt = Time.unscaledDeltaTime;
            _spin -= dt * 260f;
            // 进度条平滑逼近目标值，避免阶段跳跃时数字瞬变
            _exportShown = Mathf.MoveTowards(_exportShown, _exportTarget, dt * 90f);
            return;
        }

        if (!planet.IsBuilt)
        {
            float dt = Time.unscaledDeltaTime;
            float target = planet.BuildProgress;
            if (_shown < target) _shown = Mathf.Min(target, _shown + dt * 55f);
            else _shown = Mathf.Min(target + 1.5f, _shown + dt * 0.8f);
            _shown = Mathf.Min(99f, _shown);
            _spin -= dt * 260f;
        }
    }

    void OnGUI()
    {
        EnsureStyles();

        bool building = planet != null && !planet.IsBuilt;
        if (building)
        {
            PlanetCameraInput.SuspendCameraControls = true;
            DrawOverlay(_importing ? "正在根据数据层生成星球…" : "正在生成星球…",
                planet != null ? planet.BuildStage : "", _shown,
                "星球只保存数据层，每次进入或导入都会按数据重新生成（约 30 秒）\nEsc 返回主菜单");
            return;
        }

        if (_exporting)
        {
            PlanetCameraInput.SuspendCameraControls = true;
            DrawOverlay("正在导出存档…", _exportStage, _exportShown,
                "导出只写「地图数据层 + 玩家状态」JSON，不含网格与贴图\n完成后自动刷新存档列表");
            return;
        }

        float pw = Mathf.Min(780f, Screen.width * 0.48f);
        _panelRect = new Rect(24f, 24f, pw, Screen.height - 48f);
        var evt = Event.current;
        PlanetCameraInput.SuspendCameraControls = evt != null && _panelRect.Contains(evt.mousePosition);

        DrawRect(_panelRect, new Color(0.035f, 0.055f, 0.10f, 0.94f));

        float x = _panelRect.x + 22f;
        float w = _panelRect.width - 44f;
        float y = _panelRect.y + 18f;

        GUI.Label(new Rect(x, y, w, 66f), "Demo5 · 游戏数据导入与导出（持续更新）", _title);
        y += 66f;
        GUI.Label(new Rect(x, y, w, 22f),
            "最后更新 " + SaveService.LastUpdated + " · 存档格式 v" + SaveService.SchemaVersion + " · 地图数据层 + 玩家状态", _sub);
        y += 30f;

        // 两层结构：顶部两个页签，左侧面板常驻
        float tabW = 132f, tabH = 36f;
        bool importing = _tab == Tab.Import;
        if (GUI.Button(new Rect(x, y, tabW, tabH), "导入存档", importing ? _tabOn : _tabOff))
            _tab = Tab.Import;
        if (GUI.Button(new Rect(x + tabW + 10f, y, tabW, tabH), "导出存档", importing ? _tabOff : _tabOn))
            _tab = Tab.Export;
        if (GUI.Button(new Rect(x + (tabW + 10f) * 2f, y, 140f, tabH), "返回选择页", _btn))
            BackToEntry();
        if (GUI.Button(new Rect(x + (tabW + 10f) * 2f + 150f, y, 120f, tabH), "主菜单", _btn))
            BackToMenu();
        y += tabH + 14f;

        if (planet != null)
        {
            string info = string.Format(
                "星球：半径 {0:0}m · 细分 {1} · 种子 {2} · 顶点 {3:N0}\n视角：缩放 {4:0.00} · 经度 {5:0}° · 纬度 {6:0}° · 偏航 {7:0}° · 俯仰 {8:0}°",
                planet.radius, planet.subdivisions, planet.seed, planet.Directions != null ? planet.Directions.Length : 0,
                rig != null ? rig.zoomT : 0f, rig != null ? rig.focusLonDeg : 0f, rig != null ? rig.focusLatDeg : 0f,
                rig != null ? rig.yawDeg : 0f, rig != null ? rig.pitchUserDeg : 0f);
            GUI.Label(new Rect(x, y, w, 46f), info, _info);
        }
        y += 52f;

        if (!importing)
        {
            if (GUI.Button(new Rect(x, y, 210f, 44f), "导出当前数据", _btn))
                ExportCurrent();
            if (GUI.Button(new Rect(x + 222f, y, 130f, 44f), "刷新列表", _btn))
                RefreshList();
            y += 44f + 12f;
            GUI.Label(new Rect(x, y, w, 20f), "存档列表（导出后生成新文件，可按需删除）", _sub);
            y += 24f;
        }
        else
        {
            if (GUI.Button(new Rect(x, y, 130f, 44f), "刷新列表", _btn))
                RefreshList();
            y += 44f + 12f;
            GUI.Label(new Rect(x, y, w, 20f), "选择一条存档，点右侧「导入」按数据层重建星球并恢复视角", _sub);
            y += 24f;
        }

        float bottomReserve = 110f;
        float listH = Mathf.Max(120f, _panelRect.yMax - y - bottomReserve);
        float viewW = w - 18f;
        _scroll = GUI.BeginScrollView(new Rect(x, y, w, listH), _scroll,
            new Rect(0, 0, viewW, Mathf.Max(listH, _files.Length * RowHeight)));

        if (_files.Length == 0)
        {
            GUI.Label(new Rect(0, 10, viewW, 40),
                importing ? "还没有存档。先到「导出存档」页生成一个。" : "还没有存档。点「导出当前数据」生成第一个存档。", _rowSub);
        }
        for (int i = 0; i < _files.Length; i++)
            DrawRow(new Rect(0, i * RowHeight, viewW, RowHeight - 10f), _files[i], importing);

        GUI.EndScrollView();
        y += listH + 8f;

        GUI.Label(new Rect(x, y, w, 18f), "存档目录：" + SaveService.SaveDir, _small);
        y += 22f;
        if (!string.IsNullOrEmpty(_status) && Time.unscaledTime < _statusUntil)
            GUI.Label(new Rect(x, y, w, 22f), _status, _info);
    }

    void DrawRow(Rect r, SaveFileInfo f, bool showImport)
    {
        DrawRect(r, new Color(0.10f, 0.14f, 0.21f, 0.96f));

        float rightW = showImport ? (96f + 92f + 24f) : (92f + 16f);
        float tx = r.x + 12f;
        float tw = r.width - rightW;

        GUI.Label(new Rect(tx, r.y + 8f, tw, 20f), f.fileName, _rowTitle);
        GUI.Label(new Rect(tx, r.y + 30f, tw, 20f), f.summary, _rowSub);
        GUI.Label(new Rect(tx, r.y + 52f, tw, 18f),
            (string.IsNullOrEmpty(f.savedAt) ? f.modifiedLocal : f.savedAt) + " · " + (f.sizeBytes / 1024f).ToString("0.0") + " KB", _small);

        if (showImport)
        {
            bool old = GUI.enabled;
            GUI.enabled = f.valid && !_importing;
            if (GUI.Button(new Rect(r.xMax - rightW + 8f, r.y + (r.height - 34f) * 0.5f, 96f, 34f), "导入", _btn))
                Import(f.path, f.fileName);
            GUI.enabled = old;
        }

        if (GUI.Button(new Rect(r.xMax - 88f, r.y + (r.height - 34f) * 0.5f, 76f, 34f), "删除", _btn))
            Delete(f.path, f.fileName);
    }

    /// <summary>加载 / 导出共用的全屏进度层（转圈 + 阶段 + 百分比）。</summary>
    void DrawOverlay(string title, string stage, float percent, string hint)
    {
        float w = Screen.width;
        float h = Screen.height;
        float cx = w * 0.5f;
        float cy = h * 0.5f;

        DrawRect(new Rect(0, 0, w, h), new Color(0.018f, 0.026f, 0.045f, 1f));

        const float spinSize = 46f;
        float spinY = cy - 92f;
        GUIUtility.RotateAroundPivot(_spin, new Vector2(cx, spinY));
        GUI.DrawTexture(new Rect(cx - spinSize * 0.5f, spinY - spinSize * 0.5f, spinSize, spinSize), _spinner);
        GUI.matrix = Matrix4x4.identity;

        GUI.Label(new Rect(cx - 320f, cy - 42f, 640f, 36f), title, _stage);
        GUI.Label(new Rect(cx - 320f, cy - 2f, 640f, 22f), stage, _percent);

        float bw = Mathf.Min(520f, w * 0.46f);
        const float bh = 16f;
        float bx = cx - bw * 0.5f;
        float by = cy + 34f;
        DrawRect(new Rect(bx, by, bw, bh), new Color(1f, 1f, 1f, 0.09f));
        DrawRect(new Rect(bx, by, bw * Mathf.Clamp01(percent / 100f), bh), new Color(0.32f, 0.76f, 0.92f, 0.92f));
        // 百分比放在进度条下方，避免和填充条叠在一起看不清
        GUI.Label(new Rect(bx, by + bh + 4f, bw, 20f), Mathf.RoundToInt(percent) + "%", _percent);
        GUI.Label(new Rect(cx - 260f, by + bh + 26f, 520f, 40f), hint, _percent);
    }

    static void DrawRect(Rect r, Color c)
    {
        Color old = GUI.color;
        GUI.color = c;
        GUI.DrawTexture(r, Texture2D.whiteTexture);
        GUI.color = old;
    }

    static Texture2D BuildSpinnerTexture()
    {
        const int S = 64;
        const float radius = 23f;
        var tex = new Texture2D(S, S, TextureFormat.RGBA32, false) { wrapMode = TextureWrapMode.Clamp };
        var px = new Color32[S * S];
        for (int y = 0; y < S; y++)
        {
            for (int x = 0; x < S; x++)
            {
                float dx = x + 0.5f - S * 0.5f;
                float dy = y + 0.5f - S * 0.5f;
                float r = Mathf.Sqrt(dx * dx + dy * dy);
                float ring = Mathf.Clamp01(1f - Mathf.Abs(r - radius) / 3.2f);
                float deg = Mathf.Repeat(Mathf.Atan2(dy, dx) * Mathf.Rad2Deg + 30f, 360f);
                float arc = deg < 150f ? Mathf.Pow(1f - deg / 150f, 1.6f) : 0f;
                px[y * S + x] = new Color32(120, 220, 245, (byte)(ring * arc * 255f));
            }
        }
        tex.SetPixels32(px);
        tex.Apply();
        return tex;
    }
}
