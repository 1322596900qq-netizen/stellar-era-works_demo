// 建筑大类 · 村民进出：沿折线路径走完「屋外 → 门口 → 屋内」，停留后再原路走出。
// 位移由本组件负责，腿部姿态由同物体上的 VillagerGaitView 读位移自动摆。
using UnityEngine;
using BuildV7;

[DisallowMultipleComponent]
public class BuildingVisitor : MonoBehaviour
{
    public float speedMps = 1.15f;
    public float waitInside = 2.0f;
    public float waitOutside = 1.5f;
    public bool loop = true;

    public HingedDoorController door;
    public bool Inside { get { return _phase == Phase.Inside; } }

    enum Phase { Outside, Entering, Inside, Exiting, Done }

    Vector3[] _path;
    int _index;
    float _timer;
    bool _started;
    Phase _phase = Phase.Outside;
    Renderer[] _renderers;

    /// <summary>
    /// 配置路径。path[0] = 屋外站位，最后一点 = 屋内站位；中间点按顺序经过
    /// （09 号侧梯建筑会插入「梯脚 → 梯顶」两点，让人真的走上去）。
    /// </summary>
    public void Setup(Vector3[] path, HingedDoorController doorController, int paletteIndex)
    {
        _path = path;
        door = doorController;
        transform.position = path[0];

        Vector3 look = path[1] - path[0];
        look.y = 0f;
        if (look.sqrMagnitude > 1e-4f)
            transform.rotation = Quaternion.LookRotation(look.normalized, Vector3.up);

        _renderers = GetComponentsInChildren<Renderer>(true);
        // 用索引错开等待时间，16 人不会同拍进出
        waitOutside = 0.6f + (paletteIndex % 5) * 0.28f;
        waitInside = 1.5f + (paletteIndex % 4) * 0.38f;

        _index = 0;
        _phase = Phase.Outside;
        _timer = waitOutside;
        SetVisible(true);
    }

    /// <summary>建筑完工后放行。未调用前一直站在屋外。</summary>
    public void Begin()
    {
        if (_started || _path == null || _path.Length < 2) return;
        _started = true;
        _phase = Phase.Outside;
        _timer = 0.25f;
    }

    /// <summary>由导演按展示时间推进（暂停时不再调用）。</summary>
    public void Tick(float dt)
    {
        if (!_started || _path == null || _path.Length < 2 || dt <= 0f) return;

        switch (_phase)
        {
            case Phase.Outside:
                _timer -= dt;
                if (_timer <= 0f)
                {
                    SetDoor(true);
                    _index = 0;
                    _phase = Phase.Entering;
                }
                break;

            case Phase.Entering:
                if (Advance(1, dt))
                {
                    _phase = Phase.Inside;
                    _timer = waitInside;
                    SetVisible(false);
                    SetDoor(false);
                }
                break;

            case Phase.Inside:
                _timer -= dt;
                if (_timer <= 0f)
                {
                    if (!loop) { _phase = Phase.Done; break; }
                    SetVisible(true);
                    SetDoor(true);
                    _phase = Phase.Exiting;
                }
                break;

            case Phase.Exiting:
                if (Advance(-1, dt))
                {
                    _phase = Phase.Outside;
                    _timer = waitOutside;
                    SetDoor(false);
                }
                break;
        }
    }

    /// <summary>沿路径向 dir 方向走一步；抵达端点返回 true。</summary>
    bool Advance(int dir, float dt)
    {
        int next = _index + dir;
        if (next < 0 || next >= _path.Length) return true;

        if (!MoveTowards(_path[next], dt)) return false;

        _index = next;
        return _index == 0 || _index == _path.Length - 1;
    }

    bool MoveTowards(Vector3 target, float dt)
    {
        Vector3 delta = target - transform.position;
        Vector3 flat = new Vector3(delta.x, 0f, delta.z);
        float dist = flat.magnitude;
        float step = speedMps * dt;

        if (dist <= 0.03f)
        {
            transform.position = target;
            return true;
        }

        if (step >= dist)
        {
            transform.position = target;
            return true;
        }

        transform.position += flat / dist * step + Vector3.up * (delta.y * (step / dist));
        transform.rotation = Quaternion.LookRotation(flat / dist, Vector3.up);
        return false;
    }

    void SetVisible(bool on)
    {
        if (_renderers == null) return;
        for (int i = 0; i < _renderers.Length; i++)
            if (_renderers[i] != null) _renderers[i].enabled = on;
    }

    void SetDoor(bool open)
    {
        if (door != null) door.SetOpen(open);
    }
}
