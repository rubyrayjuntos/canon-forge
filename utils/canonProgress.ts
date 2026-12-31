import { AppTab, CharacterProfile, ReferenceImage, SetProfile } from '../types';

export type CanonProgress = {
  hasCharacter: boolean;
  hasFace: boolean;
  hasSet: boolean;
  hasWide: boolean;
  hasMedium: boolean;
  hasCoverage: boolean;
  hasComposite: boolean;
};

export type CanonNextKind =
  | 'forge-character'
  | 'headshot'
  | 'forge-set'
  | 'set-coverage'
  | 'composite'
  | 'scene'
  | 'done';

export type CanonNextAction = {
  kind: CanonNextKind;
  tab: AppTab;
  title: string;
  detail: string;
  cta: string;
};

export function getCanonProgress(
  charProfile: CharacterProfile,
  setProfile: SetProfile,
  setRefs: ReferenceImage[],
  compRefs: ReferenceImage[],
): CanonProgress {
  const hasCharacter = Boolean(charProfile.name?.trim());
  const hasFace = Boolean(charProfile.canonHeadshotUrl);
  const hasSet = Boolean(setProfile.name?.trim());
  const hasWide = setRefs.some((img) => img.type === 'WIDE' && img.status === 'done' && img.url);
  const hasMedium = setRefs.some((img) => img.type === 'MEDIUM' && img.status === 'done' && img.url);
  const hasComposite = compRefs.some((img) => img.status === 'done' && img.url);
  return {
    hasCharacter,
    hasFace,
    hasSet,
    hasWide,
    hasMedium,
    hasCoverage: hasWide && hasMedium,
    hasComposite,
  };
}

export function getNextCanonAction(progress: CanonProgress): CanonNextAction {
  if (!progress.hasCharacter) {
    return {
      kind: 'forge-character',
      tab: 'CharacterForge',
      title: 'Invent a person',
      detail: 'Forge a full character, then lock his face. That face is the identity lock.',
      cta: 'Forge with LLM',
    };
  }
  if (!progress.hasFace) {
    return {
      kind: 'headshot',
      tab: 'CharacterForge',
      title: 'Lock the face',
      detail: `${progress.hasCharacter ? 'Character is named. ' : ''}The first successful headshot becomes the canon face.`,
      cta: 'Generate headshot',
    };
  }
  if (!progress.hasSet) {
    return {
      kind: 'forge-set',
      tab: 'SetForge',
      title: 'Invent a place',
      detail: 'Face is locked. Next invent a set, then shoot wide and medium coverage.',
      cta: 'Randomize Set',
    };
  }
  if (!progress.hasCoverage) {
    return {
      kind: 'set-coverage',
      tab: 'SetForge',
      title: 'Shoot the set',
      detail: progress.hasWide
        ? 'Wide is in. A medium shot locks the acting area.'
        : 'Wide then medium stills lock the space before any composite.',
      cta: progress.hasWide ? 'Generate medium' : 'Generate wide',
    };
  }
  if (!progress.hasComposite) {
    return {
      kind: 'composite',
      tab: 'CompositorForge',
      title: 'Put him in the set',
      detail: 'Character and place are locked. Composite is the first true canon still.',
      cta: 'Forge composite',
    };
  }
  return {
    kind: 'scene',
    tab: 'SceneForge',
    title: 'Canon is locked',
    detail: 'Scene and video are optional. Identity and place are already canon.',
    cta: 'Open Scene',
  };
}
