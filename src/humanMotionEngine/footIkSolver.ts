import { Skeleton } from '@babylonjs/core/Bones/skeleton';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import {
  computeFootPlantYawCorrectionDeg,
  computePelvisDropOffset,
  createInitialFootLockState,
  FootLockState,
  FootLockStepResult,
  TwoBoneLegIKResult,
  solveTwoBoneLegIK,
  updateFootContactLockState,
  isAirborneHeaderPhase,
} from './footIkMath';
import { canonicalizeHumanoidBoneName } from './retargetingMath';
import { DEFAULT_MAX_SIMULATION_DELTA_SEC, sanitizeSimulationDeltaSeconds } from './simulationTime';
import { FootIKDiagnostics } from './types';

interface LegChainNodes {
  hip: TransformNode;
  knee: TransformNode;
  ankle: TransformNode;
  toe: TransformNode | null;
}

export type GroundHeightSampler = (x: number, z: number) => number;

/**
 * Runtime post-animation Two-Bone Foot IK & biomechanical posture solver.
 * Executes strictly AFTER Babylon skeletal animation evaluation (`scene.onBeforeRenderObservable`),
 * solving Left and Right Hip->Knee->Ankle chains independently with stance-foot locking and
 * zero per-frame scratch allocations.
 */
export class RuntimeFootIKSolver {
  private enabled = true;
  private hipsNode: TransformNode | null = null;
  private spineNode: TransformNode | null = null;
  private neckNode: TransformNode | null = null;
  private headNode: TransformNode | null = null;
  private leftLeg: LegChainNodes | null = null;
  private rightLeg: LegChainNodes | null = null;
  private soleOffsetM = 0.088;
  private groundSampler: GroundHeightSampler = () => 0;

  private leftLock: FootLockState = createInitialFootLockState();
  private rightLock: FootLockState = createInitialFootLockState();
  private readonly leftFootStepScratch: FootLockStepResult = {
    next: createInitialFootLockState(),
    blendedTargetAnkle: { x: 0, y: 0, z: 0 },
    ankleHeightAboveGroundM: 0,
    groundBlend: 0,
  };
  private readonly rightFootStepScratch: FootLockStepResult = {
    next: createInitialFootLockState(),
    blendedTargetAnkle: { x: 0, y: 0, z: 0 },
    ankleHeightAboveGroundM: 0,
    groundBlend: 0,
  };
  private readonly leftLegSolveScratch: TwoBoneLegIKResult = {
    solvedKneePos: { x: 0, y: 0, z: 0 },
    solvedAnklePos: { x: 0, y: 0, z: 0 },
    upperLength: 0,
    lowerLength: 0,
    targetDistance: 0,
    kneeAngleDeg: 0,
    reachable: false,
  };
  private readonly rightLegSolveScratch: TwoBoneLegIKResult = {
    solvedKneePos: { x: 0, y: 0, z: 0 },
    solvedAnklePos: { x: 0, y: 0, z: 0 },
    upperLength: 0,
    lowerLength: 0,
    targetDistance: 0,
    kneeAngleDeg: 0,
    reachable: false,
  };
  private smoothedPelvisOffsetM = 0;

  // Pre-IK baseline pose snapshot so spine/pelvis/head/leg corrections NEVER accumulate across frames or pause
  private hasCapturedPreIkPose = false;
  private preIkHipsPosY = 0;
  private preIkSpineHadQuat = false;
  private preIkNeckHadQuat = false;
  private preIkHeadHadQuat = false;
  private readonly preIkSpineQuat = new Quaternion();
  private readonly preIkNeckQuat = new Quaternion();
  private readonly preIkHeadQuat = new Quaternion();
  private readonly preIkLeftHipQuat = new Quaternion();
  private readonly preIkLeftKneeQuat = new Quaternion();
  private readonly preIkLeftAnkleQuat = new Quaternion();
  private readonly preIkRightHipQuat = new Quaternion();
  private readonly preIkRightKneeQuat = new Quaternion();
  private readonly preIkRightAnkleQuat = new Quaternion();
  private readonly tmpToeTarget = { x: 0, y: 0, z: 0 };

  // Pre-allocated scratch buffers (zero GC pressure on Android)
  private readonly tmpVecA = new Vector3();
  private readonly tmpVecB = new Vector3();
  private readonly tmpQuatA = new Quaternion();
  private readonly tmpQuatB = new Quaternion();
  private readonly tmpQuatC = new Quaternion();
  private readonly tmpIdentityQuat = Quaternion.Identity();
  private readonly tmpScale = new Vector3();
  private readonly tmpPos = new Vector3();
  private readonly tmpParentRot = new Quaternion();
  private readonly tmpMat = new Matrix();
  private readonly tmpLHipVec = new Vector3();
  private readonly tmpLKneeVec = new Vector3();
  private readonly tmpLAnkleVec = new Vector3();
  private readonly tmpToePos = new Vector3();
  private readonly tmpChildWorldPos = new Vector3();
  private readonly tmpRHipVec = new Vector3();
  private readonly tmpRKneeVec = new Vector3();
  private readonly tmpRAnkleVec = new Vector3();
  private readonly tmpForwardPole = { x: 0, y: 0.08, z: 1 };
  private readonly tmpLeftTarget = { x: 0, y: 0, z: 0 };
  private readonly tmpRightTarget = { x: 0, y: 0, z: 0 };
  private readonly tmpCushionTarget = { x: 0, y: 0, z: 0 };
  private readonly tmpStepoverTarget = { x: 0, y: 0, z: 0 };

  private diagnostics: FootIKDiagnostics = {
    enabled: true,
    solverStatus: 'no-leg-chains',
    leftFootContact: false,
    rightFootContact: false,
    leftFootLocked: false,
    rightFootLocked: false,
    leftFootHeightM: 0,
    rightFootHeightM: 0,
    pelvisOffsetM: 0,
    groundHeightM: 0,
    solverIterations: 0,
    solverErrorCount: 0,
    lastError: null,
  };

  private hasValidChains(): boolean {
    return Boolean(this.leftLeg && this.rightLeg && this.hipsNode);
  }

  private ensureNodeQuaternion(node: TransformNode): Quaternion {
    if (!node.rotationQuaternion) {
      node.rotationQuaternion = Quaternion.FromEulerVector(node.rotation);
    }
    return node.rotationQuaternion;
  }

  private readWorldYawDeg(node: TransformNode): number {
    node.computeWorldMatrix(true);
    node.getWorldMatrix().decompose(this.tmpScale, this.tmpQuatA, this.tmpPos);
    const q = this.tmpQuatA;
    const sinYaw = 2 * (q.w * q.y + q.x * q.z);
    const cosYaw = 1 - 2 * (q.y * q.y + q.x * q.x);
    const yaw = (Math.atan2(sinYaw, cosYaw) * 180) / Math.PI;
    return Number.isFinite(yaw) ? yaw : 0;
  }

