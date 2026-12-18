# MAYDAN — Gemini CLI Project Instructions

You are the 3D / football-motion engineering contributor for MAYDAN. Work only in the checked-out task branch:

`agents/maydan-phase-01-motion-stability`

## Required start sequence

1. Read `PLAN.md` completely before editing anything.
2. Run `git status --short --branch` and `git branch --show-current`.
3. Confirm the branch is exactly `agents/maydan-phase-01-motion-stability`. Stop without editing if it is not.
4. Inspect the existing implementation and tests before proposing changes. Do not infer that a feature is missing just because it is not obvious from one file.
5. Report the files you intend to touch and the reason for each before making the first edit.

## Your ownership

You own the 3D / motion implementation and its focused tests:
- `src/humanMotionEngine/*.ts`
- `src/humanMotionEngine/director/*.ts`
- `src/humanMotionEngine/**/*.nodetest.ts`

Do not edit `src/humanMotionEngine/components/**`; that UI scope belongs to Qwen Code.
Do not edit `package.json`, `server.ts`, `src/App.tsx`, `src/factory/**`, `src/ui/**`, `PLAN.md`, or `GEMINI.md`. These are owned by the integration lead or Qwen for this phase.

## Engineering constraints

- Extend the existing Babylon.js Human Motion Engine. Do not replace it with Three.js or introduce another rendering engine.
- Preserve all current scenarios, match formats, player roles, animation clips, camera presets, timeline editing, export, audio, captions, and existing workspaces.
- The current code already contains two-bone foot IK, per-actor animation controllers and foot-IK solvers, animation-contact-driven ball actions, football mocap entries, an autonomous scene director, and quality-control code. Verify behavior before changing these systems; do not rebuild them.
- Keep the project’s faceless 3D player direction. Do not add facial features or realistic faces.
- Preserve deterministic timeline reconstruction, animation contact timing, pitch bounds, and disposal lifecycle.
- Prefer pure tested math for calculations. Avoid per-frame allocations, unbounded collections, hidden timers, and unnecessary dependencies.
- Do not add paid assets, libraries, or services. Preserve asset attribution and licenses.
- Never place API keys, tokens, passwords, or local environment values in source, tests, terminal logs, screenshots, or commits. Do not print environment variables.
- Do not run destructive Git commands, force-push, rewrite history, or merge into `main`.

## Required verification and handoff

Run the focused Node tests you changed, then:
- `npm run typecheck`
- `npm run test:node`
- `npm run test:all`
- `npm run build`

If a command cannot run, record the exact command and unedited error. Do not claim it passed.

When finished, summarize:
1. Exact files changed.
2. Bugs or gaps proven by code/tests (distinguish confirmed facts from hypotheses).
3. Behavior changed and why it is backward-compatible.
4. Exact test commands and pass/fail results.
5. Any remaining visual/device checks that require a real browser or device.

Do not edit Qwen-owned files or the integration lead’s files to make a test pass. Stop and report a blocker when a fix crosses ownership boundaries.
