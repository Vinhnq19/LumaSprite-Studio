import {languageSwitch,setupLanguage} from '../i18n/language.ts';
import {draftFor,replay,type Edit,type Draft,type Source} from '../../src/workbench/animation-edit.ts';
import type {Point} from '../../src/rig/retarget-motion.ts';
import type {Rect} from '../../src/workbench/layer-shift.ts';
import type {PerFrame,TrackedEdit} from '../../src/workbench/agent-edit/contract.ts';
import {draftKeyOf} from '../../src/workbench/agent-edit/merge.ts';
import type {ClipRecord} from '../../src/node/bridge/store.ts';
import {initAgentPanel} from './agents.ts';
import {MAX_UNSENT_BYTES,buildHeldEdits,cleanEdit,formatHeldClash,mergeHeld,normalizeStoredGroups,parseUnsentBundle,planHeld,savedUids,serializeUnsentBundle,type HeldGroup,type HeldPlan} from './held.ts';

export type HighlightKind = 'clean' | 'conflict' | 'protected';

export interface PreviewOverlay {
  pixels?: number[][];
  motion?: Source['motion'];
  highlights?: Map<number, Map<number, HighlightKind>>;
  showOverlay?: boolean;
  showChanged?: boolean;
  showLocked?: boolean;
  showConflict?: boolean;
}

export interface ClipSyncHooks {
  project: string;
  save(clipId: string, expectedRevision: number, edits: TrackedEdit[]): Promise<ClipRecord>;
  undo(clipId: string, expectedRevision: number): Promise<ClipRecord>;
  redo(clipId: string, expectedRevision: number): Promise<ClipRecord>;
}

export type HostChangeKind = 'clip' | 'frame' | 'edits' | 'scope' | 'selection';

export interface EditorHost {
  getSource(): Source;
  getWork(): Source;
  getSourceById(clipId: string): Source | undefined;
  listClipIds(): string[];
  getFrameIndex(): number;
  getFrameNumber(): number;
  getEdits(): TrackedEdit[];
  getRevision(): number;
  getSelection(): Rect | undefined;
  getRememberedRegions(clipId?: string): PerFrame<Rect[]>;
  addRememberedRegion(frame: number, rect: Rect, clipId?: string): void;
  removeRememberedRegion(clipId: string, frame: number, idx: number): void;
  clearRememberedRegions(clipId: string): void;
  getLockedPixels(clipId?: string): PerFrame<number[]>;
  clearLockedPixels(clipId: string): void;
  addLockedPixels(clipId: string, frame: number, pixels: number[]): void;
  selectClip(clipId: string, frameNumber?: number): void;
  seekFrame(frameNumber: number): void;
  setPreview(state: PreviewOverlay | undefined): void;
  reload(clip: ClipRecord): void;
  setSyncHooks(hooks: ClipSyncHooks | undefined): void;
  setNotice(message: string, bad?: boolean): void;
  setBridgeReachable(reachable: boolean): void;
  /** While true the saved draft is not known yet, so nothing can be drawn. */
  setConnecting(on: boolean): void;
  onChange(listener: (kind: HostChangeKind) => void): () => void;
}

interface ClipStack {
  edits: TrackedEdit[];
  redo: Edit[];
  saved: string;
  revision: number;
  bridgeRedoCount: number;
}

const $=(id:string)=>document.getElementById(id)!;
const input=(id:string)=>$(id) as HTMLInputElement;
const select=(id:string)=>$(id) as HTMLSelectElement;
const canvas=(id:string)=>$(id) as HTMLCanvasElement;
const button=(id:string)=>$(id) as HTMLButtonElement;
const db:Record<string,Source>=JSON.parse($('sources').textContent!);
const actor=select('actor'),clip=select('clip'),joint=select('joint');
const board=canvas('board'),ctx=board.getContext('2d')!,strip=$('strip');
const history=new Map<string,ClipStack>();
const rememberedRegions=new Map<string,Map<number,Rect[]>>();
const lockedPixels=new Map<string,Map<number,Set<number>>>();
const changeListeners=new Set<(kind:HostChangeKind)=>void>();
const links=[['hip','neck'],['neck','head'],...['N','F'].flatMap(s=>[
  ['neck','elbow'+s],['elbow'+s,'hand'+s],['hip','knee'+s],['knee'+s,'foot'+s]])];
const labels:Record<string,string>={hip:'Hông',neck:'Cổ',head:'Đầu',elbow:'Khuỷu',hand:'Bàn tay',knee:'Gối',foot:'Mắt cá'};
let base:Source,work:Source,stack:ClipStack;
let index=0,tool='joint',zoom=6,w=64,h=64,playing=false,time=0,last=0,color=0;
let selection:Rect|undefined,down:Point|undefined,previous:Point|undefined;
let stroke=new Map<number,Point>();
let lockAdding=true;
let previewOverlay:PreviewOverlay|undefined;
let syncHooks:ClipSyncHooks|undefined;
let bridgeReachable=true;
let connecting=false;
/** Set while the page waits to go back to Studio. A stroke begun now would be lost with the page. */
let leaving=false;
const SETTLE_MS=10_000;
let syncChain:Promise<void>=Promise.resolve();
/** One failed step is reported and must not stop the ones after it. Strokes it could not save stay in the queue. */
function queueSync(step:()=>Promise<void>){syncChain=syncChain.then(step).catch(err=>msg(err instanceof Error?err.message:String(err),true))}

const notify=(kind:HostChangeKind)=>{for(const fn of changeListeners)fn(kind)};
const ensureHistory=(id:string):ClipStack=>{
  let st=history.get(id);
  if(!st){st={edits:[],redo:[],saved:'[]',revision:0,bridgeRedoCount:0};history.set(id,st)}
  return st;
};
const frame=()=>work.motion.frames[index];
const dirty=()=>!syncHooks&&JSON.stringify(stack.edits)!==stack.saved;
const hex=(n:number)=>'#'+(n>>>8).toString(16).padStart(6,'0');
const msg=(s:string,bad=false)=>{$('notice').textContent=s;$('notice').classList.toggle('bad',bad)};

function pixels(c:HTMLCanvasElement,p:number[]){
  c.width=w;c.height=h;
  const g=c.getContext('2d')!,image=g.createImageData(w,h);
  const bytes=new DataView(image.data.buffer);
  p.forEach((v,i)=>bytes.setUint32(4*i,v));
  g.putImageData(image,0,0);
}

