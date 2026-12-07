export { serveStudio, type StudioOptions } from './node/studio/server.ts';
export { agentPath } from './studio/agent-contract.ts';
export { lintPixelCraft, type CraftIssue, type CraftIssueKind, type CraftLintSummary } from './studio/pixel/craft-linter.ts';
export { WorkbenchEngine, WORKBENCH_TOOL_DEFINITIONS, type WorkbenchResult } from './workbench/session.ts';
export { rotSprite, scale2x, blitPartRotated } from './rig/rotsprite.ts';
export { solveTwoBoneIK, computeWalkFootTarget, evaluateProceduralOverlay } from './rig/ik.ts';
export {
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
  ensureMannequinLayers,
  generateRigCycle,
  renderRigPoseIntoAssetFrame,
} from './rig/animator.ts';
export {
  KNIGHT_20_PALETTE,
  PALETTE_PRESETS,
  srgbToOklab,
  oklabDistSq,
  parsePaletteText,
  extractPaletteFromBuffer,
  snapPalette,
  cleanMixels,
} from './workbench/palette-snapper.ts';
export { snapPixelGrid } from './workbench/pixel-snapper.ts';
export { generateNormalMap, generateNormalMapFromLayers } from './workbench/normal-map.ts';
export {
  findBlenderBinary,
  ensureBaseRig,
  bakeBlenderActionToAsset,
  computeBlenderSmearCenterDeg,
  type BlenderActionPreset,
  type BlenderBakeOptions,
  type BlenderBakeResult,
} from './workbench/blender-bridge.ts';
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
