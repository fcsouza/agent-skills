// A flat sprite that takes URP 3D light and casts a shadow. NOT RUN: written
// from the Unity manual for Unity 6.7 LTS (6.3 LTS projects stay on 6.3).
// Compile and check it in your Editor.
//
// Contract
// - Put it on an empty object. The object's position is the foot contact point.
// - pivot and frame rectangles are atlas pixels, origin top left, as in
//   anim-types.ts.
// - The material is a URP Lit material, shared by all actors of one atlas:
//   Base Map and Normal Map set, Alpha Clipping on (threshold 0.5), Render Face
//   Both, Smoothness 0. Import the normal atlas as Texture Type "Normal map".
// - The project uses the Universal Renderer (3D), not the 2D Renderer: a
//   Sprite Renderer in the 2D Renderer takes no 3D light.
using UnityEngine;
using UnityEngine.Rendering;

[RequireComponent(typeof(MeshFilter), typeof(MeshRenderer))]
public class Billboard : MonoBehaviour
{
    [SerializeField] Material material;
    [SerializeField] Vector2Int frameSize = new Vector2Int(96, 128);
    [SerializeField] Vector2 pivot = new Vector2(48, 127);
    [SerializeField] float unitsPerPixel = 1f / 64f;
    [Tooltip("Downward camera angle in degrees. The plane is stretched so the art keeps its height on screen.")]
    [SerializeField] float cameraPitch;

    Mesh mesh;
    Vector3 size = Vector3.one;

    void Awake()
    {
        float left = -pivot.x * unitsPerPixel;
        float right = (frameSize.x - pivot.x) * unitsPerPixel;
        float bottom = (pivot.y - frameSize.y) * unitsPerPixel;
        float top = pivot.y * unitsPerPixel;
        mesh = new Mesh { name = "billboard" };
        mesh.vertices = new[] { new Vector3(left, bottom), new Vector3(right, bottom), new Vector3(left, top), new Vector3(right, top) };
        mesh.uv = new[] { Vector2.zero, Vector2.right, Vector2.up, Vector2.one };
        mesh.triangles = new[] { 0, 2, 1, 2, 3, 1 };
        mesh.RecalculateNormals();
        mesh.RecalculateTangents();
        GetComponent<MeshFilter>().sharedMesh = mesh;

        var meshRenderer = GetComponent<MeshRenderer>();
        meshRenderer.sharedMaterial = material;
        meshRenderer.shadowCastingMode = ShadowCastingMode.TwoSided;
        meshRenderer.receiveShadows = true;
        size = new Vector3(1f, 1f / Mathf.Cos(cameraPitch * Mathf.Deg2Rad), 1f);
        transform.localScale = size;
        SetFrame(0, 0);
    }

    /// Frame by its top left corner in the atlas. Mirroring flips the object, so
    /// the pivot and the normal map follow.
    public void SetFrame(int x, int y, bool mirrored = false)
    {
        Texture atlas = material.mainTexture;
        float u0 = (float)x / atlas.width;
        float u1 = (float)(x + frameSize.x) / atlas.width;
        float v1 = 1f - (float)y / atlas.height;
        float v0 = 1f - (float)(y + frameSize.y) / atlas.height;
        mesh.uv = new[] { new Vector2(u0, v0), new Vector2(u1, v0), new Vector2(u0, v1), new Vector2(u1, v1) };
        transform.localScale = new Vector3(mirrored ? -size.x : size.x, size.y, size.z);
    }

    // After the camera has moved: turn about the vertical axis only.
    void LateUpdate()
    {
        Camera view = Camera.main;
        if (view == null) return;
        Vector3 forward = view.transform.forward;
        forward.y = 0f;
        if (forward.sqrMagnitude > 0.0001f) transform.rotation = Quaternion.LookRotation(forward);
    }

    void OnDestroy() => Destroy(mesh);
}
