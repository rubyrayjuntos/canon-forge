import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  BODY_REVERSE_SCENE_CORE,
  buildBodyReverseConstraints,
  buildBodyReverseScene,
} from './bodyStudyPrompt.js';

const selected = {
  undergarmentType: 'Boxer briefs',
  undergarmentFit: 'Loose',
  undergarmentStyle: 'Matte black',
};

describe('BODY_REVERSE body-study prompt', () => {
  it('puts the selected undergarments in the scene and constraints', () => {
    const scene = buildBodyReverseScene(selected, BODY_REVERSE_SCENE_CORE);
    const constraints = buildBodyReverseConstraints(selected);

    assert.match(scene, /clean turnaround/);
    assert.match(scene, /head-to-toe framing/);
    assert.match(scene, /wearing only Boxer briefs, Loose fit, Matte black; bare chest, arms and legs; no other clothing/);
    assert.match(constraints, /wearing only Boxer briefs, Loose fit, Matte black; bare chest, arms and legs; no other clothing/i);
    assert.doesNotMatch(scene, /wardrobe/i);
    assert.doesNotMatch(constraints, /wardrobe/i);
    assert.doesNotMatch(scene, /Boxers, Standard fit, Neutral/);
    assert.doesNotMatch(scene, /Undergarments:/);
  });

  it('keeps the clinical life-drawing wording when undergarments are None', () => {
    const scene = buildBodyReverseScene({ undergarmentType: 'None' });
    assert.match(scene, /non-sexual, clinical life drawing reference/);
    assert.match(scene, /no other clothing/);
    assert.doesNotMatch(scene, /wardrobe/i);
  });
});
