import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { LinesMesh } from '@babylonjs/core/Meshes/linesMesh';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { Scene } from '@babylonjs/core/scene';
import { CharacterActor } from './characterActor';
import { BallStateSnapshot } from './types';

export interface DebugOverlayFlags {
  skeleton: boolean;
  ik: boolean;
  ballTrail: boolean;
}

const MAX_TRAIL_POINTS = 64;
const MAX_SKELETON_SEGMENTS = 96;

/**
 * Lightweight, toggleable 3D visual diagnostic overlays for MAYDAN Motion Lab:
 * - Skeleton bone hierarchy lines (live post-animation bone positions)
 * - Foot IK ankle lock/contact target rings & vertical height stems
 * - Ball trajectory trail + last contact-event pulse ring
 *
 * Zero meshes are updated when disabled, and every resource is disposed cleanly.
 */
export class MotionDebugOverlays {
  private flags: DebugOverlayFlags = {
    skeleton: false,
    ik: false,
    ballTrail: false,
  };

  private skeletonMesh: LinesMesh | null = null;
  private readonly skeletonPairs: Vector3[][] = [];

  private leftRing: Mesh | null = null;
  private rightRing: Mesh | null = null;
  private leftAnkleDot: Mesh | null = null;
  private rightAnkleDot: Mesh | null = null;
  private leftMat: StandardMaterial | null = null;
  private rightMat: StandardMaterial | null = null;

  private ballTrailMesh: LinesMesh | null = null;
  private readonly trailPoints: Vector3[] = [];
  private trailCount = 0;
  private lastTrailX = Number.NaN;
  private lastTrailY = Number.NaN;
  private lastTrailZ = Number.NaN;
  private lastTrailSampleTime = -1;

  private contactRing: Mesh | null = null;
  private contactMat: StandardMaterial | null = null;
  private contactPulseAgeSec = 99;

  private readonly lockedColor = Color3.FromHexString('#10B981');
  private readonly contactColor = Color3.FromHexString('#F5C518');
  private readonly swingColor = Color3.FromHexString('#94A3B8');
  private readonly disposedRef = { value: false };

  constructor(private readonly scene: Scene) {
    for (let i = 0; i < MAX_SKELETON_SEGMENTS; i++) {
      this.skeletonPairs.push([Vector3.Zero(), Vector3.Zero()]);
    }
    for (let i = 0; i < MAX_TRAIL_POINTS; i++) {
      this.trailPoints.push(new Vector3(0, -10, 0));
    }
  }

  public getFlags(): DebugOverlayFlags {
    return { ...this.flags };
  }

  public setFlags(patch: Partial<DebugOverlayFlags>): DebugOverlayFlags {
    this.flags = { ...this.flags, ...patch };
    if (this.skeletonMesh) {
      this.skeletonMesh.isVisible = this.flags.skeleton;
    }
    if (!this.flags.ik) {
      this.setIkVisibility(false);
    }
    if (this.ballTrailMesh) {
      this.ballTrailMesh.isVisible = this.flags.ballTrail && this.trailCount >= 2;
    }
    if (this.contactRing && !this.flags.ballTrail) {
      this.contactRing.isVisible = false;
    }
    return this.getFlags();
  }

  public resetBallTrail(): void {
    this.trailCount = 0;
    this.lastTrailX = Number.NaN;
    this.lastTrailY = Number.NaN;
    this.lastTrailZ = Number.NaN;
    this.lastTrailSampleTime = -1;
    this.contactPulseAgeSec = 99;
    if (this.ballTrailMesh) {
      this.ballTrailMesh.isVisible = false;
    }
    if (this.contactRing) {
      this.contactRing.isVisible = false;
    }
  }

  public notifyContact(x: number, y: number, z: number): void {
    if (this.disposedRef.value) return;
    this.contactPulseAgeSec = 0;
    this.ensureContactRing();
    if (this.contactRing) {
      this.contactRing.position.set(x, Math.max(0.04, y * 0.35 + 0.04), z);
      this.contactRing.scaling.setAll(1);
    }
  }

  private setIkVisibility(visible: boolean): void {
    if (this.leftRing) this.leftRing.isVisible = visible;
    if (this.rightRing) this.rightRing.isVisible = visible;
    if (this.leftAnkleDot) this.leftAnkleDot.isVisible = visible;
    if (this.rightAnkleDot) this.rightAnkleDot.isVisible = visible;
  }

