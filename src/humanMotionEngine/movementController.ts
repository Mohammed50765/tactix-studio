import { Quaternion } from '@babylonjs/core/Maths/math.vector';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { AnimationController } from './animationController';
import { createInitialLocomotionSnapshot, stepHumanLocomotion } from './locomotionMath';
import { FootballDrillId, LocomotionInputState, LocomotionSnapshot } from './types';
import { DEFAULT_MAX_SIMULATION_DELTA_SEC, sanitizeSimulationDeltaSeconds } from './simulationTime';

export interface MovementControllerCallbacks {
  onActionRequested?: (action: 'kick' | 'receive', source: 'keyboard' | 'drill') => void;
  onManualClipClearRequested?: () => void;
}

export class MovementController {
  private snapshot: LocomotionSnapshot = createInitialLocomotionSnapshot();
  private input: LocomotionInputState = {
    forward: false,
    backward: false,
    left: false,
    right: false,
    sprint: false,
    jockey: false,
    targetWaypoint: null,
  };
  private pendingAction: 'kick' | 'receive' | null = null;
  private actionCooldownSec = 0;
  private lastActionType: 'kick' | 'receive' = 'kick';
  private lastDrillActionTriggered: 'kick' | 'receive' | null = null;
  private paused = false;

  private keyDownHandler: ((e: KeyboardEvent) => void) | null = null;
  private keyUpHandler: ((e: KeyboardEvent) => void) | null = null;

  constructor(
    private readonly animationController: AnimationController,
    private readonly callbacks?: MovementControllerCallbacks
  ) {}

  public attachKeyboard(targetWindow: Window): void {
    this.detachKeyboard(targetWindow);

    const isTextInputFocused = (el: EventTarget | null): boolean => {
      if (!el || typeof el !== 'object') return false;
      const candidate = el as { tagName?: unknown; isContentEditable?: unknown };
      if (typeof candidate.tagName !== 'string') return false;
      const tag = candidate.tagName.toLowerCase();
      return tag === 'input' || tag === 'textarea' || tag === 'select' || Boolean(candidate.isContentEditable);
    };

    this.keyDownHandler = (e: KeyboardEvent) => {
      if (isTextInputFocused(e.target)) return;
      const code = e.code;
      let handled = true;
      if (code === 'KeyW' || code === 'ArrowUp') this.input.forward = true;
      else if (code === 'KeyS' || code === 'ArrowDown') this.input.backward = true;
      else if (code === 'KeyA' || code === 'ArrowLeft') this.input.left = true;
      else if (code === 'KeyD' || code === 'ArrowRight') this.input.right = true;
      else if (code === 'ShiftLeft' || code === 'ShiftRight') this.input.sprint = true;
      else if (code === 'AltLeft' || code === 'AltRight') this.input.walk = true;
      else if (code === 'KeyC') this.input.jockey = true;
      else if (code === 'Space') {
        if (!e.repeat) {
          if (this.callbacks?.onActionRequested) {
            this.callbacks.onActionRequested('kick', 'keyboard');
          } else {
            this.triggerAction('kick');
          }
        }
      } else if (code === 'KeyE') {
        if (!e.repeat) {
          if (this.callbacks?.onActionRequested) {
            this.callbacks.onActionRequested('receive', 'keyboard');
          } else {
            this.triggerAction('receive');
          }
        }
      } else {
        handled = false;
      }

      if (handled) {
        if (
          code === 'ArrowUp' ||
          code === 'ArrowDown' ||
          code === 'ArrowLeft' ||
          code === 'ArrowRight' ||
          code === 'Space'
        ) {
          e.preventDefault();
        }
        // Manual directional input switches drill cleanly to free-roam if user steers
        if (
          this.snapshot.activeDrillId !== 'free-roam' &&
          (this.input.forward || this.input.backward || this.input.left || this.input.right)
        ) {
          this.setDrill('free-roam');
        }
        this.input.targetWaypoint = null;
      }
    };

    this.keyUpHandler = (e: KeyboardEvent) => {
      const code = e.code;
      if (code === 'KeyW' || code === 'ArrowUp') this.input.forward = false;
      else if (code === 'KeyS' || code === 'ArrowDown') this.input.backward = false;
      else if (code === 'KeyA' || code === 'ArrowLeft') this.input.left = false;
      else if (code === 'KeyD' || code === 'ArrowRight') this.input.right = false;
      else if (code === 'ShiftLeft' || code === 'ShiftRight') this.input.sprint = false;
      else if (code === 'AltLeft' || code === 'AltRight') this.input.walk = false;
      else if (code === 'KeyC') this.input.jockey = false;
    };

    targetWindow.addEventListener('keydown', this.keyDownHandler);
    targetWindow.addEventListener('keyup', this.keyUpHandler);
  }

  public detachKeyboard(targetWindow: Window): void {
    if (this.keyDownHandler) {
      targetWindow.removeEventListener('keydown', this.keyDownHandler);
      this.keyDownHandler = null;
    }
    if (this.keyUpHandler) {
      targetWindow.removeEventListener('keyup', this.keyUpHandler);
      this.keyUpHandler = null;
    }
  }

