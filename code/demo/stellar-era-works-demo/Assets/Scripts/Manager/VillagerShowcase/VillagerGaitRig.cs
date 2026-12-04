using UnityEngine;

/// <summary>步态幅度参数。两套 demo 共用同一份数学，只有幅度/腿长不同。</summary>
public struct VillagerGaitParams
{
    public float ampThigh;   // 大腿前后摆幅（度）
    public float ampShin;    // 摆动腿膝屈曲（度）
    public float ampArm;     // 上臂摆幅（度）
    public float ampForearm; // 前臂常态微屈（度）
    public float ampFoot;    // 踝关节补偿上限（度）
    public float ampBob;     // 骨盆上下起伏（米）
    public float spineLean;  // 躯干前倾（度）
    public float pelvisYaw;  // 转髋幅度（度）
    public bool armsDownRestPose; // true=自然垂臂 FBX；false=旧版张臂 A-Pose

    public static VillagerGaitParams Default => new VillagerGaitParams
    {
        ampThigh = 21f, ampShin = 29f, ampArm = 18f, ampForearm = 10f,
        ampFoot = 10f, ampBob = 0.015f, spineLean = 2f, pelvisYaw = 3.5f,
        armsDownRestPose = true
    };
}

/// <summary>
/// 统一程序化步态内核（只写骨骼 localRotation，不移动 transform）。
///
/// 四条硬约定，专门用来消除「左腿只跟到右腿、永远不超越」的错误观感：
///   1) 左右腿摆动角严格相差半个周期：sin(a) 与 sin(a+π)，幅度**完全相等**，
///      绝不靠「一个正幅度、一个负幅度」或不同幅度制造交替；
///   2) 步幅由腿长几何反算 stride = 4·L·sin(ampThigh)（左右各一步），
///      地面走多远、腿就摆多少，脚不打滑，也就不会出现「人滑过去、腿没动」；
///   3) 膝只在「摆动腿向前过身」那半周期屈曲（cos>0），支撑腿伸直；
///      两条腿的屈膝时刻同样相差半个周期，避免一条腿永远弯着像在拖行；
///   4) 骨盆随迈步转髋 ±pelvisYaw、两倍频起伏，肩部反向，重心真正左右转移。
/// </summary>
public sealed class VillagerGaitRig
{
    /// <summary>骨架是否绑定成功（找不到 Thigh.L/R 时为 false）。</summary>
    public bool Bound { get; private set; }

    /// <summary>Bind 时实测的髋关节→脚底长度（米）；测不到时回退 0.44。</summary>
    public float LegLength { get; private set; } = 0.44f;

    Stellar.TownCharacters.TownVillagerActor _blocky;
    Transform _thighL, _thighR, _shinL, _shinR, _armL, _armR, _forearmL, _forearmR, _footL, _footR, _pelvis, _spine;
    Quaternion _thighL0, _thighR0, _shinL0, _shinR0, _armL0, _armR0, _forearmL0, _forearmR0, _footL0, _footR0, _spine0;
    Quaternion _pelvisRot0;
    Vector3 _pelvis0;
    Vector3 _sideAxis;

    /// <summary>静置姿势下左右脚前后差的静态补偿角（度）。</summary>
    public float BiasL { get; private set; }
    public float BiasR { get; private set; }

    public bool Bind(Transform root)
    {
        Bound = false;
        if (root == null) return false;

        // 方块人（v3.0）：没有骨骼，直接转接到 6 部位关节
        _blocky = root.GetComponentInChildren<Stellar.TownCharacters.TownVillagerActor>(true);
        if (_blocky != null)
        {
            Bound = true;
            LegLength = 0.672f;   // 12px 腿 = 0.672m
            _sideAxis = root.right;
            return true;
        }

        Transform[] all = root.GetComponentsInChildren<Transform>(true);
        _thighL = Find(all, "Thigh.L");
        _thighR = Find(all, "Thigh.R");
        if (_thighL == null || _thighR == null)
        {
            Debug.LogWarning("[VillagerGaitRig] " + root.name + " 没找到 Thigh.L/R，步态不会生效（确认挂在村民 FBX 根上）");
            return false;
        }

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
        _pelvisRot0 = _pelvis ? _pelvis.localRotation : Quaternion.identity;

        // 实测腿长：髋关节 → 踝关节，再加踝到脚底约 0.06m
        Transform ankle = _footL != null ? _footL : _shinL;
        if (ankle != null)
        {
            float m = Vector3.Distance(_thighL.position, ankle.position);
            if (m > 0.10f && m < 2.0f) LegLength = m + 0.06f;
        }

        Bound = true;
        _sideAxis = root.right;
        AlignRestStance(root);
        return true;
    }

