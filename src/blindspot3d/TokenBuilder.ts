import * as THREE from 'three';

export const TOKEN_SCALE = 0.65; // 35% smaller radii per Part 1 visual calibration

export interface PlayerTokenAsset {
  group: THREE.Group;
  capMesh: THREE.Mesh;
  ringMesh: THREE.Mesh;
  notchMat: THREE.MeshStandardMaterial;
  auraGroup?: THREE.Group;
  auraTickMesh?: THREE.Mesh;
  setNumberLabel: (nextLabel: string) => void;
  dispose: () => void;
}

export interface BallAsset {
  group: THREE.Group;
  sphere: THREE.Mesh;
  dispose: () => void;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(size / 2, size / 2, 6, size / 2, size / 2, size / 2);
    grad.addColorStop(0, 'rgba(0, 0, 0, 0.78)');
    grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.36)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Recessed top cap texture:
 * - Gold team: Deep Matte Obsidian Black (#0B0D10) center face with razor-sharp
 *   high-contrast champagne-gold engraved number (#F0D078) so every digit is 100% readable.
 * - Charcoal defenders: Pure matte dark obsidian slate (#101319) with subtle dark recessed ring.
 */
function createTokenCapTexture(
  team: 'gold' | 'charcoal',
  numberLabel: string,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    const cx = size / 2;
    const cy = size / 2;

    if (team === 'gold') {
      // Deep Matte Obsidian Black recessed top face (#0B0D10) — zero glare washout!
      const grad = ctx.createRadialGradient(cx, cy, 18, cx, cy, size * 0.5);
      grad.addColorStop(0, '#101318');
      grad.addColorStop(0.7, '#0B0D10');
      grad.addColorStop(1, '#06080A');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);

      // Hairline recessed champagne-gold inner ring framing the obsidian face
      ctx.strokeStyle = 'rgba(212, 175, 55, 0.65)';
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.arc(cx, cy, 224, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(240, 208, 120, 0.25)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(cx, cy, 206, 0, Math.PI * 2);
      ctx.stroke();

      // Razor-sharp high-contrast champagne-gold engraved jersey number (#F0D078)
      if (numberLabel) {
        const fontSize = numberLabel.length >= 2 ? 235 : 285;
        ctx.font = `900 ${fontSize}px "Cairo", "Inter", system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        // Crisp dark bevel outline for maximum readability at distance
        ctx.lineWidth = 10;
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.9)';
        ctx.strokeText(numberLabel, cx, cy + 12);

        // Luminous engraved champagne-gold fill (#F0D078)
        const numGrad = ctx.createLinearGradient(cx, cy - 110, cx, cy + 110);
        numGrad.addColorStop(0, '#FBE6A6');
        numGrad.addColorStop(0.5, '#F0D078');
        numGrad.addColorStop(1, '#C9A23F');
        ctx.fillStyle = numGrad;
        ctx.fillText(numberLabel, cx, cy + 12);
      }
    } else {
      // Matte dark charcoal slate defender top face
      const grad = ctx.createRadialGradient(cx - 28, cy - 34, 16, cx, cy, size * 0.5);
      grad.addColorStop(0, '#222630');
      grad.addColorStop(0.65, '#13161C');
      grad.addColorStop(1, '#090B0F');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(cx, cy, 218, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(0, 0, 0, 0.65)';
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.arc(cx, cy, 198, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Architectural 3D beveled metallic player token scaled down 35% (TOKEN_SCALE = 0.65)
 * with obsidian recessed center cap + brushed gold outer beveled rim only.
 */
export function buildBeveledPlayerToken(
  team: 'gold' | 'charcoal',
  numberLabel: string,
  hasLeadershipAura: boolean,
  maxAnisotropy: number
): PlayerTokenAsset {
  const group = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  const isGold = team === 'gold';
  const radius = (isGold ? 1.12 : 1.04) * TOKEN_SCALE;
  const height = (isGold ? 0.44 : 0.40) * TOKEN_SCALE;

  // 1. Soft Ground Contact Shadow
  const shadowTex = createContactShadowTexture();
  textures.push(shadowTex);
  const shadowGeo = new THREE.PlaneGeometry(radius * 2.85, radius * 2.85);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.78,
  });
  geometries.push(shadowGeo);
  materials.push(shadowMat);
  const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
  shadowMesh.rotation.x = -Math.PI / 2;
  shadowMesh.position.y = 0.012;
  group.add(shadowMesh);

  // 2. LatheGeometry Beveled Outer Rim ONLY in Brushed Gold (#C9A23F) or Matte Charcoal
  const profile: THREE.Vector2[] = [
    new THREE.Vector2(0.001, 0.0),
    new THREE.Vector2(radius * 1.02, 0.0),
    new THREE.Vector2(radius * 1.04, height * 0.16),
    new THREE.Vector2(radius * 1.0, height * 0.24),
    new THREE.Vector2(radius * 0.98, height * 0.78),
    new THREE.Vector2(radius * 0.89, height * 0.99),
    new THREE.Vector2(radius * 0.81, height * 0.99),
    new THREE.Vector2(radius * 0.78, height * 0.88),
    new THREE.Vector2(0.001, height * 0.88),
  ];
  const bodyGeo = new THREE.LatheGeometry(profile, 44);
  const bodyMat = isGold
    ? new THREE.MeshStandardMaterial({
        color: 0xc9a23f, // Brushed Champagne Gold rim ONLY
        metalness: 0.85,
        roughness: 0.28,
      })
    : new THREE.MeshStandardMaterial({
        color: 0x262a33,
        metalness: 0.35,
        roughness: 0.72,
      });
  geometries.push(bodyGeo);
  materials.push(bodyMat);
  const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  group.add(bodyMesh);

  // 3. Recessed Top Center Face: Deep Matte Obsidian Black (#0B0D10, roughness 0.85, emissiveIntensity 0)
  let currentLabel = numberLabel;
  let capTex = createTokenCapTexture(team, numberLabel, maxAnisotropy);
  textures.push(capTex);
  const capGeo = new THREE.CircleGeometry(radius * 0.80, 44);
  const capMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: capTex,
    roughness: isGold ? 0.85 : 0.86,
    metalness: 0.05,
    emissive: 0x000000,
    emissiveIntensity: 0,
  });
  geometries.push(capGeo);
  materials.push(capMat);
  const capMesh = new THREE.Mesh(capGeo, capMat);
  capMesh.rotation.x = -Math.PI / 2;
  capMesh.position.y = height * 0.895;
  group.add(capMesh);

  // 4. Subtle Outer Champagne-Gold Base Halo Ring (thin crisp line, never blown out)
  const ringGeo = new THREE.RingGeometry(radius * 1.13, radius * 1.24, 48);
  const ringMat = new THREE.MeshBasicMaterial({
    color: isGold ? 0xe6c364 : 0x525866,
    transparent: true,
    opacity: isGold ? 0.76 : 0.2,
    depthWrite: false,
  });
  geometries.push(ringGeo);
  materials.push(ringMat);
  const ringMesh = new THREE.Mesh(ringGeo, ringMat);
  ringMesh.rotation.x = -Math.PI / 2;
  ringMesh.position.y = 0.024;
  group.add(ringMesh);

  // 5. Crisp Subtle Directional Orientation Notch pointing along +Z
  const notchShape = new THREE.Shape();
  const nw = radius * 0.24;
  const nl = radius * 0.34;
  notchShape.moveTo(0, nl);
  notchShape.lineTo(-nw, 0);
  notchShape.lineTo(nw, 0);
  notchShape.closePath();

  const notchGeo = new THREE.ExtrudeGeometry(notchShape, {
    depth: 0.03,
    bevelEnabled: false,
  });
  const notchMat = new THREE.MeshStandardMaterial({
    color: isGold ? 0xf0d078 : 0x5a606e,
    emissive: isGold ? 0x997822 : 0x000000,
    emissiveIntensity: isGold ? 0.35 : 0.0,
    roughness: 0.3,
    metalness: 0.7,
  });
  geometries.push(notchGeo);
  materials.push(notchMat);
  const notchMesh = new THREE.Mesh(notchGeo, notchMat);
  notchMesh.rotation.x = Math.PI / 2;
  notchMesh.position.set(0, 0.048, radius * 1.18);
  group.add(notchMesh);

  // 6. Optional Precision Rotating Leadership Aura for Ball-Carrier (#6 / #1)
  let auraGroup: THREE.Group | undefined;
  let auraTickMesh: THREE.Mesh | undefined;
  if (hasLeadershipAura) {
    auraGroup = new THREE.Group();
    const outerRingGeo = new THREE.RingGeometry(radius * 1.38, radius * 1.45, 56);
    const outerRingMat = new THREE.MeshBasicMaterial({
      color: 0xd4af37,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    geometries.push(outerRingGeo);
    materials.push(outerRingMat);
    const outerRing = new THREE.Mesh(outerRingGeo, outerRingMat);
    outerRing.rotation.x = -Math.PI / 2;
    outerRing.position.y = 0.022;
    auraGroup.add(outerRing);

    const tickGeo = new THREE.RingGeometry(radius * 1.47, radius * 1.61, 40, 1, 0, Math.PI * 0.45);
    const tickMat = new THREE.MeshBasicMaterial({
      color: 0xf5df9c,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    geometries.push(tickGeo);
    materials.push(tickMat);
    auraTickMesh = new THREE.Mesh(tickGeo, tickMat);
    auraTickMesh.rotation.x = -Math.PI / 2;
    auraTickMesh.position.y = 0.026;
    auraGroup.add(auraTickMesh);

    const tick2 = new THREE.Mesh(tickGeo, tickMat);
    tick2.rotation.x = -Math.PI / 2;
    tick2.rotation.z = Math.PI;
    tick2.position.y = 0.026;
    auraGroup.add(tick2);

    group.add(auraGroup);
  }

  const setNumberLabel = (nextLabel: string): void => {
    if (nextLabel === currentLabel) return;
    currentLabel = nextLabel;
    const nextTex = createTokenCapTexture(team, nextLabel, maxAnisotropy);
    capMat.map = nextTex;
    capMat.needsUpdate = true;
    capTex.dispose();
    capTex = nextTex;
  };

  const dispose = (): void => {
    for (const g of geometries) g.dispose();
    for (const m of materials) m.dispose();
    capTex.dispose();
    for (const t of textures) {
      if (t !== capTex) t.dispose();
    }
  };

  return {
    group,
    capMesh,
    ringMesh,
    notchMat,
    auraGroup,
    auraTickMesh,
    setNumberLabel,
    dispose,
  };
}

/**
 * Luxury Metallic Matte-White & Gold-Seam 3D Soccer Ball (scaled to match calibrated tokens).
 */
export function buildLuxuryBall(maxAnisotropy: number): BallAsset {
  const group = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#ECEAE0';
    ctx.fillRect(0, 0, size, size);

    ctx.strokeStyle = '#C9A23F';
    ctx.lineWidth = 4;
    for (let y = 0; y <= size; y += 36) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(size, y);
      ctx.stroke();
    }
    for (let x = 0; x <= size; x += 48) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, size);
      ctx.stroke();
    }

    ctx.fillStyle = '#181C24';
    const spots: [number, number][] = [
      [36, 36],
      [128, 36],
      [220, 36],
      [82, 128],
      [174, 128],
      [36, 218],
      [128, 218],
      [220, 218],
    ];
    for (const [sx, sy] of spots) {
      ctx.beginPath();
      ctx.arc(sx, sy, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#D4AF37';
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }
  }

  const ballTex = new THREE.CanvasTexture(canvas);
  ballTex.colorSpace = THREE.SRGBColorSpace;
  ballTex.anisotropy = Math.min(4, maxAnisotropy);
  ballTex.needsUpdate = true;
  textures.push(ballTex);

  const shadowTex = createContactShadowTexture();
  textures.push(shadowTex);
  const shadowGeo = new THREE.PlaneGeometry(0.95, 0.95);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.72,
  });
  geometries.push(shadowGeo);
  materials.push(shadowMat);
  const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
  shadowMesh.rotation.x = -Math.PI / 2;
  shadowMesh.position.y = 0.015;
  group.add(shadowMesh);

  const sphereGeo = new THREE.SphereGeometry(0.24, 26, 20);
  const sphereMat = new THREE.MeshStandardMaterial({
    map: ballTex,
    roughness: 0.34,
    metalness: 0.25,
  });
  geometries.push(sphereGeo);
  materials.push(sphereMat);
  const sphere = new THREE.Mesh(sphereGeo, sphereMat);
  sphere.castShadow = true;
  sphere.position.y = 0.24;
  group.add(sphere);

  const dispose = (): void => {
    for (const g of geometries) g.dispose();
    for (const m of materials) m.dispose();
    for (const t of textures) t.dispose();
  };

  return { group, sphere, dispose };
}
