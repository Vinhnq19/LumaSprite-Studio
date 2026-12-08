using System;
using UnityEngine;

public sealed class LumaCourtyardBehaviour : MonoBehaviour
{
    public string ResourcePrefix = "LumaCourtyard";
    public LumaCourtyardWorld World { get; private set; }
    float moveBudgetPx;

    void Start()
    {
        if (World == null) World = new LumaCourtyardWorld(ResourcePrefix, gameObject.scene);
    }

    public int StepInput(int dx, int dy, bool slashPressed, float deltaSec)
    {
        if (World == null) return 0;
        if (slashPressed) World.TriggerSlash();
        if ((dx != 0 || dy != 0) && !World.IsSlashing)
        {
            moveBudgetPx += Math.Max(0f, deltaSec) * 64f;
            int step = Mathf.FloorToInt(moveBudgetPx);
            if (step >= 1)
            {
                moveBudgetPx -= step;
                World.MoveKnight(new Vector2Int(dx * step, dy * step));
            }
        }
        else if (dx == 0 && dy == 0)
        {
            moveBudgetPx = 0f;
        }
        return World.Tick(deltaSec);
    }

    void Update()
    {
        if (World == null) return;
        int dx = (Input.GetKey(KeyCode.D) || Input.GetKey(KeyCode.RightArrow) ? 1 : 0)
               - (Input.GetKey(KeyCode.A) || Input.GetKey(KeyCode.LeftArrow) ? 1 : 0);
        int dy = (Input.GetKey(KeyCode.S) || Input.GetKey(KeyCode.DownArrow) ? 1 : 0)
               - (Input.GetKey(KeyCode.W) || Input.GetKey(KeyCode.UpArrow) ? 1 : 0);
        StepInput(dx, dy, Input.GetKeyDown(KeyCode.Space) || Input.GetKeyDown(KeyCode.J), Time.deltaTime);
    }

    void OnDestroy()
    {
        World?.Release();
    }
}
