export interface PropRect { x:number; y:number; w:number; h:number }
export interface PropState {
  tagId: string;
  interaction?: PropRect;
  collision?: PropRect | null;
  trigger?: 'press' | 'end';
  next?: string;
}
/** Per-frame data is keyed by frame ID, so reordering frames needs no renumbering. All numbers are whole canvas pixels. */
export interface FramePoint {
  frameId: string; name: string; x: number; y: number;
  /** An accessory at this point is drawn in front of the body; otherwise behind it. */
  front?: boolean;
  /** The point (a foot) touches the ground in this frame. */
  contact?: boolean;
}
export interface FrameBox extends PropRect { frameId: string; kind: 'hurt' | 'hit' }
export const actorActions = ['idle', 'walk', 'talk', 'move', 'react', 'defeat'] as const;
export type ActorAction = typeof actorActions[number];
export interface ActionClip {
  action: ActorAction; tagId: string;
  /** Distance of one pass at an even speed. Use `steps` instead when the body only travels in some frames (a hop). */
  travelPx?: number;
  steps?: { frameId: string; px: number }[];
}
export interface AssetMetadata {
  states?: PropState[];
  pivot?: { x: number; y: number };
  hitbox?: { x: number; y: number; w: number; h: number };
  events?: { frame: number; name: string }[];
  points?: FramePoint[];
  boxes?: FrameBox[];
  actions?: ActionClip[];
}
