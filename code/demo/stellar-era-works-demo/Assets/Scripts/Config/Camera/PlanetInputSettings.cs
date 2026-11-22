using UnityEngine;

/// <summary>
/// 星球鼠标操作设置（Config 层，静态运行时设置 + PlayerPrefs 持久化）。
/// 职责：保存鼠标旋转键、中轴灵敏度、滚轮方向、缩放点锁定键，以及视图快捷键
/// （切换观测星球自转、星球归正北），供输入层与设置界面读写。
/// 不做：不读输入事件、不绘制界面、不改相机状态。
/// 依赖：UnityEngine.PlayerPrefs 与 Input 的鼠标键常量；被 PlanetCameraInputController 与 PlanetSettingsOverlay 使用。
/// 线程：只在主线程读写（PlayerPrefs 属于 Unity 运行时）。
/// 持久化：PlayerPrefs，键前缀 planet.input.*，不进存档文件，换存档不丢。
/// </summary>
public static class PlanetInputSettings
{
    /// <summary>鼠标右键编号（Unity Input 约定 1）。</summary>
    public const int ButtonRight = 1;
    /// <summary>鼠标中键编号（滚轮按下，Unity Input 约定 2）。</summary>
    public const int ButtonMiddle = 2;
    /// <summary>中轴旋转灵敏度下限（1.0 = 100%）。</summary>
    public const float SensitivityMin = 0.1f;
    /// <summary>中轴旋转灵敏度上限（2.0 = 200%）。</summary>
    public const float SensitivityMax = 2f;

    const string KeyGlobeButton = "planet.input.globeButton";
    const string KeyAxisButton = "planet.input.axisButton";
    const string KeySensitivity = "planet.input.axisSensitivity";
    const string KeyInvertScroll = "planet.input.invertScroll";
    const string KeyZoomLock = "planet.input.zoomLockKey";
    const string KeyObserveSpin = "planet.input.observePlanetSpinKey";
    const string KeyAlignNorth = "planet.input.alignNorthKey";

    /// <summary>绕地心旋转（世界拖拽）绑定的鼠标键，默认右键；由 SetGlobeButton 写入。</summary>
    public static int GlobeButton { get; private set; } = ButtonRight;
    /// <summary>绕视角中心轴旋转绑定的鼠标键，默认中键；由 SetAxisButton 写入。</summary>
    public static int AxisButton { get; private set; } = ButtonMiddle;
    /// <summary>中轴旋转灵敏度倍率（0.1~2.0），默认 1.0；由 SetAxisSensitivity 写入。</summary>
    public static float AxisSensitivity { get; private set; } = 1f;
    /// <summary>滚轮是否反向：false = 上滚放大（默认），true = 下滚放大；由 SetInvertScroll 写入。</summary>
    public static bool InvertScroll { get; private set; }
    /// <summary>缩放点锁定键：按住期间滚轮只朝按下瞬间鼠标所指地表点放大，默认左 Ctrl；由 SetZoomLockKey 写入。</summary>
    public static KeyCode ZoomLockKey { get; private set; } = KeyCode.LeftControl;
    /// <summary>切换「观测星球自转 / 跟随建设」快捷键，默认 P。</summary>
    public static KeyCode ObservePlanetSpinKey { get; private set; } = KeyCode.P;
    /// <summary>星球归正北（地轴垂直整星视角）快捷键，默认 N。</summary>
    public static KeyCode AlignNorthKey { get; private set; } = KeyCode.N;

    /// <summary>是否已从 PlayerPrefs 读取过；第一次访问 EnsureLoaded 时置位。</summary>
    static bool _loaded;

    /// <summary>首次访问时从 PlayerPrefs 读取并做取值校验，之后直接返回。</summary>
    /// <returns>void；副作用：写入设置字段。</returns>
    public static void EnsureLoaded()
    {
        if (_loaded) return;
        _loaded = true;

        GlobeButton = SanitizeButton(PlayerPrefs.GetInt(KeyGlobeButton, ButtonRight));
        AxisButton = SanitizeButton(PlayerPrefs.GetInt(KeyAxisButton, ButtonMiddle));
        if (AxisButton == GlobeButton) AxisButton = OtherButton(GlobeButton);

        AxisSensitivity = Mathf.Clamp(PlayerPrefs.GetFloat(KeySensitivity, 1f), SensitivityMin, SensitivityMax);
        InvertScroll = PlayerPrefs.GetInt(KeyInvertScroll, 0) != 0;
        ZoomLockKey = SanitizeKey(PlayerPrefs.GetInt(KeyZoomLock, (int)KeyCode.LeftControl), KeyCode.LeftControl);
        ObservePlanetSpinKey = SanitizeKey(PlayerPrefs.GetInt(KeyObserveSpin, (int)KeyCode.P), KeyCode.P);
        AlignNorthKey = SanitizeKey(PlayerPrefs.GetInt(KeyAlignNorth, (int)KeyCode.N), KeyCode.N);
    }

