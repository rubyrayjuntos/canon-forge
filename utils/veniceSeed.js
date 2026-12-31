export const VENICE_SEED_MAX = 999999999;
export const VENICE_SEED_MODULUS = 1000000000;

/**
 * Map a Canon Forge seed into Venice's inclusive range 0..999999999.
 * In-range seeds are unchanged. Oversized seeds use seed % 1_000_000_000
 * so the same input always produces the same output.
 */
export function adjustCharacterSeed(seed) {
  const numeric = Number(seed);
  if (!Number.isFinite(numeric)) return 0;
  const normalized = Math.abs(Math.floor(numeric));
  if (normalized <= VENICE_SEED_MAX) return normalized;
  return normalized % VENICE_SEED_MODULUS;
}

export function withAdjustedCharacterSeed(profile) {
  if (!profile || typeof profile !== 'object') return profile;
  const seed = adjustCharacterSeed(profile.seed);
  if (seed === profile.seed) return profile;
  return { ...profile, seed };
}
