export interface PropRect { x:number; y:number; w:number; h:number }
export interface PropState {
  tagId: string;
  interaction?: PropRect;
  collision?: PropRect | null;
  trigger?: 'press' | 'end';
  next?: string;
}
export interface AssetMetadata {
  states?: PropState[];
  pivot?: { x: number; y: number };
  hitbox?: { x: number; y: number; w: number; h: number };
  events?: { frame: number; name: string }[];
}
