import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  assembleCanonPack,
  buildSetLockText,
  buildShotContractText,
  CANON_ROLE_ORDER,
  defaultSelectedRoles,
  formatProviderPrompt,
  MUSE_IMAGE_MAX_REFS,
  MUSE_VIDEO_MAX_REFS,
  orderCanonStills,
  selectXaiReferences,
  XAI_MAX_REFS,
  XAI_REF_PRIORITY,
} from './canonPack.js';

const character = {
  id: 'char-1',
  name: 'Rook Vale',
  age: '34',
  gender: 'Male',
  eyes: 'grey',
  hair: 'cropped black',
  build: 'lean',
  skinTone: 'olive',
  distinctiveFeatures: 'broken nose',
  personality: 'quiet',
  backstory: 'dock worker',
  aesthetic: 'Urban spiritual realism',
  wardrobe: 'black coat',
  canonHeadshotUrl: 'data:image/png;base64,FACE',
};

const setProfile = {
  id: 'set-1',
  name: 'Harbor loft',
  locationType: 'Indoor',
  lighting: 'amber practicals',
  ambiance: 'night rain',
  style: 'industrial',
  details: 'wet concrete',
  spatialInvariants: 'Keep the stair on camera left.',
  fixedLandmarks: 'Iron stair, north window.',
  forbiddenChanges: 'Do not move the window.',
  lightingRigLock: 'Key camera-left 45 degrees.',
  canonWideUrl: 'https://cdn.example/wide.png',
  canonMediumUrl: 'https://cdn.example/medium.png',
};

const charRefs = [
  { id: 'r-front', type: 'BODY_NUDE_FRONT', url: 'data:image/png;base64,FRONT', status: 'done' },
  { id: 'r-34', type: 'BODY_NUDE_THREE_QUARTER', url: 'data:image/png;base64,TQ', status: 'done' },
  { id: 'r-profile', type: 'BODY_NUDE_PROFILE', url: 'data:image/png;base64,PROF', status: 'done' },
  { id: 'r-back', type: 'BODY_NUDE_BACK', url: 'data:image/png;base64,BACK', status: 'done' },
  { id: 'r-ward', type: 'WARDROBE', url: 'data:image/png;base64,WARD', status: 'done' },
  { id: 'r-pending', type: 'BODY_NUDE_FRONT', url: '', status: 'pending' },
];

const setRefs = [
  { id: 's-detail', type: 'DETAIL', url: 'data:image/png;base64,DET', status: 'done' },
  { id: 's-light', type: 'LIGHTING', url: 'data:image/png;base64,LIT', status: 'done' },
];

const composites = [
  {
    id: 'c1',
    url: 'data:image/png;base64,COMP1',
    status: 'done',
    verdict: 'approved',
    compositorSpec: {
      action: 'turns toward the window',
      shotType: 'medium',
      cameraAngle: 'eye_level',
      lensPreset: '35mm',
      subjectDistance: 'medium',
      emotionTone: 'quiet resolve',
      landmarkLock: 'Keep the stair camera left.',
    },
  },
  {
    id: 'c2',
    url: 'data:image/png;base64,COMP2',
    status: 'done',
    verdict: 'rejected',
  },
];

const keyframes = [
  { id: 'k1', frameIndex: 0, url: 'data:image/png;base64,KF1', status: 'done' },
  { id: 'k2', frameIndex: 1, url: '', status: 'pending' },
];

describe('canon pack assembly', () => {
  it('collects locked stills in canonical role order and skips missing or unapproved extras', () => {
    const pack = assembleCanonPack({
      character,
      setProfile,
      charRefs,
      setRefs,
      composites,
      keyframes,
      composite: composites[0],
    });

    assert.deepEqual(
      pack.stills.map((still) => still.role),
      [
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
        'composite_1',
        'keyframe_1',
      ]
    );
    assert.equal(pack.stills[0].url, character.canonHeadshotUrl);
    assert.equal(pack.characterId, 'char-1');
    assert.equal(pack.setId, 'set-1');
    assert.match(pack.identityBlock, /Rook Vale/);
    assert.match(pack.identityBlock, /broken nose/);
    assert.match(pack.setLockText, /Keep the stair on camera left/);
    assert.match(pack.setLockText, /Iron stair, north window/);
    assert.match(pack.setLockText, /Do not move the window/);
    assert.match(pack.setLockText, /Key camera-left 45 degrees/);
    assert.match(pack.shotContract, /turns toward the window/);
    assert.match(pack.shotContract, /medium/);
    assert.match(pack.shotContract, /eye_level/);
    assert.match(pack.shotContract, /35mm/);
    assert.equal(pack.stills.some((still) => still.url.includes('COMP2')), false);
  });

  it('omits figure plates, wardrobe, detail, lighting, composites, and keyframes when they were not generated', () => {
    const pack = assembleCanonPack({
      character: { ...character, canonHeadshotUrl: 'https://face' },
      setProfile: { ...setProfile, canonMediumUrl: undefined },
      charRefs: [],
      setRefs: [],
      composites: [],
      keyframes: [],
    });
    assert.deepEqual(
      pack.stills.map((still) => still.role),
      ['face', 'set_wide']
    );
    assert.equal(pack.shotContract, '');
  });

  it('orders stills by the documented role sequence, then by numbered suffix', () => {
    const ordered = orderCanonStills([
      { role: 'keyframe_2', url: 'k2' },
      { role: 'set_wide', url: 'wide' },
      { role: 'composite_2', url: 'c2' },
      { role: 'face', url: 'face' },
      { role: 'composite_1', url: 'c1' },
      { role: 'figure_front', url: 'front' },
    ]);
    assert.deepEqual(
      ordered.map((still) => still.role),
      ['face', 'figure_front', 'set_wide', 'composite_1', 'composite_2', 'keyframe_2']
    );
    assert.deepEqual(CANON_ROLE_ORDER.slice(0, 4), [
      'face',
      'figure_front',
      'figure_three_quarter',
      'figure_profile',
    ]);
  });

  it('lets the caller keep a custom selection and order', () => {
    const pack = assembleCanonPack({
      character,
      setProfile,
      charRefs,
      setRefs,
      composites,
      keyframes,
      selected: [
        { role: 'set_wide', url: setProfile.canonWideUrl },
        { role: 'face', url: character.canonHeadshotUrl },
      ],
    });
    assert.deepEqual(
      pack.stills.map((still) => still.role),
      ['set_wide', 'face']
    );
  });
});

