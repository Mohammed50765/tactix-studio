# MAYDAN — Human Motion Engine & Production Studio Roadmap

## Product direction

MAYDAN is a professional football motion and tactical-video production system. Its player characters remain faceless 3D athletes, with the Obsidian and Gold visual identity. The immediate objective is not to expand the editor or add more match-format demos. It is to make the underlying football athlete and ball interaction feel credible, stable and repeatable.

**Development order is mandatory:**

1. One high-quality football player.
2. Reliable football actions and ball contact.
3. Synchronized multi-player movement.
4. Football intelligence and coordinated team behavior.
5. Performance and stability at 14+ players.
6. Only then, final production-studio/editor refinement.

## Current verified foundation on `main`

The repository already contains a substantive Babylon.js engine and useful reusable systems. Inspect and extend them; do not rebuild them from scratch.

- A skinned default athlete asset and a procedural fallback rig.
- Retargeting, a curated animation library, local motion assets and attributed CMU BVH clips.
- Locomotion, animation blending, dribbling, passing, ball physics and animation-contact events.
- Runtime two-bone foot IK and per-actor animation/IK controllers.
- A shared ball interaction engine, scenario timeline reconstruction and multi-actor runtime.
- Tactical scenario catalog, football-intelligence systems, cinematic director, quality control and video export.
- Automated Vitest and Node test suites.

The current catalog includes legacy 5v5, 6v6 and 7v7 demonstration scenarios. These are retained as internal engineering material and regression coverage, but are no longer the production starting point. The player workspace now surfaces a single-athlete workbench first and keeps advanced diagnostics/director tools collapsed. This is a UI focus decision, not deletion of working engine systems.

The workbench defaults to a player-focused camera and 9:16 composition for Reels. 16:9 remains available as an alternate output.

## Phase 1 — Single-athlete motion quality

### 1.1 Character foundation
- Confirm the default rig is the intended MAYDAN skinned athlete, correctly scaled, grounded and oriented.
- Confirm skinning, skeleton hierarchy, bone mapping, materials, kit finish and faceless appearance.
- Make rig loading, fallback, replacement and disposal reliable.
- Avoid loading a less capable fallback silently when the primary asset fails; surface the real reason in diagnostics.

### 1.2 Locomotion quality
- Natural idle, walk, jog, sprint and transitions.
- Acceleration and deceleration with believable weight transfer.
- Stable stopping and braking without sliding.
- Sharp turns, half-turns, lateral movement and backward recovery.
- Consistent foot contact and body balance at different speeds.
- No animation pop, root drift, foot skating or cumulative IK offsets.

### 1.3 Football actions and ball contact
- Close-control dribbling with cadence-sensitive touches.
- Shielding and body orientation between opponent and ball.
- Receiving and first-touch control with left/right foot variants where available.
- Passing and shooting with correct strike-foot selection.
- Ball release at the verified animation contact point, not at an arbitrary scene timestamp.
- Predictable ball physics, bounce, curve, possession and stop behavior.
- Clearly distinguish recorded mocap, retargeted source clips and procedural fallback motion.

### Phase 1 acceptance gate
- The primary skinned athlete loads consistently and is visibly grounded.
- Walk/run/sprint, acceleration, braking, turns and recovery transitions remain stable through repeated cycles.
- Both feet can be planted and released without visible cumulative drift in the solver's numerical tests.
- Receive/pass/shot interactions fire once at the correct contact event and the ball remains synchronized.
- Deterministic pause, seek, replay and reconstruction tests pass.
- A real browser visual review is recorded separately from automated tests.

## Phase 2 — Multi-player synchronization

Start only after Phase 1 is accepted.

- Validate 2, then 4, then 7, then 14 players.
- Each actor owns independent rig, animation state, locomotion, awareness and IK.
- One authoritative shared ball state; no duplicated or conflicting ownership.
- Synchronized pass release, first touch, shot, interception and off-ball runs.
- Coordinated pressing, support, cover, defensive-line shifts and transitions.
- Collision avoidance that preserves spacing without robotic movement.
- Fixed-step simulation and deterministic timeline seek/replay at every supported actor count.

### Phase 2 acceptance gate
- No actor state leaks into another actor.
- No duplicate contact events or divergent ball state.
- No sustained overlap, teleporting, or obvious desynchronization.
- Replaying the same timeline produces the same actor/ball state within defined tolerances.
- All supported formats pass automated and visual checks before they become production presets.

## Phase 3 — Football intelligence

- Role-aware movement and credible support angles.
- Scanning/awareness, anticipation and reaction timing.
- Pressure, cover-shadow, passing-lane denial and recovery decisions.
- Off-ball runs, third-player combinations, overlaps and underlaps.
- Tactical constraints must be explicit and testable; avoid pretending the system has match-level AI where it only follows scripted commands.

## Phase 4 — Performance and stability

- Profile realistic 14+ player scenes on desktop and mid-range mobile hardware.
- Reduce per-frame allocations and expensive work only when profiling proves a bottleneck.
- Verify asset caching, async loading, disposal, GPU resources, WebGL context recovery and export memory use.
- Use quality presets that degrade optional rendering cost before compromising simulation correctness.
- Keep dependencies limited and justify each additional library by capability, license and performance.

## Phase 5 — Production studio

Only after the motion and synchronization gates:
- Rebuild the production experience around a clear script → scene → direction → preview → edit → quality check → export path.
- Provide a proper timeline with readable tracks, snapping, scene/clip editing and deterministic scrubbing.
- Provide purposeful camera presets, framing and transitions with 9:16 as the Reels default.
- Integrate captions, narration, sound and export without duplicating controls or presenting diagnostic data as production features.
- Keep advanced engine diagnostics and experimental showcases in a clearly separated developer area.
- Ensure every visible control performs its advertised action; no dead mode switchers or placeholder buttons.

## Product and engineering guardrails

1. `main` is the single authoritative branch. All approved work lands directly on `main`; do not create task branches or merge stale PRs.
2. Preserve useful existing engine systems, assets, animations, project data, tests and workspaces. Remove a user-facing experiment only after confirming the underlying code is not required elsewhere.
3. Do not replace Babylon.js in the Human Motion Engine with Three.js.
4. Keep athletes faceless.
5. No paid assets/services or unnecessary dependencies. Preserve licenses and attribution.
6. Do not invent mocap sources or label procedural animation as mocap.
7. Preserve deterministic simulation, event timing, pitch bounds, resource lifecycle and backwards-compatible file/project data.
8. Keep API keys and secrets out of source, tests, logs, screenshots and Git.
9. No force-push, history rewrite or destructive cleanup.
10. Do not claim a test, build, deployment or visual inspection passed unless it was actually observed.

## Required automated validation

Run the applicable focused tests, then:
- `npm run typecheck`
- `npm run test`
- `npm run test:node`
- `npm run test:all`
- `npm run build`

The GitHub Actions workflow must run on pushes to `main` and pull requests targeting `main`. Automated checks do not replace real-browser review of player appearance, camera framing, motion quality, mobile controls and final exported video.

## Immediate next engineering task

Continue Phase 1. Audit the current skinned player and locomotion/ball-contact behavior, identify the highest-impact reproducible motion defect, fix it within the engine, and add a regression test. Do not add another match-format demo or polish the production editor ahead of the motion acceptance gate.
