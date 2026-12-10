import * as THREE from 'three';

export const PITCH_WIDTH = 22;
export const PITCH_LENGTH = 36;
export const SLAB_WIDTH = 24.4;
export const SLAB_LENGTH = 38.4;
export const SLAB_HEIGHT = 0.88;

export interface PitchRig {
  group: THREE.Group;
  dispose: () => void;
}

function createPitchSurfaceTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const width = 2048;
  const height = 2048;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    // 1. Deep Matte Obsidian Base (#07090C — ZERO grey/white floor glare)
    const bgGrad = ctx.createRadialGradient(
      width * 0.5,
      height * 0.5,
      width * 0.06,
      width * 0.5,
      height * 0.5,
      width * 0.68
    );
    bgGrad.addColorStop(0, '#090C10');
    bgGrad.addColorStop(0.6, '#07090C');
    bgGrad.addColorStop(1, '#05070A');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, width, height);

    // 2. Ultra-subtle matte pitch stripes
    const stripeCount = 12;
    const stripeH = height / stripeCount;
    for (let i = 0; i < stripeCount; i++) {
      if (i % 2 === 0) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.008)';
        ctx.fillRect(0, i * stripeH, width, stripeH);
      }
    }

    // 3. Deterministic Matte Micro-Grain
    ctx.fillStyle = 'rgba(232, 207, 160, 0.018)';
    let seed = 1337;
    const rand = (): number => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < 14000; i++) {
      const gx = rand() * width;
      const gy = rand() * height;
      const sz = rand() > 0.75 ? 2 : 1;
      ctx.fillRect(gx, gy, sz, sz);
    }

    // 4. Faint Internal Architectural Tactical Grid (Half-Spaces & Channels)
    const padX = ((SLAB_WIDTH - PITCH_WIDTH) / 2 / SLAB_WIDTH) * width;
    const padY = ((SLAB_LENGTH - PITCH_LENGTH) / 2 / SLAB_LENGTH) * height;
    const pitchW = width - padX * 2;
    const pitchH = height - padY * 2;

    ctx.strokeStyle = 'rgba(212, 175, 55, 0.08)';
    ctx.lineWidth = 2;
    ctx.setLineDash([10, 14]);
    for (let i = 1; i < 5; i++) {
      const x = padX + (pitchW / 5) * i;
      ctx.beginPath();
      ctx.moveTo(x, padY);
      ctx.lineTo(x, padY + pitchH);
      ctx.stroke();
    }
    for (let j = 1; j < 6; j++) {
      if (j === 3) continue; // Halfway line drawn solid below
      const y = padY + (pitchH / 6) * j;
      ctx.beginPath();
      ctx.moveTo(padX, y);
      ctx.lineTo(padX + pitchW, y);
      ctx.stroke();
    }
    ctx.setLineDash([]);

    // 5. Outer Bevel Architectural Hairline around Slab Edge
    ctx.strokeStyle = 'rgba(212, 175, 55, 0.36)';
    ctx.lineWidth = 4;
    ctx.strokeRect(18, 18, width - 36, height - 36);

    // Helper for Luminous Champagne-Gold Pitch Lines (soft halo + razor crisp core)
    const drawGoldLinePath = (drawFn: () => void): void => {
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      // Soft ambient golden bloom halo
      ctx.strokeStyle = 'rgba(212, 175, 55, 0.28)';
      ctx.lineWidth = 18;
      drawFn();
      ctx.stroke();

      // Secondary champagne-gold body
      ctx.strokeStyle = '#D4AF37';
      ctx.lineWidth = 9;
      drawFn();
      ctx.stroke();

      // Razor-sharp warm ivory-gold core
      ctx.strokeStyle = '#F7E7B4';
      ctx.lineWidth = 4;
      drawFn();
      ctx.stroke();
      ctx.restore();
    };

    const cx = width * 0.5;
    const cy = height * 0.5;
    const pxPerWorldX = pitchW / PITCH_WIDTH;
    const pxPerWorldZ = pitchH / PITCH_LENGTH;

    // 6. Pitch Touchlines & Goal Lines
    drawGoldLinePath(() => {
      ctx.beginPath();
      ctx.rect(padX, padY, pitchW, pitchH);
    });

    // 7. Halfway Line
    drawGoldLinePath(() => {
      ctx.beginPath();
      ctx.moveTo(padX, cy);
      ctx.lineTo(padX + pitchW, cy);
    });

    // 8. Center Circle (elliptical in UV space to appear perfectly circular on 24.4 x 38.4 slab!)
    const circleRadiusWorld = 3.8;
    const rxCenter = circleRadiusWorld * pxPerWorldX;
    const ryCenter = circleRadiusWorld * pxPerWorldZ;
    drawGoldLinePath(() => {
      ctx.beginPath();
      ctx.ellipse(cx, cy, rxCenter, ryCenter, 0, 0, Math.PI * 2);
    });

    // Center Spot
    ctx.fillStyle = '#F7E7B4';
    ctx.beginPath();
    ctx.ellipse(cx, cy, 0.32 * pxPerWorldX, 0.32 * pxPerWorldZ, 0, 0, Math.PI * 2);
    ctx.fill();

    // 9. Both 6v6 Penalty Areas, Goal Boxes & Penalty Arcs
    const penW = 12.6 * pxPerWorldX;
    const penH = 5.6 * pxPerWorldZ;
    const goalBoxW = 6.8 * pxPerWorldX;
    const goalBoxH = 2.2 * pxPerWorldZ;
    const penSpotDist = 4.2 * pxPerWorldZ;

    // Top Penalty Area (Attacking end, -Z)
    drawGoldLinePath(() => {
      ctx.beginPath();
      ctx.rect(cx - penW / 2, padY, penW, penH);
      ctx.rect(cx - goalBoxW / 2, padY, goalBoxW, goalBoxH);
    });
    drawGoldLinePath(() => {
      ctx.beginPath();
      ctx.ellipse(
        cx,
        padY + penSpotDist,
        2.5 * pxPerWorldX,
        2.5 * pxPerWorldZ,
        0,
        0.22 * Math.PI,
        0.78 * Math.PI
      );
    });
    ctx.fillStyle = '#F7E7B4';
    ctx.beginPath();
    ctx.ellipse(cx, padY + penSpotDist, 0.25 * pxPerWorldX, 0.25 * pxPerWorldZ, 0, 0, Math.PI * 2);
    ctx.fill();

    // Bottom Penalty Area (Defending end, +Z)
    drawGoldLinePath(() => {
      ctx.beginPath();
      ctx.rect(cx - penW / 2, padY + pitchH - penH, penW, penH);
      ctx.rect(cx - goalBoxW / 2, padY + pitchH - goalBoxH, goalBoxW, goalBoxH);
    });
    drawGoldLinePath(() => {
      ctx.beginPath();
      ctx.ellipse(
        cx,
        padY + pitchH - penSpotDist,
        2.5 * pxPerWorldX,
        2.5 * pxPerWorldZ,
        0,
        1.22 * Math.PI,
        1.78 * Math.PI
      );
    });
    ctx.fillStyle = '#F7E7B4';
    ctx.beginPath();
    ctx.ellipse(
      cx,
      padY + pitchH - penSpotDist,
      0.25 * pxPerWorldX,
      0.25 * pxPerWorldZ,
      0,
      0,
      Math.PI * 2
    );
    ctx.fill();

    // 10. Corner Arcs
    const cornerRx = 0.9 * pxPerWorldX;
    const cornerRy = 0.9 * pxPerWorldZ;
    drawGoldLinePath(() => {
      ctx.beginPath();
      ctx.ellipse(padX, padY, cornerRx, cornerRy, 0, 0, Math.PI * 0.5);
    });
    drawGoldLinePath(() => {
      ctx.beginPath();
      ctx.ellipse(padX + pitchW, padY, cornerRx, cornerRy, 0, Math.PI * 0.5, Math.PI);
    });
    drawGoldLinePath(() => {
      ctx.beginPath();
      ctx.ellipse(padX + pitchW, padY + pitchH, cornerRx, cornerRy, 0, Math.PI, Math.PI * 1.5);
    });
    drawGoldLinePath(() => {
      ctx.beginPath();
      ctx.ellipse(padX, padY + pitchH, cornerRx, cornerRy, 0, Math.PI * 1.5, Math.PI * 2);
    });
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;
  texture.needsUpdate = true;
  return texture;
}

function createOuterGridTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.fillStyle = '#080A0D';
    ctx.fillRect(0, 0, size, size);

    // Subtle architectural tactical grid tile
    ctx.strokeStyle = 'rgba(212, 175, 55, 0.14)';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, size - 2, size - 2);

    ctx.strokeStyle = 'rgba(212, 175, 55, 0.05)';
    ctx.lineWidth = 1;
    for (let i = 1; i < 4; i++) {
      const p = (size / 4) * i;
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, size);
      ctx.moveTo(0, p);
      ctx.lineTo(size, p);
      ctx.stroke();
    }

    // Tiny architectural crosshair at tile intersections
    ctx.strokeStyle = 'rgba(232, 207, 160, 0.28)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, 12);
    ctx.lineTo(0, 0);
    ctx.lineTo(12, 0);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(16, 16);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createMinimalGoal(
  goldFrameMat: THREE.MeshStandardMaterial,
  netWireMat: THREE.MeshBasicMaterial,
  zPos: number,
  facingSign: 1 | -1
): THREE.Group {
  const goal = new THREE.Group();
  const goalW = 5.2;
  const goalH = 1.95;
  const goalD = 1.55;
  const postRadius = 0.075;

  const postGeo = new THREE.CylinderGeometry(postRadius, postRadius, goalH, 14);
  const crossbarGeo = new THREE.CylinderGeometry(postRadius, postRadius, goalW + postRadius * 2, 14);
  const depthBarGeo = new THREE.CylinderGeometry(postRadius * 0.72, postRadius * 0.72, goalD, 10);
  const backBarGeo = new THREE.CylinderGeometry(postRadius * 0.72, postRadius * 0.72, goalW, 10);

  // Left & Right front posts
  const leftPost = new THREE.Mesh(postGeo, goldFrameMat);
  leftPost.position.set(-goalW / 2, goalH / 2, 0);
  const rightPost = new THREE.Mesh(postGeo, goldFrameMat);
  rightPost.position.set(goalW / 2, goalH / 2, 0);

  // Crossbar
  const crossbar = new THREE.Mesh(crossbarGeo, goldFrameMat);
  crossbar.rotation.z = Math.PI / 2;
  crossbar.position.set(0, goalH, 0);

  // Top & Bottom side stanchions
  const zBack = -facingSign * goalD;
  const topLeftDepth = new THREE.Mesh(depthBarGeo, goldFrameMat);
  topLeftDepth.rotation.x = Math.PI / 2;
  topLeftDepth.position.set(-goalW / 2, goalH, zBack / 2);

  const topRightDepth = new THREE.Mesh(depthBarGeo, goldFrameMat);
  topRightDepth.rotation.x = Math.PI / 2;
  topRightDepth.position.set(goalW / 2, goalH, zBack / 2);

  const botLeftDepth = new THREE.Mesh(depthBarGeo, goldFrameMat);
  botLeftDepth.rotation.x = Math.PI / 2;
  botLeftDepth.position.set(-goalW / 2, postRadius, zBack / 2);

  const botRightDepth = new THREE.Mesh(depthBarGeo, goldFrameMat);
  botRightDepth.rotation.x = Math.PI / 2;
  botRightDepth.position.set(goalW / 2, postRadius, zBack / 2);

  // Back top & bottom crossbars + vertical rear posts
  const backTop = new THREE.Mesh(backBarGeo, goldFrameMat);
  backTop.rotation.z = Math.PI / 2;
  backTop.position.set(0, goalH, zBack);

  const backBot = new THREE.Mesh(backBarGeo, goldFrameMat);
  backBot.rotation.z = Math.PI / 2;
  backBot.position.set(0, postRadius, zBack);

  const backLeftPost = new THREE.Mesh(postGeo, goldFrameMat);
  backLeftPost.scale.set(0.75, 1, 0.75);
  backLeftPost.position.set(-goalW / 2, goalH / 2, zBack);

  const backRightPost = new THREE.Mesh(postGeo, goldFrameMat);
  backRightPost.scale.set(0.75, 1, 0.75);
  backRightPost.position.set(goalW / 2, goalH / 2, zBack);

  // Subtle metallic wireframe net lattice (back + roof + sides)
  const netPoints: number[] = [];
  const vDivs = 10;
  const hDivs = 4;
  for (let i = 1; i < vDivs; i++) {
    const x = -goalW / 2 + (goalW / vDivs) * i;
    // Back vertical wire
    netPoints.push(x, 0.08, zBack, x, goalH, zBack);
    // Roof wire
    netPoints.push(x, goalH, 0, x, goalH, zBack);
  }
  for (let j = 1; j < hDivs; j++) {
    const y = (goalH / hDivs) * j;
    netPoints.push(-goalW / 2, y, zBack, goalW / 2, y, zBack);
    netPoints.push(-goalW / 2, y, 0, -goalW / 2, y, zBack);
    netPoints.push(goalW / 2, y, 0, goalW / 2, y, zBack);
  }
  const netGeo = new THREE.BufferGeometry();
  netGeo.setAttribute('position', new THREE.Float32BufferAttribute(netPoints, 3));
  const netLines = new THREE.LineSegments(netGeo, netWireMat);

  goal.add(
    leftPost,
    rightPost,
    crossbar,
    topLeftDepth,
    topRightDepth,
    botLeftDepth,
    botRightDepth,
    backTop,
    backBot,
    backLeftPost,
    backRightPost,
    netLines
  );
  goal.position.set(0, 0, zPos);
  return goal;
}

