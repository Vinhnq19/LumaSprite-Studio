import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { retarget, type Motion, type Profile } from '../src/rig/retarget-motion.ts';

const read = (path: string) => JSON.parse(readFileSync(new URL('../assets/'+path+'.json',import.meta.url),'utf8'));
const knight: Profile = read('characters/balanced-knight/profile');
const ranger: Profile = read('characters/forest-ranger/profile');
const motion = (key: string): Motion => read('animation-library/'+key);

test('all approved clips retain registration, 78 keys and individual schedules',()=>{
  let count=0;
  for (const clip of read('characters/balanced-knight/manifest').clips) {
    const m=motion(clip), copy=structuredClone(m);
    const out=retarget(m,knight,knight);
    assert.deepEqual(m,copy);
    assert.deepEqual(out.frames.map(f=>f.joints),m.frames.map(f=>f.joints));
    assert.deepEqual(out.frames.map(f=>f.ms),m.frames.map(f=>f.ms));
    assert.deepEqual(out.pivot,m.pivot);
    count+=out.count;
  }
  assert.equal(count,78);
});
test('run plants only the support ankle and preserves two flight pairs',()=>{
  const run=retarget(motion('Run'),knight,ranger);
  assert.deepEqual(run.frames.map(f=>f.contacts.join('')),['N','','','F','F','','','N']);
  for(const {joints,contacts} of run.frames) for(const s of ['N','F'])
    assert.equal(joints['foot'+s][1]===55,contacts.includes(s));
});
test('idle starts at target rest and both anchors stay put during recoil',()=>{
  for(const name of ['Idle','Hurt']) {
    const out=retarget(motion(name),knight,ranger);
    if(name==='Idle')assert.deepEqual(out.frames[0].joints,ranger.joints);
    for(const f of out.frames) for(const k of ['footN','footF'])assert.deepEqual(f.joints[k],ranger.joints[k]);
  }
});
test('jump world track never displaces local joints',()=>{
  const m=motion('Jump'),out=retarget(m,knight,ranger);
  m.frames.forEach(f=>f.dy=0);
  assert.deepEqual(out.frames.map(f=>f.joints),retarget(m,knight,ranger).frames.map(f=>f.joints));
  assert.equal(out.frames[6].dy,-15);
});
for (const [label,change,pattern] of [
  ['zero height',(_,p)=>p.height=0,/height/],
  ['NaN',m=>m.frames[0].joints.neck[0]=NaN,/Run frame 1 neck/],
  ['missing wrist',m=>delete m.frames[1].joints.handF,/Run frame 2 handF/],
  ['outside',m=>m.frames[2].joints.head[0]=64,/Run frame 3 head/],
  ['duration',m=>Reflect.deleteProperty(m.frames[2],'ms'),/Run frame 3 index/],
  ['wrong order',m=>m.frames.reverse(),/Run frame 1/],
  ['invalid support',m=>m.frames[0].contacts=['near'],/contacts/],
  ['missing frame',m=>m.frames.pop(),/incompatible/],
] as [string,(m: Motion,p: Profile)=>void,RegExp][]) {
  test('reject '+label,()=>{const m=motion('Run'),p=structuredClone(ranger);change(m,p);
    assert.throws(()=>retarget(m,knight,p),pattern);
  });
}
