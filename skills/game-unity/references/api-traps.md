# API changes and C# traps in Unity 6

Checked against the Unity 6000.3 and 6000.6 manuals and script references on 2026-11-14, and the 6000.7 manual, upgrade guide and uGUI changelog on 2026-12-28. No code here was compiled in an Editor. Each upgrade guide lists more changes than this file; read the guide for every version you cross: `https://docs.unity.com/en-us/engine/6000.7/manual/upgrade-guides/`.

## Language

- C# 9.0 on Roslyn in 6.3, 6.6 and 6.7. Unsupported C# 9 features: suppressing the localsinit flag, covariant return types, module initializers, extensible calling conventions for unmanaged function pointers, init-only setters. Using them is a compile error.
- Records need `System.Runtime.CompilerServices.IsExternalInit`, which Unity's runtime lacks. Declare it in your own project. The same page warns against records in serialized types.
- CoreCLR is an experimental scripting back end in 6.7, for macOS, Windows and Linux Players only, "not suitable for production use". Unity 7 is announced with CoreCLR, .NET 10 and C# 14. Stay on Mono or IL2CPP and C# 9 in every 6.x project.

## Changes by version

| Version | Change | What to write |
|---|---|---|
| 6.0 | `Object.FindObjectsOfType` and `FindObjectOfType` obsolete | `FindObjectsByType` and friends; the guide recommends `FindObjectsSortMode.None` because sorting is slow |
| 6.0 | `AddForceAtPosition` and `AddExplosionForce` apply a different torque with `ForceMode.VelocityChange` or `ForceMode.Acceleration` than in 2022 LTS | Re-tune physics that relied on the old torque |
| 6.0 | Enlighten Baked Global Illumination removed | Use another lightmapper |
| 6.3 | `[SerializeField]` only on fields; on a property or method it is an error | `[field: SerializeField]` for an auto-property's backing field |
| 6.3 | Netcode for GameObjects 1.x deprecated | Not used in this pack (see networking.md) |
| 6.4 | `Object.Destroy` now calls `OnDisable` on all descendants, not only the object and its direct children | Remove workarounds that propagated `OnDisable` by hand, or it fires twice |
| 6.4 | URP Compatibility Mode removed for custom render passes | Custom render passes that relied on it need rework; read the 6.4 guide |
| 6.5 | `InstanceID` replaced by `EntityId`; the old APIs are obsolete errors | `go.GetEntityId()` instead of `go.GetInstanceID()`; the id does not fit in an `int` |
| 6.5 | Built-In Render Pipeline deprecated; supported through the full 6.7 LTS lifecycle | New projects use URP or HDRP |
| 6.5 | Editor log moved to `<Project>/Logs/Editor.log` | Update CI log paths |
| 6.6 | `FindObjectsByType` overloads that take a sort mode obsolete; `FindFirstObjectByType` obsolete | `FindObjectsByType<T>()` (or the overload that takes `FindObjectsInactive`) and `FindAnyObjectByType<T>()` |
| 6.6 | `[SerializeField] Dictionary<TKey, TValue>` fields now serialize | Existing wrapper types keep working; moving data to a plain dictionary is a manual migration |
| 6.6 | Dynamic batching removed | Use another draw-call optimization |
| 6.6 | `UNITY_64` and `DEVELOPMENT_BUILD` symbols deprecated | `UNITY_ENABLE_CHECKS` for safety checks, `UNITY_INCLUDE_INSTRUMENTATION` for profiling and logging |
| 6.6 | Cinemachine 3 is a core package | Cinemachine 2 projects are upgraded automatically; review camera code |
| 6.6 | Entering Play mode no longer reloads the domain by default (6.3 reloads it) | Reset statics; see Engine behaviour |
| 6.6 | YAML word wrapping always off; Reduce Version Control Noise removed | Expect YAML diffs unrelated to your change after the upgrade; Unity suggests `AssetDatabase.ForceReserializeAssets` once, in its own commit |
| 6.7 | uGUI 2.7 removes `TMP_Text.enableWordWrapping` and `enableKerning`, `TextMeshPro.textContainer`, `InputField.onValueChange`, `PointerEventData.worldPosition`, `Selectable.allSelectables` and `TouchInputModule` | `textWrappingMode` with `TextWrappingModes.Normal` or `NoWrap`; `onValueChanged` |
| 6.7 | `Graphic.OnPopulateMesh(Mesh)` and `BaseMeshEffect.ModifyMesh(Mesh)` removed | The `VertexHelper` overloads |
| 6.7 | Old audio APIs are errors: `AudioClip.Create` with `_3D`, `isReadyToPlay`, `GetOutputData` and `GetSpectrumData` that return an array, `AudioSettings.SetDSPBufferSize` | `AudioSource.spatialBlend`, `loadState`, the overloads that fill a `float[]`, `AudioSettings.GetConfiguration` then `Reset` |
| 6.7 | Playables delay removed: `SetDelay`, `GetDelay`, `IsDelayed`, `OnBehaviourDelay`, `PlayState.Delayed` are errors | A parent `PlayableBehaviour` that handles the delay (the upgrade guide has the code) |
| 6.7 | Package security policy, in new and upgraded projects. The default accepts only packages signed by Unity, by your own organisation, or from the Asset Store, and applies when you add or update one | Commit `ProjectSettings/PackageManager.policy`. Set another threshold in Project Settings, or with `-packageSecurityPolicy` at creation. Lowering it is the user's decision |
| 6.7 | Diagnostic data is collected by default in projects linked to Unity Cloud, even if Project Settings had it off | Set **Diagnostic Data Collection** to Disabled in a build profile, commit the profile, and build with it |
| 6.7 | Input System is a core package with the Editor's version number; localization is built in; Addressables is 5.0 | See assets-and-input.md. Do not pin Input System 1.x on 6.7 |
| 6.7 | Static Batching is off in new URP and HDRP template projects; upgraded projects keep their setting | Use the SRP Batcher or GPU Resident Drawer; turn it on only after a measurement |
| 6.7 | `UnityEngine.Experimental.AI` (`NavMeshQuery`) obsolete | `Unity.AI.Navigation.LowLevel`, behind `UNITY_6000_7_OR_NEWER` if you support both |