  /** Keeps a stance boot's world yaw fixed while the pelvis and upper body rotate above it. */
  private applyLockedFootYaw(node: TransformNode, lock: FootLockState): void {
    if (!lock.locked || lock.lockWeight <= 0.05 || !node.parent || node.isDisposed()) return;
    const currentWorldYaw = this.readWorldYawDeg(node);
    const correctionDeg = computeFootPlantYawCorrectionDeg(
      currentWorldYaw,
      lock.lockYawDeg,
      lock.lockWeight
    );
    if (!Number.isFinite(correctionDeg) || Math.abs(correctionDeg) < 0.05) return;

    node.computeWorldMatrix(true);
    node.getWorldMatrix().decompose(this.tmpScale, this.tmpQuatA, this.tmpPos);
    Quaternion.RotationYawPitchRollToRef(
      (correctionDeg * Math.PI) / 180,
      0,
      0,
      this.tmpQuatB
    );
    // Apply the correction in world Y, then convert the result back through the parent rotation.
    this.tmpQuatB.multiplyToRef(this.tmpQuatA, this.tmpQuatC);

    const parent = node.parent;
    parent.computeWorldMatrix(true);
    parent.getWorldMatrix().decompose(this.tmpScale, this.tmpParentRot, this.tmpPos);
    this.tmpParentRot.invertInPlace();
    this.tmpParentRot.multiplyToRef(this.tmpQuatC, this.tmpQuatB);
    this.ensureNodeQuaternion(node).copyFrom(this.tmpQuatB.normalize());
    node.computeWorldMatrix(true);
  }

  /**
   * Captures the clean post-animation (pre-IK) bone transforms once per animated frame
   * so all IK/pelvis/spine modifications are computed relative to a stable baseline.
   */
  private capturePreIKPose(): void {
    if (!this.leftLeg || !this.rightLeg || !this.hipsNode) return;
    this.preIkHipsPosY = this.hipsNode.position.y;
    if (this.spineNode) {
      this.preIkSpineQuat.copyFrom(this.ensureNodeQuaternion(this.spineNode));
      this.preIkSpineHadQuat = true;
    } else {
      this.preIkSpineHadQuat = false;
    }
    if (this.neckNode) {
      this.preIkNeckQuat.copyFrom(this.ensureNodeQuaternion(this.neckNode));
      this.preIkNeckHadQuat = true;
    } else {
      this.preIkNeckHadQuat = false;
    }
    if (this.headNode) {
      this.preIkHeadQuat.copyFrom(this.ensureNodeQuaternion(this.headNode));
      this.preIkHeadHadQuat = true;
    } else {
      this.preIkHeadHadQuat = false;
    }
    this.preIkLeftHipQuat.copyFrom(this.ensureNodeQuaternion(this.leftLeg.hip));
    this.preIkLeftKneeQuat.copyFrom(this.ensureNodeQuaternion(this.leftLeg.knee));
    this.preIkLeftAnkleQuat.copyFrom(this.ensureNodeQuaternion(this.leftLeg.ankle));
    this.preIkRightHipQuat.copyFrom(this.ensureNodeQuaternion(this.rightLeg.hip));
    this.preIkRightKneeQuat.copyFrom(this.ensureNodeQuaternion(this.rightLeg.knee));
    this.preIkRightAnkleQuat.copyFrom(this.ensureNodeQuaternion(this.rightLeg.ankle));
    this.hasCapturedPreIkPose = true;
  }

  /**
   * Clears the cached pre-IK baseline snapshot so the next solve captures freshly evaluated
   * animation transforms (e.g., after a paused timeline seek, clip switch, or rig sync).
   */
  public invalidatePreIKPose(): void {
    this.hasCapturedPreIkPose = false;
  }

  /**
   * Applies the captured pre-IK baseline transforms back onto hips, spine, neck, head, and leg bones.
   * When `clearSnapshot` is true (default), marks the solver ready to capture the next animated frame.
   */
  public restorePreIKPose(skeleton?: Skeleton | null, clearSnapshot = true): void {
    if (!this.hasCapturedPreIkPose) return;

    if (this.hipsNode && !this.hipsNode.isDisposed()) {
      this.hipsNode.position.y = this.preIkHipsPosY;
      this.hipsNode.computeWorldMatrix(true);
    }
    if (this.spineNode && !this.spineNode.isDisposed() && this.preIkSpineHadQuat) {
      this.ensureNodeQuaternion(this.spineNode).copyFrom(this.preIkSpineQuat);
      this.spineNode.computeWorldMatrix(true);
    }
    if (this.neckNode && !this.neckNode.isDisposed() && this.preIkNeckHadQuat) {
      this.ensureNodeQuaternion(this.neckNode).copyFrom(this.preIkNeckQuat);
      this.neckNode.computeWorldMatrix(true);
    }
    if (this.headNode && !this.headNode.isDisposed() && this.preIkHeadHadQuat) {
      this.ensureNodeQuaternion(this.headNode).copyFrom(this.preIkHeadQuat);
      this.headNode.computeWorldMatrix(true);
    }
    if (this.leftLeg && !this.leftLeg.hip.isDisposed() && !this.leftLeg.knee.isDisposed()) {
      this.ensureNodeQuaternion(this.leftLeg.hip).copyFrom(this.preIkLeftHipQuat);
      this.ensureNodeQuaternion(this.leftLeg.knee).copyFrom(this.preIkLeftKneeQuat);
      if (!this.leftLeg.ankle.isDisposed()) {
        this.ensureNodeQuaternion(this.leftLeg.ankle).copyFrom(this.preIkLeftAnkleQuat);
      }
      this.leftLeg.hip.computeWorldMatrix(true);
      this.leftLeg.knee.computeWorldMatrix(true);
      this.leftLeg.ankle.computeWorldMatrix(true);
      if (this.leftLeg.toe && !this.leftLeg.toe.isDisposed()) {
        this.leftLeg.toe.computeWorldMatrix(true);
      }
    }
    if (this.rightLeg && !this.rightLeg.hip.isDisposed() && !this.rightLeg.knee.isDisposed()) {
      this.ensureNodeQuaternion(this.rightLeg.hip).copyFrom(this.preIkRightHipQuat);
      this.ensureNodeQuaternion(this.rightLeg.knee).copyFrom(this.preIkRightKneeQuat);
      if (!this.rightLeg.ankle.isDisposed()) {
        this.ensureNodeQuaternion(this.rightLeg.ankle).copyFrom(this.preIkRightAnkleQuat);
      }
      this.rightLeg.hip.computeWorldMatrix(true);
      this.rightLeg.knee.computeWorldMatrix(true);
      this.rightLeg.ankle.computeWorldMatrix(true);
      if (this.rightLeg.toe && !this.rightLeg.toe.isDisposed()) {
        this.rightLeg.toe.computeWorldMatrix(true);
      }
    }

    if (skeleton) {
      skeleton.prepare();
    }
    if (clearSnapshot) {
      this.hasCapturedPreIkPose = false;
    }
  }

