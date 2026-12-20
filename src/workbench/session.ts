import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { exportPixel } from '../node/studio/pixel-render.ts';
import { PixelStore } from '../node/studio/pixel-store.ts';
import { decodePng, encodePng } from '../node/studio/png.ts';
import { lintPixelCraft, measureLineRegularity } from '../studio/pixel/craft-linter.ts';
import {
  celFor,
  collectCels,
  composite,
  deleteFrames,
  duplicateFrame,
  newAsset,
  newDocument,
  newLayer,
  playback,
  resizeAsset,
  uid,
  validateDocument,
  type PixelAsset,
  type PixelDocument,
  type PixelFrame,
  type PixelLayer,
  removeTag,
} from '../studio/pixel/model.ts';
import { removeAssetLibraryAndReferences } from '../studio/asset-library.ts';
import { buildStarterAsset, buildStarterDocument, fileStarterAsset, type StarterKitId } from '../studio/pixel/starter-kits.ts';
import { Img, toHex } from '../studio/raster.ts';
import type { Point } from '../studio/pixel/tools.ts';
import { validateMetadata } from '../studio/validation.ts';
import { ensureMannequinLayers, generateRigCycle, renderRigPoseIntoAssetFrame } from '../rig/animator.ts';
import {
  HAND_GRIP_POSES,
  MANNEQUIN_DIRECTIONS,
  type HandGripPose,
  type RigDirection,
} from '../rig/mannequin.ts';
import {
  bakeScultaActionToAsset,
  type ScultaActionPreset,
  type ScultaEdgeStyle,
  type ScultaHeadStyle,
} from './sculta-bridge.ts';
import { SCULTA_FRAME_COUNTS } from './sculta-rasterizer.ts';
import { generateNormalMapFromLayers } from './normal-map.ts';
import { drawMap, editMap, findMap, listMaps, MAX_AGENT_CELLS, readMap, readTileset } from './map-tools.ts';
import type { PaletteLock } from './palette-snapper.ts';
import {
  cleanMixels,
  createPaletteLock,
  describePaletteChanges,
  extractPaletteFromBuffer,
  KNIGHT_20_PALETTE,
  PALETTE_PRESETS,
  parsePaletteText,
  snapPalette,
  thinOutline,
  WARRIOR_KNIGHT_PALETTE,
} from './palette-snapper.ts';
import { measureSideviewFrame } from './sideview-quality.ts';
import { CRYPT_HALBERDIER_PALETTE_SPEC, SALLET_KNIGHT_PALETTE_SPEC } from './sideview-palettes.ts';
import { snapPixelGrid } from './pixel-snapper.ts';
import {
  formatPixelGridRuler,
  opaqueBoundingBox,
  PIXEL_GRID_LEGEND_CODES,
  renderCoordinateCrop,
  renderTriptych1x,
  type InspectionBackground,
} from './inspection.ts';
import {
  applySelout,
  drawCleanStroke,
  drawCurve,
  drawSymbolGrid,
  fillPolygon,
  resolveColor,
  setPixels,
  shadeForm,
  type AlphaMode,
  type BoundsRect,
  type FormShape,
} from './primitives.ts';

export interface WorkbenchImageArtifact {
  label: string;
  mimeType: 'image/png';
  dataBase64: string;
  filePath?: string;
}

export interface WorkbenchResult {
  data: Record<string, unknown>;
  images?: WorkbenchImageArtifact[];
}

export interface WorkbenchToolDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export interface WorkbenchEngineOptions {
  studioPort?: number;
}

const POINT_SCHEMA = {
  type: 'object',
  properties: {
    x: { type: 'number' },
    y: { type: 'number' },
  },
  required: ['x', 'y'],
};

const BOUNDS_SCHEMA = {
  type: 'object',
  properties: {
    x: { type: 'integer' },
    y: { type: 'integer' },
    w: { type: 'integer', minimum: 1 },
    h: { type: 'integer', minimum: 1 },
  },
  required: ['x', 'y', 'w', 'h'],
};

const TARGET_PROPS = {
  projectId: { type: 'string', description: 'ID dự án Pixel v2.' },
  asset: { type: ['string', 'integer'], description: 'ID, tên hoặc chỉ số (0-based) của asset. Mặc định asset đầu tiên.' },
  layer: { type: ['string', 'integer'], description: 'ID, tên hoặc chỉ số layer ảnh. Mặc định layer đầu tiên.' },
  frame: { type: ['string', 'integer'], description: 'ID hoặc chỉ số (0-based) của frame. Mặc định frame đầu tiên.' },
};

const DRAW_PROPS = {
  ...TARGET_PROPS,
  paletteLock: {
    anyOf: [{ type: 'boolean' }, { type: 'array', items: { type: ['string', 'number'] } }],
    description: 'Khóa màu vẽ vào palette của asset (true) hoặc bảng màu chỉ định.',
  },
};

