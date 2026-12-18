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

export interface TeamKitPalette {
  bodyHex: string;
  accentHex: string;
  ringHex: string;
  badgeBgHex: string;
  badgeTextHex: string;
}

export const MAYDAN_TEAM_KITS: Record<TeamSide, TeamKitPalette> = {
  home: {
    bodyHex: '#1A2230', // Obsidian Slate Jersey/Kit
    accentHex: '#D4AF37', // Metallic MAYDAN Gold Trim & Joints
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

/**
 * Clones and applies team-coded athletic PBR materials so multi-player instances share base geometry
 * while keeping Home (Black/Gold MIDAN) vs Away (Deep Crimson) team differentiation and preserving
 * the smooth, naturally shaded featureless body and clean white boots across all players.
 */
export function applyTeamAthleticKitFinish(
  meshes: AbstractMesh[],
  team: TeamSide,
  instanceTag: string,
  scene: Scene
): PBRMaterial[] {
  const kit = MAYDAN_TEAM_KITS[team];
  const materialCache = new Map<string, PBRMaterial>();

  for (const m of meshes) {
    const mat = m.material;
    if (!(mat instanceof PBRMaterial)) continue;
    const origName = mat.name.toLowerCase();

    // 1) Authentic MIDAN 5-material skinned character
    if (origName.startsWith('midan_')) {
      const isPorcelainBody = origName.includes('body_porcelain');
      const isBoots = origName.includes('boots_white');
      const isJersey = origName.includes('jersey_kit');
      const isShorts = origName.includes('shorts_kit');
      const isSocks = origName.includes('socks_kit');

      const cacheKey = `${origName}_${team}_${instanceTag}`;
      let cloned = materialCache.get(cacheKey);
      if (!cloned) {
        cloned = mat.clone(cacheKey) as PBRMaterial;
        if (isPorcelainBody) {
          // Keep the deliberately blank face, but shade the full human body with natural matte skin
          // rather than white plastic/porcelain. Existing 2K texture detail remains intact.
          cloned.albedoColor = Color3.FromHexString('#C18B6B');
          cloned.metallic = 0.0;
          cloned.roughness = 0.72;
          cloned.specularIntensity = 0.18;
          cloned.environmentIntensity = 0.42;
          cloned.emissiveColor = Color3.FromHexString('#000000');
        } else if (isBoots) {
          cloned.albedoColor = Color3.FromHexString('#FFFFFF');
          cloned.metallic = 0.14;
          cloned.roughness = 0.34;
          cloned.emissiveColor = Color3.FromHexString('#F1F5F9').scale(0.06);
        } else if (team === 'home') {
          // Preserve authentic black & gold MIDAN texture colors untouched
          cloned.albedoColor = Color3.FromHexString('#FFFFFF');
          cloned.emissiveColor = isJersey
            ? Color3.FromHexString('#1E1B14').scale(0.18)
            : Color3.FromHexString('#12151C').scale(0.14);
        } else {
          // Away Crimson Kit: lift dark fabric into rich crimson while preserving crest/trim legibility
          if (isJersey) {
            cloned.albedoColor = Color3.FromHexString('#E65363');
            cloned.emissiveColor = Color3.FromHexString('#6E1420').scale(0.68);
          } else if (isSocks) {
            cloned.albedoColor = Color3.FromHexString('#D94858');
            cloned.emissiveColor = Color3.FromHexString('#5E121D').scale(0.62);
          } else if (isShorts) {
            cloned.albedoColor = Color3.FromHexString('#7A222E');
            cloned.emissiveColor = Color3.FromHexString('#360D14').scale(0.55);
          }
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

    const cacheKey = isJoint ? `joint_${team}_${instanceTag}` : `body_${team}_${instanceTag}`;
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
}): {
  groundRing: Mesh;
  overheadPlate: Mesh | null;
  dispose: () => void;
} {
  const { scene, parent, actorId, jerseyNumber, role, team, showOverheadBadge } = params;
  const kit = MAYDAN_TEAM_KITS[team];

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
    dispose: () => {
      ring.dispose();
      ringMat.dispose();
      plate?.dispose();
      tex?.dispose();
      plateMat?.dispose();
    },
  };
}
