import { AnimationGroup } from '@babylonjs/core/Animations/animationGroup';
import { AnimatorAvatar } from '@babylonjs/core/Animations/animatorAvatar';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Skeleton } from '@babylonjs/core/Bones/skeleton';
import { getDefaultContactEventsForClip } from './animationLibrary';
import {
  classifyAnimationCategory,
  classifyAnimationClipName,
  getReferenceSpeedForState,
} from './assetValidation';
import {
  analyzeAndStripHorizontalRootMotion,
  buildHumanoidBoneMapping,
  Vec3Sample,
} from './retargetingMath';
import { ClipProvenanceMetadata, RetargetingReport } from './types';

/**
 * Cross-rig animation libraries often export constant per-bone scale channels.
 * Those values belong to the SOURCE rig's rest proportions; applying them to a
 * different target skeleton can squash/stretch limbs even when the source keys
 * never animate their scale. Keep the target rig's authored rest scales instead.
 *
 * Only skeleton bone targets are filtered. The character wrapper/root scale remains
 * untouched so world-size normalization continues to work.
 */
export function stripRetargetedSkeletonScaleTracks(
  group: AnimationGroup,
  targetSkeleton: Skeleton
): number {
  const skeletonTargets = new Set<unknown>();
  for (const bone of targetSkeleton.bones) {
    skeletonTargets.add(bone);
    if (bone._linkedTransformNode) skeletonTargets.add(bone._linkedTransformNode);
  }

  let removed = 0;
  for (let i = group.targetedAnimations.length - 1; i >= 0; i--) {
    const targeted = group.targetedAnimations[i];
    if (
      targeted?.animation.targetProperty === 'scaling' &&
      skeletonTargets.has(targeted.target)
    ) {
      group.targetedAnimations.splice(i, 1);
      removed++;
    }
  }
  return removed;
}

export interface CuratedClipSpec {
  sourceClipName: string;
  targetClipName: string;
  mappedStateOverride?: ClipProvenanceMetadata['mappedState'];
  referenceSpeedOverride?: number;
}

export interface RetargetLibraryResult {
  retargetedGroups: AnimationGroup[];
  clipProvenance: ClipProvenanceMetadata[];
  report: RetargetingReport;
}

export function analyzeAnimationGroupRootMotion(
  group: AnimationGroup,
  worldScaleFactor: number
): {
  rootMotionMode: 'in-place' | 'root-motion-stripped';
  horizontalDisplacementStrippedM: number;
  keyframeCount: number;
} {
  let maxKeyCount = 0;
  let strippedDistanceM = 0;
  let wasStripped = false;

  for (const ta of group.targetedAnimations) {
    const keys = ta.animation.getKeys();
    if (keys.length > maxKeyCount) maxKeyCount = keys.length;

    if (ta.animation.targetProperty === 'position') {
      const targetName = String(ta.target?.name ?? '').toLowerCase();
      if (targetName.includes('hips') || targetName.includes('pelvis') || targetName === 'root') {
        let effectiveScale = worldScaleFactor;
        const targetNode =
          ta.target instanceof TransformNode
            ? ta.target
            : (ta.target?._linkedTransformNode as TransformNode | undefined);
        if (targetNode?.parent) {
          targetNode.parent.computeWorldMatrix(true);
          const parentScale = new Vector3(1, 1, 1);
          targetNode.parent.getWorldMatrix().decompose(parentScale);
          if (Math.abs(parentScale.y) > 0.0001) {
            effectiveScale = Math.abs(parentScale.y);
          }
        }

        const samples: Vec3Sample[] = keys.map((k) => {
          const v = k.value as Vector3;
          return { frame: k.frame, x: v.x, y: v.y, z: v.z };
        });
        const analysis = analyzeAndStripHorizontalRootMotion(samples, effectiveScale, 0.16);
        if (analysis.hasHorizontalRootMotion) {
          wasStripped = true;
          strippedDistanceM = Math.max(strippedDistanceM, analysis.horizontalDisplacementM);
          for (let i = 0; i < keys.length; i++) {
            const keyItem = keys[i];
            const adj = analysis.adjustedKeys[i];
            if (adj && keyItem?.value) {
              (keyItem.value as Vector3).set(adj.x, adj.y, adj.z);
            }
          }
        }
      }
    }
  }

  return {
    rootMotionMode: wasStripped ? 'root-motion-stripped' : 'in-place',
    horizontalDisplacementStrippedM: strippedDistanceM,
    keyframeCount: maxKeyCount,
  };
}

