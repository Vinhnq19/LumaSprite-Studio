import { Img } from '../studio/raster.ts';
import { shiftFrame, type Rect } from './layer-shift.ts';
import type { Motion } from '../rig/retarget-motion.ts';

/** Where a source was copied from. Such a source is one layer of a Studio asset: only its pixels may change. */
export interface SourceOrigin {
  projectId:string; projectName:string; assetId:string; assetName:string; layerId:string; layerName:string;
  /** Studio frame IDs, in source order. */
  frames:string[];
  /** Name of the tag these frames belong to, when only one tag was handed over. */
  tag?:string;
  /** That tag plays its frames there and back. */
  pingPong?:true;
  /** Asset size at handover, and the part of it this source covers. */
  size:[number,number]; crop:{x:number;y:number;w:number;h:number};
  /** Pixels of the crop that the owner left out of the selection. They cannot be painted. */
  outside?:number[];
  /** Tile size when the asset is a tileset. */
  tile?:number;
  /** Address of the Studio that made it. */
  studio:string;
}
/** The bridge keeps each Studio project apart, under a name made from its ID. */
export const isLayerProject = (id:string):boolean => /^studio-[a-f0-9]{24}$/.test(id);
export interface Source {
  id:string; hash:string; motion:Motion & {travel?: unknown; end?:string}; pixels:number[][]; palette:number[];
  origin?:SourceOrigin;
  /** The whole asset in the same area, for looking only. */
  context?:number[][];
}
export type Edit = {frame:number} & (
  | {op:'joint'; name:string; x:number; y:number; region?:Rect}
  | {op:'paint'; color:number; points:[number,number][]}
  | {op:'time'; ms:number}
);
export type Draft = {version:1; id:string; hash:string; edits:Edit[]};
export function draftFor(s:Source, edits:Edit[]):Draft {
  return {version:1,id:s.id,hash:s.hash,edits:structuredClone(edits)};
}
function check(value:unknown, message:string):asserts value {
  if(!value) throw Error(message);
}

// A draft is a replayable log over one immutable sheet and joint track. Frame numbers start at 1.
export function replay(source:Source,draft:Draft):Source {
  check(draft.version===1 && draft.id===source.id && draft.hash===source.hash,'Sai phiên bản nguồn');
  check(Array.isArray(draft.edits) && draft.edits.length<=2000,'Tối đa 2.000 thao tác');
  const motion=structuredClone(source.motion), pixels=source.pixels.slice();
  const [w,h]=motion.canvas;
  const inside=(x:number,y:number)=>Number.isInteger(x)&&Number.isInteger(y)&&x>=0&&x<w&&y>=0&&y<h;
  const changed=new Set<number>(), outside=new Set(source.origin?.outside);
  for(const edit of draft.edits) {
    const i=edit.frame-1;
    check(Number.isInteger(edit.frame)&&i>=0&&i<motion.count,'Sai số khung');
    const f=motion.frames[i];
    if(edit.op==='time'){
      check(!source.origin,'Đạo cụ và tile chỉ sửa được pixel');
      check(!motion.travel,'Lịch di chuyển khóa thời lượng');
      check(Number.isInteger(edit.ms)&&edit.ms>=10&&edit.ms<=10000&&edit.ms%10===0,'Thời lượng từ 10 đến 10000 ms, bước 10');
      motion.duration+=edit.ms-f.ms;
      f.ms=edit.ms;
    }else if(edit.op==='paint'){
      check(edit.color===0||source.palette.includes(edit.color),'Ngoài bảng màu');
      check(Array.isArray(edit.points)&&edit.points.length>0&&edit.points.length<=w*h,'Sai nét vẽ');
      if(!changed.has(i)) pixels[i]=pixels[i].slice();
      changed.add(i);
      for(const [x,y] of edit.points){
        check(inside(x,y),'Pixel ngoài ô');
        check(!outside.has(y*w+x),'Pixel ngoài vùng đã chọn khi giao');
        pixels[i][y*w+x]=edit.color;
      }
    }else if(edit.op==='joint'){
      const {name,x,y,region}=edit;
      check(typeof name==='string'&&Object.hasOwn(f.joints,name)&&inside(x,y),'Khớp không hợp lệ');
      const [a,b]=f.joints[name],dx=x-a,dy=y-b;
      if(name.startsWith('foot')&&f.contacts.includes(name.slice(4))) check(y===b,'Giữ độ cao chân trụ');
      if(region!==undefined){
        check(Array.isArray(region)&&region.length===4,'Sai vùng chọn');
        const [l,t,r,d]=region;
        check(inside(l,t)&&inside(r,d)&&l<=a&&a<=r&&t<=b&&b<=d,'Chọn vùng bao quanh khớp');
        check(inside(l+dx,t+dy)&&inside(r+dx,d+dy),'Dịch vùng vượt ô');
        const img=new Img(w,h,Uint32Array.from(pixels[i]));
        const shifted=shiftFrame(img,{regions:[{name:'part',rects:[region]}],frames:[]},{part:[dx,dy]});
        pixels[i]=Array.from(shifted.data);
        changed.add(i);
      }
      f.joints[name]=[x,y];
    }else throw Error('Lệnh không hỗ trợ');
  }
  return {...source,pixels,motion};
}
