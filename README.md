# Canon Forge — character-reference architect

Locked character, set, and shot contracts so image and video models render inside canon instead of reinventing the face and the room.

Identity is an approved headshot plus a prompt contract — not a paragraph the model is asked to remember. The model does not own state.

Case study: [SYSTEMS catalog — Canon Forge](https://rubyrayjuntos.github.io/rswan-portfolio/ParallaxThemes.html?project=canon-forge)

## What this is

A TypeScript / React 19 / Vite 6 studio with an Express generation proxy. Four forges share one production grammar:

| Forge | Owns |
| --- | --- |
| **CharacterForge** | `CharacterProfile` and approved stills (canon headshot is the identity kernel) |
| **SetForge** | Location, landmarks, forbidden changes, lighting-rig lock, canon wide/medium |
| **CompositorForge** | Bind character to set with action, shot type, angle, lens, distance, emotion |
| **SceneForge** | Keyframe sequences and a flipbook; compositor can also request an 8-second Veo clip |

Generations go through Express (`/api/generate`, `/api/generate-video`, `/api/generate-text`). Keys stay on the server. Client default image provider in source is **xAI** (Grok Imagine). Also wired: Gemini, Venice, Amazon Bedrock (Titan / SD), local Stable Diffusion, and selectable Muse Image 2 (`muse-image-2.0`). Video is Veo (`veo-3.0-fast-generate-001` by default), 8 seconds, 16:9, plus optional Muse Video 2 (`muse-video-2.0`) with Canon Pack references.

Identity lock lives in `utils/identityLock.js` (unit-tested): prompt contracts plus attached stills. On xAI (`grok-imagine-image`), locked character sheets send the canon face; composites and keyframes send the face and the locked wide/medium set still (up to 5 references on `/v1/images/edits`). Muse Image 2 uses the same locked stills when selected, up to 10 references, named `@Image1`….

A **Canon Pack** bundles the locked face, figure plates, wardrobe, set stills, approved composites, and keyframes. CompositorForge and SceneForge can preview, reorder, and export that pack as a zip (`manifest.json` plus per-provider prompts) for pasting into the Meta AI / Muse app.

## What this is not

- Not InstantID, IP-Adapter, or a face-embedding model
- Not Temporal / Airflow / an orchestration product
- Not a hosted production SaaS (this repo is clone + keys)
- Not a finished editorial NLE — no lip-sync, no timeline
- Not the static portfolio HTML; Pages cannot keep provider keys

Profiles persist in `localStorage`. Provider API keys can live in `.env` / `.env.local` or in the in-app Settings panel, which stores them encrypted on the server. The `Dockerfile` has a development stage and a production stage that builds the client and runs `server/index.js` with `NODE_ENV=production`. `render.yaml` and a GHCR workflow exist; they are not proof of a live multi-tenant service.

## Stack

Identity Lock · Shot Contracts · Gemini · xAI · Veo · Express

## Run locally

**Prerequisites:** Node.js 20+

```bash
npm install
cp .env.example .env.local
```

Set at least the key for the provider you will use (`XAI_API_KEY` for the client default, or `GEMINI_API_KEY`, `VENICE_API_KEY`, `META_API_KEY`, or AWS Bedrock vars). You can also paste keys later in **Settings**. Then:

```bash
npm run dev
```

Vite serves the client; Express listens on `127.0.0.1:3001` (`/api`) by default. Production-shaped local run:

```bash
npm run build
npm start
```

Deployed or container binds need `HOST=0.0.0.0` and `CANON_FORGE_PASSWORD`:

```bash
NODE_ENV=production HOST=0.0.0.0 CANON_FORGE_PASSWORD=choose-a-long-password npm start
```

```bash
npm test        # identityLock, provider helpers, auth, SSRF, key store
npm run lint
npm run typecheck
```

## Server bind, login, and keys

The Express proxy listens on loopback unless `HOST` is set. If the bind address is not loopback and `CANON_FORGE_PASSWORD` is missing, the server refuses to start.

When `CANON_FORGE_PASSWORD` is set, the UI shows a login screen and `/api/*` routes require a signed httpOnly `SameSite=Strict` session cookie. `/api/health` stays public. `/api/login`, `/api/logout`, and `/api/auth/status` are also reachable without a session so the login screen can work. Local loopback with no password keeps today's open `/api` behavior.

State-changing `/api` requests must send `X-Canon-Forge: 1` or a matching `Origin`. Generate, video, and text routes are rate-limited per IP.

Reference-image fetches accept `data:` URIs and allowlisted `https` provider/CDN hosts only. Private, loopback, and link-local addresses are blocked after DNS lookup.

**Settings** stores xAI, Gemini, Venice, Meta/Muse, and AWS keys in an AES-256-GCM file under `DATA_DIR` (default `./data`). The browser can write a key once; the server never returns the full value, only status (`not set` / `set from .env` / `set in app`) and the last four characters. Resolution order is app-stored key first, then the matching env var, so existing `.env` files keep working. `/api/health` uses that same order.

| Variable | Purpose |
| --- | --- |
| `HOST` | Bind address. Default `127.0.0.1`. Use `0.0.0.0` in Docker/Render. |
| `CANON_FORGE_PASSWORD` | Enables login. Required for non-loopback binds. |
| `CANON_FORGE_SECRET` | Encrypts the key store and signs sessions. If unset, a local keyfile is created. |
| `DATA_DIR` | Directory for the encrypted key store. Default `./data`. |
| `RATE_LIMIT_WINDOW_MS` | Rate-limit window. Default `60000`. |
| `RATE_LIMIT_GENERATE_MAX` | `/api/generate` requests per IP per window. Default `30`. |
| `RATE_LIMIT_VIDEO_MAX` | `/api/generate-video` requests per IP per window. Default `6`. |
| `RATE_LIMIT_MUSE_VIDEO_MAX` | `/api/generate-muse-video` requests per IP per window. Default `6`. |
| `RATE_LIMIT_CANON_PACK_MAX` | `/api/canon-pack/export` requests per IP per window. Default `20`. |
| `RATE_LIMIT_TEXT_MAX` | `/api/generate-text` requests per IP per window. Default `40`. |
| `META_API_KEY` | Meta Model API key for Muse Image 2 and Muse Video 2. `MODEL_API_KEY` is a fallback. |
| `MUSE_VIDEO_TIMEOUT_MS` | Muse Video 2 poll timeout. Default `360000`. |
| `MUSE_VIDEO_POLL_INTERVAL_MS` | Muse Video 2 poll interval. Default `12000`. |
| `MAX_PROMPT_LENGTH` | Max `/api/generate` prompt length. Default `20000`. |
| `REFERENCE_URL_ALLOWLIST` | Extra HTTPS hosts allowed for reference fetches. |
| `REFERENCE_MAX_BYTES` | Max reference download size. Default 10 MiB. |
| `REFERENCE_FETCH_TIMEOUT_MS` | Reference fetch timeout. Default `10000`. |

## Source map

- Client: `App.tsx`, `components/`, `services/geminiService.ts`
- Identity lock: `utils/identityLock.js`
- Canon Pack: `services/canonPack.js`, `server/canonPackZip.js`
- Muse: `server/muse.js`
- Proxy: `server/index.js`, `server/xai.js`, `server/bedrockModels.js`, `server/security.js`, `server/keyStore.js`
- CI: `.github/workflows/ci.yml` (lint, typecheck, test, `vite build`)
