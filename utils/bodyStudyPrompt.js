import { formatUndergarmentDescription, readUndergarmentSelection } from './undergarments.js';

export const BODY_REVERSE_SCENE_CORE =
  'Full body character anatomy reference sheet. Front, three-quarter, profile, and back views as a clean turnaround. Neutral studio background, even lighting, accurate proportions, head-to-toe framing, arms relaxed.';

export function bodyStudyClothingClause(profile = {}) {
  const selection = readUndergarmentSelection(profile);
  if (selection.undergarmentType === 'None' || !selection.undergarmentType) {
    return 'unclothed; bare chest, arms and legs; no other clothing; non-sexual, clinical life drawing reference';
  }
  return `wearing only ${formatUndergarmentDescription(profile)}; bare chest, arms and legs; no other clothing`;
}

export function buildBodyReverseScene(profile = {}, sceneCore = BODY_REVERSE_SCENE_CORE) {
  return `${sceneCore} Character stands naturally, ${bodyStudyClothingClause(profile)}.`;
}

export function buildBodyReverseConstraints(profile = {}) {
  const clause = bodyStudyClothingClause(profile);
  const sentence = clause.charAt(0).toUpperCase() + clause.slice(1);
  return `Composition constraints: natural proportions, no vertical compression or stretched limbs, full body head-to-toe, standing, camera at mid-torso. ${sentence}.`;
}
