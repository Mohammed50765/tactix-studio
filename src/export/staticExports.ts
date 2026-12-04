import { buildRenderCaches } from '../engine/caches';
import { type RenderAssets, renderFrame } from '../engine/renderer';
import {
  applyCanvasTextDirection,
  computeWrappedLines,
  formatRtlCanvasText,
  makeFont,
  stripTemplateBrackets,
} from '../engine/textLayout';
import { getTheme, isMaydanGoldTheme } from '../engine/themes';
import { CANVAS_HEIGHT, CANVAS_WIDTH, CAROUSEL_HEIGHT, CAROUSEL_WIDTH } from '../schema/defaults';
import type { ReelProject } from '../schema/projectSchema';
import { resolveProjectLaunchPack } from '../utils/viralAudit';
import { sanitizeFilename, triggerBlobDownload } from './mp4Exporter';

export interface StoryBridgeLayout {
  cardX: number;
  cardY: number;
  cardW: number;
  cardH: number;
  badgeY: number;
  badgeH: number;
  titleStartY: number;
  titleLineHeight: number;
  pollX: number;
  pollY: number;
  pollW: number;
  pollH: number;
}

/**
 * Pure deterministic layout for the 1080x1920 Story Teaser PNG.
 * Keeps the top title card tight around the typography (zero excess vertical void)
 * and aligns the bottom dotted poll container neatly for Instagram's native Poll sticker.
 */
export function computeStoryBridgeLayout(titleLineCount: number): StoryBridgeLayout {
  const clampedLines = Math.max(1, Math.min(2, Math.round(titleLineCount)));
  const cx = CANVAS_WIDTH * 0.5;
  const cardW = 880;
  const cardY = 236;
  const badgeY = cardY + 26;
  const badgeH = 44;
  const titleStartY = cardY + 94;
  const titleLineHeight = 58;
  const bottomPad = 26;
  const cardH = 94 + clampedLines * titleLineHeight + bottomPad;

  const pollW = 820;
  const pollH = 300;
  const pollY = 1230;

  return {
    cardX: cx - cardW * 0.5,
    cardY,
    cardW,
    cardH,
    badgeY,
    badgeH,
    titleStartY,
    titleLineHeight,
    pollX: cx - pollW * 0.5,
    pollY,
    pollW,
    pollH,
  };
}

function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('تعذر تحويل اللوحة إلى صورة PNG [EXPORT/PNG_ERROR]'));
    }, 'image/png');
  });
}

/**
 * Exports a crisp 1080x1920 Reel Cover PNG with optional 1:1 Instagram Profile Grid safe crop frame.
 */
export async function exportReelCoverPng(
  project: ReelProject,
  timeMs: number,
  options: { showProfileSafeFrame: boolean; assets?: RenderAssets }
): Promise<{ blob: Blob; filename: string }> {
  if (typeof document !== 'undefined' && document.fonts) {
    await document.fonts.ready;
  }
  const canvas = document.createElement('canvas');
  canvas.width = CANVAS_WIDTH;
  canvas.height = CANVAS_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('تعذر إنشاء سياق الغلاف [EXPORT/CANVAS_ERROR]');
  }

  const theme = getTheme(project.themeId);
  const caches = buildRenderCaches(theme);
  renderFrame(ctx, timeMs, project, theme, caches, {
    ...options.assets,
    showSafeZone: false,
    showProfileSquareCrop: options.showProfileSafeFrame,
    selectedPlayerId: undefined,
  });

  const blob = await canvasToPngBlob(canvas);
  return {
    blob,
    filename: sanitizeFilename(`${project.name}_cover`, 'png'),
  };
}

/**
 * 5.3 Story Bridge PNG Exporter ("تصدير صورة ستوري تمهيدية (PNG)"):
 * Renders a 1080x1920 dramatic tactical frame with a tight obsidian-glass title card,
 * properly formatted Arabic RTL typography, and a neatly aligned dotted Poll sticker container.
 * When `hideGuideText` is true, exports a clean empty dotted box ready for Instagram's native Poll sticker.
 */
