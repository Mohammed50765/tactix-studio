import { CANVAS_WIDTH, SAFE_ZONES, pitchNormalizedToStage } from '../../schema/defaults';
import type {
  DebateTrapConfig,
  PlayerToken,
  ReelProject,
} from '../../schema/projectSchema';
import { clamp01, easeOutCubic, easeSpringCallout } from '../easing';
import { type Camera3D, project3D } from '../projection3d';
import {
  applyCanvasTextDirection,
  computeWrappedLines,
  formatRtlCanvasText,
  makeFont,
  sanitizeSeriesBadgeForCanvas,
} from '../textLayout';
import { type BrandTheme, isMaydanGoldTheme } from '../themes';

type AnyCtx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/**
 * 3.1 Episode Series Badge & 4px Top Progress Bar:
 * Renders a sleek top-right series pill ("سلسلة ذكاء السداسي • حـ 01") and a thin 4px
 * progress bar along the top safe boundary (Y = 122px) to lock completion rate.
 */
export function drawSeriesBadgeAndTopProgressBar(
  ctx: AnyCtx,
  project: ReelProject,
  globalProgress: number,
  theme: BrandTheme
): void {
  const clampedGlobal = clamp01(globalProgress);
  const isMaydan = isMaydanGoldTheme(theme.id);

  ctx.save();

  // 1. Thin 4px Progress Bar along top safe boundary
  if (project.brand.showTopProgressBar !== false) {
    const barY = isMaydan ? SAFE_ZONES.topStatusBarHeight - 12 : SAFE_ZONES.topStatusBarHeight + 2;
    const barW = Math.max(8, CANVAS_WIDTH * clampedGlobal);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
    ctx.fillRect(0, barY, CANVAS_WIDTH, 4);

    if (isMaydan) {
      // Metallic gold gradient (#CA8A04 -> #FACC15 -> #FEF08A)
      const progGrad = ctx.createLinearGradient(0, barY, barW, barY);
      progGrad.addColorStop(0, '#CA8A04');
      progGrad.addColorStop(0.55, '#FACC15');
      progGrad.addColorStop(1, '#FEF08A');
      ctx.fillStyle = progGrad;
    } else {
      ctx.fillStyle = theme.accent;
    }
    ctx.fillRect(0, barY, barW, 4);
  }

  // 2. Top-Right Episode Series Badge (strictly "الحلقة XX / 100", zero internal role tags)
  const seriesTag = formatRtlCanvasText(sanitizeSeriesBadgeForCanvas(project.brand.seriesTag ?? ''));
  if (seriesTag) {
    applyCanvasTextDirection(ctx, seriesTag);
    ctx.font = makeFont(700, 22);
    const pillW = Math.min(460, Math.max(210, ctx.measureText(seriesTag).width + 42));
    const pillH = 38;
    const pillX = CANVAS_WIDTH - 78 - pillW;
    const pillY = isMaydan
      ? SAFE_ZONES.topStatusBarHeight - 4
      : SAFE_ZONES.topStatusBarHeight + 12;

    ctx.fillStyle = isMaydan ? 'rgba(11, 14, 20, 0.88)' : 'rgba(11, 13, 12, 0.88)';
    ctx.strokeStyle = isMaydan ? 'rgba(234, 179, 8, 0.4)' : 'rgba(255, 255, 255, 0.18)';
    ctx.lineWidth = isMaydan ? 1 : 1.5;
    ctx.beginPath();
    ctx.roundRect(pillX, pillY, pillW, pillH, 19);
    ctx.fill();
    ctx.stroke();

    // Small live dot
    ctx.fillStyle = isMaydan ? '#FACC15' : theme.accent;
    ctx.beginPath();
    ctx.arc(pillX + pillW - 18, pillY + pillH * 0.5, 4.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = isMaydan ? '#F8FAFC' : '#E4EAE6';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(seriesTag, pillX + pillW - 30, pillY + pillH * 0.5 + 1);
  }

  ctx.restore();
}

/**
 * 3.3 Debate Bait & Pause-and-Guess Trap:
 * Pauses tactical motion for ~2.5s while pulsing two glowing options ("خيار A" vs "خيار B" or "مين الغلطان؟")
 * before revealing or leaving the debate open for comments.
 */
export function drawDebateTrapOverlay(
  ctx: AnyCtx,
  config: DebateTrapConfig | undefined,
  sceneTimeSec: number,
  theme: BrandTheme
): boolean {
  if (!config || !config.enabled) return false;

  const startSec = config.triggerAtSec ?? 1.2;
  const durSec = config.pauseDurationSec ?? 2.5;
  const endSec = startSec + durSec;

  if (sceneTimeSec < startSec) return false;
  const isPausedWindow = sceneTimeSec <= endSec;

  if (!isPausedWindow && config.leaveOpenForComments) {
    // Keep a compact floating comment prompt at bottom of pitch
    ctx.save();
    const cx = SAFE_ZONES.pitchLeft + SAFE_ZONES.pitchWidth * 0.5;
    const y = SAFE_ZONES.pitchBottom - 62;
    ctx.fillStyle = 'rgba(11, 13, 12, 0.92)';
    ctx.strokeStyle = theme.accent;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(cx - 280, y, 560, 52, 16);
    ctx.fill();
    ctx.stroke();

    const prompt = formatRtlCanvasText('اكتب قرارك بالتعليقات (A أم B؟) 👇');
    applyCanvasTextDirection(ctx, prompt);
    ctx.fillStyle = theme.accent;
    ctx.font = makeFont(700, 25);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(prompt, cx, y + 27);
    ctx.restore();
    return false;
  }

  if (!isPausedWindow) return false;

  const localP = clamp01((sceneTimeSec - startSec) / Math.max(0.1, durSec));
  const pulse = 1 + 0.045 * Math.sin(sceneTimeSec * 9);
  const cx = SAFE_ZONES.pitchLeft + SAFE_ZONES.pitchWidth * 0.5;
  const cy = SAFE_ZONES.pitchTop + SAFE_ZONES.pitchHeight * 0.52;

  ctx.save();
  // Subtle dramatic dim
  ctx.fillStyle = 'rgba(6, 9, 8, 0.52)';
  ctx.fillRect(
    SAFE_ZONES.pitchLeft,
    SAFE_ZONES.pitchTop,
    SAFE_ZONES.pitchWidth,
    SAFE_ZONES.pitchHeight
  );

  // Main Debate Question Card
  const qFont = makeFont(900, 34);
  const qLines = computeWrappedLines(ctx, config.question, qFont, 580);
  const cardH = Math.max(92, qLines.length * 46 + 34);
  const cardY = cy - 155;

  ctx.fillStyle = 'rgba(11, 13, 12, 0.95)';
  ctx.strokeStyle = theme.accent;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(cx - 315, cardY, 630, cardH, 20);
  ctx.fill();
  ctx.stroke();

  ctx.font = qFont;
  ctx.fillStyle = theme.textPrimary;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  let ly = cardY + 20;
  for (const line of qLines) {
    const formatted = formatRtlCanvasText(line.plainText);
    applyCanvasTextDirection(ctx, formatted);
    ctx.fillText(formatted, cx, ly);
    ly += 46;
  }

  // Glowing Option A vs Option B cards
  const optY = cardY + cardH + 24;
  const optW = 298;
  const optH = 74;

  const drawOptionBox = (label: string, x: number, borderCol: string): void => {
    const formattedLabel = formatRtlCanvasText(label);
    ctx.save();
    ctx.translate(x + optW * 0.5, optY + optH * 0.5);
    ctx.scale(pulse, pulse);
    ctx.fillStyle = 'rgba(16, 20, 18, 0.94)';
    ctx.strokeStyle = borderCol;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(-optW * 0.5, -optH * 0.5, optW, optH, 16);
    ctx.fill();
    ctx.stroke();

    applyCanvasTextDirection(ctx, formattedLabel);
    ctx.fillStyle = borderCol;
    ctx.font = makeFont(900, 26);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(formattedLabel, 0, 2);
    ctx.restore();
  };

  drawOptionBox(config.optionA || 'خيار A: تمرير بالعمق', cx + 16, theme.accent);
  drawOptionBox(config.optionB || 'خيار B: سحب المدافع', cx - optW - 16, '#38BDF8');

  // Countdown progress bar at bottom of debate card
  const barW = 420;
  const barY = optY + optH + 22;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.beginPath();
  ctx.roundRect(cx - barW * 0.5, barY, barW, 10, 5);
  ctx.fill();

  ctx.fillStyle = theme.accent;
  ctx.beginPath();
  ctx.roundRect(cx - barW * 0.5, barY, barW * (1 - localP), 10, 5);
  ctx.fill();

  ctx.restore();
  return true;
}

/**
 * 3.4 "Hidden Detail" Rewatch Hook:
 * 1. Early in the Reel (around `targetTimeSec`), renders a subtle micro-action Easter-egg gesture on `targetPlayerNumber`.
 * 2. In the final 1.8s of the Reel, flashes the rewatch hook banner:
 *    "انتبهت شو ساوى رقم 7 بالثانية 4؟ ارجع شوفه 👀"
 */
export function drawHiddenDetailRewatchHook(
  ctx: AnyCtx,
  project: ReelProject,
  players: PlayerToken[],
  globalTimeMs: number,
  totalDurationMs: number,
  camera: Camera3D,
  theme: BrandTheme
): void {
  const hook = project.hiddenDetailHook;
  if (!hook || !hook.enabled) return;

  const globalSec = globalTimeMs / 1000;
  const targetSec = hook.targetTimeSec ?? 4;

  // 1. Subtle micro-action gesture around targetTimeSec (+-0.75s)
  if (Math.abs(globalSec - targetSec) <= 0.75) {
    const targetPlayer =
      players.find((p) => p.number === hook.targetPlayerNumber) ?? players[0];
    if (targetPlayer) {
      const st = pitchNormalizedToStage(targetPlayer.x, targetPlayer.y);
      const proj = project3D(st.x, st.y, 0, camera);
      ctx.save();
      ctx.fillStyle = 'rgba(11, 13, 12, 0.85)';
      ctx.strokeStyle = theme.accent;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.roundRect(proj.x - 42, proj.y - 62 * proj.scale, 84, 30, 10);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = theme.accent;
      ctx.font = makeFont(700, 18);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('👀 إشارة', proj.x, proj.y - 47 * proj.scale);
      ctx.restore();
    }
  }

  // 2. End-of-Reel 1.6s Rewatch Flash Prompt
  const remainingMs = totalDurationMs - globalTimeMs;
  if (remainingMs >= 0 && remainingMs <= 1650) {
    const enterP = easeSpringCallout(clamp01((1650 - remainingMs) / 320));
    const cx = SAFE_ZONES.pitchLeft + SAFE_ZONES.pitchWidth * 0.5;
    const y = SAFE_ZONES.headerBottom + 36;
    const text = formatRtlCanvasText(
      hook.promptText ||
        `انتبهت شو ساوى رقم ${hook.targetPlayerNumber} بالثانية ${hook.targetTimeSec}؟ ارجع شوفه 👀`
    );

    ctx.save();
    ctx.translate(cx, y);
    ctx.scale(0.88 + 0.12 * enterP, 0.88 + 0.12 * enterP);

    applyCanvasTextDirection(ctx, text);
    ctx.font = makeFont(900, 26);
    const w = Math.min(720, Math.max(360, ctx.measureText(text).width + 48));
    const h = 58;

    ctx.fillStyle = '#0B0D0C';
    ctx.strokeStyle = theme.accent;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(-w * 0.5, -h * 0.5, w, h, 18);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = theme.accent;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 0, 2);
    ctx.restore();
  }
}

