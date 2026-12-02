export interface Vec2 {
  x: number;
  y: number;
}

export interface TwoBoneIKResult {
  root: Vec2;
  joint: Vec2;
  end: Vec2;
  upperAngleDeg: number;
  lowerAngleDeg: number;
  clamped: boolean;
}

export interface WalkFootTargetParams {
  phase: number;
  hipX: number;
  groundY: number;
  stridePx: number;
  liftPx: number;
  dirSign: 1 | -1;
}

export interface WalkFootTargetResult {
  x: number;
  y: number;
  inStance: boolean;
}

export interface ProceduralOverlayParams {
  cycle: 'idle' | 'walk';
  frameIndex: number;
  frameCount: number;
}

export interface ProceduralOverlayResult {
  bobY: number;
  torsoLeanDeg: number;
  counterSwingPhase: number;
  secondaryLagX: number;
  secondaryLagY: number;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function wrapUnit(phase: number): number {
  const m = phase % 1;
  return m < 0 ? m + 1 : m;
}

/**
 * Analytic 2-Bone IK solver using the Law of Cosines in screen coordinates (+X right, +Y down).
 */
export function solveTwoBoneIK(
  root: Vec2,
  target: Vec2,
  l1: number,
  l2: number,
  bendDir: 1 | -1 = 1,
): TwoBoneIKResult {
  if (l1 <= 0 || l2 <= 0) {
    throw new RangeError('Độ dài xương IK phải dương.');
  }

  const dx = target.x - root.x;
  const dy = target.y - root.y;
  const rawDist = Math.hypot(dx, dy);
  const minDist = Math.abs(l1 - l2) + 1e-4;
  const maxDist = l1 + l2 - 1e-4;
  const clamped = rawDist < minDist || rawDist > maxDist;
  const dist = clamp(rawDist, minDist, maxDist);

  const baseAngle = rawDist > 1e-6 ? Math.atan2(dy, dx) : Math.PI / 2;
  const cosShoulder = clamp((l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist), -1, 1);
  const offsetAngle = Math.acos(cosShoulder) * bendDir;
  const upperAngle = baseAngle + offsetAngle;

  const joint: Vec2 = {
    x: root.x + Math.cos(upperAngle) * l1,
    y: root.y + Math.sin(upperAngle) * l1,
  };

  const clampedTarget: Vec2 = {
    x: root.x + Math.cos(baseAngle) * dist,
    y: root.y + Math.sin(baseAngle) * dist,
  };
  const lowerAngle = Math.atan2(clampedTarget.y - joint.y, clampedTarget.x - joint.x);
  const end: Vec2 = {
    x: joint.x + Math.cos(lowerAngle) * l2,
    y: joint.y + Math.sin(lowerAngle) * l2,
  };

  return {
    root: { ...root },
    joint,
    end,
    upperAngleDeg: (upperAngle * 180) / Math.PI,
    lowerAngleDeg: (lowerAngle * 180) / Math.PI,
    clamped,
  };
}

/**
 * Walk cycle foot target with strict Stance Lock (zero vertical foot-slip during stance phase).
 */
export function computeWalkFootTarget(params: WalkFootTargetParams): WalkFootTargetResult {
  const phase = wrapUnit(params.phase);
  const halfStride = params.stridePx * 0.5;

  if (phase < 0.5) {
    // Stance phase: foot planted strictly on groundY while sliding cleanly back across stride.
    const t = phase / 0.5;
    const xOffset = (0.5 - t) * 2 * halfStride * params.dirSign;
    return {
      x: params.hipX + xOffset,
      y: params.groundY,
      inStance: true,
    };
  }

  // Swing phase: lifted smoothly along a sinusoidal step arc back to front strike point.
  const t = (phase - 0.5) / 0.5;
  const easedForward = (1 - Math.cos(t * Math.PI)) * 0.5;
  const xOffset = (-0.5 + easedForward) * 2 * halfStride * params.dirSign;
  const lift = Math.round(Math.sin(t * Math.PI) * params.liftPx);
  return {
    x: params.hipX + xOffset,
    y: params.groundY - lift,
    inStance: false,
  };
}

/**
 * Evaluates procedural bob, lean, counter-swing, and 1-frame-lagged secondary follow-through.
 */
export function evaluateProceduralOverlay(params: ProceduralOverlayParams): ProceduralOverlayResult {
  const count = Math.max(1, Math.round(params.frameCount));
  const idx = ((Math.round(params.frameIndex) % count) + count) % count;
  const prevIdx = (idx - 1 + count) % count;

  if (params.cycle === 'idle') {
    const phase = idx / count;
    const prevPhase = prevIdx / count;
    const breath = Math.sin(phase * Math.PI * 2);
    const prevBreath = Math.sin(prevPhase * Math.PI * 2);
    return {
      bobY: breath > 0.55 ? 1 : 0,
      torsoLeanDeg: Math.round(breath * 2),
      counterSwingPhase: phase,
      secondaryLagX: prevBreath > 0.4 ? 1 : 0,
      secondaryLagY: prevBreath > 0.55 ? 1 : 0,
    };
  }

  const phase = idx / count;
  const prevPhase = prevIdx / count;
  // Walk bob occurs twice per stride cycle (double-frequency bounce at passing positions).
  const bobWave = Math.sin(phase * Math.PI * 4 - Math.PI / 2);
  const prevBobWave = Math.sin(prevPhase * Math.PI * 4 - Math.PI / 2);
  const swingWave = Math.sin(phase * Math.PI * 2);
  const prevSwingWave = Math.sin(prevPhase * Math.PI * 2);

  return {
    bobY: bobWave > 0.15 ? -1 : 0,
    torsoLeanDeg: 3 + Math.round(Math.cos(phase * Math.PI * 4) * 2),
    counterSwingPhase: wrapUnit(phase + 0.5),
    secondaryLagX: prevSwingWave >= 0.45 ? 1 : prevSwingWave <= -0.45 ? -1 : 0,
    secondaryLagY: prevBobWave > 0.15 ? 1 : 0,
  };
}