    /// <summary>
    /// 这个 FBX 的绑定姿势左右腿并不对称（Thigh.L ≈ -2.4°、Thigh.R ≈ +8.5°），
    /// 静置时右脚天生比左脚靠前 13cm。若直接围绕静置姿势对称摆动，
    /// 左脚最前也只能到右脚的位置 —— 看起来就是「左脚只跟上、不超越」。
    /// 这里用数值迭代求出每侧的静态补偿角，把两脚静置位置对齐到同一中线上，
    /// 之后 ±ampThigh 的摆动才是真正左右对称、各越过一个完整步幅。
    /// </summary>
    void AlignRestStance(Transform root)
    {
        if (_footL == null || _footR == null) return;

        float mid = 0f;
        for (int it = 0; it < 6; it++)
        {
            ApplyThighBiasRaw(BiasL, BiasR);
            float zL = root.InverseTransformPoint(_footL.position).z;
            float zR = root.InverseTransformPoint(_footR.position).z;
            mid = (zL + zR) * 0.5f;
            // 正角度 = 腿向后；要把脚往前挪 Δ，角度要减去 Δ/L（弧度）
            const float gain = 1f / 0.30f * Mathf.Rad2Deg;
            float dL = Mathf.Clamp((mid - zL) * gain, -6f, 6f);
            float dR = Mathf.Clamp((mid - zR) * gain, -6f, 6f);
            BiasL -= dL;
            BiasR -= dR;
            if (Mathf.Abs(dL) < 0.05f && Mathf.Abs(dR) < 0.05f) break;
        }
        ApplyThighBiasRaw(BiasL, BiasR);
    }

    void ApplyThighBiasRaw(float bl, float br)
    {
        SetSwing(_thighL, _thighL0, _sideAxis, bl);
        SetSwing(_thighR, _thighR0, _sideAxis, br);
    }

    static Transform Find(Transform[] all, string boneName)
    {
        for (int i = 0; i < all.Length; i++)
            if (all[i].name == boneName) return all[i];
        return null;
    }

    /// <summary>一个完整步态周期（左右各一步）对应的地面位移。</summary>
    public static float StridePerCycle(float legLength, float ampThighDeg)
        => 4f * Mathf.Max(0.15f, legLength) * Mathf.Sin(ampThighDeg * Mathf.Deg2Rad);