/**
 * Retargets external glTF/GLB AnimationGroups onto a target rigged humanoid Avatar
 * using Babylon.js's official `AnimatorAvatar.retargetAnimationGroup`.
 */
export function retargetAnimationLibraryToAvatar(params: {
  targetRootNode: TransformNode;
  targetSkeleton: Skeleton;
  targetRigName: string;
  targetWorldScale: number;
  sourceAnimationGroups: AnimationGroup[];
  sourceTransformNodes: TransformNode[];
  sourceRigName: string;
  sourceLabel: string;
  licenseLabel: string;
  curatedClips?: CuratedClipSpec[];
}): RetargetLibraryResult {
  const {
    targetRootNode,
    targetSkeleton,
    targetRigName,
    targetWorldScale,
    sourceAnimationGroups,
    sourceTransformNodes,
    sourceRigName,
    sourceLabel,
    licenseLabel,
    curatedClips,
  } = params;

  const targetBoneNames = targetSkeleton.bones.map(
    (b) => b._linkedTransformNode?.name ?? b.name
  );
  const sourceNodeNames = Array.from(new Set(sourceTransformNodes.map((tn) => tn.name)));
  const mapping = buildHumanoidBoneMapping(sourceNodeNames, targetBoneNames);

  // Detect source hips & ground-reference foot names dynamically via canonical mapping
  const sourceRootNodeName =
    mapping.mappedPairs.find((p) => p.canonical === 'Hips')?.source ?? 'DEF-hips';
  const sourceFootNodeName =
    mapping.mappedPairs.find((p) => p.canonical === 'LeftFoot')?.source ?? 'DEF-foot.L';

  targetSkeleton.returnToRest();

  // Wrap target rig cleanly without taking ownership of disposal (_disposeResources = false)
  const avatar = new AnimatorAvatar(targetRigName, targetRootNode, false, false);
  avatar.showWarnings = false;

  const specs: CuratedClipSpec[] =
    curatedClips && curatedClips.length > 0
      ? curatedClips
      : sourceAnimationGroups.map((g) => ({
          sourceClipName: g.name,
          targetClipName: g.name,
        }));

  const retargetedGroups: AnimationGroup[] = [];
  const clipProvenance: ClipProvenanceMetadata[] = [];
  const warnings: string[] = [];
  let totalTrackCount = 0;
  let unmappedTracksCount = 0;
  let rootMotionHandledCount = 0;

  for (const spec of specs) {
    const srcGroup = sourceAnimationGroups.find((g) => g.name === spec.sourceClipName);
    if (!srcGroup) {
      warnings.push(`Source clip "${spec.sourceClipName}" not found in ${sourceRigName}.`);
      continue;
    }

    const beforeTracks = srcGroup.targetedAnimations.length;
    totalTrackCount += beforeTracks;

    // Ensure source group stays stopped & clean before retargeting
    srcGroup.stop();

    const retargeted = avatar.retargetAnimationGroup(srcGroup, {
      animationGroupName: spec.targetClipName,
      mapNodeNames: mapping.map,
      retargetAnimationKeys: true,
      checkHierarchy: false,
      fixAnimations: true,
      fixRootPosition: true,
      fixGroundReference: true,
      fixGroundReferenceDynamicRefNode: true,
      rootNodeName: sourceRootNodeName,
      groundReferenceNodeName: sourceFootNodeName,
      groundReferenceVerticalAxis: 'Y',
    });

    // Count genuine retargeting omissions before intentionally removing source-rig scale keys.
    const afterRetargetTracks = retargeted.targetedAnimations.length;
    if (beforeTracks > afterRetargetTracks) {
      unmappedTracksCount += beforeTracks - afterRetargetTracks;
    }
    // Source-rig scale keys must never overwrite the target athlete's rest proportions.
    stripRetargetedSkeletonScaleTracks(retargeted, targetSkeleton);
    retargeted.stop();

    // Also inspect source group's non-mapped `root` node horizontal displacement for provenance honesty
    let sourceRootTravelM = 0;
    for (const ta of srcGroup.targetedAnimations) {
      if (
        ta.animation.targetProperty === 'position' &&
        String(ta.target?.name ?? '').toLowerCase() === 'root'
      ) {
        const samples: Vec3Sample[] = ta.animation.getKeys().map((k) => {
          const v = k.value as Vector3;
          return { frame: k.frame, x: v.x, y: v.y, z: v.z };
        });
        const rootCheck = analyzeAndStripHorizontalRootMotion(samples, 1, 0.16);
        if (rootCheck.hasHorizontalRootMotion) {
          sourceRootTravelM = Math.max(sourceRootTravelM, rootCheck.horizontalDisplacementM);
        }
      }
    }

    const rmInfo = analyzeAnimationGroupRootMotion(retargeted, targetWorldScale);
    const totalStrippedM = Math.max(rmInfo.horizontalDisplacementStrippedM, sourceRootTravelM);
    const finalRmMode: ClipProvenanceMetadata['rootMotionMode'] =
      totalStrippedM > 0.16 ? 'root-motion-stripped' : rmInfo.rootMotionMode;
    if (finalRmMode === 'root-motion-stripped') {
      rootMotionHandledCount += 1;
    }

    const mappedState =
      spec.mappedStateOverride ?? classifyAnimationClipName(spec.sourceClipName);
    const referenceSpeedMps =
      spec.referenceSpeedOverride ?? getReferenceSpeedForState(mappedState);
    const fps = retargeted.targetedAnimations[0]?.animation.framePerSecond || 30;
    const durationSec = Number((Math.max(0.01, retargeted.to - retargeted.from) / fps).toFixed(2));
    const isOneShot =
      mappedState === 'kick' ||
      mappedState === 'pass' ||
      mappedState === 'receive' ||
      mappedState === 'jump_land' ||
      /jump|roll/i.test(spec.targetClipName);

    retargetedGroups.push(retargeted);
    clipProvenance.push({
      clipName: retargeted.name,
      category: classifyAnimationCategory(mappedState, retargeted.name),
      originType: 'externally-authored',
      mappedState,
      sourceLabel,
      licenseLabel,
      retargeted: true,
      sourceRig: sourceRigName,
      targetRig: targetRigName,
      durationSec,
      keyframeCount: rmInfo.keyframeCount,
      loop: !isOneShot,
      rootMotionMode: finalRmMode,
      horizontalDisplacementStrippedM: Number(totalStrippedM.toFixed(2)),
      referenceSpeedMps,
      contactEvents: getDefaultContactEventsForClip(retargeted.name, mappedState),
    });
  }

  targetSkeleton.returnToRest();

  const status: RetargetingReport['status'] =
    retargetedGroups.length === 0
      ? 'failed'
      : unmappedTracksCount > 0 || warnings.length > 0
        ? 'partial'
        : 'success';

  return {
    retargetedGroups,
    clipProvenance,
    report: {
      status,
      method: 'Babylon.js AnimatorAvatar.retargetAnimationGroup',
      sourceRigName,
      sourceBoneCount: sourceNodeNames.length,
      targetRigName,
      targetBoneCount: targetBoneNames.length,
      mappedBoneCount: mapping.mappedPairs.length,
      retargetedClipCount: retargetedGroups.length,
      totalTrackCount,
      unmappedTracksCount,
      rootMotionHandledCount,
      groundCalibrationOffsetM: Number(targetRootNode.position.y.toFixed(3)),
      warnings,
    },
  };
}