Physics names: the 6.3 Rigidbody reference lists `linearVelocity`, `linearDamping` and `maxLinearVelocity`. In Unity's C# reference source, `velocity` and `drag` carry `[Obsolete]` attributes that point to `linearVelocity` and `linearDamping`. Code that uses them was written for an older editor.

## Engine behaviour

- **Null checks.** Unity overrides `==` and `!=` on `UnityEngine.Object`, so a destroyed object compares equal to `null` while it is not truly null. `?.` and `??` bypass that override; Unity's reference says they are not supported with Unity objects. Write `if (target != null)`.
- **Destroy is deferred.** `Destroy` marks the object; destruction happens after the current Update loop and before rendering. Code later in the same frame still sees it.
- **What serializes.** Unity serializes fields, not properties, and skips `static`, `const` and `readonly` fields. A custom class needs `[Serializable]`. It does not serialize multidimensional arrays, jagged arrays or a collection nested directly in another, in any 6.x version. Up to 6.5 it does not serialize dictionaries either; from 6.6 it does, with `[SerializeField]`. `JsonUtility` follows the same rules: fields only, and no primitives or arrays passed at the top level. The 6.3 page rules out `Dictionary<>`; the 6.7 page no longer says so, and this skill has not tested it.
- **Enter Play mode.** 6.3 reloads the domain and the scene by default. 6.6 and 6.7 reload only the scene, so static fields and handlers on static events survive from one run to the next. Unity advises leaving it that way, because CoreCLR has no domain reload. Reset statics yourself: 6.7 has the `[OnEnteringPlayMode]` and `[OnExitingPlayMode]` attributes for static methods. A Player build always starts clean, so this bug shows only in the Editor.
- **Coordinates.** Unity uses a left-handed coordinate system, and `Vector3.forward` is (0, 0, 1). Check the axes of every imported model; `game-blender` covers the export side.
- **Editor code.** Code that uses `UnityEditor` goes in an `Editor` folder or an editor-only assembly. It is not in Player builds.

## Input

The legacy Input Manager is deprecated and will be removed in a future version. The Input System package is the replacement (assets-and-input.md). It is a core package from 6.7, where its version matches the Editor: read `com.unity.inputsystem@6.7` for 6.7, and `@1.20` for 6.3 and 6.6.
