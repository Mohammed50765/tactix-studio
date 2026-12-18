# MAYDAN Human Motion Engine — Verified External Assets & Licensing

All files in this directory are verified public-domain, unrestricted, or permissively licensed 3D character and animation assets stored locally inside the repository for deterministic offline/browser runtime loading.

## 1. Skinned Humanoid Character (`midan-player.glb` + `Xbot.glb`)
- **Primary Character File**: `midan-player.glb` (generated cleanly via `scripts/generateMidanPlayerGlb.mjs`)
- **Skeleton & Animation Compatibility**: Built 1-to-1 on `Xbot.glb`'s 67-bone Mixamo-convention humanoid skeleton (`mrdoob/three.js`, MIT License) and native clips (`MIDAN_idle`, `MIDAN_walk`, `MIDAN_run`), ensuring 100% retargeting compatibility with Quaternius UAL (`CC0`) and CMU Optical Mocap (`BVH`).
- **Mesh & Material Structure**:
  - 5 GPU-skinned anatomical/kit meshes (`JOINTS_0`/`WEIGHTS_0`, 3,648 vertices / 6,284 triangles):
    - `MIDAN_Body_Mannequin` — Smooth matte porcelain faceless head (zero facial features), neck, arms, 5-finger hands, and exposed legs.
    - `MIDAN_Jersey` — Black/gold V-neck jersey with embedded 2K PBR albedo, metallic/roughness, and weave normal textures (`MIDAN TACTICS`, crest, `#10`).
    - `MIDAN_Shorts` — Athletic shorts with double gold side stripes, hem trim, `#10`, and crest.
    - `MIDAN_Socks` — Knee-high football socks with double gold top cuffs and `MIDAN` shin marks.
    - `MIDAN_Boots` — White/gold football boots with cleats grounded cleanly at `y = 0.000`.
  - Team Differentiation: Home uses the authentic black/gold MIDAN kit; Away uses a crisp crimson jersey/socks/shorts tint while preserving the faceless matte porcelain body and white boots.
- **Fallback Profile**: `Xbot.glb` (`mrdoob/three.js`, MIT License) remains registered in `characterRegistry.ts`, and users may import any custom Mixamo/Blender `.glb`/`.gltf` humanoid through the UI uploader.

## 2. Genuine Optical Motion Capture — CMU Graphics Lab (BVH)
- **Directory**: `/public/assets/human-motion/cmu/`
- **Origin**: Carnegie Mellon University Motion Capture Database (`http://mocap.cs.cmu.edu/`), DAZ-friendly BVH conversion by Bruce Hahn (`cgspeed`), distributed via `Shriinivas/cmubvh` on GitHub (`https://github.com/Shriinivas/cmubvh`)
- **License**: Unrestricted ("CMU places no restrictions on the use of the original dataset, and I (Bruce) place no additional restrictions on the use of this particular BVH conversion.")
- **Verified Local Files (downsampled cleanly from 120Hz to 30Hz for compact browser/Android budgets)**:
  - `cmu_10_03_soccer_kick.bvh` (Subject #10, Trial 03 — Soccer Instep Kick, 42 frames, 1.40s, right-foot peak `@0.634`; also mirrored cleanly in `bvhRetargeter.ts` to derive `CMU_Soccer_Kick_Left`)
  - `cmu_10_05_soccer_pass_kick.bvh` (Subject #10, Trial 05 — CMU catalog identifies this as a soccer-ball kick, not a dedicated pass, 39 frames, 1.30s; MAYDAN adapts its right-foot strike timing at `@0.447` for pass-contact animation and mirrors it for the left side. This adaptation is not a source-recorded pass technique.)
  - `cmu_134_06_turn_left.bvh` (Subject #134, Trial 06 — Push Turn Left, 46 frames, 1.53s)
  - `cmu_134_08_turn_right.bvh` (Subject #134, Trial 08 — Push Turn Right, 44 frames, 1.47s)
  - `cmu_141_33_sideways_shuffle.bvh` (Subject #141, Trial 33 — Lateral Foot-to-Foot Defensive Shuffle, 51 frames, 1.70s)
  - `cmu_143_02_run_to_stop.bvh` (Subject #143, Trial 02 — Run to Stop Braking, 45 frames, 1.50s)
  - `cmu_143_39_walk_backward.bvh` (Subject #143, Trial 39 — Backward Recovery Walk, 51 frames, 1.70s)

## 3. Externally Authored Animation Library — Quaternius UAL
- **Files**: `AnimationLibrary_Godot_Standard.gltf`, `AnimationLibrary_Godot_Standard.bin`
- **Origin**: Quaternius Universal Animation Library (`https://quaternius.itch.io/universal-animation-library`), glTF distribution via `J-Ponzo/gltf-universal-animation-library`
- **License**: **CC0 1.0 Universal (Public Domain)**
- **Rig & Retargeting**:
  - 53-node Rigify `DEF-*` humanoid skeleton retargeted onto `midan-player.glb` (`52/53` bones mapped) via Babylon.js `AnimatorAvatar.retargetAnimationGroup`.
  - 12 curated clips: `Idle_Loop`, `Walk_Loop`, `Jog_Fwd_Loop`, `Sprint_Loop`, `Crouch_Idle_Loop`, `Crouch_Fwd_Loop`, `Jump_Start`, `Jump_Loop`, `Jump_Land`, `Push_Loop`, `Roll`, `Roll_RM`.

## 4. Investigated Sources & Unavailability Record
- **Adobe Mixamo (`https://www.mixamo.com`)**: `https://www.mixamo.com/api/v1/characters` returns `HTTP 401 Unauthorized` without an authenticated Adobe session. Users may manually export Mixamo GLB/FBX->GLB files and import them through the UI's GLB/glTF uploader.
- **Unavailable Free Football-Specific Mocap Categories (Honest Gaps)**:
  - No verified free CC0/MIT/unrestricted mocap files were available in this bundle for: dedicated diving/aerial `heading`, `sliding_tackle`, `standing_tackle_lunge`, `overhead_bicycle_kick`, or `diving_goalkeeper_save`. These are explicitly documented as unavailable in `animationLibrary.ts` rather than fabricated or mislabeled.

