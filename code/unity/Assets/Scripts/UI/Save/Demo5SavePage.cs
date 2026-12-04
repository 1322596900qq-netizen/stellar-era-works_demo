using System.Collections;
using System.IO;
using UnityEngine;
using UnityEngine.SceneManagement;

/// <summary>
/// Demo5 星球页（UI 层，场景入口 Page，第二层，IMGUI）：左侧常驻面板，顶部切换「导入 / 导出」。
/// 职责：绘制页签、星球 / 视角信息、存档列表与全屏进度层；把按钮点击转发给 SaveCore（采集 / 序列化 / 写文件 / 校验 / 套用）并切场景。
/// 不做：不自己拼 JSON、不直接做 File IO、不生成地形（重建交给 PlanetManager，读写交给 SaveCore）。
/// 依赖：PlanetManager、PlanetCameraManager、AtmosphereManager、SaveCore、SaveSessionController、PlanetCameraInputController。
/// 线程：Awake / Start / Update / OnGUI 与协程都在主线程；进度值只读 PlanetManager 的 Volatile 快照，Texture2D 只在主线程创建 / 销毁。
/// 进入方式由 Demo5EntryPage 通过 SaveSessionController 传入：新建世界→导出页，加载存档→导入页。
/// 标题固定带「持续更新」与「最后更新」，新增字段时同步改 SaveCore.LastUpdated。
/// </summary>
public class Demo5SavePage : MonoBehaviour
{
    /// <summary>星球实体管理者（导入时套用数据层并重建），未在 Inspector 指定时 Awake 从场景查找；为 null 时存档功能不可用。</summary>
    public PlanetManager planet;
    /// <summary>相机管理器（采集 / 恢复视角），未在 Inspector 指定时 Awake 从场景查找；可为 null。</summary>
    public PlanetCameraManager rig;

    /// <summary>
    /// 顶部页签：Import=导入存档列表，Export=导出当前数据。
    /// </summary>
    enum Tab { Import, Export }

    /// <summary>存档列表每行高度（像素，含行间距）；用于计算滚动内容总高度。</summary>
    const float RowHeight = 92f;

    /// <summary>当前页签（默认 Export）；由顶部按钮与 Start 按会话进入方式写入。</summary>
    Tab _tab = Tab.Export;
    /// <summary>当前存档列表快照（按修改时间倒序；空数组表示没有存档）；由 RefreshList 从 SaveCore.List 写入。</summary>
    SaveFileInfo[] _files = new SaveFileInfo[0];
    /// <summary>存档列表滚动位置（像素）；由 GUI.BeginScrollView 读写。</summary>
    Vector2 _scroll;
    /// <summary>底部状态提示文本（空字符串=不显示）；由 SetStatus 写入。</summary>
    string _status = "";
    /// <summary>状态提示的失效时刻（Time.unscaledTime，秒）；由 SetStatus 写入，OnGUI 据此判断是否继续显示。</summary>
    float _statusUntil;
    /// <summary>是否正在导入（重建星球中）；由 BuildRoutine 写入，用于禁用重复导入。</summary>
    bool _importing;
    /// <summary>左侧面板矩形（屏幕像素）；由 OnGUI 每帧写入，用于判断鼠标是否落在面板上以暂停相机控制。</summary>
    Rect _panelRect;

    // 导出进度（导出同样是耗时操作：采集 → 序列化 → 写文件 → 校验）
    /// <summary>是否正在导出；由 ExportRoutine / EndExport 写入，用于锁定导出按钮与切换进度层。</summary>
    bool _exporting;
    /// <summary>当前导出阶段名（如「采集数据层」）；由 SetExportStage 写入。</summary>
    string _exportStage = "";
    /// <summary>导出进度条的显示值（0~100，平滑逼近目标）；由 ExportRoutine 复位为 0，Update 每帧逼近 _exportTarget。</summary>
    float _exportShown;
    /// <summary>导出进度目标值（0~100，即阶段百分比）；由 SetExportStage 写入。</summary>
    float _exportTarget;