export const WORKBENCH_TOOL_DEFINITIONS: readonly WorkbenchToolDefinition[] = [
  {
    name: 'list_projects',
    description: 'Liệt kê tất cả dự án LumaSprite Studio trong thư mục workspace.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'create_project',
    description: 'Tạo dự án pixel mới (trống, từ khuôn CC0 mannequin-64-4dir hoặc từ mẫu của dự án: ranger-96-side, ferryman-64-side, smith-64-side, bog-toad-48-side, mistfen-chest-32, mistfen-grass-16) và trả về thông tin projectId, assetId, layers, frames.',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        w: { type: 'integer', minimum: 1, maximum: 4096 },
        h: { type: 'integer', minimum: 1, maximum: 4096 },
        background: { type: ['string', 'number'] },
        kitId: {
          type: 'string',
          enum: ['ranger-96-side', 'mannequin-64-4dir', 'ferryman-64-side', 'smith-64-side', 'bog-toad-48-side', 'mistfen-chest-32', 'mistfen-grass-16'],
        },
      },
      required: ['name'],
    },
  },
  {
    name: 'get_project',
    description: 'Đọc cấu trúc chi tiết dự án (assets, layers, frames, tags, palette, metadata, opaqueBounds).',
    inputSchema: {
      type: 'object',
      properties: { projectId: { type: 'string' } },
      required: ['projectId'],
    },
  },
  {
    name: 'get_map',
    description: 'Đọc bản đồ ghép ô. Không truyền gì: liệt kê bản đồ, layer, tileset. Có tileset: ID từng ô kèm ảnh. Có map: mỗi layer là các hàng ký tự kèm legend và ảnh của vùng. Dấu chấm là trống, # là đất tự ghép cạnh, ký tự khác tra trong legend.',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string' },
        map: { type: 'string', description: 'ID hoặc tên bản đồ' },
        tileset: { type: 'string', description: 'ID hoặc tên tileset cần xem ô' },
        layer: { type: 'string', description: 'ID hoặc tên layer, bỏ trống để đọc mọi layer' },
        x: { type: 'integer', minimum: 0 },
        y: { type: 'integer', minimum: 0 },
        w: { type: 'integer', minimum: 1 },
        h: { type: 'integer', minimum: 1 },
        includeImage: { type: 'boolean', description: 'Kèm ảnh vùng đang đọc, mặc định true' },
      },
      required: ['projectId'],
    },
  },
  {
    name: 'edit_map',
    description: 'Sửa bản đồ ghép ô. paint: đặt ô bằng rows (hàng ký tự từ góc x, y, dùng cùng ký tự với get_map, dấu cách là giữ nguyên) hoặc cells (khối chữ nhật), cạnh đất tự ghép lại, lỗi một ô thì không ô nào đổi. create: tạo bản đồ. add_layer: thêm layer. Trả về vùng vừa sửa và ảnh.',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string' },
        action: { type: 'string', enum: ['paint', 'create', 'add_layer'] },
        map: { type: 'string', description: 'ID hoặc tên bản đồ (paint, add_layer)' },
        layer: { type: 'string', description: 'ID hoặc tên layer (paint)' },
        x: { type: 'integer', minimum: 0, description: 'Cột của ký tự đầu trong rows' },
        y: { type: 'integer', minimum: 0, description: 'Hàng của ký tự đầu trong rows' },
        rows: { type: 'array', items: { type: 'string' } },
        legend: { type: 'object', description: 'Ký tự sang ID ô, "terrain" hoặc "empty"' },
        cells: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              x: { type: 'integer', minimum: 0 },
              y: { type: 'integer', minimum: 0 },
              w: { type: 'integer', minimum: 1 },
              h: { type: 'integer', minimum: 1 },
              tile: { type: ['integer', 'string'], description: 'ID ô, "terrain" hoặc "empty"' },
            },
            required: ['x', 'y', 'tile'],
          },
        },
        tileset: { type: 'string', description: 'ID hoặc tên tileset (create, add_layer)' },
        name: { type: 'string', description: 'Tên bản đồ hoặc layer mới' },
        w: { type: 'integer', minimum: 1, description: 'Số cột (create)' },
        h: { type: 'integer', minimum: 1, description: 'Số hàng (create)' },
        mode: { type: 'string', enum: ['autotile', 'regular'] },
        includeImage: { type: 'boolean', description: 'Kèm ảnh vùng vừa sửa, mặc định true' },
      },
      required: ['projectId', 'action'],
    },
  },
  {
    name: 'manage_asset',
    description: 'Quản lý asset trong dự án: add, rename, delete, resize, set_palette, set_metadata.',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string' },
        action: { type: 'string', enum: ['add', 'rename', 'delete', 'resize', 'set_palette', 'set_metadata'] },
        asset: { type: ['string', 'integer'] },
        name: { type: 'string' },
        w: { type: 'integer', minimum: 1, maximum: 4096 },
        h: { type: 'integer', minimum: 1, maximum: 4096 },
        background: { type: ['string', 'number'] },
        kitId: { type: 'string' },
        mode: { type: 'string', enum: ['canvas', 'scale'] },
        anchorX: { type: 'number' },
        anchorY: { type: 'number' },
        palette: { type: 'array', items: { type: ['string', 'number'] } },
        metadata: { type: 'object' },
      },
      required: ['projectId', 'action'],
    },
  },
  {
    name: 'manage_layer',
    description: 'Quản lý layer của asset: add, rename, delete, set_visible, set_opacity, set_locked, reorder, clear.',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string' },
        asset: { type: ['string', 'integer'] },
        layer: { type: ['string', 'integer'] },
        action: {
          type: 'string',
          enum: ['add', 'rename', 'delete', 'set_visible', 'set_opacity', 'set_locked', 'reorder', 'clear'],
        },
        name: { type: 'string' },
        visible: { type: 'boolean' },
        opacity: { type: 'integer', minimum: 0, maximum: 255 },
        locked: { type: 'boolean' },
        index: { type: 'integer', minimum: 0 },
        frame: { type: ['string', 'integer'] },
      },
      required: ['projectId', 'action'],
    },
  },
  {
    name: 'manage_frame',
    description: 'Quản lý frame và animation tag: add, duplicate, delete, set_duration, set_tag, delete_tag.',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string' },
        asset: { type: ['string', 'integer'] },
        frame: { type: ['string', 'integer'] },
        action: {
          type: 'string',
          enum: ['add', 'duplicate', 'delete', 'set_duration', 'set_tag', 'delete_tag'],
        },
        mode: { type: 'string', enum: ['blank', 'copy', 'linked'] },
        duration: { type: 'integer', minimum: 1, maximum: 60000 },
        tagId: { type: 'string' },
        tagName: { type: 'string' },
        fromFrame: { type: ['string', 'integer'] },
        toFrame: { type: ['string', 'integer'] },
        direction: { type: 'string', enum: ['forward', 'reverse', 'ping-pong'] },
        loop: { type: 'boolean' },
      },
      required: ['projectId', 'action'],
    },
  },
  {
    name: 'draw_clean_stroke',
    description: 'Vẽ đường nét pixel tự động khử góc chữ L dư (pixel-perfect) trên cel của layer/frame.',
    inputSchema: {
      type: 'object',
      properties: {
        ...DRAW_PROPS,
        points: { type: 'array', minItems: 1, items: POINT_SCHEMA },
        color: { type: ['string', 'number'] },
        brushSize: { type: 'integer', minimum: 1, maximum: 64 },
        round: { type: 'boolean' },
        mirrorX: { type: 'boolean' },
        mirrorY: { type: 'boolean' },
        alphaMode: { type: 'string', enum: ['replace', 'over'] },
      },
      required: ['projectId', 'points', 'color'],
    },
  },
  {
    name: 'draw_curve',
    description: 'Vẽ đường cong Bézier / Catmull-Rom mượt chuẩn pixel, tự động khử răng cưa góc chữ L.',
    inputSchema: {
      type: 'object',
      properties: {
        ...DRAW_PROPS,
        controlPoints: { type: 'array', minItems: 2, items: POINT_SCHEMA },
        color: { type: ['string', 'number'] },
        closed: { type: 'boolean' },
        brushSize: { type: 'integer', minimum: 1, maximum: 64 },
        mirrorX: { type: 'boolean' },
        alphaMode: { type: 'string', enum: ['replace', 'over'] },
      },
      required: ['projectId', 'controlPoints', 'color'],
    },
  },
  {
    name: 'fill_polygon',
    description: 'Tô đặc đa giác bằng scanline chính xác theo tâm pixel, tùy chọn viền ngoài pixel-perfect.',
    inputSchema: {
      type: 'object',
      properties: {
        ...DRAW_PROPS,
        vertices: { type: 'array', minItems: 3, items: POINT_SCHEMA },
        color: { type: ['string', 'number'] },
        outlineColor: { type: ['string', 'number'] },
        preserveExisting: { type: 'boolean' },
        alphaMode: { type: 'string', enum: ['replace', 'over'] },
      },
      required: ['projectId', 'vertices', 'color'],
    },
  },
  {
    name: 'shade_form',
    description: 'Đổ khối sáng-tối theo pháp tuyến hình học (sphere, cylinder, capsule, box) với nguồn sáng trên-trái.',
    inputSchema: {
      type: 'object',
      properties: {
        ...DRAW_PROPS,
        shape: { type: 'string', enum: ['sphere', 'cylinder-v', 'cylinder-h', 'capsule', 'box'] },
        x: { type: 'integer' },
        y: { type: 'integer' },
        w: { type: 'integer', minimum: 1 },
        h: { type: 'integer', minimum: 1 },
        ramp: { type: 'array', minItems: 2, items: { type: ['string', 'number'] } },
        light: {
          type: 'object',
          properties: { x: { type: 'number' }, y: { type: 'number' }, z: { type: 'number' } },
        },
        onlyExistingOpaque: { type: 'boolean' },
        dither: { type: 'string', enum: ['none', 'bayer2x2'] },
        rimColor: { type: ['string', 'number'] },
      },
      required: ['projectId', 'shape', 'x', 'y', 'w', 'h', 'ramp'],
    },
  },
  {
    name: 'apply_selout',
    description: 'Tự động tạo viền chọn lọc 1px (selective outline) đổi màu theo hướng sáng trên-trái, không tạo double-outline.',
    inputSchema: {
      type: 'object',
      properties: {
        ...DRAW_PROPS,
        mode: { type: 'string', enum: ['outer', 'inner'] },
        connectivity: { type: 'integer', enum: [4, 8] },
        light: POINT_SCHEMA,
        darkColor: { type: ['string', 'number'] },
        midColor: { type: ['string', 'number'] },
        lightColor: { type: ['string', 'number'] },
        useAssetPalette: { type: 'boolean' },
        bounds: BOUNDS_SCHEMA,
      },
      required: ['projectId'],
    },
  },
  {
    name: 'draw_pixels',
    description: 'Chấm pixel chính xác theo mảng tọa độ [{x,y,color}] hoặc lưới ký tự ASCII (symbolGrid) để tỉa chi tiết 1×.',
    inputSchema: {
      type: 'object',
      properties: {
        ...DRAW_PROPS,
        pixels: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              x: { type: 'integer' },
              y: { type: 'integer' },
              color: { type: ['string', 'number'] },
            },
            required: ['x', 'y', 'color'],
          },
        },
        symbolGrid: {
          type: 'object',
          properties: {
            x: { type: 'integer' },
            y: { type: 'integer' },
            rows: { type: 'array', items: { type: 'string' } },
            legend: { type: 'object' },
          },
          required: ['x', 'y', 'rows', 'legend'],
        },
        alphaMode: { type: 'string', enum: ['replace', 'over'] },
      },
      required: ['projectId'],
    },
  },
  {
    name: 'draw_batch',
    description: 'Thực thi một chuỗi lệnh vẽ/tô/đổ bóng/selout trong cùng 1 revision nguyên tử và lưu ngay lên PixelStore.',
    inputSchema: {
      type: 'object',
      properties: {
        ...DRAW_PROPS,
        label: { type: 'string' },
        ops: {
          type: 'array',
          minItems: 1,
          items: {
            type: 'object',
            properties: {
              op: {
                type: 'string',
                enum: ['draw_clean_stroke', 'draw_curve', 'fill_polygon', 'shade_form', 'apply_selout', 'draw_pixels'],
              },
              layer: { type: ['string', 'integer'] },
              frame: { type: ['string', 'integer'] },
              paletteLock: DRAW_PROPS.paletteLock,
            },
            required: ['op'],
          },
        },
      },
      required: ['projectId', 'ops'],
    },
  },
  {
    name: 'get_pixels',
    description: 'Đọc pixel dưới dạng grid_ruler với bảng màu và thước tọa độ tuyệt đối.',
    inputSchema: {
      type: 'object',
      properties: {
        ...TARGET_PROPS,
        layer: { type: ['string', 'integer'], description: 'Chọn một layer ảnh. Bỏ trống để đọc ảnh ghép các layer đang hiển thị.' },
        x: { type: 'integer' },
        y: { type: 'integer' },
        width: { type: 'integer' },
        height: { type: 'integer' },
      },
      required: ['projectId'],
    },
  },
  {
    name: 'lint_craft',
    description: 'Quét lỗi kỹ thuật pixel (orphan, jaggy, banding, double-outline, night-contrast) trả về mảng tọa độ [x,y] cụ thể.',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string' },
        asset: { type: ['string', 'integer'] },
        frame: { type: ['string', 'integer'] },
        layer: { type: ['string', 'integer'] },
        profile: { type: 'string', enum: ['default', 'sideview-platformer'] },
        character: { type: 'string', enum: ['knight', 'halberdier'] },
        footY: { type: 'integer', minimum: 1, maximum: 4096 },
      },
      required: ['projectId'],
    },
  },
  {
    name: 'render_inspection',
    description: 'Kết xuất ảnh kiểm tra: dải 1× (Ngày / Đêm / Checker) và ảnh crop phóng đại 16× có thước tọa độ [x,y] + viền lỗi Linter.',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string' },
        asset: { type: ['string', 'integer'] },
        frame: { type: ['string', 'integer'] },
        crop: BOUNDS_SCHEMA,
        scale: { type: 'integer', minimum: 4, maximum: 24 },
        background: { type: 'string', enum: ['checker', 'day', 'night'] },
        includeLint: { type: 'boolean' },
        outDir: { type: 'string' },
        includeBase64: { type: 'boolean' },
      },
      required: ['projectId'],
    },
  },
  {
    name: 'export_asset',
    description: 'Xuất asset/animation từ Studio ra file PNG, GIF, Strip ZIP, Atlas ZIP hoặc Backup ZIP.',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string' },
        format: { type: 'string', enum: ['png', 'gif', 'strip', 'atlas', 'zip'] },
        outFile: { type: 'string' },
        asset: { type: ['string', 'integer'] },
        frame: { type: ['string', 'integer'] },
        tagId: { type: 'string' },
        selected: { type: 'array', items: { type: 'string' } },
      },
      required: ['projectId', 'format', 'outFile'],
    },
  },
  {
    name: 'rig_pose',
    description: 'Dựng 1 frame Mannequin 2D theo 4 hướng, 6 dáng cầm tay (Hand Grip), IK chân và RotSprite.',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string' },
        asset: { type: ['string', 'integer'] },
        frame: { type: ['string', 'integer'] },
        dir: { type: 'string', enum: [...MANNEQUIN_DIRECTIONS] },
        handGrip: { type: 'string', enum: [...HAND_GRIP_POSES] },
        bobY: { type: 'number' },
        stridePhase: { type: 'number', minimum: 0, maximum: 1 },
        armSwingDeg: { type: 'number' },
        weaponAngleDeg: { type: 'number' },
        secondaryLagX: { type: 'number' },
        secondaryLagY: { type: 'number' },
        binaryShadow: { type: 'boolean' },
        clearPolish: { type: 'boolean' },
      },
      required: ['projectId'],
    },
  },
  {
    name: 'rig_generate_cycle',
    description: 'Sinh chuỗi animation Idle (4f), Walk (8f) hoặc Slash (6f) 4 hướng cho Knight 2D có IK khóa sàn và 2-tone smear.',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string' },
        asset: { type: ['string', 'integer'] },
        cycle: { type: 'string', enum: ['idle', 'walk', 'slash', 'all'] },
        directions: { type: 'array', items: { type: 'string', enum: [...MANNEQUIN_DIRECTIONS] } },
        handGrip: { type: 'string', enum: [...HAND_GRIP_POSES] },
        replaceFrames: { type: 'boolean' },
        binaryShadow: { type: 'boolean' },
        squashStretch: { type: 'boolean' },
        afterimage: { type: 'boolean' },
        clearPolish: { type: 'boolean' },
      },
      required: ['projectId'],
    },
  },
  {
    name: 'sculta_bake',
    description: 'Bake nhân vật Knight 3D từ Sculta (.glb) qua Ortho 3/4 G-Buffer & hậu kỳ Pixel Craft chuẩn Warrior-V1.3 (alpha 0/255).',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string' },
        asset: { type: ['string', 'integer'] },
        action: { type: 'string', enum: Object.keys(SCULTA_FRAME_COUNTS) },
        character: { type: 'string', enum: ['knight', 'halberdier'] },
        viewProfile: { type: 'string', enum: ['topdown-4dir', 'sideview-platformer'] },
        directions: { type: 'array', items: { type: 'string', enum: [...MANNEQUIN_DIRECTIONS] } },
        frameCount: { type: 'integer', minimum: 1, maximum: 64 },
        durationMs: { type: 'integer', minimum: 20, maximum: 5000 },
        replaceFrames: { type: 'boolean' },
        rebuildRig: { type: 'boolean' },
        supersample: { type: 'integer', enum: [1, 2] },
        edgeStyle: { type: 'string', enum: ['warrior-selout', 'ink-outline'] },
        headStyle: { type: 'string', enum: ['open-sallet', 'closed-visor', 'unhelmed'] },
        clusterClean: { type: 'boolean' },
        temporalStabilize: { type: 'boolean' },
        clearPolish: { type: 'boolean' },
      },
      required: ['projectId'],
    },
  },
  {
    name: 'snap_palette',
    description: 'Ánh xạ màu bằng OKLab / thứ bậc độ sáng về bảng màu chuẩn (knight-20, pico8, gameboy, .hex Lospec hoặc asset mẫu).',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string' },
        asset: { type: ['string', 'integer'] },
        layer: { type: ['string', 'integer'] },
        frame: { type: ['string', 'integer'] },
        allFrames: { type: 'boolean' },
        preset: { type: 'string', enum: ['knight-20', 'pico8', 'gameboy'] },
        palette: { type: 'array', items: { type: ['string', 'number'] } },
        paletteFile: { type: 'string' },
        mode: { type: 'string', enum: ['nearest-oklab', 'ramp-lightness'] },
        dither: { type: 'string', enum: ['none', 'bayer2x2'] },
        cleanMixels: { type: 'boolean' },
      },
      required: ['projectId'],
    },
  },
  {
    name: 'clean_mixels',
    description: 'Khử nhiễu pixel đơn lẻ độ tương phản thấp mà vẫn bảo vệ viền tối và điểm lóe sáng.',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string' },
        asset: { type: ['string', 'integer'] },
        layer: { type: ['string', 'integer'] },
        frame: { type: ['string', 'integer'] },
        allFrames: { type: 'boolean' },
        maxContrastOklab: { type: 'number', minimum: 0.01, maximum: 1 },
        passes: { type: 'integer', minimum: 1, maximum: 6 },
        thinOutline: { type: 'boolean' },
        maxOutlineLuma: { type: 'number' },
        maxThinLayers: { type: 'integer', minimum: 0 },
      },
      required: ['projectId'],
    },
  },
  {
    name: 'snap_pixel_grid',
    description: 'Phát hiện lưới pixel bị kéo nhòe hoặc nhập file PNG ngoài, căn chỉnh về lưới nguyên + alpha nhị phân 0/255.',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string' },
        asset: { type: ['string', 'integer'] },
        layer: { type: ['string', 'integer'] },
        frame: { type: ['string', 'integer'] },
        inputFile: { type: 'string' },
        targetW: { type: 'integer', minimum: 1, maximum: 512 },
        targetH: { type: 'integer', minimum: 1, maximum: 512 },
        preset: { type: 'string', enum: ['knight-20', 'pico8', 'gameboy'] },
        palette: { type: 'array', items: { type: ['string', 'number'] } },
        paletteMode: { type: 'string', enum: ['nearest-oklab', 'ramp-lightness'] },
        cleanMixels: { type: 'boolean' },
      },
      required: ['projectId'],
    },
  },
  {
    name: 'generate_normal_map',
    description: 'Sinh ảnh Normal Map OpenGL/DirectX (_n.png) từ các layer riêng biệt của asset cho đèn động 2D Unity URP / Godot.',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string' },
        asset: { type: ['string', 'integer'] },
        frame: { type: ['string', 'integer'] },
        mode: { type: 'string', enum: ['frame', 'strip'] },
        strength: { type: 'number', minimum: 0.1, maximum: 8 },
        reliefWeight: { type: 'number', minimum: 0, maximum: 2 },
        convention: { type: 'string', enum: ['opengl', 'directx'] },
        outFile: { type: 'string' },
        includeBase64: { type: 'boolean' },
      },
      required: ['projectId'],
    },
  },
];

