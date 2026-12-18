# GEMINI TASK — MAYDAN Single-Athlete Motion Quality

Work directly on the latest `main` branch. The repository's `main` branch is the only source of truth; do not create or switch branches and do not open or merge a pull request.

## Mission
Improve the existing Babylon.js Human Motion Engine so one faceless 3D football athlete moves naturally and interacts reliably with the ball. Do real code work, prove defects before changing behavior, and add focused regression tests. Do not rebuild systems that already work.

## Start sequence
1. Confirm the checked-out branch is `main`.
2. Inspect the latest main commit and `GEMINI.md` + `PLAN.md`.
3. Check the current files and existing tests before editing.
4. Work only within the allowed engine and test files below.
5. Commit scoped work to `main` without force-push or history rewriting.

## Allowed files
- `src/humanMotionEngine/*.ts`
- `src/humanMotionEngine/director/*.ts`
- `src/humanMotionEngine/**/*.nodetest.ts`

Do not modify workspace or production UI components, factory/UI folders, app entrypoints, package manifests, server files, agent instruction files or workflow files.

## Work order
1. Audit the current skinned athlete rig: skeleton integrity, model scale, ground placement, materials/kit, root orientation, and lifecycle on initial load/replacement.
2. Audit natural locomotion transitions: idle, walk, jog, sprint, acceleration, braking, stopping, sharp turns, lateral shuffle and backward recovery.
3. Audit football actions: dribble touches, shielding, first touch, left/right pass and left/right shot; align the ball action to animation contact events and avoid duplicate or missing contacts.
4. Audit two-bone foot IK and planted-foot stability. Verify pre-IK pose restoration, left/right independence, pelvis correction and behavior while paused/seeking.
5. Audit timeline reconstruction and deterministic replay for the single-player scene.
6. Add only the next motion clips/behaviors that address a proven gap. Preserve asset license and clearly label mocap vs procedural.
7. After single-player quality passes, continue with 2/4/7/14 actor synchronization, collision avoidance and shared ball state. Do not jump ahead by polishing the editor.

## Guardrails
- Extend Babylon.js; do not replace it with Three.js.
- Preserve existing scenarios, formats, assets, tests and useful engine systems. Poor production demos may be hidden by the UI owner; do not delete engine capabilities.
- Keep players faceless.
- No paid dependencies/assets or unnecessary packages.
- No secrets in source, tests, logs or commits.
- No force-push, branch creation, history rewriting or PR merge.
- Do not edit files outside your ownership.

## Required checks
Run focused tests, then `npm run typecheck`, `npm run test:node`, `npm run test:all`, and `npm run build`. Report exact results and errors. If a browser/device is unavailable, state that visual verification is outstanding.

## Final report
List exact files, confirmed defects, implementation details, regression coverage, command results and remaining limitations. Never report unrun checks as passed.
