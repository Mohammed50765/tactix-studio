import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import { PlayerRole, TeamSide } from './types';

export interface CharacterProfileSpec {
  id: string;
  displayName: string;
  modelUrl: string;
  licenseLabel: string;
  targetHeightM: number;
  isDefault: boolean;
  notes: string;
}

/**
 * Pluggable character registry so humanoid assets can be swapped without modifying
 * locomotion, Foot IK, ball interaction, or multi-player tactical scenarios.
 */
export const VERIFIED_CHARACTER_PROFILES: CharacterProfileSpec[] = [
  {
    id: 'midan-faceless-pro',
    displayName: 'MIDAN Faceless Pro Athlete (67-Bone Skinned + Quaternius CC0 + CMU Mocap)',
    modelUrl: '/assets/human-motion/midan-player.glb',
    licenseLabel: 'MAYDAN Character / Xbot MIT Rig + Quaternius CC0 + CMU Mocap',
    targetHeightM: 1.8,
    isDefault: true,
    notes:
      'Human-proportioned faceless pro footballer with a smooth featureless head, natural matte skin finish, 5 GPU-skinned meshes (Body, Jersey, Shorts, Socks, Boots), 2K PBR kit textures, and 67-bone Mixamo skeleton.'
  },
  {
    id: 'xbot-maydan-skinned',
    displayName: 'Xbot Baseline Skinned Athlete (MIT)',
    modelUrl: '/assets/human-motion/Xbot.glb',
    licenseLabel: 'MIT License (mrdoob/three.js Xbot.glb)',
    targetHeightM: 1.8,
    isDefault: false,
    notes:
      '67-bone Mixamo-convention humanoid, 2 GPU-skinned meshes (JOINTS_0/WEIGHTS_0), Android-safe poly budget.',
  },
];

export const MAYDAN_FACELESS_SKIN_COLOR = '#B98D72';

export interface TeamKitPalette {
  bodyHex: string;
  accentHex: string;
  ringHex: string;
  badgeBgHex: string;
  badgeTextHex: string;
}

export const MAYDAN_TEAM_KITS: Record<TeamSide, TeamKitPalette> = {
  home: {
    bodyHex: '#1D2330', // Lifted Broadcast Obsidian Charcoal
    accentHex: '#F5C518', // Metallic MAYDAN Gold Trim & Joints
    ringHex: '#F5C518',
    badgeBgHex: '#0F141D',
    badgeTextHex: '#F5C518',
  },
  away: {
    bodyHex: '#8C1D2C', // Deep Crimson Away Kit
    accentHex: '#FF3B4E', // Vivid Broadcast Red Trim & Joints
    ringHex: '#FF3B4E',
    badgeBgHex: '#240E13',
    badgeTextHex: '#F8FAFC',
  },
};

export const MAYDAN_GK_KITS: Record<TeamSide, TeamKitPalette> = {
  home: {
    bodyHex: '#117A65', // Emerald Teal Goalkeeper Kit
    accentHex: '#F5C518', // Metallic MAYDAN Gold Trim
    ringHex: '#2ECC71',
    badgeBgHex: '#0A2520',
    badgeTextHex: '#F5C518',
  },
  away: {
    bodyHex: '#C87F0A', // Amber Gold Away Goalkeeper Kit
    accentHex: '#1A2230', // Obsidian Trim
    ringHex: '#F59E0B',
    badgeBgHex: '#291B05',
    badgeTextHex: '#FEF3C7',
  },
};

export function resolveKitPalette(team: TeamSide, role?: PlayerRole): TeamKitPalette {
  return role === 'GK' ? MAYDAN_GK_KITS[team] : MAYDAN_TEAM_KITS[team];
}

/**
 * Clones and applies team-coded athletic PBR materials so multi-player instances share base geometry
 * while keeping Home (Black/Gold MIDAN) vs Away (Deep Crimson) team differentiation, distinct
 * Goalkeeper kits, and the iconic matte porcelain faceless body across all players.
 */