/**
 * 3.2 Seamless Audio-Bridge Loop Banner:
 * Displays the grammatical closing->opening sentence bridge in the final 1.1s of the Reel.
 */
export function drawSeamlessLoopBridgeCue(
  ctx: AnyCtx,
  project: ReelProject,
  globalTimeMs: number,
  totalDurationMs: number,
  theme: BrandTheme
): void {
  if (!project.loopSeamless || !project.loopBridge) return;
  const remainingMs = totalDurationMs - globalTimeMs;
  if (remainingMs < 0 || remainingMs > 1100) return;

  const p = easeOutCubic(clamp01((1100 - remainingMs) / 300));
  const cx = SAFE_ZONES.pitchLeft + SAFE_ZONES.pitchWidth * 0.5;
  const y = SAFE_ZONES.pitchBottom + 34;

  ctx.save();
  ctx.globalAlpha = p;
  ctx.font = makeFont(700, 24);
  const text = formatRtlCanvasText(`${project.loopBridge.closingLine} ↺`);
  applyCanvasTextDirection(ctx, text);
  const w = Math.min(700, Math.max(240, ctx.measureText(text).width + 42));

  ctx.fillStyle = 'rgba(11, 13, 12, 0.9)';
  ctx.strokeStyle = theme.accent;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(cx - w * 0.5, y - 24, w, 48, 24);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = theme.accent;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, cx, y + 1);
  ctx.restore();
}
