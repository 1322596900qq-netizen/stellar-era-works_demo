/// <summary>
/// Demo5 两次进入方式（相当于 Android 的两个 Activity 之间传的 Intent）：
/// 选择页写入，星球页读取；只存活于一次跳转，不做持久化。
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

    public static void Reset()
    {
        Mode = EntryMode.New;
    }
}