function asObject(val: unknown, label: string): Record<string, unknown> {
  if (!val || typeof val !== 'object' || Array.isArray(val)) {
    throw new Error(`${label} phải là một object.`);
  }
  return val as Record<string, unknown>;
}

function asPoints(val: unknown, label: string): Point[] {
  if (!Array.isArray(val)) throw new Error(`${label} phải là mảng điểm {x, y}.`);
  return val.map((item, idx) => {
    const o = asObject(item, `${label}[${idx}]`);
    const x = Number(o.x);
    const y = Number(o.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      throw new Error(`${label}[${idx}] thiếu tọa độ x/y hợp lệ.`);
    }
    return { x, y };
  });
}

function asBounds(val: unknown): BoundsRect | undefined {
  if (val === undefined) return undefined;
  const o = asObject(val, 'bounds');
  const x = Number(o.x);
  const y = Number(o.y);
  const w = Number(o.w);
  const h = Number(o.h);
  if (![x, y, w, h].every(Number.isFinite) || w < 1 || h < 1) {
    throw new Error('bounds cần {x, y, w >= 1, h >= 1}.');
  }
  return { x: Math.floor(x), y: Math.floor(y), w: Math.floor(w), h: Math.floor(h) };
}

function buildPaletteLock(asset: PixelAsset, raw: unknown): PaletteLock | null {
  if (raw === true) return createPaletteLock(asset.palette);
  if (Array.isArray(raw)) return createPaletteLock(raw.map(c => resolveColor(c as string | number)));
  return null;
}

function inspectionImage(asset: PixelAsset, frame: PixelFrame, layer?: PixelLayer): Img {
  return layer ? new Img(asset.w, asset.h, celFor(asset, layer.id, frame.id)?.data) : composite(asset, frame.id);
}

function summarizeAsset(asset: PixelAsset): Record<string, unknown> {
  const firstFrame = asset.frames[0];
  const comp = firstFrame ? composite(asset, firstFrame.id) : undefined;
  return {
    id: asset.id,
    name: asset.name,
    w: asset.w,
    h: asset.h,
    paletteCount: asset.palette.length,
    palette: asset.palette.map(c => toHex(c)),
    layers: asset.layers.map((l, index) => ({
      index,
      id: l.id,
      name: l.name,
      type: l.type,
      parent: l.parent,
      visible: l.visible,
      locked: l.locked,
      opacity: l.opacity,
    })),
    frames: asset.frames.map((f, index) => ({
      index,
      id: f.id,
      duration: f.duration,
    })),
    tags: asset.tags,
    metadata: asset.metadata,
    opaqueBounds: comp ? opaqueBoundingBox(comp) : null,
  };
}

const picture = (label: string, draw: () => Img, args: Record<string, unknown>): Pick<WorkbenchResult, 'images'> =>
  args.includeImage === false ? {} : { images: [{ label, mimeType: 'image/png', dataBase64: encodePng(draw()).toString('base64') }] };

export class WorkbenchEngine {
  readonly root: string;
  private readonly store: PixelStore;
  private readonly studioPort: number;

