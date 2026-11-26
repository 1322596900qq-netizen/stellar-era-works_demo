using System.Collections.Generic;
using UnityEngine;

/// <summary>人物行走的队形。</summary>
public enum VillagerWalkFormation
{
    /// <summary>十人绕圆环等角行进，相机可任意环绕观察各个角度。</summary>
    Circle = 0,
    /// <summary>十人排成一列横队沿 X 轴往返，到端点原地转身。</summary>
    Line = 1,
}

/// <summary>
/// 人物行走展示导演：负责「把人往哪挪」，步态本身由 VillagerGaitView 按位移自行推进，
/// 因此速度怎么调都不会滑步。两种队形都保证人物不离开取景范围，可长时间观察。
/// </summary>
public class VillagerWalkDirector : MonoBehaviour
{
    public ShowcaseOrbitCamera orbit;
    public Camera viewCamera;

    [Header("队形")]
    public VillagerWalkFormation formation = VillagerWalkFormation.Circle;

    [Header("行进")]
    [Tooltip("地面速度（m/s）。相位由位移推进，改速度不会滑步，只改步频")]
    public float speedMps = 0.95f;
    public bool paused;

    [Header("圆环")]
    public float circleRadius = 5.5f;

    [Header("横队")]
    public float lineSpacing = 1.7f;
    public float lineHalfLength = 10.5f;

    sealed class Actor
    {
        public GameObject host;
        public VillagerGaitView gait;
        public float angleRad;      // Circle：当前角度
        public float posX;          // Line：当前 x
        public float limit;         // Line：各自掉头点（略不同，错开转身）
        public int dir = 1;         // Line：+1 向 +X，-1 向 -X
        public float yaw;           // Line：当前朝向（度）
        public float targetYaw;
        public bool turning;
    }

    readonly List<Actor> _actors = new List<Actor>();
    int _followIndex = -1;

    public int VillagerCount => _actors.Count;
    public VillagerGaitView SampleGait => _actors.Count > 0 ? _actors[0].gait : null;
    /// <summary>一个步态周期前进的米数（所有人同一套几何）。</summary>
    public float StridePerCycle => SampleGait != null ? SampleGait.StridePerCycle : 0.63f;
    /// <summary>当前步频（周期/秒）。</summary>
    public float CadenceHz => StridePerCycle > 0.01f ? speedMps / StridePerCycle : 0f;

    void Awake()
    {
        Rebuild();
    }

    void Update()
    {
        if (paused || _actors.Count == 0) return;
        float dt = Time.deltaTime;
        if (dt <= 1e-5f) return;

        if (formation == VillagerWalkFormation.Circle) TickCircle(dt);
        else TickLine(dt);

        // 近景跟随：相机贴着某一位走，用于观察单个角色的步态细节
        if (_followIndex >= 0 && _followIndex < _actors.Count && orbit != null)
        {
            orbit.target = _actors[_followIndex].host.transform.position + Vector3.up * 0.95f;
            orbit.Apply();
        }
    }

    /// <summary>按当前队形重建（切队形 / 重置时调用）。</summary>
    public void Rebuild()
    {
        ClearActors();

        int n = VillagerRoster.Count;
        for (int i = 0; i < n; i++)
        {
            Vector3 start = formation == VillagerWalkFormation.Circle
                ? CirclePos(i * Mathf.PI * 2f / n)
                : new Vector3((i - (n - 1) * 0.5f) * lineSpacing, 0f, 0f);

            float yaw = formation == VillagerWalkFormation.Circle ? 0f : 90f;
            GameObject host = VillagerRoster.Spawn(i, transform, start, yaw, out _, out _);
            if (host == null) continue;

            var gait = host.AddComponent<VillagerGaitView>();
            gait.phaseOffset = (float)i / n;   // 错开相位，十个人不会整齐划一

            var actor = new Actor
            {
                host = host,
                gait = gait,
                angleRad = i * Mathf.PI * 2f / n,
                posX = start.x,
                // 掉头点略有差异，让队伍在端点陆续转身而不是齐刷刷一起转
                limit = lineHalfLength + ((i % 3) - 1) * 0.85f,
                dir = 1,
                yaw = yaw,
                targetYaw = yaw,
            };
            _actors.Add(actor);
        }

        FrameForFormation();
    }

