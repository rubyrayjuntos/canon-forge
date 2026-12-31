export const MUSE_API_BASE = 'https://api.meta.ai/v1';
export const MUSE_IMAGE_MODEL = 'muse-image-2.0';
export const MUSE_VIDEO_MODEL = 'muse-video-2.0';
export const MUSE_IMAGE_MAX_REFS = 10;
export const MUSE_VIDEO_MAX_REFS = 20;

const IMAGE_SIZE_BY_RATIO = {
  '1:1': '1024x1024',
  '3:4': '768x1024',
  '4:3': '1024x768',
  '9:16': '720x1280',
  '16:9': '1280x720',
};

const VIDEO_RATIOS = new Set(['16:9', '9:16', '4:3', '3:4', '1:1', '21:9']);

export function museImageGenerationsUrl() {
  return `${MUSE_API_BASE}/images/generations`;
}

export function museImageEditsUrl() {
  return `${MUSE_API_BASE}/images/edits`;
}

export function museVideoCreateUrl() {
  return `${MUSE_API_BASE}/videos`;
}

export function museVideoStatusUrl(videoId) {
  return `${MUSE_API_BASE}/videos/${encodeURIComponent(videoId)}`;
}

export function museVideoContentUrl(videoId) {
  return `${MUSE_API_BASE}/videos/${encodeURIComponent(videoId)}/content`;
}

function uniqueRefs(referenceImage, referenceImages, max) {
  const list = [];
  if (typeof referenceImage === 'string' && referenceImage) list.push(referenceImage);
  if (Array.isArray(referenceImages)) {
    for (const item of referenceImages) {
      if (typeof item === 'string' && item) list.push(item);
    }
  }
  return [...new Set(list)].slice(0, max);
}

export function museImageSize(aspectRatio) {
  return IMAGE_SIZE_BY_RATIO[aspectRatio] || IMAGE_SIZE_BY_RATIO['16:9'];
}

export function buildMuseImageRequest({
  prompt,
  aspectRatio,
  referenceImage,
  referenceImages,
  model = MUSE_IMAGE_MODEL,
} = {}) {
  const refs = uniqueRefs(referenceImage, referenceImages, MUSE_IMAGE_MAX_REFS);
  const size = museImageSize(aspectRatio);
  if (refs.length === 0) {
    return {
      url: museImageGenerationsUrl(),
      body: {
        model,
        prompt,
        size,
        n: 1,
        output_format: 'png',
        response_format: 'b64_json',
      },
    };
  }

  return {
    url: museImageEditsUrl(),
    body: {
      model,
      prompt,
      images: refs.map((image_url) => ({ image_url })),
      size,
      n: 1,
      output_format: 'png',
      response_format: 'b64_json',
    },
  };
}

function clampDuration(duration) {
  const value = Math.round(Number(duration));
  if (!Number.isFinite(value)) return 10;
  return Math.min(30, Math.max(4, value));
}

function normalizeRatio(ratio) {
  return VIDEO_RATIOS.has(ratio) ? ratio : '9:16';
}

export function buildMuseVideoRequest({
  prompt,
  referenceImages,
  duration = 10,
  ratio = '9:16',
  previousVideoId,
  model = MUSE_VIDEO_MODEL,
} = {}) {
  const refs = uniqueRefs(undefined, referenceImages, MUSE_VIDEO_MAX_REFS);
  const body = {
    model,
    prompt,
    duration: clampDuration(duration),
    ratio: normalizeRatio(ratio),
    resolution: '720p',
  };
  if (refs.length > 0) {
    body.reference_images = refs.map((image_url) => ({ image_url }));
  }
  if (previousVideoId) {
    body.previous_video = { video_id: previousVideoId };
  }
  return { url: museVideoCreateUrl(), body };
}

export function normalizeMuseImageUrl(data) {
  const candidate = data?.data?.[0];
  if (!candidate?.b64_json) return '';
  const raw = String(candidate.b64_json);
  if (raw.startsWith('data:')) return raw;
  const format = String(data?.output_format || 'png').toLowerCase();
  const mime = format === 'jpeg' || format === 'jpg' ? 'image/jpeg' : format === 'webp' ? 'image/webp' : 'image/png';
  return `data:${mime};base64,${raw}`;
}

