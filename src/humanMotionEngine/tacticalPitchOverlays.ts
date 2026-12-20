import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { Scene } from '@babylonjs/core/scene';
import { CharacterActor } from './characterActor';
import {
  evaluateSceneGraphTacticalOverlaysAtTime,
  OverlayTone,
  TacticalSceneGraph,
} from './director/sceneGraph';

const TONE_HEX: Record<OverlayTone, string> = {
  gold: '#E5B82A',
  crimson: '#FF3B30',
  emerald: '#34C759',
  white: '#F8FAFC',
  neutral: '#CBD5E1',
};

const MAX_RINGS = 14;
const MAX_ZONES = 6;
const MAX_LINE_RIBBONS = 24;
const MAX_ARROWS = 10;
const MAX_ARCS = 4;
const ARC_SEGMENTS = 18;

interface ToneMaterialSet {
  solidRing: Record<OverlayTone, StandardMaterial>;
  ringGlow: Record<OverlayTone, StandardMaterial>;
  zoneFill: Record<OverlayTone, StandardMaterial>;
  line: Record<OverlayTone, StandardMaterial>;
  arrowFlow: Record<OverlayTone, StandardMaterial>;
  arc: Record<OverlayTone, StandardMaterial>;
}

/**
 * Crisp broadcast 3D obsidian-and-gold turf overlays rendered directly on the pitch surface
 * beneath the athletes' boots (`y = 0.018..0.06`): metallic gold (#E5B82A) torus rings with
 * soft radial falloff halos (zero muddy smudge or spotlight cone), scrolling chevron arrow UVs,
 * and dashed 3D parabolic lofted arcs for long passes/shots. Crimson (#FF3B30) is reserved
 * strictly for active pressing traps.
 */
export class TacticalPitchOverlays {
  private readonly materials: ToneMaterialSet;
  private readonly ownedTextures: DynamicTexture[] = [];
  private readonly chevronTextures: DynamicTexture[] = [];
  private readonly dashTextures: DynamicTexture[] = [];
  private readonly rings: Mesh[] = [];
  private readonly ringGlows: Mesh[] = [];
  private readonly zoneFills: Mesh[] = [];
  private readonly zoneBorders: Mesh[] = [];
  private readonly lineRibbons: Mesh[] = [];
  private readonly arrowShafts: Mesh[] = [];
  private readonly arrowHeads: Mesh[] = [];
  private readonly arcTubes: Mesh[] = [];
  private readonly arcScratchPoints: Vector3[][] = [];
  private readonly actorPosById = new Map<string, { x: number; z: number }>();
  private disposed = false;

