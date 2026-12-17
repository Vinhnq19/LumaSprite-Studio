using System;
using System.IO;
using System.Linq;
using LumaMeasure;
using NUnit.Framework;
using UnityEngine;
using static LumaMeasure.MeasureButtons;

public sealed class HouseTests
{
    MarshBoot boot;
    LumaStateProp[] props;

    [SetUp]
    public void Setup()
    {
        if (!File.Exists(Path.Combine(Environment.GetEnvironmentVariable("LUMA_MARSH_IN") ?? "", "house-5.zip")))
            Assert.Ignore("Run run-marsh.ps1 -House");
        var go = new GameObject("House test");
        go.SetActive(false);
        boot = go.AddComponent<MarshBoot>();
        boot.ManualStep = boot.House = true;
        go.SetActive(true);
        props = boot.Map.GetComponentsInChildren<LumaStateProp>();
    }

    [TearDown]
    public void Cleanup() { if (boot) UnityEngine.Object.DestroyImmediate(boot.gameObject); }

    [Test]
    public void InteractionAndFrames()
    {
        var door = props.Single(p=>p.name=="door");
        var chest = props.Single(p=>p.name=="chest");
        var lamp = props.Single(p=>p.name=="lamp");
        Assert.AreEqual("reeds",props.Single(p=>p.name=="bush-2").Current);
        Assert.AreEqual("on",lamp.Current);
        var sprite=lamp.GetComponent<SpriteRenderer>();
        var first=sprite.sprite;
        lamp.Advance(140);
        Assert.AreNotSame(first,sprite.sprite);
        lamp.Advance(280);
        Assert.AreSame(first,sprite.sprite);
        lamp.Press(); Assert.AreEqual("off",lamp.Current);
        lamp.Press(); Assert.AreEqual("on",lamp.Current);
        Assert.IsFalse(door.GetComponent<BoxCollider2D>().enabled);
        Assert.IsTrue(props.Single(p=>p.name=="barrel").GetComponent<BoxCollider2D>().enabled);
        Assert.AreEqual(door,LumaStateProp.Nearest(props,new Vector2(145,49)/32));
        Assert.AreEqual(chest,LumaStateProp.Nearest(props,new Vector2(143,49)/32));
        Assert.IsFalse(door.Contains(new Vector2(139,49)/32));
        Assert.IsTrue(door.Contains(new Vector2(140,49)/32));
        Assert.IsFalse(door.Contains(new Vector2(180,49)/32));
        int events=0;
        door.Changed += _=>events++;
        for(int i=0;i<100;i++)
        {
            door.Press();door.Press();Assert.AreEqual("opening",door.Current);
            door.Advance(140);Assert.AreEqual("open",door.Current);
            door.Press();door.Advance(140);Assert.AreEqual("closed",door.Current);
            chest.SetState("closed");chest.Press();chest.Press();Assert.AreEqual("opening",chest.Current);
            chest.Advance(140);Assert.AreEqual("full",chest.Current);
            chest.Press();Assert.AreEqual("empty",chest.Current);
        }
        Assert.AreEqual(400,events);
        var solid = props.Single(p=>p.name=="barrel").GetComponent<BoxCollider2D>();
        Assert.AreEqual(24f/32,solid.size.x);
        Assert.AreEqual(2f/32,solid.size.y);
        var open = door.states.Single(s=>s.name=="open");
        open.collision = new Rect(-0.25f,0,0.5f,1);
        door.SetState("open");
        Assert.IsTrue(door.GetComponent<BoxCollider2D>().enabled);
        door.SetState("closed");
        Assert.IsFalse(door.GetComponent<BoxCollider2D>().enabled);
        Assert.Less(door.GetComponent<SpriteRenderer>().sortingOrder,10);
        Assert.Greater(props.Single(p=>p.name=="bush").GetComponent<SpriteRenderer>().sortingOrder,10);
    }

    [TestCase("Ranger")]
    [TestCase("Knight")]
    public void CrossAndStress(string actor)
    {
        boot.View.Select(actor);
        var sim=boot.View.Sim;
        sim.StepUp=true;
        for(int i=0;i<500;i++)sim.Step(Right);
        Assert.Greater(sim.X,300,sim.Snapshot());
        double highest=0;
        for(int i=0;i<500;i++){sim.Step(Left); highest=Math.Max(highest,sim.Y);}
        Assert.Less(sim.X,20,sim.Snapshot());
        Assert.AreEqual(72,highest,0.01,"Barrel top");
        var keys=new[]{Left,Right,Left|Jump,Right|Jump,Down|Jump,Dash,Slide,Attack,None};
        for(int seed=0;seed<20;seed++){
            var random=new System.Random(seed);
            var held=None;
            sim.Reset();
            for(int i=0;i<6000;i++){
                if(random.Next(12)==0)held=keys[random.Next(keys.Length)];
                sim.Step(held);
                if(!(sim.X>=8 && sim.X<=312 && sim.Y>=32 && sim.Y<208 && boot.Terrain.Fits(sim.X,sim.Y,8,sim.ColliderHeight)))
                    Assert.Fail(seed+" "+i+" "+sim.Snapshot());
            }
        }
        sim.Reset();
        for(int i=0;i<120;i++)sim.Step(Right);
        var shot=boot.View.Capture();
        File.WriteAllBytes(Path.Combine(Environment.GetEnvironmentVariable("LUMA_MARSH_OUT"),actor+"-house.png"),shot.EncodeToPNG());
        UnityEngine.Object.DestroyImmediate(shot);
    }
}
