import { buildCharacterIdentityBlock } from '../utils/identityLock.js';

export const MUSE_IMAGE_MAX_REFS = 10;
export const MUSE_VIDEO_MAX_REFS = 20;
export const XAI_MAX_REFS = 5;

export const CANON_ROLE_ORDER = [
  'face',
  'figure_front',
  'figure_three_quarter',
  'figure_profile',
  'figure_back',
  'wardrobe',
  'set_wide',
  'set_medium',
  'set_detail',
  'set_lighting',
  'composite',
  'keyframe',
];

/**
 * xAI grok-imagine-image accepts at most 5 references.
 * Priority when the pack has more stills than that:
 * face, set_wide, composite, figure_front, set_medium.
 */
export const XAI_REF_PRIORITY = ['face', 'set_wide', 'composite', 'figure_front', 'set_medium'];

const FIGURE_ROLE_BY_TYPE = {
  BODY_NUDE_FRONT: 'figure_front',
  BODY_NUDE_THREE_QUARTER: 'figure_three_quarter',
  BODY_NUDE_PROFILE: 'figure_profile',
  BODY_NUDE_BACK: 'figure_back',
};

const ROLE_LABELS = {
  face: "the character's face",
  figure_front: 'the figure plate, front',
  figure_three_quarter: 'the figure plate, three-quarter',
  figure_profile: 'the figure plate, profile',
  figure_back: 'the figure plate, back',
  wardrobe: 'the wardrobe still',
  set_wide: 'the set wide',
  set_medium: 'the set medium',
  set_detail: 'the set detail',
  set_lighting: 'the set lighting',
};

function filled(value, fallback = '') {
  if (value === null || value === undefined) return fallback;
  const text = String(value).trim();
  return text || fallback;
}

function roleFamily(role) {
  const value = String(role || '');
  if (value.startsWith('composite')) return 'composite';
  if (value.startsWith('keyframe')) return 'keyframe';
  return value;
}

function roleIndex(role) {
  const family = roleFamily(role);
  const order = CANON_ROLE_ORDER.indexOf(family);
  return order === -1 ? CANON_ROLE_ORDER.length : order;
}

function numberedSuffix(role) {
  const match = String(role || '').match(/_(\d+)$/);
  return match ? Number(match[1]) : 0;
}

export function roleLabel(role) {
  if (ROLE_LABELS[role]) return ROLE_LABELS[role];
  if (String(role).startsWith('composite_')) {
    return `the approved composite ${String(role).slice('composite_'.length)}`;
  }
  if (String(role).startsWith('keyframe_')) {
    return `the keyframe ${String(role).slice('keyframe_'.length)}`;
  }
  return String(role || 'reference still');
}

export function orderCanonStills(stills) {
  return [...(stills || [])].sort((a, b) => {
    const familyDelta = roleIndex(a.role) - roleIndex(b.role);
    if (familyDelta !== 0) return familyDelta;
    return numberedSuffix(a.role) - numberedSuffix(b.role);
  });
}

function firstDoneUrl(refs, type) {
  const match = (refs || []).find(
    (item) => item && item.type === type && item.status !== 'error' && item.status !== 'pending' && item.url
  );
  return match?.url || '';
}

function pushStill(list, role, url, sourceId) {
  if (!url) return;
  if (list.some((still) => still.url === url && still.role === role)) return;
  list.push({ role, url, sourceId: sourceId || null });
}

export function buildSetLockText(setProfile = {}) {
  return [
    `Set Lock (LOCKED): ${filled(setProfile.name, 'Unnamed location')}.`,
    `Spatial Invariants (LOCKED): ${filled(setProfile.spatialInvariants, 'Preserve room proportions and core circulation geometry.')}`,
    `Fixed Landmarks (LOCKED): ${filled(setProfile.fixedLandmarks, 'Preserve entry, focal structure, and window placement.')}`,
    `Forbidden Changes: ${filled(setProfile.forbiddenChanges, 'Do not relocate major architectural elements or invert layout.')}`,
    `Lighting Rig Lock (LOCKED): ${filled(setProfile.lightingRigLock, 'Key camera-left 45 degrees, low-ratio fill, subtle rim, controlled haze.')}`,
  ].join('\n');
}