export function mapMuseError({ status, code, message, jobStatus } = {}) {
  const text = `${code || ''} ${message || ''}`.toLowerCase();
  if (
    code === 'content_policy_violation' ||
    text.includes('content_policy_violation') ||
    text.includes('content policy')
  ) {
    return { status: 400, error: 'SAFETY_BLOCK' };
  }
  if (status === 401 || status === 403) return { status: 401, error: 'AUTH_REQUIRED' };
  if (status === 429) return { status: 429, error: 'RATE_LIMITED' };
  if (status === 404 || status === 503) return { status: 503, error: 'MODEL_UNAVAILABLE' };
  if (jobStatus === 'failed') return { status: 502, error: 'VIDEO_FAILED' };
  return { status: 502, error: 'GENERATION_FAILED' };
}

function authHeaders(apiKey) {
  return {
    Authorization: `Bearer ${apiKey}`,
    'Content-Type': 'application/json',
  };
}

export async function pollMuseVideoJob({
  apiKey,
  prompt,
  referenceImages,
  duration,
  ratio,
  previousVideoId,
  fetchImpl = fetch,
  pollIntervalMs = 12000,
  timeoutMs = 360000,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
} = {}) {
  const request = buildMuseVideoRequest({ prompt, referenceImages, duration, ratio, previousVideoId });
  const created = await fetchImpl(request.url, {
    method: 'POST',
    headers: authHeaders(apiKey),
    body: JSON.stringify(request.body),
  });
  const createdBody = await created.json();
  if (!created.ok) {
    const mapped = mapMuseError({
      status: created.status,
      code: createdBody?.error?.code || createdBody?.code,
      message: createdBody?.error?.message || createdBody?.message,
    });
    const error = new Error(mapped.error);
    error.status = mapped.status;
    error.code = mapped.error;
    throw error;
  }

  const videoId = createdBody?.id;
  if (!videoId) {
    const error = new Error('NO_VIDEO_DATA');
    error.status = 502;
    error.code = 'NO_VIDEO_DATA';
    throw error;
  }

  const startedAt = Date.now();
  let job = createdBody;
  while (job.status === 'queued' || job.status === 'in_progress') {
    if (Date.now() - startedAt > timeoutMs) {
      const error = new Error('TIMEOUT');
      error.status = 504;
      error.code = 'TIMEOUT';
      throw error;
    }
    await sleep(pollIntervalMs);
    const poll = await fetchImpl(museVideoStatusUrl(videoId), {
      method: 'GET',
      headers: { Authorization: `Bearer ${apiKey}` },
    });
    job = await poll.json();
    if (!poll.ok) {
      const mapped = mapMuseError({
        status: poll.status,
        code: job?.error?.code || job?.code,
        message: job?.error?.message || job?.message,
      });
      const error = new Error(mapped.error);
      error.status = mapped.status;
      error.code = mapped.error;
      throw error;
    }
  }

  if (job.status === 'failed') {
    const mapped = mapMuseError({
      status: 200,
      jobStatus: 'failed',
      code: job?.error?.code,
      message: job?.error?.message,
    });
    const error = new Error(mapped.error);
    error.status = mapped.status;
    error.code = mapped.error;
    throw error;
  }

  if (job.status !== 'completed') {
    const error = new Error('VIDEO_FAILED');
    error.status = 502;
    error.code = 'VIDEO_FAILED';
    throw error;
  }

  const content = await fetchImpl(museVideoContentUrl(videoId), {
    method: 'GET',
    headers: { Authorization: `Bearer ${apiKey}` },
  });
  if (!content.ok) {
    const error = new Error('VIDEO_DOWNLOAD_FAILED');
    error.status = 502;
    error.code = 'VIDEO_DOWNLOAD_FAILED';
    throw error;
  }
  const buffer = Buffer.from(await content.arrayBuffer());
  const mimeType = content.headers?.get?.('content-type') || 'video/mp4';
  return {
    id: videoId,
    url: `data:${mimeType.split(';')[0]};base64,${buffer.toString('base64')}`,
    prompt,
  };
}