    /// <summary>标题 / 副标题 / 信息 / 行标题 / 行说明 / 按钮 / 选中页签 / 未选中页签 / 小字 / 阶段名 / 百分比十一套样式；EnsureStyles 首次调用时创建。</summary>
    GUIStyle _title, _sub, _info, _rowTitle, _rowSub, _btn, _tabOn, _tabOff, _small, _stage, _percent;
    /// <summary>全屏进度层旋转圆环贴图（64×64）；EnsureStyles 首次调用时创建，OnDestroy 销毁。</summary>
    Texture2D _spinner;
    /// <summary>进度层转圈角度（度，每帧递减）；由 Update 写入，DrawOverlay 旋转贴图时读取。</summary>
    float _spin;
    /// <summary>星球生成进度条的显示值（0~100，生成完成前最多 99）；由 Start / BuildRoutine 复位为 0，Update 每帧按 BuildProgress 追赶。</summary>
    float _shown;

    /// <summary>
    /// 初始化：补齐 planet / rig 引用（未在 Inspector 指定时从场景查找），缺少 PlanetManager 时报错。
    /// </summary>
    /// <returns>void；副作用：写入两个引用字段，可能输出错误日志。</returns>
    void Awake()
    {
        if (planet == null) planet = FindObjectOfType<PlanetManager>();
        if (rig == null) rig = FindObjectOfType<PlanetCameraManager>();
        if (planet == null) Debug.LogError("[Demo5] 场景里没有 PlanetManager，存档无法工作。");
    }

    /// <summary>
    /// 启动：刷新存档列表，按会话状态决定默认页签；有选中存档时先套数据再生成，否则直接重建默认星球。
    /// </summary>
    /// <returns>void；副作用：写入 _files / _tab / _shown，并启动 BuildRoutine 协程或触发 planet.RebuildAsync。</returns>
    void Start()
    {
        RefreshList();

        if (SaveSessionController.HasPending)
        {
            // 选择页已选好存档：先套数据再生成，避免「先生成默认星球、再重建」的双倍等待
            _tab = Tab.Import;
            var data = SaveSessionController.TakePending();
            string label = data.meta != null && !string.IsNullOrEmpty(data.meta.createdAt)
                ? "存档 " + data.meta.createdAt : "所选存档";
            StartCoroutine(BuildRoutine(data, label));
            return;
        }

        _tab = SaveSessionController.Mode == SaveSessionController.EntryMode.Load ? Tab.Import : Tab.Export;
        if (planet != null)
        {
            _shown = 0f;
            planet.RebuildAsync();
        }
    }

    /// <summary>
    /// 场景卸载时恢复相机控制并销毁懒加载的转圈贴图。
    /// </summary>
    /// <returns>void；副作用：把 SuspendCameraControls 复位为 false，销毁 _spinner 纹理。</returns>
    void OnDestroy()
    {
        PlanetCameraInputController.SuspendCameraControls = false;
        if (_spinner != null) Destroy(_spinner);
    }

    // ------------------------------------------------------------------ 数据操作

    /// <summary>
    /// 重新枚举存档目录并刷新列表快照。
    /// </summary>
    /// <returns>void；副作用：写入 _files，不改变当前选中项（本页无选中态）。</returns>
    void RefreshList()
    {
        _files = SaveCore.List();
    }

    /// <summary>
    /// 点击「导出当前数据」的入口：星球未生成完成或已在导出时直接忽略，否则启动导出协程。
    /// </summary>
    /// <returns>void；副作用：启动 ExportRoutine 协程（由协程写 _exporting 与状态提示）。</returns>
    void ExportCurrent()
    {
        if (planet == null || planet.IsGenerating || _exporting) return;
        StartCoroutine(ExportRoutine());
    }