    /// <summary>按相位摆一次骨骼。phase01 由真实位移推进，weight=0 时回到站姿。</summary>
    public void Apply(VillagerGaitParams p, Vector3 sideAxis, Vector3 upAxis, float phase01, float weight)
    {
        if (!Bound) return;

        if (_blocky != null)
        {
            _blocky.ApplyGait(p, phase01, weight);
            return;
        }

        float a = Mathf.Repeat(phase01, 1f) * 2f * Mathf.PI;
        float sL = Mathf.Sin(a);
        float sR = Mathf.Sin(a + Mathf.PI); // 与左腿严格反相、同幅
        float cL = Mathf.Cos(a);
        float cR = Mathf.Cos(a + Mathf.PI);

        // 大腿：先加静置对齐补偿，再叠加 ±ampThigh 的对称摆动
        float thighL = BiasL + p.ampThigh * sL;
        float thighR = BiasR + p.ampThigh * sR;

        // 膝：摆动腿向前过身时屈曲，支撑腿伸直（两腿相差半个周期）
        float kneeL = p.ampShin * Mathf.Max(0f, cL);
        float kneeR = p.ampShin * Mathf.Max(0f, cR);

        // 踝：按髋+膝做补偿，落地时脚掌接近水平
        float footL = Mathf.Clamp(-0.70f * (thighL + kneeL * 0.9f), -p.ampFoot * 1.8f, p.ampFoot * 1.8f);
        float footR = Mathf.Clamp(-0.70f * (thighR + kneeR * 0.9f), -p.ampFoot * 1.8f, p.ampFoot * 1.8f);

        // 骨盆先转：腿的摆动轴跟着骨盆走，避免膝盖扭向侧面
        if (_pelvis != null)
        {
            Vector3 upInPelvisParent = AxisInParent(_pelvis, upAxis);
            _pelvis.localRotation = Quaternion.AngleAxis(p.pelvisYaw * sL * weight, upInPelvisParent) * _pelvisRot0;
            float bob = p.ampBob * (0.5f + 0.5f * Mathf.Cos(2f * a)); // 过身时最高、双脚支撑时最低
            _pelvis.localPosition = _pelvis0 + Vector3.up * (bob * weight);
        }

        // 躯干：轻微前倾 + 反向转体，抵消骨盆转角
        if (_spine != null)
        {
            Vector3 upInSpineParent = AxisInParent(_spine, upAxis);
            Vector3 sideInSpineParent = AxisInParent(_spine, sideAxis);
            Quaternion lean = Quaternion.AngleAxis(-p.spineLean * weight, sideInSpineParent);
            Quaternion counter = Quaternion.AngleAxis(-p.pelvisYaw * 0.7f * sL * weight, upInSpineParent);
            _spine.localRotation = counter * lean * _spine0;
        }

        // 腿
        SetSwing(_thighL, _thighL0, sideAxis, thighL * weight);
        SetSwing(_thighR, _thighR0, sideAxis, thighR * weight);
        SetSwing(_shinL, _shinL0, sideAxis, kneeL * weight);
        SetSwing(_shinR, _shinR0, sideAxis, kneeR * weight);
        SetSwing(_footL, _footL0, sideAxis, footL * weight);
        SetSwing(_footR, _footR0, sideAxis, footR * weight);

        // 臂：与同侧腿反相（左腿前 → 右臂前）
        if (p.armsDownRestPose)
        {
            SetSwing(_armL, _armL0, sideAxis, -p.ampArm * sL * weight);
            SetSwing(_armR, _armR0, sideAxis, -p.ampArm * sR * weight);
            SetSwing(_forearmL, _forearmL0, sideAxis, -p.ampForearm * weight);
            SetSwing(_forearmR, _forearmR0, sideAxis, -p.ampForearm * weight);
        }
        else
        {
            // 旧版张臂 A-Pose：绕竖直轴、左右同号才呈交替前后摆
            SetSwing(_armL, _armL0, upAxis, p.ampArm * sL * weight);
            SetSwing(_armR, _armR0, upAxis, p.ampArm * sL * weight);
            SetSwing(_forearmL, _forearmL0, upAxis, -p.ampForearm * weight);
            SetSwing(_forearmR, _forearmR0, upAxis, p.ampForearm * weight);
        }
    }

    static Vector3 AxisInParent(Transform bone, Vector3 axisWorld)
        => bone.parent != null ? bone.parent.InverseTransformDirection(axisWorld.normalized) : axisWorld;

    /// <summary>诊断用：打印绑定时的静置位姿，确认左右腿是否天生不对称。</summary>
    public void LogRestPose(string tag, Transform host)
    {
        if (!Bound) { Debug.Log("[GaitRig] " + tag + " NOT BOUND"); return; }
        FootForward(host, out float fl, out float fr);
        Debug.Log(string.Format(
            "[GaitRig] {0} legLen={1:F3} restFootL={2:F3} restFootR={3:F3} biasL={4:F1} biasR={5:F1}\n  thighL pos={6} rot={7}\n  thighR pos={8} rot={9}",
            tag, LegLength, fl, fr, BiasL, BiasR,
            _thighL.localPosition, _thighL.localRotation.eulerAngles,
            _thighR.localPosition, _thighR.localRotation.eulerAngles));
    }

    /// <summary>诊断用：取左右脚在角色本地前后轴上的位置（正=前方），验证左右严格对称。</summary>
    public void FootForward(Transform host, out float left, out float right)
    {
        left = _footL != null ? host.InverseTransformPoint(_footL.position).z : 0f;
        right = _footR != null ? host.InverseTransformPoint(_footR.position).z : 0f;
    }

    /// <summary>把世界摆动轴换算到父骨骼空间，再左乘初始姿态 rest（不会逐帧漂移）。</summary>
    static void SetSwing(Transform bone, Quaternion rest, Vector3 axisWorld, float deg)
    {
        if (bone == null || bone.parent == null) return;
        bone.localRotation = Quaternion.AngleAxis(deg, AxisInParent(bone, axisWorld)) * rest;
    }
}