function drawHatchCell(px:number,py:number,strokeStyle:string,fillStyle:string){
  ctx.save();
  ctx.fillStyle=fillStyle;
  ctx.fillRect(px,py,zoom,zoom);
  ctx.strokeStyle=strokeStyle;
  ctx.lineWidth=1;
  ctx.beginPath();
  ctx.moveTo(px,py+zoom);ctx.lineTo(px+zoom,py);
  if(zoom>=6){
    ctx.moveTo(px,py+zoom*0.5);ctx.lineTo(px+zoom*0.5,py);
    ctx.moveTo(px+zoom*0.5,py+zoom);ctx.lineTo(px+zoom,py+zoom*0.5);
  }
  ctx.stroke();
  ctx.restore();
}

function countRememberedForClip(clipId:string):number{
  const byFrame=rememberedRegions.get(clipId);
  if(!byFrame)return 0;
  let total=0;
  for(const list of byFrame.values())total+=list.length;
  return total;
}

function updateRegionUi(){
  button('remember-region').disabled=!selection;
  const total=base?countRememberedForClip(base.id):0;
  $('remember-count').textContent=total?`Đã nhớ ${total} vùng`:'';
}

function paint(preview=work){
  const f=preview.motion.frames[index],data=preview.pixels[index],ref=base.pixels[index];
  const shown=stroke.size?data.slice():data;
  for(const i of stroke.keys())shown[i]=tool==='erase'?0:color;
  pixels(canvas('native'),shown);pixels(canvas('original'),ref);

  const isDragPreview=preview!==work;
  const hasOverlay=!isDragPreview&&Boolean(previewOverlay?.pixels?.[index]);
  const overlayWrap=$('proposal-preview-wrap');
  if(hasOverlay&&previewOverlay?.pixels?.[index]){
    overlayWrap.hidden=false;
    pixels(canvas('proposal-1x'),previewOverlay.pixels[index]);
  }else{
    overlayWrap.hidden=true;
  }

  const bg=select('bg').value;
  ctx.fillStyle=bg;ctx.fillRect(0,0,w*zoom,h*zoom);
  ctx.imageSmoothingEnabled=false;
  if(base.context&&input('context').checked){
    // The asset as it was at handover, faint, so the layer is drawn in its place.
    const c=document.createElement('canvas');pixels(c,base.context[index]);
    ctx.globalAlpha=.35;ctx.drawImage(c,0,0,board.width,board.height);ctx.globalAlpha=1;
  }
  if(input('ghost').checked&&!playing){
    ctx.globalAlpha=.24;
    for(const n of [index-1,index+1])if(work.pixels[n]){
      const c=document.createElement('canvas');pixels(c,work.pixels[n]);ctx.drawImage(c,0,0,board.width,board.height);
    }
    ctx.globalAlpha=1;
  }

  if(hasOverlay&&previewOverlay?.showOverlay!==false){
    ctx.drawImage(canvas('proposal-1x'),0,0,board.width,board.height);
    if(stroke.size){
      for(const [idx,[sx,sy]] of stroke.entries()){
        const c=tool==='erase'?0:color;
        if(c===0){ctx.fillStyle=bg;ctx.fillRect(sx*zoom,sy*zoom,zoom,zoom)}
        else{ctx.fillStyle=hex(c);ctx.fillRect(sx*zoom,sy*zoom,zoom,zoom)}
        void idx;
      }
    }
  }else{
    ctx.drawImage(canvas('native'),0,0,board.width,board.height);
  }

  let count=0;
  shown.forEach((v,i)=>{
    if(v===ref[i])return;
    count++;
    if(input('diff').checked){ctx.fillStyle='#ff6b9799';ctx.fillRect(i%w*zoom,Math.floor(i/w)*zoom,zoom,zoom)}
  });
  const activeFrame=(!isDragPreview&&previewOverlay?.showOverlay!==false&&previewOverlay?.motion?.frames[index])||f;
  const outside=Object.values(activeFrame.joints).filter(([x,y])=>!shown[y*w+x]).length;
  $('delta').textContent=count+' px đổi · '+stack.edits.length+' lệnh · '+(base.origin?'layer '+base.origin.layerName:outside?outside+' mốc ngoài hình':'Khớp trong hình');
  if(base.origin?.tile)paintTiled(hasOverlay&&previewOverlay?.showOverlay!==false?previewOverlay!.pixels![index]:shown);

  if(!isDragPreview&&previewOverlay?.highlights){
    const frameHl=previewOverlay.highlights.get(index+1);
    if(frameHl){
      for(const [pxIdx,kind] of frameHl){
        const px=(pxIdx%w)*zoom,py=Math.floor(pxIdx/w)*zoom;
        if(kind==='clean'&&previewOverlay.showChanged!==false){
          ctx.fillStyle='rgba(94,242,200,0.34)';ctx.fillRect(px,py,zoom,zoom);
        }else if(kind==='conflict'&&previewOverlay.showConflict!==false){
          ctx.fillStyle='rgba(255,92,138,0.48)';ctx.fillRect(px,py,zoom,zoom);
          ctx.strokeStyle='#ff5c8a';ctx.lineWidth=1;ctx.strokeRect(px+.5,py+.5,zoom-1,zoom-1);
        }else if(kind==='protected'&&previewOverlay.showLocked!==false){
          drawHatchCell(px,py,'#ff9b54','rgba(255,155,84,0.22)');
        }
      }
    }
  }

  const frameLocks=lockedPixels.get(base.id)?.get(index+1);
  if(frameLocks&&frameLocks.size){
    for(const pxIdx of frameLocks){
      drawHatchCell((pxIdx%w)*zoom,Math.floor(pxIdx/w)*zoom,'#ffcf51','rgba(255,207,81,0.16)');
    }
  }

  if(input('grid').checked&&zoom>=4){
    ctx.fillStyle='#ffffff18';
    for(let i=0;i<w;i++)ctx.fillRect(i*zoom,0,1,h*zoom);
    for(let i=0;i<h;i++)ctx.fillRect(0,i*zoom,w*zoom,1);
  }
  const xy=(v:number)=>(v+.5)*zoom;
  if(input('rig').checked&&!base.origin){
    ctx.lineWidth=1.5;
    for(const [a,b] of links){
      const [x,y]=activeFrame.joints[a],[u,v]=activeFrame.joints[b];
      ctx.strokeStyle=b.endsWith('F')?'#ffc179':'#a1f3ec';
      ctx.beginPath();ctx.moveTo(xy(x),xy(y));ctx.lineTo(xy(u),xy(v));ctx.stroke();
    }
    for(const [name,[x,y]] of Object.entries(activeFrame.joints)){
      ctx.fillStyle=name===joint.value?'#ffcf51':'#ecfffc';ctx.strokeStyle='#102727';
      ctx.beginPath();ctx.arc(xy(x),xy(y),name===joint.value?5:3.5,0,Math.PI*2);ctx.fill();ctx.stroke();
    }
    ctx.fillStyle='#ffcd7799';ctx.fillRect(0,(work.motion.pivot[1]+1)*zoom,w*zoom,1);
  }

  const remembered=rememberedRegions.get(base.id)?.get(index+1);
  if(remembered?.length){
    ctx.save();
    ctx.strokeStyle='#6be3ff';ctx.lineWidth=1.5;ctx.setLineDash([3,2]);
    for(const [l,t,r,b] of remembered){
      ctx.strokeRect(l*zoom,t*zoom,(r-l+1)*zoom,(b-t+1)*zoom);
    }
    ctx.restore();
  }

  for(const i of base.origin?.outside??[]){ctx.fillStyle='#101419aa';ctx.fillRect(i%w*zoom,Math.floor(i/w)*zoom,zoom,zoom)}
  if(selection){
    const [l,t,r,b]=selection;
    ctx.strokeStyle='#ffc763';ctx.setLineDash([5,3]);ctx.strokeRect(l*zoom,t*zoom,(r-l+1)*zoom,(b-t+1)*zoom);ctx.setLineDash([]);
  }
  $('area').textContent=selection?selection.join(','):'';
  $('coord').textContent=activeFrame.joints[joint.value]?.join(' , ')??'';
  updateRegionUi();
}

