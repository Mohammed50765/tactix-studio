import { Animation } from '@babylonjs/core/Animations/animation';
import { AnimationGroup } from '@babylonjs/core/Animations/animationGroup';
import { Skeleton } from '@babylonjs/core/Bones/skeleton';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import { CmuMocapClipSpec } from './animationLibrary';
import { bvhEulerChannelsToBabylonQuat, parseBvhText, ParsedBvhClip } from './bvhParser';
import { analyzeAndStripHorizontalRootMotion, buildHumanoidBoneMapping, Vec3Sample } from './retargetingMath';
import { ClipProvenanceMetadata } from './types';

// In-flight promise cache: concurrent actors share the same network request AND BVH parse.
const parsedBvhCache = new Map<string, Promise<ParsedBvhClip>>();

/** Reuses a pending load, and evicts failed loads so the caller can retry later. */
export function getOrCreateCachedPromise<T>(
  cache: Map<string, Promise<T>>,
  key: string,
  load: () => Promise<T>
): Promise<T> {
  const existing = cache.get(key);
  if (existing) return existing;

  const pending = Promise.resolve()
    .then(load)
    .catch((error: unknown) => {
      if (cache.get(key) === pending) cache.delete(key);
      throw error;
    });
  cache.set(key, pending);
  return pending;
}

export function fetchAndParseCmuBvh(url: string): Promise<ParsedBvhClip> {
  return getOrCreateCachedPromise(parsedBvhCache, url, async () => {
    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(`Failed to fetch CMU BVH clip "${url}" (HTTP ${res.status})`);
    }
    const text = await res.text();
    return parseBvhText(text);
  });
}

export interface BvhRetargetResult {
  group: AnimationGroup;
  provenance: ClipProvenanceMetadata;
  mappedBoneCount: number;
}

/**
 * Swaps Left <-> Right prefixes on canonical humanoid bone names for sagittal mirroring.
 */
export function mirrorCanonicalBoneSide(canonical: string): string {
  if (canonical.startsWith('Left')) return `Right${canonical.slice(4)}`;
  if (canonical.startsWith('Right')) return `Left${canonical.slice(5)}`;
  return canonical;
}

/**
 * Mirrors a unit quaternion across the sagittal X-plane (S_x = diag(-1, 1, 1)),
 * preserving pitch (X) while negating yaw (Y) and roll (Z) signs.
 */
export function mirrorQuaternionSagittalX(q: { x: number; y: number; z: number; w: number }): {
  x: number;
  y: number;
  z: number;
  w: number;
} {
  return { x: q.x, y: -q.y, z: -q.z, w: q.w };
}

function shortestArcQuat(from: Vector3, to: Vector3): Quaternion {
  const f = from.clone().normalize();
  const t = to.clone().normalize();
  const dot = Math.max(-1, Math.min(1, Vector3.Dot(f, t)));
  if (dot > 0.9999) return Quaternion.Identity();
  if (dot < -0.9999) return Quaternion.RotationAxis(Vector3.Up(), Math.PI);
  const axis = Vector3.Cross(f, t);
  return new Quaternion(axis.x, axis.y, axis.z, 1 + dot).normalize();
}

function isGltfRightHandedSubtree(node: TransformNode): boolean {
  let cur: TransformNode | null = node.parent as TransformNode | null;
  while (cur) {
    if (cur.name.endsWith('__root__') || cur.name === '__root__') {
      return cur.scaling.z < 0;
    }
    cur = cur.parent as TransformNode | null;
  }
  return false;
}

function getTargetSkeletonRootRot(node: TransformNode): Quaternion {
  const chain: TransformNode[] = [];
  let cur: TransformNode | null = node;
  while (cur && !cur.name.endsWith('__root__') && cur.name !== '__root__') {
    chain.push(cur);
    if (cur.name.includes('Armature')) break;
    cur = cur.parent as TransformNode | null;
  }
  let q = Quaternion.Identity();
  for (let i = chain.length - 1; i >= 0; i--) {
    const n = chain[i]!;
    const lq = n.rotationQuaternion
      ? n.rotationQuaternion.clone()
      : Quaternion.FromEulerVector(n.rotation);
    q = q.multiply(lq);
  }
  return q.normalize();
}