  constructor(private readonly scene: Scene) {
    const chevronTex = this.createChevronFlowTexture('tpo_chevron_flow_tex', 256, 64);
    if (chevronTex) {
      this.ownedTextures.push(chevronTex);
      this.chevronTextures.push(chevronTex);
    }

    const ringGlowTex = this.createSoftRadialFalloffTexture('tpo_ring_falloff_tex', 128);
    if (ringGlowTex) {
      this.ownedTextures.push(ringGlowTex);
    }

    const arcDashTex = this.createDashedArcTexture('tpo_arc_dash_tex', 16, 256);
    if (arcDashTex) {
      this.ownedTextures.push(arcDashTex);
      this.dashTextures.push(arcDashTex);
    }

    const makeToneSet = (
      prefix: string,
      alpha: number,
      tex: DynamicTexture | null,
      useOpacityTex = false
    ): Record<OverlayTone, StandardMaterial> => ({
      gold: this.createUnlitMat(`${prefix}_gold`, TONE_HEX.gold, alpha, tex, useOpacityTex),
      crimson: this.createUnlitMat(`${prefix}_crimson`, TONE_HEX.crimson, alpha, tex, useOpacityTex),
      emerald: this.createUnlitMat(`${prefix}_emerald`, TONE_HEX.emerald, alpha, tex, useOpacityTex),
      white: this.createUnlitMat(`${prefix}_white`, TONE_HEX.white, alpha, tex, useOpacityTex),
      neutral: this.createUnlitMat(`${prefix}_neutral`, TONE_HEX.neutral, alpha, tex, useOpacityTex),
    });

    this.materials = {
      solidRing: makeToneSet('tpo_solid_ring', 0.72, null, false),
      ringGlow: makeToneSet('tpo_ring_glow', 0.34, ringGlowTex, true),
      zoneFill: makeToneSet('tpo_zone_fill', 0.14, null, false),
      line: makeToneSet('tpo_line', 0.84, null, false),
      arrowFlow: makeToneSet('tpo_arrow_flow', 0.92, chevronTex, true),
      arc: makeToneSet('tpo_arc', 0.88, arcDashTex, true),
    };

    for (let i = 0; i < MAX_RINGS; i++) {
      const ring = MeshBuilder.CreateTorus(
        `tpo_ring_${i}`,
        { diameter: 2.0, thickness: 0.08, tessellation: 40 },
        scene
      );
      ring.isPickable = false;
      ring.isVisible = false;
      ring.receiveShadows = false;
      ring.position.y = 0.03;
      ring.material = this.materials.solidRing.gold;
      this.rings.push(ring);

      const glow = MeshBuilder.CreateDisc(
        `tpo_ring_glow_${i}`,
        { radius: 1.55, tessellation: 40 },
        scene
      );
      glow.rotation.x = Math.PI / 2;
      glow.position.y = 0.018;
      glow.isPickable = false;
      glow.isVisible = false;
      glow.receiveShadows = false;
      glow.material = this.materials.ringGlow.gold;
      this.ringGlows.push(glow);
    }

    for (let i = 0; i < MAX_ZONES; i++) {
      const fill = MeshBuilder.CreateDisc(
        `tpo_zone_fill_${i}`,
        { radius: 1.0, tessellation: 40 },
        scene
      );
      fill.rotation.x = Math.PI / 2;
      fill.position.y = 0.022;
      fill.isPickable = false;
      fill.isVisible = false;
      fill.receiveShadows = false;
      fill.material = this.materials.zoneFill.crimson;
      this.zoneFills.push(fill);

      const border = MeshBuilder.CreateTorus(
        `tpo_zone_border_${i}`,
        { diameter: 2.0, thickness: 0.055, tessellation: 48 },
        scene
      );
      border.position.y = 0.03;
      border.isPickable = false;
      border.isVisible = false;
      border.receiveShadows = false;
      border.material = this.materials.solidRing.crimson;
      this.zoneBorders.push(border);
    }

    for (let i = 0; i < MAX_LINE_RIBBONS; i++) {
      const ribbon = MeshBuilder.CreateGround(
        `tpo_line_${i}`,
        { width: 1.0, height: 1.0, subdivisions: 1 },
        scene
      );
      ribbon.position.y = 0.04;
      ribbon.isPickable = false;
      ribbon.isVisible = false;
      ribbon.receiveShadows = false;
      ribbon.material = this.materials.line.gold;
      this.lineRibbons.push(ribbon);
    }

    for (let i = 0; i < MAX_ARROWS; i++) {
      const shaft = MeshBuilder.CreateGround(
        `tpo_arrow_shaft_${i}`,
        { width: 1.0, height: 1.0, subdivisions: 1 },
        scene
      );
      shaft.position.y = 0.052;
      shaft.isPickable = false;
      shaft.isVisible = false;
      shaft.receiveShadows = false;
      shaft.material = this.materials.arrowFlow.emerald;
      this.arrowShafts.push(shaft);

      const head = MeshBuilder.CreateDisc(
        `tpo_arrow_head_${i}`,
        { radius: 0.48, tessellation: 3 },
        scene
      );
      head.rotation.x = Math.PI / 2;
      head.position.y = 0.056;
      head.isPickable = false;
      head.isVisible = false;
      head.receiveShadows = false;
      head.material = this.materials.line.emerald;
      this.arrowHeads.push(head);
    }

    for (let i = 0; i < MAX_ARCS; i++) {
      const pts: Vector3[] = [];
      for (let s = 0; s <= ARC_SEGMENTS; s++) {
        pts.push(new Vector3(0, 0.25, s / ARC_SEGMENTS));
      }
      this.arcScratchPoints.push(pts);
      const tube = MeshBuilder.CreateTube(
        `tpo_arc_${i}`,
        { path: pts, radius: 0.05, tessellation: 6, updatable: true },
        scene
      );
      tube.isPickable = false;
      tube.isVisible = false;
      tube.receiveShadows = false;
      tube.material = this.materials.arc.gold;
      this.arcTubes.push(tube);
    }
  }

  private canCreateDynamicTexture(): boolean {
    return typeof document !== 'undefined' || typeof OffscreenCanvas !== 'undefined';
  }

