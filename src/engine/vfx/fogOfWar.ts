import { SAFE_ZONES, pitchNormalizedToStage } from '../../schema/defaults';
import type { FogOfWarConfig, PlayerToken } from '../../schema/projectSchema';
import { type Camera3D, project3D } from '../projection3d';
import { makeFont } from '../textLayout';
import type { BrandTheme } from '../themes';

type AnyCtx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export interface DefenderVisionSector {
  defender: PlayerToken;
  originNorm: { x: number; y: number };
  facingDeg: number;
  spreadDeg: number;
  lengthNorm: number;
}

/**
 * Normalizes an angle in degrees to [-180, 180].
 */
export function normalizeAngleDeltaDeg(angleDeg: number): number {
  let d = ((angleDeg + 180) % 360 + 360) % 360 - 180;
  if (d === -180) d = 180;
  return d;
}

/**
 * Pure geometric test: checks whether a normalized pitch point lies inside a defender's vision cone.
 */
export function isPointInVisionCone(
  pointNorm: { x: number; y: number },
  originNorm: { x: number; y: number },
  facingDeg: number,
  spreadDeg: number,
  lengthNorm: number
): boolean {
  const dx = pointNorm.x - originNorm.x;
  const dy = pointNorm.y - originNorm.y;
  const dist = Math.hypot(dx, dy);
  if (dist > lengthNorm) return false;
  if (dist < 1e-4) return true;

  const angleToPointDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
  const delta = Math.abs(normalizeAngleDeltaDeg(angleToPointDeg - facingDeg));
  return delta <= spreadDeg * 0.5;
}

/**
 * Builds active vision sectors for designated defenders (or defaults to opponent defenders).
 */
export function resolveDefenderVisionSectors(
  players: PlayerToken[],
  config: FogOfWarConfig
): DefenderVisionSector[] {
  const spreadDeg = config.coneSpreadDeg ?? 68;
  const lengthNorm = config.coneLengthNorm ?? 0.34;

  const explicitlyListed =
    config.defenderIds.length > 0
      ? players.filter((p) => config.defenderIds.includes(p.id))
      : players.filter((p) => p.team === 'away').slice(0, 3);

  return explicitlyListed.map((def) => ({
    defender: def,
    originNorm: { x: def.x, y: def.y },
    // Away defenders default to looking down-pitch (90 deg toward ball/midfield)
    facingDeg: def.facingDeg ?? (def.team === 'away' ? 90 : -90),
    spreadDeg,
    lengthNorm,
  }));
}

/**
 * Detects attackers standing in the blindspot (outside all defender vision cones
 * and positioned behind or on the blind shoulder of at least one defender).
 */
export function detectBlindspotAttackers(
  players: PlayerToken[],
  sectors: DefenderVisionSector[],
  explicitTargetId?: string
): PlayerToken[] {
  if (explicitTargetId) {
    const found = players.find((p) => p.id === explicitTargetId);
    if (found) return [found];
  }

  const homeAttackers = players.filter((p) => p.team === 'home');
  if (sectors.length === 0) return [];

  const blindspotPlayers: PlayerToken[] = [];

  for (const attacker of homeAttackers) {
    const insideAnyCone = sectors.some((s) =>
      isPointInVisionCone(
        { x: attacker.x, y: attacker.y },
        s.originNorm,
        s.facingDeg,
        s.spreadDeg,
        s.lengthNorm
      )
    );
    if (insideAnyCone) continue;

    // Check if attacker is within tactical blind-shoulder proximity of any defender
    const nearBlindShoulder = sectors.some((s) => {
      const dx = attacker.x - s.originNorm.x;
      const dy = attacker.y - s.originNorm.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 0.36) return false;
      const angleDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
      const delta = Math.abs(normalizeAngleDeltaDeg(angleDeg - s.facingDeg));
      return delta > s.spreadDeg * 0.55;
    });

    if (nearBlindShoulder || attacker.highlight) {
      blindspotPlayers.push(attacker);
    }
  }

  return blindspotPlayers.slice(0, 2);
}

/**
 * 2.4 Tactical "Fog of War" & Blindspot Exploit Layer:
 * Darkens the pitch (rgba(4, 8, 12, 0.72)) except inside designated defenders' vision cones.
 * Any attacker in the shadow behind a defender's shoulder gets a neon halo + pulsing "نقطة عمياء 👁️" badge.
 */