/** Nine copies side by side show a broken repeat. The edge counts are a measurement, not a verdict. */
function paintTiled(shown:readonly number[]){
  const one=document.createElement('canvas');pixels(one,[...shown]);
  const c=canvas('tiled'),k=Math.max(1,Math.floor(216/(3*Math.max(w,h))));
  c.width=w*3*k;c.height=h*3*k;
  const g=c.getContext('2d')!;g.imageSmoothingEnabled=false;
  for(let i=0;i<9;i++)g.drawImage(one,i%3*w*k,Math.floor(i/3)*h*k,w*k,h*k);
  const ref=base.pixels[index],count=(on:(x:number,y:number)=>boolean)=>shown.reduce((n,v,i)=>n+(v!==ref[i]&&on(i%w,Math.floor(i/w))?1:0),0);
  $('edges').textContent=`Pixel đổi ở mép: trên ${count((_,y)=>y===0)} · phải ${count(x=>x===w-1)} · dưới ${count((_,y)=>y===h-1)} · trái ${count(x=>x===0)}`;
}

/** Clip and frame whose duration is being typed. A save that ends meanwhile must not wipe the number. */
let typing='';
const here=()=>base.id+'#'+index;
function refresh(){
  const f=frame();
  if(typing!==here()){typing='';input('ms').value=String(f.ms)}
  input('ms').disabled=button('timing').disabled=!!work.motion.travel;
  button('undo').disabled=!stack.edits.length;
  button('redo').disabled=syncHooks?!stack.bridgeRedoCount:!stack.redo.length;
  $('read').textContent='Khung '+(index+1)+' / '+work.motion.count+' · '+f.ms+' ms · Tổng '+work.motion.duration+' ms';
  $('state').textContent=syncHooks
    ?(connecting?'Đang nối với cầu nối…':'Cầu nối · r'+stack.revision)
    :(dirty()?'Chưa lưu':stack.edits.length?'Đã lưu nháp':'Bản gốc');
  Array.from(strip.children).forEach((b,i)=>{
    b.classList.toggle('active',i===index);
    b.classList.toggle('dirty',stack.edits.some(e=>e.frame===i+1));
  });
  const b=strip.children[index] as HTMLElement|undefined;
  if(b&&(b.offsetLeft<strip.scrollLeft||b.offsetLeft+b.offsetWidth>strip.scrollLeft+strip.clientWidth))strip.scrollLeft=b.offsetLeft-80;
  paint();
}

function thumbs(){
  strip.replaceChildren();
  work.pixels.forEach((p,i)=>{
    const b=document.createElement('button'),c=document.createElement('canvas'),s=document.createElement('span');
    pixels(c,p);s.textContent=(i+1)+' · '+work.motion.frames[i].ms;
    b.append(c,s);b.onclick=()=>seek(i);strip.append(b);
  });
}

function stop(){
  playing=false;time=0;$('play').textContent='▶ Phát';
}

function deselect(){
  selection=undefined;input('move').checked=false;updateRegionUi();
}

function seek(i:number){
  if(down)return; // a stroke in progress belongs to the frame it started on
  stop();deselect();index=(i+work.motion.count)%work.motion.count;refresh();notify('frame');
}

// Saving to the bridge. Strokes go out one at a time in drawing order. The first one that fails stops the queue: it and everything after it
// is kept with the draft it was drawn on, also across a closed page, until the owner puts it back or drops it.
interface PendingClash{clipId:string;revision:number;draftKey:string;held:string;plan:HeldPlan}
interface Queue{inflight:TrackedEdit[];inflightBase?:TrackedEdit[];failed:HeldGroup[];run:number;external:number;busy:boolean;stored:boolean;deferred?:ClipRecord}
const queues=new Map<string,Queue>();
let pendingClash:PendingClash|undefined;
const newId=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,10);
const windowId=newId();
// Held while this page lives, so other windows can tell a closed page's strokes from ours.
const lockName=(id:string)=>'lumasprite-window-'+id;
void navigator.locks?.request(lockName(windowId),()=>new Promise(()=>{}));
const queueOf=(clipId:string):Queue=>{
  let q=queues.get(clipId);
  if(!q){q={inflight:[],failed:[],run:0,external:0,busy:false,stored:true};queues.set(clipId,q)}
  return q;
};
const heldCount=(q:Queue)=>q.failed.reduce((n,g)=>n+g.strokes.length,0);
const allGroups=(q:Queue):HeldGroup[]=>q.inflight.length?[...q.failed,{baseEdits:q.inflightBase,strokes:q.inflight}]:q.failed;
const pushFailed=(q:Queue)=>{
  if(!q.inflight.length)return;
  q.failed.push({...(q.inflightBase!==undefined?{baseEdits:q.inflightBase}:{}),strokes:q.inflight});
  q.inflight=[];q.inflightBase=undefined;
};
const unsentPrefix=(clipId:string)=>['lumasprite-unsent',syncHooks?.project,clipId,db[clipId].hash.slice(0,16),''].join('|');

function mergeHeldGroups(q:Queue,incoming:readonly HeldGroup[],saved:ReadonlySet<string>){
  const merged=mergeHeld(q.failed,q.inflight,incoming,saved);
  q.failed=merged.groups;
  return merged;
}