    /// <summary>
    /// 导出分阶段推进：采集 → 序列化 → 写文件 → 校验，全程显示进度条。
    /// 在主线程按帧推进，每阶段至少显示一小段时间；结束时恢复相机控制并刷新列表。
    /// </summary>
    /// <returns>IEnumerator；由 Unity 协程调度器在主线程推进，写文件与解析是同步调用，完成后自动结束。</returns>
    IEnumerator ExportRoutine()
    {
        _exporting = true;
        _exportShown = 0f;
        _exportTarget = 0f;
        PlanetCameraInputController.SuspendCameraControls = true;

        SetExportStage("采集数据层（地图 + 玩家状态）", 12f);
        yield return null;
        var data = SaveCore.Capture(planet, rig);
        yield return WaitExportShown(0.08f);

        SetExportStage("序列化 JSON", 40f);
        yield return null;
        string json = JsonUtility.ToJson(data, true);
        yield return WaitExportShown(0.08f);

        SetExportStage("写入存档文件", 65f);
        yield return null;
        string path = SaveCore.WriteSerialized(json);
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
        bool ok = SaveCore.TryLoad(path, out check, out err);
        yield return WaitExportShown(0.08f);

        SetExportStage(ok ? "导出完成" : "已写入，但校验失败", 100f);
        yield return WaitExportShown(0.45f);

        EndExport();
        RefreshList();
        SetStatus((ok ? "已导出：" : "已导出（校验失败 " + err + "）：") + Path.GetFileName(path));
    }

    /// <summary>
    /// 记录当前导出阶段名与目标百分比，进度条由 Update 平滑追赶。
    /// </summary>
    /// <param name="stage">阶段显示文本，如「采集数据层」。</param>
    /// <param name="percent">该阶段的目标进度（0~100）。</param>
    /// <returns>void；副作用：写入 _exportStage 与 _exportTarget。</returns>
    void SetExportStage(string stage, float percent)
    {
        _exportStage = stage;
        _exportTarget = percent;
    }

    /// <summary>
    /// 等待进度条追到目标值，并保证每个阶段至少显示 minSeconds 秒。
    /// </summary>
    /// <param name="minSeconds">本阶段最短显示时长（秒，真实时间，不受 timeScale 影响）。</param>
    /// <returns>IEnumerator；每帧在主线程轮询 _exportShown，条件满足后结束。</returns>
    IEnumerator WaitExportShown(float minSeconds)
    {
        float t0 = Time.unscaledTime;
        while (Time.unscaledTime - t0 < minSeconds || _exportShown < _exportTarget - 0.5f)
            yield return null;
    }

    /// <summary>
    /// 结束导出：清除导出标记并恢复相机输入控制。
    /// </summary>
    /// <returns>void；副作用：把 _exporting 与 PlanetCameraInputController.SuspendCameraControls 置为 false。</returns>
    void EndExport()
    {
        _exporting = false;
        PlanetCameraInputController.SuspendCameraControls = false;
    }

    /// <summary>
    /// 点击某条存档的「导入」：读取并校验文件，成功则启动重建协程，失败只写状态提示。
    /// </summary>
    /// <param name="path">存档文件绝对路径，不能为空。</param>
    /// <param name="fileName">显示用的文件名（仅用于状态提示）。</param>
    /// <returns>void；副作用：写入 _status / _statusUntil，成功时启动 ImportRoutine 协程。</returns>
    void Import(string path, string fileName)
    {
        if (planet == null || _importing) return;

        SaveData data;
        string err;
        if (!SaveCore.TryLoad(path, out data, out err))
        {
            SetStatus("导入失败：" + err);
            return;
        }

        StartCoroutine(ImportRoutine(data, fileName));
    }

    /// <summary>
    /// 导入协程：等待 BuildRoutine 重建完成后写一条「导入完成」状态提示。
    /// </summary>
    /// <param name="data">已解析的存档数据，可为 null（仅重建默认星球）。</param>
    /// <param name="fileName">显示用的文件名。</param>
    /// <returns>IEnumerator；在主线程按帧推进，重建结束后自动完成。</returns>
    IEnumerator ImportRoutine(SaveData data, string fileName)
    {
        yield return BuildRoutine(data, fileName);
        SetStatus("导入完成：" + fileName);
    }

