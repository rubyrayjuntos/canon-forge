import { CharacterProfile, SetProfile, CompositeConfig } from '../types';
import { AESTHETIC_PROMPT_CORE } from '../constants';
import { apiFetch } from '../utils/api';

interface VideoResult {
  url: string;
  prompt: string;
}

async function callVideoGenerate(prompt: string): Promise<VideoResult> {
  const response = await apiFetch('/api/generate-video', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt }),
  });
  const data = await response.json();
  if (!response.ok) {
    const err = data?.error || 'VIDEO_FAILED';
    if (err === 'TIMEOUT') throw new Error('Video generation timed out. Please try again.');
    if (err === 'RATE_LIMITED') throw new Error('Rate limit reached. Please wait and try again.');
    if (err === 'AUTH_REQUIRED') throw new Error('AUTH_REQUIRED');
    if (err === 'KEY_LEAKED') throw new Error('Gemini API key was reported as leaked. Replace GEMINI_API_KEY in .env.');
    throw new Error('Video generation failed. Please try again.');
  }
  return data as VideoResult;
}

export async function generateMuseCompositeVideo(options: {
  prompt: string;
  referenceImages: string[];
  duration: number;
  ratio: string;
}): Promise<VideoResult> {
  const response = await apiFetch('/api/generate-muse-video', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      prompt: options.prompt,
      referenceImages: options.referenceImages,
      duration: options.duration,
      ratio: options.ratio,
    }),
  });
  const data = await response.json();
  if (!response.ok) {
    const err = data?.error || 'VIDEO_FAILED';
    if (err === 'TIMEOUT') throw new Error('Muse video generation timed out. Please try again.');
    if (err === 'RATE_LIMITED') throw new Error('Rate limit reached. Please wait and try again.');
    if (err === 'AUTH_REQUIRED') throw new Error('AUTH_REQUIRED');
    if (err === 'SAFETY_BLOCK') throw new Error('The selected provider rejected this video request.');
    throw new Error('Muse video generation failed. Please try again.');
  }
  return data as VideoResult;
}

export async function generateCompositeVideo(
  char: CharacterProfile,
  set: SetProfile,
  config: CompositeConfig
): Promise<VideoResult> {
  const prompt = `${AESTHETIC_PROMPT_CORE}
    Cinematic video clip. Character: ${char.name}, ${char.age}y/o ${char.gender}, ${char.build} build, ${char.skinTone} skin, ${char.eyes} eyes, ${char.hair} hair. ${char.distinctiveFeatures}.
    Location: ${set.name}, ${set.locationType}, ${set.style} aesthetic, ${set.lighting} lighting, ${set.ambiance} ambiance.
    Action: ${config.action}.
    ${config.extraActors ? `Additional: ${config.extraActors}.` : ''}
    Style: Cinematic motion, shallow depth of field, film grain, indigo and amber color grading. 8-second continuous shot.`.trim();

  return callVideoGenerate(prompt);
}
