using System;
using System.Collections;
using System.IO;
using System.Reflection;
using TopDesign.TechTree.Core;
using TopDesign.TechTree.UI;
using UnityEngine;

/// <summary>
/// 临时截图驱动（不入库）。临时截图：高原子材料（e4_high_atom）详情与群星闪耀弹窗。
/// </summary>
public sealed class TechTreeCapture : MonoBehaviour
{
    const string Arg = "-techTreeCapture";
    const string OutArg = "-captureOut";
    const float MaxScale = 1.55f;

    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
    static void Boot()
    {
        if (!HasFlag(Arg)) return;
        var go = new GameObject("TechTreeCapture");
        DontDestroyOnLoad(go);
        go.AddComponent<TechTreeCapture>();
    }

    static bool HasFlag(string flag)
    {
        var args = Environment.GetCommandLineArgs();
        for (int i = 0; i < args.Length; i++)
            if (string.Equals(args[i], flag, StringComparison.OrdinalIgnoreCase)) return true;
        return false;
    }

    static string ReadArg(string name, string fallback)
    {
        var args = Environment.GetCommandLineArgs();
        for (int i = 0; i < args.Length - 1; i++)
            if (string.Equals(args[i], name, StringComparison.OrdinalIgnoreCase))
                return args[i + 1];
        return fallback;
    }

    IEnumerator Start()
    {
        string outDir = ReadArg(OutArg, Path.Combine(Application.dataPath, "..", "TechTreeCaptureOut"));
        Directory.CreateDirectory(outDir);
        Debug.Log("[TechTreeCapture] out=" + outDir + " size=" + Screen.width + "x" + Screen.height);

        HideDemoMenu();
        Screen.SetResolution(1920, 1080, false);
        yield return null;
        yield return null;

        TechTreePanel.Open();
        var state = GetState();
        if (state != null)
        {
            state.DeveloperMode = true;
            state.UnlockAll();
        }

        FocusAndSelect("e4_high_atom");
        yield return StartCoroutine(Save(outDir, "01-inspector-high-atom.png"));

        OpenStarlightModal("e4_high_atom");
        yield return StartCoroutine(Save(outDir, "02-starlight-modal-high-atom.png"));
        CloseStarlightModal();

        Debug.Log("[TechTreeCapture] done, quitting.");
        File.WriteAllText(Path.Combine(outDir, "DONE.txt"), DateTime.Now.ToString("O") + "\n" + Screen.width + "x" + Screen.height + "\n");
#if UNITY_EDITOR
        UnityEditor.EditorApplication.Exit(0);
#else
        Application.Quit();
#endif
    }

    IEnumerator Save(string dir, string name)
    {
        yield return null;
        yield return new WaitForEndOfFrame();
        string path = Path.Combine(dir, name);
        ScreenCapture.CaptureScreenshot(path);
        yield return new WaitForEndOfFrame();
        yield return null;
        int waited = 0;
        while (!File.Exists(path) && waited < 60)
        {
            waited++;
            yield return null;
        }
        Debug.Log("[TechTreeCapture] saved " + path + " exists=" + File.Exists(path) + " size=" + (File.Exists(path) ? new FileInfo(path).Length : 0) + " " + Screen.width + "x" + Screen.height);
    }

    static void HideDemoMenu()
    {
        var menus = FindObjectsOfType<DemoMenuPage>();
        foreach (var m in menus)
        {
            var f = typeof(DemoMenuPage).GetField("_visible", BindingFlags.Instance | BindingFlags.NonPublic);
            if (f != null) f.SetValue(m, false);
            m.enabled = false;
        }
    }

    static TechTreePanel GetPanel()
    {
        var f = typeof(TechTreePanel).GetField("_instance", BindingFlags.Static | BindingFlags.NonPublic);
        return f != null ? f.GetValue(null) as TechTreePanel : FindObjectOfType<TechTreePanel>();
    }

