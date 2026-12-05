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
