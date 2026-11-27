using UnityEngine;

/// <summary>
/// 程序化步行姿态：不依赖 Animator / AnimationClip，直接写骨骼 localRotation。
///
/// 核心约定（与 Blender 人物建模 v6.1「步幅精确联动版」一致）：
///   • 相位由「本帧实际水平位移」推进，而不是由时间推进 —— 走多远摆多少，脚永远不滑地；
///   • 位移 = 一个步态周期 stridePerCycle = 4·legLength·sin(ampThigh)，左右各一步；
///   • 姿态权重由瞬时速度决定，停下后自动平滑回落到站姿（不会原地踏步）；
///   • 左右腿摆动严格相差半个周期、幅度相同（由 VillagerGaitRig 统一实现），
///     保证「右脚前 → 左脚前 → 右脚前」每一步都越过另一条腿同样的距离。
///
/// 参数取自 2026-11-24 的减幅版本（大腿 21° / 膝 29° / 臂 18°）。
/// 移动 transform 的责任在场景导演，本组件只负责「读位移 → 摆骨骼」。
/// </summary>
[DisallowMultipleComponent]
public class VillagerGaitView : MonoBehaviour
{
    [Header("摆幅（度）")]
    public float ampThigh = 21f;
    public float ampShin = 29f;
    public float ampArm = 18f;
    public float ampForearm = 10f;
    public float ampFoot = 10f;

    [Header("躯干")]
    public float ampBob = 0.015f;
    public float spineLean = 2f;
    [Tooltip("迈步时骨盆左右转髋的角度（度），真实步态的重心转移就靠它")]
    public float pelvisYaw = 3.5f;

    [Header("步幅几何")]
    [Tooltip("髋到脚底的长度（米），决定「走多远算一个周期」，实测 0.44")]
    public float legLength = 0.44f;

    [Header("姿态")]
    [Tooltip("错开多人步态的相位偏移 0..1")]
    [Range(0f, 1f)] public float phaseOffset = 0f;
    [Tooltip("新版自然垂臂 FBX 勾 true；旧版张臂 A-Pose 勾 false")]
    public bool armsDownRestPose = true;

    /// <summary>骨架是否绑定成功（没找到 Thigh.L/R 时为 false）。</summary>
    public bool Bound => _rig != null && _rig.Bound;
    /// <summary>当前步态相位 0..1。</summary>
    public float Phase01 => _phase;
    /// <summary>平滑后的地面速度（m/s）。</summary>
    public float SpeedMps => _speed;
    /// <summary>实测腿长（米），Bind 后可用。</summary>
    public float MeasuredLegLength => _rig != null && _rig.Bound ? _rig.LegLength : legLength;
    /// <summary>一个步态周期前进的米数（左右各一步）。</summary>
    public float StridePerCycle => VillagerGaitRig.StridePerCycle(legLength, ampThigh);
    /// <summary>步频（周期/秒）。</summary>
    public float CadenceHz => StridePerCycle > 0.01f ? _speed / StridePerCycle : 0f;

    VillagerGaitRig _rig;
    float _phase;
    float _weight;
    float _speed;
    Vector3 _lastPos;

    void Awake()
    {
        Bind();
        _lastPos = transform.position;
    }

    /// <summary>外部生成模型后若骨骼尚未就位，可手动重绑。</summary>
    public void Rebind()
    {
        Bind();
        _lastPos = transform.position;
    }

    void Bind()
    {
        _rig = new VillagerGaitRig();
        _rig.Bind(transform);
    }

    void LateUpdate()
    {
        if (_rig == null || !_rig.Bound)
        {
            Bind();
            if (_rig == null || !_rig.Bound) return;
        }

        float dt = Time.deltaTime;
        if (dt <= 1e-5f) return;

        Vector3 p = transform.position;
        Vector3 delta = p - _lastPos;
        delta.y = 0f;
        float moved = delta.magnitude;
        _lastPos = p;

        // 瞬移（切队形 / 传送）：不推进相位，也不把速度算成天文数字
        if (moved > 1.2f)
        {
            _speed = 0f;
            _weight = 0f;
            return;
        }

        float stride = Mathf.Max(0.08f, StridePerCycle);
        if (moved > 1e-6f) _phase = Mathf.Repeat(_phase + moved / stride, 1f);

        float instSpeed = moved / dt;
        _speed = Mathf.Lerp(_speed, instSpeed, 1f - Mathf.Exp(-10f * dt));

        // 速度越低姿态越接近站姿；0.25 m/s 以上即为完整步态
        float targetWeight = Mathf.Clamp01(_speed / 0.25f);
        _weight = Mathf.Lerp(_weight, targetWeight, 1f - Mathf.Exp(-14f * dt));

        _rig.Apply(Params(), transform.right, transform.up, _phase + phaseOffset, _weight);
    }

    VillagerGaitParams Params() => new VillagerGaitParams
    {
        ampThigh = ampThigh,
        ampShin = ampShin,
        ampArm = ampArm,
        ampForearm = ampForearm,
        ampFoot = ampFoot,
        ampBob = ampBob,
        spineLean = spineLean,
        pelvisYaw = pelvisYaw,
        armsDownRestPose = armsDownRestPose
    };
}
