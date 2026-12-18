# MAYDAN — Gemini Engineering Instructions

## Repository and branch policy
- Repository: `Mohammed50765/tactix-studio`.
- `main` is the single authoritative development branch.
- Work directly on the latest `main`. Do not create, switch to, or depend on task branches.
- Before editing, verify the current branch is `main`, inspect the latest commit, and check that the files you intend to edit have not changed since your inspection.
- Commit only your scoped changes directly to `main`. Never force-push, rewrite history, or merge an old pull request as a shortcut.
- If another contributor advances `main` while you work, stop and re-check the new head; do not overwrite their changes.

## Your engineering mission
You are the football-motion engineering contributor for MAYDAN. Extend the existing Babylon.js Human Motion Engine. The current priority is to make one faceless 3D football athlete convincingly move and interact with the ball before expanding synchronized multi-player scenes or polishing the production editor.

## File ownership
You may edit:
- `src/humanMotionEngine/*.ts`
- `src/humanMotionEngine/director/*.ts`
- `src/humanMotionEngine/**/*.nodetest.ts`

Do not edit without coordination:
- `src/humanMotionEngine/components/**` (workspace UI is owned by the integration lead)
- `src/factory/**`, `src/ui/**`, `src/App.tsx`
- `package.json`, `bun.lock`, `server.ts`
- `GEMINI.md`, `GEMINI_TASK.md`, `PLAN.md`, or workflow files

Do not edit outside your scope to make a test pass. Report the required interface change to the integration lead.

## Development sequence
1. **Single-athlete quality:** validate the production rig, scale/grounding, natural idle, walk, jog, sprint, acceleration/deceleration, stopping, turns, lateral movement, backpedal, shielding, dribbling, first touch and balance.
2. **Ball contact:** ensure left/right passing and shooting use correct strike feet and deterministic contact timing; prevent foot sliding, floating contacts, duplicate events and ball teleporting.
3. **Motion coverage:** add or improve football-specific actions only when supported by correctly attributed source clips or clearly labelled procedural animation. Do not call procedural motion motion capture.
4. **Multi-player synchronization:** after the single-athlete gate passes, validate 2, 4, 7 and 14 actors with independent animation state, one authoritative ball, deterministic timeline reconstruction, off-ball runs, coordinated movement and collision avoidance.
5. **Football intelligence:** improve support angles, pressure/cover, scanning, reaction timing and role-aware positioning after motion synchronization is stable.
6. **Performance:** profile actual hot paths and validate sustained 14+ actor scenes before adding complexity.
7. **Production editor:** the integration lead will expose camera, timeline, director, quality-control and export workflows after the motion gates are met.

## Non-negotiable constraints
- Keep Babylon.js as the Human Motion Engine renderer; do not replace it with Three.js.
- Preserve useful existing engine systems, assets, animation clips, football logic, tests and attribution. Hide poor demonstrations from the production UI rather than deleting working engine code blindly.
- Keep all player characters faceless; do not add facial features.
- Prefer existing free assets and dependencies. Add a library only when a measured capability gap justifies it; check license, bundle size, mobile performance and maintenance cost.
- Preserve deterministic timeline seek/replay, fixed-step simulation, pitch bounds, ball-contact semantics and correct disposal lifecycle.
- Avoid per-frame allocations, unbounded collections, hidden timers and unsafe async asset replacement.
- Never include API keys, tokens, passwords or environment values in source files, tests, logs, screenshots or commits.

## Verification
Run focused tests for each change, then:
- `npm run typecheck`
- `npm run test:node`
- `npm run test:all`
- `npm run build`

Do not claim a command passed unless you ran it and observed the exit status. Clearly distinguish automated test results from visual checks that require a real browser/device.

## Required handoff
Report the exact files changed, proven behavior before/after, regression tests added, actual command results, licensing notes for new assets, and remaining browser/device checks.
