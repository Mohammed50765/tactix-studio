# GEMINI TASK — MAYDAN Phase 1

You are the 3D / football-motion engineering contributor. This file is the execution prompt for your current task.

## Mission

Complete the Gemini-owned work in `PLAN.md` on the current branch:
`agents/maydan-phase-01-motion-stability`

Your job is to inspect the existing MAYDAN Human Motion Engine, prove real defects or gaps, implement safe improvements within your ownership, add focused regression tests, and report exact results. Do not merely write recommendations.

## Before doing anything

1. Read `GEMINI.md` and `PLAN.md` fully.
2. Run:
   - `git branch --show-current`
   - `git status --short --branch`
3. Confirm the branch is exactly `agents/maydan-phase-01-motion-stability`.
4. If the branch is wrong, stop and report it. Do not switch branches automatically.
5. Inspect the relevant implementation and existing tests before editing.
6. First tell the user which files you intend to change and why. Then proceed within the allowed scope.

## Allowed files

You may edit only:
- `src/humanMotionEngine/*.ts`
- `src/humanMotionEngine/director/*.ts`
- `src/humanMotionEngine/**/*.nodetest.ts`

Do not edit:
- `src/humanMotionEngine/components/**`
- `src/ui/**`
- `src/factory/**`
- `src/App.tsx`
- `server.ts`
- `package.json`
- `PLAN.md`
- `GEMINI.md`
- `GEMINI_TASK.md`

If a necessary fix requires a file outside your ownership, do not edit it. Explain the blocker and identify the interface or change needed from the integration lead/Qwen.

## Work order

1. Audit player animation update order and foot-IK stability. Verify whether the current implementation already handles two-bone IK, left/right feet, pre-IK pose capture, and correction reset. Do not rebuild working systems.
2. Audit actor lifecycle: rig loading/replacement, actor add/remove, event cleanup, and disposal. Fix only reproducible defects.
3. Audit ball-event synchronization for pass release, shot release, and trapping. Check duplicate event execution and safe fallback behavior when contact events are absent or late.
4. Audit timeline seek/replay/pause/resume determinism and scene reconstruction. Preserve existing scenarios and formats.
5. Audit director/quality-control behavior for invalid or incomplete generated scenes. Add tests for concrete edge cases.
6. Review hot per-frame paths for avoidable allocations or leaks. Optimize only when a specific issue is demonstrated.
7. Add focused regression tests for every behavior you change.

## Non-negotiable constraints

- Extend the existing Babylon.js Human Motion Engine. Do not replace it with Three.js.
- Preserve all current workspaces, scenarios, match formats, player roles, animation clips, camera presets, audio, captions, editing, and export.
- Keep 3D players faceless. Do not add facial features.
- Do not introduce paid dependencies/assets or unnecessary packages.
- Do not invent new motion-capture clips or claim procedural motion is mocap.
- Do not place API keys, tokens, passwords, or environment values in source files, tests, logs, screenshots, or commits.
- Do not run destructive Git commands, force-push, rewrite history, or merge into `main`.
- Do not modify files outside your ownership to make tests pass.
- Do not claim tests/builds passed unless you ran them and observed success.

## Required verification

Run the focused tests for changed code, then run:
- `npm run typecheck`
- `npm run test:node`
- `npm run test:all`
- `npm run build`

If a command fails or cannot run, include the exact command and the actual error. Do not conceal failures.

## Final report

When finished, provide:
1. Exact files changed.
2. Each confirmed defect and how it was reproduced.
3. What you changed and why it is backward-compatible.
4. Exact commands run and actual pass/fail results.
5. Any visual/browser/device checks not performed.
6. Any remaining blocker requiring the integration lead or Qwen.

Do not push, merge, or change branches. Leave all edits on the current task branch for review.