function storeUnsent(clipId:string){
  const q=queueOf(clipId),groups=allGroups(q),key=unsentPrefix(clipId)+windowId;
  try{if(groups.length)localStorage.setItem(key,JSON.stringify({version:2,groups}));else localStorage.removeItem(key);q.stored=true}
  catch{q.stored=false} // off or full: closing the page then warns
}
/** Takes over strokes left by pages that were closed or crashed. */
async function adoptUnsent(){
  if(!navigator.locks)return; // without it, an open window cannot be told from a closed one
  const open=new Set((await navigator.locks.query()).held?.map(l=>l.name));
  for(const id of Object.keys(db))adoptClip(id,open);
  offerUnsent();
}
function adoptClip(clipId:string,open:Set<string|undefined>){
  const prefix=unsentPrefix(clipId),q=queueOf(clipId);
  try{
    for(const key of Object.keys(localStorage))if(key.startsWith(prefix)&&key!==prefix+windowId&&!open.has(lockName(key.slice(prefix.length)))){
      const groups=normalizeStoredGroups(JSON.parse(localStorage.getItem(key)||'[]'));
      mergeHeldGroups(q,groups,new Set());
      localStorage.removeItem(key);
    }
  }catch{/* storage may be off */}
  storeUnsent(clipId);
}
function offerUnsent(){
  if(!syncHooks){$('unsent').hidden=true;$('unsent-bar').hidden=true;$('unsent-clash').hidden=true;return}
  const q=queueOf(base.id),saved=savedUids(stack.edits);
  if(q.failed.some(g=>g.strokes.some(e=>e.uid&&saved.has(e.uid)))){
    const pruned:HeldGroup[]=[];
    for(const g of q.failed){
      const kept:TrackedEdit[]=[];
      const baseOut=g.baseEdits?[...g.baseEdits]:undefined;
      for(const e of g.strokes){if(e.uid&&saved.has(e.uid)){if(baseOut)baseOut.push(e)}else kept.push(e)}
      if(kept.length)pruned.push({...(baseOut?{baseEdits:baseOut}:{}),strokes:kept});
    }
    q.failed=pruned;storeUnsent(base.id);
  }
  const n=heldCount(q);
  if(!n||(pendingClash&&(pendingClash.clipId!==base.id||pendingClash.revision!==stack.revision)))pendingClash=undefined;
  $('unsent').hidden=!n;
  $('unsent-bar').hidden=false;
  const textEl=$('unsent-text');
  textEl.classList.toggle('bad',!bridgeReachable);
  textEl.textContent=n+' thao tác của bạn chưa lưu được vào bản nháp.'+(!bridgeReachable?' Không kết nối được cầu nối — hãy bấm "Tải nét về" để giữ lại khi cầu nối đổi cổng.':'');
  const noteEl=$('unsent-bridge-note');
  noteEl.classList.toggle('bad',!bridgeReachable);
  noteEl.textContent=!bridgeReachable&&!n?'Không kết nối được cầu nối — nếu có nét chưa lưu, hãy bấm "Tải nét về" rồi nạp lại khi cầu nối mở lại.':'';
  const clashEl=$('unsent-clash');
  if(pendingClash&&n>0){
    clashEl.hidden=false;
    $('unsent-clash-text').textContent=formatHeldClash(pendingClash.plan);
    button('unsent-nonclash').disabled=!pendingClash.plan.hasNonClashing;
  }else{
    clashEl.hidden=true;
  }
}

function applyHeld(mode:'auto'|'force'|'nonclash'){
  if(!syncHooks||connecting)return;
  stop();
  const clipId=base.id,hooks=syncHooks,q=queueOf(clipId);
  const expectedRev=pendingClash?.clipId===clipId?pendingClash.revision:undefined;
  const expectedKey=pendingClash?.clipId===clipId?pendingClash.draftKey:undefined;
  const expectedHeld=pendingClash?.clipId===clipId?pendingClash.held:undefined;
  queueSync(async()=>{
    if(!q.failed.length){if(clipId===base.id)offerUnsent();return}
    const src=db[clipId],st=ensureHistory(clipId),key=draftKeyOf(src,st.edits);
    const held=q.failed.flatMap(g=>g.strokes.map(e=>e.uid)).join(); // strokes may be added while the owner decides
    let plan:HeldPlan;
    try{plan=planHeld(src,q.failed,st.edits)}catch(err){msg(err instanceof Error?err.message:String(err),true);return}
    if(mode==='auto'){
      if(plan.clashCount>0){
        pendingClash={clipId,revision:st.revision,draftKey:key,held,plan};
        if(clipId===base.id)offerUnsent();
        return;
      }
    }else if(st.revision!==expectedRev||key!==expectedKey||held!==expectedHeld){
      pendingClash=plan.clashCount>0?{clipId,revision:st.revision,draftKey:key,held,plan}:undefined;
      if(clipId===base.id){offerUnsent();msg('Bản nháp hoặc nét đang giữ vừa đổi, hãy kiểm tra lại trước khi áp.',true)}
      return;
    }
    const originals=q.failed.slice();
    const tx='unsent-'+newId();
    const editsToApply=buildHeldEdits(src,originals,st.edits,plan,mode,tx);
    if(!editsToApply.length){
      if(mode==='nonclash'){
        pendingClash=undefined;
        if(clipId===base.id){offerUnsent();msg('Không có phần nào không trùng để áp lại.',true)}
        return;
      }
      pendingClash=undefined;
      // Cut off from the bridge, this copy of the draft may be old, so the strokes stay.
      if(bridgeReachable){q.failed=q.failed.filter(g=>!originals.includes(g));storeUnsent(clipId)}
      if(clipId===base.id){offerUnsent();msg(bridgeReachable?'Bản nháp hiện tại đã trùng khớp với các nét đang giữ.':'Chưa nối được cầu nối nên các nét vẫn được giữ.',!bridgeReachable)}
      return;
    }
    q.busy=true;
    let rec:ClipRecord|undefined,error:unknown;
    try{rec=await hooks.save(clipId,st.revision,[...st.edits,...editsToApply])}catch(err){error=err}
    const other=q.deferred;q.busy=false;q.deferred=undefined;
    if(!rec){
      if(error&&!(error instanceof Error&&'status' in error))bridgeReachable=false;
      pendingClash=undefined;
      if(other&&other.revision>ensureHistory(clipId).revision){q.external++;show(other)}
      else if(clipId===base.id){work=replay(base,draftFor(base,stack.edits));thumbs();refresh();offerUnsent()}
      msg(error instanceof Error?error.message:String(error),true);
      return;
    }
    bridgeReachable=true;
    const doneSet=new Set(originals);
    q.failed=q.failed.filter(g=>!doneSet.has(g));
    pendingClash=undefined;storeUnsent(clipId);
    if(other&&other.revision>rec.revision)q.external++;
    show(other&&other.revision>rec.revision?other:rec);
    msg('Đã áp lại '+editsToApply.length+' thao tác (r'+rec.revision+').');
    notify('edits');
  });
}

