import {
  BlueprintBallMove,
  BlueprintPlayerMove,
  BlueprintScene,
  BlueprintVfx,
  HqLanguage,
  MaydanBlueprint,
  SceneCameraView,
} from './types';
import {
  ensureArabicCanvasLabel,
  naturalizeArabicTacticalText,
  resolveStandardPositionNumber,
} from '../factory/tacticalTextRules';

export interface ProjectedPoint {
  x: number;
  y: number;
  scale: number;
  depth: number;
}

export interface BallTrajectoryState {
  groundX: number;
  groundY: number;
  elevationZ: number;
  shadowRadiusFactor: number;
  shadowAlpha: number;
  ballRadiusFactor: number;
  trailPoints: Array<{ x: number; y: number; z: number }>;
}

export interface ScenePhaseEvaluation {
  isRewinding: boolean;
  rewindIntensity: number;
  actionProgress: number;
  players: Array<{
    id: string;
    team: 'gold' | 'opponent';
    role: string;
    x: number;
    y: number;
  }>;
  ball: BallTrajectoryState;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function easeOutCubic(t: number): number {
  const c = clamp01(t);
  return 1 - Math.pow(1 - c, 3);
}

function easeInOutQuad(t: number): number {
  const c = clamp01(t);
  return c < 0.5 ? 2 * c * c : 1 - Math.pow(-2 * c + 2, 2) / 2;
}

/**
 * Computes realistic 3D ball physics including:
 * - Curved lateral Bézier trajectory (`curveOffset`)
 * - Realistic Lofted Long Ball Parabolic Arc (`isLofted: true` + `arcHeight`)
 * - Grounded shadow scale & alpha tied directly to vertical elevation Z
 */
export function computeBallTrajectoryState(
  ball: BlueprintBallMove,
  rawProgress: number
): BallTrajectoryState {
  const u = clamp01(rawProgress);
  const easedU = easeInOutQuad(u);

  const fx = ball.from[0];
  const fy = ball.from[1];
  const tx = ball.to[0];
  const ty = ball.to[1];

  const dx = tx - fx;
  const dy = ty - fy;
  const dist = Math.hypot(dx, dy) || 1;
  const perpX = -dy / dist;
  const perpY = dx / dist;

  const curve =
    typeof ball.curveOffset === 'number' && Number.isFinite(ball.curveOffset)
      ? ball.curveOffset
      : ball.arc === 'curved' || ball.passType === 'curved_cross'
        ? 9
        : 0;

  const ctrlX = (fx + tx) / 2 + perpX * curve;
  const ctrlY = (fy + ty) / 2 + perpY * curve;

  const evalGround = (t: number): [number, number] => {
    const inv = 1 - t;
    return [
      inv * inv * fx + 2 * inv * t * ctrlX + t * t * tx,
      inv * inv * fy + 2 * inv * t * ctrlY + t * t * ty,
    ];
  };

  const isLofted = Boolean(
    ball.isLofted || ball.arc === 'lob' || ball.passType === 'lofted_long'
  );
  const peakHeight = isLofted
    ? Math.max(8, Math.min(32, Number(ball.arcHeight) || 18))
    : ball.arc === 'shot'
      ? Math.max(0, Math.min(10, Number(ball.arcHeight) || 3.8))
      : 0;

  const evalElevation = (t: number): number => {
    if (peakHeight <= 0) return 0;
    // Smooth parabolic arc: z(t) = 4 * H * t * (1 - t), peaking cleanly at t = 0.5
    return 4 * peakHeight * t * (1 - t);
  };

  const [groundX, groundY] = evalGround(easedU);
  const elevationZ = evalElevation(easedU);
  const heightNorm = Math.min(1, elevationZ / 24);

  // Sample smooth 3D flight trail up to current easedU
  const trailPoints: Array<{ x: number; y: number; z: number }> = [];
  const steps = 16;
  for (let i = 0; i <= steps; i++) {
    const sampleT = (easedU * i) / steps;
    const [sx, sy] = evalGround(sampleT);
    trailPoints.push({ x: sx, y: sy, z: evalElevation(sampleT) });
  }

  return {
    groundX,
    groundY,
    elevationZ,
    // As the ball rises higher, the grounded dark circular shadow softens and widens slightly
    shadowRadiusFactor: 1 + heightNorm * 0.42,
    shadowAlpha: Math.max(0.24, 0.62 - heightNorm * 0.34),
    // As the ball rises closer to the camera, it grows slightly for true depth sensation
    ballRadiusFactor: 1 + heightNorm * 0.38,
    trailPoints,
  };
}

/**
 * Evaluates a Unified Scene at normalized time `normalizedT` in [0..1],
 * handling the Fast Rewind Effect (first 22% of a mistake->fix transition scene)
 * and smooth forward tactical animation for players & ball.
 */
export function evaluateSceneAtProgress(
  scene: BlueprintScene,
  prevScene: BlueprintScene | null,
  normalizedT: number
): ScenePhaseEvaluation {
  const t = clamp01(normalizedT);
  const hasRewind = Boolean(scene.animationData.isRewindTransition && prevScene);
  const rewindCutoff = 0.22;

  if (hasRewind && prevScene && t < rewindCutoff) {
    const rewindRatio = t / rewindCutoff; // 0 -> 1 across rewind window
    const backT = 1 - easeOutCubic(rewindRatio); // 1 -> 0 whipping backward!
    const players = scene.animationData.players.map((p) => {
      const prevMatch = prevScene.animationData.players.find((pp) => pp.id === p.id);
      const startX = prevMatch ? prevMatch.to[0] : p.to[0];
      const startY = prevMatch ? prevMatch.to[1] : p.to[1];
      return {
        id: p.id,
        team: p.team,
        role: p.role,
        x: p.from[0] + (startX - p.from[0]) * backT,
        y: p.from[1] + (startY - p.from[1]) * backT,
      };
    });

    const rewindBall: BlueprintBallMove = {
      from: scene.animationData.ball.from,
      to: prevScene.animationData.ball.to,
      arc: 'ground',
      isLofted: false,
      arcHeight: 0,
    };

    return {
      isRewinding: true,
      rewindIntensity: Math.sin(rewindRatio * Math.PI),
      actionProgress: 0,
      players,
      ball: computeBallTrajectoryState(rewindBall, backT),
    };
  }

  const actionProgress = hasRewind
    ? clamp01((t - rewindCutoff) / (1 - rewindCutoff))
    : t;

  const moveEase = easeOutCubic(actionProgress);
  const players = scene.animationData.players.map((p) => ({
    id: p.id,
    team: p.team,
    role: p.role,
    x: p.from[0] + (p.to[0] - p.from[0]) * moveEase,
    y: p.from[1] + (p.to[1] - p.from[1]) * moveEase,
  }));

  // Ball begins traveling cleanly at 10% and completes by 92% so arrival impact reads clearly
  const ballProgress = clamp01((actionProgress - 0.08) / 0.84);
  const ball = computeBallTrajectoryState(scene.animationData.ball, ballProgress);

  return {
    isRewinding: false,
    rewindIntensity: 0,
    actionProgress,
    players,
    ball,
  };
}

/**
 * True 3D perspective projection from pitch space [0..100] x [0..100] + elevation Z >= 0
 * into canvas pixel space, dynamically driven by `cameraView`.
 */
export function projectPitchPoint3D(
  pitchX: number,
  pitchY: number,
  elevationZ: number,
  canvasWidth: number,
  canvasHeight: number,
  cameraView: SceneCameraView
): ProjectedPoint {
  const focusX = cameraView.focusTarget?.[0] ?? 50;
  const focusY = cameraView.focusTarget?.[1] ?? 50;
  const zoom = Math.max(0.85, Math.min(1.65, cameraView.zoom || 1.05));
  const tilt = Math.max(0.42, Math.min(0.85, cameraView.pitchTilt || 0.62));

  // Subtle yaw angle from cameraView.angle preset
  const angleKey = (cameraView.angle || '').toLowerCase();
  const yawRad = angleKey.includes('flank')
    ? 0.16
    : angleKey.includes('orbit')
      ? -0.14
      : angleKey.includes('low')
        ? 0.06
        : 0;

  // Center around camera focus (blended 55% toward pitch center so pitch stays framed cleanly)
  const camCenterX = 50 + (focusX - 50) * 0.42;
  const camCenterY = 50 + (focusY - 50) * 0.42;

  const rx = pitchX - camCenterX;
  const ry = pitchY - camCenterY;

  const cosY = Math.cos(yawRad);
  const sinY = Math.sin(yawRad);
  const rotX = rx * cosY - ry * sinY;
  const rotY = rx * sinY + ry * cosY;

  // Perspective foreshortening: y=0 (far opponent goal) shrinks, y=100 (near home goal) expands
  const depthNorm = (rotY + 55) / 110; // ~0 at top goal, ~1 at bottom goal
  const fovStrength = 0.42 * (1.2 - tilt * 0.55);
  const perspScale = (0.74 + depthNorm * fovStrength * 1.45) * zoom;

  const baseScaleX = (canvasWidth * 0.84) / 100;
  const baseScaleY = (canvasHeight * 0.68 * tilt) / 100;

  const screenX = canvasWidth * 0.5 + rotX * baseScaleX * perspScale;
  // Vertical elevation Z lifts the point directly upward along screen Y axis
  const verticalLiftPx = elevationZ * (canvasHeight * 0.0062) * perspScale;
  const screenY = canvasHeight * 0.53 + rotY * baseScaleY * perspScale - verticalLiftPx;

  return {
    x: screenX,
    y: screenY,
    scale: perspScale,
    depth: rotY,
  };
}

function drawProjectedPolyline(
  ctx: CanvasRenderingContext2D,
  points: Array<[number, number, number]>,
  w: number,
  h: number,
  cam: SceneCameraView,
  close = false
): void {
  if (points.length === 0) return;
  ctx.beginPath();
  points.forEach(([px, py, pz], i) => {
    const pt = projectPitchPoint3D(px, py, pz, w, h, cam);
    if (i === 0) ctx.moveTo(pt.x, pt.y);
    else ctx.lineTo(pt.x, pt.y);
  });
  if (close) ctx.closePath();
}

function drawPitchSurfaceAndLines(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  cam: SceneCameraView
): void {
  // Deep Obsidian Stadium Backdrop
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#050609');
  bg.addColorStop(0.45, '#0A0D13');
  bg.addColorStop(1, '#06070B');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Subtle top stadium light halo
  const halo = ctx.createRadialGradient(w * 0.5, h * 0.12, 10, w * 0.5, h * 0.25, w * 0.8);
  halo.addColorStop(0, 'rgba(212, 175, 55, 0.14)');
  halo.addColorStop(1, 'rgba(212, 175, 55, 0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, w, h);

  // Outer Pitch Turf Polygon (Obsidian Pitch)
  drawProjectedPolyline(
    ctx,
    [
      [0, 0, 0],
      [100, 0, 0],
      [100, 100, 0],
      [0, 100, 0],
    ],
    w,
    h,
    cam,
    true
  );
  ctx.fillStyle = '#0E1219';
  ctx.fill();

  // Alternating Dark Obsidian Turf Stripes
  for (let band = 0; band < 10; band++) {
    if (band % 2 === 1) continue;
    const y0 = band * 10;
    const y1 = y0 + 10;
    drawProjectedPolyline(
      ctx,
      [
        [0, y0, 0],
        [100, y0, 0],
        [100, y1, 0],
        [0, y1, 0],
      ],
      w,
      h,
      cam,
      true
    );
    ctx.fillStyle = 'rgba(255, 255, 255, 0.022)';
    ctx.fill();
  }

  // Champagne Gold Pitch Markings
  ctx.strokeStyle = 'rgba(212, 175, 55, 0.55)';
  ctx.lineWidth = Math.max(1.5, w * 0.003);

  // Outer touchlines & goal lines
  drawProjectedPolyline(
    ctx,
    [
      [2, 2, 0],
      [98, 2, 0],
      [98, 98, 0],
      [2, 98, 0],
    ],
    w,
    h,
    cam,
    true
  );
  ctx.stroke();

  // Halfway line
  drawProjectedPolyline(
    ctx,
    [
      [2, 50, 0],
      [98, 50, 0],
    ],
    w,
    h,
    cam
  );
  ctx.stroke();

  // Center Circle (projected polygon)
  const circlePts: Array<[number, number, number]> = [];
  for (let i = 0; i < 32; i++) {
    const a = (i / 32) * Math.PI * 2;
    circlePts.push([50 + Math.cos(a) * 13, 50 + Math.sin(a) * 10, 0]);
  }
  drawProjectedPolyline(ctx, circlePts, w, h, cam, true);
  ctx.stroke();

  // 15% Translucent MAYDAN Watermark in Center Circle
  const centerPt = projectPitchPoint3D(50, 50, 0, w, h, cam);
  ctx.save();
  ctx.translate(centerPt.x, centerPt.y);
  ctx.scale(1, 0.65);
  ctx.font = `900 ${Math.round(w * 0.068 * centerPt.scale)}px Inter, system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(212, 175, 55, 0.16)';
  ctx.fillText('MAYDAN', 0, 0);
  ctx.restore();

  // Top & Bottom Penalty Boxes
  drawProjectedPolyline(
    ctx,
    [
      [24, 2, 0],
      [76, 2, 0],
      [76, 19, 0],
      [24, 19, 0],
    ],
    w,
    h,
    cam,
    true
  );
  ctx.stroke();

  drawProjectedPolyline(
    ctx,
    [
      [24, 98, 0],
      [76, 98, 0],
      [76, 81, 0],
      [24, 81, 0],
    ],
    w,
    h,
    cam,
    true
  );
  ctx.stroke();

  // 3D Goal Frames (Top Opponent Goal & Bottom Home Goal)
  const drawGoal3D = (goalY: number, backY: number) => {
    const goalHeight = 6.5;
    ctx.strokeStyle = 'rgba(245, 242, 232, 0.85)';
    ctx.lineWidth = Math.max(2, w * 0.004);
    // Front crossbar + posts
    drawProjectedPolyline(
      ctx,
      [
        [39, goalY, 0],
        [39, goalY, goalHeight],
        [61, goalY, goalHeight],
        [61, goalY, 0],
      ],
      w,
      h,
      cam
    );
    ctx.stroke();

    // Back net supports
    ctx.strokeStyle = 'rgba(212, 175, 55, 0.32)';
    ctx.lineWidth = 1.2;
    drawProjectedPolyline(
      ctx,
      [
        [39, goalY, goalHeight],
        [40.5, backY, goalHeight * 0.72],
        [59.5, backY, goalHeight * 0.72],
        [61, goalY, goalHeight],
      ],
      w,
      h,
      cam
    );
    ctx.stroke();
    drawProjectedPolyline(
      ctx,
      [
        [39, goalY, 0],
        [40.5, backY, 0],
        [59.5, backY, 0],
        [61, goalY, 0],
      ],
      w,
      h,
      cam
    );
    ctx.stroke();
  };

  drawGoal3D(2, -1.8);
  drawGoal3D(98, 101.8);
}

function drawTacticalVfxLayer(
  ctx: CanvasRenderingContext2D,
  vfxList: BlueprintVfx[],
  progress: number,
  pulsePhase: number,
  w: number,
  h: number,
  cam: SceneCameraView
): void {
  const pulse = 0.5 + 0.5 * Math.sin(pulsePhase * 6.5);

  for (const fx of vfxList) {
    if (fx.type === 'cover_shadow') {
      // Triangular Cover Shadow Cone behind pressing defender
      const originX = fx.from ? fx.from[0] : fx.target[0];
      const originY = fx.from ? fx.from[1] : Math.min(92, fx.target[1] + 14);
      const dx = fx.target[0] - originX;
      const dy = fx.target[1] - originY;
      const baseAngle =
        typeof fx.angleDeg === 'number'
          ? (fx.angleDeg * Math.PI) / 180
          : Math.atan2(dy || -14, dx || 0.01);
      const coneLen = Math.max(14, Math.min(34, Math.hypot(dx, dy) * 1.25 || 20));
      const halfSpread = (((fx.spreadDeg ?? 34) * Math.PI) / 180) * 0.5;

      const leftX = originX + Math.cos(baseAngle - halfSpread) * coneLen;
      const leftY = originY + Math.sin(baseAngle - halfSpread) * coneLen;
      const rightX = originX + Math.cos(baseAngle + halfSpread) * coneLen;
      const rightY = originY + Math.sin(baseAngle + halfSpread) * coneLen;

      drawProjectedPolyline(
        ctx,
        [
          [originX, originY, 0.2],
          [leftX, leftY, 0.2],
          [rightX, rightY, 0.2],
        ],
        w,
        h,
        cam,
        true
      );
      ctx.fillStyle = `rgba(239, 68, 68, ${0.18 + pulse * 0.09})`;
      ctx.fill();
      ctx.save();
      ctx.setLineDash([6, 4]);
      ctx.strokeStyle = 'rgba(248, 113, 113, 0.78)';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.restore();

      if (fx.label) {
        const midPt = projectPitchPoint3D(
          (originX + leftX + rightX) / 3,
          (originY + leftY + rightY) / 3,
          1,
          w,
          h,
          cam
        );
        drawVfxPillLabel(ctx, midPt.x, midPt.y, fx.label, '#FCA5A5', 'rgba(127, 29, 29, 0.85)');
      }
      continue;
    }

    if (fx.type === 'pressure_zone' || fx.type === 'red_zone' || fx.type === 'space_zone') {
      const isSpace = fx.type === 'space_zone';
      const r = fx.radius ?? 13;
      const poly: Array<[number, number, number]> = [];
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2;
        poly.push([fx.target[0] + Math.cos(a) * r, fx.target[1] + Math.sin(a) * r * 0.82, 0.15]);
      }
      drawProjectedPolyline(ctx, poly, w, h, cam, true);
      ctx.fillStyle = isSpace
        ? `rgba(16, 185, 129, ${0.18 + pulse * 0.11})`
        : `rgba(239, 68, 68, ${0.18 + pulse * 0.12})`;
      ctx.fill();
      ctx.strokeStyle = isSpace
        ? 'rgba(52, 211, 153, 0.85)'
        : 'rgba(248, 113, 113, 0.85)';
      ctx.lineWidth = 2;
      ctx.stroke();

      if (fx.label) {
        const lblPt = projectPitchPoint3D(fx.target[0], fx.target[1], 1.5, w, h, cam);
        drawVfxPillLabel(
          ctx,
          lblPt.x,
          lblPt.y,
          fx.label,
          isSpace ? '#A7F3D0' : '#FECACA',
          isSpace ? 'rgba(6, 78, 59, 0.88)' : 'rgba(127, 29, 29, 0.88)'
        );
      }
      continue;
    }

    if (fx.type === 'curved_arrow' || fx.type === 'gold_arrow' || fx.type === 'emerald_run') {
      const fromX = fx.from ? fx.from[0] : Math.max(8, fx.target[0] - 14);
      const fromY = fx.from ? fx.from[1] : Math.min(92, fx.target[1] + 14);
      const toX = fx.target[0];
      const toY = fx.target[1];
      const dx = toX - fromX;
      const dy = toY - fromY;
      const len = Math.hypot(dx, dy) || 1;
      const perpX = -dy / len;
      const perpY = dx / len;
      const bend = fx.curveOffset ?? (fx.type === 'curved_arrow' ? 9 : 4);
      const ctrlX = (fromX + toX) / 2 + perpX * bend;
      const ctrlY = (fromY + toY) / 2 + perpY * bend;

      const drawProgress = Math.max(0.2, Math.min(1, progress * 1.25));
      const pts: ProjectedPoint[] = [];
      const segs = 18;
      for (let i = 0; i <= segs; i++) {
        const t = (drawProgress * i) / segs;
        const inv = 1 - t;
        const px = inv * inv * fromX + 2 * inv * t * ctrlX + t * t * toX;
        const py = inv * inv * fromY + 2 * inv * t * ctrlY + t * t * toY;
        pts.push(projectPitchPoint3D(px, py, 0.6, w, h, cam));
      }

      const strokeCol = fx.type === 'emerald_run' ? '#34D399' : '#D4AF37';
      ctx.save();
      ctx.beginPath();
      pts.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.strokeStyle = strokeCol;
      ctx.lineWidth = Math.max(2.6, w * 0.0052);
      ctx.lineCap = 'round';
      ctx.stroke();

      // Arrowhead at tip
      if (pts.length >= 2) {
        const tip = pts[pts.length - 1]!;
        const prev = pts[pts.length - 2]!;
        const ang = Math.atan2(tip.y - prev.y, tip.x - prev.x);
        const headSize = Math.max(8, w * 0.017);
        ctx.beginPath();
        ctx.moveTo(tip.x, tip.y);
        ctx.lineTo(tip.x - headSize * Math.cos(ang - 0.5), tip.y - headSize * Math.sin(ang - 0.5));
        ctx.lineTo(tip.x - headSize * Math.cos(ang + 0.5), tip.y - headSize * Math.sin(ang + 0.5));
        ctx.closePath();
        ctx.fillStyle = strokeCol;
        ctx.fill();
      }
      ctx.restore();

      if (fx.label && pts.length > 4) {
        const mid = pts[Math.floor(pts.length * 0.55)]!;
        drawVfxPillLabel(
          ctx,
          mid.x,
          mid.y - 12,
          fx.label,
          fx.type === 'emerald_run' ? '#A7F3D0' : '#FDE68A',
          'rgba(10, 11, 14, 0.88)'
        );
      }
      continue;
    }

    if (fx.type === 'highlight_ring' || fx.type === 'quiz_options') {
      const center = projectPitchPoint3D(fx.target[0], fx.target[1], 0.4, w, h, cam);
      const rPx = (fx.radius ?? 9) * (w / 100) * center.scale * (0.95 + pulse * 0.14);
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(center.x, center.y, rPx, rPx * 0.62, 0, 0, Math.PI * 2);
      ctx.strokeStyle = '#D4AF37';
      ctx.lineWidth = 2.4;
      ctx.stroke();
      ctx.restore();
      if (fx.label) {
        drawVfxPillLabel(ctx, center.x, center.y - rPx * 0.7 - 8, fx.label, '#FDE68A', 'rgba(10, 11, 14, 0.88)');
      }
    }
  }
}

function drawVfxPillLabel(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  text: string,
  textColor: string,
  bgColor: string
): void {
  if (!text.trim()) return;
  ctx.save();
  ctx.font = '700 11px Inter, system-ui, sans-serif';
  const metrics = ctx.measureText(text);
  const padX = 7;
  const bw = metrics.width + padX * 2;
  const bh = 20;
  ctx.fillStyle = bgColor;
  ctx.beginPath();
  ctx.roundRect(x - bw / 2, y - bh / 2, bw, bh, 6);
  ctx.fill();
  ctx.fillStyle = textColor;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y + 0.5);
  ctx.restore();
}

function drawPlayers3D(
  ctx: CanvasRenderingContext2D,
  players: ScenePhaseEvaluation['players'],
  w: number,
  h: number,
  cam: SceneCameraView
): void {
  // Depth sort back-to-front (smaller pitch Y drawn first)
  const sorted = [...players].sort((a, b) => a.y - b.y);

  for (const p of sorted) {
    const pt = projectPitchPoint3D(p.x, p.y, 0.8, w, h, cam);
    const groundPt = projectPitchPoint3D(p.x, p.y, 0, w, h, cam);
    const radius = Math.max(10, w * 0.024 * pt.scale);

    // Grounded Contact Shadow
    ctx.beginPath();
    ctx.ellipse(groundPt.x, groundPt.y + radius * 0.22, radius * 1.05, radius * 0.52, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.58)';
    ctx.fill();

    // 3D Token Side Extrusion Rim
    const isGold = p.team === 'gold';
    ctx.beginPath();
    ctx.ellipse(pt.x, pt.y + 3, radius, radius * 0.72, 0, 0, Math.PI * 2);
    ctx.fillStyle = isGold ? '#7C6115' : '#450A0A';
    ctx.fill();

    // Top Token Disc
    ctx.beginPath();
    ctx.ellipse(pt.x, pt.y, radius, radius * 0.72, 0, 0, Math.PI * 2);
    ctx.fillStyle = isGold ? '#17140D' : '#1E1216';
    ctx.fill();
    ctx.lineWidth = Math.max(2, radius * 0.17);
    ctx.strokeStyle = isGold ? '#D4AF37' : '#EF4444';
    ctx.stroke();

    // Clean standard position number (1–11) inside disc (zero acronyms, zero random numbers, zero blanks)
    const numericBadge = resolveStandardPositionNumber({
      label: p.role,
      id: p.id,
      role: p.role,
      x: p.x / 100,
      y: p.y / 100,
      team: p.team,
    });
    ctx.fillStyle = isGold ? '#FDE68A' : '#FCA5A5';
    ctx.font = `800 ${Math.max(9, Math.round(radius * 0.72))}px Inter, system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(numericBadge, pt.x, pt.y + 0.5);
  }
}

function drawRealisticBall3D(
  ctx: CanvasRenderingContext2D,
  ballState: BallTrajectoryState,
  w: number,
  h: number,
  cam: SceneCameraView
): void {
  // 1. Flight Trail Arc (3D projected!)
  if (ballState.trailPoints.length >= 2) {
    ctx.save();
    ctx.beginPath();
    ballState.trailPoints.forEach((tp, idx) => {
      const p = projectPitchPoint3D(tp.x, tp.y, tp.z, w, h, cam);
      if (idx === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.strokeStyle = ballState.elevationZ > 0.5 ? 'rgba(212, 175, 55, 0.78)' : 'rgba(245, 242, 232, 0.45)';
    ctx.lineWidth = ballState.elevationZ > 0.5 ? 2.6 : 1.8;
    ctx.setLineDash(ballState.elevationZ > 0.5 ? [7, 5] : []);
    ctx.stroke();
    ctx.restore();

    // Ground projection line underneath a lofted long ball for crystal-clear depth reference
    if (ballState.elevationZ > 1.2) {
      ctx.save();
      ctx.beginPath();
      ballState.trailPoints.forEach((tp, idx) => {
        const gp = projectPitchPoint3D(tp.x, tp.y, 0, w, h, cam);
        if (idx === 0) ctx.moveTo(gp.x, gp.y);
        else ctx.lineTo(gp.x, gp.y);
      });
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.35)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.restore();
    }
  }

  // 2. Grounded Dark Circular Shadow Directly Beneath the Ball at z = 0
  const shadowPt = projectPitchPoint3D(ballState.groundX, ballState.groundY, 0, w, h, cam);
  const baseRadius = Math.max(5.5, w * 0.0135 * shadowPt.scale);
  const shadowRx = baseRadius * 1.18 * ballState.shadowRadiusFactor;
  const shadowRy = baseRadius * 0.62 * ballState.shadowRadiusFactor;

  ctx.save();
  ctx.beginPath();
  ctx.ellipse(shadowPt.x, shadowPt.y, shadowRx, shadowRy, 0, 0, Math.PI * 2);
  ctx.fillStyle = `rgba(0, 0, 0, ${ballState.shadowAlpha.toFixed(2)})`;
  ctx.fill();
  ctx.restore();

  // 3. Elevated 3D Soccer Ball at (groundX, groundY, elevationZ)
  const ballPt = projectPitchPoint3D(
    ballState.groundX,
    ballState.groundY,
    ballState.elevationZ,
    w,
    h,
    cam
  );
  const ballR = Math.max(5.5, w * 0.014 * ballPt.scale * ballState.ballRadiusFactor);

  const grad = ctx.createRadialGradient(
    ballPt.x - ballR * 0.32,
    ballPt.y - ballR * 0.32,
    ballR * 0.15,
    ballPt.x,
    ballPt.y,
    ballR
  );
  grad.addColorStop(0, '#FFFFFF');
  grad.addColorStop(0.68, '#F3E8C8');
  grad.addColorStop(1, '#9E8129');

  ctx.beginPath();
  ctx.arc(ballPt.x, ballPt.y, ballR, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = '#0A0B0E';
  ctx.stroke();

  // Subtle lofted altitude badge when ball is airborne
  if (ballState.elevationZ > 3.5) {
    ctx.save();
    ctx.strokeStyle = 'rgba(212, 175, 55, 0.35)';
    ctx.setLineDash([3, 3]);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(shadowPt.x, shadowPt.y);
    ctx.lineTo(ballPt.x, ballPt.y + ballR);
    ctx.stroke();
    ctx.restore();
  }
}

function drawBroadcastHudOverlays(
  ctx: CanvasRenderingContext2D,
  scene: BlueprintScene,
  sceneIndex: number,
  totalScenes: number,
  phase: ScenePhaseEvaluation,
  lang: HqLanguage,
  w: number,
  h: number
): void {
  // Fast Rewind Effect Chromatic Scanlines + Flash Badge
  if (phase.isRewinding) {
    ctx.save();
    ctx.fillStyle = `rgba(212, 175, 55, ${(0.08 * phase.rewindIntensity).toFixed(3)})`;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
    for (let y = 0; y < h; y += 8) {
      ctx.fillRect(0, y, w, 2);
    }
    const badgeW = 190;
    const badgeH = 34;
    ctx.fillStyle = 'rgba(10, 11, 14, 0.9)';
    ctx.strokeStyle = '#D4AF37';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(w / 2 - badgeW / 2, h * 0.44, badgeW, badgeH, 10);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#FDE68A';
    ctx.font = '900 14px Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(
      lang === 'en' ? '⏪ REWIND TO SOLUTION' : '⏪ ترجيع سريع للحل',
      w / 2,
      h * 0.44 + badgeH / 2
    );
    ctx.restore();
  }

  // Top Safe-Zone Kinetic Overlay Headline (overlayText)
  const rawOverlay =
    (lang === 'en' ? scene.captionEN : scene.captionAR) || scene.overlayText || '';
  const overlayText = lang === 'en' ? rawOverlay : ensureArabicCanvasLabel(rawOverlay);
  if (overlayText) {
    ctx.save();
    ctx.font = `900 ${Math.round(w * 0.048)}px Inter, system-ui, sans-serif`;
    const textW = Math.min(w * 0.86, ctx.measureText(overlayText).width + 36);
    const boxH = Math.round(w * 0.095);
    const boxY = h * 0.085;
    ctx.fillStyle = 'rgba(10, 11, 14, 0.84)';
    ctx.strokeStyle = 'rgba(212, 175, 55, 0.72)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.roundRect(w / 2 - textW / 2, boxY, textW, boxH, 12);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#F5F2E8';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(overlayText, w / 2, boxY + boxH / 2 + 1, w * 0.82);
    ctx.restore();
  }

  // Subtle Lower-Third Narration Subtitle & Scene Counter
  const rawNarration =
    (lang === 'en' ? scene.voiceEN : scene.voiceAR) || scene.narrationText || '';
  const narration = lang === 'en' ? rawNarration : naturalizeArabicTacticalText(rawNarration);
  if (narration) {
    ctx.save();
    const padX = w * 0.07;
    const maxW = w - padX * 2;
    const fontSize = Math.max(13, Math.round(w * 0.033));
    ctx.font = `700 ${fontSize}px Inter, system-ui, sans-serif`;

    // Word wrap into max 2 clean lines
    const words = narration.split(/\s+/);
    const lines: string[] = [];
    let current = '';
    for (const word of words) {
      const test = current ? `${current} ${word}` : word;
      if (ctx.measureText(test).width > maxW - 24 && current) {
        lines.push(current);
        current = word;
        if (lines.length >= 2) break;
      } else {
        current = test;
      }
    }
    if (current && lines.length < 2) lines.push(current);

    const lineH = fontSize * 1.4;
    const boxH = lines.length * lineH + 20;
    const boxY = h * 0.84 - boxH * 0.5;

    ctx.fillStyle = 'rgba(8, 9, 13, 0.82)';
    ctx.beginPath();
    ctx.roundRect(padX, boxY, maxW, boxH, 12);
    ctx.fill();
    ctx.strokeStyle = 'rgba(212, 175, 55, 0.32)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.fillStyle = '#F5F2E8';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    lines.forEach((line, i) => {
      ctx.fillText(line, w / 2, boxY + 12 + lineH * (i + 0.5), maxW - 20);
    });
    ctx.restore();
  }

  // Top-left minimal scene indicator
  ctx.save();
  ctx.font = '700 11px ui-monospace, SFMono-Regular, monospace';
  ctx.fillStyle = 'rgba(212, 175, 55, 0.75)';
  ctx.textAlign = 'left';
  ctx.fillText(`MAYDAN 3D · ${sceneIndex + 1}/${totalScenes}`, 16, 24);
  ctx.restore();
}

/**
 * Renders one complete frame of a MAYDAN HQ Unified Scene onto an HTML5 Canvas.
 */
export function renderHq3DSceneFrame(params: {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  blueprint: MaydanBlueprint;
  sceneIndex: number;
  sceneNormalizedT: number;
  pulseClockSec: number;
  language: HqLanguage;
}): void {
  const { ctx, width, height, blueprint, sceneIndex, sceneNormalizedT, pulseClockSec, language } =
    params;
  const scene = blueprint.scenes[sceneIndex] ?? blueprint.scenes[0];
  if (!scene) return;
  const prevScene = sceneIndex > 0 ? blueprint.scenes[sceneIndex - 1] ?? null : null;

  const cam = scene.cameraView;
  const phase = evaluateSceneAtProgress(scene, prevScene, sceneNormalizedT);

  drawPitchSurfaceAndLines(ctx, width, height, cam);
  drawTacticalVfxLayer(ctx, scene.animationData.vfx, phase.actionProgress, pulseClockSec, width, height, cam);
  drawPlayers3D(ctx, phase.players, width, height, cam);
  drawRealisticBall3D(ctx, phase.ball, width, height, cam);
  drawBroadcastHudOverlays(ctx, scene, sceneIndex, blueprint.scenes.length, phase, language, width, height);
}
