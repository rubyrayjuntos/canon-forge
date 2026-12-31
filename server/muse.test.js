import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildMuseImageRequest,
  buildMuseVideoRequest,
  mapMuseError,
  museImageEditsUrl,
  museImageGenerationsUrl,
  museVideoContentUrl,
  museVideoCreateUrl,
  museVideoStatusUrl,
  normalizeMuseImageUrl,
  pollMuseVideoJob,
  MUSE_API_BASE,
  MUSE_IMAGE_MODEL,
  MUSE_VIDEO_MODEL,
} from './muse.js';

describe('Muse request payload builders', () => {
  it('uses the documented Meta Model API base URL and endpoints', () => {
    assert.equal(MUSE_API_BASE, 'https://api.meta.ai/v1');
    assert.equal(MUSE_IMAGE_MODEL, 'muse-image-2.0');
    assert.equal(MUSE_VIDEO_MODEL, 'muse-video-2.0');
    assert.equal(museImageGenerationsUrl(), 'https://api.meta.ai/v1/images/generations');
    assert.equal(museImageEditsUrl(), 'https://api.meta.ai/v1/images/edits');
    assert.equal(museVideoCreateUrl(), 'https://api.meta.ai/v1/videos');
    assert.equal(museVideoStatusUrl('video_abc123'), 'https://api.meta.ai/v1/videos/video_abc123');
    assert.equal(
      museVideoContentUrl('video_abc123'),
      'https://api.meta.ai/v1/videos/video_abc123/content'
    );
  });

  it('builds a text-only image generation body', () => {
    const request = buildMuseImageRequest({
      prompt: 'a locked portrait',
      aspectRatio: '1:1',
    });
    assert.equal(request.url, museImageGenerationsUrl());
    assert.deepEqual(request.body, {
      model: 'muse-image-2.0',
      prompt: 'a locked portrait',
      size: '1024x1024',
      n: 1,
      output_format: 'png',
      response_format: 'b64_json',
    });
  });

  it('builds an edits body with up to 10 image_url items in order', () => {
    const refs = Array.from({ length: 12 }, (_, i) => `data:image/png;base64,REF${i + 1}`);
    const request = buildMuseImageRequest({
      prompt: 'Keep @Image1 and @Image2.',
      aspectRatio: '16:9',
      referenceImages: refs,
    });
    assert.equal(request.url, museImageEditsUrl());
    assert.equal(request.body.model, 'muse-image-2.0');
    assert.equal(request.body.images.length, 10);
    assert.deepEqual(request.body.images[0], { image_url: refs[0] });
    assert.deepEqual(request.body.images[9], { image_url: refs[9] });
    assert.equal(request.body.size, '1280x720');
    assert.equal('image' in request.body, false);
  });

  it('builds a Muse Video 2 job with refs, duration, ratio, and 720p', () => {
    const request = buildMuseVideoRequest({
      prompt: "The person from @Image1 walks through @Image2.",
      referenceImages: ['data:image/png;base64,FACE', 'data:image/png;base64,WIDE'],
      duration: 8,
      ratio: '9:16',
    });
    assert.equal(request.url, museVideoCreateUrl());
    assert.deepEqual(request.body, {
      model: 'muse-video-2.0',
      prompt: "The person from @Image1 walks through @Image2.",
      reference_images: [
        { image_url: 'data:image/png;base64,FACE' },
        { image_url: 'data:image/png;base64,WIDE' },
      ],
      duration: 8,
      ratio: '9:16',
      resolution: '720p',
    });
  });

  it('clamps Muse video duration to 4-30 seconds and caps refs at 20', () => {
    const refs = Array.from({ length: 22 }, (_, i) => `data:image/png;base64,V${i}`);
    const short = buildMuseVideoRequest({ prompt: 'clip', duration: 2, ratio: '16:9', referenceImages: refs });
    const long = buildMuseVideoRequest({ prompt: 'clip', duration: 90, ratio: '9:16' });
    assert.equal(short.body.duration, 4);
    assert.equal(short.body.reference_images.length, 20);
    assert.equal(long.body.duration, 30);
    assert.equal(long.body.ratio, '9:16');
  });

  it('includes previous_video when a continuation id is provided', () => {
    const request = buildMuseVideoRequest({
      prompt: 'Continue. The previous video ends as she turns.',
      previousVideoId: 'video_abc123',
      duration: 10,
      ratio: '9:16',
    });
    assert.deepEqual(request.body.previous_video, { video_id: 'video_abc123' });
  });

  it('normalizes a Muse image response to a data URL', () => {
    assert.equal(
      normalizeMuseImageUrl({ data: [{ b64_json: 'abc123' }], output_format: 'png' }),
      'data:image/png;base64,abc123'
    );
    assert.equal(normalizeMuseImageUrl({ data: [{ b64_json: 'data:image/webp;base64,zz' }] }), 'data:image/webp;base64,zz');
  });

  it('maps content policy failures to SAFETY_BLOCK and auth failures to AUTH_REQUIRED', () => {
    assert.equal(mapMuseError({ status: 400, code: 'content_policy_violation' }).error, 'SAFETY_BLOCK');
    assert.equal(mapMuseError({ status: 401 }).error, 'AUTH_REQUIRED');
    assert.equal(mapMuseError({ status: 429 }).error, 'RATE_LIMITED');
    assert.equal(
      mapMuseError({ status: 200, jobStatus: 'failed', code: 'content_policy_violation' }).error,
      'SAFETY_BLOCK'
    );
  });

  it('polls a Muse video job until completed and downloads the MP4', async () => {
    const calls = [];
    const fetchImpl = async (url, options = {}) => {
      calls.push({ url, method: options.method || 'GET' });
      if (url === museVideoCreateUrl()) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ id: 'video_abc123', status: 'queued' }),
        };
      }
      if (url === museVideoStatusUrl('video_abc123') && calls.filter((c) => c.url === url).length === 1) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ id: 'video_abc123', status: 'in_progress' }),
        };
      }
      if (url === museVideoStatusUrl('video_abc123')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ id: 'video_abc123', status: 'completed' }),
        };
      }
      if (url === museVideoContentUrl('video_abc123')) {
        return {
          ok: true,
          status: 200,
          arrayBuffer: async () => Uint8Array.from([1, 2, 3, 4]).buffer,
          headers: { get: () => 'video/mp4' },
        };
      }
      throw new Error(`unexpected url ${url}`);
    };

    const result = await pollMuseVideoJob({
      apiKey: 'test-meta-key',
      prompt: 'clip',
      duration: 8,
      ratio: '9:16',
      fetchImpl,
      pollIntervalMs: 1,
      timeoutMs: 1000,
      sleep: async () => {},
    });

    assert.equal(result.url.startsWith('data:video/mp4;base64,'), true);
    assert.equal(calls[0].url, museVideoCreateUrl());
    assert.equal(calls.some((call) => call.url === museVideoContentUrl('video_abc123')), true);
  });
});