    void TickCircle(float dt)
    {
        float step = speedMps * dt / Mathf.Max(0.5f, circleRadius);
        for (int i = 0; i < _actors.Count; i++)
        {
            Actor a = _actors[i];
            a.angleRad = Mathf.Repeat(a.angleRad + step, Mathf.PI * 2f);

            Vector3 pos = CirclePos(a.angleRad);
            Vector3 tangent = new Vector3(-Mathf.Sin(a.angleRad), 0f, Mathf.Cos(a.angleRad));
            a.host.transform.position = transform.position + pos;
            a.host.transform.rotation = Quaternion.LookRotation(tangent, Vector3.up);
        }
    }

    Vector3 CirclePos(float angleRad)
    {
        return new Vector3(Mathf.Cos(angleRad) * circleRadius, 0f, Mathf.Sin(angleRad) * circleRadius);
    }

    void TickLine(float dt)
    {
        float sumX = 0f;
        for (int i = 0; i < _actors.Count; i++)
        {
            Actor a = _actors[i];

            if (a.turning)
            {
                // 原地转身：位置不动，步态因无位移自动回落到站姿
                a.yaw = Mathf.MoveTowardsAngle(a.yaw, a.targetYaw, 380f * dt);
                if (Mathf.Abs(Mathf.DeltaAngle(a.yaw, a.targetYaw)) < 0.6f)
                {
                    a.yaw = a.targetYaw;
                    a.turning = false;
                }
            }
            else
            {
                a.posX += a.dir * speedMps * dt;
                if (a.dir > 0 && a.posX >= a.limit)
                {
                    a.posX = a.limit;
                    a.dir = -1;
                    a.targetYaw = -90f;
                    a.turning = true;
                }
                else if (a.dir < 0 && a.posX <= -a.limit)
                {
                    a.posX = -a.limit;
                    a.dir = 1;
                    a.targetYaw = 90f;
                    a.turning = true;
                }
            }

            a.host.transform.position = transform.position + new Vector3(a.posX, 0f, 0f);
            a.host.transform.rotation = Quaternion.Euler(0f, a.yaw, 0f);
            sumX += a.posX;
        }

        // 横队会整体平移，让相机跟住队伍中心（跟 75%，保留一点相对移动感）
        if (_followIndex < 0 && orbit != null && _actors.Count > 0)
            orbit.target = new Vector3(sumX / _actors.Count * 0.75f, 0.85f, 0f);
    }

    public void SetFormation(VillagerWalkFormation f)
    {
        if (formation == f && _actors.Count > 0) return;
        formation = f;
        Rebuild();
    }

    public void SetSpeed(float mps)
    {
        speedMps = Mathf.Clamp(mps, 0.30f, 1.80f);
    }

    public void TogglePause()
    {
        paused = !paused;
    }

    /// <summary>近景跟拍某一位村民（0 基），相机贴着人走，用于观察步态细节。</summary>
    public void FocusActor(int index)
    {
        if (_actors.Count == 0 || orbit == null) return;
        _followIndex = Mathf.Clamp(index, 0, _actors.Count - 1);
        orbit.Frame(_actors[_followIndex].host.transform.position + Vector3.up * 0.95f, 3.2f, 90f, 5f);
    }

    /// <summary>退出近景，回到队形全景。</summary>
    public void ClearFocus()
    {
        _followIndex = -1;
        FrameForFormation();
    }

    /// <summary>按当前队形给一个能看全的机位。</summary>
    public void FrameForFormation()
    {
        if (orbit == null) return;
        _followIndex = -1;
        if (formation == VillagerWalkFormation.Circle)
            orbit.Frame(new Vector3(0f, 0.85f, 0f), 12.8f, 0f, 16f);
        else
            orbit.Frame(new Vector3(0f, 0.85f, 0f), 17.5f, 0f, 10f);
    }

    void ClearActors()
    {
        for (int i = 0; i < _actors.Count; i++)
            if (_actors[i].host != null) Destroy(_actors[i].host);
        _actors.Clear();
    }

    /// <summary>无人值守验收动作（由 DemoCaptureAgent 广播 -pageAction）。</summary>
    void OnCaptureAction(string action)
    {
        if (action == "circle") SetFormation(VillagerWalkFormation.Circle);
        else if (action == "line") SetFormation(VillagerWalkFormation.Line);
        else if (action == "closeup") FocusActor(0);
        else if (action == "wide") ClearFocus();
        else if (action == "pause") paused = true;
        else if (action == "run") paused = false;
        else if (action == "fast") SetSpeed(1.6f);
        else if (action == "slow") SetSpeed(0.5f);
    }
}