$('unsent-apply').onclick=()=>applyHeld('auto');
$('unsent-force').onclick=()=>applyHeld('force');
$('unsent-nonclash').onclick=()=>applyHeld('nonclash');
$('unsent-keep').onclick=()=>{pendingClash=undefined;offerUnsent()};
$('unsent-drop').onclick=()=>{pendingClash=undefined;queueOf(base.id).failed=[];storeUnsent(base.id);offerUnsent()};
$('unsent-download').onclick=()=>{
  if(!syncHooks)return;
  try{
    const groups=allGroups(queueOf(base.id));
    const text=serializeUnsentBundle(syncHooks.project,base,groups);
    download(new Blob([text],{type:'application/json'}),'.unsent.json');
    msg('Đã tải '+groups.reduce((n,g)=>n+g.strokes.length,0)+' thao tác chưa lưu về tệp.');
  }catch(err){msg(err instanceof Error?err.message:String(err),true)}
};
input('unsent-import').onchange=async()=>{
  try{
    if(!syncHooks)throw Error('Cần kết nối cầu nối để nạp nét chưa lưu.');
    const file=input('unsent-import').files?.[0];if(!file)return;
    if(file.size>MAX_UNSENT_BYTES)throw Error('Tệp vượt quá giới hạn 20 MB.');
    const groups=parseUnsentBundle(await file.text(),syncHooks.project,base,stack.edits);
    const saved=savedUids(stack.edits);
    const {added,skipped}=mergeHeldGroups(queueOf(base.id),groups,saved);
    pendingClash=undefined;storeUnsent(base.id);offerUnsent();
    if(added>0&&skipped>0)msg('Đã nạp '+added+' thao tác vào danh sách chờ (bỏ qua '+skipped+' thao tác đã có).');
    else if(added>0)msg('Đã nạp '+added+' thao tác vào danh sách chờ.');
    else msg('Tất cả '+skipped+' thao tác trong tệp đã được lưu hoặc đang giữ.');
  }catch(err){msg(err instanceof Error?err.message:String(err),true)}
  finally{input('unsent-import').value=''}
};

function show(clipRec:ClipRecord){
  const st=ensureHistory(clipRec.clipId);
  const revChanged=st.revision!==clipRec.revision;
  st.edits=structuredClone(clipRec.edits);
  st.redo=[];
  st.revision=clipRec.revision;
  st.bridgeRedoCount=clipRec.redo.length;
  st.saved=JSON.stringify(st.edits);
  if(clipRec.clipId!==base.id)return;
  if(revChanged&&pendingClash&&pendingClash.clipId===clipRec.clipId){
    pendingClash=undefined;
    msg('Bản nháp vừa đổi, hãy bấm "Áp lại lên bản hiện tại" để kiểm tra lại.',true);
  }
  stack=st;
  try{work=replay(base,draftFor(base,[...st.edits,...queueOf(base.id).inflight]))}catch{work=replay(base,draftFor(base,st.edits))}
  thumbs();refresh();offerUnsent();
}
/** A state from outside this window's own queue. While a request is out, its answer comes first. */
function reload(clipRec:ClipRecord){
  if(!db[clipRec.clipId])return;
  const q=queueOf(clipRec.clipId);
  if(q.busy){if(!q.deferred||clipRec.revision>q.deferred.revision)q.deferred=clipRec;return}
  const seen=ensureHistory(clipRec.clipId).revision;
  if(clipRec.revision<seen)return; // an older read that arrived late
  if(clipRec.revision>seen)q.external++;
  show(clipRec);
}
/** Runs one request after the earlier ones. `send` answers with the new clip. */
function enqueue(clipId:string,kind:'save'|'undo',send:(st:ClipStack)=>Promise<ClipRecord>,done:(rec:ClipRecord)=>void){
  const q=queueOf(clipId),run=q.run,external=q.external;
  const hold=()=>{
    q.run++;pushFailed(q);storeUnsent(clipId);
    if(clipId===base.id){work=replay(base,draftFor(base,stack.edits));thumbs();refresh();offerUnsent()}
    msg('Bản nháp vừa đổi ở nơi khác. Nét của bạn được giữ lại để bạn quyết định.',true);
  };
  queueSync(async()=>{
    if(run!==q.run)return; // already kept with the stroke that failed before it
    if(external!==q.external){
      // Another window or a merge changed the draft after this was drawn. The owner decides again, on what is there now.
      if(kind==='save')hold();else msg('Bản nháp vừa đổi nên đã bỏ qua lệnh này. Hãy xem lại rồi thử lại.',true);
      return;
    }
    q.busy=true;
    let rec:ClipRecord|undefined,error:unknown;
    try{rec=await send(ensureHistory(clipId))}catch(err){error=err}
    const other=q.deferred;q.busy=false;q.deferred=undefined;
    if(!rec){
      if(error&&!(error instanceof Error&&'status' in error))bridgeReachable=false;
      if(kind==='save'){q.run++;pushFailed(q);storeUnsent(clipId)}
      if(other&&other.revision>ensureHistory(clipId).revision){q.external++;show(other)}
      else if(clipId===base.id){work=replay(base,draftFor(base,stack.edits));thumbs();refresh();offerUnsent()}
      msg(error instanceof Error?error.message:String(error),true);
      return;
    }
    bridgeReachable=true;
    if(other&&other.revision>rec.revision)q.external++;
    done(rec);show(other&&other.revision>rec.revision?other:rec);notify('edits');
  });
}

function commit(e:TrackedEdit){
  stop();
  const clipId=base.id;
  let nextWork:Source;
  try{
    nextWork=syncHooks?replay(work,draftFor(work,[e])):replay(base,draftFor(base,[...stack.edits,e]));
  }catch(err){msg(String(err),true);refresh();return false}

  if(connecting){msg('Đang nối với cầu nối, hãy thử lại sau giây lát.',true);refresh();return false}
  if(!syncHooks){
    stack.edits.push(e);stack.redo=[];work=nextWork;thumbs();msg('Đã sửa khung '+e.frame+'. Bản gốc giữ nguyên.');
    refresh();notify('edits');return true;
  }

  const hooks=syncHooks,q=queueOf(clipId),edit=cleanEdit(e,e.uid??newId());
  if(!q.inflight.length)q.inflightBase=structuredClone(stack.edits);
  work=nextWork;thumbs();refresh();
  q.inflight.push(edit);storeUnsent(clipId);
  enqueue(clipId,'save',st=>hooks.save(clipId,st.revision,[...st.edits,edit]),rec=>{
    q.inflight=q.inflight.filter(x=>x!==edit);
    q.inflightBase=q.inflight.length?structuredClone(rec.edits):undefined;
    storeUnsent(clipId);
    msg('Đã lưu khung '+edit.frame+' (r'+rec.revision+').');
  });
  return true;
}

