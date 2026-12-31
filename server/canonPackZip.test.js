import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { assembleCanonPack, formatProviderPrompt } from '../services/canonPack.js';
import { buildCanonPackManifest, buildCanonPackZip, zipEntryNames } from './canonPackZip.js';

const PNG_1X1 =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

describe('canon pack zip manifest', () => {
  it('names stills by order and role and records source ids plus created time', async () => {
    const pack = assembleCanonPack({
      character: {
        id: 'char-1',
        name: 'Rook Vale',
        canonHeadshotUrl: PNG_1X1,
      },
      setProfile: {
        id: 'set-1',
        name: 'Harbor loft',
        spatialInvariants: 'Keep the stair.',
        fixedLandmarks: 'Window.',
        forbiddenChanges: 'No remodel.',
        lightingRigLock: 'Key left.',
        canonWideUrl: PNG_1X1,
      },
      createdAt: '2026-12-31T18:00:00.000Z',
    });

    const manifest = buildCanonPackManifest(pack);
    assert.equal(manifest.createdAt, '2026-12-31T18:00:00.000Z');
    assert.equal(manifest.characterId, 'char-1');
    assert.equal(manifest.setId, 'set-1');
    assert.deepEqual(
      manifest.stills.map((still) => still.file),
      ['01_face.png', '02_set_wide.png']
    );
    assert.deepEqual(
      manifest.stills.map((still) => still.role),
      ['face', 'set_wide']
    );
    assert.equal(manifest.stills[0].order, 1);

    const zip = await buildCanonPackZip(pack, {
      resolveImage: async (url) => {
        const match = String(url).match(/^data:image\/png;base64,(.+)$/);
        return match ? Buffer.from(match[1], 'base64') : null;
      },
    });

    const names = zipEntryNames(zip);
    assert.equal(names.includes('01_face.png'), true);
    assert.equal(names.includes('02_set_wide.png'), true);
    assert.equal(names.includes('manifest.json'), true);
    assert.equal(names.includes('prompt_muse_video.txt'), true);
    assert.equal(names.includes('prompt_muse_image.txt'), true);
    assert.equal(names.includes('prompt_xai.txt'), true);
    assert.equal(names.includes('prompt_gemini.txt'), true);
    assert.equal(names.includes('prompt_venice.txt'), true);

    const museVideo = formatProviderPrompt(pack, 'muse-video');
    assert.match(museVideo.prompt, /@Image1/);
  });

  it('resolves remote stills through the injected server fetch, not a browser download', async () => {
    const fetched = [];
    const pack = assembleCanonPack({
      character: {
        id: 'char-1',
        name: 'Rook Vale',
        canonHeadshotUrl: 'https://images.example/face.png',
      },
      setProfile: { id: 'set-1', name: 'Harbor loft' },
    });

    await buildCanonPackZip(pack, {
      resolveImage: async (url) => {
        fetched.push(url);
        return Buffer.from('remote-bytes');
      },
    });

    assert.deepEqual(fetched, ['https://images.example/face.png']);
  });
});