  public setWaypoint(x: number, z: number): void {
    // Ignore invalid screen/world coordinates before they enter the locomotion target.
    if (!Number.isFinite(x) || !Number.isFinite(z)) return;
    if (this.snapshot.activeDrillId !== 'free-roam') {
      this.setDrill('free-roam');
    }
    this.input.targetWaypoint = { x, z };
  }

  public setDrill(drillId: FootballDrillId): void {
    this.snapshot = {
      ...this.snapshot,
      activeDrillId: drillId,
      drillTimeSec: 0,
    };
    this.input.targetWaypoint = null;
    this.lastDrillActionTriggered = null;
    this.actionCooldownSec = 0;
    this.animationController.clearManualClipOverride();
    this.callbacks?.onManualClipClearRequested?.();
  }

  public setVirtualInput(patch: Partial<LocomotionInputState>): void {
    this.input = { ...this.input, ...patch };
    if (patch.forward || patch.backward || patch.left || patch.right) {
      this.snapshot = { ...this.snapshot, activeDrillId: 'free-roam' };
      this.input.targetWaypoint = null;
      this.lastDrillActionTriggered = null;
      this.callbacks?.onManualClipClearRequested?.();
    }
  }

  public triggerAction(action: 'kick' | 'receive'): void {
    if (this.callbacks?.onActionRequested) {
      this.callbacks.onActionRequested(action, 'keyboard');
      return;
    }
    this.pendingAction = action;
    this.lastActionType = action;
    this.actionCooldownSec = 0.55;
    this.animationController.triggerOneShot(action);
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
  }

  public reset(): void {
    this.snapshot = createInitialLocomotionSnapshot();
    this.input.targetWaypoint = null;
    this.pendingAction = null;
    this.actionCooldownSec = 0;
    this.lastActionType = 'kick';
    this.lastDrillActionTriggered = null;
    this.animationController.clearManualClipOverride();
    this.animationController.setTargetLocomotionState('idle');
    this.callbacks?.onManualClipClearRequested?.();
  }

  public step(
    dtSec: number,
    characterRoot: TransformNode | null,
    ballNode: TransformNode | null
  ): LocomotionSnapshot {
    // Keep every time-dependent subsystem on the same bounded, finite frame delta.
    // Locomotion already clamps internally; the controller must do so too for cooldowns and ball spin.
    const safeDtSec = sanitizeSimulationDeltaSeconds(
      dtSec,
      DEFAULT_MAX_SIMULATION_DELTA_SEC,
      0.001
    );

    if (!this.paused) {
      if (this.actionCooldownSec > 0) {
        this.actionCooldownSec = Math.max(0, this.actionCooldownSec - safeDtSec);
      }

      const result = stepHumanLocomotion(this.snapshot, this.input, safeDtSec, {
        manualAction: this.pendingAction,
        actionCooldownSec: this.actionCooldownSec,
        lastActionType: this.lastActionType,
      });
      this.pendingAction = null;

      if (result.reachedWaypoint) {
        this.input.targetWaypoint = null;
      }

      if (result.actionTriggered && this.snapshot.activeDrillId !== 'free-roam') {
        if (
          result.actionTriggered !== this.lastDrillActionTriggered &&
          this.actionCooldownSec <= 0
        ) {
          this.actionCooldownSec = 0.55;
          this.lastActionType = result.actionTriggered;
          this.lastDrillActionTriggered = result.actionTriggered;
          if (this.callbacks?.onActionRequested) {
            this.callbacks.onActionRequested(result.actionTriggered, 'drill');
          } else {
            this.animationController.triggerOneShot(result.actionTriggered);
          }
        }
      } else {
        this.lastDrillActionTriggered = null;
        if (!this.callbacks?.onActionRequested) {
          this.animationController.setTargetLocomotionState(result.snapshot.locomotionState);
        }
      }

      this.snapshot = result.snapshot;
    }

    if (characterRoot) {
      characterRoot.position.x = this.snapshot.x;
      characterRoot.position.z = this.snapshot.z;
      const headingRad = (this.snapshot.headingDeg * Math.PI) / 180;
      characterRoot.rotationQuaternion = Quaternion.RotationYawPitchRoll(headingRad, 0, 0);
    }

    if (ballNode) {
      ballNode.position.set(this.snapshot.ballX, this.snapshot.ballY, this.snapshot.ballZ);
      const ballSpeed = Math.hypot(this.snapshot.ballVx, this.snapshot.ballVz);
      if (ballSpeed > 0.1 && safeDtSec > 0 && !this.paused) {
        ballNode.rotate(
          ballNode.forward,
          (ballSpeed / 0.115) * safeDtSec * 0.35
        );
      }
    }

    return this.snapshot;
  }

  public getSnapshot(): LocomotionSnapshot {
    return this.snapshot;
  }

  public getWaypoint(): { x: number; z: number } | null {
    return this.input.targetWaypoint;
  }
}
