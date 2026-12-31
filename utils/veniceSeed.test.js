import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  adjustCharacterSeed,
  VENICE_SEED_MAX,
  withAdjustedCharacterSeed,
} from './veniceSeed.js';

describe('adjustCharacterSeed', () => {
  it('leaves seeds already inside Venice range unchanged', () => {
    assert.equal(adjustCharacterSeed(0), 0);
    assert.equal(adjustCharacterSeed(153450251), 153450251);
    assert.equal(adjustCharacterSeed(VENICE_SEED_MAX), VENICE_SEED_MAX);
  });

  it('maps the rejected character seed into range with seed % 1_000_000_000', () => {
    assert.equal(adjustCharacterSeed(1269614379), 269614379);
    assert.equal(adjustCharacterSeed(1269614379), adjustCharacterSeed(1269614379));
  });

  it('wraps values just above the Venice max', () => {
    assert.equal(adjustCharacterSeed(1000000000), 0);
    assert.equal(adjustCharacterSeed(1000000001), 1);
    assert.equal(adjustCharacterSeed(2147483646), 147483646);
  });

  it('normalizes non-integer and negative inputs before ranging', () => {
    assert.equal(adjustCharacterSeed(153450251.9), 153450251);
    assert.equal(adjustCharacterSeed(-1269614379), 269614379);
    assert.equal(adjustCharacterSeed('1269614379'), 269614379);
    assert.equal(adjustCharacterSeed(undefined), 0);
  });
});

describe('withAdjustedCharacterSeed', () => {
  it('returns the same profile object when the seed is already valid', () => {
    const profile = { id: 'abc', seed: 153450251, name: 'Rowan' };
    assert.equal(withAdjustedCharacterSeed(profile), profile);
  });

  it('copies the profile with the adjusted seed when oversized', () => {
    const profile = { id: 'abc', seed: 1269614379, name: 'Rowan' };
    assert.deepEqual(withAdjustedCharacterSeed(profile), {
      id: 'abc',
      seed: 269614379,
      name: 'Rowan',
    });
    assert.equal(profile.seed, 1269614379);
  });
});
