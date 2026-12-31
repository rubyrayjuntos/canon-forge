function filled(value, fallback) {
  if (value === null || value === undefined) return fallback;
  const s = String(value).trim();
  return s ? s : fallback;
}

export function faceReferenceInstruction(hasFaceReference) {
  if (!hasFaceReference) return '';
  return [
    'FACE REFERENCE IMAGE IS ATTACHED. This is the canon identity.',
    'Reproduce this exact person. Do not beautify, age-shift, gender-shift, or invent a sibling.',
    'Match skull shape, eye spacing, nose, mouth, hairline, facial hair, skin tone, and distinctive markers.',
  ].join(' ');
}

export function buildCharacterIdentityBlock(profile, options = {}) {
  const name = filled(profile?.name, 'Unnamed Subject');
  const age = filled(profile?.age, '32');
  const gender = filled(profile?.gender, 'adult');
  const build = filled(profile?.build, 'athletic with natural proportions');
  const skinTone = filled(profile?.skinTone, 'medium skin tone with natural texture');
  const eyes = filled(profile?.eyes, 'dark brown');
  const hair = filled(profile?.hair, 'short textured hair');
  const distinct = filled(
    profile?.distinctiveFeatures,
    'defined jawline, subtle asymmetry around brows, realistic skin pores'
  );
  const wardrobe = filled(
    profile?.wardrobe,
    'weathered dark jacket, charcoal tee, utilitarian trousers, worn boots'
  );
  const personality = filled(
    profile?.personality,
    'Calm, observant, emotionally contained under pressure.'
  );
  const backstory = filled(
    profile?.backstory,
    'Carries lived urban history; disciplined and self-possessed.'
  );
  const aesthetic = filled(profile?.aesthetic, 'Urban spiritual realism');
  const faceLine = faceReferenceInstruction(Boolean(options.hasFaceReference));
  const isHeadshot = options.shotType === 'HEADSHOT';
  const isBodyStudy = isBodyStudyShot(options.shotType);

  if (isHeadshot) {
    return [
      `Identity Lock (MANDATORY FACE): ${name}, ${age}y/o ${gender}.`,
      `Face fill: ${skinTone}, ${eyes} eyes, ${hair}. Distinctive facial markers to reproduce exactly: ${distinct}.`,
      `Expression: neutral, eyes into lens, no smile. Personality only as gaze: ${personality}`,
      `In-frame wardrobe only: collar, neckline, or shoulders of ${wardrobe}. Do not show waist, legs, feet, or a standing figure.`,
      'Consistency priorities (do not drift): skull shape, eye spacing, iris color, nose, mouth, hairline/bald pattern, facial hair, scarring, tattoos, eyewear, and skin texture.',
      faceLine,
    ].filter(Boolean).join('\n');
  }

  return [
    `Identity Lock (MANDATORY): ${name}, ${age}y/o ${gender}, ${build}, ${skinTone}, ${eyes} eyes, ${hair}. Distinctive markers: ${distinct}.`,
    `Narrative Cues: ${personality} Backstory signal: ${backstory}.`,
    isBodyStudy
      ? ''
      : `Styling DNA: ${aesthetic}. Signature wardrobe: ${wardrobe}.`,
    'Consistency priorities (do not drift): preserve facial-hair geometry, eyewear shape if present, hairline and temple shape, shoulder-to-waist ratio, chest/body hair pattern, and bone landmarks (clavicle/jawline).',
    faceLine,
  ].filter(Boolean).join('\n');
}

export const HEADSHOT_SCENE = [
  'SHOT TYPE: tight cinematic head-and-shoulders portrait, not a full-body image.',
  'Framing: 85mm portrait lens, camera at eye height, face centered, eyes on the upper third.',
  'Crop: top of head to upper chest / clavicle only. Face occupies most of the frame.',
  'Background: plain dark studio, out-of-focus, no environment, no floor, no feet.',
  'Detail: microscopic skin texture, pores, iris detail, and every distinctive facial marker sharp.',
  'Single subject, single camera, one face. No wide shot, no standing pose, no fashion lookbook.',
].join(' ');

export const HEADSHOT_NEGATIVE_CONSTRAINTS = [
  'full body',
  'full-length',
  'head to toe',
  'standing figure',
  'wide shot',
  'establishing shot',
  'feet',
  'shoes',
  'boots',
  'legs',
  'knees',
  'torso below chest',
  'triptych',
  'diptych',
  'contact sheet',
  'split screen',
  'collage',
  'duplicate person',
  'multiple panels',
].join(', ');

export function isFaceEstablishingShot(type) {
  return type === 'HEADSHOT';
}

export function isFigureStudyShot(type) {
  return String(type).startsWith('BODY_NUDE');
}

export function isBodyStudyShot(type) {
  return type === 'BODY_REVERSE' || isFigureStudyShot(type);
}

export function requiresCanonFace(type) {
  return type !== 'HEADSHOT';
}

export function isSetEstablishingShot(type) {
  return type === 'WIDE';
}

export function setLockReferenceUrl(profile, type) {
  if (!profile) return undefined;
  if (type === 'WIDE') return profile.canonWideUrl || undefined;
  return profile.canonWideUrl || profile.canonMediumUrl || undefined;
}

export const XAI_MAX_REFERENCE_IMAGES = 5;