    /// <summary>设置绕地心旋转的鼠标键；若与另一个键冲突，则把另一个键让给剩下的那个键。</summary>
    /// <param name="button">鼠标键编号，只接受 1（右键）或 2（中键），其它值忽略。</param>
    /// <returns>void；副作用：写入设置并保存到 PlayerPrefs。</returns>
    public static void SetGlobeButton(int button)
    {
        EnsureLoaded();
        if (button != ButtonRight && button != ButtonMiddle) return;
        GlobeButton = button;
        if (AxisButton == GlobeButton) AxisButton = OtherButton(button);
        Save();
    }

    /// <summary>设置绕视角中心轴旋转的鼠标键；若与另一个键冲突，则把另一个键让给剩下的那个键。</summary>
    /// <param name="button">鼠标键编号，只接受 1（右键）或 2（中键），其它值忽略。</param>
    /// <returns>void；副作用：写入设置并保存到 PlayerPrefs。</returns>
    public static void SetAxisButton(int button)
    {
        EnsureLoaded();
        if (button != ButtonRight && button != ButtonMiddle) return;
        AxisButton = button;
        if (GlobeButton == AxisButton) GlobeButton = OtherButton(button);
        Save();
    }

    /// <summary>设置中轴旋转灵敏度。</summary>
    /// <param name="value">倍率，0.1~2.0，越界会被夹取。</param>
    /// <returns>void；副作用：写入设置并保存到 PlayerPrefs。</returns>
    public static void SetAxisSensitivity(float value)
    {
        EnsureLoaded();
        AxisSensitivity = Mathf.Clamp(value, SensitivityMin, SensitivityMax);
        Save();
    }

    /// <summary>设置滚轮缩放方向。</summary>
    /// <param name="invert">true = 滚轮下滚放大；false = 上滚放大。</param>
    /// <returns>void；副作用：写入设置并保存到 PlayerPrefs。</returns>
    public static void SetInvertScroll(bool invert)
    {
        EnsureLoaded();
        InvertScroll = invert;
        Save();
    }

    /// <summary>设置缩放点锁定键。</summary>
    /// <param name="key">要绑定的键盘按键；Esc 与 None 不允许绑定。</param>
    /// <returns>void；副作用：写入设置并保存到 PlayerPrefs。</returns>
    public static void SetZoomLockKey(KeyCode key)
    {
        EnsureLoaded();
        if (key == KeyCode.None || key == KeyCode.Escape) return;
        ZoomLockKey = SanitizeKey((int)key, KeyCode.LeftControl);
        Save();
    }

    /// <summary>设置「切换观测星球自转」快捷键。</summary>
    public static void SetObservePlanetSpinKey(KeyCode key)
    {
        EnsureLoaded();
        if (key == KeyCode.None || key == KeyCode.Escape) return;
        ObservePlanetSpinKey = SanitizeKey((int)key, KeyCode.P);
        Save();
    }

    /// <summary>设置「星球归正北」快捷键。</summary>
    public static void SetAlignNorthKey(KeyCode key)
    {
        EnsureLoaded();
        if (key == KeyCode.None || key == KeyCode.Escape) return;
        AlignNorthKey = SanitizeKey((int)key, KeyCode.N);
        Save();
    }

    /// <summary>本帧是否按下「切换观测星球自转」键。</summary>
    public static bool IsObservePlanetSpinKeyDown()
    {
        EnsureLoaded();
        return Input.GetKeyDown(ObservePlanetSpinKey);
    }

    /// <summary>本帧是否按下「星球归正北」键。</summary>
    public static bool IsAlignNorthKeyDown()
    {
        EnsureLoaded();
        return Input.GetKeyDown(AlignNorthKey);
    }

    /// <summary>缩放点锁定键本帧是否刚按下（左右 Ctrl 互认）。</summary>
    public static bool IsZoomLockKeyDown()
    {
        EnsureLoaded();
        return IsZoomLockControlPair()
            ? Input.GetKeyDown(KeyCode.LeftControl) || Input.GetKeyDown(KeyCode.RightControl)
            : Input.GetKeyDown(ZoomLockKey);
    }