export function applyTeamAthleticKitFinish(
  meshes: AbstractMesh[],
  team: TeamSide,
  instanceTag: string,
  scene: Scene,
  role?: PlayerRole
): PBRMaterial[] {
  const isGk = role === 'GK';
  const kit = resolveKitPalette(team, role);
  const materialCache = new Map<string, PBRMaterial>();

  for (const m of meshes) {
    const mat = m.material;
    if (!(mat instanceof PBRMaterial)) continue;
    const origName = mat.name.toLowerCase();

    // 1) Authentic MIDAN 5-material skinned character
    if (origName.startsWith('midan_')) {
      const isSkinBody = origName.includes('body_porcelain');
      const isBoots = origName.includes('boots_white');
      const isJersey = origName.includes('jersey_kit');
      const isShorts = origName.includes('shorts_kit');
      const isSocks = origName.includes('socks_kit');

      const cacheKey = `${origName}_${team}_${isGk ? 'gk' : 'of'}_${instanceTag}`;
      let cloned = materialCache.get(cacheKey);
      if (!cloned) {
        cloned = mat.clone(cacheKey) as PBRMaterial;
        if (isSkinBody) {
          // Keep the head completely featureless, but use a restrained natural skin finish
          // instead of bright porcelain white so the athlete reads as human rather than mannequin.
          cloned.albedoColor = Color3.FromHexString(MAYDAN_FACELESS_SKIN_COLOR);
          cloned.emissiveColor = Color3.Black();
          cloned.metallic = 0;
          cloned.roughness = 0.82;
          cloned.specularIntensity = 0.14;
          cloned.clearCoat.isEnabled = false;
          cloned.sheen.isEnabled = false;
        } else if (isBoots) {
          cloned.albedoColor = new Color3(1, 1, 1);
          cloned.emissiveColor = Color3.Black();
          cloned.metallic = Math.min(cloned.metallic ?? 0.35, 0.45);
          cloned.roughness = 0.28;
          cloned.directIntensity = 1.25;
          cloned.sheen.isEnabled = false;
        } else if (isGk && team === 'home') {
          // Home Goalkeeper: distinct Emerald-Teal with crisp direct-lit readability
          if (isJersey) {
            cloned.albedoColor = Color3.FromHexString('#1FA88A');
            cloned.emissiveColor = Color3.FromHexString('#0D5C4B').scale(0.35);
          } else if (isSocks) {
            cloned.albedoColor = Color3.FromHexString('#16856D');
            cloned.emissiveColor = Color3.FromHexString('#0A4539').scale(0.3);
          } else if (isShorts) {
            cloned.albedoColor = Color3.FromHexString('#122A28');
            cloned.emissiveColor = Color3.Black();
          }
          cloned.metallic = Math.min(cloned.metallic ?? 0.55, 0.55);
          cloned.directIntensity = 1.35;
          cloned.sheen.isEnabled = false;
        } else if (isGk && team === 'away') {
          // Away Goalkeeper: warm Amber-Gold with dark trim
          if (isJersey) {
            cloned.albedoColor = Color3.FromHexString('#F0A52B');
            cloned.emissiveColor = Color3.FromHexString('#7A4D08').scale(0.32);
          } else if (isSocks) {
            cloned.albedoColor = Color3.FromHexString('#D88B14');
            cloned.emissiveColor = Color3.FromHexString('#633C06').scale(0.28);
          } else if (isShorts) {
            cloned.albedoColor = Color3.FromHexString('#261F14');
            cloned.emissiveColor = Color3.Black();
          }
          cloned.metallic = Math.min(cloned.metallic ?? 0.55, 0.55);
          cloned.directIntensity = 1.35;
          cloned.sheen.isEnabled = false;
        } else if (team === 'home') {
          // PURE UNTOUCHED 2K black-and-gold kit: pure white multiplier preserves vibrant metallic gold #F5C518
          cloned.albedoColor = new Color3(1, 1, 1);
          cloned.emissiveColor = Color3.Black();
          cloned.sheen.isEnabled = false;
          cloned.metallic = Math.min(cloned.metallic ?? 0.55, 0.55);
          cloned.directIntensity = 1.35;
        } else {
          // Away Crimson Kit: distinct crimson team differentiation without muddy dark overrides
          if (isJersey) {
            cloned.albedoColor = Color3.FromHexString('#E65363');
            cloned.emissiveColor = Color3.FromHexString('#6E1420').scale(0.42);
          } else if (isSocks) {
            cloned.albedoColor = Color3.FromHexString('#D94858');
            cloned.emissiveColor = Color3.FromHexString('#5E121D').scale(0.38);
          } else if (isShorts) {
            cloned.albedoColor = Color3.FromHexString('#7A222E');
            cloned.emissiveColor = Color3.FromHexString('#360D14').scale(0.32);
          }
          cloned.metallic = Math.min(cloned.metallic ?? 0.55, 0.55);
          cloned.directIntensity = 1.35;
          cloned.sheen.isEnabled = false;
        }
        materialCache.set(cacheKey, cloned);
      }
      m.material = cloned;
      continue;
    }

    // 2) Legacy Xbot fallback support
    const isJoint = origName.includes('joints');
    const isBody = origName.includes('highlimbs') || origName.includes('beta');
    if (!isJoint && !isBody) continue;

    const cacheKey = isJoint
      ? `joint_${team}_${isGk ? 'gk' : 'of'}_${instanceTag}`
      : `body_${team}_${isGk ? 'gk' : 'of'}_${instanceTag}`;
    let cloned = materialCache.get(cacheKey);
    if (!cloned) {
      cloned = mat.clone(cacheKey) as PBRMaterial;
      if (isJoint) {
        cloned.albedoColor = Color3.FromHexString(kit.accentHex);
        cloned.metallic = 0.65;
        cloned.roughness = 0.34;
      } else {
        cloned.albedoColor = Color3.FromHexString(kit.bodyHex);
        cloned.metallic = 0.16;
        cloned.roughness = 0.54;
      }
      // Subtle rim/emissive readability against dark stadium turf
      cloned.emissiveColor = Color3.FromHexString(isJoint ? kit.accentHex : kit.bodyHex).scale(
        isJoint ? 0.16 : 0.11
      );
      materialCache.set(cacheKey, cloned);
    }
    m.material = cloned;
  }

  // Ensure scene reference stays cleanly tracked
  void scene;
  return Array.from(materialCache.values());
}