function undo(redo=false){
  if(connecting)return;
  if(syncHooks){
    const hooks=syncHooks,clipId=base.id;
    enqueue(clipId,'undo',st=>redo?hooks.redo(clipId,st.revision):hooks.undo(clipId,st.revision),rec=>{
      const changed=(redo?rec.edits:ensureHistory(clipId).edits).at(-1)?.frame;
      if(clipId===base.id&&changed)seek(changed-1);
      msg(redo?'Đã làm lại (r'+rec.revision+')':'Đã hoàn tác (r'+rec.revision+')');
    });
    return;
  }
  const from=redo?stack.redo:stack.edits,to=redo?stack.edits:stack.redo;
  if(!from.length)return;
  const e=from.pop()!;to.push(e);
  work=replay(base,draftFor(base,stack.edits));thumbs();seek(e.frame-1);msg(redo?'Đã làm lại':'Đã hoàn tác');
  notify('edits');
}

function resize(){
  zoom=Number(select('zoom').value)||Math.max(2,Math.floor(Math.min($('viewport').clientWidth/w,$('viewport').clientHeight/h)));
  board.width=w*zoom;board.height=h*zoom;
  $('viewport').scrollLeft=(board.width-$('viewport').clientWidth)/2;
  $('viewport').scrollTop=(board.height-$('viewport').clientHeight)/2;
  paint();
}

function setTool(t:string){
  tool=t;
  document.querySelectorAll<HTMLElement>('[data-tool]').forEach(b=>b.classList.toggle('active',b.dataset.tool===t));
  input('rig').checked=!base.origin&&(t==='joint'||t==='box');
  msg(t==='joint'?'Kéo mốc khớp hoặc dùng nút mũi tên. Bật dịch vùng nếu muốn đổi cả pixel.':
    t==='box'?'Khoanh hình chữ nhật quanh khớp hoặc vùng cần giao cho agent.':
    t==='lock'?'Bấm hoặc kéo để khóa/mở khóa pixel (kể cả pixel đã tẩy).':
    'Chỉnh trên lưới gốc. Ctrl+Z để hoàn tác.');
  paint();
}

function chooseColor(n:number){
  color=n;$('hex').textContent=hex(n);
  Array.from($('palette').children).forEach((b,i)=>b.classList.toggle('active',base.palette[i]===n));
}

function init(){
  stop();deselect();down=undefined;stroke.clear();index=0;
  const id=actor.value+'/'+clip.value;
  previewOverlay=undefined; // it belongs to the clip being left, which may have another frame size
  base=db[id];[w,h]=base.motion.canvas;
  document.body.classList.toggle('still',!!base.origin);$('tile-view').hidden=!base.origin?.tile;
  $('timing-row').hidden=!!base.origin&&base.motion.count===1;
  stack=ensureHistory(id);work=replay(base,draftFor(base,stack.edits));
  $('label').textContent=w+'×'+h+' · '+base.hash.slice(0,8);
  input('loop').checked=work.motion.end==='loop';
  joint.replaceChildren();
  for(const k of Object.keys(frame().joints)){
    const label=labels[k]||labels[k.slice(0,-1)]+(k.endsWith('N')?' gần':' xa');
    joint.add(new Option(label,k));
  }
  joint.value=base.origin?'':'handN';
  $('palette').replaceChildren();
  for(const n of base.palette){
    const b=document.createElement('button');b.style.background=hex(n);b.title=hex(n);
    b.onclick=()=>{chooseColor(n);setTool('pen')};$('palette').append(b);
  }
  chooseColor(base.palette[0]);thumbs();resize();setTool(base.origin?'pen':'joint');refresh();
  offerUnsent();notify('clip');
}

function list(n='Idle'){
  clip.replaceChildren();
  for(const id of Object.keys(db))if(id.startsWith(actor.value+'/')){const n=id.split('/')[1];clip.add(new Option(n,n))}
  clip.value=n;if(clip.selectedIndex<0)clip.selectedIndex=clip.options.length-1;
  init();
}

function move(x:number,y:number){
  const [a,b]=frame().joints[joint.value];
  if(a===x&&b===y)return;
  const region=input('move').checked?selection:undefined;
  if(input('move').checked&&!region){msg('Hãy khoanh vùng trước khi dịch pixel.',true);return}
  if(commit({op:'joint',name:joint.value,frame:index+1,x,y,region})&&region){
    selection=[region[0]+x-a,region[1]+y-b,region[2]+x-a,region[3]+y-b];paint();
  }
}

const pos=(e:PointerEvent):Point=>[Math.floor(e.offsetX/zoom),Math.floor(e.offsetY/zoom)];

function toggleLockLine(u:number,v:number,x:number,y:number){
  let byFrame=lockedPixels.get(base.id);
  if(!byFrame){byFrame=new Map();lockedPixels.set(base.id,byFrame)}
  const frameNum=index+1;
  let set=byFrame.get(frameNum);
  if(!set){set=new Set();byFrame.set(frameNum,set)}
  const steps=Math.max(1,Math.abs(x-u),Math.abs(y-v));
  for(let i=0;i<=steps;i++){
    const p=Math.round(u+(x-u)*i/steps),q=Math.round(v+(y-v)*i/steps);
    const idx=q*w+p;
    if(lockAdding)set.add(idx);else set.delete(idx);
  }
  if(set.size===0)byFrame.delete(frameNum);
}

function drag(e:PointerEvent){
  const [x,y]=pos(e);$('xy').textContent=x+', '+y;
  if(!down||x<0||y<0||x>=w||y>=h)return;
  const [a,b]=down;
  if(tool==='box'){selection=[Math.min(a,x),Math.min(b,y),Math.max(a,x),Math.max(b,y)];updateRegionUi()}
  if(tool==='pen'||tool==='erase'){
    const [u,v]=previous||down,steps=Math.max(1,Math.abs(x-u),Math.abs(y-v));
    for(let i=0;i<=steps;i++){
      const p=Math.round(u+(x-u)*i/steps),q=Math.round(v+(y-v)*i/steps);
      stroke.set(q*w+p,[p,q]);
    }
  }
  if(tool==='lock'){
    const [u,v]=previous||down;
    toggleLockLine(u,v,x,y);
  }
  previous=[x,y];
  if(tool==='joint'){
    const [u,v]=frame().joints[joint.value];
    const region=input('move').checked?selection:undefined;
    try{
      const candidate=replay(work,draftFor(work,[{op:'joint',frame:index+1,name:joint.value,x:u+x-a,y:v+y-b,region}]));
      paint(candidate);return;
    }catch{ /* On release, commit reports the validation error without altering the draft. */ }
  }
  paint();
}