  public resetState(skeleton?: Skeleton | null): void {
    this.restorePreIKPose(skeleton, true);
    this.leftLock = createInitialFootLockState();
    this.rightLock = createInitialFootLockState();
    this.smoothedPelvisOffsetM = 0;
  }

  public setEnabled(enabled: boolean, skeleton?: Skeleton | null): void {
    const changed = this.enabled !== enabled;
    this.enabled = enabled;
    if (!enabled) {
      this.restorePreIKPose(skeleton, true);
      this.leftLock = createInitialFootLockState();
      this.rightLock = createInitialFootLockState();
      this.smoothedPelvisOffsetM = 0;
      this.diagnostics = {
        ...this.diagnostics,
        enabled: false,
        solverStatus: 'disabled',
        leftFootContact: false,
        rightFootContact: false,
        leftFootLocked: false,
        rightFootLocked: false,
        pelvisOffsetM: 0,
      };
    } else if (changed || this.diagnostics.solverStatus === 'disabled' || !this.diagnostics.enabled) {
      this.diagnostics = {
        ...this.diagnostics,
        enabled: true,
        solverStatus: this.hasValidChains() ? 'active' : 'no-leg-chains',
        lastError: null,
      };
    }
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public setGroundHeightSampler(sampler: GroundHeightSampler): void {
    this.groundSampler = sampler;
  }

  /**
   * Resolves humanoid leg chains dynamically on any skeleton (Mixamo, Quaternius, VRM, Procedural).
   */
  public bindSkeleton(skeleton: Skeleton | null): void {
    this.hasCapturedPreIkPose = false;
    this.preIkSpineHadQuat = false;
    this.preIkNeckHadQuat = false;
    this.preIkHeadHadQuat = false;
    this.hipsNode = null;
    this.spineNode = null;
    this.neckNode = null;
    this.headNode = null;
    this.leftLeg = null;
    this.rightLeg = null;
    this.leftLock = createInitialFootLockState();
    this.rightLock = createInitialFootLockState();
    this.smoothedPelvisOffsetM = 0;

    if (!skeleton) {
      this.diagnostics = {
        ...this.diagnostics,
        enabled: this.enabled,
        solverStatus: this.enabled ? 'no-leg-chains' : 'disabled',
      };
      return;
    }

    const byCanonical = new Map<string, TransformNode>();
    for (const bone of skeleton.bones) {
      const tn = bone._linkedTransformNode;
      if (!tn) continue;
      const canonical = canonicalizeHumanoidBoneName(tn.name) ?? canonicalizeHumanoidBoneName(bone.name);
      if (canonical && !byCanonical.has(canonical)) {
        byCanonical.set(canonical, tn);
      }
    }

    this.hipsNode = byCanonical.get('Hips') ?? null;
    this.spineNode = byCanonical.get('Spine1') ?? byCanonical.get('Spine') ?? null;
    this.neckNode = byCanonical.get('Neck') ?? null;
    this.headNode = byCanonical.get('Head') ?? null;

    const lHip = byCanonical.get('LeftUpLeg');
    const lKnee = byCanonical.get('LeftLeg');
    const lAnkle = byCanonical.get('LeftFoot');
    const lToe = byCanonical.get('LeftToeBase') ?? null;

    const rHip = byCanonical.get('RightUpLeg');
    const rKnee = byCanonical.get('RightLeg');
    const rAnkle = byCanonical.get('RightFoot');
    const rToe = byCanonical.get('RightToeBase') ?? null;

    if (lHip && lKnee && lAnkle && rHip && rKnee && rAnkle) {
      this.leftLeg = { hip: lHip, knee: lKnee, ankle: lAnkle, toe: lToe };
      this.rightLeg = { hip: rHip, knee: rKnee, ankle: rAnkle, toe: rToe };

      // Measure actual ankle height in rest pose relative to actor anchor root to calibrate soleOffsetM accurately
      let anchorRootY = 0;
      let curParent = lAnkle.parent;
      while (curParent) {
        if (curParent.name.startsWith('actor_anchor_')) {
          curParent.computeWorldMatrix(true);
          anchorRootY = (curParent as TransformNode).getAbsolutePosition().y;
          break;
        }
        curParent = curParent.parent;
      }
      lAnkle.computeWorldMatrix(true);
      rAnkle.computeWorldMatrix(true);
      const restAnkleY =
        Math.min(lAnkle.getAbsolutePosition().y, rAnkle.getAbsolutePosition().y) - anchorRootY;
      if (Number.isFinite(restAnkleY) && restAnkleY > 0.03 && restAnkleY < 0.22) {
        this.soleOffsetM = Number(restAnkleY.toFixed(3));
      } else {
        this.soleOffsetM = 0.088;
      }

      this.diagnostics = {
        ...this.diagnostics,
        enabled: this.enabled,
        solverStatus: this.enabled ? 'active' : 'disabled',
        lastError: null,
      };
    } else {
      this.diagnostics = {
        ...this.diagnostics,
        enabled: this.enabled,
        solverStatus: this.enabled ? 'no-leg-chains' : 'disabled',
      };
    }
  }

  /**
   * Rotates a bone node in-place so the vector from `boneNode -> childNode` aligns
   * onto `desiredChildWorldPos`, blended by `blendWeight`.
   *
   * Transforms both vectors into `boneNode`'s own local space via `worldMatrix.invertToRef`
   * instead of `Matrix.decompose()`, ensuring exact 0.00° alignment even under glTF negative-scale
   * root reflection matrices (`__root__` scaling `(1, 1, -1)`).
   */
  private aimBoneTowardWorldTarget(
    boneNode: TransformNode,
    childNode: TransformNode,
    desiredChildWorldPos: { x: number; y: number; z: number },
    blendWeight: number
  ): void {
    if (blendWeight <= 0.001) return;

    boneNode.computeWorldMatrix(true);
    childNode.computeWorldMatrix(true);

    boneNode.getWorldMatrix().invertToRef(this.tmpMat);

    childNode.getWorldMatrix().getTranslationToRef(this.tmpChildWorldPos);
    Vector3.TransformCoordinatesToRef(this.tmpChildWorldPos, this.tmpMat, this.tmpVecA);
    this.tmpPos.set(desiredChildWorldPos.x, desiredChildWorldPos.y, desiredChildWorldPos.z);
    Vector3.TransformCoordinatesToRef(this.tmpPos, this.tmpMat, this.tmpVecB);

    const lenA = this.tmpVecA.length();
    const lenB = this.tmpVecB.length();
    if (lenA < 1e-4 || lenB < 1e-4) return;

    this.tmpVecA.scaleInPlace(1 / lenA);
    this.tmpVecB.scaleInPlace(1 / lenB);

    const dotVal = Math.max(-1, Math.min(1, Vector3.Dot(this.tmpVecA, this.tmpVecB)));
    if (dotVal > 0.99995) return; // Already aligned within ~0.5°

    Quaternion.FromUnitVectorsToRef(this.tmpVecA, this.tmpVecB, this.tmpQuatA);
    if (blendWeight < 0.999) {
      Quaternion.SlerpToRef(this.tmpIdentityQuat, this.tmpQuatA, blendWeight, this.tmpQuatA);
    }

    const currentLocal = this.ensureNodeQuaternion(boneNode);
    currentLocal.multiplyToRef(this.tmpQuatA, this.tmpQuatB);
    this.tmpQuatB.normalize();
    if (
      Number.isFinite(this.tmpQuatB.x) &&
      Number.isFinite(this.tmpQuatB.y) &&
      Number.isFinite(this.tmpQuatB.z) &&
      Number.isFinite(this.tmpQuatB.w)
    ) {
      currentLocal.copyFrom(this.tmpQuatB);
      boneNode.computeWorldMatrix(true);
    }
  }

  /**
   * Solves both legs after skeletal animation evaluation, applies stance-foot locking,
   * ground-plane contact alignment, pelvis height adaptation, and athletic upper-body lean.
   *
   * Strictly idempotent: if invoked multiple times against the same animation frame
   * (e.g. while paused or on held keyframes), restores the captured pre-IK baseline first
   * so pelvis, leg, and spine rotations never accumulate.
   */
  public solvePostAnimation(params: {
    dtSec: number;
    headingDeg: number;
    speedMps: number;
    accelMps2?: number;
    turnRateDegPerSec: number;
    isBraking: boolean;
    skeleton: Skeleton | null;
    actionContext?: {
      activeAction: 'kick' | 'pass' | 'receive' | 'header' | null;
      strikeFoot?: 'left' | 'right';
      actionNormalizedTime: number;
      ballPos: { x: number; y: number; z: number } | null;
      receiveCushionWeight: number;
      isShielding?: boolean;
      releaseBothFeet?: boolean;
      stepoverCue?: { foot: 'left' | 'right'; liftProgress: number } | null;
      awareness?: {
        headYawDeg: number;
        headPitchDeg: number;
        neckYawDeg: number;
        neckPitchDeg: number;
        torsoLeanOffsetRad: number;
        torsoBankOffsetRad: number;
        torsoTwistOffsetRad: number;
        anticipationCrouchM: number;
      };
    };
  }): FootIKDiagnostics {
    if (!this.enabled) {
      this.diagnostics = {
        ...this.diagnostics,
        enabled: false,
        solverStatus: 'disabled',
        leftFootContact: false,
        rightFootContact: false,
        leftFootLocked: false,
        rightFootLocked: false,
        pelvisOffsetM: 0,
      };
      return this.diagnostics;
    }

    if (
      !this.leftLeg ||
      !this.rightLeg ||
      !this.hipsNode ||
      this.hipsNode.isDisposed() ||
      this.leftLeg.hip.isDisposed() ||
      this.leftLeg.ankle.isDisposed() ||
      this.rightLeg.hip.isDisposed() ||
      this.rightLeg.ankle.isDisposed()
    ) {
      this.diagnostics = { ...this.diagnostics, enabled: true, solverStatus: 'no-leg-chains' };
      return this.diagnostics;
    }

    try {
      // The previous frame's IK result is restored by CharacterActor.restorePreIKPose()
      // in the scene's pre-animation hook. Capture this frame's freshly evaluated pose here;
      // restoring the previous snapshot now would overwrite the new animation with stale joints.
      if (!this.hasCapturedPreIkPose) {
        this.capturePreIKPose();
      }

      const safeDt = sanitizeSimulationDeltaSeconds(params.dtSec, DEFAULT_MAX_SIMULATION_DELTA_SEC, 0);
      const actionCtx = params.actionContext;
      const isAirborneHeader =
        Boolean(actionCtx?.releaseBothFeet) ||
        isAirborneHeaderPhase(
          actionCtx?.activeAction ?? null,
          actionCtx?.actionNormalizedTime ?? 0
        );
      if (isAirborneHeader) {
        this.leftLock = createInitialFootLockState();
        this.rightLock = createInitialFootLockState();
      }
      const headingRad = (params.headingDeg * Math.PI) / 180;
      this.tmpForwardPole.x = Math.sin(headingRad);
      this.tmpForwardPole.y = 0.08;
      this.tmpForwardPole.z = Math.cos(headingRad);
      const forwardPole = this.tmpForwardPole;

      // Refresh world matrices post-animation (baseline pose)
      this.hipsNode.computeWorldMatrix(true);
      this.leftLeg.hip.computeWorldMatrix(true);
      this.leftLeg.knee.computeWorldMatrix(true);
      this.leftLeg.ankle.computeWorldMatrix(true);
      this.rightLeg.hip.computeWorldMatrix(true);
      this.rightLeg.knee.computeWorldMatrix(true);
      this.rightLeg.ankle.computeWorldMatrix(true);

      const lHipPos = this.leftLeg.hip.getWorldMatrix().getTranslationToRef(this.tmpLHipVec);
      const lKneePos = this.leftLeg.knee.getWorldMatrix().getTranslationToRef(this.tmpLKneeVec);
      const lAnklePos = this.leftLeg.ankle.getWorldMatrix().getTranslationToRef(this.tmpLAnkleVec);

      const rHipPos = this.rightLeg.hip.getWorldMatrix().getTranslationToRef(this.tmpRHipVec);
      const rKneePos = this.rightLeg.knee.getWorldMatrix().getTranslationToRef(this.tmpRKneeVec);
      const rAnklePos = this.rightLeg.ankle.getWorldMatrix().getTranslationToRef(this.tmpRAnkleVec);

      const leftMaxReach =
        Vector3.Distance(lHipPos, lKneePos) + Vector3.Distance(lKneePos, lAnklePos);
      const rightMaxReach =
        Vector3.Distance(rHipPos, rKneePos) + Vector3.Distance(rKneePos, rAnklePos);

      const leftGroundY = this.groundSampler(lAnklePos.x, lAnklePos.z);
      const rightGroundY = this.groundSampler(rAnklePos.x, rAnklePos.z);

      const pivotPinDriftM = Math.abs(params.turnRateDegPerSec) >= 75 ? 0.02 : 0.30;
      const leftStep = updateFootContactLockState({
        prev: this.leftLock,
        currentAnklePos: lAnklePos,
        hipPos: lHipPos,
        groundY: leftGroundY,
        soleOffsetM: this.soleOffsetM,
        maxLegReachM: leftMaxReach,
        dtSec: safeDt,
        actorSpeedMps: params.speedMps,
        plantYawDeg: this.readWorldYawDeg(this.leftLeg.ankle),
        maxPinDriftM: pivotPinDriftM,
        out: this.leftFootStepScratch,
      });
      this.leftLock = leftStep.next;

      const rightStep = updateFootContactLockState({
        prev: this.rightLock,
        currentAnklePos: rAnklePos,
        hipPos: rHipPos,
        groundY: rightGroundY,
        soleOffsetM: this.soleOffsetM,
        maxLegReachM: rightMaxReach,
        dtSec: safeDt,
        actorSpeedMps: params.speedMps,
        plantYawDeg: this.readWorldYawDeg(this.rightLeg.ankle),
        maxPinDriftM: pivotPinDriftM,
        out: this.rightFootStepScratch,
      });
      this.rightLock = rightStep.next;

      if (isAirborneHeader) {
        this.leftLock = createInitialFootLockState();
        this.rightLock = createInitialFootLockState();
      }

      const strikeFoot: 'left' | 'right' = actionCtx?.strikeFoot ?? 'right';
      const isLeftStrike = strikeFoot === 'left';
      const isStrikeSwing =
        (actionCtx?.activeAction === 'kick' || actionCtx?.activeAction === 'pass') &&
        actionCtx.actionNormalizedTime >= 0.1 &&
        actionCtx.actionNormalizedTime <= 0.86;
      const isStrikePlantWindow =
        (actionCtx?.activeAction === 'kick' || actionCtx?.activeAction === 'pass') &&
        actionCtx.actionNormalizedTime >= 0.1 &&
        actionCtx.actionNormalizedTime <= 0.78;
      const receiveWeight = Math.max(
        0,
        Math.min(1, actionCtx?.receiveCushionWeight ?? 0)
      );

      // Conservative pelvis drop relative to pre-IK baseline hips height (never cumulative)
      // Also prevent BVH Hips.y dip + IK pelvis drop from stacking below safe athletic height [0.82m .. 1.08m].
      const awarenessCrouchM = Math.max(
        0,
        Math.min(0.055, actionCtx?.awareness?.anticipationCrouchM ?? 0)
      );
      const rawPelvisDropM = isAirborneHeader
        ? 0
        : computePelvisDropOffset(
            isStrikeSwing && isLeftStrike ? lAnklePos.y : leftStep.blendedTargetAnkle.y,
            lAnklePos.y,
            isStrikeSwing && !isLeftStrike ? rAnklePos.y : rightStep.blendedTargetAnkle.y,
            rAnklePos.y,
            0.12
          ) - awarenessCrouchM;
      const desiredPelvisDropM = Math.max(-0.10, Math.min(0.08, rawPelvisDropM));
      if (isAirborneHeader) {
        this.smoothedPelvisOffsetM = 0;
      } else if (safeDt > 1e-6) {
        this.smoothedPelvisOffsetM +=
          (desiredPelvisDropM - this.smoothedPelvisOffsetM) * (1 - Math.exp(-12 * safeDt));
      }

      if (this.hipsNode.parent) {
        this.hipsNode.parent.computeWorldMatrix(true);
        this.hipsNode.parent.getWorldMatrix().decompose(this.tmpScale, this.tmpParentRot, this.tmpPos);
        const parentScaleY = Math.abs(this.tmpScale.y) > 0.0001 ? Math.abs(this.tmpScale.y) : 1;
        const proposedLocalY = this.preIkHipsPosY + this.smoothedPelvisOffsetM / parentScaleY;
        const baseGroundY = Math.min(leftGroundY, rightGroundY);
        const minWorldHipsY = baseGroundY + 0.82;
        const maxWorldHipsY = baseGroundY + 1.08;
        const proposedWorldY = this.tmpPos.y + proposedLocalY * parentScaleY;
        const clampedWorldY = Math.max(minWorldHipsY, Math.min(maxWorldHipsY, proposedWorldY));
        this.hipsNode.position.y = (clampedWorldY - this.tmpPos.y) / parentScaleY;
        this.hipsNode.computeWorldMatrix(true);
      }

      // Helper to cushion an ankle cleanly onto the incoming ball plane during procedural first-touch
      const computeReceiveCushionTarget = (
        hipPos: Vector3,
        anklePos: Vector3,
        groundY: number,
        maxReach: number
      ): { x: number; y: number; z: number } | null => {
        if (!actionCtx?.ballPos) return null;
        const bp = actionCtx.ballPos;
        const hipToBallX = bp.x - hipPos.x;
        const hipToBallZ = bp.z - hipPos.z;
        const horizDist = Math.hypot(hipToBallX, hipToBallZ);
        if (horizDist <= 0.08 || horizDist >= 1.55) return null;
        const contactScale = Math.max(0, (horizDist - 0.12) / horizDist);
        const rawTargetX = hipPos.x + hipToBallX * contactScale;
        const rawTargetZ = hipPos.z + hipToBallZ * contactScale;
        const rawTargetY = Math.max(
          groundY + this.soleOffsetM + 0.045,
          Math.min(groundY + 0.42, bp.y + 0.035)
        );
        const dx = rawTargetX - hipPos.x;
        const dy = rawTargetY - hipPos.y;
        const dz = rawTargetZ - hipPos.z;
        const dist3d = Math.hypot(dx, dy, dz);
        const maxCushionReach = maxReach * 0.92;
        const reachRatio = dist3d > maxCushionReach && dist3d > 1e-4 ? maxCushionReach / dist3d : 1;
        const clampedX = hipPos.x + dx * reachRatio;
        const clampedY = Math.max(groundY + this.soleOffsetM + 0.03, hipPos.y + dy * reachRatio);
        const clampedZ = hipPos.z + dz * reachRatio;
        const w = receiveWeight * 0.78;
        this.tmpCushionTarget.x = anklePos.x + (clampedX - anklePos.x) * w;
        this.tmpCushionTarget.y = anklePos.y + (clampedY - anklePos.y) * w;
        this.tmpCushionTarget.z = anklePos.z + (clampedZ - anklePos.z) * w;
        return this.tmpCushionTarget;
      };

      // Stepover dribble foot hover helper: raises the faking boot smoothly around the ball
      const computeStepoverTarget = (
        foot: 'left' | 'right',
        anklePos: Vector3,
        groundY: number
      ): { x: number; y: number; z: number } | null => {
        const cue = actionCtx?.stepoverCue;
        if (!cue || cue.foot !== foot || cue.liftProgress <= 0.02 || cue.liftProgress >= 0.98) {
          return null;
        }
        const arc = Math.sin(cue.liftProgress * Math.PI);
        const sideSign = foot === 'left' ? -1 : 1;
        const rightX = Math.cos(headingRad);
        const rightZ = -Math.sin(headingRad);
        const fwdX = Math.sin(headingRad);
        const fwdZ = Math.cos(headingRad);
        const swingLat = Math.cos(cue.liftProgress * Math.PI) * 0.14 * sideSign;
        this.tmpStepoverTarget.x = anklePos.x + fwdX * 0.12 * arc + rightX * swingLat;
        this.tmpStepoverTarget.y = Math.max(anklePos.y, groundY + this.soleOffsetM + arc * 0.17);
        this.tmpStepoverTarget.z = anklePos.z + fwdZ * 0.12 * arc + rightZ * swingLat;
        return this.tmpStepoverTarget;
      };

      // Solve Left Leg Two-Bone IK (Hip -> Knee -> Ankle)
      // - During right-foot strike: anchor left supporting plant foot firmly
      // - During left-foot strike: leave left striking leg 100% free so CMU mirrored whip is uncompromised
      let leftBlend = isAirborneHeader || (isStrikeSwing && isLeftStrike) ? 0 : leftStep.groundBlend;
      this.tmpLeftTarget.x = leftStep.blendedTargetAnkle.x;
      this.tmpLeftTarget.y = leftStep.blendedTargetAnkle.y;
      this.tmpLeftTarget.z = leftStep.blendedTargetAnkle.z;
      const leftStepover = computeStepoverTarget('left', lAnklePos, leftGroundY);
      if (isStrikeSwing && isLeftStrike) {
        this.leftLock.locked = false;
        this.leftLock.lockWeight = 0;
      } else if (leftStepover) {
        this.tmpLeftTarget.x = leftStepover.x;
        this.tmpLeftTarget.y = leftStepover.y;
        this.tmpLeftTarget.z = leftStepover.z;
        leftBlend = 0.82;
      } else if (
        ((isStrikePlantWindow && !isLeftStrike) || (receiveWeight > 0.05 && !isLeftStrike)) &&
        leftStep.ankleHeightAboveGroundM < 0.16
      ) {
        leftBlend = Math.max(leftBlend, isStrikePlantWindow ? 0.92 : 0.86 * receiveWeight);
        this.tmpLeftTarget.y = leftGroundY + this.soleOffsetM;
      } else if (receiveWeight > 0.03 && isLeftStrike) {
        const cushioned = computeReceiveCushionTarget(lHipPos, lAnklePos, leftGroundY, leftMaxReach);
        if (cushioned) {
          this.tmpLeftTarget.x = cushioned.x;
          this.tmpLeftTarget.y = cushioned.y;
          this.tmpLeftTarget.z = cushioned.z;
          leftBlend = Math.max(leftBlend, receiveWeight * 0.78);
        }
      }

      if (isAirborneHeader) leftBlend = 0;
      if (leftBlend > 0.01) {
        this.leftLeg.hip.computeWorldMatrix(true);
        this.leftLeg.knee.computeWorldMatrix(true);
        this.leftLeg.ankle.computeWorldMatrix(true);
        const lHipSolvePos = this.leftLeg.hip.getWorldMatrix().getTranslationToRef(this.tmpLHipVec);
        const lKneeSolvePos = this.leftLeg.knee.getWorldMatrix().getTranslationToRef(this.tmpLKneeVec);
        const lAnkleSolvePos = this.leftLeg.ankle.getWorldMatrix().getTranslationToRef(this.tmpLAnkleVec);
        const solvedL = solveTwoBoneLegIK(
          lHipSolvePos,
          lKneeSolvePos,
          lAnkleSolvePos,
          this.tmpLeftTarget,
          forwardPole,
          this.leftLegSolveScratch
        );
        this.aimBoneTowardWorldTarget(this.leftLeg.hip, this.leftLeg.knee, solvedL.solvedKneePos, leftBlend);
        this.aimBoneTowardWorldTarget(this.leftLeg.knee, this.leftLeg.ankle, solvedL.solvedAnklePos, leftBlend);
        if (leftBlend > 0.25 && this.leftLeg.toe && !this.leftLeg.toe.isDisposed()) {
          this.leftLeg.toe.computeWorldMatrix(true);
          const toePos = this.leftLeg.toe.getWorldMatrix().getTranslationToRef(this.tmpToePos);
          const minToeClearanceY = leftGroundY + 0.02;
          if (toePos.y < minToeClearanceY) {
            this.tmpToeTarget.x = toePos.x;
            this.tmpToeTarget.y = minToeClearanceY;
            this.tmpToeTarget.z = toePos.z;
            this.aimBoneTowardWorldTarget(
              this.leftLeg.ankle,
              this.leftLeg.toe,
              this.tmpToeTarget,
              Math.min(0.88, leftBlend)
            );
          } else if (params.speedMps > 0.45 && !isStrikeSwing) {
            // Heel-strike dorsiflexion cushion near turf landing vs subtle toe-off plantarflexion roll on lift
            const heightAboveM = Math.max(0, leftStep.ankleHeightAboveGroundM);
            const speedW = Math.min(1, params.speedMps / 5.2);
            const rollPitchRad =
              heightAboveM < 0.045
                ? -0.055 * speedW * (1 - heightAboveM / 0.045)
                : heightAboveM < 0.16
                  ? 0.085 * speedW * Math.sin(((heightAboveM - 0.045) / 0.115) * Math.PI)
                  : 0;
            if (Math.abs(rollPitchRad) > 0.004) {
              Quaternion.RotationYawPitchRollToRef(0, rollPitchRad, 0, this.tmpQuatA);
              const ankleQ = this.ensureNodeQuaternion(this.leftLeg.ankle);
              ankleQ.multiplyToRef(this.tmpQuatA, this.tmpQuatB);
              ankleQ.copyFrom(this.tmpQuatB.normalize());
              this.leftLeg.ankle.computeWorldMatrix(true);
            }
          }
        }
      }

      // Solve Right Leg Two-Bone IK (Hip -> Knee -> Ankle)
      // - During right-foot strike: leave right striking leg 100% free
      // - During left-foot strike: anchor right supporting plant foot firmly
      let rightBlend = isAirborneHeader || (isStrikeSwing && !isLeftStrike) ? 0 : rightStep.groundBlend;
      this.tmpRightTarget.x = rightStep.blendedTargetAnkle.x;
      this.tmpRightTarget.y = rightStep.blendedTargetAnkle.y;
      this.tmpRightTarget.z = rightStep.blendedTargetAnkle.z;
      const rightStepover = computeStepoverTarget('right', rAnklePos, rightGroundY);

      if (isStrikeSwing && !isLeftStrike) {
        this.rightLock.locked = false;
        this.rightLock.lockWeight = 0;
      } else if (rightStepover) {
        this.tmpRightTarget.x = rightStepover.x;
        this.tmpRightTarget.y = rightStepover.y;
        this.tmpRightTarget.z = rightStepover.z;
        rightBlend = 0.82;
      } else if (
        ((isStrikePlantWindow && isLeftStrike) || (receiveWeight > 0.05 && isLeftStrike)) &&
        rightStep.ankleHeightAboveGroundM < 0.16
      ) {
        rightBlend = Math.max(rightBlend, isStrikePlantWindow ? 0.92 : 0.86 * receiveWeight);
        this.tmpRightTarget.y = rightGroundY + this.soleOffsetM;
      } else if (receiveWeight > 0.03 && !isLeftStrike) {
        const cushioned = computeReceiveCushionTarget(rHipPos, rAnklePos, rightGroundY, rightMaxReach);
        if (cushioned) {
          this.tmpRightTarget.x = cushioned.x;
          this.tmpRightTarget.y = cushioned.y;
          this.tmpRightTarget.z = cushioned.z;
          rightBlend = Math.max(rightBlend, receiveWeight * 0.78);
        }
      }

      if (isAirborneHeader) rightBlend = 0;
      if (rightBlend > 0.01) {
        this.rightLeg.hip.computeWorldMatrix(true);
        this.rightLeg.knee.computeWorldMatrix(true);
        this.rightLeg.ankle.computeWorldMatrix(true);
        const rHipSolvePos = this.rightLeg.hip.getWorldMatrix().getTranslationToRef(this.tmpRHipVec);
        const rKneeSolvePos = this.rightLeg.knee.getWorldMatrix().getTranslationToRef(this.tmpRKneeVec);
        const rAnkleSolvePos = this.rightLeg.ankle.getWorldMatrix().getTranslationToRef(this.tmpRAnkleVec);
        const solvedR = solveTwoBoneLegIK(
          rHipSolvePos,
          rKneeSolvePos,
          rAnkleSolvePos,
          this.tmpRightTarget,
          forwardPole,
          this.rightLegSolveScratch
        );
        this.aimBoneTowardWorldTarget(this.rightLeg.hip, this.rightLeg.knee, solvedR.solvedKneePos, rightBlend);
        this.aimBoneTowardWorldTarget(this.rightLeg.knee, this.rightLeg.ankle, solvedR.solvedAnklePos, rightBlend);
        if (rightBlend > 0.25 && this.rightLeg.toe && !this.rightLeg.toe.isDisposed()) {
          this.rightLeg.toe.computeWorldMatrix(true);
          const toePos = this.rightLeg.toe.getWorldMatrix().getTranslationToRef(this.tmpToePos);
          const minToeClearanceY = rightGroundY + 0.02;
          if (toePos.y < minToeClearanceY) {
            this.tmpToeTarget.x = toePos.x;
            this.tmpToeTarget.y = minToeClearanceY;
            this.tmpToeTarget.z = toePos.z;
            this.aimBoneTowardWorldTarget(
              this.rightLeg.ankle,
              this.rightLeg.toe,
              this.tmpToeTarget,
              Math.min(0.88, rightBlend)
            );
          } else if (params.speedMps > 0.45 && !isStrikeSwing) {
            const heightAboveM = Math.max(0, rightStep.ankleHeightAboveGroundM);
            const speedW = Math.min(1, params.speedMps / 5.2);
            const rollPitchRad =
              heightAboveM < 0.045
                ? -0.055 * speedW * (1 - heightAboveM / 0.045)
                : heightAboveM < 0.16
                  ? 0.085 * speedW * Math.sin(((heightAboveM - 0.045) / 0.115) * Math.PI)
                  : 0;
            if (Math.abs(rollPitchRad) > 0.004) {
              Quaternion.RotationYawPitchRollToRef(0, rollPitchRad, 0, this.tmpQuatA);
              const ankleQ = this.ensureNodeQuaternion(this.rightLeg.ankle);
              ankleQ.multiplyToRef(this.tmpQuatA, this.tmpQuatB);
              ankleQ.copyFrom(this.tmpQuatB.normalize());
              this.rightLeg.ankle.computeWorldMatrix(true);
            }
          }
        }
      }

      // Hold the real world-space boot direction while the support foot remains locked.
      // During sharp pivots the stance anchor releases only after 2cm of horizontal drift.
      this.applyLockedFootYaw(this.leftLeg.ankle, this.leftLock);
      this.applyLockedFootYaw(this.rightLeg.ankle, this.rightLock);

      // Biomechanical upper-body balance + event-driven athletic posture
      // Applied strictly relative to pre-IK spine/neck/head poses so repeated/paused frames remain 100% idempotent.
      const awareness = actionCtx?.awareness;
      if (this.spineNode && this.preIkSpineHadQuat) {
        const speedFrac = Math.max(0, Math.min(1, params.speedMps / 8.4));
        const turnRadPerSec = (-params.turnRateDegPerSec * Math.PI) / 180;
        const bankGain = 0.035 + 0.045 * speedFrac;
        const baseBank = Math.max(-0.22, Math.min(0.22, turnRadPerSec * bankGain));
        const bankRad = Math.max(
          -0.28,
          Math.min(0.28, baseBank + (awareness?.torsoBankOffsetRad ?? 0))
        );

        const accelPitch =
          params.accelMps2 !== undefined
            ? Math.max(-0.06, Math.min(0.08, params.accelMps2 * 0.0085))
            : 0;
        const receivePitch = receiveWeight * 0.075;
        const shieldPitch = actionCtx?.isShielding ? 0.095 : 0;
        const shieldYaw = (actionCtx?.isShielding ? 0.14 : 0) + (awareness?.torsoTwistOffsetRad ?? 0);
        const basePitch = params.isBraking ? -0.11 : speedFrac * 0.095;
        const pitchRad = Math.max(
          -0.16,
          Math.min(0.24, basePitch + accelPitch + receivePitch + shieldPitch + (awareness?.torsoLeanOffsetRad ?? 0))
        );

        if (Math.abs(bankRad) > 0.004 || Math.abs(pitchRad) > 0.004 || Math.abs(shieldYaw) > 0.004) {
          Quaternion.RotationYawPitchRollToRef(shieldYaw, pitchRad, bankRad, this.tmpQuatA);
          const targetQuat = this.ensureNodeQuaternion(this.spineNode);
          this.preIkSpineQuat.multiplyToRef(this.tmpQuatA, targetQuat);
          targetQuat.normalize();
          this.spineNode.computeWorldMatrix(true);
        }
      }

      // Natural Neck & Head scanning (ball tracking, shoulder checks, incoming pass anticipation)
      if (this.neckNode && this.preIkNeckHadQuat) {
        const neckYaw = Math.max(-0.28, Math.min(0.28, ((awareness?.neckYawDeg ?? 0) * Math.PI) / 180));
        const neckPitch = Math.max(-0.18, Math.min(0.22, ((awareness?.neckPitchDeg ?? 0) * Math.PI) / 180));
        if (Math.abs(neckYaw) > 0.005 || Math.abs(neckPitch) > 0.005) {
          Quaternion.RotationYawPitchRollToRef(neckYaw, neckPitch, 0, this.tmpQuatA);
          const neckQ = this.ensureNodeQuaternion(this.neckNode);
          this.preIkNeckQuat.multiplyToRef(this.tmpQuatA, neckQ);
          neckQ.normalize();
          this.neckNode.computeWorldMatrix(true);
        }
      }

      if (this.headNode && this.preIkHeadHadQuat) {
        const awareHeadYaw = ((awareness?.headYawDeg ?? 0) * Math.PI) / 180;
        const awareHeadPitch = ((awareness?.headPitchDeg ?? 0) * Math.PI) / 180;
        const fallbackTurnYaw = awareness
          ? 0
          : (params.turnRateDegPerSec / 180) * 0.12 + (actionCtx?.isShielding ? -0.1 : 0);
        const scanYaw = Math.max(-0.42, Math.min(0.42, awareHeadYaw + fallbackTurnYaw));
        const scanPitch = Math.max(-0.24, Math.min(0.28, awareHeadPitch + receiveWeight * 0.08));
        if (Math.abs(scanYaw) > 0.005 || Math.abs(scanPitch) > 0.005) {
          Quaternion.RotationYawPitchRollToRef(scanYaw, scanPitch, 0, this.tmpQuatA);
          const headQ = this.ensureNodeQuaternion(this.headNode);
          this.preIkHeadQuat.multiplyToRef(this.tmpQuatA, headQ);
          headQ.normalize();
          this.headNode.computeWorldMatrix(true);
        }
      }

      if (params.skeleton) {
        params.skeleton.prepare();
      }

      // Hard post-IK ground-floor guarantee: lift pelvis if either ankle still dips below groundY + soleOffsetM
      this.leftLeg.ankle.computeWorldMatrix(true);
      this.rightLeg.ankle.computeWorldMatrix(true);
      this.leftLeg.ankle.getWorldMatrix().getTranslationToRef(this.tmpLAnkleVec);
      this.rightLeg.ankle.getWorldMatrix().getTranslationToRef(this.tmpRAnkleVec);
      const minLeftFloorY = leftGroundY + this.soleOffsetM;
      const minRightFloorY = rightGroundY + this.soleOffsetM;
      const worstSinkM = Math.max(
        minLeftFloorY - this.tmpLAnkleVec.y,
        minRightFloorY - this.tmpRAnkleVec.y,
        0
      );
      if (worstSinkM > 0.001 && this.hipsNode.parent) {
        this.hipsNode.parent.computeWorldMatrix(true);
        this.hipsNode.parent.getWorldMatrix().decompose(this.tmpScale, this.tmpParentRot, this.tmpPos);
        const parentScaleY = Math.abs(this.tmpScale.y) > 0.0001 ? Math.abs(this.tmpScale.y) : 1;
        this.hipsNode.position.y += worstSinkM / parentScaleY;
        this.hipsNode.computeWorldMatrix(true);
        this.leftLeg.ankle.computeWorldMatrix(true);
        this.rightLeg.ankle.computeWorldMatrix(true);
        this.leftLeg.ankle.getWorldMatrix().getTranslationToRef(this.tmpLAnkleVec);
        this.rightLeg.ankle.getWorldMatrix().getTranslationToRef(this.tmpRAnkleVec);
      }

      // Measure actual post-IK world foot clearance above ground + sole offset for truthful diagnostics
      const postLeftHeightM =
        Math.round(Math.max(0, this.tmpLAnkleVec.y - minLeftFloorY) * 1000) / 1000;
      const postRightHeightM =
        Math.round(Math.max(0, this.tmpRAnkleVec.y - minRightFloorY) * 1000) / 1000;

      this.diagnostics = {
        enabled: true,
        solverStatus: 'active',
        leftFootContact: this.leftLock.inContact,
        rightFootContact: this.rightLock.inContact,
        leftFootLocked: this.leftLock.locked,
        rightFootLocked: this.rightLock.locked,
        leftFootHeightM: postLeftHeightM,
        rightFootHeightM: postRightHeightM,
        pelvisOffsetM: Number(this.smoothedPelvisOffsetM.toFixed(3)),
        groundHeightM: Number(((leftGroundY + rightGroundY) * 0.5).toFixed(3)),
        solverIterations: this.diagnostics.solverIterations + 1,
        solverErrorCount: this.diagnostics.solverErrorCount,
        lastError: null,
      };
      return this.diagnostics;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.diagnostics = {
        ...this.diagnostics,
        solverStatus: 'error',
        solverErrorCount: this.diagnostics.solverErrorCount + 1,
        lastError: msg,
      };
      return this.diagnostics;
    }
  }

  public getDebugFootTargets(): {
    leftAnkle: { x: number; y: number; z: number };
    rightAnkle: { x: number; y: number; z: number };
    leftLocked: boolean;
    rightLocked: boolean;
    leftContact: boolean;
    rightContact: boolean;
    valid: boolean;
  } {
    if (!this.leftLeg || !this.rightLeg || this.leftLeg.ankle.isDisposed() || this.rightLeg.ankle.isDisposed()) {
      return {
        leftAnkle: { x: 0, y: 0, z: 0 },
        rightAnkle: { x: 0, y: 0, z: 0 },
        leftLocked: false,
        rightLocked: false,
        leftContact: false,
        rightContact: false,
        valid: false,
      };
    }
    this.leftLeg.ankle.getWorldMatrix().getTranslationToRef(this.tmpLAnkleVec);
    this.rightLeg.ankle.getWorldMatrix().getTranslationToRef(this.tmpRAnkleVec);
    return {
      leftAnkle: { x: this.tmpLAnkleVec.x, y: this.tmpLAnkleVec.y, z: this.tmpLAnkleVec.z },
      rightAnkle: { x: this.tmpRAnkleVec.x, y: this.tmpRAnkleVec.y, z: this.tmpRAnkleVec.z },
      leftLocked: this.leftLock.locked,
      rightLocked: this.rightLock.locked,
      leftContact: this.leftLock.inContact,
      rightContact: this.rightLock.inContact,
      valid: true,
    };
  }

  /** Softly re-anchors foot-IK lock positions after collision separation nudges an actor root. */
  public reanchorLocksAfterSeparation(dx: number, dz: number): void {
    if (!Number.isFinite(dx) || !Number.isFinite(dz)) return;
    if (Math.hypot(dx, dz) < 0.002) return;
    if (this.leftLock.locked) {
      this.leftLock.lockPos.x += dx;
      this.leftLock.lockPos.z += dz;
    }
    if (this.rightLock.locked) {
      this.rightLock.lockPos.x += dx;
      this.rightLock.lockPos.z += dz;
    }
  }

  public getDiagnostics(): FootIKDiagnostics {
    return this.diagnostics;
  }
}
