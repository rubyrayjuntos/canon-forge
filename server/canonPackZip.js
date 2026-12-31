import { formatProviderPrompt } from '../services/canonPack.js';

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let crc = i;
    for (let j = 0; j < 8; j += 1) {
      crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
    }
    table[i] = crc >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) {
    crc = CRC_TABLE[(crc ^ buffer[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function dosDateTime(date = new Date()) {
  const year = Math.max(1980, date.getFullYear());
  const dosTime =
    (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2);
  const dosDate = ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
  return { dosTime, dosDate };
}

function u16(value) {
  const buf = Buffer.alloc(2);
  buf.writeUInt16LE(value, 0);
  return buf;
}

function u32(value) {
  const buf = Buffer.alloc(4);
  buf.writeUInt32LE(value, 0);
  return buf;
}

export function buildZip(files) {
  const { dosTime, dosDate } = dosDateTime();
  const locals = [];
  const centrals = [];
  let offset = 0;

  for (const file of files) {
    const name = Buffer.from(file.name, 'utf8');
    const data = Buffer.isBuffer(file.data) ? file.data : Buffer.from(file.data);
    const crc = crc32(data);
    const local = Buffer.concat([
      Buffer.from('PK\u0003\u0004', 'binary'),
      u16(20),
      u16(0),
      u16(0),
      u16(dosTime),
      u16(dosDate),
      u32(crc),
      u32(data.length),
      u32(data.length),
      u16(name.length),
      u16(0),
      name,
      data,
    ]);
    const central = Buffer.concat([
      Buffer.from('PK\u0001\u0002', 'binary'),
      u16(20),
      u16(20),
      u16(0),
      u16(0),
      u16(dosTime),
      u16(dosDate),
      u32(crc),
      u32(data.length),
      u32(data.length),
      u16(name.length),
      u16(0),
      u16(0),
      u16(0),
      u16(0),
      u32(0),
      u32(offset),
      name,
    ]);
    locals.push(local);
    centrals.push(central);
    offset += local.length;
  }

  const centralDir = Buffer.concat(centrals);
  const end = Buffer.concat([
    Buffer.from('PK\u0005\u0006', 'binary'),
    u16(0),
    u16(0),
    u16(files.length),
    u16(files.length),
    u32(centralDir.length),
    u32(offset),
    u16(0),
  ]);
  return Buffer.concat([...locals, centralDir, end]);
}

export function zipEntryNames(zipBuffer) {
  const names = [];
  let offset = 0;
  while (offset + 30 <= zipBuffer.length) {
    if (zipBuffer.toString('binary', offset, offset + 4) !== 'PK\u0003\u0004') break;
    const nameLen = zipBuffer.readUInt16LE(offset + 26);
    const extraLen = zipBuffer.readUInt16LE(offset + 28);
    const size = zipBuffer.readUInt32LE(offset + 18);
    const name = zipBuffer.toString('utf8', offset + 30, offset + 30 + nameLen);
    names.push(name);
    offset += 30 + nameLen + extraLen + size;
  }
  return names;
}

function extensionFor(buffer) {
  if (!buffer || buffer.length < 12) return 'png';
  if (buffer[0] === 0x89 && buffer[1] === 0x50) return 'png';
  if (buffer[0] === 0xff && buffer[1] === 0xd8) return 'jpg';
  if (buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  if (buffer.toString('ascii', 0, 3) === 'GIF') return 'gif';
  return 'png';
}

export function stillFileName(index, role, ext = 'png') {
  const order = String(index + 1).padStart(2, '0');
  return `${order}_${role}.${ext}`;
}

export function buildCanonPackManifest(pack, files = []) {
  return {
    createdAt: pack.createdAt,
    characterId: pack.characterId,
    setId: pack.setId,
    characterName: pack.characterName,
    setName: pack.setName,
    stills: (pack.stills || []).map((still, index) => ({
      order: index + 1,
      role: still.role,
      file: files[index] || stillFileName(index, still.role, 'png'),
      sourceId: still.sourceId || null,
    })),
  };
}

export async function buildCanonPackZip(pack, { resolveImage } = {}) {
  const files = [];
  const names = [];

  for (let i = 0; i < (pack.stills || []).length; i += 1) {
    const still = pack.stills[i];
    const bytes = resolveImage ? await resolveImage(still.url) : null;
    if (!bytes) continue;
    const buffer = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes);
    const name = stillFileName(i, still.role, extensionFor(buffer));
    names.push(name);
    files.push({ name, data: buffer });
  }

  const manifest = buildCanonPackManifest(pack, names);
  files.push({ name: 'manifest.json', data: Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, 'utf8') });

  const prompts = {
    'prompt_muse_video.txt': formatProviderPrompt(pack, 'muse-video').prompt,
    'prompt_muse_image.txt': formatProviderPrompt(pack, 'muse-image').prompt,
    'prompt_xai.txt': formatProviderPrompt(pack, 'xai').prompt,
    'prompt_gemini.txt': formatProviderPrompt(pack, 'gemini').prompt,
    'prompt_venice.txt': formatProviderPrompt(pack, 'venice').prompt,
  };
  for (const [name, text] of Object.entries(prompts)) {
    files.push({ name, data: Buffer.from(`${text}\n`, 'utf8') });
  }

  return buildZip(files);
}