board.onpointerdown=e=>{
  if(leaving)return;
  if(e.button!==0||down)return;
  stop();const [x,y]=pos(e);
  if(x<0||y<0||x>=w||y>=h)return;
  if(tool==='pick'){
    const n=work.pixels[index][y*w+x];if(n){chooseColor(n);setTool('pen')}return;
  }
  if(tool==='lock'){
    const existing=lockedPixels.get(base.id)?.get(index+1);
    lockAdding=!(existing?.has(y*w+x));
  }
  if(tool==='joint'){
    const closest=Object.entries(frame().joints).map(([name,[u,v]])=>({name,d:Math.hypot(x-u,y-v)})).sort((a,b)=>a.d-b.d)[0];
    if(closest.d>2)return;
    joint.value=closest.name;
  }
  board.setPointerCapture(e.pointerId);down=[x,y];previous=undefined;drag(e);
};
board.onpointermove=drag;
board.onpointercancel=()=>{down=undefined;stroke.clear();paint()};
board.onpointerup=e=>{
  if(!down)return;
  drag(e);const [a,b]=down;down=undefined;
  if(tool==='joint'){
    const [x,y]=pos(e),[u,v]=frame().joints[joint.value];move(u+x-a,v+y-b);paint();
  }else if(tool==='box'){
    notify('selection');
  }else if(tool==='lock'){
    notify('scope');paint();
  }else if(stroke.size){
    const points=[...stroke.values()];stroke.clear();
    commit({op:'paint',frame:index+1,points,color:tool==='erase'?0:color});
  }
};

/** Playing a ping-pong tag towards its first frame. */
let back=false;
const pingPong=()=>!!base.origin?.pingPong&&work.motion.count>2;
/** The frame after this one. Undefined at the end of a round. */
function following():number|undefined{
  if(!pingPong())return index===work.motion.count-1?undefined:index+1;
  if(index===work.motion.count-1)back=true;
  if(back&&index<=1)return undefined;
  return index+(back?-1:1);
}
const round=()=>work.motion.duration+(pingPong()?work.motion.frames.slice(1,-1).reduce((n,f)=>n+f.ms,0):0);
function toggle(){
  if(playing){stop();paint();return}
  if(!input('loop').checked&&(pingPong()||index===work.motion.count-1))seek(0);
  deselect();back=false;time=0;last=performance.now();playing=true;$('play').textContent='Ⅱ Dừng';paint();
}
function tick(t:number){
  if(playing){
    time+=Math.max(0,t-last)*Number(select('speed').value);
    if(time>=frame().ms){
      time%=round();
      while(time>=frame().ms){
        time-=frame().ms;
        const next=following();
        if(next===undefined&&!input('loop').checked){stop();break}
        if(next===undefined)back=false;
        index=next??0;
      }
      refresh();notify('frame');
    }
  }
  last=t;requestAnimationFrame(tick);
}
function download(data:Blob,suffix:string){
  const a=document.createElement('a');a.download=base.id.replace('/','-')+suffix;
  a.href=URL.createObjectURL(data);a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000);
}
const json=(o:unknown)=>new Blob([JSON.stringify(o,null,2)],{type:'application/json'});
$('save').onclick=()=>{download(json(draftFor(base,[...stack.edits,...queueOf(base.id).inflight])),'.draft.json');stack.saved=JSON.stringify(stack.edits);refresh()};
$('track').onclick=()=>download(json(work.motion),'.motion.json');
$('frame').onclick=()=>{const c=document.createElement('canvas');pixels(c,work.pixels[index]);const i=index;c.toBlob(b=>download(b!,'-'+(i+1)+'.png'))};
$('png').onclick=()=>{
  const c=document.createElement('canvas');c.width=w*work.motion.count;c.height=h;
  const buf=document.createElement('canvas');
  work.pixels.forEach((p,i)=>{pixels(buf,p);c.getContext('2d')!.drawImage(buf,i*w,0)});
  c.toBlob(b=>download(b!,'.sheet.png'));
};
input('open').onchange=async()=>{
  try{
    const file=input('open').files?.[0];if(!file)return;
    const draft:Draft=JSON.parse(await file.text());
    if(!Object.hasOwn(db,draft.id))throw Error('Không có nguồn tương ứng');
    replay(db[draft.id],draft);
    const other=history.get(draft.id);
    if(!syncHooks&&other&&JSON.stringify(other.edits)!==other.saved)throw Error('Lưu nháp đang sửa của clip này trước.');
    if(syncHooks){
      const st=ensureHistory(draft.id);
      const savedClip=await syncHooks.save(draft.id,st.revision,draft.edits);
      reload(savedClip);
      const [a,n]=draft.id.split('/');actor.value=a;list(n);seek((draft.edits.at(-1)?.frame||1)-1);
      msg('Đã nạp '+draft.edits.length+' thao tác lên cầu nối.');
      notify('edits');
    }else{
      history.set(draft.id,{edits:draft.edits,redo:[],saved:JSON.stringify(draft.edits),revision:0,bridgeRedoCount:0});
      const [a,n]=draft.id.split('/');actor.value=a;list(n);seek((draft.edits.at(-1)?.frame||1)-1);msg('Đã nạp '+draft.edits.length+' thao tác.');
      notify('edits');
    }
  }catch(err){msg(String(err),true)}finally{input('open').value=''}
};
$('return').onclick=async()=>{
  const o=base.origin,id=base.id;if(!o)return;
  // An undo or a stroke may still be on its way to the bridge, and Studio reads the draft from there.
  button('return').disabled=leaving=true;
  const settled=(async()=>{for(let seen;seen!==syncChain;){seen=syncChain;await seen}return true})();
  const inTime=await Promise.race([settled,new Promise<boolean>(r=>setTimeout(r,SETTLE_MS,false))]);
  button('return').disabled=leaving=false;
  if(!inTime){msg('Cầu nối chưa trả lời nên chưa đưa về được. Nét vẫn còn trên trang này, đợi một chút rồi bấm lại.',true);return}
  if(down)return;
  if(base.id!==id)return;
  if(connecting){msg('Đang nối với cầu nối. Đợi một chút rồi bấm lại.',true);return}
  if(!syncHooks||!bridgeReachable){msg('Trang đang mất kết nối với cầu nối nên nét chưa được lưu. Mở lại từ Xưởng Vẽ, hoặc bấm Lưu nháp JSON để giữ nét.',true);return}
  const q=queueOf(id);
  if(q.busy||q.inflight.length||q.failed.length){msg('Còn nét chưa lưu lên cầu nối. Đợi lưu xong rồi bấm lại.',true);return}
  if(!stack.edits.length){msg('Bản nháp chưa có thay đổi nào để đưa về.',true);return}
  location.href=o.studio+'/#'+new URLSearchParams({'agent-draft':id,project:o.projectId});
};
input('ms').oninput=()=>{typing=here()};
$('timing').onclick=()=>{typing='';commit({op:'time',frame:index+1,ms:input('ms').valueAsNumber})};
$('play').onclick=toggle;$('next').onclick=()=>seek(index+1);$('prev').onclick=()=>seek(index-1);
$('drop').onclick=()=>{deselect();paint();notify('selection')};
$('remember-region').onclick=()=>{
  if(!selection)return;
  host.addRememberedRegion(index+1,selection,base.id);
  msg('Đã thêm vùng ['+selection.join(',')+'] của khung '+(index+1)+' vào yêu cầu.');
};
$('undo').onclick=()=>undo();$('redo').onclick=()=>undo(true);
for(const id of ['rig','grid','ghost','diff','bg','joint','context'])$(id).onchange=()=>paint();
select('zoom').onchange=resize;window.onresize=resize;
document.querySelectorAll<HTMLElement>('[data-tool]').forEach(b=>b.onclick=()=>{stop();setTool(b.dataset.tool!)});
document.querySelectorAll<HTMLElement>('[data-d]').forEach(b=>b.onclick=()=>{
  const [x,y]=frame().joints[joint.value],[dx,dy]=b.dataset.d!.split(',').map(Number);move(x+dx,y+dy);
});
window.onkeydown=e=>{
  const target=e.target as HTMLElement|null;
  if(down||!target||['SELECT','INPUT','TEXTAREA'].includes(target.tagName)||target.isContentEditable)return;
  if(target.closest('#agent-panel')&&(e.code==='Space'||e.key==='ArrowLeft'||e.key==='ArrowRight'))return;
  if(e.code==='Space')toggle();
  else if(e.key==='ArrowLeft')seek(index-1);
  else if(e.key==='ArrowRight')seek(index+1);
  else if(e.ctrlKey&&['z','y'].includes(e.key))undo(e.key==='y');
  else return;
  e.preventDefault();
};
window.onbeforeunload=e=>{
  if([...queues.values()].some(q=>q.inflight.length||q.failed.length&&!q.stored)||[...history.values()].some(v=>!syncHooks&&JSON.stringify(v.edits)!==v.saved)){e.preventDefault();e.returnValue=true}
};

