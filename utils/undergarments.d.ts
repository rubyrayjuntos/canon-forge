import type { CharacterProfile } from '../types';

export const UNDERGARMENT_TYPES: string[];
export const MALE_UNDERGARMENT_TYPES: string[];
export const UNDERGARMENT_FITS: string[];
export const UNDERGARMENT_STYLES: string[];

export interface UndergarmentSelection {
  undergarmentType: string;
  undergarmentFit: string;
  undergarmentStyle: string;
}

export interface UndergarmentReadOptions {
  allowedTypes?: string[];
  typeFallback?: string;
  fitFallback?: string;
  styleFallback?: string;
  coerceUnknown?: boolean;
}

export function readUndergarmentSelection(
  source?: Partial<CharacterProfile> | Record<string, unknown>,
  options?: UndergarmentReadOptions
): UndergarmentSelection;

export function normalizeCharacterUndergarments<T extends Partial<CharacterProfile> | Record<string, unknown>>(
  profile?: T,
  options?: UndergarmentReadOptions
): T & UndergarmentSelection;

export function applyUndergarmentField<T extends Partial<CharacterProfile>>(
  profile: T,
  name: string,
  value: string
): T & UndergarmentSelection;

export function formatUndergarmentDescription(
  profile?: Partial<CharacterProfile> | Record<string, unknown>
): string;