/**
 * Retargets a genuine CMU Optical Motion Capture BVH clip onto any target Babylon humanoid Skeleton
 * (`mixamorig:*` or canonical humanoid bones) via world-space FK + rest-bone direction alignment.
 * Properly handles Babylon glTF `__root__` handedness, CMU's ~20° A-pose leg splay vs Mixamo vertical
 * legs, intermediate BVH joints (`LowerBack`, `Neck1`), vertical pelvis bounce, and L/R mirroring.
 */
export function retargetParsedBvhToSkeleton(params: {
  parsed: ParsedBvhClip;
  spec: CmuMocapClipSpec;
  targetSkeleton: Skeleton;
  targetRigName: string;
  scene: Scene;
  instancePrefix?: string;
}): BvhRetargetResult {
  const { parsed, spec, targetSkeleton, targetRigName, scene, instancePrefix } = params;
  const mirrorLR = Boolean(spec.mirrorLeftRight);

  // Ensure target skeleton TransformNodes are in exact bind/rest pose regardless of prior
  // glTF animation startup or AnimatorAvatar retargeting passes.
  targetSkeleton.returnToRest();

  const targetNodeByName = new Map<string, TransformNode>();
  const targetNodeByCanonical = new Map<string, TransformNode>();
  const targetCanonicalByNode = new Map<TransformNode, string>();
  const targetBoneNames: string[] = [];
  for (const bone of targetSkeleton.bones) {
    const tn = bone._linkedTransformNode;
    const name = tn?.name ?? bone.name;
    targetBoneNames.push(name);
    if (tn) {
      targetNodeByName.set(name, tn);
    }
  }

  const sourceJointNames = parsed.joints.filter((j) => !j.isEndSite).map((j) => j.name);
  const mapping = buildHumanoidBoneMapping(sourceJointNames, targetBoneNames);

  for (const pair of mapping.mappedPairs) {
    const tn = targetNodeByName.get(pair.target);
    if (tn) {
      targetNodeByCanonical.set(pair.canonical, tn);
      targetCanonicalByNode.set(tn, pair.canonical);
    }
  }

  const sampleTargetNode = targetNodeByName.values().next().value as TransformNode | undefined;
  const useRightHandedGltf = sampleTargetNode ? isGltfRightHandedSubtree(sampleTargetNode) : false;

  // Target bone rest directions (in skeleton root space, i.e., under Armature / above __root__)
  const tgtBoneDir = new Map<string, Vector3>();
  for (const [canon, tn] of targetNodeByCanonical.entries()) {
    const rootRot = getTargetSkeletonRootRot(tn);
    const children = tn.getChildren(undefined, true).filter(
      (c): c is TransformNode => c instanceof TransformNode && c.position.length() > 0.01
    );
    if (children.length > 0) {
      const v = children[0]!.position.clone().normalize();
      const qv = rootRot.multiply(new Quaternion(v.x, v.y, v.z, 0)).multiply(Quaternion.Inverse(rootRot));
      tgtBoneDir.set(canon, new Vector3(qv.x, qv.y, qv.z).normalize());
    }
  }

  // Source CMU bone rest directions (from first significant child offset in BVH)
  const srcBoneDir = new Map<number, Vector3>();
  for (let i = 0; i < parsed.joints.length; i++) {
    const child = parsed.joints.find((j) => j.parentIndex === i && Math.hypot(...j.offset) > 0.05);
    if (child) {
      const [ox, oy, oz] = child.offset;
      srcBoneDir.set(
        i,
        new Vector3(useRightHandedGltf ? ox : -ox, oy, oz).normalize()
      );
    }
  }

  // Map source joint index -> canonical pairs (in hierarchy order: parent appears before child)
  const srcIndexByName = new Map<string, number>();
  parsed.joints.forEach((j, idx) => {
    if (!j.isEndSite) srcIndexByName.set(j.name, idx);
  });

  const hipsJointIdx = parsed.joints.findIndex((j) => j.name === 'Hips');
  let invHipsYaw0 = Quaternion.Identity();
  if (hipsJointIdx >= 0 && parsed.frames.length > 0) {
    const hj = parsed.joints[hipsJointIdx]!;
    const q0 = bvhEulerChannelsToBabylonQuat(
      hj.channels,
      parsed.frames[0]!,
      hj.channelOffset,
      !useRightHandedGltf
    );
    const e0 = new Quaternion(q0.x, q0.y, q0.z, q0.w).toEulerAngles();
    invHipsYaw0 = Quaternion.Inverse(Quaternion.RotationYawPitchRoll(e0.y, 0, 0));
  }

  // Precompute per-frame local rotation keys for every mapped target node in parent->child order
  const keysByCanonical = new Map<string, Array<{ frame: number; value: Quaternion }>>();
  for (const pair of mapping.mappedPairs) {
    const effectiveCanonical = mirrorLR ? mirrorCanonicalBoneSide(pair.canonical) : pair.canonical;
    if (targetNodeByCanonical.has(effectiveCanonical)) {
      keysByCanonical.set(effectiveCanonical, []);
    }
  }

  const orderedPairs = mapping.mappedPairs
    .map((pair) => ({
      pair,
      srcIdx: srcIndexByName.get(pair.source) ?? -1,
      effectiveCanonical: mirrorLR ? mirrorCanonicalBoneSide(pair.canonical) : pair.canonical,
    }))
    .filter((item) => item.srcIdx >= 0 && targetNodeByCanonical.has(item.effectiveCanonical))
    .sort((a, b) => a.srcIdx - b.srcIdx);

  // Precompute static rest alignment quaternion per pair
  const alignQuatByCanon = new Map<string, Quaternion>();
  for (const item of orderedPairs) {
    const sDir = srcBoneDir.get(item.srcIdx);
    const tDir = tgtBoneDir.get(item.pair.canonical);
    if (sDir && tDir && item.pair.canonical !== 'Hips') {
      alignQuatByCanon.set(item.effectiveCanonical, shortestArcQuat(tDir, sDir));
    } else {
      alignQuatByCanon.set(item.effectiveCanonical, Quaternion.Identity());
    }
  }

  const frameCount = parsed.frames.length;
  const srcWorldQuats: Quaternion[] = new Array(parsed.joints.length);
  for (let f = 0; f < frameCount; f++) {
    const vals = parsed.frames[f]!;
    for (let ji = 0; ji < parsed.joints.length; ji++) {
      const j = parsed.joints[ji]!;
      let lq = Quaternion.Identity();
      if (j.channels.length > 0) {
        const bq = bvhEulerChannelsToBabylonQuat(
          j.channels,
          vals,
          j.channelOffset,
          !useRightHandedGltf
        );
        lq = new Quaternion(bq.x, bq.y, bq.z, bq.w);
      }
      if (ji === hipsJointIdx) {
        lq = invHipsYaw0.multiply(lq).normalize();
      }
      const pw = j.parentIndex >= 0 ? srcWorldQuats[j.parentIndex]! : Quaternion.Identity();
      srcWorldQuats[ji] = pw.multiply(lq).normalize();
    }

    const appliedRootWorld = new Map<string, Quaternion>();
    for (const item of orderedPairs) {
      const tn = targetNodeByCanonical.get(item.effectiveCanonical);
      if (!tn) continue;
      const qAlign = alignQuatByCanon.get(item.effectiveCanonical) ?? Quaternion.Identity();
      let desiredRoot = srcWorldQuats[item.srcIdx]!.multiply(qAlign).normalize();
      if (mirrorLR) {
        const m = mirrorQuaternionSagittalX(desiredRoot);
        desiredRoot = new Quaternion(m.x, m.y, m.z, m.w);
      }
      appliedRootWorld.set(item.effectiveCanonical, desiredRoot);

      // Walk up target hierarchy to find nearest mapped ancestor (or unmapped root/Armature orientation)
      let parentRootQuat = Quaternion.Identity();
      const unmappedChain: TransformNode[] = [];
      let cur = tn.parent as TransformNode | null;
      while (cur && !cur.name.endsWith('__root__') && cur.name !== '__root__') {
        const pCanon = targetCanonicalByNode.get(cur);
        if (pCanon && appliedRootWorld.has(pCanon)) {
          parentRootQuat = appliedRootWorld.get(pCanon)!;
          break;
        }
        unmappedChain.push(cur);
        if (cur.name.includes('Armature')) break;
        cur = cur.parent as TransformNode | null;
      }
      for (let i = unmappedChain.length - 1; i >= 0; i--) {
        const u = unmappedChain[i]!;
        const uq = u.rotationQuaternion
          ? u.rotationQuaternion.clone()
          : Quaternion.FromEulerVector(u.rotation);
        parentRootQuat = parentRootQuat.multiply(uq).normalize();
      }

      const localQuat = Quaternion.Inverse(parentRootQuat).multiply(desiredRoot).normalize();
      keysByCanonical.get(item.effectiveCanonical)?.push({ frame: f, value: localQuat });
    }
  }

  const groupName = instancePrefix ? `${instancePrefix}_${spec.clipName}` : spec.clipName;
  const group = new AnimationGroup(groupName, scene);
  const fps = Math.max(1, parsed.fps);

  let rootHorizontalTravelM = 0;

  for (const item of orderedPairs) {
    const srcJoint = parsed.joints[item.srcIdx]!;
    const targetNode = targetNodeByCanonical.get(item.effectiveCanonical);
    const rotKeys = keysByCanonical.get(item.effectiveCanonical);
    if (!srcJoint || !targetNode || !rotKeys || rotKeys.length === 0) continue;

    if (spec.loop && rotKeys.length >= 8) {
      const startQuat = rotKeys[0]!.value;
      const seamFrames = 3;
      const lastIdx = rotKeys.length - 1;
      for (let k = 0; k < seamFrames; k++) {
        const idx = lastIdx - (seamFrames - 1 - k);
        const alpha = (k + 1) / seamFrames;
        const curr = rotKeys[idx]!.value;
        // Hemisphere-aligned shortest-arc slerp so loop wrap never spins 360°
        const target = Quaternion.Dot(curr, startQuat) < 0 ? startQuat.scale(-1) : startQuat;
        rotKeys[idx]!.value = Quaternion.Slerp(curr, target, alpha).normalize();
      }
    }
    const rotAnim = new Animation(
      `${groupName}_${item.effectiveCanonical}_rot`,
      'rotationQuaternion',
      fps,
      Animation.ANIMATIONTYPE_QUATERNION,
      spec.loop ? Animation.ANIMATIONLOOPMODE_CYCLE : Animation.ANIMATIONLOOPMODE_CONSTANT
    );
    rotAnim.setKeys(rotKeys);
    group.addTargetedAnimation(rotAnim, targetNode);

    // For Hips: analyze horizontal root travel and preserve only subtle vertical pelvis bounce in target local units
    if (item.pair.canonical === 'Hips' && srcJoint.channels.includes('Xposition')) {
      const xIdx = srcJoint.channels.indexOf('Xposition');
      const yIdx = srcJoint.channels.indexOf('Yposition');
      const zIdx = srcJoint.channels.indexOf('Zposition');
      // CMU DAZ units are roughly inches/decimeters (~16-18 units = ~0.95m hips height -> ~0.056 m/unit)
      const cmuUnitToMeters = 0.056;
      const rawSamples: Vec3Sample[] = parsed.frames.map((vals, f) => ({
        frame: f,
        x: vals[srcJoint.channelOffset + xIdx] ?? 0,
        y: vals[srcJoint.channelOffset + yIdx] ?? 0,
        z: vals[srcJoint.channelOffset + zIdx] ?? 0,
      }));
      const rm = analyzeAndStripHorizontalRootMotion(rawSamples, cmuUnitToMeters, 0.16);
      rootHorizontalTravelM = rm.horizontalDisplacementM;

      // Map vertical delta (in meters) onto target hips local space using parent world scale
      let parentScaleY = 1;
      if (targetNode.parent) {
        targetNode.parent.computeWorldMatrix(true);
        const s = new Vector3(1, 1, 1);
        targetNode.parent.getWorldMatrix().decompose(s);
        if (Math.abs(s.y) > 0.0001) parentScaleY = Math.abs(s.y);
      }
      const restPos = targetNode.position.clone();
      const baseSrcY = rawSamples[0]?.y ?? 0;
      const posKeys = rawSamples.map((sample) => {
        const deltaMeters = (sample.y - baseSrcY) * cmuUnitToMeters;
        // Clamp vertical excursion tightly to [-0.12m, +0.14m] so BVH dip never stacks with Foot-IK drop
        const clampedDeltaM = Math.max(-0.12, Math.min(0.14, deltaMeters));
        return {
          frame: sample.frame,
          // Root-lock horizontal X/Z strictly at (0, 0) relative to anchor so one-shot clips never drift/snap
          value: new Vector3(0, restPos.y + clampedDeltaM / parentScaleY, 0),
        };
      });
      if (spec.loop && posKeys.length >= 8) {
        const startPos = posKeys[0]!.value;
        const seamFrames = 3;
        const lastIdx = posKeys.length - 1;
        for (let k = 0; k < seamFrames; k++) {
          const idx = lastIdx - (seamFrames - 1 - k);
          const alpha = (k + 1) / seamFrames;
          posKeys[idx]!.value = Vector3.Lerp(posKeys[idx]!.value, startPos, alpha);
        }
      }

      const posAnim = new Animation(
        `${groupName}_Hips_pos`,
        'position',
        fps,
        Animation.ANIMATIONTYPE_VECTOR3,
        spec.loop ? Animation.ANIMATIONLOOPMODE_CYCLE : Animation.ANIMATIONLOOPMODE_CONSTANT
      );
      posAnim.setKeys(posKeys);
      group.addTargetedAnimation(posAnim, targetNode);
    }
  }

  group.normalize(0, Math.max(1, parsed.frameCount - 1));
  group.stop();

  const provenance: ClipProvenanceMetadata = {
    clipName: spec.clipName,
    category: spec.category,
    originType: 'optical-mocap',
    mappedState: spec.mappedState,
    sourceLabel: spec.sourceLabel,
    licenseLabel: spec.licenseLabel,
    retargeted: true,
    sourceRig: `CMU_DAZ_BVH (${sourceJointNames.length} joints)`,
    targetRig: targetRigName,
    durationSec: Number(parsed.durationSec.toFixed(2)),
    keyframeCount: parsed.frameCount,
    loop: spec.loop,
    rootMotionMode: rootHorizontalTravelM > 0.16 ? 'root-motion-stripped' : 'in-place',
    horizontalDisplacementStrippedM: Number(rootHorizontalTravelM.toFixed(2)),
    referenceSpeedMps: spec.referenceSpeedMps,
    contactEvents: spec.contactEvents,
  };

  return {
    group,
    provenance,
    mappedBoneCount: mapping.mappedPairs.length,
  };
}

