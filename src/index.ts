export { serveStudio, type StudioOptions } from './node/studio/server.ts';
export { agentPath } from './studio/agent-contract.ts';
export {
  lintPixelCraft,
  measureLineRegularity,
  type CraftIssue,
  type CraftIssueKind,
  type CraftLintSummary,
  type LineRegularitySummary,
} from './studio/pixel/craft-linter.ts';
export { WorkbenchEngine, WORKBENCH_TOOL_DEFINITIONS, type WorkbenchResult } from './workbench/session.ts';
export {
  rotSprite,
  scale2x,
  blitPartRotated,
  cleanOutlineCorners,
  squashStretchBuffer,
} from './rig/rotsprite.ts';
export {
  ensureMannequinLayers,
  generateRigCycle,
  renderRigPoseIntoAssetFrame,
  easeBackIn,
  easeBackOut,
} from './rig/animator.ts';
export { solveTwoBoneIK, computeWalkFootTarget, evaluateProceduralOverlay } from './rig/ik.ts';
export {
  DEFAULT_MANNEQUIN_PALETTE,
  MANNEQUIN_DIRECTIONS,
  MANNEQUIN_LAYERS,
  MANNEQUIN_RIG_SPEC,
  HAND_GRIP_POSES,
  drawCrescentSmear,
  renderMannequinLayers,
  rigGroundYForHeight,
  type RigDirection,
  type HandGripPose,
} from './rig/mannequin.ts';
export {
  KNIGHT_20_PALETTE,
  WARRIOR_KNIGHT_PALETTE,
  WARRIOR_RAMPS,
  PALETTE_PRESETS,
  srgbToOklab,
  oklabDistSq,
  createPaletteLock,
  describePaletteChanges,
  parsePaletteText,
  extractPaletteFromBuffer,
  snapPalette,
  cleanMixels,
  thinOutline,
  normalizeTintBaseFrames,
  type PaletteLock,
} from './workbench/palette-snapper.ts';
export {
  WARRIOR_CALIBRATED_TARGETS,
  cropNormalizedSideview,
  measureSilhouetteShape,
  measureSideviewFrame,
  measureSideviewMotion,
  evaluateSideviewClip,
  renderBlindABSheet,
  type SideviewFrameMetrics,
  type SideviewClipEvaluation,
} from './workbench/sideview-quality.ts';
export { stripRowRulerPrefixes } from './workbench/primitives.ts';
export { PIXEL_GRID_LEGEND_CODES, formatPixelGridRuler } from './workbench/inspection.ts';
export { snapPixelGrid } from './workbench/pixel-snapper.ts';
export { generateNormalMap, generateNormalMapFromLayers } from './workbench/normal-map.ts';
export {
  findBlenderBinary,
  ensureBaseRig,
  dropFlickerLines,
  downsampleDominantMaterial,
  paintConvexHighlights,
  bakeBlenderActionToAsset,
  computeBlenderSmearCenterDeg,
  type BlenderActionPreset,
  type BlenderBakeOptions,
  type BlenderBakeResult,
} from './workbench/blender-bridge.ts';
export {
  GLB_MATERIALS,
  SCULTA_FRAME_COUNTS,
  createScultaGBuffer,
  evaluateKnightPose,
  isScultaLoop,
  parseGlbScene,
  rasterizeSceneGBuffer,
  type GlbMaterialId,
  type GlbScene,
  type KnightPose,
  type KnightPoseOptions,
  type KnightSockets,
  type ScultaActionPreset,
  type ScultaGBuffer,
  type ScultaHeadStyle,
  type ScultaRasterOptions,
  type ScultaViewProfile,
} from './workbench/sculta-rasterizer.ts';
export {
  SIDEVIEW_KEYFRAMES, HALBERDIER_SIDEVIEW_KEYFRAMES, evaluateSideviewPose, type SideviewPoseMeta, type SideviewSmearSpec,
} from './workbench/sideview-poses.ts';
export {
  SALLET_KNIGHT_STAMPS, CRYPT_HALBERDIER_STAMPS, applySideviewCraftStamps,
  type SideviewHeadStamp, type SideviewStampSet, type SocketStamp, type SideviewStampContext,
  type HeadPoseState, type BodyPoseState, type CapePoseState,
} from './workbench/sideview-stamps.ts';
export {
  WARRIOR_PALETTE_SPEC, SALLET_KNIGHT_PALETTE_SPEC, CRYPT_HALBERDIER_PALETTE_SPEC, paletteColorsFromSpec,
  type SideviewPaletteSpec, type SideviewPaletteRoles,
} from './workbench/sideview-palettes.ts';
export { drawTaperedWeaponSmear, type TaperedSmearSpec } from './workbench/sideview-smear.ts';
export {
  downsampleGBufferDominant,
  shadeMaterialBuffer,
  detectDepthAndNormalCreases,
  paintSelectiveOutline,
  paintSocketMicroDetails,
  drawWarriorSmearAndDust,
  suppressIsolatedHighlightNoise,
  cleanPixelClusters,
  stabilizeTemporalFrames,
  renderScultaClipFrames,
  type ScultaClipFrame,
  type ScultaClipOptions,
  type ScultaEdgeStyle,
} from './workbench/pixel-polish.ts';
export {
  DEFAULT_SCULTA_GLB_PATH,
  DEFAULT_SCULTA_SCRIPT_PATH,
  DEFAULT_SIDEVIEW_KNIGHT_GLB_PATH,
  DEFAULT_SIDEVIEW_KNIGHT_SCRIPT_PATH,
  DEFAULT_HALBERDIER_GLB_PATH,
  DEFAULT_HALBERDIER_SCRIPT_PATH,
  findScultaBinary,
  ensureScultaKnightGlb,
  loadKnightGlbScene,
  bakeScultaActionSync,
  bakeScultaActionToAsset,
  type ScultaBakeOptions,
  type ScultaBakeResult,
  type ScultaCharacterPreset,
} from './workbench/sculta-bridge.ts';
export {
  TERRAIN_BITS,
  CANONICAL_MASKS,
  canonicalMask,
  terrainSlot,
  assembleTerrain,
  hashTerrainCell,
  pickWeightedVariant,
  transformMask,
  reachableTransforms,
  buildBlob47Rules,
  buildWetShoreRules,
  resolveAutoTileRule,
  type TileSize,
  type TileTransform,
  type AutoTileChoice,
  type AutoTileRule,
  type AutoTileRuleMatch,
} from './studio/terrain.ts';
export {
  TERRAIN_BIOME_IDS,
  BUILT_IN_STAMP_TEMPLATES,
  generateBiomeTileset,
  buildBiomeAsset,
  buildStructureAsset,
  resolveBuiltInStampByStructure,
  type TerrainBiomeId,
  type BiomeVariantTile,
  type GeneratedBiomeTileset,
  type BuiltInStampTemplate,
} from './studio/terrain-biomes.ts';
export {
  RPG_PROP_IDS,
  RPG_PROP_SPECS,
  buildRpgPropAsset,
  splitTreeColliderAndCanopy,
  type RpgPropId,
  type RpgPropSpec,
} from './studio/rpg-props.ts';
export {
  MAX_MAP_STAMPS,
  MAX_TILE_ATTRIBUTES,
  validateTileAttributes,
  type TileAttributeValue,
  type TileAttributes,
  type TileDrawClass,
  type MapLayerMode,
  type TileVariantRef,
  type TileStamp,
  type TileCollision,
  type TerrainTile,
  type TerrainTileset,
  type MapLayer,
  type TileMap,
} from './studio/tilemaps.ts';
export {
  registerTileset,
  createMap,
  addMapLayer,
  updateMapLayer,
  setTileCollision,
  setTileAttributes,
  setTileDisplay,
  saveMapStamp,
  removeMapStamp,
  placeMapStamp,
  effectiveCellCollision,
  MapStroke,
} from './studio/map-commands.ts';
export { renderMapCells, mapReadBounds } from './studio/tilemap-render.ts';
export {
  exportUnityPackage,
  buildKnightCourtyardSlicePackage,
  buildPlatformerVerticalSlicePackage,
  type UnityFrameExport,
  type UnityClipExport,
  type UnityCharacterManifest,
  type UnityPropYSortSplit,
  type UnityPropManifest,
  type UnityStructureManifest,
  type UnitySceneInstance,
  type UnityPackageManifest,
  type UnityCharacterInput,
  type UnityPropInput,
  type ExportUnityPackageOptions,
  type ExportUnityPackageResult,
} from './node/studio/unity-export.ts';
export {
  PLATFORMER_ENV_PALETTE,
  PLATFORMER_TILE_KINDS,
  buildPlatformerTileset,
  buildPlatformerParallaxLayers,
  measureFgBgContrastRatio,
  composePlatformerDiorama,
  type PlatformerTileKind,
  type PlatformerTilesetResult,
  type PlatformerParallaxResult,
} from './studio/platformer-environment.ts';