/**
 * Re-tints already-cloned MIDAN or Xbot PBR materials in place when a player's role switches
 * (e.g., toggling GK vs outfield in Motion Lab) without allocating duplicate materials.
 */
export function retintActorKitMaterials(
  meshes: AbstractMesh[],
  team: TeamSide,
  role: PlayerRole
): void {
  const isGk = role === 'GK';
  const kit = resolveKitPalette(team, role);
  for (const m of meshes) {
    const mat = m.material;
    if (!(mat instanceof PBRMaterial)) continue;
    const lower = mat.name.toLowerCase();
    if (lower.startsWith('midan_')) {
      const isJersey = lower.includes('jersey_kit');
      const isShorts = lower.includes('shorts_kit');
      const isSocks = lower.includes('socks_kit');
      if (!isJersey && !isShorts && !isSocks) continue;
      if (isGk && team === 'home') {
        if (isJersey) {
          mat.albedoColor = Color3.FromHexString('#1FA88A');
          mat.emissiveColor = Color3.FromHexString('#0D5C4B').scale(0.35);
        } else if (isSocks) {
          mat.albedoColor = Color3.FromHexString('#16856D');
          mat.emissiveColor = Color3.FromHexString('#0A4539').scale(0.3);
        } else {
          mat.albedoColor = Color3.FromHexString('#122A28');
          mat.emissiveColor = Color3.Black();
        }
        mat.metallic = Math.min(mat.metallic ?? 0.55, 0.55);
        mat.directIntensity = 1.35;
        mat.sheen.isEnabled = false;
      } else if (isGk && team === 'away') {
        if (isJersey) {
          mat.albedoColor = Color3.FromHexString('#F0A52B');
          mat.emissiveColor = Color3.FromHexString('#7A4D08').scale(0.32);
        } else if (isSocks) {
          mat.albedoColor = Color3.FromHexString('#D88B14');
          mat.emissiveColor = Color3.FromHexString('#633C06').scale(0.28);
        } else {
          mat.albedoColor = Color3.FromHexString('#261F14');
          mat.emissiveColor = Color3.Black();
        }
        mat.metallic = Math.min(mat.metallic ?? 0.55, 0.55);
        mat.directIntensity = 1.35;
        mat.sheen.isEnabled = false;
      } else if (team === 'home') {
        mat.albedoColor = new Color3(1, 1, 1);
        mat.emissiveColor = Color3.Black();
        mat.sheen.isEnabled = false;
        mat.metallic = Math.min(mat.metallic ?? 0.55, 0.55);
        mat.directIntensity = 1.35;
      } else {
        if (isJersey) {
          mat.albedoColor = Color3.FromHexString('#E65363');
          mat.emissiveColor = Color3.FromHexString('#6E1420').scale(0.42);
        } else if (isSocks) {
          mat.albedoColor = Color3.FromHexString('#D94858');
          mat.emissiveColor = Color3.FromHexString('#5E121D').scale(0.38);
        } else {
          mat.albedoColor = Color3.FromHexString('#7A222E');
          mat.emissiveColor = Color3.FromHexString('#360D14').scale(0.32);
        }
        mat.metallic = Math.min(mat.metallic ?? 0.55, 0.55);
        mat.directIntensity = 1.35;
        mat.sheen.isEnabled = false;
      }
    } else if (lower.startsWith('joint_')) {
      mat.albedoColor = Color3.FromHexString(kit.accentHex);
      mat.emissiveColor = Color3.FromHexString(kit.accentHex).scale(0.16);
    } else if (lower.startsWith('body_')) {
      mat.albedoColor = Color3.FromHexString(kit.bodyHex);
      mat.emissiveColor = Color3.FromHexString(kit.bodyHex).scale(0.11);
    }
  }
}