export function buildShotContractText(spec) {
  if (!spec) return '';
  return [
    `Shot Contract (LOCKED): action=${filled(spec.action, 'standing in a grounded pause')}`,
    `shot_type=${filled(spec.shotType, 'master')}`,
    `camera_angle=${filled(spec.cameraAngle, 'eye_level')}`,
    `lens=${filled(spec.lensPreset, '35mm')}`,
    `subject_distance=${filled(spec.subjectDistance, 'medium')}`,
    `emotion_tone=${filled(spec.emotionTone, 'quiet resolve')}.`,
    spec.landmarkLock ? `Landmark Lock (LOCKED): ${spec.landmarkLock}` : '',
  ]
    .filter(Boolean)
    .join(', ')
    .replace(', Shot Contract', ' Shot Contract');
}

function collectDefaultStills({ character, setProfile, charRefs, setRefs, composites, keyframes }) {
  const stills = [];
  pushStill(stills, 'face', character?.canonHeadshotUrl, character?.id);

  for (const [type, role] of Object.entries(FIGURE_ROLE_BY_TYPE)) {
    const match = (charRefs || []).find(
      (item) => item?.type === type && item.url && item.status !== 'pending' && item.status !== 'error'
    );
    if (match) pushStill(stills, role, match.url, match.id);
  }

  const wardrobeUrl = firstDoneUrl(charRefs, 'WARDROBE');
  if (wardrobeUrl) {
    const wardrobe = (charRefs || []).find((item) => item?.type === 'WARDROBE' && item.url === wardrobeUrl);
    pushStill(stills, 'wardrobe', wardrobeUrl, wardrobe?.id);
  }

  pushStill(stills, 'set_wide', setProfile?.canonWideUrl, setProfile?.id);
  pushStill(stills, 'set_medium', setProfile?.canonMediumUrl, setProfile?.id);

  const detailUrl = firstDoneUrl(setRefs, 'DETAIL');
  if (detailUrl) {
    const detail = (setRefs || []).find((item) => item?.type === 'DETAIL' && item.url === detailUrl);
    pushStill(stills, 'set_detail', detailUrl, detail?.id);
  }
  const lightingUrl = firstDoneUrl(setRefs, 'LIGHTING');
  if (lightingUrl) {
    const lighting = (setRefs || []).find((item) => item?.type === 'LIGHTING' && item.url === lightingUrl);
    pushStill(stills, 'set_lighting', lightingUrl, lighting?.id);
  }

  const approvedComposites = (composites || []).filter(
    (item) => item?.url && item.status !== 'error' && item.status !== 'pending' && item.verdict === 'approved'
  );
  approvedComposites.forEach((item, index) => {
    pushStill(stills, `composite_${index + 1}`, item.url, item.id);
  });

  const doneKeyframes = (keyframes || []).filter(
    (item) => item?.url && (item.status === 'done' || !item.status)
  );
  doneKeyframes.forEach((item, index) => {
    const number = Number.isFinite(item.frameIndex) ? item.frameIndex + 1 : index + 1;
    pushStill(stills, `keyframe_${number}`, item.url, item.id);
  });

  return orderCanonStills(stills);
}

export function defaultSelectedRoles(stills) {
  return (stills || []).map((still) => still.role);
}

export function assembleCanonPack({
  character,
  setProfile,
  charRefs = [],
  setRefs = [],
  composites = [],
  keyframes = [],
  composite,
  selected,
  motionDirection = '',
  createdAt,
} = {}) {
  const stills = Array.isArray(selected) && selected.length
    ? selected
        .filter((still) => still?.url && still?.role)
        .map((still) => ({
          role: still.role,
          url: still.url,
          sourceId: still.sourceId || null,
        }))
    : collectDefaultStills({ character, setProfile, charRefs, setRefs, composites, keyframes });

  const shotSpec = composite?.compositorSpec || composites.find((item) => item?.verdict === 'approved')?.compositorSpec;

  return {
    characterId: character?.id || null,
    setId: setProfile?.id || null,
    characterName: character?.name || '',
    setName: setProfile?.name || '',
    stills,
    identityBlock: buildCharacterIdentityBlock(character || {}, {
      hasFaceReference: Boolean(character?.canonHeadshotUrl),
    }),
    setLockText: buildSetLockText(setProfile || {}),
    shotContract: buildShotContractText(shotSpec),
    motionDirection: filled(motionDirection),
    createdAt: createdAt || new Date().toISOString(),
  };
}

