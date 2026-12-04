/// <summary>
/// Demo5 两个场景之间的会话传参门面（Controller 层：单例流程门面，不创建任何实体，相当于 Android 的 Intent）。
/// 职责：在选择页与星球页之间传递「进入方式」和「选中的存档数据」，星球页消费一次后清空，不做持久化。
/// 不做：不读写文件、不生成星球、不写业务判断；存档的解析与列表由 SaveCore 负责。
/// 依赖：只依赖 Entity 层的 SaveData；由 Demo5EntryPage 写入，被 Demo5SavePage 读取。
/// 线程：状态只在主线程读写（场景加载、按钮回调均在主线程），不做跨线程访问。
/// </summary>
public static class SaveSessionController
{
    /// <summary>
    /// 进入星球页的方式：决定星球页默认停在「导出」还是「导入」页签。
    /// </summary>
    public enum EntryMode
    {
        /// <summary>新建世界：进入后默认停在「导出」页。</summary>
        New,
        /// <summary>加载存档：进入后默认停在「导入」页。</summary>
        Load,
    }

    /// <summary>进入方式（取值范围 New / Load，默认 New）；由 Demo5EntryPage 在跳场景前写入，Demo5SavePage 在 Start 读取。</summary>
    public static EntryMode Mode = EntryMode.New;

    /// <summary>选择页选中的存档（可为 null）；由 Demo5EntryPage 写入，Demo5SavePage 在首次生成前取出并清空，避免先生成默认星球再重建。</summary>
    public static SaveData Pending;

    /// <summary>是否存在待套用的存档（只读）；Demo5SavePage 据此决定是否走「先套数据再生成」流程。</summary>
    public static bool HasPending => Pending != null;

    /// <summary>
    /// 取出并清空待套用的存档，保证同一份数据只被消费一次。
    /// </summary>
    /// <returns>此前存入的 SaveData；没有待处理数据时返回 null。</returns>
    public static SaveData TakePending()
    {
        var d = Pending;
        Pending = null;
        return d;
    }

    /// <summary>
    /// 复位会话状态：进入方式恢复为 New 并清空待处理存档；两个页面在返回选择页 / 主菜单前调用。
    /// </summary>
    /// <returns>void；会覆盖 Mode 与 Pending 两个静态状态。</returns>
    public static void Reset()
    {
        Mode = EntryMode.New;
        Pending = null;
    }
}
