using UnityEngine;

/// <summary>
/// 程序化步行姿态：不依赖 Animator / AnimationClip，直接写 12 根骨骼的 localRotation。
///
/// 核心约定（与 Blender 人物建模 v6.1「步幅精确联动版」一致）：
///   • 相位由「本帧实际水平位移」推进，而不是由时间推进 —— 走多远摆多少，脚永远不滑地；
///   • 位移 = 一个步态周期 stridePerCycle = 4·legLength·sin(ampThigh)，左右各一步；
///   • 姿态权重由瞬时速度决定，停下后自动平滑回落到站姿（不会原地踏步）。
///
/// 参数取自 2026-11-24 的减幅版本（大腿 21° / 膝 29° / 臂 18°），比寻路 V8 早期的
/// 30/42/22 更贴近真实步态，也是 Blender 渲染对齐时用的那一套。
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

    [Header("步幅几何")]
    [Tooltip("髋到脚底的长度（米），决定「走多远算一个周期」，实测 0.44")]
    public float legLength = 0.44f;

    [Header("姿态")]
    [Tooltip("错开多人步态的相位偏移 0..1")]
    [Range(0f, 1f)] public float phaseOffset = 0f;
    [Tooltip("新版自然垂臂 FBX 勾 true；旧版张臂 A-Pose 勾 false")]
    public bool armsDownRestPose = true;

    /// <summary>骨架是否绑定成功（没找到 Thigh.L/R 时为 false）。</summary>
    public bool Bound => _bound;
    /// <summary>当前步态相位 0..1。</summary>
    public float Phase01 => _phase;
    /// <summary>平滑后的地面速度（m/s）。</summary>
    public float SpeedMps => _speed;
    /// <summary>一个步态周期前进的米数（左右各一步）。</summary>
    public float StridePerCycle => 4f * legLength * Mathf.Sin(ampThigh * Mathf.Deg2Rad);
    /// <summary>步频（周期/秒）。</summary>
    public float CadenceHz => StridePerCycle > 0.01f ? _speed / StridePerCycle : 0f;

    Transform _thighL, _thighR, _shinL, _shinR, _armL, _armR,
              _forearmL, _forearmR, _footL, _footR, _pelvis, _spine;
    Quaternion _thighL0, _thighR0, _shinL0, _shinR0, _armL0, _armR0,
               _forearmL0, _forearmR0, _footL0, _footR0, _spine0;
    Vector3 _pelvis0;

    bool _bound;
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
        Transform[] all = GetComponentsInChildren<Transform>(true);
        _thighL = Find(all, "Thigh.L");
        _thighR = Find(all, "Thigh.R");
        _shinL = Find(all, "Shin.L");
        _shinR = Find(all, "Shin.R");
        _armL = Find(all, "UpperArm.L");
        _armR = Find(all, "UpperArm.R");
        _forearmL = Find(all, "Forearm.L");
        _forearmR = Find(all, "Forearm.R");
        _footL = Find(all, "Foot.L");
        _footR = Find(all, "Foot.R");
        _pelvis = Find(all, "Pelvis");
        _spine = Find(all, "Spine");

        if (_thighL == null || _thighR == null)
        {
            _bound = false;
            Debug.LogWarning("[VillagerGaitView] " + name + " 没找到 Thigh.L/R，步态不会生效（确认挂在村民 FBX 根上）");
            return;
        }

        _thighL0 = _thighL.localRotation;
        _thighR0 = _thighR.localRotation;
        _shinL0 = _shinL ? _shinL.localRotation : Quaternion.identity;
        _shinR0 = _shinR ? _shinR.localRotation : Quaternion.identity;
        _armL0 = _armL ? _armL.localRotation : Quaternion.identity;
        _armR0 = _armR ? _armR.localRotation : Quaternion.identity;
        _forearmL0 = _forearmL ? _forearmL.localRotation : Quaternion.identity;
        _forearmR0 = _forearmR ? _forearmR.localRotation : Quaternion.identity;
        _footL0 = _footL ? _footL.localRotation : Quaternion.identity;
        _footR0 = _footR ? _footR.localRotation : Quaternion.identity;
        _spine0 = _spine ? _spine.localRotation : Quaternion.identity;
        _pelvis0 = _pelvis ? _pelvis.localPosition : Vector3.zero;
        _bound = true;
    }

    static Transform Find(Transform[] all, string boneName)
    {
        for (int i = 0; i < all.Length; i++)
            if (all[i].name == boneName) return all[i];
        return null;
    }

    void LateUpdate()
    {
        if (!_bound)
        {
            Bind();
            if (!_bound) return;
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
            return;
        }

        float stride = Mathf.Max(0.08f, StridePerCycle);
        if (moved > 1e-6f) _phase = Mathf.Repeat(_phase + moved / stride, 1f);

        float instSpeed = moved / dt;
        _speed = Mathf.Lerp(_speed, instSpeed, 1f - Mathf.Exp(-10f * dt));

        // 速度越低姿态越接近站姿；0.25 m/s 以上即为完整步态
        float targetWeight = Mathf.Clamp01(_speed / 0.25f);
        _weight = Mathf.Lerp(_weight, targetWeight, 1f - Mathf.Exp(-14f * dt));

        ApplyPose(_phase + phaseOffset, _weight);
    }

    /// <summary>按相位与权重摆一次骨骼。weight=0 时回到 rest（站姿）。</summary>
    void ApplyPose(float phase01, float weight)
    {
        float a = Mathf.Repeat(phase01, 1f) * 2f * Mathf.PI;
        float sw = Mathf.Sin(a) * weight;

        // 角色右侧水平轴：绕它旋转 = 标准前后迈步 / 前后摆臂 / 躯干前倾
        Vector3 sideAxis = transform.right;

        // 1) 双腿交替迈步 + 膝自然微弯 + 脚踝补偿
        SetSwing(_thighL, _thighL0, sideAxis, ampThigh * sw);
        SetSwing(_thighR, _thighR0, sideAxis, -ampThigh * sw);
        SetSwing(_shinL, _shinL0, sideAxis, ampShin * Mathf.Max(0f, Mathf.Sin(a + 1.9f)) * weight);
        SetSwing(_shinR, _shinR0, sideAxis, ampShin * Mathf.Max(0f, Mathf.Sin(a + 1.9f + Mathf.PI)) * weight);
        SetSwing(_footL, _footL0, sideAxis, -ampFoot * sw);
        SetSwing(_footR, _footR0, sideAxis, ampFoot * sw);

        // 2) 双臂与同侧腿反相（左腿迈前时右臂摆前）
        if (armsDownRestPose)
        {
            SetSwing(_armL, _armL0, sideAxis, -ampArm * sw);
            SetSwing(_armR, _armR0, sideAxis, ampArm * sw);
            SetSwing(_forearmL, _forearmL0, sideAxis, -ampForearm * weight);
            SetSwing(_forearmR, _forearmR0, sideAxis, -ampForearm * weight);
        }
        else
        {
            // 旧版宽张 A-Pose：必须绕竖直轴且左右同号才呈交替前后摆
            Vector3 upAxis = transform.up;
            SetSwing(_armL, _armL0, upAxis, ampArm * sw);
            SetSwing(_armR, _armR0, upAxis, ampArm * sw);
            SetSwing(_forearmL, _forearmL0, upAxis, -ampForearm * weight);
            SetSwing(_forearmR, _forearmR0, upAxis, ampForearm * weight);
        }

        // 3) 躯干微前倾 + 骨盆随迈步轻弹
        SetSwing(_spine, _spine0, sideAxis, -spineLean * weight);
        if (_pelvis != null)
            _pelvis.localPosition = _pelvis0 + Vector3.up * (ampBob * Mathf.Abs(sw));
    }

    /// <summary>
    /// 把世界摆动轴换算到父骨骼空间，再左乘初始姿态 rest。
    /// 直接对 bone.localRotation 相乘会因为「父空间已被本帧旋转过」而逐帧漂移。
    /// </summary>
    static void SetSwing(Transform bone, Quaternion rest, Vector3 axisWorld, float deg)
    {
        if (bone == null || bone.parent == null) return;
        Vector3 axisInParent = bone.parent.InverseTransformDirection(axisWorld.normalized);
        bone.localRotation = Quaternion.AngleAxis(deg, axisInParent) * rest;
    }
}