  constructor(root: string, options: WorkbenchEngineOptions = {}) {
    this.root = resolve(root);
    mkdirSync(this.root, { recursive: true });
    this.store = new PixelStore(this.root);
    this.studioPort = options.studioPort ?? Number(process.env.LUMASPRITE_STUDIO_PORT || 4321);
  }

  /** The store keeps map cells apart from the project; this brings in the ones of a single map. */
  private loadMap(projectId: string, ref: unknown): PixelDocument {
    const doc = this.store.load(projectId, true);
    if (ref !== undefined) for (const layer of findMap(doc, ref).layers) for (const id of Object.values(layer.chunks)) {
      const cells = doc.studio!.resources![id];
      if (cells.blob) cells.data = this.store.resourceStore(doc.id).read({ ...cells, blob: cells.blob });
    }
    return doc;
  }

  private resolveAsset(doc: PixelDocument, ref?: unknown): PixelAsset {
    if (ref === undefined || ref === '') {
      if (!doc.assets.length) throw new Error('Dự án chưa có asset nào.');
      return doc.assets[0];
    }
    if (typeof ref === 'number' && Number.isInteger(ref)) {
      const a = doc.assets[ref];
      if (!a) throw new Error(`Không tìm thấy asset ở vị trí ${ref}.`);
      return a;
    }
    if (typeof ref === 'string') {
      const byId = doc.assets.find(a => a.id === ref);
      if (byId) return byId;
      const byName = doc.assets.find(a => a.name === ref);
      if (byName) return byName;
    }
    throw new Error(`Không tìm thấy asset: ${String(ref)}`);
  }

  private resolveLayer(asset: PixelAsset, ref?: unknown, requireImage = true): PixelLayer {
    let layer: PixelLayer | undefined;
    if (ref === undefined || ref === '') {
      layer = asset.layers.find(l => !requireImage || l.type === 'image');
    } else if (typeof ref === 'number' && Number.isInteger(ref)) {
      layer = asset.layers[ref];
    } else if (typeof ref === 'string') {
      layer = asset.layers.find(l => l.id === ref) ?? asset.layers.find(l => l.name === ref);
    }
    if (!layer) throw new Error(`Không tìm thấy layer: ${String(ref ?? 'default')}`);
    if (requireImage && layer.type !== 'image') {
      throw new Error(`Layer "${layer.name}" là nhóm (group), cần chọn layer ảnh.`);
    }
    return layer;
  }

  private resolveFrame(asset: PixelAsset, ref?: unknown): PixelFrame {
    if (ref === undefined || ref === '') {
      if (!asset.frames.length) throw new Error('Asset chưa có frame nào.');
      return asset.frames[0];
    }
    if (typeof ref === 'number' && Number.isInteger(ref)) {
      const f = asset.frames[ref];
      if (!f) throw new Error(`Không tìm thấy frame ở vị trí ${ref}.`);
      return f;
    }
    if (typeof ref === 'string') {
      const f = asset.frames.find(item => item.id === ref);
      if (f) return f;
    }
    throw new Error(`Không tìm thấy frame: ${String(ref)}`);
  }

  private async notifyStudio(event: Record<string, unknown>): Promise<void> {
    if (!Number.isInteger(this.studioPort) || this.studioPort < 1 || this.studioPort > 65535) return;
    const origin = `http://127.0.0.1:${this.studioPort}`;
    try {
      await fetch(`${origin}/api/studio/workbench-event`, {
        method: 'POST',
        headers: {
          origin,
          'content-type': 'application/json',
        },
        body: JSON.stringify(event),
        signal: AbortSignal.timeout(500),
      });
    } catch {
      // Studio server might not be running during headless CLI/MCP authoring; ignore cleanly.
    }
  }

  private applyDrawOp(
    asset: PixelAsset,
    layer: PixelLayer,
    frame: PixelFrame,
    op: string,
    args: Record<string, unknown>,
    lock = buildPaletteLock(asset, args.paletteLock),
  ): Record<string, unknown> {
    const cel = celFor(asset, layer.id, frame.id, true)!;
    if (!cel.data) throw new Error('Cel chưa được hydrate trước khi vẽ.');
    // Clone buffer and clear stale content-hash blob reference before saving.
    const before = cel.data;
    const pixels = before.slice();
    cel.data = pixels;
    delete cel.blob;

    function finish(outcome: Record<string, unknown>): Record<string, unknown> {
      if (lock) {
        for (let i = 0; i < pixels.length; i++) {
          if (pixels[i] !== before[i] && (pixels[i] & 255) > 0) pixels[i] = lock.map(pixels[i]);
        }
        if (lock.changes().length) outcome.paletteLockChanges = lock.describeChanges();
      }
      return outcome;
    }

    const alphaMode = (args.alphaMode === 'over' ? 'over' : 'replace') as AlphaMode;

    if (op === 'draw_clean_stroke') {
      const points = asPoints(args.points, 'points');
      const color = resolveColor(args.color as string | number);
      const res = drawCleanStroke(cel.data, asset.w, asset.h, points, color, {
        brushSize: typeof args.brushSize === 'number' ? args.brushSize : 1,
        round: !!args.round,
        mirrorX: !!args.mirrorX,
        mirrorY: !!args.mirrorY,
        alphaMode,
      });
      return finish({ op, pixelsWritten: res.pixelsWritten, pathLength: res.points.length });
    }

    if (op === 'draw_curve') {
      const controlPoints = asPoints(args.controlPoints, 'controlPoints');
      const color = resolveColor(args.color as string | number);
      const res = drawCurve(cel.data, asset.w, asset.h, controlPoints, color, {
        closed: !!args.closed,
        brushSize: typeof args.brushSize === 'number' ? args.brushSize : 1,
        mirrorX: !!args.mirrorX,
        alphaMode,
      });
      return finish({ op, pixelsWritten: res.pixelsWritten, pathLength: res.points.length });
    }

    if (op === 'fill_polygon') {
      const vertices = asPoints(args.vertices, 'vertices');
      const color = resolveColor(args.color as string | number);
      const outlineColor =
        args.outlineColor !== undefined ? resolveColor(args.outlineColor as string | number) : undefined;
      const res = fillPolygon(cel.data, asset.w, asset.h, vertices, color, {
        outlineColor,
        preserveExisting: !!args.preserveExisting,
        alphaMode,
      });
      return finish({ op, pixelsWritten: res.pixelsWritten, bounds: res.bounds });
    }

    if (op === 'shade_form') {
      const shape = String(args.shape) as FormShape;
      if (!['sphere', 'cylinder-v', 'cylinder-h', 'capsule', 'box'].includes(shape)) {
        throw new Error(`Hình khối shade_form không hợp lệ: ${shape}`);
      }
      if (!Array.isArray(args.ramp) || args.ramp.length < 2) {
        throw new Error('shade_form cần ramp ít nhất 2 màu.');
      }
      const ramp = args.ramp.map(c => resolveColor(c as string | number));
      const lightObj = args.light !== undefined ? asObject(args.light, 'light') : undefined;
      const light = lightObj
        ? {
            x: Number(lightObj.x),
            y: Number(lightObj.y),
            z: lightObj.z !== undefined ? Number(lightObj.z) : 0.42,
          }
        : undefined;
      const rimColor = args.rimColor !== undefined ? resolveColor(args.rimColor as string | number) : undefined;
      const res = shadeForm(cel.data, asset.w, asset.h, {
        shape,
        x: Math.round(Number(args.x)),
        y: Math.round(Number(args.y)),
        w: Math.round(Number(args.w)),
        h: Math.round(Number(args.h)),
        ramp,
        light,
        onlyExistingOpaque: !!args.onlyExistingOpaque,
        dither: args.dither === 'bayer2x2' ? 'bayer2x2' : 'none',
        rimColor,
      });
      return finish({ op, pixelsWritten: res.pixelsWritten, rampUsage: res.rampUsage });
    }

    if (op === 'apply_selout') {
      const lightObj = args.light !== undefined ? asObject(args.light, 'light') : undefined;
      const res = applySelout(cel.data, asset.w, asset.h, {
        mode: args.mode === 'inner' ? 'inner' : 'outer',
        connectivity: args.connectivity === 8 ? 8 : 4,
        light: lightObj ? { x: Number(lightObj.x), y: Number(lightObj.y) } : undefined,
        darkColor: args.darkColor !== undefined ? resolveColor(args.darkColor as string | number) : undefined,
        midColor: args.midColor !== undefined ? resolveColor(args.midColor as string | number) : undefined,
        lightColor: args.lightColor !== undefined ? resolveColor(args.lightColor as string | number) : undefined,
        palette: args.useAssetPalette ? asset.palette : undefined,
        bounds: asBounds(args.bounds),
      });
      return finish({ op, pixelsWritten: res.pixelsWritten });
    }

    if (op === 'draw_pixels') {
      let totalWritten = 0;
      if (Array.isArray(args.pixels) && args.pixels.length > 0) {
        const patches = args.pixels.map((item, idx) => {
          const o = asObject(item, `pixels[${idx}]`);
          return {
            x: Math.round(Number(o.x)),
            y: Math.round(Number(o.y)),
            color: resolveColor(o.color as string | number),
          };
        });
        totalWritten += setPixels(cel.data, asset.w, asset.h, patches, { alphaMode }).pixelsWritten;
      }
      if (args.symbolGrid !== undefined) {
        const grid = asObject(args.symbolGrid, 'symbolGrid');
        if (!Array.isArray(grid.rows)) throw new Error('symbolGrid.rows phải là mảng chuỗi.');
        const legend = asObject(grid.legend, 'symbolGrid.legend') as Record<string, string | number>;
        totalWritten += drawSymbolGrid(
          cel.data,
          asset.w,
          asset.h,
          Math.round(Number(grid.x ?? 0)),
          Math.round(Number(grid.y ?? 0)),
          grid.rows.map(String),
          legend,
          { alphaMode },
        ).pixelsWritten;
      }
      return finish({ op, pixelsWritten: totalWritten });
    }

    throw new Error(`Lệnh vẽ không hỗ trợ: ${op}`);
  }