/**
 * Creates a clean, unobtrusive tactical ground halo + jersey number/role indicator
 * attached to the player's world anchor (keeps Obsidian & Gold MAYDAN broadcast identity).
 */
export function createPlayerTacticalBadge(params: {
  scene: Scene;
  parent: TransformNode;
  actorId: string;
  jerseyNumber: number;
  role: PlayerRole;
  team: TeamSide;
  showOverheadBadge: boolean;
  backNumberParent: TransformNode;
}): {
  groundRing: Mesh;
  overheadPlate: Mesh | null;
  setVisibility: (showRing: boolean, showOverheadPlate: boolean) => void;
  dispose: () => void;
} {
  const { scene, parent, actorId, jerseyNumber, role, team, showOverheadBadge } = params;
  const kit = resolveKitPalette(team, role);

  const ring = MeshBuilder.CreateTorus(
    `actor_ring_${actorId}`,
    { diameter: 0.78, thickness: 0.032, tessellation: 24 },
    scene
  );
  ring.parent = parent;
  ring.position.set(0, 0.025, 0);
  ring.isPickable = false;

  const ringMat = new StandardMaterial(`mat_actor_ring_${actorId}`, scene);
  ringMat.diffuseColor = Color3.FromHexString(kit.ringHex);
  ringMat.emissiveColor = Color3.FromHexString(kit.ringHex).scale(0.65);
  ringMat.disableLighting = true;
  ring.material = ringMat;

  let backNumberPlate: Mesh | null = null;
  let backNumberTexture: DynamicTexture | null = null;
  let backNumberMaterial: StandardMaterial | null = null;

  // NullEngine-based Node tests do not expose a canvas implementation. Keep the
  // production decal enabled in browsers while allowing the no-canvas test rig to load.
  const supportsDynamicTexture =
    typeof OffscreenCanvas !== 'undefined' || typeof document !== 'undefined';
  if (supportsDynamicTexture) {
    // Actor forward is +Z; yawing the plane 180° makes its normal face out through the back (-Z).
    backNumberPlate = MeshBuilder.CreatePlane(
      `actor_back_number_${actorId}`,
      { width: 0.28, height: 0.28 },
      scene
    );
    backNumberPlate.parent = params.backNumberParent;
    backNumberPlate.position.set(0, 1.43, -0.145);
    backNumberPlate.rotation.y = Math.PI;
    backNumberPlate.isPickable = false;

    backNumberTexture = new DynamicTexture(
      `tex_back_number_${actorId}`,
      { width: 512, height: 512 },
      scene,
      true
    );
    const numberCtx = backNumberTexture.getContext() as unknown as CanvasRenderingContext2D;
    numberCtx.clearRect(0, 0, 512, 512);
    numberCtx.textAlign = 'center';
    numberCtx.textBaseline = 'middle';
    numberCtx.font = 'bold 270px sans-serif';
    numberCtx.lineJoin = 'round';
    numberCtx.lineWidth = 22;
    numberCtx.strokeStyle = kit.accentHex;
    numberCtx.fillStyle = kit.badgeTextHex;
    const numberText = String(Math.max(1, Math.min(99, Math.round(jerseyNumber))));
    numberCtx.strokeText(numberText, 256, 258);
    numberCtx.fillText(numberText, 256, 258);
    backNumberTexture.hasAlpha = true;
    backNumberTexture.update();

    backNumberMaterial = new StandardMaterial(`mat_back_number_${actorId}`, scene);
    backNumberMaterial.diffuseTexture = backNumberTexture;
    backNumberMaterial.emissiveTexture = backNumberTexture;
    backNumberMaterial.useAlphaFromDiffuseTexture = true;
    backNumberMaterial.disableLighting = true;
    backNumberMaterial.backFaceCulling = false;
    backNumberPlate.material = backNumberMaterial;
  }

  let plate: Mesh | null = null;
  let tex: DynamicTexture | null = null;
  let plateMat: StandardMaterial | null = null;

  if (showOverheadBadge) {
    plate = MeshBuilder.CreatePlane(
      `actor_badge_${actorId}`,
      { width: 0.66, height: 0.3 },
      scene
    );
    plate.parent = parent;
    plate.position.set(0, 2.08, 0);
    plate.billboardMode = Mesh.BILLBOARDMODE_ALL;
    plate.isPickable = false;

    tex = new DynamicTexture(`tex_badge_${actorId}`, { width: 192, height: 96 }, scene, true);
    const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
    ctx.clearRect(0, 0, 192, 96);
    ctx.fillStyle = kit.badgeBgHex;
    ctx.beginPath();
    ctx.roundRect(6, 10, 180, 76, 16);
    ctx.fill();
    ctx.strokeStyle = kit.ringHex;
    ctx.lineWidth = 4;
    ctx.stroke();

    ctx.fillStyle = kit.badgeTextHex;
    ctx.font = 'bold 34px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`#${jerseyNumber} ${role}`, 96, 50);
    tex.hasAlpha = true;
    tex.update();

    plateMat = new StandardMaterial(`mat_badge_${actorId}`, scene);
    plateMat.diffuseTexture = tex;
    plateMat.emissiveTexture = tex;
    plateMat.useAlphaFromDiffuseTexture = true;
    plateMat.disableLighting = true;
    plateMat.backFaceCulling = false;
    plate.material = plateMat;
  }

  return {
    groundRing: ring,
    overheadPlate: plate,
    setVisibility: (showRing: boolean, showOverheadPlate: boolean) => {
      if (!ring.isDisposed()) ring.isVisible = showRing;
      if (plate && !plate.isDisposed()) plate.isVisible = showOverheadPlate;
    },
    dispose: () => {
      ring.dispose();
      ringMat.dispose();
      backNumberPlate?.dispose();
      backNumberTexture?.dispose();
      backNumberMaterial?.dispose();
      plate?.dispose();
      tex?.dispose();
      plateMat?.dispose();
    },
  };
}
