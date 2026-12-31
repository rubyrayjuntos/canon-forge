export const XAI_API_BASE = 'https://api.x.ai';

export function xaiImageGenerationModelsUrl() {
  return `${XAI_API_BASE}/v1/image-generation-models`;
}

export function xaiImagesGenerationsUrl() {
  return `${XAI_API_BASE}/v1/images/generations`;
}

export function xaiImagesEditsUrl() {
  return `${XAI_API_BASE}/v1/images/edits`;
}

export const XAI_MAX_REFERENCE_IMAGES = 5;

function collectReferenceImages(referenceImage, referenceImages) {
  const list = [];
  if (typeof referenceImage === 'string' && referenceImage) list.push(referenceImage);
  if (Array.isArray(referenceImages)) {
    for (const item of referenceImages) {
      if (typeof item === 'string' && item) list.push(item);
    }
  }
  return [...new Set(list)].slice(0, XAI_MAX_REFERENCE_IMAGES);
}

export function buildXaiImageBody({
  model,
  prompt,
  aspectRatio,
  resolution = '2k',
  referenceImage,
  referenceImages,
}) {
  const body = {
    model,
    prompt,
    aspect_ratio: aspectRatio,
    resolution,
  };

  const refs = collectReferenceImages(referenceImage, referenceImages);

  // Single source: documented `image` object. Multiple sources: `images` array
  // (mutually exclusive with `image`). grok-imagine-image accepts up to 5.
  if (refs.length === 1) {
    body.image = {
      url: refs[0],
      type: 'image_url',
    };
    return body;
  }

  if (refs.length > 1) {
    body.images = refs.map((url) => ({
      url,
      type: 'image_url',
    }));
    return body;
  }

  body.n = 1;
  return body;
}

export function normalizeXaiImageUrl(data) {
  const candidate = data?.data?.[0];
  if (!candidate) return '';
  if (candidate.url) return candidate.url;
  if (!candidate.b64_json) return '';
  if (String(candidate.b64_json).startsWith('data:')) return candidate.b64_json;
  return `data:image/png;base64,${candidate.b64_json}`;
}
