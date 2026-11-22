using UnityEngine;

/// <summary>
/// 资源层显示配置（Config 层，PlayerPrefs 键值持久化，等价 Android 的 MMKV，不涉及数据库）。
/// 职责：保存「森林 / 肥沃土壤 / 水资源 / 矿脉」四类资源的显示开关，默认全开；
/// 只做键值读写，不引用场景对象，不负责绘制 UI。
/// 键：planet.resource.forest / .fertile / .water / .ore（1=显示，0=隐藏）。
/// 线程：PlayerPrefs 只能在主线程读写，本类所有成员也只应在主线程调用。
/// </summary>
public static class ResourceLayerSettings
{
    /// <summary>森林开关的持久化键。</summary>
    const string KForest = "planet.resource.forest";
    /// <summary>肥沃土壤开关的持久化键。</summary>
    const string KFertile = "planet.resource.fertile";
    /// <summary>水资源开关的持久化键。</summary>
    const string KWater = "planet.resource.water";
    /// <summary>矿脉开关的持久化键。</summary>
    const string KOre = "planet.resource.ore";

    /// <summary>是否已从 PlayerPrefs 读过一次；避免每个属性都查磁盘。</summary>
    static bool _loaded;
    /// <summary>森林是否显示（默认 true）。</summary>
    static bool _forest = true;
    /// <summary>肥沃土壤是否显示（默认 true）。</summary>
    static bool _fertile = true;
    /// <summary>水资源是否显示（默认 true）。</summary>
    static bool _water = true;
    /// <summary>矿脉是否显示（默认 true）。</summary>
    static bool _ore = true;

    /// <summary>森林是否显示；首次访问时从 PlayerPrefs 载入。</summary>
    public static bool Forest { get { EnsureLoaded(); return _forest; } }
    /// <summary>肥沃土壤是否显示。</summary>
    public static bool Fertile { get { EnsureLoaded(); return _fertile; } }
    /// <summary>水资源是否显示。</summary>
    public static bool Water { get { EnsureLoaded(); return _water; } }
    /// <summary>矿脉是否显示。</summary>
    public static bool Ore { get { EnsureLoaded(); return _ore; } }

    /// <summary>写入森林开关并立即持久化。</summary>
    /// <param name="on">true=显示。</param>
    /// <returns>void；会写 PlayerPrefs 并 Save。</returns>
    public static void SetForest(bool on) { EnsureLoaded(); _forest = on; Save(KForest, on); }

    /// <summary>写入肥沃土壤开关并立即持久化。</summary>
    /// <param name="on">true=显示。</param>
    /// <returns>void；会写 PlayerPrefs 并 Save。</returns>
    public static void SetFertile(bool on) { EnsureLoaded(); _fertile = on; Save(KFertile, on); }

    /// <summary>写入水资源开关并立即持久化。</summary>
    /// <param name="on">true=显示。</param>
    /// <returns>void；会写 PlayerPrefs 并 Save。</returns>
    public static void SetWater(bool on) { EnsureLoaded(); _water = on; Save(KWater, on); }

    /// <summary>写入矿脉开关并立即持久化。</summary>
    /// <param name="on">true=显示。</param>
    /// <returns>void；会写 PlayerPrefs 并 Save。</returns>
    public static void SetOre(bool on) { EnsureLoaded(); _ore = on; Save(KOre, on); }

    /// <summary>从 PlayerPrefs 载入一次（缺失键按显示处理）。</summary>
    /// <returns>void；只在本进程内读一次。</returns>
    static void EnsureLoaded()
    {
        if (_loaded) return;
        _loaded = true;
        _forest = PlayerPrefs.GetInt(KForest, 1) != 0;
        _fertile = PlayerPrefs.GetInt(KFertile, 1) != 0;
        _water = PlayerPrefs.GetInt(KWater, 1) != 0;
        _ore = PlayerPrefs.GetInt(KOre, 1) != 0;
    }

    /// <summary>写单个开关并落盘。</summary>
    /// <param name="key">PlayerPrefs 键。</param>
    /// <param name="on">true=1，false=0。</param>
    /// <returns>void；直接调用 PlayerPrefs.Save。</returns>
    static void Save(string key, bool on)
    {
        PlayerPrefs.SetInt(key, on ? 1 : 0);
        PlayerPrefs.Save();
    }
}