export const host:EditorHost={
  getSource:()=>base,
  getWork:()=>work,
  getSourceById:(clipId:string)=>db[clipId],
  listClipIds:()=>Object.keys(db),
  getFrameIndex:()=>index,
  getFrameNumber:()=>index+1,
  getEdits:()=>stack.edits.slice(),
  getRevision:()=>stack.revision,
  getSelection:()=>selection?[...selection] as Rect:undefined,
  getRememberedRegions:(clipId=base.id)=>{
    const out:PerFrame<Rect[]>={};
    const byFrame=rememberedRegions.get(clipId);
    if(!byFrame)return out;
    for(const [f,list] of byFrame){
      if(list.length>0)out[f]=list.map(r=>[...r] as Rect);
    }
    return out;
  },
  addRememberedRegion:(frameNum:number,rect:Rect,clipId=base.id)=>{
    let byFrame=rememberedRegions.get(clipId);
    if(!byFrame){byFrame=new Map();rememberedRegions.set(clipId,byFrame)}
    let list=byFrame.get(frameNum);
    if(!list){list=[];byFrame.set(frameNum,list)}
    const copy:Rect=[rect[0],rect[1],rect[2],rect[3]];
    if(!list.some(r=>r[0]===copy[0]&&r[1]===copy[1]&&r[2]===copy[2]&&r[3]===copy[3])){
      list.push(copy);
    }
    if(clipId===base.id)paint();
    notify('scope');
  },
  removeRememberedRegion:(clipId:string,frameNum:number,idx:number)=>{
    const byFrame=rememberedRegions.get(clipId);
    const list=byFrame?.get(frameNum);
    if(!list)return;
    list.splice(idx,1);
    if(list.length===0)byFrame?.delete(frameNum);
    if(clipId===base.id)paint();
    notify('scope');
  },
  clearRememberedRegions:(clipId:string)=>{
    rememberedRegions.delete(clipId);
    if(clipId===base.id)paint();
    notify('scope');
  },
  getLockedPixels:(clipId=base.id)=>{
    const out:PerFrame<number[]>={};
    const byFrame=lockedPixels.get(clipId);
    if(!byFrame)return out;
    for(const [f,set] of byFrame){
      if(set.size>0)out[f]=[...set].sort((a,b)=>a-b);
    }
    return out;
  },
  clearLockedPixels:(clipId:string)=>{
    lockedPixels.delete(clipId);
    if(clipId===base.id)paint();
    notify('scope');
  },
  addLockedPixels:(clipId:string,frameNum:number,pixels:number[])=>{
    const byFrame=lockedPixels.get(clipId)||new Map<number,Set<number>>();
    byFrame.set(frameNum,new Set([...byFrame.get(frameNum)||[],...pixels]));lockedPixels.set(clipId,byFrame);
    if(clipId===base.id)paint();
    notify('scope');
  },
  selectClip:(clipId:string,frameNumber?:number)=>{
    if(!Object.hasOwn(db,clipId))return;
    const [a,n]=clipId.split('/');
    if(base?.id!==clipId){
      actor.value=a;
      list(n);
    }
    if(frameNumber!==undefined)seek(frameNumber-1);
  },
  seekFrame:(frameNumber:number)=>seek(frameNumber-1),
  setPreview:(state:PreviewOverlay|undefined)=>{previewOverlay=state;paint()},
  reload,
  setSyncHooks:(hooks:ClipSyncHooks|undefined)=>{syncHooks=hooks;bridgeReachable=true;refresh();offerUnsent();if(hooks)void adoptUnsent()},
  setNotice:msg,
  setBridgeReachable:(reachable:boolean)=>{if(bridgeReachable===reachable)return;bridgeReachable=reachable;offerUnsent()},
  setConnecting:(on:boolean)=>{const done=connecting&&!on;connecting=on;if(done)refresh()},
  onChange:(listener:(kind:HostChangeKind)=>void)=>{
    changeListeners.add(listener);
    return ()=>changeListeners.delete(listener);
  },
};

for(const a of new Set(Object.keys(db).map(id=>id.split('/')[0])))actor.add(new Option(a,a));
// A page opened for one layer starts on it, also before the bridge answers.
const asked=new URLSearchParams(location.hash.slice(1)).get('clip')??'',known=Object.hasOwn(db,asked);
const [firstActor,firstClip]=asked.split('/');
if(known)actor.value=firstActor;
actor.onchange=()=>list();clip.onchange=init;list(known?firstClip:undefined);requestAnimationFrame(tick);
initAgentPanel(host);
$('language').innerHTML=languageSwitch;setupLanguage();