function legendLines(stills, tagForIndex) {
  return stills.map((still, index) => `${tagForIndex(index)} is ${roleLabel(still.role)}`);
}

function proseOrdinal(index) {
  const names = [
    'first',
    'second',
    'third',
    'fourth',
    'fifth',
    'sixth',
    'seventh',
    'eighth',
    'ninth',
    'tenth',
    'eleventh',
    'twelfth',
    'thirteenth',
    'fourteenth',
    'fifteenth',
    'sixteenth',
    'seventeenth',
    'eighteenth',
    'nineteenth',
    'twentieth',
  ];
  return names[index] || `${index + 1}th`;
}

function packBody(pack, { includeMotion }) {
  const parts = [
    pack.identityBlock,
    pack.setLockText,
    pack.shotContract,
    includeMotion && pack.motionDirection ? `Motion / scene direction: ${pack.motionDirection}` : '',
  ].filter(Boolean);
  return parts.join('\n\n');
}

export function selectXaiReferences(stills) {
  const remaining = [...(stills || [])];
  const picked = [];

  const take = (predicate) => {
    const index = remaining.findIndex(predicate);
    if (index === -1) return;
    picked.push(remaining[index]);
    remaining.splice(index, 1);
  };

  for (const family of XAI_REF_PRIORITY) {
    if (picked.length >= XAI_MAX_REFS) break;
    if (family === 'composite') {
      take((still) => roleFamily(still.role) === 'composite');
    } else {
      take((still) => still.role === family);
    }
  }

  for (const still of remaining) {
    if (picked.length >= XAI_MAX_REFS) break;
    picked.push(still);
  }

  return picked;
}

function capStills(stills, max) {
  return (stills || []).slice(0, max);
}

export function formatProviderPrompt(pack, provider) {
  const stills = pack?.stills || [];
  const motion = provider === 'muse-video';

  if (provider === 'venice') {
    return {
      provider,
      images: [],
      prompt: packBody(pack, { includeMotion: true }),
    };
  }

  if (provider === 'xai') {
    const images = selectXaiReferences(stills);
    const legend = legendLines(images, (index) => `<IMAGE_${index}>`).join('; ');
    return {
      provider,
      images,
      prompt: [`Reference images are attached in order. ${legend}.`, packBody(pack, { includeMotion: false })]
        .filter(Boolean)
        .join('\n\n'),
    };
  }

  if (provider === 'gemini') {
    const images = stills;
    const legend = images
      .map((still, index) => `The ${proseOrdinal(index)} image shows ${roleLabel(still.role)}.`)
      .join(' ');
    return {
      provider,
      images,
      prompt: [legend, packBody(pack, { includeMotion: false })].filter(Boolean).join('\n\n'),
    };
  }

  const max = provider === 'muse-video' ? MUSE_VIDEO_MAX_REFS : MUSE_IMAGE_MAX_REFS;
  const images = capStills(stills, max);
  const legend = legendLines(images, (index) => `@Image${index + 1}`).join('; ');
  return {
    provider,
    images,
    prompt: [`${legend}.`, packBody(pack, { includeMotion: motion })].filter(Boolean).join('\n\n'),
  };
}

export function museReferenceInstruction(referenceImages, roles = []) {
  if (!Array.isArray(referenceImages) || referenceImages.length === 0) return '';
  return referenceImages
    .map((_, index) => {
      const role = roles[index];
      const label = role ? roleLabel(role) : index === 0 ? "the character's face" : 'a locked canon still';
      return `@Image${index + 1} is ${label}`;
    })
    .join('; ') + '.';
}
