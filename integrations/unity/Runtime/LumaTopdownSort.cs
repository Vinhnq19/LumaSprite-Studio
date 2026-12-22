using UnityEngine;

/// <summary>Draws things lower on the screen in front of things higher up (T24). Everything that takes part has the sorting order
/// <see cref="Order"/> and lies a little nearer to the camera the lower its foot is. The camera keeps its default sorting.</summary>
[DisallowMultipleComponent]
public sealed class LumaTopdownSort : MonoBehaviour
{
    /// <summary>Over the ground layers and flat props (6 and up), under the overhead layers (100 and up).</summary>
    public const int Order = 10;

    public static float Depth(float footY) => footY * 0.01f;

    void OnEnable() => Place();

    void LateUpdate()
    {
        if (transform.hasChanged) Place();
    }

    void Place()
    {
        var p = transform.position;
        transform.position = new Vector3(p.x, p.y, Depth(p.y));
        transform.hasChanged = false;
    }
}
