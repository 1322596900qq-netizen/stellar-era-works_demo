using UnityEngine;
using UnityEngine.SceneManagement;

/// <summary>
/// Demo5 选择页（第一层）：新建世界 / 加载存档，选完才进入星球页。
/// 只负责选模式并跳场景，不做任何数据读写；与 Android 的「入口 Activity」对应。
/// </summary>
public class Demo5EntryHud : MonoBehaviour
{
    GUIStyle _title, _sub, _cardTitle, _cardSub, _btn;

    void EnsureStyles()
    {
        if (_title != null) return;
        _title = new GUIStyle(GUI.skin.label)
        {
            fontSize = 40,
            fontStyle = FontStyle.Bold,
            alignment = TextAnchor.MiddleCenter,
            normal = { textColor = new Color(0.92f, 0.96f, 1f) }
        };
        _sub = new GUIStyle(GUI.skin.label)
        {
            fontSize = 16,
            alignment = TextAnchor.MiddleCenter,
            wordWrap = true,
            normal = { textColor = new Color(0.64f, 0.74f, 0.86f) }
        };
        _cardTitle = new GUIStyle(GUI.skin.label)
        {
            fontSize = 26,
            fontStyle = FontStyle.Bold,
            alignment = TextAnchor.MiddleCenter,
            normal = { textColor = Color.white }
        };
        _cardSub = new GUIStyle(GUI.skin.label)
        {
            fontSize = 13,
            alignment = TextAnchor.UpperCenter,
            wordWrap = true,
            normal = { textColor = new Color(0.72f, 0.80f, 0.90f) }
        };
        _btn = new GUIStyle(GUI.skin.button) { fontSize = 18 };
    }

    void Update()
    {
        if (Input.GetKeyDown(KeyCode.Escape)) BackToMenu();
    }

    void OnGUI()
    {
        EnsureStyles();
        float w = Screen.width;
        float h = Screen.height;

        GUI.color = new Color(0.03f, 0.05f, 0.09f, 1f);
        GUI.DrawTexture(new Rect(0, 0, w, h), Texture2D.whiteTexture);
        GUI.color = Color.white;

        GUI.Label(new Rect(0, h * 0.16f, w, 60), "Demo5 · 游戏数据导入与导出（持续更新）", _title);
        GUI.Label(new Rect(0, h * 0.16f + 62f, w, 30),
            "最后更新 " + SaveService.LastUpdated + " · 先选择进入方式，进入后左侧面板可切换「导入 / 导出」", _sub);

        float cw = Mathf.Min(400f, w * 0.3f);
        float ch = 150f;
        float gap = 40f;
        float x0 = (w - cw * 2f - gap) * 0.5f;
        float y0 = h * 0.42f;

        DrawCard(new Rect(x0, y0, cw, ch), "新建世界",
            "按当前默认数据层生成一颗新星球\n（种子 / 半径 / 水体 / 森林）",
            () => Enter(Demo5Session.EntryMode.New));

        DrawCard(new Rect(x0 + cw + gap, y0, cw, ch), "加载存档",
            "进入后在左侧「导入」页选择 JSON 存档\n按存档数据层重建星球并恢复视角",
            () => Enter(Demo5Session.EntryMode.Load));

        float bw = 200f, bh = 46f;
        if (GUI.Button(new Rect((w - bw) * 0.5f, y0 + ch + 48f, bw, bh), "返回主菜单", _btn))
            BackToMenu();
    }

    void DrawCard(Rect r, string title, string sub, System.Action onClick)
    {
        GUI.color = new Color(0.11f, 0.16f, 0.25f, 0.96f);
        GUI.DrawTexture(r, Texture2D.whiteTexture);
        GUI.color = Color.white;
        GUI.Label(new Rect(r.x + 16f, r.y + 22f, r.width - 32f, 36f), title, _cardTitle);
        GUI.Label(new Rect(r.x + 22f, r.y + 64f, r.width - 44f, 44f), sub, _cardSub);
        if (GUI.Button(new Rect(r.x + (r.width - 160f) * 0.5f, r.yMax - 52f, 160f, 38f), "进入", _btn))
            onClick();
    }

    void Enter(Demo5Session.EntryMode mode)
    {
        Demo5Session.Mode = mode;
        if (Application.CanStreamedLevelBeLoaded("Demo5SaveLoad"))
        {
            SceneManager.LoadScene("Demo5SaveLoad");
            return;
        }
        Debug.LogWarning("[Demo5] Demo5SaveLoad 未加入 Build Settings。可先执行 Stellar Era/Setup Demo5 Save Load Scene");
    }

    void BackToMenu()
    {
        Demo5Session.Reset();
        if (Application.CanStreamedLevelBeLoaded("MainMenu"))
            SceneManager.LoadScene("MainMenu");
    }
}