export async function exportStoryBridgePng(
  project: ReelProject,
  timeMs: number,
  options?: { assets?: RenderAssets; hideGuideText?: boolean }
): Promise<{ blob: Blob; filename: string }> {
  if (typeof document !== 'undefined' && document.fonts) {
    await document.fonts.ready;
  }
  const canvas = document.createElement('canvas');
  canvas.width = CANVAS_WIDTH;
  canvas.height = CANVAS_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('تعذر إنشاء سياق صورة الستوري [EXPORT/CANVAS_ERROR]');
  }

  const theme = getTheme(project.themeId);
  const isMaydan = isMaydanGoldTheme(theme.id);
  const caches = buildRenderCaches(theme);
  const hideGuideText = Boolean(options?.hideGuideText);

  // Render the dramatic tactical frame at the selected timestamp
  renderFrame(ctx, timeMs, project, theme, caches, {
    ...options?.assets,
    showSafeZone: false,
    showProfileSquareCrop: false,
    selectedPlayerId: undefined,
  });

  const pack = resolveProjectLaunchPack(project);
  const teaser = pack.storyTeaser;
  const cx = CANVAS_WIDTH * 0.5;

  const rawHookTitle = stripTemplateBrackets(
    teaser?.storyHookTitle || pack.coverTitles.shock || project.name
  );
  const titleFont = makeFont(900, 46);
  const titleLines = computeWrappedLines(ctx, rawHookTitle, titleFont, 780).slice(0, 2);
  const layout = computeStoryBridgeLayout(titleLines.length);

  ctx.save();
  // Darkened matte obsidian glass veil across the stage
  ctx.fillStyle = isMaydan ? 'rgba(6, 7, 9, 0.70)' : 'rgba(8, 11, 10, 0.64)';
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

  // Compact Top Teaser Glass Card (tight vertical proportions around typography)
  ctx.fillStyle = isMaydan ? 'rgba(11, 14, 20, 0.94)' : 'rgba(14, 19, 17, 0.94)';
  ctx.strokeStyle = theme.accent;
  ctx.lineWidth = isMaydan ? 2.5 : 3;
  ctx.beginPath();
  ctx.roundRect(layout.cardX, layout.cardY, layout.cardW, layout.cardH, 28);
  ctx.fill();
  ctx.stroke();

  // Compact champagne-gold badge pill
  const badgeW = 330;
  ctx.fillStyle = theme.accent;
  ctx.beginPath();
  ctx.roundRect(cx - badgeW * 0.5, layout.badgeY, badgeW, layout.badgeH, 22);
  ctx.fill();

  const badgeText = formatRtlCanvasText('ريل تكتيكي جديد بعد قليل');
  applyCanvasTextDirection(ctx, badgeText);
  ctx.fillStyle = '#090B10';
  ctx.font = makeFont(900, 22);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(badgeText, cx, layout.badgeY + layout.badgeH * 0.5 + 1);

  // Tightly centered RTL Story Hook Title (max 2 crisp lines)
  ctx.font = titleFont;
  ctx.fillStyle = theme.textPrimary;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < titleLines.length; i++) {
    const lineText = formatRtlCanvasText(titleLines[i]!.plainText);
    applyCanvasTextDirection(ctx, lineText);
    const lineCenterY = layout.titleStartY + i * layout.titleLineHeight + layout.titleLineHeight * 0.45;
    ctx.fillText(lineText, cx, lineCenterY);
  }

  // Dedicated Bottom Dotted Poll Container (aligned cleanly for Instagram native Poll sticker)
  ctx.fillStyle = isMaydan ? 'rgba(10, 13, 18, 0.88)' : 'rgba(11, 13, 12, 0.88)';
  ctx.strokeStyle = theme.accent;
  ctx.lineWidth = 3;
  ctx.setLineDash([16, 12]);
  ctx.beginPath();
  ctx.roundRect(layout.pollX, layout.pollY, layout.pollW, layout.pollH, 26);
  ctx.fill();
  ctx.stroke();
  ctx.setLineDash([]);

  // Render guide text & coupled poll preview ONLY when hideGuideText is false
  if (!hideGuideText) {
    const guideHeader = formatRtlCanvasText('ضع ملصق التصويت هنا 👇');
    applyCanvasTextDirection(ctx, guideHeader);
    ctx.fillStyle = theme.accent;
    ctx.font = makeFont(900, 30);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(guideHeader, cx, layout.pollY + 56);

    const pollQuestion = formatRtlCanvasText(
      stripTemplateBrackets(teaser?.pollQuestion || pack.pinnedComment)
    );
    const qFont = makeFont(700, 28);
    const qLines = computeWrappedLines(ctx, pollQuestion, qFont, layout.pollW - 88).slice(0, 2);
    ctx.font = qFont;
    ctx.fillStyle = theme.textPrimary;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const qBaseY = qLines.length === 1 ? layout.pollY + 128 : layout.pollY + 114;
    for (let i = 0; i < qLines.length; i++) {
      const qLine = formatRtlCanvasText(qLines[i]!.plainText);
      applyCanvasTextDirection(ctx, qLine);
      ctx.fillText(qLine, cx, qBaseY + i * 38);
    }

    // Two neatly aligned Poll Option chips inside the guide box
    const optGap = 24;
    const optW = (layout.pollW - 96 - optGap) * 0.5;
    const optH = 60;
    const optY = layout.pollY + layout.pollH - optH - 28;
    const opt1X = cx + optGap * 0.5; // Right chip in RTL
    const opt2X = cx - optGap * 0.5 - optW; // Left chip in RTL

    const drawPollChip = (x: number, text: string): void => {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
      ctx.strokeStyle = isMaydan ? 'rgba(250, 204, 21, 0.35)' : 'rgba(201, 247, 58, 0.35)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(x, optY, optW, optH, 16);
      ctx.fill();
      ctx.stroke();

      const formatted = formatRtlCanvasText(stripTemplateBrackets(text));
      applyCanvasTextDirection(ctx, formatted);
      ctx.fillStyle = theme.textMuted;
      ctx.font = makeFont(700, 24);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(formatted, x + optW * 0.5, optY + optH * 0.5 + 1);
    };

    drawPollChip(opt1X, teaser?.pollOption1 || 'نعم، واضح');
    drawPollChip(opt2X, teaser?.pollOption2 || 'نحتاج شرحها');
  }

  ctx.restore();

  const blob = await canvasToPngBlob(canvas);
  return {
    blob,
    filename: sanitizeFilename(
      `${project.name}_story_${hideGuideText ? 'clean_poll' : 'bridge'}`,
      'png'
    ),
  };
}

