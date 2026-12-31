import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildCharacterIdentityBlock,
  faceReferenceInstruction,
  HEADSHOT_NEGATIVE_CONSTRAINTS,
  HEADSHOT_SCENE,
  isBodyStudyShot,
  isFaceEstablishingShot,
  isFigureStudyShot,
  pickAutoLockPatch,
  pickLockedShotReferences,
  requiresCanonFace,
  setLockReferenceUrl,
  shouldUseInitImage,
  shouldUseLockedInitImage,
  shotAspectRatio,
  vaultAspectClass,
  xaiReferenceInstruction,
} from './identityLock.js';

describe('identity lock', () => {
  it('requires a canon face for every character shot except headshot', () => {
    assert.equal(requiresCanonFace('HEADSHOT'), false);
    assert.equal(requiresCanonFace('WARDROBE'), true);
    assert.equal(requiresCanonFace('BODY_REVERSE'), true);
    assert.equal(isFaceEstablishingShot('HEADSHOT'), true);
  });

  it('auto-locks the first headshot, wide, and medium stills', () => {
    assert.deepEqual(
      pickAutoLockPatch('CharacterForge', 'HEADSHOT', 'https://face'),
      { canonHeadshotUrl: 'https://face' }
    );
    assert.deepEqual(
      pickAutoLockPatch('SetForge', 'WIDE', 'https://wide'),
      { canonWideUrl: 'https://wide' }
    );
    assert.deepEqual(
      pickAutoLockPatch('SetForge', 'MEDIUM', 'https://medium'),
      { canonMediumUrl: 'https://medium' }
    );
    assert.equal(pickAutoLockPatch('CharacterForge', 'WARDROBE', 'https://x'), null);
  });

  it('uses the locked wide as the set reference for later coverage', () => {
    const profile = { canonWideUrl: 'https://wide', canonMediumUrl: 'https://medium' };
    assert.equal(setLockReferenceUrl(profile, 'WIDE'), 'https://wide');
    assert.equal(setLockReferenceUrl(profile, 'MEDIUM'), 'https://wide');
    assert.equal(setLockReferenceUrl({}, 'MEDIUM'), undefined);
  });

  it('attaches a hard face-match instruction only when a reference image exists', () => {
    assert.equal(faceReferenceInstruction(false), '');
    assert.match(faceReferenceInstruction(true), /FACE REFERENCE IMAGE IS ATTACHED/);
    const withRef = buildCharacterIdentityBlock(
      { name: 'Rook Vale', age: '34', gender: 'Male', distinctiveFeatures: 'broken nose' },
      { hasFaceReference: true }
    );
    assert.match(withRef, /Rook Vale/);
    assert.match(withRef, /broken nose/);
    assert.match(withRef, /FACE REFERENCE IMAGE IS ATTACHED/);
    const withoutRef = buildCharacterIdentityBlock({ name: 'Rook Vale' }, { hasFaceReference: false });
    assert.doesNotMatch(withoutRef, /FACE REFERENCE IMAGE IS ATTACHED/);
  });

  it('writes a face-only identity block for headshots', () => {
    const block = buildCharacterIdentityBlock(
      {
        name: 'Rook Vale',
        distinctiveFeatures: 'forehead rune, cheek scars, bald scalp',
        wardrobe: 'oversized black hoodie, ripped jeans, combat boots',
      },
      { shotType: 'HEADSHOT' }
    );
    assert.match(block, /MANDATORY FACE/);
    assert.match(block, /forehead rune/);
    assert.match(block, /collar, neckline, or shoulders/);
    assert.doesNotMatch(block, /shoulder-to-waist ratio/);
    assert.match(HEADSHOT_SCENE, /clavicle/);
    assert.match(HEADSHOT_NEGATIVE_CONSTRAINTS, /full body/);
  });

  it('does not init-image a body shot on local SD from a headshot', () => {
    assert.equal(
      shouldUseInitImage({ provider: 'local-llm', forgeType: 'CharacterForge', type: 'WARDROBE' }),
      false
    );
    assert.equal(
      shouldUseInitImage({ provider: 'local-sd', forgeType: 'CharacterForge', type: 'HEADSHOT' }),
      true
    );
    assert.equal(
      shouldUseInitImage({ provider: 'local-llm', forgeType: 'CompositorForge', type: 'CINEMATIC_COMPOSITE' }),
      false
    );
  });

  it('uses the xAI edit path for every locked character, composite, and keyframe shot', () => {
    assert.equal(
      shouldUseInitImage({ provider: 'xai', forgeType: 'CharacterForge', type: 'WARDROBE' }),
      true
    );
    assert.equal(
      shouldUseInitImage({ provider: 'xai', forgeType: 'CharacterForge', type: 'BODY_REVERSE' }),
      true
    );
    assert.equal(
      shouldUseInitImage({ provider: 'xai', forgeType: 'CharacterForge', type: 'HEADSHOT' }),
      true
    );
    assert.equal(
      shouldUseInitImage({ provider: 'xai', forgeType: 'CompositorForge', type: 'CINEMATIC_COMPOSITE' }),
      true
    );
    assert.equal(
      shouldUseInitImage({ provider: 'xai', forgeType: 'SceneForge', type: 'CINEMATIC_COMPOSITE' }),
      true
    );
  });

  it('attaches the canon face on xAI character sheets after the headshot lock', () => {
    assert.deepEqual(
      pickLockedShotReferences({
        provider: 'xai',
        forgeType: 'CharacterForge',
        type: 'HEADSHOT',
      }),
      []
    );
    assert.deepEqual(
      pickLockedShotReferences({
        provider: 'xai',
        forgeType: 'CharacterForge',
        type: 'WARDROBE',
        canonHeadshotUrl: 'https://face',
      }),
      ['https://face']
    );
    assert.deepEqual(
      pickLockedShotReferences({
        provider: 'xai',
        forgeType: 'CharacterForge',
        type: 'BODY_REVERSE',
        canonHeadshotUrl: 'https://face',
      }),
      []
    );
    assert.deepEqual(
      pickLockedShotReferences({
        provider: 'gemini',
        forgeType: 'CharacterForge',
        type: 'WARDROBE',
        canonHeadshotUrl: 'https://face',
      }),
      ['https://face']
    );
    assert.deepEqual(
      pickLockedShotReferences({
        provider: 'local-sd',
        forgeType: 'CharacterForge',
        type: 'WARDROBE',
        canonHeadshotUrl: 'https://face',
      }),
      []
    );
  });

  it('attaches face then set still for xAI composites and keyframes', () => {
    const setProfile = { canonWideUrl: 'https://wide', canonMediumUrl: 'https://medium' };
    assert.deepEqual(
      pickLockedShotReferences({
        provider: 'xai',
        forgeType: 'CompositorForge',
        type: 'CINEMATIC_COMPOSITE',
        canonHeadshotUrl: 'https://face',
        setProfile,
      }),
      ['https://face', 'https://wide']
    );
    assert.deepEqual(
      pickLockedShotReferences({
        provider: 'gemini',
        forgeType: 'CompositorForge',
        type: 'CINEMATIC_COMPOSITE',
        canonHeadshotUrl: 'https://face',
        setProfile,
      }),
      ['https://face', 'https://wide']
    );
    assert.deepEqual(
      pickLockedShotReferences({
        provider: 'xai',
        forgeType: 'SceneForge',
        canonHeadshotUrl: 'https://face',
        setProfile,
      }),
      ['https://face', 'https://wide']
    );
    assert.deepEqual(
      pickLockedShotReferences({
        provider: 'gemini',
        forgeType: 'SceneForge',
        canonHeadshotUrl: 'https://face',
        setProfile,
      }),
      ['https://face']
    );
    assert.equal(
      shouldUseLockedInitImage({
        provider: 'gemini',
        forgeType: 'SceneForge',
        referenceImages: ['https://face'],
      }),
      false
    );
    assert.equal(
      shouldUseLockedInitImage({
        provider: 'xai',
        forgeType: 'SceneForge',
        referenceImages: ['https://face', 'https://wide'],
      }),
      true
    );
  });

  it('uses an uploaded photo as the headshot reference except on Venice', () => {
    assert.deepEqual(
      pickLockedShotReferences({
        provider: 'xai',
        forgeType: 'CharacterForge',
        type: 'HEADSHOT',
        uploadedPhoto: 'data:image/jpeg;base64,abc',
      }),
      ['data:image/jpeg;base64,abc']
    );
    assert.deepEqual(
      pickLockedShotReferences({
        provider: 'venice',
        forgeType: 'CharacterForge',
        type: 'HEADSHOT',
        uploadedPhoto: 'data:image/jpeg;base64,abc',
      }),
      []
    );
  });

  it('names xAI multi-reference slots in prompt order', () => {
    assert.equal(xaiReferenceInstruction(['https://face']), '');
    assert.match(
      xaiReferenceInstruction(['https://face', 'https://wide'], { hasFace: true, hasSet: true }),
      /<IMAGE_0> is the canon face/
    );
    assert.match(
      xaiReferenceInstruction(['https://face', 'https://wide'], { hasFace: true, hasSet: true }),
      /<IMAGE_1> is the locked set still/
    );
  });

  it('keeps body-study identity descriptive without substituting a training kit', () => {
    const block = buildCharacterIdentityBlock(
      {
        name: 'Rook Vale',
        wardrobe: 'open shirt, optional boxer-briefs',
      },
      { shotType: 'BODY_REVERSE', hasFaceReference: false }
    );
    assert.doesNotMatch(block, /Signature wardrobe/);
    assert.doesNotMatch(block, /boxer-briefs/);
    assert.doesNotMatch(block, /training kit/);
    assert.doesNotMatch(block, /compression shirt/);
    assert.doesNotMatch(block, /FACE REFERENCE IMAGE IS ATTACHED/);
    assert.doesNotMatch(block, /Styling DNA:/);
  });

  it('omits signature wardrobe from figure-study identity blocks, including the default fallback', () => {
    const withWardrobe = buildCharacterIdentityBlock(
      {
        name: 'Rook Vale',
        wardrobe: 'open shirt, optional boxer-briefs',
      },
      { shotType: 'BODY_NUDE_FRONT', hasFaceReference: false }
    );
    assert.doesNotMatch(withWardrobe, /Signature wardrobe/);
    assert.doesNotMatch(withWardrobe, /boxer-briefs/);
    assert.doesNotMatch(withWardrobe, /Styling DNA:/);

    const withDefaultWardrobe = buildCharacterIdentityBlock(
      { name: 'Rook Vale' },
      { shotType: 'BODY_NUDE_THREE_QUARTER', hasFaceReference: false }
    );
    assert.doesNotMatch(withDefaultWardrobe, /Signature wardrobe/);
    assert.doesNotMatch(withDefaultWardrobe, /weathered dark jacket/);
    assert.doesNotMatch(withDefaultWardrobe, /charcoal tee/);
    assert.doesNotMatch(withDefaultWardrobe, /utilitarian trousers/);
    assert.doesNotMatch(withDefaultWardrobe, /worn boots/);

    const wardrobeShot = buildCharacterIdentityBlock(
      { name: 'Rook Vale' },
      { shotType: 'WARDROBE', hasFaceReference: false }
    );
    assert.match(wardrobeShot, /Signature wardrobe/);
    assert.match(wardrobeShot, /weathered dark jacket/);
  });

  it('omits signature wardrobe from BODY_REVERSE identity blocks, including the default fallback', () => {
    const withWardrobe = buildCharacterIdentityBlock(
      {
        name: 'Rook Vale',
        wardrobe: 'open shirt, optional boxer-briefs',
      },
      { shotType: 'BODY_REVERSE', hasFaceReference: false }
    );
    assert.doesNotMatch(withWardrobe, /Signature wardrobe/);
    assert.doesNotMatch(withWardrobe, /boxer-briefs/);
    assert.doesNotMatch(withWardrobe, /Styling DNA:/);

    const withDefaultWardrobe = buildCharacterIdentityBlock(
      { name: 'Rook Vale' },
      { shotType: 'BODY_REVERSE', hasFaceReference: false }
    );
    assert.doesNotMatch(withDefaultWardrobe, /Signature wardrobe/);
    assert.doesNotMatch(withDefaultWardrobe, /weathered dark jacket/);
    assert.doesNotMatch(withDefaultWardrobe, /charcoal tee/);
    assert.doesNotMatch(withDefaultWardrobe, /utilitarian trousers/);
    assert.doesNotMatch(withDefaultWardrobe, /worn boots/);

    const wardrobeShot = buildCharacterIdentityBlock(
      { name: 'Rook Vale' },
      { shotType: 'WARDROBE', hasFaceReference: false }
    );
    assert.match(wardrobeShot, /Signature wardrobe/);
    assert.match(wardrobeShot, /weathered dark jacket/);
    assert.match(wardrobeShot, /Styling DNA:/);
  });

  it('omits Styling DNA from body-study identity blocks and keeps it on wardrobe shots', () => {
    for (const shotType of ['BODY_REVERSE', 'BODY_NUDE_FRONT', 'BODY_NUDE_THREE_QUARTER', 'BODY_NUDE_PROFILE', 'BODY_NUDE_BACK']) {
      const block = buildCharacterIdentityBlock(
        {
          name: 'Khalil Morrow',
          aesthetic: 'neo-noir urban mystic clad in weathered leather and ritual tattoos beneath street grit.',
        },
        { shotType, hasFaceReference: false }
      );
      assert.doesNotMatch(block, /Styling DNA:/);
      assert.doesNotMatch(block, /weathered leather/);
    }

    const wardrobeShot = buildCharacterIdentityBlock(
      {
        name: 'Khalil Morrow',
        aesthetic: 'neo-noir urban mystic clad in weathered leather and ritual tattoos beneath street grit.',
        wardrobe: 'leather jacket, tank top, jeans and boots',
      },
      { shotType: 'WARDROBE', hasFaceReference: false }
    );
    assert.match(wardrobeShot, /Styling DNA:/);
    assert.match(wardrobeShot, /weathered leather/);
    assert.match(wardrobeShot, /Signature wardrobe/);
  });

  it('recognizes figure-study shot types without adding provider policy', () => {
    assert.equal(isFigureStudyShot('BODY_NUDE_FRONT'), true);
    assert.equal(isFigureStudyShot('BODY_REVERSE'), false);
    assert.equal(isFigureStudyShot('WARDROBE'), false);
    assert.equal(isBodyStudyShot('BODY_REVERSE'), true);
    assert.equal(isBodyStudyShot('BODY_NUDE_FRONT'), true);
    assert.equal(isBodyStudyShot('WARDROBE'), false);
  });

  it('does not attach the canon headshot as a reference for figure-study shots', () => {
    for (const provider of ['xai', 'gemini', 'muse', 'local-sd', 'local-llm', 'venice', 'aws']) {
      for (const type of ['BODY_NUDE_FRONT', 'BODY_NUDE_THREE_QUARTER', 'BODY_NUDE_PROFILE', 'BODY_NUDE_BACK']) {
        assert.deepEqual(
          pickLockedShotReferences({
            provider,
            forgeType: 'CharacterForge',
            type,
            canonHeadshotUrl: 'https://face',
          }),
          []
        );
      }
    }

    assert.deepEqual(
      pickLockedShotReferences({
        provider: 'xai',
        forgeType: 'CharacterForge',
        type: 'WARDROBE',
        canonHeadshotUrl: 'https://face',
      }),
      ['https://face']
    );
  });

  it('does not attach the canon headshot as a reference for BODY_REVERSE on any provider', () => {
    for (const provider of ['xai', 'gemini', 'local-sd', 'local-llm', 'venice', 'aws']) {
      assert.deepEqual(
        pickLockedShotReferences({
          provider,
          forgeType: 'CharacterForge',
          type: 'BODY_REVERSE',
          canonHeadshotUrl: 'https://face',
        }),
        []
      );
    }

    assert.deepEqual(
      pickLockedShotReferences({
        provider: 'gemini',
        forgeType: 'CharacterForge',
        type: 'WARDROBE',
        canonHeadshotUrl: 'https://face',
      }),
      ['https://face']
    );
    assert.deepEqual(
      pickLockedShotReferences({
        provider: 'muse',
        forgeType: 'CharacterForge',
        type: 'WARDROBE',
        canonHeadshotUrl: 'https://face',
      }),
      ['https://face']
    );
    assert.deepEqual(
      pickLockedShotReferences({
        provider: 'muse',
        forgeType: 'CompositorForge',
        type: 'CINEMATIC_COMPOSITE',
        canonHeadshotUrl: 'https://face',
        setProfile: { canonWideUrl: 'https://wide' },
      }),
      ['https://face', 'https://wide']
    );
  });

  it('uses portrait frames for wardrobe and body shots', () => {
    assert.equal(shotAspectRatio('HEADSHOT'), '1:1');
    assert.equal(shotAspectRatio('WARDROBE'), '3:4');
    assert.equal(shotAspectRatio('ACTION'), '3:4');
    assert.equal(shotAspectRatio('WIDE'), '16:9');
    assert.equal(vaultAspectClass('WARDROBE'), 'aspect-[3/4]');
    assert.equal(vaultAspectClass('HEADSHOT'), 'aspect-square');
  });
});
