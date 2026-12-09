using UnityEngine;

public sealed class LumaPlatformerBehaviour : MonoBehaviour
{
    public string ResourcePrefix = "LumaPlatformer";
    public LumaPlatformerWorld World { get; private set; }

    void Start()
    {
        if (World == null) World = new LumaPlatformerWorld(ResourcePrefix, gameObject.scene);
    }

    void Update()
    {
        if (World == null) return;
        float dir = (Input.GetKey(KeyCode.D) || Input.GetKey(KeyCode.RightArrow) ? 1f : 0f)
                  - (Input.GetKey(KeyCode.A) || Input.GetKey(KeyCode.LeftArrow) ? 1f : 0f);
        if (Mathf.Abs(dir) > 0.01f) World.MoveHorizontal(dir, Time.deltaTime);
        if (Input.GetKeyDown(KeyCode.Space) || Input.GetKeyDown(KeyCode.W) || Input.GetKeyDown(KeyCode.UpArrow))
            World.Jump();
        if (Input.GetKeyDown(KeyCode.LeftShift) || Input.GetKeyDown(KeyCode.K))
            World.TriggerDash();
        if (Input.GetKeyDown(KeyCode.J))
            World.TriggerAttack();
        World.Tick(Time.deltaTime);
    }

    void OnDestroy()
    {
        World?.Release();
    }
}
