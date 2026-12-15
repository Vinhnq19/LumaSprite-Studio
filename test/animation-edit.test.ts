import test from 'node:test';
import assert from 'node:assert/strict';
import {draftFor,replay,type Source,type Edit} from '../src/workbench/animation-edit.ts';

const ink=0x13122bff;
const source:Source={id:'Test/Idle',hash:'one',palette:[ink],pixels:[[0,ink,0,0,ink,0,0,ink,0],[0,ink,0,0,ink,0,0,ink,0]],
  motion:{version:1,name:'Idle',duration:200,count:2,pivot:[1,2],canvas:[3,3],source:'test',lockFeet:true,
    frames:[0,1].map(index=>({index,ms:100,dy:0,contacts:['N','F'],joints:{handN:[1,1],footN:[1,2]}}))}};
const run=(...e:Edit[])=>replay(source,draftFor(source,e));
const joint:Edit={frame:2,op:'joint',name:'handN',x:2,y:1};
test('joint alone only changes its own key',()=>{
  const r=run(joint);
  assert.deepEqual(r.pixels,source.pixels);
  assert.deepEqual(r.motion.frames[1].joints.handN,[2,1]);
  assert.deepEqual(source.motion.frames[1].joints.handN,[1,1]);
});
test('joint plus region uses native pixels and keeps source intact',()=>{
  const r=run({...joint,region:[1,1,1,1]});
  assert.equal(r.pixels[1][5],ink);
  assert.equal(source.pixels[1][5],0);
  assert.deepEqual(r.pixels[0],source.pixels[0]);
});
test('reject region outside, wrong selection, unknown joint or planted foot lift',()=>{
  assert.throws(()=>run({...joint,region:[1,0,2,2]}));
  assert.throws(()=>run({...joint,region:[0,0,0,1]}));
  assert.throws(()=>run({...joint,name:'constructor'}));
  assert.throws(()=>run({...joint,name:'footN'}));
});
test('JSON round trip preserves order, palette, timing and 1-based frame addressing',()=>{
  const draft=draftFor(source,[{frame:1,op:'time',ms:140},{frame:1,op:'paint',points:[[0,0]],color:ink},
    {frame:2,op:'paint',points:[[1,1]],color:0}]);
  const result=replay(source,JSON.parse(JSON.stringify(draft)));
  assert.deepEqual(result,replay(source,draft));
  assert.equal(result.motion.duration,240);
  assert.equal(result.pixels[0][0],ink);
  assert.equal(result.pixels[1][4],0);
  assert.equal(source.pixels[1][4],ink);
});
test('invalid operations fail without partially writing',()=>{
  const before=structuredClone(source);
  for(const edit of [{...joint,frame:0},{...joint,x:3},{...joint,x:NaN},
    {frame:1,op:'paint',points:[[1,1],[3,1]],color:0},{frame:1,op:'paint',points:[[1,1]],color:123},
    {frame:1,op:'time',ms:97},{frame:1,op:'time',ms:0},{frame:1,op:'replace'}]){
    assert.throws(()=>run(joint,edit as Edit));
  }
  assert.deepEqual(source,before);
});
test('reject stale hashes, wrong clip or travel retiming',()=>{
  const d=draftFor(source,[{frame:1,op:'time',ms:110}]);
  assert.throws(()=>replay(source,{...d,hash:'stale'}));
  assert.throws(()=>replay(source,{...d,id:'Other/Run'}));
  assert.throws(()=>replay({...source,motion:{...source.motion,travel:[]}},d));
});
