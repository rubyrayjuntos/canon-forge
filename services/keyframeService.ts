import { CharacterProfile, SetProfile, Keyframe, KeyframeScene } from '../types';
import { AESTHETIC_PROMPT_CORE } from '../constants';
import { AwsCredentials, ProviderConfig } from './geminiService';
import {
  buildCharacterIdentityBlock,
  pickLockedShotReferences,
  shouldUseLockedInitImage,
  xaiReferenceInstruction,
} from '../utils/identityLock.js';

// Exported so SceneForgePanel can call it directly for single-frame regeneration
export function buildKeyframePrompt(
  char: CharacterProfile,
  set: SetProfile,
  sceneAction: string,
  frameIndex: number,
  frameCount: number,
  timestampSeconds: number,
  beat: string, // empty string in auto mode, user text in manual mode
  wardrobe: string,
  options?: { referenceImages?: string[]; provider?: ProviderConfig['provider'] }
): string {
  const isAuto = beat.trim() === '';
  let temporalStage: string;

  if (isAuto) {
    if (frameIndex === 0) {
      temporalStage = `Scene opening. ${sceneAction}: just beginning.`;
    } else if (frameIndex === frameCount - 1) {
      temporalStage = `Scene end. ${sceneAction}: complete.`;
    } else {
      const fraction = Math.round((frameIndex / (frameCount - 1)) * 100);
      temporalStage = `Scene midpoint at ${timestampSeconds}s. ${sceneAction}: ${fraction}% complete.`;
    }
  } else {
    temporalStage = beat.trim();
  }

  const referenceImages = options?.referenceImages || [];
  const faceUrl = char.canonHeadshotUrl;
  const hasFace = Boolean(faceUrl && referenceImages.includes(faceUrl));
  const hasSet = Boolean(set.canonWideUrl || set.canonMediumUrl) &&
    referenceImages.some((url) => url === set.canonWideUrl || url === set.canonMediumUrl);

  return `${AESTHETIC_PROMPT_CORE}
    Scene Composition: Character in environment.
    ${buildCharacterIdentityBlock(char, { hasFaceReference: hasFace || Boolean(char.canonHeadshotUrl) })}
    ${wardrobe ? `Signature Wardrobe: ${wardrobe}.` : ''}
    Environment: ${set.name}, ${set.locationType}, ${set.style} style, ${set.lighting} lighting. ${set.details}.
    Action: ${temporalStage}
    ${options?.provider === 'xai' ? xaiReferenceInstruction(referenceImages, { hasFace, hasSet }) : ''}
    Style: High-fidelity cinematic photography. Keyframe ${frameIndex + 1} of ${frameCount}.`.trim();
}

export function computeFrameCount(totalDuration: number, intervalSeconds: number): number {
  const interval = Math.max(1, Math.min(8, intervalSeconds));
  const duration = Math.max(0, totalDuration);
  return Math.floor(duration / interval) + 1;
}

export function keyframeLockPayload(
  char: CharacterProfile,
  set: SetProfile,
  providerConfig: ProviderConfig,
  canonHeadshotUrl: string | undefined,
  awsCredentials?: AwsCredentials | null
) {
  const referenceImages = pickLockedShotReferences({
    provider: providerConfig.provider,
    forgeType: 'SceneForge',
    type: 'CINEMATIC_COMPOSITE',
    canonHeadshotUrl,
    setProfile: set,
  });
  return {
    provider: providerConfig.provider === 'local-llm' ? 'local-sd' : providerConfig.provider,
    model: providerConfig.model,
    referenceImage: referenceImages[0],
    referenceImages,
    useInitImage: shouldUseLockedInitImage({
      provider: providerConfig.provider,
      forgeType: 'SceneForge',
      type: 'CINEMATIC_COMPOSITE',
      referenceImages,
    }),
    awsCredentials: awsCredentials || undefined,
    seed: char.seed,
  };
}

export async function generateKeyframeSequence(
  char: CharacterProfile,
  set: SetProfile,
  scene: KeyframeScene,
  providerConfig: ProviderConfig,
  canonHeadshotUrl: string | undefined,
  onFrameUpdate: (frameIndex: number, update: Partial<Keyframe>) => void,
  awsCredentials?: AwsCredentials | null
): Promise<void> {
  const interval = Math.max(1, Math.min(8, scene.intervalSeconds)); // guard
  const frameCount = computeFrameCount(scene.totalDuration, interval);
  const lock = keyframeLockPayload(char, set, providerConfig, canonHeadshotUrl, awsCredentials);

  const indices = Array.from({ length: frameCount }, (_, i) => i);
  await Promise.all(
    indices.map(async (i) => {
      const timestampSeconds = i * interval;
      const beat = scene.manualBeats[i] ?? '';
      const prompt = buildKeyframePrompt(
        char,
        set,
        scene.sceneAction,
        i,
        frameCount,
        timestampSeconds,
        beat,
        char.wardrobe,
        { referenceImages: lock.referenceImages, provider: providerConfig.provider }
      );

      onFrameUpdate(i, { status: 'generating', promptUsed: prompt });

      try {
        const res = await fetch('/api/generate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt,
            seed: lock.seed,
            aspectRatio: '16:9',
            provider: lock.provider,
            model: lock.model,
            referenceImage: lock.referenceImage,
            referenceImages: lock.referenceImages,
            useInitImage: lock.useInitImage,
            awsCredentials: lock.awsCredentials,
          }),
        });
        const data = await res.json();
        if (!res.ok || !data.url) {
          onFrameUpdate(i, { status: 'error' });
        } else {
          onFrameUpdate(i, { status: 'done', url: data.url });
        }
      } catch {
        onFrameUpdate(i, { status: 'error' });
      }
    })
  );
}
