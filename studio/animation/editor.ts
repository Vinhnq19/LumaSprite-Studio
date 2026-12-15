import {draftFor,replay,type Edit,type Draft,type Source} from '../../src/workbench/animation-edit.ts';
import type {Point} from '../../src/rig/retarget-motion.ts';
import type {Rect} from '../../src/workbench/layer-shift.ts';

const $=(id:string)=>document.getElementById(id)!;
const input=(id:string)=>$(id) as HTMLInputElement;
const select=(id:string)=>$(id) as HTMLSelectElement;
const canvas=(id:string)=>$(id) as HTMLCanvasElement;
const button=(id:string)=>$(id) as HTMLButtonElement;
const db:Record<string,Source>=JSON.parse($('sources').textContent!);
const actor=select('actor'),clip=select('clip'),joint=select('joint');
const board=canvas('board'),ctx=board.getContext('2d')!,strip=$('strip');
const history=new Map<string,{edits:Edit[],redo:Edit[],saved:string}>();
const links=[['hip','neck'],['neck','head'],...['N','F'].flatMap(s=>[
  ['neck','elbow'+s],['elbow'+s,'hand'+s],['hip','knee'+s],['knee'+s,'foot'+s]])];
const labels:Record<string,string>={hip:'Hông',neck:'Cổ',head:'Đầu',elbow:'Khuỷu',hand:'Bàn tay',knee:'Gối',foot:'Mắt cá'};
let base:Source,work:Source,stack:NonNullable<ReturnType<typeof history.get>>;
let index=0,tool='joint',zoom=6,w=64,h=64,playing=false,time=0,last=0,color=0;
let selection:Rect|undefined,down:Point|undefined,previous:Point|undefined;
let stroke=new Map<number,Point>();
const frame=()=>work.motion.frames[index];
const dirty=()=>JSON.stringify(stack.edits)!==stack.saved;
const hex=(n:number)=>'#'+(n>>>8).toString(16).padStart(6,'0');
const msg=(s:string,bad=false)=>{$('notice').textContent=s;$('notice').classList.toggle('bad',bad)};
function pixels(c:HTMLCanvasElement,p:number[]){
  c.width=w;c.height=h;
  const g=c.getContext('2d')!,image=g.createImageData(w,h);
  const bytes=new DataView(image.data.buffer);
  p.forEach((v,i)=>bytes.setUint32(4*i,v));
  g.putImageData(image,0,0);
}
function paint(preview=work){
  const f=preview.motion.frames[index],data=preview.pixels[index],ref=base.pixels[index];
  const shown=stroke.size?data.slice():data;
  for(const i of stroke.keys())shown[i]=tool==='erase'?0:color;
  pixels(canvas('native'),shown);pixels(canvas('original'),ref);
  const bg=select('bg').value;
  ctx.fillStyle=bg;ctx.fillRect(0,0,w*zoom,h*zoom);
  ctx.imageSmoothingEnabled=false;
  if(input('ghost').checked&&!playing){
    ctx.globalAlpha=.24;
    for(const n of [index-1,index+1])if(work.pixels[n]){
      const c=document.createElement('canvas');pixels(c,work.pixels[n]);ctx.drawImage(c,0,0,board.width,board.height);
    }
    ctx.globalAlpha=1;
  }
  ctx.drawImage(canvas('native'),0,0,board.width,board.height);
  let count=0;
  shown.forEach((v,i)=>{
    if(v===ref[i])return;
    count++;
    if(input('diff').checked){ctx.fillStyle='#ff6b9799';ctx.fillRect(i%w*zoom,Math.floor(i/w)*zoom,zoom,zoom)}
  });
  const outside=Object.values(f.joints).filter(([x,y])=>!shown[y*w+x]).length;
  $('delta').textContent=count+' px đổi · '+stack.edits.length+' lệnh · '+(outside?outside+' mốc ngoài hình':'Khớp trong hình');
  if(input('grid').checked&&zoom>=4){
    ctx.fillStyle='#ffffff18';
    for(let i=0;i<w;i++)ctx.fillRect(i*zoom,0,1,h*zoom);
    for(let i=0;i<h;i++)ctx.fillRect(0,i*zoom,w*zoom,1);
  }
  const xy=(v:number)=>(v+.5)*zoom;
  if(input('rig').checked){
    ctx.lineWidth=1.5;
    for(const [a,b] of links){
      const [x,y]=f.joints[a],[u,v]=f.joints[b];
      ctx.strokeStyle=b.endsWith('F')?'#ffc179':'#a1f3ec';
      ctx.beginPath();ctx.moveTo(xy(x),xy(y));ctx.lineTo(xy(u),xy(v));ctx.stroke();
    }
    for(const [name,[x,y]] of Object.entries(f.joints)){
      ctx.fillStyle=name===joint.value?'#ffcf51':'#ecfffc';ctx.strokeStyle='#102727';
      ctx.beginPath();ctx.arc(xy(x),xy(y),name===joint.value?5:3.5,0,Math.PI*2);ctx.fill();ctx.stroke();
    }
    ctx.fillStyle='#ffcd7799';ctx.fillRect(0,(work.motion.pivot[1]+1)*zoom,w*zoom,1);
  }
  if(selection){
    const [l,t,r,b]=selection;
    ctx.strokeStyle='#ffc763';ctx.setLineDash([5,3]);ctx.strokeRect(l*zoom,t*zoom,(r-l+1)*zoom,(b-t+1)*zoom);ctx.setLineDash([]);
  }
  $('area').textContent=selection?selection.join(','):'';
  $('coord').textContent=f.joints[joint.value].join(' , ');
}
function refresh(){
  const f=frame();
  input('ms').value=String(f.ms);
  input('ms').disabled=button('timing').disabled=!!work.motion.travel;
  button('undo').disabled=!stack.edits.length;button('redo').disabled=!stack.redo.length;
  $('read').textContent='Khung '+(index+1)+' / '+work.motion.count+' · '+f.ms+' ms · Tổng '+work.motion.duration+' ms';
  $('state').textContent=dirty()?'Chưa lưu':stack.edits.length?'Đã lưu nháp':'Bản gốc';
  Array.from(strip.children).forEach((b,i)=>{
    b.classList.toggle('active',i===index);
    b.classList.toggle('dirty',stack.edits.some(e=>e.frame===i+1));
  });
  const b=strip.children[index] as HTMLElement;
  if(b.offsetLeft<strip.scrollLeft||b.offsetLeft+b.offsetWidth>strip.scrollLeft+strip.clientWidth)strip.scrollLeft=b.offsetLeft-80;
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
function deselect(){selection=undefined;input('move').checked=false}
function seek(i:number){
  stop();deselect();index=(i+work.motion.count)%work.motion.count;refresh();
}
function commit(e:Edit){
  stop();
  try{
    work=replay(base,draftFor(base,[...stack.edits,e]));
    stack.edits.push(e);stack.redo=[];thumbs();msg('Đã sửa khung '+e.frame+'. Bản gốc giữ nguyên.');
  }catch(err){msg(String(err),true);refresh();return false}
  refresh();return true;
}
function undo(redo=false){
  const from=redo?stack.redo:stack.edits,to=redo?stack.edits:stack.redo;
  if(!from.length)return;
  const e=from.pop()!;to.push(e);
  work=replay(base,draftFor(base,stack.edits));thumbs();seek(e.frame-1);msg(redo?'Đã làm lại':'Đã hoàn tác');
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
  input('rig').checked=t==='joint'||t==='box';
  msg(t==='joint'?'Kéo mốc khớp hoặc dùng nút mũi tên. Bật dịch vùng nếu muốn đổi cả pixel.':
    t==='box'?'Khoanh hình chữ nhật quanh khớp. Sau đó bật dịch vùng và chọn Khớp.':'Chỉnh trên lưới gốc. Ctrl+Z để hoàn tác.');
  paint();
}
function chooseColor(n:number){
  color=n;$('hex').textContent=hex(n);
  Array.from($('palette').children).forEach((b,i)=>b.classList.toggle('active',base.palette[i]===n));
}
function init(){
  stop();deselect();down=undefined;stroke.clear();index=0;
  const id=actor.value+'/'+clip.value;
  base=db[id];[w,h]=base.motion.canvas;
  if(!history.has(id))history.set(id,{edits:[],redo:[],saved:'[]'});
  stack=history.get(id)!;work=replay(base,draftFor(base,stack.edits));
  $('label').textContent=w+'×'+h+' · '+base.hash.slice(0,8);
  input('loop').checked=work.motion.end==='loop';
  joint.replaceChildren();
  for(const k of Object.keys(frame().joints)){
    const label=labels[k]||labels[k.slice(0,-1)]+(k.endsWith('N')?' gần':' xa');
    joint.add(new Option(label,k));
  }
  joint.value='handN';
  $('palette').replaceChildren();
  for(const n of base.palette){
    const b=document.createElement('button');b.style.background=hex(n);b.title=hex(n);
    b.onclick=()=>{chooseColor(n);setTool('pen')};$('palette').append(b);
  }
  chooseColor(base.palette[0]);thumbs();resize();setTool('joint');refresh();
}
function list(n='Idle'){
  clip.replaceChildren();
  for(const id of Object.keys(db))if(id.startsWith(actor.value+'/'))clip.add(new Option(id.split('/')[1]));
  clip.value=n;init();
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
function drag(e:PointerEvent){
  const [x,y]=pos(e);$('xy').textContent=x+', '+y;
  if(!down||x<0||y<0||x>=w||y>=h)return;
  const [a,b]=down;
  if(tool==='box')selection=[Math.min(a,x),Math.min(b,y),Math.max(a,x),Math.max(b,y)];
  if(tool==='pen'||tool==='erase'){
    const [u,v]=previous||down,steps=Math.max(1,Math.abs(x-u),Math.abs(y-v));
    for(let i=0;i<=steps;i++){
      const p=Math.round(u+(x-u)*i/steps),q=Math.round(v+(y-v)*i/steps);
      stroke.set(q*w+p,[p,q]);
    }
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
  if(e.button!==0||down)return;
  stop();const [x,y]=pos(e);
  if(tool==='pick'){
    const n=work.pixels[index][y*w+x];if(n){chooseColor(n);setTool('pen')}return;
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
  }else if(stroke.size){
    const points=[...stroke.values()];stroke.clear();
    commit({op:'paint',frame:index+1,points,color:tool==='erase'?0:color});
  }
};
function toggle(){
  if(playing){stop();paint();return}
  if(index===work.motion.count-1&&!input('loop').checked)seek(0);
  deselect();time=0;last=performance.now();playing=true;$('play').textContent='Ⅱ Dừng';paint();
}
function tick(t:number){
  if(playing){
    time+=Math.max(0,t-last)*Number(select('speed').value);
    if(time>=frame().ms){
      time%=work.motion.duration;
      while(time>=frame().ms){
        time-=frame().ms;
        if(index===work.motion.count-1&&!input('loop').checked){stop();break}
        index=(index+1)%work.motion.count;
      }
      refresh();
    }
  }
  last=t;requestAnimationFrame(tick);
}
function download(data:Blob,suffix:string){
  const a=document.createElement('a');a.download=base.id.replace('/','-')+suffix;
  a.href=URL.createObjectURL(data);a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000);
}
const json=(o:unknown)=>new Blob([JSON.stringify(o,null,2)],{type:'application/json'});
$('save').onclick=()=>{download(json(draftFor(base,stack.edits)),'.draft.json');stack.saved=JSON.stringify(stack.edits);refresh()};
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
    if(other&&JSON.stringify(other.edits)!==other.saved)throw Error('Lưu nháp đang sửa của clip này trước.');
    history.set(draft.id,{edits:draft.edits,redo:[],saved:JSON.stringify(draft.edits)});
    const [a,n]=draft.id.split('/');actor.value=a;list(n);seek((draft.edits.at(-1)?.frame||1)-1);msg('Đã nạp '+draft.edits.length+' thao tác.');
  }catch(err){msg(String(err),true)}finally{input('open').value=''}
};
$('timing').onclick=()=>commit({op:'time',frame:index+1,ms:input('ms').valueAsNumber});
$('play').onclick=toggle;$('next').onclick=()=>seek(index+1);$('prev').onclick=()=>seek(index-1);
$('drop').onclick=()=>{deselect();paint()};
$('undo').onclick=()=>undo();$('redo').onclick=()=>undo(true);
for(const id of ['rig','grid','ghost','diff','bg','joint'])$(id).onchange=()=>paint();
select('zoom').onchange=resize;window.onresize=resize;
document.querySelectorAll<HTMLElement>('[data-tool]').forEach(b=>b.onclick=()=>{stop();setTool(b.dataset.tool!)});
document.querySelectorAll<HTMLElement>('[data-d]').forEach(b=>b.onclick=()=>{
  const [x,y]=frame().joints[joint.value],[dx,dy]=b.dataset.d!.split(',').map(Number);move(x+dx,y+dy);
});
window.onkeydown=e=>{
  if(down||['SELECT','INPUT','TEXTAREA'].includes((e.target as HTMLElement).tagName))return;
  if(e.code==='Space')toggle();
  else if(e.key==='ArrowLeft')seek(index-1);
  else if(e.key==='ArrowRight')seek(index+1);
  else if(e.ctrlKey&&['z','y'].includes(e.key))undo(e.key==='y');
  else return;
  e.preventDefault();
};
window.onbeforeunload=e=>{
  if([...history.values()].some(v=>JSON.stringify(v.edits)!==v.saved)){e.preventDefault();e.returnValue=true}
};
for(const a of new Set(Object.keys(db).map(id=>id.split('/')[0])))actor.add(new Option(a));
actor.onchange=()=>list();clip.onchange=init;list();requestAnimationFrame(tick);