describe('per-provider canon pack formatting', () => {
  const pack = assembleCanonPack({
    character,
    setProfile,
    charRefs,
    setRefs,
    composites,
    keyframes,
    composite: composites[0],
    motionDirection: 'slow push-in, rain on glass',
  });

  it('formats Muse image prompts with @ImageN tags, a legend, and at most 10 refs', () => {
    const formatted = formatProviderPrompt(pack, 'muse-image');
    assert.equal(formatted.images.length <= MUSE_IMAGE_MAX_REFS, true);
    assert.equal(formatted.images.length, 10);
    assert.match(formatted.prompt, /@Image1 is the character's face/);
    assert.match(formatted.prompt, /@Image2 is the figure plate, front/);
    assert.match(formatted.prompt, /Rook Vale/);
    assert.equal(formatted.prompt.includes('<IMAGE_0>'), false);
    assert.deepEqual(
      formatted.images.map((still) => still.role),
      pack.stills.slice(0, 10).map((still) => still.role)
    );
  });

  it('formats Muse video prompts with up to 20 refs and appends motion direction', () => {
    const formatted = formatProviderPrompt(pack, 'muse-video');
    assert.equal(formatted.images.length <= MUSE_VIDEO_MAX_REFS, true);
    assert.equal(formatted.images.length, pack.stills.length);
    assert.match(formatted.prompt, /@Image1 is the character's face/);
    assert.match(formatted.prompt, /slow push-in, rain on glass/);
    assert.match(formatted.prompt, /turns toward the window/);
  });

  it('picks the best 5 xAI refs by documented priority and uses <IMAGE_N> tags', () => {
    assert.deepEqual(XAI_REF_PRIORITY, [
      'face',
      'set_wide',
      'composite',
      'figure_front',
      'set_medium',
    ]);
    const picked = selectXaiReferences(pack.stills);
    assert.equal(picked.length, XAI_MAX_REFS);
    assert.deepEqual(
      picked.map((still) => still.role),
      ['face', 'set_wide', 'composite_1', 'figure_front', 'set_medium']
    );

    const formatted = formatProviderPrompt(pack, 'xai');
    assert.equal(formatted.images.length, 5);
    assert.match(formatted.prompt, /<IMAGE_0> is the character's face/);
    assert.match(formatted.prompt, /<IMAGE_1> is the set wide/);
    assert.match(formatted.prompt, /<IMAGE_2> is the approved composite/);
    assert.equal(formatted.prompt.includes('@Image1'), false);
  });

  it('describes Gemini refs in prose and keeps the inline image order', () => {
    const formatted = formatProviderPrompt(pack, 'gemini');
    assert.equal(formatted.images.length, pack.stills.length);
    assert.match(formatted.prompt, /The first image shows the character's face/);
    assert.match(formatted.prompt, /The second image shows the figure plate, front/);
    assert.equal(formatted.prompt.includes('@Image1'), false);
    assert.equal(formatted.prompt.includes('<IMAGE_0>'), false);
  });

  it('keeps Venice text-only and inlines identity, set lock, and shot contract', () => {
    const formatted = formatProviderPrompt(pack, 'venice');
    assert.deepEqual(formatted.images, []);
    assert.match(formatted.prompt, /Rook Vale/);
    assert.match(formatted.prompt, /Keep the stair on camera left/);
    assert.match(formatted.prompt, /turns toward the window/);
    assert.equal(formatted.prompt.includes('@Image'), false);
    assert.equal(formatted.prompt.includes('<IMAGE_'), false);
  });

  it('builds set lock and shot contract text from the locked profiles', () => {
    assert.match(buildSetLockText(setProfile), /Spatial Invariants/);
    assert.match(buildShotContractText(composites[0].compositorSpec), /shot_type=medium/);
    assert.deepEqual(defaultSelectedRoles(pack.stills).includes('face'), true);
  });
});
