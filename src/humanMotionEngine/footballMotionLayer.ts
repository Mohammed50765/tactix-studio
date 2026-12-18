import { Quaternion } from '@babylonjs/core/Maths/math.vector';
import { Skeleton } from '@babylonjs/core/Bones/skeleton';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { canonicalizeHumanoidBoneName } from './retargetingMath';
import { computeFootballMotionPose, FootballMotionInput, FootballPoseEuler } from './footballMotionMath';

/**
 * Reversible additive pose layer. The clean animation pose is restored before every Babylon
 * animation evaluation, then a football-context pose is applied after animation and before IK.
 * This makes the layer deterministic across live preview, timeline seeks and offline export.
 */
export class FootballMotionLayer {
  private readonly nodesByCanonicalBone = new Map<string, TransformNode>();
  private readonly appliedBasePose = new Map<TransformNode, Quaternion>();
  private readonly offsetQuaternion = new Quaternion();
  private readonly composedQuaternion = new Quaternion();
  private readonly DEG_TO_RAD = Math.PI / 180;

  public bindSkeleton(skeleton: Skeleton | null): void {
    this.restore();
    this.nodesByCanonicalBone.clear();
    if (!skeleton) return;

    for (const bone of skeleton.bones) {
      const node = bone._linkedTransformNode;
      if (!node || node.isDisposed()) continue;
      const canonical =
        canonicalizeHumanoidBoneName(node.name) ??
        canonicalizeHumanoidBoneName(bone.name);
      if (canonical && !this.nodesByCanonicalBone.has(canonical)) {
        this.nodesByCanonicalBone.set(canonical, node);
      }
    }
  }

  public restore(): void {
    for (const [node, base] of this.appliedBasePose) {
      if (node.isDisposed()) continue;
      if (!node.rotationQuaternion) node.rotationQuaternion = base.clone();
      else node.rotationQuaternion.copyFrom(base);
      node.computeWorldMatrix(true);
    }
    this.appliedBasePose.clear();
  }

  public apply(input: FootballMotionInput): void {
    const offsets = computeFootballMotionPose(input);
    for (const [canonical, euler] of Object.entries(offsets) as Array<[string, FootballPoseEuler | undefined]>) {
      if (!euler) continue;
      const node = this.nodesByCanonicalBone.get(canonical);
      if (!node || node.isDisposed()) continue;
      if (!node.rotationQuaternion) {
        node.rotationQuaternion = Quaternion.FromEulerVector(node.rotation);
      }

      let baseline = this.appliedBasePose.get(node);
      if (!baseline) {
        baseline = new Quaternion();
        this.appliedBasePose.set(node, baseline);
      }
      baseline.copyFrom(node.rotationQuaternion);

      Quaternion.RotationYawPitchRollToRef(
        euler.yawDeg * this.DEG_TO_RAD,
        euler.pitchDeg * this.DEG_TO_RAD,
        euler.rollDeg * this.DEG_TO_RAD,
        this.offsetQuaternion
      );
      node.rotationQuaternion.multiplyToRef(this.offsetQuaternion, this.composedQuaternion);
      node.rotationQuaternion.copyFrom(this.composedQuaternion);
      node.computeWorldMatrix(true);
    }
  }

  public getMappedBoneCount(): number {
    return this.nodesByCanonicalBone.size;
  }
}
