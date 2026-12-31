export const MUSE_IMAGE_MAX_REFS: number;
export const MUSE_VIDEO_MAX_REFS: number;
export const XAI_MAX_REFS: number;
export const CANON_ROLE_ORDER: string[];
export const XAI_REF_PRIORITY: string[];

export interface CanonPackStill {
  role: string;
  url: string;
  sourceId?: string | null;
}

export interface CanonPack {
  characterId: string | null;
  setId: string | null;
  characterName: string;
  setName: string;
  stills: CanonPackStill[];
  identityBlock: string;
  setLockText: string;
  shotContract: string;
  motionDirection: string;
  createdAt: string;
}

export function roleLabel(role: string): string;
export function orderCanonStills(stills: CanonPackStill[]): CanonPackStill[];
export function defaultSelectedRoles(stills: CanonPackStill[]): string[];
export function buildSetLockText(setProfile?: Record<string, unknown>): string;
export function buildShotContractText(spec?: Record<string, unknown> | null): string;
export function assembleCanonPack(input?: object): CanonPack;
export function selectXaiReferences(stills: CanonPackStill[]): CanonPackStill[];
export function formatProviderPrompt(
  pack: CanonPack,
  provider: string
): { provider: string; images: CanonPackStill[]; prompt: string };
export function museReferenceInstruction(referenceImages: string[], roles?: string[]): string;