export function drawFogOfWar(
  ctx: AnyCtx,
  config: FogOfWarConfig | undefined,
  players: PlayerToken[],
  sceneTimeSec: number,
  camera: Camera3D,
  theme: BrandTheme
): void {
  if (!config || !config.enabled) return;

  const sectors = resolveDefenderVisionSectors(players, config);
  const darkness = config.darknessOpacity ?? 0.72;
  const [r, g, b] = theme.accentRgb;

  // 1. Darken pitch outside defender vision cones using even-odd winding rule
  ctx.save();
  ctx.beginPath();
  // Outer pitch boundary clockwise
  const corners = [
    project3D(SAFE_ZONES.pitchLeft, SAFE_ZONES.pitchTop, 0, camera),
    project3D(SAFE_ZONES.pitchRight, SAFE_ZONES.pitchTop, 0, camera),
    project3D(SAFE_ZONES.pitchRight, SAFE_ZONES.pitchBottom, 0, camera),
    project3D(SAFE_ZONES.pitchLeft, SAFE_ZONES.pitchBottom, 0, camera),
  ];
  ctx.moveTo(corners[0]!.x, corners[0]!.y);
  for (let i = 1; i < corners.length; i++) {
    ctx.lineTo(corners[i]!.x, corners[i]!.y);
  }
  ctx.closePath();

  // Subtract each defender's vision cone hole
  for (const s of sectors) {
    const originStage = pitchNormalizedToStage(s.originNorm.x, s.originNorm.y);
    const originProj = project3D(originStage.x, originStage.y, 0, camera);
    const radiusStage = s.lengthNorm * SAFE_ZONES.pitchHeight;
    const radCenter = (s.facingDeg * Math.PI) / 180;
    const halfSpread = ((s.spreadDeg * 0.5) * Math.PI) / 180;

    ctx.moveTo(originProj.x, originProj.y);
    const steps = 20;
    for (let i = 0; i <= steps; i++) {
      const a = radCenter - halfSpread + ((halfSpread * 2) * i) / steps;
      const sx = originStage.x + Math.cos(a) * radiusStage;
      const sy = originStage.y + Math.sin(a) * radiusStage;
      const p = project3D(sx, sy, 0, camera);
      ctx.lineTo(p.x, p.y);
    }
    ctx.closePath();
  }

  ctx.fillStyle = `rgba(4, 8, 12, ${darkness.toFixed(3)})`;
  ctx.fill('evenodd');

  // Subtle illuminated border around each defender vision cone
  for (const s of sectors) {
    const originStage = pitchNormalizedToStage(s.originNorm.x, s.originNorm.y);
    const originProj = project3D(originStage.x, originStage.y, 0, camera);
    const radiusStage = s.lengthNorm * SAFE_ZONES.pitchHeight;
    const radCenter = (s.facingDeg * Math.PI) / 180;
    const halfSpread = ((s.spreadDeg * 0.5) * Math.PI) / 180;

    ctx.beginPath();
    ctx.moveTo(originProj.x, originProj.y);
    const steps = 20;
    for (let i = 0; i <= steps; i++) {
      const a = radCenter - halfSpread + ((halfSpread * 2) * i) / steps;
      const sx = originStage.x + Math.cos(a) * radiusStage;
      const sy = originStage.y + Math.sin(a) * radiusStage;
      const p = project3D(sx, sy, 0, camera);
      ctx.lineTo(p.x, p.y);
    }
    ctx.closePath();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.07)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.32)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  // 2. Highlight blindspot attackers with pulsing neon halo + "نقطة عمياء 👁️" badge
  const blindspotAttackers = detectBlindspotAttackers(
    players,
    sectors,
    config.blindspotTargetPlayerId
  );
  const pulse = 0.75 + 0.25 * Math.sin(sceneTimeSec * 7.5);
  const label = config.blindspotLabel || 'نقطة عمياء 👁️';

  for (const att of blindspotAttackers) {
    const st = pitchNormalizedToStage(att.x, att.y);
    const proj = project3D(st.x, st.y, 0, camera);
    const haloR = (38 + 8 * pulse) * proj.scale;

    ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, ${(0.95 * pulse).toFixed(3)})`;
    ctx.lineWidth = 3.5 * proj.scale;
    ctx.beginPath();
    ctx.arc(proj.x, proj.y, haloR, 0, Math.PI * 2);
    ctx.stroke();

    ctx.font = makeFont(700, 23);
    const bw = Math.max(152, ctx.measureText(label).width + 30);
    const bh = 38;
    const bx = Math.min(SAFE_ZONES.pitchRight - bw * 0.5, Math.max(SAFE_ZONES.pitchLeft + bw * 0.5, proj.x));
    const by = proj.y - 54 * proj.scale;

    ctx.fillStyle = theme.accent;
    ctx.beginPath();
    ctx.roundRect(bx - bw * 0.5, by - bh * 0.5, bw, bh, 11);
    ctx.fill();

    ctx.fillStyle = '#0B0D0C';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, bx, by + 1);
  }

  ctx.restore();
}