  async execute(op: string, rawArgs: Record<string, unknown> = {}): Promise<WorkbenchResult> {
    const args = asObject(rawArgs, 'args');

    if (op === 'list_projects') {
      const projects = this.store.list();
      return { data: { projects } };
    }

    if (op === 'create_project') {
      const name = String(args.name ?? '').trim();
      if (!name || name.length > 100) throw new Error('Tên dự án cần 1–100 ký tự.');
      let saved: PixelDocument;
      if (args.kitId) {
        const doc = buildStarterDocument(String(args.kitId) as StarterKitId, name);
        saved = this.store.create(name, doc.assets[0].w, doc.assets[0].h, 0, doc);
      } else {
        const w = args.w !== undefined ? Math.round(Number(args.w)) : 64;
        const h = args.h !== undefined ? Math.round(Number(args.h)) : 64;
        const bg = args.background !== undefined ? resolveColor(args.background as string | number) : 0;
        const doc = newDocument(name, w, h, bg);
        saved = this.store.create(name, w, h, bg, doc);
      }
      const hydrated = this.store.load(saved.id, true);
      await this.notifyStudio({
        type: 'workbench-op',
        op,
        projectId: hydrated.id,
        revision: hydrated.revision,
        summary: `Tạo dự án ${hydrated.name}`,
      });
      return {
        data: {
          projectId: hydrated.id,
          name: hydrated.name,
          revision: hydrated.revision,
          assets: hydrated.assets.map(summarizeAsset),
        },
      };
    }

    const projectId = String(args.projectId ?? '').trim();
    if (!projectId) throw new Error('Thiếu projectId.');

    if (op === 'get_project') {
      const doc = this.store.load(projectId, true);
      return {
        data: {
          projectId: doc.id,
          name: doc.name,
          revision: doc.revision,
          assets: doc.assets.map(summarizeAsset),
          ...(doc.studio?.mapIndex && { maps: Object.values(doc.studio.mapIndex).map(m => ({ id: m.id, name: m.name, w: m.w, h: m.h })) }),
        },
      };
    }

    if (op === 'get_map') {
      const doc = this.loadMap(projectId, args.map);
      if (args.tileset !== undefined) {
        const { img, data } = readTileset(doc, args.tileset);
        return { data: { projectId: doc.id, revision: doc.revision, ...data }, ...picture('tileset', () => img, args) };
      }
      if (args.map === undefined) return { data: { projectId: doc.id, revision: doc.revision, ...listMaps(doc) } };
      const { map, area, data } = readMap(doc, args);
      return { data: { projectId: doc.id, revision: doc.revision, ...data }, ...picture('map-region', () => drawMap(doc, map.id, area), args) };
    }

    if (op === 'edit_map') {
      let doc = this.loadMap(projectId, args.action === 'create' ? undefined : args.map);
      const action = String(args.action ?? '');
      const { map, area, changed, layerId } = editMap(doc, args);
      if (action !== 'paint' || changed) {
        validateDocument(doc);
        this.store.save(doc.id, doc.revision, doc, `Workbench edit_map (${action})`);
        doc = this.loadMap(projectId, map.id);
        await this.notifyStudio({ type: 'pixel-saved', projectId: doc.id, revision: doc.revision });
        await this.notifyStudio({ type: 'workbench-op', op, action, projectId: doc.id, revision: doc.revision, mapId: map.id });
      }
      const read = area.w * area.h <= MAX_AGENT_CELLS ? readMap(doc, { map: map.id, layer: layerId, ...area }).data : { map: { id: map.id, name: map.name, w: map.w, h: map.h }, layerId };
      return { data: { projectId: doc.id, revision: doc.revision, changed, ...read }, ...(action === 'paint' && picture('map-region', () => drawMap(doc, map.id, area), args)) };
    }

    if (op === 'manage_asset') {
      const doc = this.store.load(projectId, true);
      const action = String(args.action ?? '');
      let targetAsset: PixelAsset | undefined;

      if (action === 'add') {
        const name = String(args.name ?? `Sprite ${doc.assets.length + 1}`).trim();
        if (args.kitId) {
          targetAsset = buildStarterAsset(String(args.kitId) as StarterKitId);
          targetAsset.name = name;
        } else {
          const w = args.w !== undefined ? Math.round(Number(args.w)) : 64;
          const h = args.h !== undefined ? Math.round(Number(args.h)) : 64;
          const bg = args.background !== undefined ? resolveColor(args.background as string | number) : 0;
          targetAsset = newAsset(name, w, h, bg);
        }
        doc.assets.push(targetAsset);
        if (args.kitId) fileStarterAsset(doc, targetAsset, args.kitId as StarterKitId);
      } else {
        targetAsset = this.resolveAsset(doc, args.asset);
        if (action === 'rename') {
          const name = String(args.name ?? '').trim();
          if (!name) throw new Error('Tên asset mới không được rỗng.');
          targetAsset.name = name;
        } else if (action === 'delete') {
          if (doc.assets.length <= 1) throw new Error('Cần giữ ít nhất 1 asset trong dự án.');
          const cleaned = removeAssetLibraryAndReferences(doc, [targetAsset.id]);
          if (cleaned.studio) doc.studio = cleaned.studio;
          doc.assets = doc.assets.filter(a => a.id !== targetAsset!.id);
          targetAsset = doc.assets[0];
        } else if (action === 'resize') {
          const w = Math.round(Number(args.w));
          const h = Math.round(Number(args.h));
          const mode = args.mode === 'scale' ? 'scale' : 'canvas';
          const anchorX = args.anchorX !== undefined ? Number(args.anchorX) : 0.5;
          const anchorY = args.anchorY !== undefined ? Number(args.anchorY) : 0.5;
          resizeAsset(targetAsset, w, h, mode, anchorX, anchorY);
        } else if (action === 'set_palette') {
          if (!Array.isArray(args.palette)) throw new Error('palette phải là mảng màu.');
          targetAsset.palette = args.palette.map(c => resolveColor(c as string | number));
        } else if (action === 'set_metadata') {
          const meta = asObject(args.metadata, 'metadata');
          validateMetadata({ [targetAsset.id]: meta as PixelAsset['metadata'] });
          targetAsset.metadata = meta as PixelAsset['metadata'];
        } else {
          throw new Error(`manage_asset action không hợp lệ: ${action}`);
        }
      }

      validateDocument(doc);
      const saved = this.store.save(doc.id, doc.revision, doc, `Workbench manage_asset (${action})`);
      await this.notifyStudio({ type: 'pixel-saved', projectId: saved.id, revision: saved.revision });
      await this.notifyStudio({
        type: 'workbench-op',
        op,
        action,
        projectId: saved.id,
        revision: saved.revision,
        assetId: targetAsset.id,
      });
      const reloaded = this.store.load(saved.id, true);
      return {
        data: {
          projectId: reloaded.id,
          revision: reloaded.revision,
          asset: summarizeAsset(this.resolveAsset(reloaded, targetAsset.id)),
        },
      };
    }

    if (op === 'manage_layer') {
      const doc = this.store.load(projectId, true);
      const asset = this.resolveAsset(doc, args.asset);
      const action = String(args.action ?? '');

      if (action === 'add') {
        const layer = newLayer(String(args.name ?? `Layer ${asset.layers.length + 1}`).trim(), 'image');
        asset.layers.push(layer);
      } else {
        const layer = this.resolveLayer(asset, args.layer, false);
        if (action === 'rename') {
          layer.name = String(args.name ?? '').trim();
        } else if (action === 'set_visible') {
          layer.visible = Boolean(args.visible);
        } else if (action === 'set_opacity') {
          layer.opacity = Math.max(0, Math.min(255, Math.round(Number(args.opacity))));
        } else if (action === 'set_locked') {
          layer.locked = Boolean(args.locked);
        } else if (action === 'delete') {
          if (asset.layers.length <= 1) throw new Error('Cần giữ ít nhất 1 layer.');
          asset.layers = asset.layers.filter(l => l.id !== layer.id);
          collectCels(asset);
        } else if (action === 'reorder') {
          const targetIdx = Math.max(0, Math.min(asset.layers.length - 1, Math.round(Number(args.index ?? 0))));
          const curIdx = asset.layers.indexOf(layer);
          asset.layers.splice(curIdx, 1);
          asset.layers.splice(targetIdx, 0, layer);
        } else if (action === 'clear') {
          if (layer.type !== 'image') throw new Error('Chỉ xóa nội dung trên layer ảnh.');
          const frame = this.resolveFrame(asset, args.frame);
          delete layer.cels[frame.id];
          collectCels(asset);
        } else {
          throw new Error(`manage_layer action không hợp lệ: ${action}`);
        }
      }

      validateDocument(doc);
      const saved = this.store.save(doc.id, doc.revision, doc, `Workbench manage_layer (${action})`);
      await this.notifyStudio({ type: 'pixel-saved', projectId: saved.id, revision: saved.revision });
      await this.notifyStudio({
        type: 'workbench-op',
        op,
        action,
        projectId: saved.id,
        revision: saved.revision,
        assetId: asset.id,
      });
      const reloaded = this.store.load(saved.id, true);
      return {
        data: {
          projectId: reloaded.id,
          revision: reloaded.revision,
          asset: summarizeAsset(this.resolveAsset(reloaded, asset.id)),
        },
      };
    }

    if (op === 'manage_frame') {
      const doc = this.store.load(projectId, true);
      const asset = this.resolveAsset(doc, args.asset);
      const action = String(args.action ?? '');

      if (action === 'add' || action === 'duplicate') {
        const source = this.resolveFrame(asset, args.frame);
        const mode =
          action === 'add'
            ? ((args.mode === 'copy' || args.mode === 'linked' ? args.mode : 'blank') as 'blank' | 'copy' | 'linked')
            : ((args.mode === 'linked' ? 'linked' : 'copy') as 'blank' | 'copy' | 'linked');
        const createdId = duplicateFrame(asset, source.id, mode);
        if (args.duration !== undefined) {
          const createdFrame = asset.frames.find(f => f.id === createdId);
          if (createdFrame) createdFrame.duration = Math.max(1, Math.min(60000, Math.round(Number(args.duration))));
        }
      } else if (action === 'delete') {
        const frame = this.resolveFrame(asset, args.frame);
        deleteFrames(asset, [frame.id]);
      } else if (action === 'set_duration') {
        const frame = this.resolveFrame(asset, args.frame);
        frame.duration = Math.max(1, Math.min(60000, Math.round(Number(args.duration))));
      } else if (action === 'set_tag') {
        const tagName = String(args.tagName ?? '').trim();
        if (!tagName) throw new Error('Thiếu tagName.');
        const from = this.resolveFrame(asset, args.fromFrame ?? args.frame ?? 0).id;
        const to = this.resolveFrame(asset, args.toFrame ?? args.frame ?? asset.frames.length - 1).id;
        const direction = (['forward', 'reverse', 'ping-pong'].includes(String(args.direction))
          ? String(args.direction)
          : 'forward') as 'forward' | 'reverse' | 'ping-pong';
        const loop = args.loop === undefined ? true : Boolean(args.loop);
        const existing = args.tagId ? asset.tags.find(t => t.id === args.tagId) : asset.tags.find(t => t.name === tagName);
        if (existing) {
          existing.name = tagName;
          existing.from = from;
          existing.to = to;
          existing.direction = direction;
          existing.loop = loop;
        } else {
          asset.tags.push({ id: uid(), name: tagName, from, to, direction, loop });
        }
      } else if (action === 'delete_tag') {
        for (const tag of asset.tags.filter(t => t.id === args.tagId || t.name === args.tagName)) removeTag(asset, tag.id);
      } else {
        throw new Error(`manage_frame action không hợp lệ: ${action}`);
      }

      validateDocument(doc);
      const saved = this.store.save(doc.id, doc.revision, doc, `Workbench manage_frame (${action})`);
      await this.notifyStudio({ type: 'pixel-saved', projectId: saved.id, revision: saved.revision });
      await this.notifyStudio({
        type: 'workbench-op',
        op,
        action,
        projectId: saved.id,
        revision: saved.revision,
        assetId: asset.id,
      });
      const reloaded = this.store.load(saved.id, true);
      return {
        data: {
          projectId: reloaded.id,
          revision: reloaded.revision,
          asset: summarizeAsset(this.resolveAsset(reloaded, asset.id)),
        },
      };
    }

    if (
      op === 'draw_clean_stroke' ||
      op === 'draw_curve' ||
      op === 'fill_polygon' ||
      op === 'shade_form' ||
      op === 'apply_selout' ||
      op === 'draw_pixels'
    ) {
      const doc = this.store.load(projectId, true);
      const asset = this.resolveAsset(doc, args.asset);
      const layer = this.resolveLayer(asset, args.layer, true);
      const frame = this.resolveFrame(asset, args.frame);
      const outcome = this.applyDrawOp(asset, layer, frame, op, args);

      validateDocument(doc);
      const saved = this.store.save(doc.id, doc.revision, doc, `Workbench ${op}`);
      await this.notifyStudio({ type: 'pixel-saved', projectId: saved.id, revision: saved.revision });
      await this.notifyStudio({
        type: 'workbench-op',
        op,
        projectId: saved.id,
        revision: saved.revision,
        assetId: asset.id,
        layerId: layer.id,
        frameId: frame.id,
        summary: outcome,
      });
      return {
        data: {
          projectId: saved.id,
          revision: saved.revision,
          assetId: asset.id,
          layerId: layer.id,
          frameId: frame.id,
          ...outcome,
        },
      };
    }

    if (op === 'draw_batch') {
      if (!Array.isArray(args.ops) || !args.ops.length) {
        throw new Error('draw_batch cần mảng ops không rỗng.');
      }
      const doc = this.store.load(projectId, true);
      const asset = this.resolveAsset(doc, args.asset);
      const defaultLayer = this.resolveLayer(asset, args.layer, true);
      const defaultFrame = this.resolveFrame(asset, args.frame);

      const results: Record<string, unknown>[] = [];
      const changes = new Map<string, { from: number; to: number }>();
      for (let i = 0; i < args.ops.length; i++) {
        const step = asObject(args.ops[i], `ops[${i}]`);
        const stepOp = String(step.op ?? '');
        const stepLayer = step.layer !== undefined ? this.resolveLayer(asset, step.layer, true) : defaultLayer;
        const stepFrame = step.frame !== undefined ? this.resolveFrame(asset, step.frame) : defaultFrame;
        const lock = buildPaletteLock(asset, step.paletteLock ?? args.paletteLock);
        results.push(this.applyDrawOp(asset, stepLayer, stepFrame, stepOp, step, lock));
        for (const change of lock?.changes() ?? []) changes.set(`${change.from}/${change.to}`, change);
      }

      validateDocument(doc);
      const label = typeof args.label === 'string' && args.label.trim() ? args.label.trim() : `Workbench batch (${results.length} ops)`;
      const saved = this.store.save(doc.id, doc.revision, doc, label);
      await this.notifyStudio({ type: 'pixel-saved', projectId: saved.id, revision: saved.revision });
      await this.notifyStudio({
        type: 'workbench-op',
        op,
        projectId: saved.id,
        revision: saved.revision,
        assetId: asset.id,
        frameId: defaultFrame.id,
        steps: results.length,
      });
      return {
        data: {
          projectId: saved.id,
          revision: saved.revision,
          assetId: asset.id,
          frameId: defaultFrame.id,
          results,
          ...(changes.size ? { paletteLockChanges: describePaletteChanges([...changes.values()]) } : {}),
        },
      };
    }

    if (op === 'get_pixels') {
      const doc = this.store.load(projectId, true);
      const asset = this.resolveAsset(doc, args.asset);
      const frame = this.resolveFrame(asset, args.frame);
      const layer = args.layer !== undefined ? this.resolveLayer(asset, args.layer) : undefined;
      const img = inspectionImage(asset, frame, layer);
      const crop = [args.x, args.y, args.width, args.height].some(v => v !== undefined)
        ? { x: Number(args.x ?? 0), y: Number(args.y ?? 0), w: Number(args.width ?? img.w), h: Number(args.height ?? img.h) }
        : undefined;
      const formatted = formatPixelGridRuler(img, crop);
      const target = { projectId: doc.id, revision: doc.revision, assetId: asset.id, frameId: frame.id };
      if (!formatted) {
        return { data: {
          ...target, tooManyColors: true, maxColors: PIXEL_GRID_LEGEND_CODES.length,
          hint: 'Ảnh có hơn 62 màu trong vùng chọn; hãy dùng snap_palette hoặc thu nhỏ vùng x/y/width/height.',
        } };
      }
      return { data: {
        ...target, layerId: layer?.id ?? null, crop: formatted.crop, colorCount: formatted.colorCount,
        legend: formatted.legend, grid: formatted.text,
      } };
    }

    if (op === 'lint_craft') {
      const doc = this.store.load(projectId, true);
      const asset = this.resolveAsset(doc, args.asset);
      const frame = this.resolveFrame(asset, args.frame);
      const layer = args.layer !== undefined ? this.resolveLayer(asset, args.layer) : undefined;
      const img = inspectionImage(asset, frame, layer);
      const lint = lintPixelCraft(img.data, img.w, img.h);
      const paletteSpec = args.character === 'knight' ? SALLET_KNIGHT_PALETTE_SPEC
        : args.character === 'halberdier' ? CRYPT_HALBERDIER_PALETTE_SPEC : undefined;
      return {
        data: {
          projectId: doc.id,
          revision: doc.revision,
          assetId: asset.id,
          frameId: frame.id,
          w: asset.w,
          h: asset.h,
          lint,
          lineRegularity: measureLineRegularity(img.data, img.w, img.h),
          ...(args.profile === 'sideview-platformer' || paletteSpec ? {
            sideviewQuality: measureSideviewFrame(img, paletteSpec?.colors ?? WARRIOR_KNIGHT_PALETTE, {
              roles: paletteSpec?.roles,
              footY: typeof args.footY === 'number' ? Math.round(args.footY) : undefined,
            }),
          } : {}),
        },
      };
    }

    if (op === 'render_inspection') {
      const doc = this.store.load(projectId, true);
      const asset = this.resolveAsset(doc, args.asset);
      const frame = this.resolveFrame(asset, args.frame);
      const img = composite(asset, frame.id);
      const includeLint = args.includeLint === undefined ? true : Boolean(args.includeLint);
      const lint = includeLint ? lintPixelCraft(img.data, img.w, img.h) : undefined;
      const scale = args.scale !== undefined ? Math.round(Number(args.scale)) : 16;
      const background = (['checker', 'day', 'night'].includes(String(args.background))
        ? String(args.background)
        : 'checker') as InspectionBackground;
      const crop = asBounds(args.crop);

      const triptych = renderTriptych1x(img, 1);
      const zoomed = renderCoordinateCrop(img, {
        crop,
        scale,
        background,
        issues: lint?.issues,
      });

      const includeBase64 = args.includeBase64 === undefined ? true : Boolean(args.includeBase64);
      const outDir = typeof args.outDir === 'string' && args.outDir.trim() ? resolve(args.outDir.trim()) : undefined;
      let triptychPath: string | undefined;
      let cropPath: string | undefined;
      if (outDir) {
        mkdirSync(outDir, { recursive: true });
        triptychPath = join(outDir, '1x-triptych.png');
        cropPath = join(outDir, `${zoomed.scale}x-crop.png`);
        writeFileSync(triptychPath, triptych.png);
        writeFileSync(cropPath, zoomed.png);
      }

      const images: WorkbenchImageArtifact[] = [
        {
          label: '1x-day-night-checker',
          mimeType: 'image/png',
          dataBase64: includeBase64 ? triptych.png.toString('base64') : '',
          ...(triptychPath ? { filePath: triptychPath } : {}),
        },
        {
          label: `${zoomed.scale}x-coordinate-crop`,
          mimeType: 'image/png',
          dataBase64: includeBase64 ? zoomed.png.toString('base64') : '',
          ...(cropPath ? { filePath: cropPath } : {}),
        },
      ];

      return {
        data: {
          projectId: doc.id,
          revision: doc.revision,
          assetId: asset.id,
          frameId: frame.id,
          w: asset.w,
          h: asset.h,
          opaqueBounds: opaqueBoundingBox(img),
          crop: zoomed.crop,
          scale: zoomed.scale,
          ...(lint ? { lint } : {}),
          ...(outDir ? { files: [triptychPath, cropPath] } : {}),
        },
        images,
      };
    }

    if (op === 'export_asset') {
      const format = String(args.format ?? '') as 'png' | 'gif' | 'strip' | 'atlas' | 'zip';
      if (!['png', 'gif', 'strip', 'atlas', 'zip'].includes(format)) {
        throw new Error(`Định dạng export không hợp lệ: ${format}`);
      }
      const outFile = String(args.outFile ?? '').trim();
      if (!outFile) throw new Error('Thiếu outFile.');
      const resolvedOut = resolve(outFile);

      const doc = this.store.load(projectId, false);
      const asset = this.resolveAsset(doc, args.asset);
      const frame = this.resolveFrame(asset, args.frame);
      const tagId = typeof args.tagId === 'string' && args.tagId ? args.tagId : undefined;
      const selected = Array.isArray(args.selected) ? args.selected.map(String) : undefined;
      const sequence = new Set(playback(asset, tagId).map(s => s.frame.id));
      this.store.hydrate(doc, (a, frameId) =>
        ['atlas', 'zip'].includes(format)
          ? !selected?.length || selected.includes(a.id)
          : a.id === asset.id && (format === 'png' ? frameId === frame.id : sequence.has(frameId)),
      );

      const exported = exportPixel({
        document: doc,
        assetId: asset.id,
        frameId: frame.id,
        tagId,
        format,
        selected,
      });

      mkdirSync(dirname(resolvedOut), { recursive: true });
      writeFileSync(resolvedOut, Buffer.from(exported.data));

      return {
        data: {
          projectId: doc.id,
          revision: doc.revision,
          assetId: asset.id,
          format,
          mimeType: exported.mime,
          byteLength: exported.data.length,
          outFile: resolvedOut,
        },
      };
    }

    if (op === 'rig_pose') {
      const doc = this.store.load(projectId, true);
      const asset = this.resolveAsset(doc, args.asset);
      const frame = this.resolveFrame(asset, args.frame);
      const layersByName = ensureMannequinLayers(asset);
      const dir = (MANNEQUIN_DIRECTIONS.includes(String(args.dir) as RigDirection)
        ? String(args.dir)
        : 'down') as RigDirection;
      const handGrip = (HAND_GRIP_POSES.includes(String(args.handGrip) as HandGripPose)
        ? String(args.handGrip)
        : 'idle') as HandGripPose;

      renderRigPoseIntoAssetFrame(asset, layersByName, frame.id, {
        dir,
        handGrip,
        bobY: typeof args.bobY === 'number' ? args.bobY : 0,
        stridePhase: typeof args.stridePhase === 'number' ? args.stridePhase : undefined,
        armSwingDeg: typeof args.armSwingDeg === 'number' ? args.armSwingDeg : undefined,
        weaponAngleDeg: typeof args.weaponAngleDeg === 'number' ? args.weaponAngleDeg : undefined,
        secondaryLagX: typeof args.secondaryLagX === 'number' ? args.secondaryLagX : undefined,
        secondaryLagY: typeof args.secondaryLagY === 'number' ? args.secondaryLagY : undefined,
        binaryShadow: args.binaryShadow === undefined ? true : Boolean(args.binaryShadow),
        clearPolish: Boolean(args.clearPolish),
      });

      validateDocument(doc);
      const saved = this.store.save(doc.id, doc.revision, doc, `Rig pose ${dir} (${handGrip})`);
      await this.notifyStudio({ type: 'pixel-saved', projectId: saved.id, revision: saved.revision });
      await this.notifyStudio({
        type: 'workbench-op',
        op,
        projectId: saved.id,
        revision: saved.revision,
        assetId: asset.id,
        frameId: frame.id,
      });
      return {
        data: {
          projectId: saved.id,
          revision: saved.revision,
          assetId: asset.id,
          frameId: frame.id,
          dir,
          handGrip,
        },
      };
    }

    if (op === 'rig_generate_cycle') {
      const doc = this.store.load(projectId, true);
      const asset = this.resolveAsset(doc, args.asset);
      const cycle = (['idle', 'walk', 'slash', 'all'].includes(String(args.cycle))
        ? String(args.cycle)
        : 'walk') as 'idle' | 'walk' | 'slash' | 'all';
      const directions = Array.isArray(args.directions)
        ? (args.directions.filter(d => MANNEQUIN_DIRECTIONS.includes(String(d) as RigDirection)) as RigDirection[])
        : undefined;
      const handGrip = (HAND_GRIP_POSES.includes(String(args.handGrip) as HandGripPose)
        ? String(args.handGrip)
        : 'grip-angled') as HandGripPose;

      const generated = generateRigCycle(asset, {
        cycle,
        directions,
        handGrip,
        replaceFrames: Boolean(args.replaceFrames),
        squashStretch: typeof args.squashStretch === 'boolean' ? args.squashStretch : undefined,
        afterimage: typeof args.afterimage === 'boolean' ? args.afterimage : undefined,
        binaryShadow: args.binaryShadow === undefined ? true : Boolean(args.binaryShadow),
        clearPolish: Boolean(args.clearPolish),
      });

      validateDocument(doc);
      const saved = this.store.save(doc.id, doc.revision, doc, `Rig cycle ${cycle}`);
      await this.notifyStudio({ type: 'pixel-saved', projectId: saved.id, revision: saved.revision });
      await this.notifyStudio({
        type: 'workbench-op',
        op,
        projectId: saved.id,
        revision: saved.revision,
        assetId: asset.id,
      });
      return {
        data: {
          projectId: saved.id,
          revision: saved.revision,
          assetId: asset.id,
          ...generated,
        },
      };
    }

    if (op === 'sculta_bake') {
      return this.runScultaBake(projectId, args);
    }

    if (op === 'snap_palette') {
      const doc = this.store.load(projectId, true);
      const asset = this.resolveAsset(doc, args.asset);
      let targetPalette: number[];
      if (Array.isArray(args.palette) && args.palette.length) {
        targetPalette = args.palette.map(c => resolveColor(c as string | number));
      } else if (typeof args.paletteFile === 'string' && args.paletteFile.trim()) {
        const pPath = resolve(args.paletteFile.trim());
        if (!existsSync(pPath)) throw new Error(`Không tìm thấy file bảng màu: ${pPath}`);
        if (pPath.toLowerCase().endsWith('.png')) {
          const img = decodePng(readFileSync(pPath));
          targetPalette = extractPaletteFromBuffer(img.data, 256);
        } else {
          targetPalette = parsePaletteText(readFileSync(pPath, 'utf8'));
        }
      } else {
        const presetKey = String(args.preset ?? 'knight-20') as keyof typeof PALETTE_PRESETS;
        targetPalette = [...(PALETTE_PRESETS[presetKey] ?? KNIGHT_20_PALETTE)];
      }

      const mode = args.mode === 'ramp-lightness' ? 'ramp-lightness' : 'nearest-oklab';
      const dither = args.dither === 'bayer2x2' ? 'bayer2x2' : 'none';
      const targetFrames = args.allFrames ? asset.frames : [this.resolveFrame(asset, args.frame)];
      const targetLayers =
        args.layer !== undefined
          ? [this.resolveLayer(asset, args.layer, true)]
          : asset.layers.filter(l => l.type === 'image');

      let cellsProcessed = 0;
      let uniqueColorsAfter = 0;
      let cleanedMixelsTotal = 0;
      for (const frame of targetFrames) {
        for (const layer of targetLayers) {
          const cel = celFor(asset, layer.id, frame.id);
          if (!cel?.data) continue;
          const res = snapPalette(cel.data, asset.w, asset.h, targetPalette, { mode, dither });
          let buf = res.data;
          if (args.cleanMixels) {
            const cm = cleanMixels(buf, asset.w, asset.h);
            buf = cm.data;
            cleanedMixelsTotal += cm.cleanedPixels;
          }
          cel.data = buf;
          delete cel.blob;
          cellsProcessed++;
          if (res.uniqueColorsAfter > uniqueColorsAfter) uniqueColorsAfter = res.uniqueColorsAfter;
        }
      }
      asset.palette = [...new Set([...targetPalette, ...asset.palette])].slice(0, 256);
      validateDocument(doc);
      const saved = this.store.save(doc.id, doc.revision, doc, `Snap palette (${targetPalette.length} colors)`);
      await this.notifyStudio({ type: 'pixel-saved', projectId: saved.id, revision: saved.revision });
      await this.notifyStudio({ type: 'workbench-op', op, projectId: saved.id, revision: saved.revision, assetId: asset.id });
      return {
        data: {
          projectId: saved.id,
          revision: saved.revision,
          assetId: asset.id,
          cellsProcessed,
          paletteSize: targetPalette.length,
          uniqueColorsAfter,
          cleanedMixels: cleanedMixelsTotal,
        },
      };
    }

    if (op === 'clean_mixels') {
      const doc = this.store.load(projectId, true);
      const asset = this.resolveAsset(doc, args.asset);
      const targetFrames = args.allFrames ? asset.frames : [this.resolveFrame(asset, args.frame)];
      const targetLayers =
        args.layer !== undefined
          ? [this.resolveLayer(asset, args.layer, true)]
          : asset.layers.filter(l => l.type === 'image');

      let cleanedPixels = 0;
      let thinnedPixels = 0;
      const seenCels = new Set<string>();
      for (const frame of targetFrames) {
        for (const layer of targetLayers) {
          const cel = celFor(asset, layer.id, frame.id);
          if (!cel?.data || seenCels.has(cel.id)) continue;
          seenCels.add(cel.id);
          const res = cleanMixels(cel.data, asset.w, asset.h, {
            maxContrastOklab: typeof args.maxContrastOklab === 'number' ? args.maxContrastOklab : undefined,
            passes: typeof args.passes === 'number' ? args.passes : undefined,
          });
          cel.data = res.data;
          if (args.thinOutline === true) {
            const thinned = thinOutline(res.data, asset.w, asset.h, {
              maxOutlineLuma: typeof args.maxOutlineLuma === 'number' ? args.maxOutlineLuma : undefined,
              maxLayers: typeof args.maxThinLayers === 'number' ? args.maxThinLayers : undefined,
            });
            cel.data = thinned.data;
            thinnedPixels += thinned.thinnedPixels;
          }
          delete cel.blob;
          cleanedPixels += res.cleanedPixels;
        }
      }
      validateDocument(doc);
      const saved = this.store.save(doc.id, doc.revision, doc, `Clean mixels (${cleanedPixels} px)`);
      await this.notifyStudio({ type: 'pixel-saved', projectId: saved.id, revision: saved.revision });
      await this.notifyStudio({ type: 'workbench-op', op, projectId: saved.id, revision: saved.revision, assetId: asset.id });
      return {
        data: { projectId: saved.id, revision: saved.revision, assetId: asset.id, cleanedPixels, thinnedPixels },
      };
    }

    if (op === 'snap_pixel_grid') {
      const doc = this.store.load(projectId, true);
      const asset = this.resolveAsset(doc, args.asset);
      const layer = this.resolveLayer(asset, args.layer, true);
      const frame = this.resolveFrame(asset, args.frame);

      let srcData: Uint32Array;
      let srcW: number;
      let srcH: number;
      if (typeof args.inputFile === 'string' && args.inputFile.trim()) {
        const png = decodePng(readFileSync(resolve(args.inputFile.trim())));
        srcData = png.data;
        srcW = png.w;
        srcH = png.h;
      } else {
        const cel = celFor(asset, layer.id, frame.id, true)!;
        srcData = cel.data ?? new Uint32Array(asset.w * asset.h);
        srcW = asset.w;
        srcH = asset.h;
      }

      let palette: number[] | undefined;
      if (Array.isArray(args.palette) && args.palette.length) {
        palette = args.palette.map(c => resolveColor(c as string | number));
      } else if (typeof args.preset === 'string') {
        const presetKey = String(args.preset) as keyof typeof PALETTE_PRESETS;
        if (PALETTE_PRESETS[presetKey]) palette = [...PALETTE_PRESETS[presetKey]];
      }

      const res = snapPixelGrid(srcData, srcW, srcH, {
        targetW: typeof args.targetW === 'number' ? Math.round(args.targetW) : asset.w,
        targetH: typeof args.targetH === 'number' ? Math.round(args.targetH) : asset.h,
        palette,
        paletteMode: args.paletteMode === 'ramp-lightness' ? 'ramp-lightness' : 'nearest-oklab',
        cleanMixels: args.cleanMixels !== false,
      });

      const cel = celFor(asset, layer.id, frame.id, true)!;
      cel.data = res.data;
      delete cel.blob;
      validateDocument(doc);
      const saved = this.store.save(doc.id, doc.revision, doc, 'Snap pixel grid');
      await this.notifyStudio({ type: 'pixel-saved', projectId: saved.id, revision: saved.revision });
      await this.notifyStudio({ type: 'workbench-op', op, projectId: saved.id, revision: saved.revision, assetId: asset.id, frameId: frame.id });
      return {
        data: {
          projectId: saved.id,
          revision: saved.revision,
          assetId: asset.id,
          frameId: frame.id,
          detectedCellSize: res.detectedCellSize,
          snapped: res.snapped,
          w: res.w,
          h: res.h,
        },
      };
    }

    if (op === 'generate_normal_map') {
      const doc = this.store.load(projectId, true);
      const asset = this.resolveAsset(doc, args.asset);
      const mode = args.mode === 'strip' ? 'strip' : 'frame';
      const strength = typeof args.strength === 'number' ? args.strength : 1.5;
      const reliefWeight = typeof args.reliefWeight === 'number' ? args.reliefWeight : 0.35;
      const convention = args.convention === 'directx' ? 'directx' : 'opengl';

      const framesToProcess = mode === 'strip' ? asset.frames : [this.resolveFrame(asset, args.frame)];
      const sheetW = asset.w * framesToProcess.length;
      const sheet = new Img(sheetW, asset.h);

      const isEffectivelyVisible = (layer: PixelLayer): boolean => {
        let cur: PixelLayer | undefined = layer;
        while (cur) {
          if (!cur.visible || cur.opacity <= 0) return false;
          cur = cur.parent ? asset.layers.find(p => p.id === cur!.parent) : undefined;
        }
        return true;
      };

      for (let fi = 0; fi < framesToProcess.length; fi++) {
        const f = framesToProcess[fi];
        const visibleLayers = asset.layers
          .filter(l => l.type === 'image' && l.name !== 'shadow' && isEffectivelyVisible(l))
          .map(l => celFor(asset, l.id, f.id)?.data)
          .filter((d): d is Uint32Array => Boolean(d));
        const normalBuf = generateNormalMapFromLayers(visibleLayers, asset.w, asset.h, {
          strength,
          reliefWeight,
          convention,
        });
        for (let y = 0; y < asset.h; y++) {
          for (let x = 0; x < asset.w; x++) {
            const px = normalBuf[y * asset.w + x];
            if ((px & 255) > 0) sheet.set(fi * asset.w + x, y, px);
          }
        }
      }

      const pngBytes = Buffer.from(encodePng(sheet));
      let outFile: string | undefined;
      if (typeof args.outFile === 'string' && args.outFile.trim()) {
        outFile = resolve(args.outFile.trim());
        mkdirSync(dirname(outFile), { recursive: true });
        writeFileSync(outFile, pngBytes);
      }

      const includeBase64 = args.includeBase64 === undefined ? true : Boolean(args.includeBase64);
      return {
        data: {
          projectId: doc.id,
          revision: doc.revision,
          assetId: asset.id,
          mode,
          convention,
          w: sheetW,
          h: asset.h,
          frameCount: framesToProcess.length,
          ...(outFile ? { outFile } : {}),
        },
        images: [
          {
            label: `normal-map-${convention}`,
            mimeType: 'image/png',
            dataBase64: includeBase64 ? pngBytes.toString('base64') : '',
            ...(outFile ? { filePath: outFile } : {}),
          },
        ],
      };
    }

    throw new Error(`Operation workbench không được hỗ trợ: ${op}`);
  }