    /// <summary>
    /// 套用数据层 → 重建星球 → 恢复视角；进入页和导入按钮共用。
    /// 重建期间把 _importing 置 true 阻止重复导入，结束后恢复。
    /// </summary>
    /// <param name="data">要套用的存档数据；为 null 时只重建默认星球。</param>
    /// <param name="label">状态栏显示的名称（存档时间或文件名）。</param>
    /// <returns>IEnumerator；在主线程按帧等待 planet 生成完成，完成前每帧 yield。</returns>
    IEnumerator BuildRoutine(SaveData data, string label)
    {
        _importing = true;
        SetStatus("正在加载：" + label);

        if (data != null)
        {
            SaveCore.ApplyMap(data.map, planet);
            // 半径可能变化：大气穹顶按新半径重建，否则边缘辉光厚度不同步
            var atmo = planet.GetComponent<AtmosphereManager>();
            if (atmo != null) atmo.Build();
        }

        _shown = 0f;
        planet.RebuildAsync();
        while (planet.IsGenerating || !planet.IsBuilt) yield return null;

        if (data != null) SaveCore.ApplyPlayer(data.player, rig);
        else
        {
            // 新建世界：历元归零 + View 复位 + 镜头经度0；N 日常只做经度0
            var gt = FindObjectOfType<GameTimeManager>();
            if (gt != null) gt.ResetToEpoch();
            var orient = FindObjectOfType<EarthOrientationManager>();
            if (orient != null) orient.AlignViewToCompassNorth();
            if (rig != null) rig.AlignNorthUp();
        }

        _importing = false;
    }

    /// <summary>
    /// 删除一条存档并刷新列表。
    /// </summary>
    /// <param name="path">存档文件绝对路径，不能为空。</param>
    /// <param name="fileName">显示用的文件名（仅用于状态提示）。</param>
    /// <returns>void；副作用：删除磁盘文件、刷新 _files、写入 _status 与 _statusUntil。</returns>
    void Delete(string path, string fileName)
    {
        SaveCore.Delete(path);
        RefreshList();
        SetStatus("已删除：" + fileName);
    }

    /// <summary>
    /// 显示一条状态提示，6 秒后自动消失。
    /// </summary>
    /// <param name="text">提示文本，可为空字符串（表示不显示）。</param>
    /// <returns>void；副作用：写入 _status 与 _statusUntil。</returns>
    void SetStatus(string text)
    {
        _status = text;
        _statusUntil = Time.unscaledTime + 6f;
    }

