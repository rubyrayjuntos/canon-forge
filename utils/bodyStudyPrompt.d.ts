import type { CharacterProfile } from '../types';

export const BODY_REVERSE_SCENE_CORE: string;

export function bodyStudyClothingClause(
  profile?: Partial<CharacterProfile> | Record<string, unknown>
): string;

export function buildBodyReverseScene(
  profile?: Partial<CharacterProfile> | Record<string, unknown>,
  sceneCore?: string
): string;

export function buildBodyReverseConstraints(
  profile?: Partial<CharacterProfile> | Record<string, unknown>
): string;