export function buildLuxuryPitch(maxAnisotropy: number): PitchRig {
  const group = new THREE.Group();
  const textures: THREE.Texture[] = [];
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  // 1. Outer Architectural Studio Grid Floor
  const outerGridTex = createOuterGridTexture(maxAnisotropy);
  textures.push(outerGridTex);
  const outerFloorGeo = new THREE.PlaneGeometry(140, 140);
  const outerFloorMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: outerGridTex,
    roughness: 0.92,
    metalness: 0.08,
  });
  geometries.push(outerFloorGeo);
  materials.push(outerFloorMat);
  const outerFloor = new THREE.Mesh(outerFloorGeo, outerFloorMat);
  outerFloor.rotation.x = -Math.PI / 2;
  outerFloor.position.y = -SLAB_HEIGHT - 0.02;
  group.add(outerFloor);

  // 2. Beveled Dark Obsidian Pitch Slab (Lower plinth + Upper bevelled board)
  const slabSideMat = new THREE.MeshStandardMaterial({
    color: 0x101319,
    roughness: 0.42,
    metalness: 0.55,
  });
  const plinthMat = new THREE.MeshStandardMaterial({
    color: 0x090b0f,
    roughness: 0.68,
    metalness: 0.35,
  });
  const goldTrimMat = new THREE.MeshStandardMaterial({
    color: 0xd4af37,
    emissive: 0x7c5e14,
    emissiveIntensity: 0.48,
    roughness: 0.25,
    metalness: 0.9,
  });
  materials.push(slabSideMat, plinthMat, goldTrimMat);

  const mainSlabGeo = new THREE.BoxGeometry(SLAB_WIDTH, SLAB_HEIGHT * 0.72, SLAB_LENGTH);
  const mainSlab = new THREE.Mesh(mainSlabGeo, slabSideMat);
  mainSlab.position.y = -SLAB_HEIGHT * 0.38;
  geometries.push(mainSlabGeo);
  group.add(mainSlab);

  const plinthGeo = new THREE.BoxGeometry(SLAB_WIDTH + 0.55, SLAB_HEIGHT * 0.28, SLAB_LENGTH + 0.55);
  const plinth = new THREE.Mesh(plinthGeo, plinthMat);
  plinth.position.y = -SLAB_HEIGHT * 0.86;
  geometries.push(plinthGeo);
  group.add(plinth);

  // Subtle recessed champagne-gold metallic accent edge framing the architectural board
  const trimThickness = 0.08;
  const trimY = -0.14;
  const trimFrontBackGeo = new THREE.BoxGeometry(SLAB_WIDTH + 0.14, trimThickness, 0.07);
  const trimSideGeo = new THREE.BoxGeometry(0.07, trimThickness, SLAB_LENGTH + 0.14);
  geometries.push(trimFrontBackGeo, trimSideGeo);

  const trimN = new THREE.Mesh(trimFrontBackGeo, goldTrimMat);
  trimN.position.set(0, trimY, -SLAB_LENGTH / 2 - 0.02);
  const trimS = new THREE.Mesh(trimFrontBackGeo, goldTrimMat);
  trimS.position.set(0, trimY, SLAB_LENGTH / 2 + 0.02);
  const trimW = new THREE.Mesh(trimSideGeo, goldTrimMat);
  trimW.position.set(-SLAB_WIDTH / 2 - 0.02, trimY, 0);
  const trimE = new THREE.Mesh(trimSideGeo, goldTrimMat);
  trimE.position.set(SLAB_WIDTH / 2 + 0.02, trimY, 0);
  group.add(trimN, trimS, trimW, trimE);

  // 3. High-Resolution Pitch Surface Plane (offset y = 0 to eliminate coplanar Z-fighting)
  const pitchTex = createPitchSurfaceTexture(maxAnisotropy);
  textures.push(pitchTex);
  const pitchSurfaceGeo = new THREE.PlaneGeometry(SLAB_WIDTH, SLAB_LENGTH);
  const pitchSurfaceMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: pitchTex,
    roughness: 0.94,
    metalness: 0.05,
  });
  geometries.push(pitchSurfaceGeo);
  materials.push(pitchSurfaceMat);

  const pitchSurface = new THREE.Mesh(pitchSurfaceGeo, pitchSurfaceMat);
  pitchSurface.rotation.x = -Math.PI / 2;
  pitchSurface.position.y = 0.0;
  pitchSurface.receiveShadow = true;
  group.add(pitchSurface);

  // 4. Minimalist 3D Champagne-Gold Wireframe Goals at Both Ends
  const goalFrameMat = new THREE.MeshStandardMaterial({
    color: 0xe6cb7e,
    emissive: 0x6b5114,
    emissiveIntensity: 0.35,
    roughness: 0.24,
    metalness: 0.92,
  });
  const netWireMat = new THREE.MeshBasicMaterial({
    color: 0xd4af37,
    transparent: true,
    opacity: 0.22,
  });
  materials.push(goalFrameMat, netWireMat);

  const northGoal = createMinimalGoal(goalFrameMat, netWireMat, -PITCH_LENGTH / 2, 1);
  const southGoal = createMinimalGoal(goalFrameMat, netWireMat, PITCH_LENGTH / 2, -1);
  group.add(northGoal, southGoal);

  const dispose = (): void => {
    group.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.LineSegments) {
        obj.geometry.dispose();
      }
    });
    for (const g of geometries) g.dispose();
    for (const m of materials) m.dispose();
    for (const t of textures) t.dispose();
  };

  return { group, dispose };
}