  private ensureIkMeshes(): void {
    if (this.leftRing || this.disposedRef.value) return;
    this.leftMat = new StandardMaterial('dbg_ik_left_mat', this.scene);
    this.leftMat.disableLighting = true;
    this.leftMat.emissiveColor = this.swingColor.clone();
    this.leftMat.diffuseColor = this.swingColor.clone();

    this.rightMat = new StandardMaterial('dbg_ik_right_mat', this.scene);
    this.rightMat.disableLighting = true;
    this.rightMat.emissiveColor = this.swingColor.clone();
    this.rightMat.diffuseColor = this.swingColor.clone();

    this.leftRing = MeshBuilder.CreateTorus(
      'dbg_ik_left_ring',
      { diameter: 0.28, thickness: 0.022, tessellation: 20 },
      this.scene
    );
    this.leftRing.material = this.leftMat;
    this.leftRing.isPickable = false;
    this.leftRing.renderingGroupId = 1;

    this.rightRing = MeshBuilder.CreateTorus(
      'dbg_ik_right_ring',
      { diameter: 0.28, thickness: 0.022, tessellation: 20 },
      this.scene
    );
    this.rightRing.material = this.rightMat;
    this.rightRing.isPickable = false;
    this.rightRing.renderingGroupId = 1;

    this.leftAnkleDot = MeshBuilder.CreateSphere(
      'dbg_ik_left_dot',
      { diameter: 0.08, segments: 8 },
      this.scene
    );
    this.leftAnkleDot.material = this.leftMat;
    this.leftAnkleDot.isPickable = false;
    this.leftAnkleDot.renderingGroupId = 1;

    this.rightAnkleDot = MeshBuilder.CreateSphere(
      'dbg_ik_right_dot',
      { diameter: 0.08, segments: 8 },
      this.scene
    );
    this.rightAnkleDot.material = this.rightMat;
    this.rightAnkleDot.isPickable = false;
    this.rightAnkleDot.renderingGroupId = 1;
  }

  private ensureContactRing(): void {
    if (this.contactRing || this.disposedRef.value) return;
    this.contactMat = new StandardMaterial('dbg_contact_ring_mat', this.scene);
    this.contactMat.disableLighting = true;
    this.contactMat.emissiveColor = Color3.FromHexString('#F5C518');
    this.contactMat.diffuseColor = Color3.FromHexString('#F5C518');
    this.contactMat.alpha = 0.85;

    this.contactRing = MeshBuilder.CreateTorus(
      'dbg_ball_contact_ring',
      { diameter: 0.62, thickness: 0.032, tessellation: 24 },
      this.scene
    );
    this.contactRing.material = this.contactMat;
    this.contactRing.isPickable = false;
    this.contactRing.isVisible = false;
    this.contactRing.renderingGroupId = 1;
  }

