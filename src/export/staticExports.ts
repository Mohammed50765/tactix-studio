import { buildRenderCaches } from '../engine/caches';
import { type RenderAssets, renderFrame } from '../engine/renderer';
import { computeWrappedLines, makeFont, stripTemplateBrackets } from '../engine/textLayout';
import { getTheme, isMaydanGoldTheme } from '../engine/themes';
import { CANVAS_HEIGHT, CANVAS_WIDTH, CAROUSEL_HEIGHT, CAROUSEL_WIDTH } from '../schema/defaults';
import type { ReelProject } from '../schema/projectSchema';
import { resolveProjectLaunchPack } from '../utils/viralAudit';
import { sanitizeFilename, triggerBlobDownload } from './mp4Exporter';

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
 * Renders a 1080x1920 dramatic tactical frame with a darkened glass card, teaser title,
 * and a dedicated empty poll sticker zone ("ضع ملصق التصويت هنا 👇") to warm up the audience on Stories.
 */
export async function exportStoryBridgePng(
  project: ReelProject,
  timeMs: number,
  options?: { assets?: RenderAssets }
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

  // Render the dramatic tactical frame at the selected timestamp
  renderFrame(ctx, timeMs, project, theme, caches, {
    ...options?.assets,
    showSafeZone: false,
    showProfileSquareCrop: false,
    selectedPlayerId: undefined,
  });

  const pack = resolveProjectLaunchPack(project);
  const cx = CANVAS_WIDTH * 0.5;

  ctx.save();
  // Darkened glass overlay across the stage
  ctx.fillStyle = isMaydan ? 'rgba(6, 7, 9, 0.72)' : 'rgba(8, 11, 10, 0.66)';
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

  // Top Teaser Glass Card
  const cardW = 900;
  const cardH = 380;
  const cardX = cx - cardW * 0.5;
  const cardY = 260;

  ctx.fillStyle = isMaydan ? 'rgba(11, 14, 20, 0.92)' : 'rgba(14, 19, 17, 0.94)';
  ctx.strokeStyle = theme.accent;
  ctx.lineWidth = isMaydan ? 2.5 : 3.5;
  ctx.beginPath();
  ctx.roundRect(cardX, cardY, cardW, cardH, 32);
  ctx.fill();
  ctx.stroke();

  // Badge pill
  ctx.fillStyle = theme.accent;
  ctx.beginPath();
  ctx.roundRect(cx - 170, cardY + 34, 340, 48, 24);
  ctx.fill();

  ctx.fillStyle = '#090B10';
  ctx.font = makeFont(900, 24);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('🔥 ريل تكتيكي جديد بعد قليل', cx, cardY + 59);

  // Teaser Shock Question / Title
  const titleFont = makeFont(900, 46);
  const titleLines = computeWrappedLines(
    ctx,
    stripTemplateBrackets(pack.coverTitles.shock),
    titleFont,
    780
  );
  ctx.font = titleFont;
  ctx.fillStyle = theme.textPrimary;
  ctx.textBaseline = 'top';
  let ty = cardY + 115;
  for (const line of titleLines.slice(0, 3)) {
    ctx.fillText(line.plainText, cx, ty);
    ty += 62;
  }

  // Dedicated Poll Sticker Zone ("ضع ملصق التصويت هنا 👇")
  const pollW = 820;
  const pollH = 340;
  const pollX = cx - pollW * 0.5;
  const pollY = 1140;

  ctx.fillStyle = isMaydan ? 'rgba(11, 14, 20, 0.88)' : 'rgba(11, 13, 12, 0.88)';
  ctx.strokeStyle = theme.accent;
  ctx.lineWidth = 3;
  ctx.setLineDash([18, 12]);
  ctx.beginPath();
  ctx.roundRect(pollX, pollY, pollW, pollH, 28);
  ctx.fill();
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.fillStyle = theme.accent;
  ctx.font = makeFont(900, 36);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('ضع ملصق التصويت هنا 👇', cx, pollY + 110);

  ctx.fillStyle = theme.textMuted;
  ctx.font = makeFont(700, 28);
  ctx.fillText(stripTemplateBrackets(pack.pinnedComment).slice(0, 58), cx, pollY + 185);
  ctx.fillText('(نعم أعرف السبب ✅  /  أحتاج شرح التكتيك 🧠)', cx, pollY + 245);

  ctx.restore();

  const blob = await canvasToPngBlob(canvas);
  return {
    blob,
    filename: sanitizeFilename(`${project.name}_story_bridge`, 'png'),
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
      outCtx.fillStyle = theme.accent;
      outCtx.font = makeFont(700, 26);
      outCtx.textAlign = 'left';
      outCtx.fillText('← اسحب', 48, CAROUSEL_HEIGHT - 44);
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
