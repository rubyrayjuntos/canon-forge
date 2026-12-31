import type { CharacterProfile } from '../types';

export const VENICE_SEED_MAX: number;
export const VENICE_SEED_MODULUS: number;

export function adjustCharacterSeed(seed: unknown): number;

export function withAdjustedCharacterSeed<T extends Pick<CharacterProfile, 'seed'>>(
  profile: T
): T;
