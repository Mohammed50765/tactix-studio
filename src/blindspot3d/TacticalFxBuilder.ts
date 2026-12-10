import * as THREE from 'three';
import { EPISODE_01, type EpisodeConfig } from './episodes';
import { type BlindSpotFrameState } from './timeline';

export interface TacticalFxRig {
  group: THREE.Group;
  setEpisode: (episode: EpisodeConfig) => void;
  update: (state: BlindSpotFrameState) => void;
  dispose: () => void;
}

/**
 * Moody dark charcoal perimeter smoke wisps (#040608 - #141922) — zero grey haze wash.
 */
function createDarkPerimeterSmokeTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    let seed = 4209;
    const rand = (): number => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    for (let i = 0; i < 44; i++) {
      const ang = rand() * Math.PI * 2;
      const rad = size * (0.28 + rand() * 0.24);
      const cx = size * 0.5 + Math.cos(ang) * rad;
      const cy = size * 0.5 + Math.sin(ang) * rad;
      const r = size * (0.14 + rand() * 0.18);
      const alpha = 0.24 + rand() * 0.24;
      const grad = ctx.createRadialGradient(cx, cy, r * 0.08, cx, cy, r);
      grad.addColorStop(0, `rgba(4, 6, 8, ${alpha})`);
      grad.addColorStop(0.55, `rgba(12, 16, 22, ${alpha * 0.6})`);
      grad.addColorStop(1, 'rgba(4, 6, 8, 0.0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

function createRadialZoneTexture(
  innerRgba: string,
  midRgba: string,
  ringRgba: string
): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const cx = size / 2;
    const cy = size / 2;
    ctx.clearRect(0, 0, size, size);

    const grad = ctx.createRadialGradient(cx, cy, 12, cx, cy, 240);
    grad.addColorStop(0, innerRgba);
    grad.addColorStop(0.62, midRgba);
    grad.addColorStop(0.88, ringRgba);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    ctx.strokeStyle = ringRgba;
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.arc(cx, cy, 214, 0, Math.PI * 2);
    ctx.stroke();

    ctx.setLineDash([18, 16]);
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(cx, cy, 158, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createCurvedArrowGroup(
  points: THREE.Vector3[],
  material: THREE.MeshStandardMaterial
): { group: THREE.Group; geometries: THREE.BufferGeometry[] } {
  const group = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];

  const curve = new THREE.CatmullRomCurve3(points);
  const tubeGeo = new THREE.TubeGeometry(curve, 24, 0.08, 8, false);
  geometries.push(tubeGeo);
  const tubeMesh = new THREE.Mesh(tubeGeo, material);
  group.add(tubeMesh);

  const tipPos = curve.getPoint(1);
  const tangent = curve.getTangent(1).normalize();
  const coneGeo = new THREE.ConeGeometry(0.24, 0.56, 12);
  geometries.push(coneGeo);
  const coneMesh = new THREE.Mesh(coneGeo, material);
  coneMesh.position.copy(tipPos);
  coneMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tangent);
  group.add(coneMesh);

  return { group, geometries };
}

function createBeamShaderMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uProgress: { value: 0 },
      uOpacity: { value: 0 },
      uTime: { value: 0 },
      uColorCore: { value: new THREE.Color('#F5DC8B') },
      uColorEdge: { value: new THREE.Color('#D4AF37') },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uProgress;
      uniform float uOpacity;
      uniform float uTime;
      uniform vec3 uColorCore;
      uniform vec3 uColorEdge;
      varying vec2 vUv;

      void main() {
        float headMask = 1.0 - smoothstep(uProgress - 0.05, uProgress + 0.01, vUv.x);
        if (headMask <= 0.001 || uOpacity <= 0.001) discard;

        float pulsePos = fract(uTime * 0.95);
        float pulseDist = abs(vUv.x - pulsePos);
        float pulse = exp(-pulseDist * 14.0) * 0.95;

        float tipDist = abs(vUv.x - uProgress);
        float tipFlare = exp(-tipDist * 20.0) * step(uProgress, 0.995) * 0.85;

        vec3 col = mix(uColorEdge, uColorCore, clamp(0.45 + pulse + tipFlare, 0.0, 1.0));
        float alpha = headMask * uOpacity * (0.76 + pulse * 0.3 + tipFlare * 0.35);
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 1.0));
      }
    `,
  });
}

export function buildTacticalFx(initialEpisode: EpisodeConfig = EPISODE_01): TacticalFxRig {
  const group = new THREE.Group();
  const staticGeometries: THREE.BufferGeometry[] = [];
  const dynamicGeometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  // =========================================================================
  // 1. DYNAMIC FOG OF DECISION VEIL (True deep obsidian contrast outside vision cone)
  // =========================================================================
  const fogVeilGeo = new THREE.PlaneGeometry(42, 58);
  const fogVeilMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uOrigin: { value: new THREE.Vector2(-2.4, 6.8) },
      uConeDir: { value: new THREE.Vector2(0.8, -0.5) },
      uConeHalfAngle: { value: 0.45 },
      uConeRange: { value: 18.0 },
      uFogOpacity: { value: 1.0 },
      uRevealRadius: { value: 12.5 },
      uTime: { value: 0.0 },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform vec2 uOrigin;
      uniform vec2 uConeDir;
      uniform float uConeHalfAngle;
      uniform float uConeRange;
      uniform float uFogOpacity;
      uniform float uRevealRadius;
      uniform float uTime;
      varying vec3 vWorldPos;

      void main() {
        if (uFogOpacity <= 0.004) discard;

        vec2 rel = vWorldPos.xz - uOrigin;
        float dist = length(rel);
        vec2 dir = dist > 0.001 ? rel / dist : uConeDir;

        float cosAng = dot(dir, normalize(uConeDir));
        float ang = acos(clamp(cosAng, -1.0, 1.0));

        float coneAngularClear = 1.0 - smoothstep(uConeHalfAngle * 0.6, uConeHalfAngle * 1.15, ang);
        float coneRangeClear = 1.0 - smoothstep(uConeRange * 0.72, uConeRange * 1.18, dist);
        float localHaloClear = 1.0 - smoothstep(1.6, 3.6, dist);

        float dissolveClear = 1.0 - smoothstep(uRevealRadius - 3.6, uRevealRadius + 2.4, dist);
        float dissolveWave = smoothstep(uRevealRadius - 2.6, uRevealRadius, dist) *
                             (1.0 - smoothstep(uRevealRadius, uRevealRadius + 2.4, dist)) *
                             step(13.2, uRevealRadius);

        float visibility = max(max(coneAngularClear * coneRangeClear, localHaloClear), dissolveClear * (1.0 - uFogOpacity * 0.95));

        // Deep obsidian darkness veil (#040608) dimming outside pitch lines cleanly
        float darkAlpha = (1.0 - visibility) * 0.64 * uFogOpacity;
        float mist = 0.5 + 0.5 * sin(vWorldPos.x * 0.35 + uTime * 0.35) * cos(vWorldPos.z * 0.28 - uTime * 0.25);
        vec3 fogColor = mix(vec3(0.015, 0.022, 0.032), vec3(0.03, 0.038, 0.05), mist * 0.55);

        vec3 finalCol = fogColor + vec3(0.83, 0.68, 0.22) * dissolveWave * 0.28;
        float finalAlpha = clamp(darkAlpha + dissolveWave * 0.2 * uFogOpacity, 0.0, 0.72);

        gl_FragColor = vec4(finalCol, finalAlpha);
      }
    `,
  });
  staticGeometries.push(fogVeilGeo);
  materials.push(fogVeilMat);
  const fogVeilMesh = new THREE.Mesh(fogVeilGeo, fogVeilMat);
  fogVeilMesh.rotation.x = -Math.PI / 2;
  fogVeilMesh.position.y = 0.045;
  group.add(fogVeilMesh);

  // =========================================================================
  // 2. MOODY DARK CHARCOAL PERIMETER SMOKE CLOUDS (#040608) — ZERO GREY HAZE
  // =========================================================================
  const smokeTex = createDarkPerimeterSmokeTexture();
  textures.push(smokeTex);
  const smokeLayers: {
    mesh: THREE.Mesh;
    mat: THREE.MeshBasicMaterial;
    baseX: number;
    baseZ: number;
    speedX: number;
    speedZ: number;
    baseOpacity: number;
  }[] = [];
  const smokeConfigs = [
    { y: 0.4, w: 38, h: 52, speedX: 0.2, speedZ: -0.14, opacity: 0.78 },
    { y: 0.9, w: 44, h: 58, speedX: -0.14, speedZ: 0.17, opacity: 0.65 },
  ];
  for (const cfg of smokeConfigs) {
    const geo = new THREE.PlaneGeometry(cfg.w, cfg.h);
    const mat = new THREE.MeshBasicMaterial({
      map: smokeTex,
      color: 0xffffff,
      transparent: true,
      opacity: cfg.opacity,
      depthWrite: false,
    });
    staticGeometries.push(geo);
    materials.push(mat);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(0, cfg.y, -1.5);
    group.add(mesh);
    smokeLayers.push({
      mesh,
      mat,
      baseX: 0,
      baseZ: -1.5,
      speedX: cfg.speedX,
      speedZ: cfg.speedZ,
      baseOpacity: cfg.opacity,
    });
  }

  // =========================================================================
  // 3. SLEEK WARM CHAMPAGNE-GOLD TRANSLUCENT VISION CONE (Never blinding white)
  // =========================================================================
  const coneLength = 16.5;
  const coneWidth = 14.4;
  const coneGeo = new THREE.PlaneGeometry(coneWidth, coneLength, 1, 1);
  coneGeo.rotateX(-Math.PI / 2);
  coneGeo.translate(0, 0, coneLength / 2);
  const coneMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uIntensity: { value: 1.0 },
      uSpread: { value: 0.72 },
      uTime: { value: 0.0 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uIntensity;
      uniform float uSpread;
      uniform float uTime;
      varying vec2 vUv;

      void main() {
        if (uIntensity <= 0.004) discard;
        float dist = vUv.y;
        float lateral = abs(vUv.x - 0.5) * 2.0;

        float maxHalfWidth = mix(0.05, clamp(uSpread * 1.24, 0.2, 0.96), dist);
        float edgeMask = 1.0 - smoothstep(maxHalfWidth * 0.55, maxHalfWidth, lateral);
        float longitudinal = smoothstep(0.0, 0.07, dist) * pow(1.0 - dist, 1.22);

        // Crisp slender champagne-gold boundary beams
        float rimBeam = exp(-abs(lateral - maxHalfWidth * 0.88) * 26.0) * (1.0 - dist * 0.85) * 0.42;

        float shimmer = 0.94 + 0.06 * sin(uTime * 2.2 - dist * 5.0);
        vec3 goldInner = vec3(0.96, 0.84, 0.50);
        vec3 goldOuter = vec3(0.84, 0.69, 0.23);
        vec3 col = mix(goldOuter, goldInner, (1.0 - dist) * 0.72);

        // Warm champagne-gold translucent beam (crisp against matte obsidian, never blinding white)
        float alpha = (edgeMask * longitudinal * 0.27 + rimBeam * 0.34) * uIntensity * shimmer;
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.32));
      }
    `,
  });
  staticGeometries.push(coneGeo);
  materials.push(coneMat);
  const visionConeMesh = new THREE.Mesh(coneGeo, coneMat);
  visionConeMesh.position.y = 0.06;
  group.add(visionConeMesh);

  // =========================================================================
  // 4. OPTION A DASHED GOLD LINE (#6 -> #2, visible 0.5s - 13.2s)
  // =========================================================================
  const dashCount = 13;
  const optionADashes: THREE.Mesh[] = [];
  const dashGeo = new THREE.BoxGeometry(0.13, 0.03, 0.55);
  const dashMat = new THREE.MeshStandardMaterial({
    color: 0xf0d078,
    emissive: 0xd4af37,
    emissiveIntensity: 0.9,
    transparent: true,
    opacity: 0,
    roughness: 0.3,
    metalness: 0.5,
  });
  staticGeometries.push(dashGeo);
  materials.push(dashMat);
  const optionAGroup = new THREE.Group();
  for (let i = 0; i < dashCount; i++) {
    const mesh = new THREE.Mesh(dashGeo, dashMat);
    mesh.position.y = 0.075;
    optionADashes.push(mesh);
    optionAGroup.add(mesh);
  }
  group.add(optionAGroup);

  // =========================================================================
  // 5. SIDELINE CRIMSON TRAP ZONE + 3 CONVERGING RED ARROWS + 3D CRIMSON "✕"
  // =========================================================================
  const crimsonZoneTex = createRadialZoneTexture(
    'rgba(201, 42, 42, 0.40)',
    'rgba(201, 42, 42, 0.22)',
    'rgba(255, 68, 68, 0.92)'
  );
  textures.push(crimsonZoneTex);
  const trapZoneGeo = new THREE.PlaneGeometry(5.6, 5.6);
  const trapZoneMat = new THREE.MeshBasicMaterial({
    map: crimsonZoneTex,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  staticGeometries.push(trapZoneGeo);
  materials.push(trapZoneMat);
  const trapZoneMesh = new THREE.Mesh(trapZoneGeo, trapZoneMat);
  trapZoneMesh.rotation.x = -Math.PI / 2;
  group.add(trapZoneMesh);

  const crimsonArrowMat = new THREE.MeshStandardMaterial({
    color: 0xd92626,
    emissive: 0xc21818,
    emissiveIntensity: 1.05,
    transparent: true,
    opacity: 0,
    roughness: 0.32,
    metalness: 0.2,
  });
  materials.push(crimsonArrowMat);

  const trapCrossGroup = new THREE.Group();
  const crossBarGeo = new THREE.BoxGeometry(1.75, 0.14, 0.32);
  const crossMat = new THREE.MeshStandardMaterial({
    color: 0xff3b3b,
    emissive: 0xd91c1c,
    emissiveIntensity: 1.35,
    transparent: true,
    opacity: 0,
    roughness: 0.25,
    metalness: 0.2,
  });
  staticGeometries.push(crossBarGeo);
  materials.push(crossMat);
  const bar1 = new THREE.Mesh(crossBarGeo, crossMat);
  bar1.rotation.y = Math.PI / 4;
  const bar2 = new THREE.Mesh(crossBarGeo, crossMat);
  bar2.rotation.y = -Math.PI / 4;
  trapCrossGroup.add(bar1, bar2);
  trapCrossGroup.visible = false;
  group.add(trapCrossGroup);

  // =========================================================================
  // 6. PHASE 5 BAIT HIGHLIGHT + OPENING & REVEAL OPTION B CURVED PREVIEW
  // =========================================================================
  const baitRingGeo = new THREE.RingGeometry(1.05, 1.24, 48);
  const baitRingMat = new THREE.MeshBasicMaterial({
    color: 0xff5252,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  staticGeometries.push(baitRingGeo);
  materials.push(baitRingMat);
  const baitRingMesh = new THREE.Mesh(baitRingGeo, baitRingMat);
  baitRingMesh.rotation.x = -Math.PI / 2;
  baitRingMesh.position.y = 0.08;
  group.add(baitRingMesh);

  const ghostMat = new THREE.MeshBasicMaterial({
    color: 0xf2d479,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  materials.push(ghostMat);

  // =========================================================================
  // 7. PHASE 6 DYNAMIC TENSION TETHER + CURVED GOLD BEAM + LASER PASS TO #10
  // =========================================================================
  const tetherGeo = new THREE.CylinderGeometry(0.055, 0.055, 1, 10, 1, false);
  tetherGeo.rotateX(Math.PI / 2);
  const tetherMat = new THREE.MeshStandardMaterial({
    color: 0xf7e19c,
    emissive: 0xd4af37,
    emissiveIntensity: 1.15,
    transparent: true,
    opacity: 0,
    roughness: 0.25,
    metalness: 0.5,
  });
  staticGeometries.push(tetherGeo);
  materials.push(tetherMat);
  const tetherMesh = new THREE.Mesh(tetherGeo, tetherMat);
  tetherMesh.visible = false;
  group.add(tetherMesh);

  const optionBBeamMat = createBeamShaderMaterial();
  const pass10BeamMat = createBeamShaderMaterial();
  materials.push(optionBBeamMat, pass10BeamMat);

  // =========================================================================
  // 8. LUMINOUS GOLDEN TARGET ZONES AROUND #8 AND #10
  // =========================================================================
  const goldZoneTex = createRadialZoneTexture(
    'rgba(212, 175, 55, 0.30)',
    'rgba(212, 175, 55, 0.14)',
    'rgba(244, 214, 128, 0.90)'
  );
  textures.push(goldZoneTex);
  const targetZoneGeo = new THREE.PlaneGeometry(4.6, 4.6);
  const targetZone8Mat = new THREE.MeshBasicMaterial({
    map: goldZoneTex,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const targetZone10Mat = new THREE.MeshBasicMaterial({
    map: goldZoneTex,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  staticGeometries.push(targetZoneGeo);
  materials.push(targetZone8Mat, targetZone10Mat);

  const targetZone8Mesh = new THREE.Mesh(targetZoneGeo, targetZone8Mat);
  targetZone8Mesh.rotation.x = -Math.PI / 2;
  targetZone8Mesh.position.y = 0.065;
  group.add(targetZone8Mesh);

  const targetZone10Mesh = new THREE.Mesh(targetZoneGeo, targetZone10Mat);
  targetZone10Mesh.rotation.x = -Math.PI / 2;
  targetZone10Mesh.position.y = 0.065;
  group.add(targetZone10Mesh);

  // =========================================================================
  // 9. 47s FLAGSHIP FX: 4+4 BLOCK TETHERS, MAGNETIC BEAMS, HOLD AURA, DECOY, SEPARATION, 3m BRACKET, GHOST TRAIL
  // =========================================================================
  const blockTetherPairs: Array<[keyof BlindSpotFrameState['tokens'], keyof BlindSpotFrameState['tokens']]> = [
    ['d5', 'd1'],
    ['d1', 'd2'],
    ['d2', 'd6'],
    ['d7', 'd3'],
    ['d3', 'd4'],
    ['d4', 'd8'],
    ['d5', 'd7'],
    ['d1', 'd3'],
    ['d2', 'd4'],
    ['d6', 'd8'],
  ];
  const blockTetherPositions = new Float32Array(blockTetherPairs.length * 6);
  const blockTetherGeo = new THREE.BufferGeometry();
  blockTetherGeo.setAttribute('position', new THREE.BufferAttribute(blockTetherPositions, 3));
  const blockTetherMat = new THREE.LineBasicMaterial({
    color: 0xc95252,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  staticGeometries.push(blockTetherGeo);
  materials.push(blockTetherMat);
  const blockTetherLines = new THREE.LineSegments(blockTetherGeo, blockTetherMat);
  blockTetherLines.visible = false;
  group.add(blockTetherLines);

  // 3 Magnetic Attraction Beams pulling d1, d2, d5 toward #10
  const magneticGroup = new THREE.Group();
  const magShaftGeo = new THREE.CylinderGeometry(0.055, 0.055, 1, 10);
  magShaftGeo.rotateX(Math.PI / 2);
  const magHeadGeo = new THREE.ConeGeometry(0.18, 0.42, 12);
  magHeadGeo.rotateX(Math.PI / 2);
  const magMat = new THREE.MeshStandardMaterial({
    color: 0xf7df94,
    emissive: 0xd4af37,
    emissiveIntensity: 1.15,
    transparent: true,
    opacity: 0,
    roughness: 0.25,
    metalness: 0.55,
  });
  staticGeometries.push(magShaftGeo, magHeadGeo);
  materials.push(magMat);
  const magneticBeams: Array<{
    defenderId: 'd1' | 'd2' | 'd5';
    shaft: THREE.Mesh;
    head: THREE.Mesh;
  }> = [];
  for (const defenderId of ['d1', 'd2', 'd5'] as const) {
    const shaft = new THREE.Mesh(magShaftGeo, magMat);
    const head = new THREE.Mesh(magHeadGeo, magMat);
    magneticGroup.add(shaft, head);
    magneticBeams.push({ defenderId, shaft, head });
  }
  magneticGroup.visible = false;
  group.add(magneticGroup);

  // CR7 Hold Aura (18-21s)
  const holdRingGeo = new THREE.RingGeometry(0.95, 1.14, 48);
  const holdGoldMat = new THREE.MeshBasicMaterial({
    color: 0xf5df9c,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const holdCrimsonMat = new THREE.MeshBasicMaterial({
    color: 0xd94848,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  staticGeometries.push(holdRingGeo);
  materials.push(holdGoldMat, holdCrimsonMat);
  const holdCr7Ring = new THREE.Mesh(holdRingGeo, holdGoldMat);
  holdCr7Ring.rotation.x = -Math.PI / 2;
  holdCr7Ring.position.y = 0.085;
  holdCr7Ring.visible = false;
  const holdCbRing = new THREE.Mesh(holdRingGeo, holdCrimsonMat);
  holdCbRing.rotation.x = -Math.PI / 2;
  holdCbRing.position.y = 0.085;
  holdCbRing.visible = false;
  group.add(holdCr7Ring, holdCbRing);

  // Decoy Sprint Dashed Gold Line (#7 forward near-post decoy)
  const decoyDashCount = 9;
  const decoyDashes: THREE.Mesh[] = [];
  const decoyDashMat = new THREE.MeshStandardMaterial({
    color: 0xf0d078,
    emissive: 0xd4af37,
    emissiveIntensity: 0.95,
    transparent: true,
    opacity: 0,
    roughness: 0.3,
    metalness: 0.5,
  });
  materials.push(decoyDashMat);
  const decoyGroup = new THREE.Group();
  for (let i = 0; i < decoyDashCount; i++) {
    const mesh = new THREE.Mesh(dashGeo, decoyDashMat);
    mesh.scale.set(0.85, 1, 0.72);
    mesh.position.y = 0.085;
    decoyDashes.push(mesh);
    decoyGroup.add(mesh);
  }
  decoyGroup.visible = false;
  group.add(decoyGroup);

  // Solid Luminous Gold Separation Arrow (#7 snapping back toward penalty spot)
  const sepArrowGroup = new THREE.Group();
  const sepShaftGeo = new THREE.CylinderGeometry(0.075, 0.075, 1, 12);
  sepShaftGeo.rotateX(Math.PI / 2);
  const sepHeadGeo = new THREE.ConeGeometry(0.24, 0.54, 14);
  sepHeadGeo.rotateX(Math.PI / 2);
  const sepMat = new THREE.MeshStandardMaterial({
    color: 0xffe89e,
    emissive: 0xe6c364,
    emissiveIntensity: 1.25,
    transparent: true,
    opacity: 0,
    roughness: 0.2,
    metalness: 0.55,
  });
  staticGeometries.push(sepShaftGeo, sepHeadGeo);
  materials.push(sepMat);
  const sepShaftMesh = new THREE.Mesh(sepShaftGeo, sepMat);
  const sepHeadMesh = new THREE.Mesh(sepHeadGeo, sepMat);
  sepArrowGroup.add(sepShaftMesh, sepHeadMesh);
  sepArrowGroup.visible = false;
  group.add(sepArrowGroup);

  // 3m Glowing Measurement Bracket
  const bracketPositions = new Float32Array(6 * 3); // 3 line segments = 6 vertices
  const bracketGeo = new THREE.BufferGeometry();
  bracketGeo.setAttribute('position', new THREE.BufferAttribute(bracketPositions, 3));
  const bracketMat = new THREE.LineBasicMaterial({
    color: 0xf7e19c,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  staticGeometries.push(bracketGeo);
  materials.push(bracketMat);
  const bracketLines = new THREE.LineSegments(bracketGeo, bracketMat);
  bracketLines.visible = false;
  group.add(bracketLines);

  // CR7 Ghost Ring + Faint Trail Back to Decoy Spot
  const cr7GhostRingGeo = new THREE.RingGeometry(0.45, 0.62, 36);
  const cr7GhostRingMat = new THREE.MeshBasicMaterial({
    color: 0xe8cfa0,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  staticGeometries.push(cr7GhostRingGeo);
  materials.push(cr7GhostRingMat);
  const cr7GhostRing = new THREE.Mesh(cr7GhostRingGeo, cr7GhostRingMat);
  cr7GhostRing.rotation.x = -Math.PI / 2;
  cr7GhostRing.position.y = 0.07;
  cr7GhostRing.visible = false;
  group.add(cr7GhostRing);

  const cr7GhostLinePositions = new Float32Array(6);
  const cr7GhostLineGeo = new THREE.BufferGeometry();
  cr7GhostLineGeo.setAttribute('position', new THREE.BufferAttribute(cr7GhostLinePositions, 3));
  const cr7GhostLineMat = new THREE.LineBasicMaterial({
    color: 0xe8cfa0,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  staticGeometries.push(cr7GhostLineGeo);
  materials.push(cr7GhostLineMat);
  const cr7GhostLine = new THREE.LineSegments(cr7GhostLineGeo, cr7GhostLineMat);
  cr7GhostLine.visible = false;
  group.add(cr7GhostLine);

  // =========================================================================
  // DYNAMIC EPISODE-SPECIFIC PATH CONTAINER (Rebuilt cleanly on setEpisode)
  // =========================================================================
  const dynamicGroup = new THREE.Group();
  group.add(dynamicGroup);

  let trapArrowsGroup: THREE.Group = new THREE.Group();
  let ghostTubeMesh: THREE.Mesh | null = null;
  let optionBBeamMesh: THREE.Mesh | null = null;
  let pass10BeamMesh: THREE.Mesh | null = null;
  let activeEpisode: EpisodeConfig = initialEpisode;

  const clearDynamicGeometries = (): void => {
    while (dynamicGroup.children.length > 0) {
      const child = dynamicGroup.children[0];
      if (child) dynamicGroup.remove(child);
    }
    for (const g of dynamicGeometries) g.dispose();
    dynamicGeometries.length = 0;
  };

  const buildEpisodePaths = (ep: EpisodeConfig): void => {
    clearDynamicGeometries();
    activeEpisode = ep;

    const init = ep.initialPositions;
    const trap = ep.trapTargets;
    const sol = ep.solutionTargets;

    // Sideline trap center & 3 converging crimson arrows
    trapZoneMesh.position.set(trap.p2End.x - 0.3, 0.065, trap.p2End.z - 0.1);

    trapArrowsGroup = new THREE.Group();
    const arrowSpecs: THREE.Vector3[][] = [
      [
        new THREE.Vector3(init.d1.x, 0.14, init.d1.z),
        new THREE.Vector3(
          (init.d1.x + trap.d1End.x) * 0.5,
          0.14,
          (init.d1.z + trap.d1End.z) * 0.5 + 0.5
        ),
        new THREE.Vector3(trap.p2End.x - 1.45, 0.14, trap.p2End.z + 0.35),
      ],
      [
        new THREE.Vector3(init.d2.x, 0.14, init.d2.z),
        new THREE.Vector3(
          (init.d2.x + trap.d2End.x) * 0.5 - 0.3,
          0.14,
          (init.d2.z + trap.d2End.z) * 0.5
        ),
        new THREE.Vector3(trap.p2End.x - 1.15, 0.14, trap.p2End.z - 0.85),
      ],
      [
        new THREE.Vector3(init.d3.x, 0.14, init.d3.z),
        new THREE.Vector3(
          (init.d3.x + trap.d3End.x) * 0.5 + 0.2,
          0.14,
          (init.d3.z + trap.d3End.z) * 0.5
        ),
        new THREE.Vector3(trap.p2End.x - 0.25, 0.14, trap.p2End.z - 1.45),
      ],
    ];
    for (const pts of arrowSpecs) {
      const { group: ag, geometries: ageos } = createCurvedArrowGroup(pts, crimsonArrowMat);
      dynamicGeometries.push(...ageos);
      trapArrowsGroup.add(ag);
    }
    trapArrowsGroup.visible = false;
    dynamicGroup.add(trapArrowsGroup);

    // Opening (0.5-3.0s) & Reveal (17.5-26.5s) Option B curved golden preview (#6 -> #8)
    const ghostCurve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(init.p6.x + 0.35, 0.085, init.p6.z - 0.35),
      new THREE.Vector3(sol.optionBControl.x, 0.085, sol.optionBControl.z),
      new THREE.Vector3(init.p8.x, 0.085, init.p8.z + 0.25)
    );
    const ghostTubeGeo = new THREE.TubeGeometry(ghostCurve, 36, 0.085, 8, false);
    dynamicGeometries.push(ghostTubeGeo);
    ghostTubeMesh = new THREE.Mesh(ghostTubeGeo, ghostMat);
    dynamicGroup.add(ghostTubeMesh);

    // Phase 6 / Ch 7 curved golden beam:
    // For messi-cr7-47s, build a high parabolic 3D golden ribbon cross from #6 wing -> #7 inside box!
    const isMessiCr7 = ep.choreography === 'messi-cr7-47s';
    const optionBCurve = isMessiCr7
      ? new THREE.QuadraticBezierCurve3(
          new THREE.Vector3(sol.p6Bait.x - 0.4, 0.25, sol.p6Bait.z - 0.1),
          new THREE.Vector3(sol.optionBControl.x, 2.38, sol.optionBControl.z),
          new THREE.Vector3(sol.p8Pocket.x + 0.3, 0.26, sol.p8Pocket.z)
        )
      : new THREE.QuadraticBezierCurve3(
          new THREE.Vector3(sol.p6Bait.x + 0.35, 0.12, sol.p6Bait.z - 0.35),
          new THREE.Vector3(sol.optionBControl.x, 0.18, sol.optionBControl.z),
          new THREE.Vector3(sol.p8Pocket.x, 0.12, sol.p8Pocket.z + 0.3)
        );
    const optionBBeamGeo = new THREE.TubeGeometry(optionBCurve, 48, isMessiCr7 ? 0.12 : 0.135, 10, false);
    dynamicGeometries.push(optionBBeamGeo);
    optionBBeamMesh = new THREE.Mesh(optionBBeamGeo, optionBBeamMat);
    dynamicGroup.add(optionBBeamMesh);

    // Phase 6 / Ch 3 one-touch laser pass:
    // For messi-cr7-47s, fire sharp golden laser through-ball from #10 (trap.p2End) -> #11 (sol.p10Surge)
    const pass10Curve = isMessiCr7
      ? new THREE.QuadraticBezierCurve3(
          new THREE.Vector3(trap.p2End.x + 0.35, 0.14, trap.p2End.z - 0.35),
          new THREE.Vector3(
            (trap.p2End.x + sol.p10Surge.x) * 0.5 + 0.35,
            0.18,
            (trap.p2End.z + sol.p10Surge.z) * 0.5
          ),
          new THREE.Vector3(sol.p10Surge.x + 0.25, 0.14, sol.p10Surge.z + 0.3)
        )
      : new THREE.QuadraticBezierCurve3(
          new THREE.Vector3(sol.p8Pocket.x, 0.12, sol.p8Pocket.z - 0.2),
          new THREE.Vector3(
            (sol.p8Pocket.x + sol.p10Surge.x) * 0.5 + 0.4,
            0.16,
            (sol.p8Pocket.z + sol.p10Surge.z) * 0.5
          ),
          new THREE.Vector3(sol.p10Surge.x + 0.25, 0.12, sol.p10Surge.z + 0.35)
        );
    const pass10Geo = new THREE.TubeGeometry(pass10Curve, 36, 0.135, 10, false);
    dynamicGeometries.push(pass10Geo);
    pass10BeamMesh = new THREE.Mesh(pass10Geo, pass10BeamMat);
    dynamicGroup.add(pass10BeamMesh);
  };

  buildEpisodePaths(initialEpisode);

  // =========================================================================
  // FRAME UPDATE
  // =========================================================================
  const update = (state: BlindSpotFrameState): void => {
    const t = state.timeSec;
    const p6 = state.tokens.p6;
    const p2 = state.tokens.p2;
    const p8 = state.tokens.p8;
    const p10 = state.tokens.p10;
    const d2 = state.tokens.d2;

    // 1. Fog of Decision Veil & Dark Charcoal Perimeter Smoke
    const fogU = fogVeilMat.uniforms;
    if (fogU.uOrigin) fogU.uOrigin.value.set(p6.x, p6.z);
    if (fogU.uConeDir) {
      fogU.uConeDir.value.set(Math.sin(state.visionConeYaw), Math.cos(state.visionConeYaw));
    }
    if (fogU.uConeHalfAngle) fogU.uConeHalfAngle.value = state.visionConeSpread * 0.62;
    if (fogU.uFogOpacity) fogU.uFogOpacity.value = state.fogOpacity;
    if (fogU.uRevealRadius) fogU.uRevealRadius.value = state.fogRevealRadius;
    if (fogU.uTime) fogU.uTime.value = t;
    fogVeilMesh.visible = state.fogOpacity > 0.005;

    for (const layer of smokeLayers) {
      layer.mesh.visible = state.fogOpacity > 0.005;
      layer.mat.opacity = layer.baseOpacity * state.fogOpacity;
      layer.mesh.position.x = layer.baseX + Math.sin(t * layer.speedX) * 1.4;
      layer.mesh.position.z = layer.baseZ + Math.cos(t * layer.speedZ) * 1.1;
    }

    // 2. Warm Champagne-Gold Translucent Vision / Scanning Cone
    const coneOrigin = state.tokens[state.visionConeOriginId];
    visionConeMesh.visible = state.visionConeIntensity > 0.005;
    visionConeMesh.position.set(coneOrigin.x, 0.06, coneOrigin.z);
    visionConeMesh.rotation.y = state.visionConeYaw;
    const coneU = coneMat.uniforms;
    if (coneU.uIntensity) coneU.uIntensity.value = state.visionConeIntensity;
    if (coneU.uSpread) coneU.uSpread.value = state.visionConeSpread;
    if (coneU.uTime) coneU.uTime.value = t;

    // 3. Option A Dashed Line (#6 -> #2)
    optionAGroup.visible = state.optionADashOpacity > 0.005 && state.optionADashProgress > 0.01;
    dashMat.opacity = state.optionADashOpacity * 0.92;
    if (optionAGroup.visible) {
      const startX = p6.x;
      const startZ = p6.z;
      const endX = p2.x;
      const endZ = p2.z;
      const yaw = Math.atan2(endX - startX, endZ - startZ);
      for (let i = 0; i < dashCount; i++) {
        const dash = optionADashes[i];
        if (!dash) continue;
        const frac = (i + 0.5) / dashCount;
        const visibleDash = frac <= state.optionADashProgress && frac > 0.11 && frac < 0.9;
        dash.visible = visibleDash;
        if (visibleDash) {
          dash.position.set(
            startX + (endX - startX) * frac,
            0.075,
            startZ + (endZ - startZ) * frac
          );
          dash.rotation.y = yaw;
        }
      }
    }

    // 4. Crimson Sideline Trap Zone + 3 Converging Arrows + 3D Crimson "✕"
    const trapVis = state.trapZoneIntensity > 0.005;
    trapZoneMesh.visible = trapVis;
    trapArrowsGroup.visible = trapVis;
    if (trapVis) {
      const pulse = 1 + Math.sin(state.trapPulsePhase) * 0.065;
      trapZoneMesh.scale.set(pulse, pulse, 1);
      trapZoneMat.opacity = state.trapZoneIntensity * (0.78 + 0.16 * Math.sin(state.trapPulsePhase));
      crimsonArrowMat.opacity = state.trapZoneIntensity * 0.92;
    }

    trapCrossGroup.visible = state.trapCrossIntensity > 0.01;
    if (trapCrossGroup.visible) {
      const bounce = 0.72 + state.trapCrossIntensity * 0.28;
      trapCrossGroup.position.set(
        activeEpisode.trapTargets.p2End.x - 0.1,
        1.12 + Math.sin(t * 4.5) * 0.07,
        activeEpisode.trapTargets.p2End.z
      );
      trapCrossGroup.scale.setScalar(bounce);
      crossMat.opacity = state.trapCrossIntensity * 0.96;
    }

    // 5. Phase 5 Bait Highlight & Opening/Reveal Option B Curved Preview
    baitRingMesh.visible = state.baitHighlightIntensity > 0.01;
    if (baitRingMesh.visible) {
      baitRingMesh.position.set(p2.x, 0.08, p2.z);
      const bp = 1 + Math.sin(t * 5.0) * 0.1;
      baitRingMesh.scale.set(bp, bp, 1);
      baitRingMat.opacity = state.baitHighlightIntensity * 0.82;
    }

    if (ghostTubeMesh) {
      ghostTubeMesh.visible = state.centralGhostGlow > 0.01;
      ghostMat.opacity = state.centralGhostGlow * (0.36 + 0.1 * Math.sin(t * 4.0));
    }

    // 6. Phase 6 Dynamic Tension Tether (#6 <-> D2)
    tetherMesh.visible = state.tensionTetherOpacity > 0.01 && state.tensionTetherProgress > 0.02;
    if (tetherMesh.visible) {
      const dx = d2.x - p6.x;
      const dz = d2.z - p6.z;
      const fullLen = Math.hypot(dx, dz);
      const curLen = Math.max(0.05, fullLen * state.tensionTetherProgress);
      const midX = p6.x + (dx * state.tensionTetherProgress) / 2;
      const midZ = p6.z + (dz * state.tensionTetherProgress) / 2;
      tetherMesh.position.set(midX, 0.22, midZ);
      tetherMesh.scale.set(1, 1, curLen);
      tetherMesh.rotation.y = Math.atan2(dx, dz);
      tetherMat.opacity = state.tensionTetherOpacity * 0.88;
    }

    // 7. Phase 6 Curved Gold Beam (#6 -> #8) & Laser Pass (#8 -> #10)
    if (optionBBeamMesh) {
      optionBBeamMesh.visible = state.optionBBeamOpacity > 0.01 && state.optionBBeamProgress > 0.01;
      const bU = optionBBeamMat.uniforms;
      if (bU.uProgress) bU.uProgress.value = state.optionBBeamProgress;
      if (bU.uOpacity) bU.uOpacity.value = state.optionBBeamOpacity;
      if (bU.uTime) bU.uTime.value = t;
    }

    if (pass10BeamMesh) {
      pass10BeamMesh.visible = state.passTo10Opacity > 0.01 && state.passTo10Progress > 0.01;
      const pU = pass10BeamMat.uniforms;
      if (pU.uProgress) pU.uProgress.value = state.passTo10Progress;
      if (pU.uOpacity) pU.uOpacity.value = state.passTo10Opacity;
      if (pU.uTime) pU.uTime.value = t;
    }

    // 8. Luminous Target Zones Around #8 and #10
    targetZone8Mesh.visible = state.targetZone8Intensity > 0.01;
    if (targetZone8Mesh.visible) {
      targetZone8Mesh.position.set(p8.x, 0.065, p8.z);
      const s8 = 0.85 + state.targetZone8Intensity * 0.2 + Math.sin(t * 3.8) * 0.04;
      targetZone8Mesh.scale.set(s8, s8, 1);
      targetZone8Mat.opacity = state.targetZone8Intensity * 0.82;
    }

    targetZone10Mesh.visible = state.targetZone10Intensity > 0.01;
    if (targetZone10Mesh.visible) {
      const isMessi = state.choreography === 'messi-cr7-47s';
      const zone10X = isMessi ? state.vacatedSpacePos.x : p10.x;
      const zone10Z = isMessi ? state.vacatedSpacePos.z : p10.z;
      targetZone10Mesh.position.set(zone10X, 0.065, zone10Z);
      const s10 = 0.88 + state.targetZone10Intensity * 0.24 + Math.sin(t * 4.2) * 0.04;
      targetZone10Mesh.scale.set(isMessi ? s10 * 1.48 : s10, isMessi ? s10 * 1.68 : s10, 1);
      targetZone10Mat.opacity = state.targetZone10Intensity * (isMessi ? 0.94 : 0.88);
    }

    // 9. 47s Flagship Choreography FX Updates
    blockTetherLines.visible = state.defensiveBlockTetherOpacity > 0.01;
    if (blockTetherLines.visible) {
      blockTetherMat.opacity = state.defensiveBlockTetherOpacity * 0.72;
      const posAttr = blockTetherGeo.getAttribute('position') as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      for (let i = 0; i < blockTetherPairs.length; i++) {
        const pair = blockTetherPairs[i];
        if (!pair) continue;
        const ta = state.tokens[pair[0]];
        const tb = state.tokens[pair[1]];
        const offset = i * 6;
        arr[offset] = ta.x;
        arr[offset + 1] = 0.14;
        arr[offset + 2] = ta.z;
        arr[offset + 3] = tb.x;
        arr[offset + 4] = 0.14;
        arr[offset + 5] = tb.z;
      }
      posAttr.needsUpdate = true;
    }

    magneticGroup.visible = state.magneticBeamOpacity > 0.01 && state.magneticBeamProgress > 0.02;
    if (magneticGroup.visible) {
      magMat.opacity = state.magneticBeamOpacity * 0.9;
      for (const b of magneticBeams) {
        const def = state.tokens[b.defenderId];
        const dx = p2.x - def.x;
        const dz = p2.z - def.z;
        const dist = Math.hypot(dx, dz);
        const usableLen = Math.max(0.1, (dist - 1.15) * state.magneticBeamProgress);
        const dirX = dist > 0.001 ? dx / dist : 0;
        const dirZ = dist > 0.001 ? dz / dist : 1;
        const startX = def.x + dirX * 0.58;
        const startZ = def.z + dirZ * 0.58;
        const tipX = startX + dirX * usableLen;
        const tipZ = startZ + dirZ * usableLen;
        const yaw = Math.atan2(dx, dz);

        b.shaft.position.set((startX + tipX) * 0.5, 0.18, (startZ + tipZ) * 0.5);
        b.shaft.scale.set(1, 1, usableLen);
        b.shaft.rotation.y = yaw;

        b.head.position.set(tipX, 0.18, tipZ);
        b.head.rotation.y = yaw;
      }
    }

    const showHold = state.cr7HoldAuraIntensity > 0.01;
    holdCr7Ring.visible = showHold;
    holdCbRing.visible = showHold;
    if (showHold) {
      const pulse = 1.0 + Math.sin(t * 5.0) * 0.08;
      holdCr7Ring.position.set(p8.x, 0.085, p8.z);
      holdCr7Ring.scale.set(pulse, pulse, 1);
      holdGoldMat.opacity = state.cr7HoldAuraIntensity * 0.9;

      const cb = state.tokens.d3;
      holdCbRing.position.set(cb.x, 0.085, cb.z);
      holdCbRing.scale.set(pulse, pulse, 1);
      holdCrimsonMat.opacity = state.cr7HoldAuraIntensity * 0.85;
    }

    decoyGroup.visible = state.decoyDashOpacity > 0.01 && state.decoyDashProgress > 0.02;
    decoyDashMat.opacity = state.decoyDashOpacity * 0.92;
    if (decoyGroup.visible) {
      const sx = state.decoyStartPos.x;
      const sz = state.decoyStartPos.z;
      const ex = state.decoyEndPos.x;
      const ez = state.decoyEndPos.z;
      const yaw = Math.atan2(ex - sx, ez - sz);
      for (let i = 0; i < decoyDashCount; i++) {
        const dash = decoyDashes[i];
        if (!dash) continue;
        const frac = (i + 0.5) / decoyDashCount;
        const vis = frac <= state.decoyDashProgress && frac > 0.1 && frac < 0.92;
        dash.visible = vis;
        if (vis) {
          dash.position.set(sx + (ex - sx) * frac, 0.085, sz + (ez - sz) * frac);
          dash.rotation.y = yaw;
        }
      }
    }

    sepArrowGroup.visible =
      state.separationArrowOpacity > 0.01 && state.separationArrowProgress > 0.02;
    if (sepArrowGroup.visible) {
      sepMat.opacity = state.separationArrowOpacity * 0.95;
      const sx = state.separationStartPos.x;
      const sz = state.separationStartPos.z;
      const ex = state.separationEndPos.x;
      const ez = state.separationEndPos.z;
      const dx = ex - sx;
      const dz = ez - sz;
      const fullLen = Math.hypot(dx, dz);
      const dirX = fullLen > 0.001 ? dx / fullLen : 0;
      const dirZ = fullLen > 0.001 ? dz / fullLen : 1;
      const startX = sx + dirX * 0.45;
      const startZ = sz + dirZ * 0.45;
      const usableLen = Math.max(0.15, (fullLen - 0.9) * state.separationArrowProgress);
      const tipX = startX + dirX * usableLen;
      const tipZ = startZ + dirZ * usableLen;
      const yaw = Math.atan2(dx, dz);

      sepShaftMesh.position.set((startX + tipX) * 0.5, 0.17, (startZ + tipZ) * 0.5);
      sepShaftMesh.scale.set(1, 1, usableLen);
      sepShaftMesh.rotation.y = yaw;

      sepHeadMesh.position.set(tipX, 0.17, tipZ);
      sepHeadMesh.rotation.y = yaw;
    }

    bracketLines.visible = state.gapBracketOpacity > 0.01;
    if (bracketLines.visible) {
      bracketMat.opacity = state.gapBracketOpacity * 0.95;
      const ax = state.gapPointA.x;
      const az = state.gapPointA.z;
      const bx = state.gapPointB.x;
      const bz = state.gapPointB.z;
      const dx = bx - ax;
      const dz = bz - az;
      const len = Math.max(0.01, Math.hypot(dx, dz));
      // Offset bracket laterally to the right (+0.95m) in open pitch space alongside the separation gap
      const nx = (-dz / len) * 0.95;
      const nz = (dx / len) * 0.95;
      const tickX = nx * 0.45;
      const tickZ = nz * 0.45;

      const posAttr = bracketGeo.getAttribute('position') as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      const p1x = ax + nx;
      const p1z = az + nz;
      const p2x = bx + nx;
      const p2z = bz + nz;
      // Main span
      arr[0] = p1x; arr[1] = 0.12; arr[2] = p1z;
      arr[3] = p2x; arr[4] = 0.12; arr[5] = p2z;
      // End tick A
      arr[6] = p1x - tickX; arr[7] = 0.12; arr[8] = p1z - tickZ;
      arr[9] = p1x + tickX; arr[10] = 0.12; arr[11] = p1z + tickZ;
      // End tick B
      arr[12] = p2x - tickX; arr[13] = 0.12; arr[14] = p2z - tickZ;
      arr[15] = p2x + tickX; arr[16] = 0.12; arr[17] = p2z + tickZ;
      posAttr.needsUpdate = true;
    }

    const showGhost = state.cr7GhostTrailOpacity > 0.01;
    cr7GhostRing.visible = showGhost;
    cr7GhostLine.visible = showGhost;
    if (showGhost) {
      cr7GhostRing.position.set(state.decoyEndPos.x, 0.075, state.decoyEndPos.z);
      cr7GhostRingMat.opacity = state.cr7GhostTrailOpacity * 0.65;

      cr7GhostLineMat.opacity = state.cr7GhostTrailOpacity * 0.55;
      const posAttr = cr7GhostLineGeo.getAttribute('position') as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      arr[0] = state.decoyEndPos.x; arr[1] = 0.1; arr[2] = state.decoyEndPos.z;
      arr[3] = state.separationEndPos.x; arr[4] = 0.1; arr[5] = state.separationEndPos.z;
      posAttr.needsUpdate = true;
    }
  };

  const dispose = (): void => {
    clearDynamicGeometries();
    for (const g of staticGeometries) g.dispose();
    for (const m of materials) m.dispose();
    for (const tex of textures) tex.dispose();
  };

  return {
    group,
    setEpisode: buildEpisodePaths,
    update,
    dispose,
  };
}