  private createChevronFlowTexture(name: string, width: number, height: number): DynamicTexture | null {
    if (!this.canCreateDynamicTexture()) return null;
    try {
      const tex = new DynamicTexture(name, { width, height }, this.scene, false);
      tex.hasAlpha = true;
      tex.wrapU = DynamicTexture.WRAP_ADDRESSMODE;
      tex.wrapV = DynamicTexture.CLAMP_ADDRESSMODE;
      const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
      ctx.clearRect(0, 0, width, height);
      ctx.strokeStyle = 'rgba(255,255,255,0.95)';
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 10;
      const count = 4;
      const step = width / count;
      for (let i = 0; i < count; i++) {
        const x0 = i * step + 10;
        ctx.beginPath();
        ctx.moveTo(x0, 12);
        ctx.lineTo(x0 + step * 0.55, height * 0.5);
        ctx.lineTo(x0, height - 12);
        ctx.stroke();
      }
      tex.update();
      return tex;
    } catch {
      return null;
    }
  }

  private createSoftRadialFalloffTexture(name: string, size: number): DynamicTexture | null {
    if (!this.canCreateDynamicTexture()) return null;
    try {
      const tex = new DynamicTexture(name, { width: size, height: size }, this.scene, false);
      tex.hasAlpha = true;
      tex.wrapU = DynamicTexture.CLAMP_ADDRESSMODE;
      tex.wrapV = DynamicTexture.CLAMP_ADDRESSMODE;
      const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
      ctx.clearRect(0, 0, size, size);
      const half = size * 0.5;
      const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
      // Hollow center keeps boots & markings crisp while feathering smoothly around the ring
      grad.addColorStop(0.0, 'rgba(255,255,255,0.0)');
      grad.addColorStop(0.48, 'rgba(255,255,255,0.06)');
      grad.addColorStop(0.66, 'rgba(255,255,255,0.72)');
      grad.addColorStop(0.84, 'rgba(255,255,255,0.22)');
      grad.addColorStop(1.0, 'rgba(255,255,255,0.0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);
      tex.update();
      return tex;
    } catch {
      return null;
    }
  }

  /**
   * Dashed opacity pattern along the V axis (matching Babylon CreateTube UV layout where V runs
   * along the parabolic arc path length).
   */
  private createDashedArcTexture(
    name: string,
    width: number,
    height: number
  ): DynamicTexture | null {
    if (!this.canCreateDynamicTexture()) return null;
    try {
      const tex = new DynamicTexture(name, { width, height }, this.scene, false);
      tex.hasAlpha = true;
      tex.wrapU = DynamicTexture.CLAMP_ADDRESSMODE;
      tex.wrapV = DynamicTexture.WRAP_ADDRESSMODE;
      tex.vScale = 6;
      const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = 'rgba(255,255,255,0.96)';
      const dashCount = 4;
      const segH = height / dashCount;
      for (let i = 0; i < dashCount; i++) {
        ctx.fillRect(0, i * segH + segH * 0.12, width, segH * 0.56);
      }
      tex.update();
      return tex;
    } catch {
      return null;
    }
  }

  private createUnlitMat(
    name: string,
    hex: string,
    alpha: number,
    tex: DynamicTexture | null,
    useOpacityTex: boolean
  ): StandardMaterial {
    const mat = new StandardMaterial(name, this.scene);
    const col = Color3.FromHexString(hex);
    mat.diffuseColor = Color3.Black();
    mat.specularColor = Color3.Black();
    mat.emissiveColor = col;
    if (tex && useOpacityTex) {
      mat.opacityTexture = tex;
    }
    mat.disableLighting = true;
    mat.backFaceCulling = false;
    mat.alpha = alpha;
    mat.zOffset = -2;
    return mat;
  }

  public hideAll(): void {
    for (const r of this.rings) r.isVisible = false;
    for (const rg of this.ringGlows) rg.isVisible = false;
    for (const z of this.zoneFills) z.isVisible = false;
    for (const zb of this.zoneBorders) zb.isVisible = false;
    for (const l of this.lineRibbons) l.isVisible = false;
    for (const s of this.arrowShafts) s.isVisible = false;
    for (const h of this.arrowHeads) h.isVisible = false;
    for (const a of this.arcTubes) a.isVisible = false;
  }

  public update(params: {
    graph: TacticalSceneGraph | null;
    scenarioTimeSec: number;
    actors: readonly CharacterActor[];
    freezeSpotlightActive?: boolean;
  }): void {
    if (this.disposed) return;
    const { graph, scenarioTimeSec, actors } = params;
    if (!graph?.tacticalOverlays || graph.tacticalOverlays.length === 0) {
      this.hideAll();
      return;
    }

    const active = evaluateSceneGraphTacticalOverlaysAtTime(graph, scenarioTimeSec);
    if (active.length === 0) {
      this.hideAll();
      return;
    }

    // Animate scrolling chevron flow along arrow shafts and dashes along lofted arcs
    for (const cTex of this.chevronTextures) {
      cTex.uOffset = -(scenarioTimeSec * 1.4) % 1;
    }
    for (const dTex of this.dashTextures) {
      dTex.vOffset = -(scenarioTimeSec * 0.9) % 1;
    }

    this.actorPosById.clear();
    for (let i = 0; i < actors.length; i++) {
      const a = actors[i]!;
      const st = a.getAgentState();
      const existing = this.actorPosById.get(a.id);
      if (existing) {
        existing.x = st.x;
        existing.z = st.z;
      } else {
        this.actorPosById.set(a.id, { x: st.x, z: st.z });
      }
    }

    let ringIdx = 0;
    let zoneIdx = 0;
    let lineIdx = 0;
    let arrowIdx = 0;
    let arcIdx = 0;
    const pulse = 1.0 + 0.04 * Math.sin(scenarioTimeSec * 5.0);

    for (let i = 0; i < active.length; i++) {
      const ov = active[i]!;
      if (ov.kind === 'ring') {
        if (ringIdx >= MAX_RINGS) continue;
        const pos = this.actorPosById.get(ov.actorId);
        if (!pos) continue;
        const radius = (ov.radiusM ?? 0.92) * pulse;
        const slot = ringIdx++;
        const mesh = this.rings[slot]!;
        mesh.position.set(pos.x, 0.03, pos.z);
        mesh.scaling.set(radius, 1.0, radius);
        mesh.material = this.materials.solidRing[ov.tone];
        mesh.isVisible = true;

        const glow = this.ringGlows[slot]!;
        glow.position.set(pos.x, 0.018, pos.z);
        glow.scaling.set(radius, radius, 1.0);
        glow.material = this.materials.ringGlow[ov.tone];
        glow.isVisible = true;
      } else if (ov.kind === 'zone') {
        if (zoneIdx >= MAX_ZONES) continue;
        const fill = this.zoneFills[zoneIdx]!;
        const border = this.zoneBorders[zoneIdx]!;
        zoneIdx += 1;
        const rx = Math.max(0.5, ov.radiusXM);
        const rz = Math.max(0.5, ov.radiusZM);
        fill.position.set(ov.x, 0.022, ov.z);
        fill.scaling.set(rx, rz, 1.0);
        fill.material = this.materials.zoneFill[ov.tone];
        fill.isVisible = true;

        border.position.set(ov.x, 0.03, ov.z);
        border.scaling.set(rx, 1.0, rz);
        border.material = this.materials.solidRing[ov.tone];
        border.isVisible = true;
      } else if (ov.kind === 'line') {
        const from = this.actorPosById.get(ov.fromActorId);
        const to = this.actorPosById.get(ov.toActorId);
        if (!from || !to) continue;
        const dx = to.x - from.x;
        const dz = to.z - from.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 0.25) continue;
        const angleY = Math.atan2(dx, dz) - Math.PI / 2;

        if (ov.dashed) {
          const dashLen = 0.85;
          const stepLen = 1.45;
          const count = Math.min(6, Math.max(1, Math.floor(dist / stepLen)));
          const ux = dx / dist;
          const uz = dz / dist;
          for (let d = 0; d < count && lineIdx < MAX_LINE_RIBBONS; d++) {
            const segStart = d * stepLen + (dist - count * stepLen + (stepLen - dashLen)) * 0.5;
            const segMid = segStart + dashLen * 0.5;
            const ribbon = this.lineRibbons[lineIdx++]!;
            ribbon.position.set(from.x + ux * segMid, 0.04, from.z + uz * segMid);
            ribbon.rotation.set(0, angleY, 0);
            ribbon.scaling.set(dashLen, 1.0, 0.14);
            ribbon.material = this.materials.line[ov.tone];
            ribbon.isVisible = true;
          }
        } else if (lineIdx < MAX_LINE_RIBBONS) {
          const ribbon = this.lineRibbons[lineIdx++]!;
          ribbon.position.set((from.x + to.x) * 0.5, 0.04, (from.z + to.z) * 0.5);
          ribbon.rotation.set(0, angleY, 0);
          ribbon.scaling.set(dist, 1.0, 0.14);
          ribbon.material = this.materials.line[ov.tone];
          ribbon.isVisible = true;
        }
      } else if (ov.kind === 'arrow') {
        if (arrowIdx >= MAX_ARROWS) continue;
        const fromPos = ov.fromActorId ? this.actorPosById.get(ov.fromActorId) : null;
        const fx = fromPos ? fromPos.x : (ov.fromX ?? 0);
        const fz = fromPos ? fromPos.z : (ov.fromZ ?? 0);
        const dx = ov.toX - fx;
        const dz = ov.toZ - fz;
        const dist = Math.hypot(dx, dz);
        if (dist < 0.8) continue;

        const ux = dx / dist;
        const uz = dz / dist;
        const headInset = 0.62;
        const shaftLen = Math.max(0.35, dist - headInset);
        const angleRad = Math.atan2(dx, dz);

        const shaft = this.arrowShafts[arrowIdx]!;
        const head = this.arrowHeads[arrowIdx]!;
        arrowIdx += 1;

        shaft.position.set(fx + ux * (shaftLen * 0.5), 0.052, fz + uz * (shaftLen * 0.5));
        shaft.rotation.set(0, angleRad - Math.PI / 2, 0);
        shaft.scaling.set(shaftLen, 1.0, 0.3);
        shaft.material = this.materials.arrowFlow[ov.tone];
        shaft.isVisible = true;

        head.position.set(ov.toX - ux * 0.4, 0.056, ov.toZ - uz * 0.4);
        head.rotation.set(Math.PI / 2, angleRad - Math.PI / 2, 0);
        head.scaling.set(1.08, 0.88, 1.0);
        head.material = this.materials.line[ov.tone];
        head.isVisible = true;

        // Render sleek 3D parabolic lofted arc above long pass/shot arrows
        if (dist >= 6.0 && arcIdx < MAX_ARCS) {
          const pts = this.arcScratchPoints[arcIdx]!;
          const apexM = Math.min(2.4, Math.max(0.9, dist * 0.14));
          for (let s = 0; s <= ARC_SEGMENTS; s++) {
            const u = s / ARC_SEGMENTS;
            pts[s]!.set(
              fx + dx * u,
              0.12 + 4 * apexM * u * (1 - u),
              fz + dz * u
            );
          }
          const tube = this.arcTubes[arcIdx]!;
          MeshBuilder.CreateTube(tube.name, { path: pts, instance: tube });
          tube.material = this.materials.arc[ov.tone];
          tube.isVisible = true;
          arcIdx += 1;
        }
      }
    }

    for (let i = ringIdx; i < MAX_RINGS; i++) {
      this.rings[i]!.isVisible = false;
      this.ringGlows[i]!.isVisible = false;
    }
    for (let i = zoneIdx; i < MAX_ZONES; i++) {
      this.zoneFills[i]!.isVisible = false;
      this.zoneBorders[i]!.isVisible = false;
    }
    for (let i = lineIdx; i < MAX_LINE_RIBBONS; i++) this.lineRibbons[i]!.isVisible = false;
    for (let i = arrowIdx; i < MAX_ARROWS; i++) {
      this.arrowShafts[i]!.isVisible = false;
      this.arrowHeads[i]!.isVisible = false;
    }
    for (let i = arcIdx; i < MAX_ARCS; i++) this.arcTubes[i]!.isVisible = false;
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const m of [
      ...this.rings,
      ...this.ringGlows,
      ...this.zoneFills,
      ...this.zoneBorders,
      ...this.lineRibbons,
      ...this.arrowShafts,
      ...this.arrowHeads,
      ...this.arcTubes,
    ]) {
      if (!m.isDisposed()) m.dispose();
    }
    for (const group of [
      this.materials.solidRing,
      this.materials.ringGlow,
      this.materials.zoneFill,
      this.materials.line,
      this.materials.arrowFlow,
      this.materials.arc,
    ]) {
      for (const mat of Object.values(group)) {
        mat.dispose(false, true);
      }
    }
    for (const tex of this.ownedTextures) {
      tex.dispose();
    }
  }
}