export async function loadAndRetargetCmuMocapClips(params: {
  specs: CmuMocapClipSpec[];
  targetSkeleton: Skeleton;
  targetRigName: string;
  scene: Scene;
  instancePrefix?: string;
}): Promise<{
  groups: AnimationGroup[];
  provenance: ClipProvenanceMetadata[];
  warnings: string[];
}> {
  const groups: AnimationGroup[] = [];
  const provenance: ClipProvenanceMetadata[] = [];
  const warnings: string[] = [];

  // Fetch and parse all distinct source BVHs concurrently. The promise cache also
  // deduplicates mirrored clips and simultaneous actor loads that share a source URL.
  const parsedResults = await Promise.all(
    params.specs.map(async (spec) => {
      try {
        return { spec, parsed: await fetchAndParseCmuBvh(spec.url), error: null as Error | null };
      } catch (cause) {
        return {
          spec,
          parsed: null,
          error: cause instanceof Error ? cause : new Error(String(cause)),
        };
      }
    })
  );

  // Retarget sequentially because each pass temporarily restores and evaluates the same
  // target skeleton. Parallel retargeting would race over shared TransformNode rest poses.
  for (const result of parsedResults) {
    if (!result.parsed) {
      warnings.push(
        `CMU mocap clip "${result.spec.clipName}" failed to load: ${result.error?.message ?? 'Unknown BVH load error'}`
      );
      continue;
    }

    try {
      const res = retargetParsedBvhToSkeleton({
        parsed: result.parsed,
        spec: result.spec,
        targetSkeleton: params.targetSkeleton,
        targetRigName: params.targetRigName,
        scene: params.scene,
        instancePrefix: params.instancePrefix,
      });
      groups.push(res.group);
      provenance.push(res.provenance);
    } catch (cause) {
      const error = cause instanceof Error ? cause : new Error(String(cause));
      warnings.push(`CMU mocap clip "${result.spec.clipName}" failed to retarget: ${error.message}`);
    }
  }

  return { groups, provenance, warnings };
}
