import '@babylonjs/loaders/glTF';
import { AnimationGroup } from '@babylonjs/core/Animations/animationGroup';
import { AssetContainer } from '@babylonjs/core/assetContainer';
import { Skeleton } from '@babylonjs/core/Bones/skeleton';
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator';
import { ImportMeshAsync, LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader';
import { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { Scene } from '@babylonjs/core/scene';
import {
  getDefaultContactEventsForClip,
  VERIFIED_CMU_MOCAP_CLIPS,
} from './animationLibrary';
import {
  classifyAnimationCategory,
  classifyAnimationClipName,
  getReferenceSpeedForState,
  GlbHeaderValidationResult,
  validateGlbFileHeader,
} from './assetValidation';
import { loadAndRetargetCmuMocapClips } from './bvhRetargeter';
import { applyTeamAthleticKitFinish } from './characterRegistry';
import { LoadedCharacterRig } from './proceduralFootballRig';
import {
  analyzeAnimationGroupRootMotion,
  CuratedClipSpec,
  retargetAnimationLibraryToAvatar,
} from './retargetingService';
import {
  CharacterAssetMetadata,
  ClipProvenanceMetadata,
  PlayerRole,
  RetargetingReport,
  SkinningVerificationReport,
  TeamSide,
} from './types';

export { classifyAnimationClipName, validateGlbFileHeader };
export type { GlbHeaderValidationResult };

export const DEFAULT_SKINNED_CHARACTER_URL = '/assets/human-motion/midan-player.glb';
export const DEFAULT_UAL_LIBRARY_URL = '/assets/human-motion/AnimationLibrary_Godot_Standard.gltf';

const CURATED_UAL_CLIPS: CuratedClipSpec[] = [
  { sourceClipName: 'Idle_Loop', targetClipName: 'UAL_Idle_Loop', mappedStateOverride: 'idle', referenceSpeedOverride: 0 },
  { sourceClipName: 'Walk_Loop', targetClipName: 'UAL_Walk_Loop', mappedStateOverride: 'walk', referenceSpeedOverride: 1.5 },
  { sourceClipName: 'Jog_Fwd_Loop', targetClipName: 'UAL_Jog_Fwd_Loop', mappedStateOverride: 'jog', referenceSpeedOverride: 3.65 },
  { sourceClipName: 'Sprint_Loop', targetClipName: 'UAL_Sprint_Loop', mappedStateOverride: 'sprint', referenceSpeedOverride: 7.1 },
  { sourceClipName: 'Crouch_Idle_Loop', targetClipName: 'UAL_Crouch_Idle_Loop', mappedStateOverride: 'jockey', referenceSpeedOverride: 0 },
  { sourceClipName: 'Crouch_Fwd_Loop', targetClipName: 'UAL_Crouch_Fwd_Loop', mappedStateOverride: 'custom', referenceSpeedOverride: 2.65 },
  { sourceClipName: 'Jump_Start', targetClipName: 'UAL_Jump_Start', mappedStateOverride: 'custom', referenceSpeedOverride: 0 },
  { sourceClipName: 'Jump_Loop', targetClipName: 'UAL_Jump_Loop', mappedStateOverride: 'custom', referenceSpeedOverride: 0 },
  { sourceClipName: 'Jump_Land', targetClipName: 'UAL_Jump_Land', mappedStateOverride: 'jump_land', referenceSpeedOverride: 0 },
  { sourceClipName: 'Push_Loop', targetClipName: 'UAL_Push_Loop', mappedStateOverride: 'custom', referenceSpeedOverride: 0 },
  { sourceClipName: 'Roll', targetClipName: 'UAL_Roll', mappedStateOverride: 'custom', referenceSpeedOverride: 0 },
  { sourceClipName: 'Roll_RM', targetClipName: 'UAL_Roll_RM', mappedStateOverride: 'custom', referenceSpeedOverride: 0 },
];

let nextAssetInstanceSeq = 1;

// Per-Scene AssetContainer cache so multi-player spawning avoids redundant HTTP & glTF parses
interface SceneAssetCache {
  xbotContainerPromise?: Promise<AssetContainer>;
  ualContainerPromise?: Promise<AssetContainer>;
}
const sceneAssetCacheMap = new WeakMap<Scene, SceneAssetCache>();

function getSceneAssetCache(scene: Scene): SceneAssetCache {
  let cache = sceneAssetCacheMap.get(scene);
  if (!cache) {
    cache = {};
    sceneAssetCacheMap.set(scene, cache);
    scene.onDisposeObservable.addOnce(() => {
      void cache?.xbotContainerPromise?.then((c) => c.dispose()).catch(() => {});
      void cache?.ualContainerPromise?.then((c) => c.dispose()).catch(() => {});
      sceneAssetCacheMap.delete(scene);
    });
  }
  return cache;
}

function getCachedXbotContainer(scene: Scene): Promise<AssetContainer> {
  const cache = getSceneAssetCache(scene);
  if (!cache.xbotContainerPromise) {
    const pending = LoadAssetContainerAsync(DEFAULT_SKINNED_CHARACTER_URL, scene).catch((err) => {
      if (cache.xbotContainerPromise === pending) {
        cache.xbotContainerPromise = undefined;
      }
      throw err;
    });
    cache.xbotContainerPromise = pending;
  }
  return cache.xbotContainerPromise;
}

function getCachedUalContainer(scene: Scene): Promise<AssetContainer> {
  const cache = getSceneAssetCache(scene);
  if (!cache.ualContainerPromise) {
    const pending = LoadAssetContainerAsync(DEFAULT_UAL_LIBRARY_URL, scene).catch((err) => {
      if (cache.ualContainerPromise === pending) {
        cache.ualContainerPromise = undefined;
      }
      throw err;
    });
    cache.ualContainerPromise = pending;
  }
  return cache.ualContainerPromise;
}

export function verifyMeshSkinning(
  meshes: AbstractMesh[],
  skeletons: Skeleton[]
): SkinningVerificationReport {
  let skinnedMeshCount = 0;
  let rigidMeshCount = 0;
  let hasMatricesIndices = false;
  let hasMatricesWeights = false;

  for (const mesh of meshes) {
    if (mesh.getTotalVertices() <= 0) continue;
    const hasIdx = mesh.isVerticesDataPresent(VertexBuffer.MatricesIndicesKind);
    const hasWgt = mesh.isVerticesDataPresent(VertexBuffer.MatricesWeightsKind);
    if (hasIdx) hasMatricesIndices = true;
    if (hasWgt) hasMatricesWeights = true;
    if (mesh.skeleton && hasIdx && hasWgt) {
      skinnedMeshCount += 1;
    } else {
      rigidMeshCount += 1;
    }
  }

  const skeletonBoneCount = skeletons.reduce((sum, s) => sum + s.bones.length, 0);
  return {
    isSkinned: skinnedMeshCount > 0 && hasMatricesIndices && hasMatricesWeights,
    skinnedMeshCount,
    rigidMeshCount,
    hasMatricesIndices,
    hasMatricesWeights,
    skeletonBoneCount,
  };
}

function normalizeCharacterScaleAndGround(
  wrapperRoot: TransformNode,
  meshes: AbstractMesh[],
  targetHeightM = 1.8
): { normalizedHeightM: number; scaleFactor: number; groundOffsetY: number; hasBounds: boolean } {
  wrapperRoot.scaling.setAll(1);
  wrapperRoot.position.set(0, 0, 0);
  wrapperRoot.computeWorldMatrix(true);

  let minY = Number.POSITIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const mesh of meshes) {
    if (mesh.getTotalVertices() === 0) continue;
    mesh.computeWorldMatrix(true);
    const bounds = mesh.getBoundingInfo().boundingBox;
    minY = Math.min(minY, bounds.minimumWorld.y);
    maxY = Math.max(maxY, bounds.maximumWorld.y);
  }

  if (Number.isFinite(minY) && Number.isFinite(maxY) && maxY - minY > 0.05) {
    const rawHeight = maxY - minY;
    const scaleFactor = targetHeightM / rawHeight;
    wrapperRoot.scaling.setAll(scaleFactor);
    const groundOffsetY = -minY * scaleFactor;
    wrapperRoot.position.y = groundOffsetY;
    wrapperRoot.computeWorldMatrix(true);
    return {
      normalizedHeightM: Number((rawHeight * scaleFactor).toFixed(2)),
      scaleFactor,
      groundOffsetY,
      hasBounds: true,
    };
  }

  return { normalizedHeightM: targetHeightM, scaleFactor: 1, groundOffsetY: 0, hasBounds: false };
}

function getGroupDurationSec(group: AnimationGroup): number {
  const fps = group.targetedAnimations[0]?.animation.framePerSecond || 30;
  return Number((Math.max(0.01, group.to - group.from) / fps).toFixed(2));
}

export interface SkinnedRigLoadOptions {
  team?: TeamSide;
  role?: PlayerRole;
  instanceTag?: string;
  includeCmuMocap?: boolean;
}

/**
 * Loads an independent instance of the primary MAYDAN genuinely skinned humanoid (`Xbot.glb`)
 * via cached `AssetContainer.instantiateModelsToScene`, retargets Quaternius UAL (`CC0`)
 * locomotion clips via Babylon `AnimatorAvatar.retargetAnimationGroup`, and loads verified
 * CMU Optical Motion Capture BVH clips (`CMU_Soccer_Kick`, `CMU_Soccer_Pass`, turns, shuffle,
 * braking, backward recovery).
 */
export async function loadDefaultSkinnedHumanoid(
  scene: Scene,
  shadowGenerator?: ShadowGenerator | null,
  options?: SkinnedRigLoadOptions
): Promise<LoadedCharacterRig> {
  const team: TeamSide = options?.team ?? 'home';
  const instanceTag = options?.instanceTag ?? `p_${nextAssetInstanceSeq++}`;
  const includeCmuMocap = options?.includeCmuMocap ?? true;

  const ualLoadPromise = getCachedUalContainer(scene)
    .then((container) => ({ container, error: null as Error | null }))
    .catch((cause: unknown) => ({
      container: null as AssetContainer | null,
      error: cause instanceof Error ? cause : new Error(String(cause)),
    }));
  const [xbotContainer, ualLoad] = await Promise.all([
    getCachedXbotContainer(scene),
    ualLoadPromise,
  ]);
  const ualContainer = ualLoad.container;

  // Instantiate cleanly with unique node/skeleton names so multiple actors never collide
  const instantiated = xbotContainer.instantiateModelsToScene(
    (sourceName) => `${instanceTag}__${sourceName}`,
    false,
    { doNotInstantiate: true }
  );

  const wrapperRoot = new TransformNode(`maydan_skinned_root_${instanceTag}`, scene);
  const warnings: string[] = [];
  if (ualLoad.error) {
    warnings.push(`Optional Quaternius UAL animation library could not load; keeping the primary skinned athlete and other available clips. ${ualLoad.error.message}`);
  }

  const collectedMeshes: AbstractMesh[] = [];
  const collectedTransformNodes: TransformNode[] = [];

  for (const root of instantiated.rootNodes) {
    root.parent = wrapperRoot;
    if (root instanceof AbstractMesh) {
      collectedMeshes.push(root);
    } else if (root instanceof TransformNode) {
      collectedTransformNodes.push(root);
    }
    for (const childMesh of root.getChildMeshes(false)) {
      collectedMeshes.push(childMesh);
    }
    if (root instanceof TransformNode) {
      for (const childTn of root.getChildTransformNodes(false)) {
        collectedTransformNodes.push(childTn);
      }
    }
  }

  for (const mesh of collectedMeshes) {
    mesh.receiveShadows = true;
    mesh.isPickable = false;
    if (shadowGenerator && mesh.getTotalVertices() > 0) {
      shadowGenerator.addShadowCaster(mesh);
    }
  }

  const clonedKitMaterials = applyTeamAthleticKitFinish(
    collectedMeshes,
    team,
    instanceTag,
    scene,
    options?.role
  );

  for (const ag of instantiated.animationGroups) {
    ag.stop();
  }
  for (const skel of instantiated.skeletons) {
    skel.returnToRest();
  }

  const norm = normalizeCharacterScaleAndGround(wrapperRoot, collectedMeshes, 1.8);
  if (!norm.hasBounds) {
    warnings.push('No renderable vertex bounds found; kept default transform scale.');
  }

  const skinning = verifyMeshSkinning(collectedMeshes, instantiated.skeletons);
  if (!skinning.isSkinned) {
    warnings.push('Loaded character did not report full GPU skinning attributes.');
  }

  // Strip instance prefix from bone/node names only for logical mapping while keeping unique scene names
  const cleanPrefix = `${instanceTag}__`;
  const stripPrefix = (n: string) => (n.startsWith(cleanPrefix) ? n.slice(cleanPrefix.length) : n);

  // Keep native Xbot clips with clean names
  const nativeGroups: AnimationGroup[] = [];
  const nativeProvenance: ClipProvenanceMetadata[] = [];
  for (const ag of instantiated.animationGroups) {
    const rawName = stripPrefix(ag.name);
    if (rawName === 'agree' || rawName === 'headShake' || rawName === 'sad_pose' || rawName === 'sneak_pose') {
      ag.dispose();
      continue;
    }
    ag.name = `MIDAN_${rawName}`;
    const rm = analyzeAnimationGroupRootMotion(ag, norm.scaleFactor);
    const mappedState = classifyAnimationClipName(ag.name);
    nativeGroups.push(ag);
    nativeProvenance.push({
      clipName: ag.name,
      category: classifyAnimationCategory(mappedState, ag.name),
      originType: 'externally-authored',
      mappedState,
      sourceLabel: 'MIDAN Native (Xbot MIT 67-Bone Rig)',
      licenseLabel: 'MIT License',
      retargeted: false,
      sourceRig: 'mixamorig (67 bones)',
      targetRig: 'mixamorig (67 bones)',
      durationSec: getGroupDurationSec(ag),
      keyframeCount: rm.keyframeCount,
      loop: true,
      rootMotionMode: rm.rootMotionMode,
      horizontalDisplacementStrippedM: rm.horizontalDisplacementStrippedM,
      referenceSpeedMps: getReferenceSpeedForState(mappedState),
      contactEvents: getDefaultContactEventsForClip(ag.name, mappedState),
    });
  }

  // Retarget Quaternius UAL (CC0) onto this actor's independent skeleton
  let retargetedGroups: AnimationGroup[] = [];
  let retargetedProvenance: ClipProvenanceMetadata[] = [];
  let retargetingReport: RetargetingReport = {
    status: 'not-needed',
    method: 'Native Rig Clips',
    sourceRigName: 'mixamorig',
    sourceBoneCount: skinning.skeletonBoneCount,
    targetRigName: 'mixamorig',
    targetBoneCount: skinning.skeletonBoneCount,
    mappedBoneCount: skinning.skeletonBoneCount,
    retargetedClipCount: 0,
    totalTrackCount: 0,
    unmappedTracksCount: 0,
    rootMotionHandledCount: 0,
    groundCalibrationOffsetM: Number(wrapperRoot.position.y.toFixed(3)),
    warnings: [],
  };

  const cmuGroups: AnimationGroup[] = [];
  const cmuProvenance: ClipProvenanceMetadata[] = [];

  const primarySkeleton = instantiated.skeletons[0];
  if (primarySkeleton) {
    // Expose clean bone/node names on this actor's skeleton so canonical AnimatorAvatar & FootIK mapping resolve cleanly.
    // Note: AnimatorAvatar matches target TransformNode names inside wrapperRoot.
    for (const bone of primarySkeleton.bones) {
      const tn = bone._linkedTransformNode;
      if (tn && tn.name.startsWith(cleanPrefix)) {
        tn.name = stripPrefix(tn.name);
      }
      if (bone.name.startsWith(cleanPrefix)) {
        bone.name = stripPrefix(bone.name);
      }
    }

    if (ualContainer) {
      try {
        for (const ag of ualContainer.animationGroups) {
          ag.stop();
        }
        const retargetRes = retargetAnimationLibraryToAvatar({
          targetRootNode: wrapperRoot,
          targetSkeleton: primarySkeleton,
          targetRigName: 'Xbot_Mixamorig_67',
          targetWorldScale: norm.scaleFactor,
          sourceAnimationGroups: ualContainer.animationGroups,
          sourceTransformNodes: ualContainer.transformNodes,
          sourceRigName: 'Quaternius_UAL_DEF_53',
          sourceLabel: 'Quaternius Universal Animation Library',
          licenseLabel: 'CC0 1.0 Public Domain',
          curatedClips: CURATED_UAL_CLIPS,
        });

        retargetedGroups = retargetRes.retargetedGroups;
        retargetedProvenance = retargetRes.clipProvenance;
        retargetingReport = retargetRes.report;
        warnings.push(...retargetingReport.warnings);
      } catch (cause) {
        const error = cause instanceof Error ? cause : new Error(String(cause));
        warnings.push(`Optional UAL retargeting failed; keeping the skinned athlete and native clips. ${error.message}`);
      }
    }

    // CMU motion capture is independent of UAL; keep it even if UAL cannot be loaded or retargeted.
    if (includeCmuMocap) {
      try {
        const cmuRes = await loadAndRetargetCmuMocapClips({
          specs: VERIFIED_CMU_MOCAP_CLIPS,
          targetSkeleton: primarySkeleton,
          targetRigName: 'Xbot_Mixamorig_67',
          scene,
        });
        cmuGroups.push(...cmuRes.groups);
        cmuProvenance.push(...cmuRes.provenance);
        warnings.push(...cmuRes.warnings);
        retargetingReport = {
          ...retargetingReport,
          retargetedClipCount: retargetingReport.retargetedClipCount + cmuRes.groups.length,
          rootMotionHandledCount:
            retargetingReport.rootMotionHandledCount +
            cmuRes.provenance.filter((p) => p.rootMotionMode === 'root-motion-stripped').length,
        };
      } catch (cause) {
        const error = cause instanceof Error ? cause : new Error(String(cause));
        warnings.push(`Optional CMU motion clips could not be loaded; keeping the skinned athlete and other animation sources. ${error.message}`);
      }
    }
  }

  // Order priority: CMU Optical Mocap clips take priority for kick/pass/turns/brake/backward/shuffle,
  // Quaternius UAL takes priority for idle/walk/jog/sprint/jockey/jump_land, Xbot native kept as extra clips.
  const allGroups = [...cmuGroups, ...retargetedGroups, ...nativeGroups];
  const allProvenance = [...cmuProvenance, ...retargetedProvenance, ...nativeProvenance];
  for (const ag of allGroups) {
    ag.stop();
  }

  const boneNames: string[] = [];
  for (const skel of instantiated.skeletons) {
    for (const b of skel.bones) {
      boneNames.push(b.name);
    }
  }

  const sourceLabels = [
    '67-Bone Skinned',
    ...(retargetedGroups.length > 0 ? ['UAL CC0'] : []),
    ...(cmuGroups.length > 0 ? ['CMU Mocap'] : []),
  ];
  const fileSources = [
    'midan-player.glb',
    ...(retargetedGroups.length > 0 ? ['UAL (CC0)'] : []),
    ...(cmuGroups.length > 0 ? ['CMU Optical Mocap BVH'] : []),
  ];
  const licenseSources = [
    'Character: MIDAN Mesh + Xbot MIT 67-Bone Skeleton',
    ...(retargetedGroups.length > 0 ? ['Locomotion: CC0 1.0 (Quaternius UAL)'] : []),
    ...(cmuGroups.length > 0 ? ['Football/Turns/Brake: CMU Optical Mocap (Unrestricted)'] : []),
  ];
  const metadata: CharacterAssetMetadata = {
    id: `maydan_skinned_${instanceTag}`,
    name: `MIDAN Faceless Pro Athlete (${sourceLabels.join(' + ')})`,
    sourceType: 'skinned-humanoid',
    fileName: fileSources.join(' + '),
    licenseSummary: licenseSources.join(' · '),
    meshCount: collectedMeshes.filter((m) => m.getTotalVertices() > 0).length,
    skeletonCount: instantiated.skeletons.length,
    boneCount: boneNames.length,
    boneNames,
    animationClipNames: allGroups.map((g) => g.name),
    characterHeightM: norm.normalizedHeightM,
    loadedAt: Date.now(),
    warnings,
    skinning,
    retargeting: retargetingReport,
    clipProvenance: allProvenance,
  };

  return {
    rootNode: wrapperRoot,
    meshes: collectedMeshes,
    skeletons: instantiated.skeletons,
    animationGroups: allGroups,
    metadata,
    dispose: () => {
      for (const m of collectedMeshes) {
        shadowGenerator?.removeShadowCaster(m);
      }
      for (const ag of allGroups) {
        ag.stop();
        ag.dispose();
      }
      instantiated.dispose();
      for (const mat of clonedKitMaterials) {
        mat.dispose(false, false);
      }
      if (!wrapperRoot.isDisposed()) {
        wrapperRoot.dispose();
      }
    },
  };
}

export async function loadGlbCharacterFromFile(
  scene: Scene,
  file: File,
  shadowGenerator?: ShadowGenerator | null
): Promise<LoadedCharacterRig> {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const validation = validateGlbFileHeader(bytes, file.name);
  if (!validation.valid) {
    throw new Error(validation.reason ?? 'Invalid GLB/glTF file.');
  }

  const ext = validation.format === 'gltf' ? '.gltf' : '.glb';
  const result = await ImportMeshAsync(file, scene, {
    pluginExtension: ext,
    name: file.name,
  });

  const glbTag = nextAssetInstanceSeq++;
  const wrapperRoot = new TransformNode(`glb_import_root_${glbTag}`, scene);
  const warnings: string[] = [];

  for (const mesh of result.meshes) {
    if (!mesh.parent) {
      mesh.parent = wrapperRoot;
    }
    mesh.receiveShadows = true;
    mesh.isPickable = false;
    if (shadowGenerator && mesh.getTotalVertices() > 0) {
      shadowGenerator.addShadowCaster(mesh);
    }
  }
  for (const tn of result.transformNodes) {
    if (!tn.parent) {
      tn.parent = wrapperRoot;
    }
  }

  const norm = normalizeCharacterScaleAndGround(wrapperRoot, result.meshes, 1.8);
  if (!norm.hasBounds) {
    warnings.push('No renderable vertex bounds found; kept default transform scale.');
  }

  const skinning = verifyMeshSkinning(result.meshes, result.skeletons);
  if (!skinning.isSkinned) {
    warnings.push('Uploaded file has no GPU bone skinning attributes (matricesIndices/Weights).');
  }

  const boneNames: string[] = [];
  for (const skel of result.skeletons) {
    for (const b of skel.bones) {
      boneNames.push(b.name);
    }
  }

  if (result.skeletons.length === 0) {
    warnings.push('No skeleton found in GLB; mesh loaded as static rig.');
  }

  let finalGroups: AnimationGroup[] = [...result.animationGroups];
  const clipProvenance: ClipProvenanceMetadata[] = [];
  let retargeting: RetargetingReport | undefined;

  for (const ag of finalGroups) {
    ag.stop();
    const rm = analyzeAnimationGroupRootMotion(ag, norm.scaleFactor);
    const mappedState = classifyAnimationClipName(ag.name);
    const isOneShot = mappedState === 'kick' || mappedState === 'pass' || mappedState === 'receive';
    clipProvenance.push({
      clipName: ag.name,
      category: classifyAnimationCategory(mappedState, ag.name),
      originType: 'externally-authored',
      mappedState,
      sourceLabel: `Uploaded (${file.name})`,
      licenseLabel: 'User Provided',
      retargeted: false,
      sourceRig: `${file.name} (${boneNames.length} bones)`,
      targetRig: `${file.name} (${boneNames.length} bones)`,
      durationSec: getGroupDurationSec(ag),
      keyframeCount: rm.keyframeCount,
      loop: !isOneShot,
      rootMotionMode: rm.rootMotionMode,
      horizontalDisplacementStrippedM: rm.horizontalDisplacementStrippedM,
      referenceSpeedMps: getReferenceSpeedForState(mappedState),
      contactEvents: getDefaultContactEventsForClip(ag.name, mappedState),
    });
  }

  // If uploaded character has a skeleton but 0 embedded clips, auto-retarget UAL + CMU clips onto it
  if (finalGroups.length === 0 && result.skeletons[0]) {
    try {
      const ualContainer = await getCachedUalContainer(scene);
      const retargetRes = retargetAnimationLibraryToAvatar({
        targetRootNode: wrapperRoot,
        targetSkeleton: result.skeletons[0],
        targetRigName: file.name,
        targetWorldScale: norm.scaleFactor,
        sourceAnimationGroups: ualContainer.animationGroups,
        sourceTransformNodes: ualContainer.transformNodes,
        sourceRigName: 'Quaternius_UAL_DEF_53',
        sourceLabel: 'Quaternius UAL (Auto-Retargeted)',
        licenseLabel: 'CC0 1.0 Public Domain',
        curatedClips: CURATED_UAL_CLIPS,
      });
      const cmuRes = await loadAndRetargetCmuMocapClips({
        specs: VERIFIED_CMU_MOCAP_CLIPS,
        targetSkeleton: result.skeletons[0],
        targetRigName: file.name,
        scene,
      });
      finalGroups = [...cmuRes.groups, ...retargetRes.retargetedGroups];
      clipProvenance.push(...cmuRes.provenance, ...retargetRes.clipProvenance);
      retargeting = {
        ...retargetRes.report,
        retargetedClipCount: finalGroups.length,
      };
    } catch {
      warnings.push('No skeletal AnimationGroups found inside file, and auto-retargeting failed.');
    }
  }

  for (const ag of finalGroups) {
    ag.stop();
  }

  const metadata: CharacterAssetMetadata = {
    id: `glb_${glbTag}`,
    name: file.name.replace(/\.(glb|gltf)$/i, ''),
    sourceType: 'glb-import',
    fileName: file.name,
    licenseSummary: 'User Imported GLB/glTF',
    meshCount: result.meshes.filter((m) => m.getTotalVertices() > 0).length,
    skeletonCount: result.skeletons.length,
    boneCount: boneNames.length,
    boneNames,
    animationClipNames: finalGroups.map((g) => g.name),
    characterHeightM: norm.normalizedHeightM,
    loadedAt: Date.now(),
    warnings,
    skinning,
    retargeting,
    clipProvenance,
  };

  return {
    rootNode: wrapperRoot,
    meshes: result.meshes,
    skeletons: result.skeletons,
    animationGroups: finalGroups,
    metadata,
    dispose: () => {
      for (const ag of finalGroups) {
        ag.stop();
        ag.dispose();
      }
      for (const m of result.meshes) {
        shadowGenerator?.removeShadowCaster(m);
        if (!m.isDisposed()) m.dispose(false, true);
      }
      for (const tn of result.transformNodes) {
        if (!tn.isDisposed()) tn.dispose();
      }
      for (const skel of result.skeletons) {
        skel.dispose();
      }
      if (!wrapperRoot.isDisposed()) {
        wrapperRoot.dispose();
      }
    },
  };
}