    /// <summary>
    /// 返回选择页：先复位会话状态，再在场景已注册时加载 Demo5Entry。
    /// </summary>
    /// <returns>void；副作用：清空 SaveSessionController，并可能切换场景。</returns>
    void BackToEntry()
    {
        SaveSessionController.Reset();
        if (Application.CanStreamedLevelBeLoaded("Demo5Entry"))
            SceneManager.LoadScene("Demo5Entry");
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

    // ------------------------------------------------------------------ 绘制

    /// <summary>
    /// 懒加载 IMGUI 样式与转圈贴图：只在首次调用（_title 为空）时创建，之后直接返回。
    /// </summary>
    /// <returns>void；副作用：写入十一个样式字段并创建 _spinner 纹理。</returns>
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

    /// <summary>
    /// 每帧推进进度条：导出中让 _exportShown 追 _exportTarget，生成中让 _shown 追 BuildProgress，并转动转圈角度。
    /// </summary>
    /// <returns>void；副作用：写入 _exportShown / _shown / _spin，不修改星球或存档数据。</returns>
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

    /// <summary>
    /// 绘制整页：生成中 / 导出中画全屏进度层，否则画左侧面板（页签、星球信息、存档列表与状态栏）。
    /// </summary>
    /// <returns>void；副作用：写入 _panelRect 与 SuspendCameraControls，并响应按钮触发导入 / 导出 / 删除 / 切场景。</returns>
    void OnGUI()
    {
        EnsureStyles();

        bool building = planet != null && !planet.IsBuilt;
        if (building)
        {
            PlanetCameraInputController.SuspendCameraControls = true;
            DrawOverlay(_importing ? "正在根据数据层生成星球…" : "正在生成星球…",
                planet != null ? planet.BuildStage : "", _shown,
                "星球只保存数据层，每次进入或导入都会按数据重新生成（约 30 秒）\nEsc 返回主菜单");
            return;
        }

        if (_exporting)
        {
            PlanetCameraInputController.SuspendCameraControls = true;
            DrawOverlay("正在导出存档…", _exportStage, _exportShown,
                "导出只写「地图数据层 + 玩家状态」JSON，不含网格与贴图\n完成后自动刷新存档列表");
            return;
        }

        float pw = Mathf.Min(780f, Screen.width * 0.48f);
        _panelRect = new Rect(24f, 24f, pw, Screen.height - 48f);
        var evt = Event.current;
        PlanetCameraInputController.SuspendCameraControls = evt != null && _panelRect.Contains(evt.mousePosition);

        DrawRect(_panelRect, new Color(0.035f, 0.055f, 0.10f, 0.94f));

        float x = _panelRect.x + 22f;
        float w = _panelRect.width - 44f;
        float y = _panelRect.y + 18f;

        GUI.Label(new Rect(x, y, w, 66f), "Demo5 · 游戏数据导入与导出（持续更新）", _title);
        y += 66f;
        GUI.Label(new Rect(x, y, w, 22f),
            "最后更新 " + SaveCore.LastUpdated + " · 存档格式 v" + SaveCore.SchemaVersion + " · 地图数据层 + 玩家状态", _sub);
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

        GUI.Label(new Rect(x, y, w, 18f), "存档目录：" + SaveCore.SaveDir, _small);
        y += 22f;
        if (!string.IsNullOrEmpty(_status) && Time.unscaledTime < _statusUntil)
            GUI.Label(new Rect(x, y, w, 22f), _status, _info);
    }

    /// <summary>
    /// 绘制一条存档记录：文件名、摘要、时间与大小，右侧按页签显示「导入」和「删除」按钮。
    /// </summary>
    /// <param name="r">行矩形（滚动视图局部坐标，像素）。</param>
    /// <param name="f">存档列表项数据（路径 / 名称 / 大小 / 摘要 / 是否有效）。</param>
    /// <param name="showImport">true=绘制「导入」按钮（导入页签），false=只绘制「删除」。</param>
    /// <returns>void；副作用：点击按钮时调用 Import 或 Delete（可能删文件 / 切场景）。</returns>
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

    /// <summary>
    /// 加载 / 导出共用的全屏进度层（转圈 + 阶段 + 百分比）。
    /// </summary>
    /// <param name="title">进度层主标题，如「正在导出存档…」。</param>
    /// <param name="stage">当前阶段名（可为空字符串）。</param>
    /// <param name="percent">进度百分比（0~100）。</param>
    /// <param name="hint">进度条下方的补充说明（可含换行）。</param>
    /// <returns>void；副作用：绘制全屏 IMGUI，不修改游戏状态。</returns>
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

    /// <summary>
    /// 用纯色贴图填充一个矩形（IMGUI 没有内置的矩形填充 API）。
    /// </summary>
    /// <param name="r">目标矩形（屏幕像素）。</param>
    /// <param name="c">填充颜色（含 alpha）。</param>
    /// <returns>void；副作用：临时修改 GUI.color，绘制后恢复原值。</returns>
    static void DrawRect(Rect r, Color c)
    {
        Color old = GUI.color;
        GUI.color = c;
        GUI.DrawTexture(r, Texture2D.whiteTexture);
        GUI.color = old;
    }

    /// <summary>
    /// 生成一张带渐隐尾巴的圆环贴图，旋转起来就是“转圈圈”。
    /// </summary>
    /// <returns>新建的 64×64 圆环 Texture2D；由调用方（EnsureStyles）持有并在 OnDestroy 销毁。</returns>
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