  public update(params: {
    focusActor: CharacterActor | null;
    ball: BallStateSnapshot;
    dtSec: number;
    simTimeSec: number;
  }): void {
    if (this.disposedRef.value) return;
    const { focusActor, ball, dtSec, simTimeSec } = params;

    // 1. Skeleton bone-to-bone lines
    if (this.flags.skeleton && focusActor) {
      const skel = focusActor.getRig()?.skeletons[0];
      if (skel) {
        let segIdx = 0;
        for (const bone of skel.bones) {
          if (segIdx >= MAX_SKELETON_SEGMENTS) break;
          const parent = bone.getParent();
          const childNode = bone._linkedTransformNode;
          const parentNode = parent?._linkedTransformNode;
          if (!childNode || !parentNode || childNode.isDisposed() || parentNode.isDisposed()) {
            continue;
          }
          const pair = this.skeletonPairs[segIdx]!;
          parentNode.getWorldMatrix().getTranslationToRef(pair[0]!);
          childNode.getWorldMatrix().getTranslationToRef(pair[1]!);
          segIdx += 1;
        }
        // Collapse unused segments to the last valid point to avoid origin spikes
        const fallbackPt = segIdx > 0 ? this.skeletonPairs[segIdx - 1]![1]! : Vector3.Zero();
        for (let i = segIdx; i < MAX_SKELETON_SEGMENTS; i++) {
          this.skeletonPairs[i]![0]!.copyFrom(fallbackPt);
          this.skeletonPairs[i]![1]!.copyFrom(fallbackPt);
        }
        if (!this.skeletonMesh) {
          this.skeletonMesh = MeshBuilder.CreateLineSystem(
            'dbg_skeleton_lines',
            { lines: this.skeletonPairs, updatable: true },
            this.scene
          );
          this.skeletonMesh.color = Color3.FromHexString('#F5C518');
          this.skeletonMesh.isPickable = false;
          this.skeletonMesh.renderingGroupId = 1;
        } else {
          MeshBuilder.CreateLineSystem('dbg_skeleton_lines', {
            lines: this.skeletonPairs,
            instance: this.skeletonMesh,
          });
        }
        this.skeletonMesh.isVisible = segIdx > 0;
      } else if (this.skeletonMesh) {
        this.skeletonMesh.isVisible = false;
      }
    } else if (this.skeletonMesh) {
      this.skeletonMesh.isVisible = false;
    }

    // 2. Foot IK target rings & ankle dots
    if (this.flags.ik && focusActor) {
      const targets = focusActor.footIkSolver.getDebugFootTargets();
      if (targets.valid) {
        this.ensureIkMeshes();
        if (this.leftRing && this.rightRing && this.leftAnkleDot && this.rightAnkleDot && this.leftMat && this.rightMat) {
          this.leftRing.position.set(targets.leftAnkle.x, 0.03, targets.leftAnkle.z);
          this.rightRing.position.set(targets.rightAnkle.x, 0.03, targets.rightAnkle.z);
          this.leftAnkleDot.position.set(targets.leftAnkle.x, targets.leftAnkle.y, targets.leftAnkle.z);
          this.rightAnkleDot.position.set(targets.rightAnkle.x, targets.rightAnkle.y, targets.rightAnkle.z);

          const lc = targets.leftLocked ? this.lockedColor : targets.leftContact ? this.contactColor : this.swingColor;
          const rc = targets.rightLocked ? this.lockedColor : targets.rightContact ? this.contactColor : this.swingColor;
          this.leftMat.emissiveColor.copyFrom(lc);
          this.leftMat.diffuseColor.copyFrom(lc);
          this.rightMat.emissiveColor.copyFrom(rc);
          this.rightMat.diffuseColor.copyFrom(rc);
          this.setIkVisibility(true);
        }
      } else {
        this.setIkVisibility(false);
      }
    } else {
      this.setIkVisibility(false);
    }

    // 3. Ball trajectory trail & contact pulse marker
    const movedDist = Number.isNaN(this.lastTrailX)
      ? 0
      : Math.hypot(ball.x - this.lastTrailX, ball.y - this.lastTrailY, ball.z - this.lastTrailZ);
    if (movedDist > 3.2) {
      this.trailCount = 0;
    }

    if (
      this.trailCount === 0 ||
      movedDist >= 0.14 ||
      simTimeSec - this.lastTrailSampleTime >= 0.06
    ) {
      if (this.trailCount < MAX_TRAIL_POINTS) {
        this.trailPoints[this.trailCount]!.set(ball.x, Math.max(0.05, ball.y), ball.z);
        this.trailCount += 1;
      } else {
        for (let i = 0; i < MAX_TRAIL_POINTS - 1; i++) {
          this.trailPoints[i]!.copyFrom(this.trailPoints[i + 1]!);
        }
        this.trailPoints[MAX_TRAIL_POINTS - 1]!.set(ball.x, Math.max(0.05, ball.y), ball.z);
      }
      this.lastTrailX = ball.x;
      this.lastTrailY = ball.y;
      this.lastTrailZ = ball.z;
      this.lastTrailSampleTime = simTimeSec;
    }

    this.contactPulseAgeSec += Math.max(0, dtSec);

    if (this.flags.ballTrail && this.trailCount >= 2) {
      const last = this.trailPoints[this.trailCount - 1]!;
      for (let i = this.trailCount; i < MAX_TRAIL_POINTS; i++) {
        this.trailPoints[i]!.copyFrom(last);
      }
      if (!this.ballTrailMesh) {
        this.ballTrailMesh = MeshBuilder.CreateLines(
          'dbg_ball_trail',
          { points: this.trailPoints, updatable: true },
          this.scene
        );
        this.ballTrailMesh.color = Color3.FromHexString('#38BDF8');
        this.ballTrailMesh.isPickable = false;
        this.ballTrailMesh.renderingGroupId = 1;
      } else {
        MeshBuilder.CreateLines('dbg_ball_trail', {
          points: this.trailPoints,
          instance: this.ballTrailMesh,
        });
      }
      this.ballTrailMesh.isVisible = true;
    } else if (this.ballTrailMesh) {
      this.ballTrailMesh.isVisible = false;
    }

    if (this.contactRing && this.contactMat) {
      if (this.flags.ballTrail && this.contactPulseAgeSec < 1.2) {
        const t = this.contactPulseAgeSec / 1.2;
        this.contactRing.isVisible = true;
        this.contactRing.scaling.setAll(1 + t * 1.45);
        this.contactMat.alpha = Math.max(0, 1 - t);
      } else {
        this.contactRing.isVisible = false;
      }
    }
  }

  public dispose(): void {
    if (this.disposedRef.value) return;
    this.disposedRef.value = true;
    this.skeletonMesh?.dispose();
    this.leftRing?.dispose();
    this.rightRing?.dispose();
    this.leftAnkleDot?.dispose();
    this.rightAnkleDot?.dispose();
    this.leftMat?.dispose();
    this.rightMat?.dispose();
    this.ballTrailMesh?.dispose();
    this.contactRing?.dispose();
    this.contactMat?.dispose();
    this.skeletonMesh = null;
    this.leftRing = null;
    this.rightRing = null;
    this.leftAnkleDot = null;
    this.rightAnkleDot = null;
    this.leftMat = null;
    this.rightMat = null;
    this.ballTrailMesh = null;
    this.contactRing = null;
    this.contactMat = null;
  }
}
