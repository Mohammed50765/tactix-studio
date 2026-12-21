# MAYDAN — Football Tactical Studio

استوديو لإنتاج وتحليل مشاهد كرة القدم التكتيكية ثلاثية الأبعاد، مع إخراج سينمائي، تعليق صوتي، مؤثرات، وتصدير فيديو.

MAYDAN يجمع محرر الإنتاج مع محرك حركة اللاعبين والكرة، ومخرج تكتيكي يحوّل وصف المشهد إلى مخطط زمني قابل للمراجعة والتعديل قبل التصدير.

## What is included

- **3D football stage:** Babylon.js stadium, pitch, goals, broadcast lighting, camera presets, and vertical or landscape framing.
- **Faceless football athletes:** skinned character rigs with a procedural fallback; role-aware motion for goalkeepers, defenders, midfielders, wingers, and strikers.
- **Football actions:** locomotion, turns, shielding, dribbling, passes, shots, first-touch receiving, goalkeeper saves/claims/punches, defender tackles/blocks/clearances, and procedural aerial headers.
- **Ball and match simulation:** deterministic timeline playback, timed contact events, ball flight/possession, and team-cooperation behavior.
- **Director and editorial tools:** Arabic/English football-script analysis, scene graph, tactical overlays, camera direction, quality-control checks, and editable production beats.
- **Audio and delivery:** narration/TTS integrations, tactical sound cues, and MP4 production export with progress reporting.
- **Performance profiles:** high, balanced, and Android-mobile settings.

Motion provenance is intentionally surfaced in the director metadata. In particular, aerial headers and several specialist goalkeeper/defender actions use procedural or hybrid motion rather than being represented as captured mocap clips.

## Requirements

- Node.js 22 or newer.
- npm (the verified installation path used by the release workflow).
- A modern browser with WebGL 2 for the 3D workspace.
- A Gemini API key for server-side AI script, narration, or related Gemini-backed features. Core editing and local scene tools do not require a key.

## Local development

1. Install dependencies:

   ```bash
   npm install
   ```

2. Copy `.env.example` to `.env` and set your server-side Gemini key:

   ```env
   GEMINI_API_KEY=your_server_side_key
   ```

3. Start the development server:

   ```bash
   npm run dev
   ```

4. Open the local URL printed by the server (normally `http://localhost:3000`).

Do not commit `.env`, provider keys, tokens, or other credentials. Keep production credentials in the hosting provider's secret manager. Do not put a server API key in a `VITE_*` environment variable because Vite exposes those variables to browser bundles.

## Validation and production

Run the same release checks locally:

```bash
npm run typecheck
npm run test:all
npm run build
```

Start the production server after building:

```bash
NODE_ENV=production npm start
```

The Express server serves the generated `dist` application and its `/api/*` endpoints. Configure the hosting platform to run this Node server, provide a writable/available build artifact, pass the assigned `PORT`, and set secrets as environment variables. A successful `GET /api/health` response confirms the server process is responding; it does not prove that provider credentials, external quotas, or every browser export path are configured.

### Environment variables

| Variable | Purpose |
| --- | --- |
| `GEMINI_API_KEY` | Server-side Gemini key. Required only for Gemini-backed server features. |
| `APP_URL` | Public app URL when a deployment integration requires it. |
| `TRUST_PROXY` | Defaults to `false`. Set to `true` only when the app is behind exactly one trusted reverse proxy that supplies the expected client IP headers. |

The API uses in-memory rate limits per Node process. For horizontally scaled deployments, enforce shared rate limits at the gateway/edge or use a shared limiter before running multiple app instances. Do not rely on per-process memory limits as a cluster-wide quota.

## Release pipeline

Every pull request targeting `main` and every push to `main` runs the GitHub Actions validation workflow:

1. Dependency installation and TypeScript validation.
2. Vitest and Node test suites.
3. Production Vite build.
4. Production Express smoke test, including the health endpoint, security headers, PWA manifest, and icon assets.
5. Headless branded Google Chrome + SwiftShader browser smoke against the production server: real WebGL 2 context, skinned athlete load, visible canvas output, H.264/Opus codec-capability checks, camera/aspect controls, pause/resume, and a mobile viewport.
6. A real 15.2-second 9:16 browser export with a deterministic test voiceover. The workflow inspects the downloaded file with `ffprobe` and `ffmpeg` and requires H.264 video, AAC audio, 1080×1920, 30 fps, 456 frames, the expected duration, and non-silent audio.
7. Browser screenshots, five sampled export frames, and the test MP4 are uploaded as a GitHub Actions artifact for visual review.

These automated gates verify the tested Linux Chromium environment. They do not replace final checks on the actual target Android devices and production host, including device-specific WebGL performance, microphone permissions, real narration quality, and social-platform playback.

## Project areas

- `src/factory` — production editor, MAYDAN factory shell, script and publishing workflows.
- `src/humanMotionEngine` — Babylon.js player, ball, scene, timeline, team cooperation, director, quality control, and export pipeline.
- `src/audio` — narration, voice processing, and sound systems.
- `src/server` and `server.ts` — API validation, rate limiting, Gemini integration, and production HTTP server.
- `public/assets` — static application and 3D assets.

See `PLAN.md` for engineering principles and `GEMINI.md` for repository-specific contributor guidance.
