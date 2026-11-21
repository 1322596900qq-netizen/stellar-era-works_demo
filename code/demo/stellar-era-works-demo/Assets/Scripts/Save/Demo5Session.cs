/// <summary>
/// Demo5 两个场景之间的传参（相当于 Android 的 Intent）：
/// 选择页写入进入方式 / 选中的存档，星球页读取一次后清空，不做持久化。
/// </summary>
public static class Demo5Session
{
    public enum EntryMode
    {
        /// <summary>新建世界：进入后默认停在「导出」页。</summary>
        New,
        /// <summary>加载存档：进入后默认停在「导入」页。</summary>
        Load,
    }

    public static EntryMode Mode = EntryMode.New;

    /// <summary>选择页选中的存档；星球页在首次生成前套用，避免先生成默认星球再重建。</summary>
    public static SaveData Pending;

    public static bool HasPending => Pending != null;

    public static SaveData TakePending()
    {
        var d = Pending;
        Pending = null;
        return d;
    }

    public static void Reset()
    {
        Mode = EntryMode.New;
        Pending = null;
    }
}
