// Unity 6 editor script: sprites with the foot pivot and one AnimationClip per
// drawn clip, from an anim.json. WRITTEN FROM THE DOCUMENTATION ONLY: it has not
// been compiled or run, because no Unity Editor was available.
//
// Put this file in an `Editor` folder, add the package
// com.unity.nuget.newtonsoft-json, copy the anim.json and its frame folders
// under Assets, select the anim.json and run Assets > Import anim.json. It
// writes <name>_<clip>.anim next to it.
//
// Time is ticks of 1/60 s. Events call OnSpriteEvent(string) on the object with
// the Animator: use them for sound and effects only. A mirrored clip has no
// asset: play its source with transform.localScale.x = -1, which turns around
// the pivot (SpriteRenderer.flipX does too, but leaves colliders unflipped).
using System.Collections.Generic;
using System.IO;
using System.Text.RegularExpressions;
using Newtonsoft.Json.Linq;
using UnityEditor;
using UnityEngine;

public static class UnitySpriteImporter
{
    const float TickHz = 60f;
    // Pixels per world unit: a starting value, match your project.
    const float PixelsPerUnit = 100f;

    [MenuItem("Assets/Import anim.json")]
    static void Import()
    {
        var path = AssetDatabase.GetAssetPath(Selection.activeObject);
        if (!path.EndsWith(".anim.json"))
        {
            Debug.LogError("Select an .anim.json file");
            return;
        }
        var file = JObject.Parse(File.ReadAllText(path));
        var folder = Path.GetDirectoryName(path).Replace('\\', '/');
        float width = (float)file["frame"]["w"], height = (float)file["frame"]["h"];
        // Unity's pivot is normalised with y up.
        var pivot = new Vector2((float)file["pivot"]["x"] / width, 1f - (float)file["pivot"]["y"] / height);
        var pixel = (string)file["style"] == "pixel";

        // Names become paths: check them all before one is built.
        var unsafeName = UnsafeName(file);
        if (unsafeName != null)
        {
            Debug.LogError($"'{unsafeName}' is not safe as a file name");
            return;
        }

        foreach (var entry in (JObject)file["clips"])
        {
            var data = (JObject)entry.Value;
            if (data["mirrorOf"] != null) continue;

            var keys = new List<ObjectReferenceKeyframe>();
            var starts = new List<float>();
            var tick = 0;
            var ticks = (JArray)data["ticks"];
            var index = 0;
            foreach (var frame in (JArray)data["frames"])
            {
                var sprite = LoadSprite($"{folder}/{(string)frame}.png", pivot, pixel);
                starts.Add(tick / TickHz);
                keys.Add(new ObjectReferenceKeyframe { time = tick / TickHz, value = sprite });
                tick += (int)ticks[index++];
            }
            // One more key on the last tick, so the last frame keeps its time.
            keys.Add(new ObjectReferenceKeyframe { time = (tick - 1) / TickHz, value = keys[keys.Count - 1].value });

            var clip = new AnimationClip { frameRate = TickHz };
            var binding = EditorCurveBinding.PPtrCurve("", typeof(SpriteRenderer), "m_Sprite");
            AnimationUtility.SetObjectReferenceCurve(clip, binding, keys.ToArray());

            var settings = AnimationUtility.GetAnimationClipSettings(clip);
            settings.loopTime = (bool)data["loop"];
            AnimationUtility.SetAnimationClipSettings(clip, settings);

            var events = new List<AnimationEvent>();
            foreach (var e in (JArray)data["events"] ?? new JArray())
            {
                events.Add(new AnimationEvent
                {
                    time = starts[(int)e["frame"]],
                    functionName = "OnSpriteEvent",
                    stringParameter = (string)e["name"],
                });
            }
            AnimationUtility.SetAnimationEvents(clip, events.ToArray());
            var target = $"{folder}/{(string)file["name"]}_{entry.Key}.anim";
            if (IsLink(target)) throw new IOException($"refused: {target} is a symlink");
            AssetDatabase.CreateAsset(clip, target);
        }
        AssetDatabase.SaveAssets();
    }

    // The same rule as isSafeName in anim-types.ts.
    static bool IsSafeName(string name) => Regex.IsMatch(name ?? "", @"\A[A-Za-z0-9_-][A-Za-z0-9_.-]{0,99}\z");

    static string UnsafeName(JObject file)
    {
        if (!IsSafeName((string)file["name"])) return (string)file["name"];
        foreach (var entry in (JObject)file["clips"])
        {
            if (!IsSafeName(entry.Key)) return entry.Key;
            foreach (var frame in entry.Value["frames"] as JArray ?? new JArray())
            {
                var steps = ((string)frame).Split('/');
                if (steps.Length > 6 || !System.Array.TrueForAll(steps, IsSafeName)) return (string)frame;
            }
        }
        return null;
    }

    static bool IsLink(string path) =>
        File.Exists(path) && (File.GetAttributes(path) & FileAttributes.ReparsePoint) != 0;

    static Sprite LoadSprite(string path, Vector2 pivot, bool pixel)
    {
        var importer = (TextureImporter)AssetImporter.GetAtPath(path);
        if (importer == null) throw new FileNotFoundException(path);
        importer.textureType = TextureImporterType.Sprite;
        importer.spriteImportMode = SpriteImportMode.Single;
        importer.spritePixelsPerUnit = PixelsPerUnit;
        importer.mipmapEnabled = false;
        if (pixel)
        {
            importer.filterMode = FilterMode.Point;
            importer.textureCompression = TextureImporterCompression.Uncompressed;
        }
        var settings = new TextureImporterSettings();
        importer.ReadTextureSettings(settings);
        settings.spriteAlignment = (int)SpriteAlignment.Custom;
        settings.spritePivot = pivot;
        // Full rect: a tight mesh is not needed and every frame keeps one size.
        settings.spriteMeshType = SpriteMeshType.FullRect;
        importer.SetTextureSettings(settings);
        importer.SaveAndReimport();
        return AssetDatabase.LoadAssetAtPath<Sprite>(path);
    }
}