  private async runScultaBake(
    projectId: string,
    args: Record<string, unknown>,
  ): Promise<WorkbenchResult> {
    const doc = this.store.load(projectId, true);
    const asset = this.resolveAsset(doc, args.asset);
    const action = (Object.hasOwn(SCULTA_FRAME_COUNTS, String(args.action))
      ? String(args.action)
      : 'slash') as ScultaActionPreset;
    const directions = Array.isArray(args.directions)
      ? (args.directions.filter(d => MANNEQUIN_DIRECTIONS.includes(String(d) as RigDirection)) as RigDirection[])
      : undefined;

    const baked = await bakeScultaActionToAsset(asset, {
      action,
      character: args.character === 'halberdier' ? 'halberdier' : 'knight',
      directions,
      viewProfile: args.viewProfile === 'sideview-platformer' ? 'sideview-platformer' : 'topdown-4dir',
      frameCount: typeof args.frameCount === 'number' ? Math.round(args.frameCount) : undefined,
      durationMs: typeof args.durationMs === 'number' ? Math.round(args.durationMs) : undefined,
      replaceFrames: Boolean(args.replaceFrames),
      rebuildRig: Boolean(args.rebuildRig),
      supersample: args.supersample === 1 || args.supersample === 2 ? args.supersample : undefined,
      edgeStyle: args.edgeStyle === 'ink-outline' || args.edgeStyle === 'warrior-selout'
        ? (args.edgeStyle as ScultaEdgeStyle)
        : undefined,
      headStyle: args.headStyle === 'closed-visor' || args.headStyle === 'unhelmed' || args.headStyle === 'open-sallet'
        ? (args.headStyle as ScultaHeadStyle)
        : undefined,
      clusterClean: typeof args.clusterClean === 'boolean' ? args.clusterClean : undefined,
      temporalStabilize: typeof args.temporalStabilize === 'boolean' ? args.temporalStabilize : undefined,
      clearPolish: Boolean(args.clearPolish),
    });

    validateDocument(doc);
    const saved = this.store.save(doc.id, doc.revision, doc, `Sculta bake ${action}`);
    await this.notifyStudio({ type: 'pixel-saved', projectId: saved.id, revision: saved.revision });
    await this.notifyStudio({
      type: 'workbench-op',
      op: 'sculta_bake',
      projectId: saved.id,
      revision: saved.revision,
      assetId: asset.id,
    });
    return {
      data: {
        projectId: saved.id,
        revision: saved.revision,
        assetId: asset.id,
        ...baked,
      },
    };
  }
}
