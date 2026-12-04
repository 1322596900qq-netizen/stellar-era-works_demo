#if UNITY_EDITOR
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using Stellar.TownCharacters;

/// <summary>
/// 创建「城镇方块人 v3.0」Demo 场景：相机 + 导演，其余（天空/灯光/广场/房屋/树）全由导演运行期程序化生成。
/// </summary>
public static class SetupTownCharactersDemo
{
    public const string ScenePath = "Assets/Scenes/TownCharactersDemo.unity";

    [MenuItem("Stellar Era/创建城镇人物 v3.0 Demo 场景")]
    public static void Create()
    {
        var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);

        var camGo = new GameObject("Main Camera");
        camGo.tag = "MainCamera";
        var cam = camGo.AddComponent<Camera>();
        cam.clearFlags = CameraClearFlags.SolidColor;
        cam.backgroundColor = new Color(0.86f, 0.90f, 0.88f, 1f);
        cam.nearClipPlane = 0.1f;
        cam.farClipPlane = 700f;
        cam.fieldOfView = 40f;
        camGo.transform.position = new Vector3(2.2f, 2.6f, 4.2f);
        camGo.transform.LookAt(new Vector3(0f, 1f, 0f));
        camGo.AddComponent<AudioListener>();

        var dirGo = new GameObject("TownCharactersDirector");
        var dir = dirGo.AddComponent<TownCharactersDirector>();
        dir.MainCam = cam;

        RenderSettings.skybox = null;
        RenderSettings.fog = false;

        System.IO.Directory.CreateDirectory("Assets/Scenes");
        EditorSceneManager.SaveScene(scene, ScenePath);
        AssetDatabase.SaveAssets();
        AssetDatabase.Refresh();
        Debug.Log("[SetupTownCharactersDemo] saved " + ScenePath);
    }
}
#endif