    /// <summary>缩放点锁定键当前是否按住（左右 Ctrl 互认）。</summary>
    public static bool IsZoomLockKeyHeld()
    {
        EnsureLoaded();
        return IsZoomLockControlPair()
            ? Input.GetKey(KeyCode.LeftControl) || Input.GetKey(KeyCode.RightControl)
            : Input.GetKey(ZoomLockKey);
    }

    /// <summary>缩放点锁定键本帧是否刚抬起（左右 Ctrl 互认）。</summary>
    public static bool IsZoomLockKeyUp()
    {
        EnsureLoaded();
        return IsZoomLockControlPair()
            ? Input.GetKeyUp(KeyCode.LeftControl) || Input.GetKeyUp(KeyCode.RightControl)
            : Input.GetKeyUp(ZoomLockKey);
    }

    /// <summary>当前绑定是否为 Ctrl 家族（左/右应互通，避免只绑左 Ctrl 时右 Ctrl 无效）。</summary>
    static bool IsZoomLockControlPair() =>
        ZoomLockKey == KeyCode.LeftControl || ZoomLockKey == KeyCode.RightControl;

    /// <summary>把键盘键翻译成界面文案：常用键给中文，其余用 Unity 按键名。</summary>
    public static string ZoomLockKeyName(KeyCode key) => KeyDisplayName(key);

    /// <summary>按键显示名（设置面板通用）。</summary>
    public static string KeyDisplayName(KeyCode key)
    {
        switch (key)
        {
            case KeyCode.LeftControl: return "左 Ctrl";
            case KeyCode.RightControl: return "右 Ctrl";
            case KeyCode.LeftShift: return "左 Shift";
            case KeyCode.RightShift: return "右 Shift";
            case KeyCode.LeftAlt: return "左 Alt";
            case KeyCode.RightAlt: return "右 Alt";
            case KeyCode.Space: return "空格";
            case KeyCode.Tab: return "Tab";
            case KeyCode.UpArrow: return "方向键 ↑";
            case KeyCode.DownArrow: return "方向键 ↓";
            case KeyCode.LeftArrow: return "方向键 ←";
            case KeyCode.RightArrow: return "方向键 →";
            default: return key.ToString();
        }
    }

    /// <summary>把鼠标键编号翻译成界面文案。</summary>
    /// <param name="button">1 = 右键，2 = 中键。</param>
    /// <returns>中文按键名，未知编号返回「未设置」。</returns>
    public static string ButtonName(int button)
    {
        if (button == ButtonRight) return "鼠标右键";
        if (button == ButtonMiddle) return "鼠标中键（滚轮按下）";
        return "未设置";
    }

    /// <summary>取另一个可绑定的鼠标键。</summary>
    /// <param name="button">1 或 2。</param>
    /// <returns>与入参相反的另一个可绑定键。</returns>
    static int OtherButton(int button) => button == ButtonRight ? ButtonMiddle : ButtonRight;

    /// <summary>把任意存档/玩家设置里的键值收敛到 1 或 2。</summary>
    /// <param name="button">待校验的键值。</param>
    /// <returns>合法键值；非法值回退为右键。</returns>
    static int SanitizeButton(int button) => button == ButtonMiddle ? ButtonMiddle : ButtonRight;

    /// <summary>把 PlayerPrefs 里的整型键值收敛为可用按键。</summary>
    static KeyCode SanitizeKey(int raw, KeyCode fallback)
    {
        KeyCode key = (KeyCode)raw;
        if (key == KeyCode.None || key == KeyCode.Escape) return fallback;
        return key;
    }

    /// <summary>把设置写回 PlayerPrefs。</summary>
    static void Save()
    {
        PlayerPrefs.SetInt(KeyGlobeButton, GlobeButton);
        PlayerPrefs.SetInt(KeyAxisButton, AxisButton);
        PlayerPrefs.SetFloat(KeySensitivity, AxisSensitivity);
        PlayerPrefs.SetInt(KeyInvertScroll, InvertScroll ? 1 : 0);
        PlayerPrefs.SetInt(KeyZoomLock, (int)ZoomLockKey);
        PlayerPrefs.SetInt(KeyObserveSpin, (int)ObservePlanetSpinKey);
        PlayerPrefs.SetInt(KeyAlignNorth, (int)AlignNorthKey);
    }
}
