export const VENICE_DEFAULT_PROMPT_LIMIT = 1500;

const AESTHETIC_LINE =
  /^(Primary aesthetic:|Visual Style:|Lighting:|Cinematography:|Mood:|Style:)/i;

function joinPromptLines(lines) {
  return lines
    .map((line) => line.trimEnd())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function dropMatchingLines(lines, predicate) {
  return lines.filter((line) => !predicate(line.trim()));
}

/**
 * Compact a Canon Forge prompt to a Venice model character limit.
 * Drops repeated aesthetic/style text first, then lower-priority lines,
 * while keeping identity, wardrobe/undergarment, and shot/framing directions.
 */
export function fitVenicePrompt(prompt, maxChars = VENICE_DEFAULT_PROMPT_LIMIT) {
  if (typeof prompt !== 'string') return prompt;
  const limit = Number.isFinite(maxChars) && maxChars > 0 ? Math.floor(maxChars) : VENICE_DEFAULT_PROMPT_LIMIT;
  if (prompt.length <= limit) return prompt;

  let lines = prompt.split('\n');

  lines = dropMatchingLines(lines, (line) => AESTHETIC_LINE.test(line));
  let fitted = joinPromptLines(lines);
  if (fitted.length <= limit) return fitted;

  lines = dropMatchingLines(
    lines,
    (line) => /^Negative constraints:/i.test(line) || /^Detail priority:/i.test(line)
  );
  fitted = joinPromptLines(lines);
  if (fitted.length <= limit) return fitted;

  lines = dropMatchingLines(lines, (line) => /^Consistency priorities/i.test(line));
  fitted = joinPromptLines(lines);
  if (fitted.length <= limit) return fitted;

  lines = dropMatchingLines(
    lines,
    (line) => /^Narrative Cues:/i.test(line) || /^Expression:/i.test(line)
  );
  fitted = joinPromptLines(lines);
  if (fitted.length <= limit) return fitted;

  return fitted.slice(0, limit).trim();
}

export function venicePromptLimitFromModel(model) {
  const limit = model?.model_spec?.constraints?.promptCharacterLimit;
  return Number.isFinite(limit) && limit > 0 ? Math.floor(limit) : null;
}

export function rememberVenicePromptLimits(models, cache) {
  if (!Array.isArray(models) || !cache) return cache;
  for (const model of models) {
    const limit = venicePromptLimitFromModel(model);
    if (model?.id && limit) cache.set(model.id, limit);
  }
  return cache;
}

function collectDetailMessages(node, out) {
  if (node == null) return;
  if (typeof node === 'string') {
    if (node.trim()) out.push(node.trim());
    return;
  }
  if (Array.isArray(node)) {
    for (const item of node) collectDetailMessages(item, out);
    return;
  }
  if (typeof node !== 'object') return;
  if (Array.isArray(node._errors)) {
    for (const item of node._errors) collectDetailMessages(item, out);
  }
  for (const [key, value] of Object.entries(node)) {
    if (key === '_errors') continue;
    collectDetailMessages(value, out);
  }
}

export function formatVeniceImageError(data) {
  const details = [];
  collectDetailMessages(data?.details, details);
  collectDetailMessages(data?.issues, details);
  const unique = [...new Set(details.filter(Boolean))];
  if (unique.length) return unique.join(' ');
  if (typeof data?.error === 'string' && data.error.trim()) return data.error.trim();
  if (typeof data?.message === 'string' && data.message.trim()) return data.message.trim();
  return 'NO_IMAGE_DATA';
}