/**
 * Exports every scene in the current Reel as a crisp 1080x1350 Instagram Carousel PNG
 * with subtle "اسحب ←" swipe indicator and slide numbering.
 */
export async function exportCarouselSlidesPng(
  project: ReelProject,
  assets?: RenderAssets
): Promise<Array<{ blob: Blob; filename: string; slideIndex: number }>> {
  if (typeof document !== 'undefined' && document.fonts) {
    await document.fonts.ready;
  }

  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = CANVAS_WIDTH;
  srcCanvas.height = CANVAS_HEIGHT;
  const srcCtx = srcCanvas.getContext('2d');

  const outCanvas = document.createElement('canvas');
  outCanvas.width = CAROUSEL_WIDTH;
  outCanvas.height = CAROUSEL_HEIGHT;
  const outCtx = outCanvas.getContext('2d');

  if (!srcCtx || !outCtx) {
    throw new Error('تعذر إنشاء سياق شرائح الكاروسيل [EXPORT/CANVAS_ERROR]');
  }

  const theme = getTheme(project.themeId);
  let caches = buildRenderCaches(theme);
  const slides: Array<{ blob: Blob; filename: string; slideIndex: number }> = [];

  let cursorMs = 0;
  for (let i = 0; i < project.scenes.length; i++) {
    const scene = project.scenes[i]!;
    const sampleMs = cursorMs + Math.round(scene.durationMs * 0.72);
    caches = renderFrame(srcCtx, sampleMs, project, theme, caches, {
      ...assets,
      showSafeZone: false,
      showProfileSquareCrop: false,
      selectedPlayerId: undefined,
    });

    outCtx.fillStyle = theme.stageBg;
    outCtx.fillRect(0, 0, CAROUSEL_WIDTH, CAROUSEL_HEIGHT);

    const srcCropTop = 105;
    const srcCropH = 1560;
    const scale = CAROUSEL_HEIGHT / srcCropH;
    const drawW = CANVAS_WIDTH * scale;
    const drawX = (CAROUSEL_WIDTH - drawW) * 0.5;
    outCtx.drawImage(
      srcCanvas,
      0,
      srcCropTop,
      CANVAS_WIDTH,
      srcCropH,
      drawX,
      0,
      drawW,
      CAROUSEL_HEIGHT
    );

    outCtx.save();
    outCtx.fillStyle = theme.textMuted;
    outCtx.font = makeFont(500, 24);
    outCtx.textBaseline = 'middle';
    outCtx.textAlign = 'right';
    outCtx.fillText(`${i + 1} / ${project.scenes.length}`, CAROUSEL_WIDTH - 48, CAROUSEL_HEIGHT - 44);

    if (i < project.scenes.length - 1) {
      const swipeText = formatRtlCanvasText('اسحب ←');
      applyCanvasTextDirection(outCtx, swipeText);
      outCtx.fillStyle = theme.accent;
      outCtx.font = makeFont(700, 26);
      outCtx.textAlign = 'left';
      outCtx.fillText(swipeText, 48, CAROUSEL_HEIGHT - 44);
    }
    outCtx.restore();

    const blob = await canvasToPngBlob(outCanvas);
    slides.push({
      blob,
      filename: sanitizeFilename(`${project.name}_slide_${String(i + 1).padStart(2, '0')}`, 'png'),
      slideIndex: i + 1,
    });

    cursorMs += scene.durationMs;
  }

  return slides;
}

export function downloadStaticExport(blob: Blob, filename: string): void {
  triggerBlobDownload(blob, filename);
}

