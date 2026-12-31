export const UNDERGARMENT_TYPES = [
  'None',
  'Minimal briefs',
  'Boxer briefs',
  'Boxers',
  'Sports bra + briefs',
  'Bodysuit',
  'Compression shorts',
  'Dance belt',
];

export const MALE_UNDERGARMENT_TYPES = [
  'None',
  'Minimal briefs',
  'Boxer briefs',
  'Boxers',
  'Compression shorts',
  'Dance belt',
  'Bodysuit',
];

export const UNDERGARMENT_FITS = ['Standard', 'Tight', 'Loose', 'High-cut', 'Low-rise', 'High-waist'];

export const UNDERGARMENT_STYLES = [
  'Neutral',
  'Matte black',
  'Charcoal grey',
  'Skin-tone',
  'White cotton',
  'Muted earth tones',
  'Minimal seams',
];

function trimStr(value) {
  if (value === null || value === undefined) return '';
  return String(value).trim();
}

function pickAllowed(value, allowed, fallback) {
  const raw = trimStr(value);
  if (!raw) return fallback;
  const match = allowed.find((item) => item.toLowerCase() === raw.toLowerCase());
  return match || fallback;
}

function firstPresent(source, keys) {
  if (!source || typeof source !== 'object') return undefined;
  for (const key of keys) {
    if (source[key] !== undefined && source[key] !== null && trimStr(source[key]) !== '') {
      return source[key];
    }
  }
  return undefined;
}

function nestedUndergarments(source) {
  if (!source || typeof source !== 'object') return {};
  const nested = source.undergarments ?? source.bodyStudyUndergarments ?? source.body_study_undergarments;
  if (nested && typeof nested === 'object' && !Array.isArray(nested)) return nested;
  if (typeof nested === 'string' && nested.trim()) {
    const parts = nested.split(',').map((part) => part.trim()).filter(Boolean);
    return {
      type: parts[0],
      fit: parts[1],
      style: parts[2],
    };
  }
  return {};
}

/**
 * Read the body-study undergarment selection from a profile or LLM payload.
 * Canonical CharacterForm fields win; snake_case and nested aliases are accepted
 * so forged or saved profiles cannot silently drop the UI selection.
 * @param {Record<string, unknown>} [source]
 * @param {{ allowedTypes?: string[], typeFallback?: string, fitFallback?: string, styleFallback?: string, coerceUnknown?: boolean }} [options]
 * @returns {{ undergarmentType: string, undergarmentFit: string, undergarmentStyle: string }}
 */
export function readUndergarmentSelection(source = {}, options = {}) {
  const nested = nestedUndergarments(source);
  const typeRaw = firstPresent(source, ['undergarmentType', 'undergarment_type', 'bodyStudyUndergarmentType'])
    ?? firstPresent(nested, ['type', 'undergarmentType', 'undergarment_type']);
  const fitRaw = firstPresent(source, ['undergarmentFit', 'undergarment_fit', 'bodyStudyUndergarmentFit'])
    ?? firstPresent(nested, ['fit', 'undergarmentFit', 'undergarment_fit']);
  const styleRaw = firstPresent(source, ['undergarmentStyle', 'undergarment_style', 'bodyStudyUndergarmentStyle'])
    ?? firstPresent(nested, ['style', 'color', 'undergarmentStyle', 'undergarment_style']);

  const allowedTypes = options.allowedTypes || UNDERGARMENT_TYPES;
  const typeFallback = options.typeFallback ?? '';
  const fitFallback = options.fitFallback ?? '';
  const styleFallback = options.styleFallback ?? '';
  const coerceUnknown = Boolean(options.coerceUnknown);

  let undergarmentType = trimStr(typeRaw);
  if (coerceUnknown) {
    undergarmentType = pickAllowed(typeRaw, allowedTypes, typeFallback || 'Boxer briefs');
  } else if (undergarmentType) {
    const match = allowedTypes.find((item) => item.toLowerCase() === undergarmentType.toLowerCase());
    if (match) undergarmentType = match;
  } else {
    undergarmentType = typeFallback;
  }

  if (undergarmentType === 'None') {
    return { undergarmentType: 'None', undergarmentFit: '', undergarmentStyle: '' };
  }

  let undergarmentFit = trimStr(fitRaw).replace(/\s+fit$/i, '');
  if (coerceUnknown) {
    undergarmentFit = pickAllowed(undergarmentFit, UNDERGARMENT_FITS, fitFallback || 'Tight');
  } else if (undergarmentFit) {
    const match = UNDERGARMENT_FITS.find((item) => item.toLowerCase() === undergarmentFit.toLowerCase());
    if (match) undergarmentFit = match;
  } else {
    undergarmentFit = fitFallback;
  }

  let undergarmentStyle = trimStr(styleRaw);
  if (coerceUnknown) {
    undergarmentStyle = pickAllowed(styleRaw, UNDERGARMENT_STYLES, styleFallback || 'Matte black');
  } else if (undergarmentStyle) {
    const match = UNDERGARMENT_STYLES.find((item) => item.toLowerCase() === undergarmentStyle.toLowerCase());
    if (match) undergarmentStyle = match;
  } else {
    undergarmentStyle = styleFallback;
  }

  return { undergarmentType, undergarmentFit, undergarmentStyle };
}

/**
 * @template {Record<string, unknown>} T
 * @param {T} [profile]
 * @param {{ allowedTypes?: string[], typeFallback?: string, fitFallback?: string, styleFallback?: string, coerceUnknown?: boolean }} [options]
 * @returns {T & { undergarmentType: string, undergarmentFit: string, undergarmentStyle: string }}
 */
export function normalizeCharacterUndergarments(profile = {}, options = {}) {
  return {
    ...profile,
    ...readUndergarmentSelection(profile, options),
  };
}

/**
 * @template {Record<string, unknown>} T
 * @param {T} profile
 * @param {string} name
 * @param {string} value
 * @returns {T & { undergarmentType: string, undergarmentFit: string, undergarmentStyle: string }}
 */
export function applyUndergarmentField(profile, name, value) {
  const next = { ...profile, [name]: value };
  if (name === 'undergarmentType') {
    if (value === 'None') {
      next.undergarmentFit = '';
      next.undergarmentStyle = '';
    } else {
      next.undergarmentFit = profile.undergarmentFit || 'Standard';
      next.undergarmentStyle = profile.undergarmentStyle || 'Neutral';
    }
  }
  return normalizeCharacterUndergarments(next);
}

export function formatUndergarmentDescription(profile = {}) {
  const selection = readUndergarmentSelection(profile);
  if (selection.undergarmentType === 'None') {
    return 'None (non-sexual, clinical life drawing reference)';
  }
  const parts = [selection.undergarmentType].filter(Boolean);
  if (selection.undergarmentFit) parts.push(`${selection.undergarmentFit} fit`);
  if (selection.undergarmentStyle) parts.push(selection.undergarmentStyle);
  return parts.join(', ');
}