export function shouldUseInitImage({ provider, forgeType, type }) {
  if (provider === 'venice' || provider === 'aws') return false;
  // grok-imagine-image uses /v1/images/edits for identity lock on every locked shot.
  if (provider === 'xai' || provider === 'muse') return true;
  if (provider === 'local-llm' || provider === 'local-sd') {
    if (forgeType === 'SetForge') return true;
    if (forgeType === 'CompositorForge') return false;
    return type === 'HEADSHOT' || type === 'EXPRESSION';
  }
  return true;
}

function uniqueUrls(urls) {
  const seen = new Set();
  const list = [];
  for (const url of urls) {
    if (typeof url !== 'string' || !url || seen.has(url)) continue;
    seen.add(url);
    list.push(url);
  }
  return list;
}

export function lockedSetStillUrl(profile) {
  if (!profile) return undefined;
  return profile.canonWideUrl || profile.canonMediumUrl || undefined;
}

/**
 * Reference stills to attach for a locked shot.
 * xAI grok-imagine-image accepts up to 5 images on /v1/images/edits.
 * Character sheets send the canon face. Composites and keyframes send face then set still.
 * Gemini compositor keeps face + set; Gemini keyframes keep face only.
 */
export function pickLockedShotReferences({
  provider,
  forgeType,
  type,
  canonHeadshotUrl,
  setProfile,
  uploadedPhoto,
} = {}) {
  if (provider === 'venice' || provider === 'aws') return [];

  if (uploadedPhoto) {
    return uniqueUrls([uploadedPhoto]).slice(0, XAI_MAX_REFERENCE_IMAGES);
  }

  if (forgeType === 'CharacterForge') {
    const establishingHeadshot = type === 'HEADSHOT' && !canonHeadshotUrl;
    if (establishingHeadshot || !canonHeadshotUrl) return [];
    if (isBodyStudyShot(type)) return [];
    const useInit = shouldUseInitImage({ provider, forgeType, type });
    if (provider === 'gemini' || provider === 'xai' || provider === 'muse' || useInit) {
      return [canonHeadshotUrl];
    }
    return [];
  }

  if (forgeType === 'SetForge') {
    const setRef = setLockReferenceUrl(setProfile, type);
    return setRef ? [setRef] : [];
  }

  const face = canonHeadshotUrl || undefined;
  const setStill = lockedSetStillUrl(setProfile);

  if (forgeType === 'CompositorForge') {
    const useInit = Boolean(face) && shouldUseInitImage({
      provider,
      forgeType,
      type: type || 'CINEMATIC_COMPOSITE',
    });
    const attachFace = Boolean(face) && (provider === 'gemini' || provider === 'xai' || provider === 'muse' || useInit);
    const refs = [];
    if (attachFace) refs.push(face);
    if ((provider === 'gemini' || provider === 'xai' || provider === 'muse') && setStill) refs.push(setStill);
    const maxRefs = provider === 'muse' ? 10 : XAI_MAX_REFERENCE_IMAGES;
    return uniqueUrls(refs).slice(0, maxRefs);
  }

  if (forgeType === 'SceneForge') {
    if (provider === 'gemini') return face ? [face] : [];
    if (provider === 'xai') {
      return uniqueUrls([face, setStill]).slice(0, XAI_MAX_REFERENCE_IMAGES);
    }
    if (provider === 'muse') {
      return uniqueUrls([face, setStill]).slice(0, 10);
    }
    return [];
  }

  return [];
}

export function shouldUseLockedInitImage({ provider, forgeType, type, referenceImages }) {
  if (!Array.isArray(referenceImages) || referenceImages.length === 0) return false;
  if (provider === 'gemini' && forgeType === 'SceneForge') return false;
  if (provider === 'xai' || provider === 'muse') return true;
  return shouldUseInitImage({ provider, forgeType, type });
}

export function xaiReferenceInstruction(referenceImages, { hasFace, hasSet } = {}) {
  if (!Array.isArray(referenceImages) || referenceImages.length < 2) return '';
  const parts = ['Reference images are attached in order.'];
  if (hasFace) parts.push('<IMAGE_0> is the canon face. Reproduce this exact person.');
  if (hasSet) {
    const setIndex = hasFace ? 1 : 0;
    parts.push(`<IMAGE_${setIndex}> is the locked set still. Match architecture, materials, and lighting.`);
  }
  return parts.join(' ');
}

export function pickAutoLockPatch(forgeType, type, url) {
  if (!url) return null;
  if (forgeType === 'CharacterForge' && type === 'HEADSHOT') {
    return { canonHeadshotUrl: url };
  }
  if (forgeType === 'SetForge' && type === 'WIDE') {
    return { canonWideUrl: url };
  }
  if (forgeType === 'SetForge' && type === 'MEDIUM') {
    return { canonMediumUrl: url };
  }
  return null;
}

export function shotAspectRatio(type) {
  if (type === 'HEADSHOT') return '1:1';
  if (
    type === 'WIDE' ||
    type === 'MEDIUM' ||
    type === 'POV' ||
    type === 'DETAIL' ||
    type === 'PLAN' ||
    type === 'LIGHTING' ||
    type === 'EXPRESSION' ||
    type === 'CINEMATIC_COMPOSITE'
  ) {
    return '16:9';
  }
  return '3:4';
}

export function vaultAspectClass(type) {
  const ratio = shotAspectRatio(type);
  if (ratio === '1:1') return 'aspect-square';
  if (ratio === '3:4') return 'aspect-[3/4]';
  return 'aspect-video';
}
