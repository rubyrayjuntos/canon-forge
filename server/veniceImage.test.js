import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  fitVenicePrompt,
  formatVeniceImageError,
  rememberVenicePromptLimits,
  venicePromptLimitFromModel,
  VENICE_DEFAULT_PROMPT_LIMIT,
} from './veniceImage.js';

const BODY_REVERSE_PROMPT = `
Primary aesthetic: Urban spiritual realism.
Visual Style: Indigo, cyan, ultramarine shadows with warm amber and fuchsia accents.
Lighting: Deep, painterly precision, subconscious mood, subtle specular reflections on surfaces, soft organic scattering.
Cinematography: 35mm prime equivalent, shallow depth of field with bokeh, slight film grain, high fidelity textures.
Mood: Serenity mixed with anticipation, cinematic lighting (5200K).

    Identity Lock (MANDATORY): Rowan Sable, 31y/o Male, Lean athletic build with defined chest, shoulders, and core; natural body hair distribution, light-to-medium olive skin with warm undertones and realistic texture, warm brown eyes behind rectangular matte-black glasses eyes, dark brown short textured hair with slight wave and clean side taper. Distinctive markers: rectangular black glasses, dense dark beard connected to mustache, pronounced brow, sharp jawline, visible collarbone structure.
Narrative Cues: Composed, introspective, and grounded; carries quiet confidence with a calm but intense gaze. Backstory signal: An urban creative who balances disciplined routines with late-night reflective work; body language communicates restraint, focus, and vulnerability..
Consistency priorities (do not drift): preserve facial-hair geometry, eyewear shape if present, hairline and temple shape, shoulder-to-waist ratio, chest/body hair pattern, and bone landmarks (clavicle/jawline).
    Scene: Full body character anatomy reference sheet. Front, three-quarter, profile, and back views as a clean turnaround. Neutral studio background, even lighting, accurate proportions, head-to-toe framing, arms relaxed. Character stands naturally, wearing only Minimal briefs, Standard fit, Charcoal grey; bare chest, arms and legs; no other clothing.
    Composition constraints: natural proportions, no vertical compression or stretched limbs, full body head-to-toe, standing, camera at mid-torso. Wearing only Minimal briefs, Standard fit, Charcoal grey; bare chest, arms and legs; no other clothing.
    Detail priority: If multi-view layout reduces fidelity, prioritize a single anatomically accurate full-body render with identity retention.
    Negative constraints: triptych, diptych, contact sheet, split screen, collage, duplicate person, repeated body, multiple panels, cropped head, cropped feet, bad anatomy, extra limbs, fused fingers, plastic skin.
    Style: High-fidelity cinematic photography. Strict facial and anatomical consistency.`.trim();

describe('fitVenicePrompt', () => {
  it('returns prompts already within the limit byte-for-byte', () => {
    const prompt = 'Identity Lock (MANDATORY): Rowan Sable.\nScene: headshot.';
    assert.equal(fitVenicePrompt(prompt, 1500), prompt);
  });

  it('compacts a BODY_REVERSE anatomy prompt under the lustify-v8 1500 character limit', () => {
    assert.ok(BODY_REVERSE_PROMPT.length > 1500);
    const fitted = fitVenicePrompt(BODY_REVERSE_PROMPT, 1500);
    assert.ok(fitted.length <= 1500);
    assert.match(fitted, /Identity Lock \(MANDATORY\): Rowan Sable/);
    assert.match(fitted, /wearing only Minimal briefs, Standard fit, Charcoal grey/);
    assert.match(fitted, /Scene: Full body character anatomy reference sheet/);
    assert.match(fitted, /Composition constraints: natural proportions/);
    assert.match(fitted, /head-to-toe framing/);
    assert.doesNotMatch(fitted, /Primary aesthetic:/);
    assert.doesNotMatch(fitted, /Visual Style:/);
    assert.doesNotMatch(fitted, /Cinematography:/);
    assert.doesNotMatch(fitted, /^Style: High-fidelity/m);
  });

  it('drops aesthetic text before identity or shot directions', () => {
    const prompt = [
      'Primary aesthetic: Urban spiritual realism.',
      'Visual Style: indigo shadows.',
      'Identity Lock (MANDATORY): Rowan Sable, 31y/o Male.',
      'Styling DNA: Urban spiritual realism. Signature wardrobe: charcoal coat.',
      'Undergarments: Minimal briefs, Standard fit, Charcoal grey.',
      'Scene: Full body wardrobe reference, head-to-toe in a 3:4 frame.',
      'Style: High-fidelity cinematic photography.',
      'x'.repeat(1600),
    ].join('\n');
    const fitted = fitVenicePrompt(prompt, 1500);
    assert.ok(fitted.length <= 1500);
    assert.match(fitted, /Identity Lock \(MANDATORY\): Rowan Sable/);
    assert.match(fitted, /Signature wardrobe: charcoal coat/);
    assert.match(fitted, /Undergarments: Minimal briefs/);
    assert.match(fitted, /Scene: Full body wardrobe reference/);
    assert.doesNotMatch(fitted, /Primary aesthetic:/);
  });

  it('uses the provided model limit rather than always forcing 1500', () => {
    const prompt = `${'Identity Lock (MANDATORY): Rowan.\n'}${'Scene: studio. '.repeat(80)}`;
    assert.ok(prompt.length > 400);
    assert.ok(prompt.length < 2000);
    assert.equal(fitVenicePrompt(prompt, 2000), prompt);
    assert.ok(fitVenicePrompt(prompt, 400).length <= 400);
  });
});

describe('venicePromptLimitFromModel', () => {
  it('reads promptCharacterLimit from the Venice models payload', () => {
    assert.equal(
      venicePromptLimitFromModel({
        id: 'lustify-v8',
        model_spec: { constraints: { promptCharacterLimit: 1500 } },
      }),
      1500
    );
    assert.equal(
      venicePromptLimitFromModel({
        id: 'nano-banana-2',
        model_spec: { constraints: { promptCharacterLimit: 32768 } },
      }),
      32768
    );
    assert.equal(venicePromptLimitFromModel({ id: 'unknown' }), null);
  });

  it('caches per-model limits and falls back to 1500 when missing', () => {
    const cache = new Map();
    rememberVenicePromptLimits(
      [
        { id: 'lustify-v8', model_spec: { constraints: { promptCharacterLimit: 1500 } } },
        { id: 'venice-sd35', model_spec: { constraints: { promptCharacterLimit: 1500 } } },
      ],
      cache
    );
    assert.equal(cache.get('lustify-v8'), 1500);
    assert.equal(cache.get('missing') || VENICE_DEFAULT_PROMPT_LIMIT, 1500);
  });
});

describe('formatVeniceImageError', () => {
  it('surfaces Venice field errors instead of the generic invalid-parameters label', () => {
    const message = formatVeniceImageError({
      error: 'Invalid request parameters',
      details: {
        _errors: [],
        prompt: { _errors: ['prompt must be less than 1500 characters for the lustify-v8 model'] },
        seed: { _errors: ['Number must be less than or equal to 999999999'] },
      },
    });
    assert.match(message, /prompt must be less than 1500 characters for the lustify-v8 model/);
    assert.match(message, /Number must be less than or equal to 999999999/);
  });

  it('falls back to the Venice error string when details are absent', () => {
    assert.equal(
      formatVeniceImageError({ error: 'Invalid request parameters' }),
      'Invalid request parameters'
    );
  });
});
