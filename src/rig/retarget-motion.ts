import { solveTwoBoneIK } from './ik.ts';

export type Point = [number, number];
export type Pose = Record<string, Point>;
export interface Profile {
  id: string;
  height: number;
  pivot: Point;
  canvas: Point;
  facing: 'right' | 'left';
  joints: Pose;
}
interface Key {
  index: number;
  ms: number;
  dy: number;
  contacts: string[];
  joints: Pose;
}
export interface Motion {
  version: number;
  name: string;
  source: string;
  pivot: Point;
  canvas: Point;
  duration: number;
  count: number;
  lockFeet: boolean;
  frames: Key[];
}
const edges = [
  ['hip','neck'], ['neck','head'],
  ...['N','F'].flatMap(s => [
    ['neck','elbow'+s], ['elbow'+s,'hand'+s],
    ['hip','knee'+s], ['knee'+s,'foot'+s],
  ]),
];
const names = ['hip', ...edges.map(e => e[1])];
const dist = (a: Point, b: Point) => Math.hypot(a[0]-b[0], a[1]-b[1]);
const vec = ([x,y]: Point) => ({x,y});
const snap = (p: Point): Point => [Math.round(p[0]), Math.round(p[1])];

function requirePoint(p: Point, label: string, size?: Point) {
  if (!Array.isArray(p) || p.length !== 2 || p.some((v,i) =>
    !Number.isFinite(v) || (size && (v < 0 || v >= size[i])))) throw Error(label + ' invalid or outside canvas');
}

function checkProfile(p: Profile, where: string) {
  requirePoint(p.canvas,where+' canvas');
  if (!p.canvas.every(n => Number.isInteger(n) && n > 0) ||
      !Number.isFinite(p.height) || p.height <= 0 || p.height > p.canvas[1]) throw Error(where+' height/canvas');
  requirePoint(p.pivot,where+' pivot',p.canvas);
  for (const k of names) requirePoint(p.joints?.[k],where+' '+k,p.canvas);
  for (const [a,b] of edges) if (!dist(p.joints[a],p.joints[b])) throw Error(where+' zero length '+b);
}

/** Transfer differences from the rest pose in parent-local coordinates.
 * dy stays in the world track. Costume and effects belong to the source artist. */
export function retarget(clip: Motion, from: Profile, to: Profile): Motion {
  const name = clip.name;
  checkProfile(from,name+' source');
  checkProfile(to,name+' target');
  if (clip.version !== 1 || clip.source !== from.id || from.facing !== to.facing ||
      !['left','right'].includes(from.facing) || typeof clip.lockFeet !== 'boolean' ||
      !Array.isArray(clip.frames) || !clip.frames.length || clip.frames.length !== clip.count)
    throw Error(name+' incompatible motion');
  requirePoint(clip.canvas,name+' canvas');
  if (!clip.canvas.every(n=>Number.isInteger(n) && n>0)) throw Error(name+' canvas');
  requirePoint(clip.pivot,name+' pivot',clip.canvas);
  const base = from.joints, rest = to.joints, ratio = to.height/from.height;
  const same = names.every(k => !dist(base[k],rest[k])) && ratio===1 &&
    !dist(from.pivot,to.pivot) && !dist(from.canvas,to.canvas);
  const canvas = same ? clip.canvas : to.canvas;
  const pivot = same ? clip.pivot : to.pivot;
  const frames = clip.frames.map((key,i) => {
    const at = name+' frame '+(i+1);
    if (key.index !== i || !Number.isInteger(key.ms) || key.ms <= 0 || !Number.isFinite(key.dy))
      throw Error(at+' index/ms/dy');
    if (!Array.isArray(key.contacts) || new Set(key.contacts).size!==key.contacts.length ||
        key.contacts.some(s => s!=='N' && s!=='F') || (clip.lockFeet && key.contacts.length!==2))
      throw Error(at+' contacts');
    const src = key.joints;
    for (const k of names) requirePoint(src?.[k],at+' '+k,clip.canvas);
    const pose: Pose = {};
    function transfer(k: string, parent?: string): Point {
      const scale = parent ? dist(rest[k],rest[parent])/dist(base[k],base[parent]) : ratio;
      const origin = parent ? pose[parent] : pivot;
      const offset = parent ? src[parent] : clip.pivot;
      const a = parent ? base[parent] : from.pivot;
      const b = parent ? rest[parent] : to.pivot;
      const axis = (t: number) => origin[t]+rest[k][t]-b[t]+
        scale*((src[k][t]-offset[t])-(base[k][t]-a[t]));
      return [axis(0),axis(1)];
    }
    pose.hip = transfer('hip');
    for (const [parent,k] of edges) pose[k] = transfer(k,parent);
    if (!same) for (const side of ['N','F']) {
      const foot = 'foot'+side, knee = 'knee'+side;
      const contact = key.contacts.includes(side);
      const lift = (base[foot][1]-src[foot][1])*ratio;
      if (contact) {
        const planted: Point = [clip.lockFeet ? rest[foot][0] :
          pivot[0]+(src[foot][0]-clip.pivot[0])*ratio, rest[foot][1]];
        if (dist(planted,pose[foot]) > .5) {
          const h=pose.hip, k=pose[knee];
          const cross = (planted[0]-h[0])*(k[1]-h[1])-(planted[1]-h[1])*(k[0]-h[0]);
          const ik=solveTwoBoneIK(vec(h),vec(planted),dist(rest.hip,rest[knee]),
            dist(rest[knee],rest[foot]),cross>0?1:-1);
          pose[knee]=[ik.joint.x,ik.joint.y];
        }
        pose[foot]=planted;
      } else if (lift > 0) {
        pose[foot][1]=rest[foot][1]-Math.max(1,Math.round(lift));
      }
    }
    for (const k of names) {
      pose[k] = same ? [...src[k]] : snap(pose[k]);
      requirePoint(pose[k],at+' '+k,canvas);
    }
    return {index:i,ms:key.ms,dy:Math.round(key.dy*ratio),contacts:[...key.contacts],joints:pose};
  });
  if (frames.reduce((n,k)=>n+k.ms,0)!==clip.duration) throw Error(name+' duration');
  return { ...clip, source:to.id, canvas, pivot, frames };
}
