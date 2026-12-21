import test from 'node:test';
import assert from 'node:assert/strict';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { Scene } from '@babylonjs/core/scene';
import {
  applyTeamAthleticKitFinish,
  MAYDAN_FACELESS_SKIN_COLOR,
} from './characterRegistry';

test('faceless athlete skin uses a restrained matte natural tint, not porcelain white', () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  const mesh = MeshBuilder.CreateBox('faceless_skin_test_mesh', { size: 1 }, scene);
  const sourceMaterial = new PBRMaterial('midan_body_porcelain_source', scene);
  mesh.material = sourceMaterial;

  const clonedMaterials = applyTeamAthleticKitFinish(
    [mesh],
    'home',
    'faceless_skin_test',
    scene,
    'ST'
  );
  const applied = mesh.material as PBRMaterial;

  assert.notEqual(applied, sourceMaterial);
  assert.equal(applied.albedoColor.toHexString().toUpperCase(), MAYDAN_FACELESS_SKIN_COLOR);
  assert.equal(applied.metallic, 0);
  assert.equal(applied.roughness, 0.82);
  assert.equal(applied.specularIntensity, 0.14);
  assert.equal(applied.emissiveColor.equalsToFloats(0, 0, 0), true);
  assert.equal(applied.clearCoat.isEnabled, false);
  assert.equal(applied.sheen.isEnabled, false);

  for (const material of clonedMaterials) material.dispose(false, false);
  sourceMaterial.dispose(false, false);
  mesh.dispose(false, true);
  scene.dispose();
  engine.dispose();
});