    static TechTreeStateManager GetState()
    {
        var p = GetPanel();
        if (p == null) return null;
        var f = typeof(TechTreePanel).GetField("_state", BindingFlags.Instance | BindingFlags.NonPublic);
        return f != null ? f.GetValue(p) as TechTreeStateManager : null;
    }

    static void JumpTo(string eraId)
    {
        var p = GetPanel();
        if (p == null) return;
        var m = typeof(TechTreePanel).GetMethod("JumpToEra", BindingFlags.Instance | BindingFlags.NonPublic);
        m?.Invoke(p, new object[] { eraId, (float)Screen.width });
    }

    static void FocusNode(string id)
    {
        var p = GetPanel();
        if (p == null || string.IsNullOrEmpty(id)) return;
        float insp = 360f;
        bool hasInsp = false;
        var sel = typeof(TechTreePanel).GetField("_selectedId", BindingFlags.Instance | BindingFlags.NonPublic);
        if (sel != null)
        {
            var sid = sel.GetValue(p) as string;
            hasInsp = !string.IsNullOrEmpty(sid);
        }
        float viewW = hasInsp ? Mathf.Max(220f, Screen.width - insp) : Screen.width;
        float viewH = Mathf.Max(120f, Screen.height - 94f);
        var m = typeof(TechTreePanel).GetMethod("CenterOnNode", BindingFlags.Instance | BindingFlags.NonPublic);
        m?.Invoke(p, new object[] { id, viewW, viewH, false });
    }

    static void FocusAndSelect(string id)
    {
        var p = GetPanel();
        if (p == null) return;
        if (string.IsNullOrEmpty(id))
        {
            Call(p, "SelectNode", new object[] { null });
            return;
        }
        float insp = 360f;
        float viewW = Mathf.Max(220f, Screen.width - insp);
        float viewH = Mathf.Max(120f, Screen.height - 94f);
        var m = typeof(TechTreePanel).GetMethod("CenterOnNode", BindingFlags.Instance | BindingFlags.NonPublic);
        m?.Invoke(p, new object[] { id, viewW, viewH, true });
    }

    static void ZoomCenter(string id, float scale, bool alsoSelect)
    {
        var p = GetPanel();
        if (p == null) return;
        var fs = typeof(TechTreePanel).GetField("_scale", BindingFlags.Instance | BindingFlags.NonPublic);
        fs?.SetValue(p, scale);
        if (alsoSelect)
            FocusAndSelect(id);
        else
        {
            Call(p, "SelectNode", new object[] { null });
            FocusNode(id);
        }
    }

    static void SetScaleCenter(float scale, float worldX, float worldY)
    {
        var p = GetPanel();
        if (p == null) return;
        var fs = typeof(TechTreePanel).GetField("_scale", BindingFlags.Instance | BindingFlags.NonPublic);
        var fp = typeof(TechTreePanel).GetField("_pan", BindingFlags.Instance | BindingFlags.NonPublic);
        fs?.SetValue(p, scale);
        float viewW = Screen.width;
        float viewH = Mathf.Max(120f, Screen.height - 94f);
        fp?.SetValue(p, new Vector2(viewW * 0.5f - worldX * scale, viewH * 0.5f - worldY * scale));
    }

    static void OpenStarlightModal(string id)
    {
        var p = GetPanel();
        var state = GetState();
        if (p == null || state == null) return;
        if (!state.NodeMap.TryGetValue(id, out var node)) return;
        var f = typeof(TechTreePanel).GetField("_activeStoryModalNode", BindingFlags.Instance | BindingFlags.NonPublic);
        f?.SetValue(p, node);
    }

    static void CloseStarlightModal()
    {
        var p = GetPanel();
        if (p == null) return;
        var f = typeof(TechTreePanel).GetField("_activeStoryModalNode", BindingFlags.Instance | BindingFlags.NonPublic);
        f?.SetValue(p, null);
    }

    static void Call(object target, string method, object[] args)
    {
        if (target == null) return;
        var m = target.GetType().GetMethod(method, BindingFlags.Instance | BindingFlags.NonPublic | BindingFlags.Public);
        m?.Invoke(target, args);
    }
}
