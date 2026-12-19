// Actors (NPC, creature) of a scene: the one place that turns an asset's points, boxes and actions into what Studio
// draws and what the Unity package says.
import { playback, type PixelAsset } from './pixel/model.ts';
import type { ActionClip, ActorAction } from './types.ts';
import type { ActorRole } from './production.ts';

/** Column after facing left: frames are drawn facing right and mirror around the pivot column. `w` is the width of a box whose left column is `x`. */
export const mirrorX = (pivotX: number, x: number, w = 1): number => 2 * pivotX - x - (w - 1);

export function pivotPixel(asset: PixelAsset): { x: number; y: number } {
  const pivot = asset.metadata.pivot ?? { x: .5, y: .5 };
  return { x: Math.round(pivot.x * asset.w), y: Math.round(pivot.y * asset.h) };
}

/** Distance of one pass of the action's clip, and per played frame when the body travels in steps. */
export function actionTravel(asset: PixelAsset, { tagId, travelPx = 0, steps }: ActionClip): { travelPx: number; stepPx?: number[] } {
  if (!steps) return { travelPx };
  const byFrame = new Map(steps.map(s => [s.frameId, s.px]));
  const stepPx = playback(asset, tagId).map(({ frame }) => byFrame.get(frame.id) ?? 0);
  return { travelPx: stepPx.reduce((sum, px) => sum + px, 0), stepPx };
}

/** The tag a placement shows. An actor without its own tag plays its resting action, as it will in the game. */
export function shownTag(asset: PixelAsset, { role, tagId }: { role?: ActorRole; tagId: string | null }): string | null {
  const action = role && startAction(asset, role, tagId);
  return asset.metadata.actions?.find(a => a.action === action)?.tagId ?? tagId;
}

/** The action an actor starts with: the one its placement's tag plays, else the resting action of its role. */
export function startAction(asset: PixelAsset, role: ActorRole, tagId: string | null): ActorAction | undefined {
  const actions = asset.metadata.actions ?? [], rest = role === 'npc' ? 'idle' : 'move';
  return (actions.find(a => a.tagId === tagId) ?? actions.find(a => a.action === rest) ?? actions[0])?.action;
}
