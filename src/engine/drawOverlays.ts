import { CANVAS_HEIGHT, CANVAS_WIDTH, SAFE_ZONES, TYPOGRAPHY } from '../schema/defaults';
import type { BrandConfig, ReelScene } from '../schema/projectSchema';
import { clamp01, easeOutCubic, easeReturn2D, easeSpringCallout } from './easing';
import { type BrandTheme, applyDualThemeBrandDefaults, isMaydanGoldTheme } from './themes';
import {
  applyCanvasTextDirection,
  computeWrappedLines,
  deduplicateConsecutiveWords,
  drawRtlSpannedLine,
  formatRtlCanvasText,
  makeFont,
  sanitizeCanvasSubtitle,
  sanitizeSeriesBadgeForCanvas,
  stripTemplateBrackets,
} from './textLayout';
import {
  ensureArabicCanvasLabel,
  naturalizeArabicTacticalText,
} from '../factory/tacticalTextRules';

type AnyCtx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

function cleanArOverlay(text: string): string {
  return /[\u0600-\u06FF]/.test(text) ? naturalizeArabicTacticalText(text) : text;
}

/**
 * Draws the scene header inside the Instagram safe top header zone (Y: 135px - 370px).
 */
export function drawSceneHeader(
  ctx: AnyCtx,
  scene: ReelScene,
  localTimeMs: number,
  theme: BrandTheme,
  hasSeriesBadge = false
): void {
  const isIntro = scene.kind === 'intro_3d' || scene.beatRole === 'hook';
  const enterP = isIntro ? 1 : easeReturn2D(Math.min(1, localTimeMs / 320));
  // Frame-0 Action: zero black fade-in or slide delay on Beat 1 Hook
  const translateY = isIntro ? 0 : 12 * (1 - enterP);
  const alpha = isIntro ? 1 : 0.35 + 0.65 * enterP;
  // Series pill occupies Y=132..170; add clean vertical breathing room below it when present
  const seriesClearanceY = hasSeriesBadge ? 56 : 0;

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(0, translateY);

  const safeTitle = cleanArOverlay(deduplicateConsecutiveWords(scene.title));
  const safeSubtitle = scene.subtitle ? cleanArOverlay(sanitizeCanvasSubtitle(scene.subtitle)) : '';

  if (scene.kind === 'intro_3d') {
    // Hook Opening Title: 136px weight 900 centered (RTL anchored)
    const hookFont = makeFont(900, TYPOGRAPHY.hookTitleSize);
    const lines = computeWrappedLines(ctx, safeTitle, hookFont, 920);
    ctx.font = hookFont;
    ctx.textBaseline = 'top';
    let y = SAFE_ZONES.headerTop + 8 + seriesClearanceY;
    const lineStep = lines.length > 1 && hasSeriesBadge ? 136 : 158;
    for (const line of lines.slice(0, 2)) {
      drawRtlSpannedLine(ctx, line, CANVAS_WIDTH * 0.5, y, 'center', theme.textPrimary, theme.accent);
      y += lineStep;
    }

    if (safeSubtitle) {
      const subFont = makeFont(500, TYPOGRAPHY.subtitleSize);
      const subLines = computeWrappedLines(ctx, safeSubtitle, subFont, 840);
      ctx.font = subFont;
      ctx.fillStyle = theme.accent;
      ctx.textAlign = 'center';
      let sy = y + (hasSeriesBadge ? 10 : 14);
      for (const sl of subLines.slice(0, 2)) {
        const formatted = formatRtlCanvasText(sl.plainText);
        applyCanvasTextDirection(ctx, formatted);
        ctx.fillText(formatted, CANVAS_WIDTH * 0.5, sy);
        sy += TYPOGRAPHY.subtitleSize * TYPOGRAPHY.subtitleLineHeight;
      }
    }
    ctx.restore();
    return;
  }

  // Standard RTL scene header right-aligned within safe margin
  const rightAnchorX = CANVAS_WIDTH - 92;
  let titleY = SAFE_ZONES.headerTop + 8 + seriesClearanceY;

  // Scene Number Pill (72px x 36px, border-radius 18px, accent fill, #0B0D0C bold)
  if (scene.badge) {
    const bw = TYPOGRAPHY.badgeWidth;
    const bh = TYPOGRAPHY.badgeHeight;
    const bx = rightAnchorX - bw;
    ctx.fillStyle = scene.beatRole === 'mistake' ? theme.danger : theme.accent;
    ctx.beginPath();
    ctx.roundRect(bx, titleY, bw, bh, TYPOGRAPHY.badgeRadius);
    ctx.fill();

    ctx.fillStyle = scene.beatRole === 'mistake' ? '#FFFFFF' : '#090B10';
    ctx.direction = 'ltr';
    ctx.font = makeFont(900, 22);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(stripTemplateBrackets(scene.badge), bx + bw * 0.5, titleY + bh * 0.5 + 1);
    titleY += bh + (hasSeriesBadge ? 14 : 18);
  }

  // Scene Title: 68px weight 700 RTL right-aligned
  const titleFont = makeFont(700, TYPOGRAPHY.sceneTitleSize);
  const titleLines = computeWrappedLines(ctx, safeTitle, titleFont, 880);
  ctx.font = titleFont;
  ctx.textBaseline = 'top';
  for (const line of titleLines.slice(0, 2)) {
    drawRtlSpannedLine(
      ctx,
      line,
      rightAnchorX,
      titleY,
      'right',
      theme.textPrimary,
      scene.beatRole === 'mistake' ? theme.danger : theme.accent
    );
    titleY += hasSeriesBadge ? 72 : 76;
  }

  // Subtitle: 32px weight 500 line-height 1.45
  if (safeSubtitle) {
    const subFont = makeFont(500, TYPOGRAPHY.subtitleSize);
    const subLines = computeWrappedLines(ctx, safeSubtitle, subFont, 860);
    ctx.font = subFont;
    ctx.fillStyle = theme.textMuted;
    ctx.textAlign = 'right';
    let sy = titleY + (hasSeriesBadge ? 6 : 10);
    for (const line of subLines.slice(0, 2)) {
      const formatted = formatRtlCanvasText(line.plainText);
      applyCanvasTextDirection(ctx, formatted);
      ctx.fillText(formatted, rightAnchorX, sy);
      sy += TYPOGRAPHY.subtitleSize * TYPOGRAPHY.subtitleLineHeight;
    }
  }

  ctx.restore();
}

export function drawWrongRightOverlay(
  ctx: AnyCtx,
  phase: 'wrong' | 'rewind' | 'right',
  label: string,
  phaseProgress: number,
  theme: BrandTheme
): void {
  const isMaydan = isMaydanGoldTheme(theme.id);
  ctx.save();
  if (phase === 'wrong') {
    // Subtle crimson tint across pitch stage
    ctx.fillStyle = 'rgba(244, 63, 94, 0.10)';
    ctx.fillRect(
      SAFE_ZONES.pitchLeft,
      SAFE_ZONES.pitchTop,
      SAFE_ZONES.pitchWidth,
      SAFE_ZONES.pitchHeight
    );
  } else if (phase === 'rewind') {
    // Crisp rewind scan bar + rewind badge
    const barY = SAFE_ZONES.pitchBottom - phaseProgress * SAFE_ZONES.pitchHeight;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.fillRect(SAFE_ZONES.pitchLeft, barY - 12, SAFE_ZONES.pitchWidth, 24);
  }

  const badgeText = formatRtlCanvasText(
    phase === 'rewind' ? 'إعادة اللقطة ⏪' : ensureArabicCanvasLabel(label)
  );
  // Strictly Crisp Crimson #F43F5E for ❌ mistake badges and Emerald #10B981 for ✅ right badges in Maydan Gold
  const badgeColor =
    phase === 'wrong'
      ? isMaydan
        ? '#F43F5E'
        : theme.danger
      : phase === 'rewind'
      ? '#F8FAFC'
      : isMaydan
      ? '#10B981'
      : theme.success;
  const pop = easeSpringCallout(Math.min(1, phaseProgress * 3.5));

  ctx.translate(SAFE_ZONES.pitchLeft + SAFE_ZONES.pitchWidth * 0.5, SAFE_ZONES.pitchTop - 36);
  ctx.scale(0.85 + 0.15 * pop, 0.85 + 0.15 * pop);

  applyCanvasTextDirection(ctx, badgeText);
  ctx.font = makeFont(700, 30);
  const w = Math.max(190, ctx.measureText(badgeText).width + 54);
  ctx.fillStyle = badgeColor;
  ctx.beginPath();
  ctx.roundRect(-w * 0.5, -28, w, 56, 28);
  ctx.fill();

  ctx.fillStyle = '#090B10';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(badgeText, 0, 2);
  ctx.restore();
}

export function drawPauseGuessOverlay(
  ctx: AnyCtx,
  question: string,
  seconds: number,
  countdownProgress: number,
  answerLabel: string | undefined,
  revealed: boolean,
  theme: BrandTheme
): void {
  const isMaydan = isMaydanGoldTheme(theme.id);
  const cx = SAFE_ZONES.pitchLeft + SAFE_ZONES.pitchWidth * 0.5;
  const cy = SAFE_ZONES.pitchTop + SAFE_ZONES.pitchHeight * 0.48;

  ctx.save();
  if (!revealed) {
    // Freeze-frame dim + radial 3..2..1 countdown ring
    ctx.fillStyle = 'rgba(6, 7, 9, 0.46)';
    ctx.fillRect(
      SAFE_ZONES.pitchLeft,
      SAFE_ZONES.pitchTop,
      SAFE_ZONES.pitchWidth,
      SAFE_ZONES.pitchHeight
    );

    const remaining = Math.max(1, Math.ceil(seconds * (1 - countdownProgress)));
    const ringR = 82;

    ctx.fillStyle = isMaydan ? 'rgba(11, 14, 20, 0.88)' : 'rgba(11, 13, 12, 0.88)';
    ctx.beginPath();
    ctx.arc(cx, cy, ringR + 12, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = theme.accent;
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(
      cx,
      cy,
      ringR,
      -Math.PI * 0.5,
      -Math.PI * 0.5 + Math.PI * 2 * (1 - countdownProgress)
    );
    ctx.stroke();

    ctx.fillStyle = theme.accent;
    ctx.font = makeFont(900, 74);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(remaining), cx, cy + 4);

    // Comment-bait question banner
    ctx.font = makeFont(700, 34);
    const lines = computeWrappedLines(ctx, cleanArOverlay(question), makeFont(700, 34), 600);
    const bannerH = Math.max(76, lines.length * 46 + 32);
    const bannerY = cy + ringR + 44;

    ctx.fillStyle = isMaydan ? 'rgba(11, 14, 20, 0.88)' : 'rgba(11, 13, 12, 0.92)';
    ctx.strokeStyle = isMaydan ? 'rgba(234, 179, 8, 0.4)' : theme.accent;
    ctx.lineWidth = isMaydan ? 1.5 : 2.5;
    ctx.beginPath();
    ctx.roundRect(cx - 315, bannerY, 630, bannerH, 18);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = theme.textPrimary;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    let ly = bannerY + 18;
    for (const line of lines) {
      const formatted = formatRtlCanvasText(line.plainText);
      applyCanvasTextDirection(ctx, formatted);
      ctx.fillText(formatted, cx, ly);
      ly += 46;
    }
  } else if (answerLabel) {
    // Crisp answer reveal banner
    const cleanAnswer = formatRtlCanvasText(cleanArOverlay(answerLabel));
    applyCanvasTextDirection(ctx, cleanAnswer);
    ctx.font = makeFont(700, 32);
    const w = Math.min(620, Math.max(240, ctx.measureText(cleanAnswer).width + 60));
    const y = SAFE_ZONES.pitchBottom - 82;
    ctx.fillStyle = theme.accent;
    ctx.beginPath();
    ctx.roundRect(cx - w * 0.5, y, w, 62, 16);
    ctx.fill();

    ctx.fillStyle = '#090B10';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(cleanAnswer, cx, y + 32);
  }
  ctx.restore();
}

export function drawVsOverlay(
  ctx: AnyCtx,
  topLabel: string,
  bottomLabel: string,
  votePercentTop: number,
  progress: number,
  theme: BrandTheme
): void {
  const isMaydan = isMaydanGoldTheme(theme.id);
  const { pitchLeft, pitchTop, pitchWidth, pitchHeight } = SAFE_ZONES;
  const cx = pitchLeft + pitchWidth * 0.5;
  const midY = pitchTop + pitchHeight * 0.5;
  const p = easeOutCubic(clamp01(progress * 2.2));

  ctx.save();
  // Horizontal VS split beam
  ctx.strokeStyle = theme.accent;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(pitchLeft, midY);
  ctx.lineTo(pitchLeft + pitchWidth * p, midY);
  ctx.stroke();

  // Center VS medal
  ctx.fillStyle = theme.accent;
  ctx.beginPath();
  ctx.arc(cx, midY, 38 * p, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#090B10';
  ctx.font = makeFont(900, 30);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('VS', cx, midY + 2);

  // Top & Bottom Option tags
  const drawTag = (label: string, y: number, pct: number, isTop: boolean): void => {
    const clean = formatRtlCanvasText(cleanArOverlay(label));
    ctx.fillStyle = isMaydan ? 'rgba(11, 14, 20, 0.88)' : 'rgba(11, 13, 12, 0.9)';
    ctx.strokeStyle = isTop ? theme.accent : theme.opponentStroke;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(pitchLeft + 24, y, pitchWidth - 48, 64, 14);
    ctx.fill();
    ctx.stroke();

    applyCanvasTextDirection(ctx, clean);
    ctx.fillStyle = isTop ? theme.accent : theme.textPrimary;
    ctx.font = makeFont(700, 30);
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(clean, pitchLeft + pitchWidth - 46, y + 33);

    ctx.direction = 'ltr';
    ctx.fillStyle = theme.textMuted;
    ctx.font = makeFont(700, 26);
    ctx.textAlign = 'left';
    ctx.fillText(`${Math.round(pct * p)}%`, pitchLeft + 46, y + 33);
  };

  drawTag(topLabel, pitchTop + 26, votePercentTop, true);
  drawTag(bottomLabel, pitchTop + pitchHeight - 90, 100 - votePercentTop, false);
  ctx.restore();
}

export function drawChecklistOverlay(
  ctx: AnyCtx,
  items: Array<{ text: string; accentWord: string }>,
  localTimeMs: number,
  sceneDurationMs: number,
  theme: BrandTheme
): void {
  if (items.length === 0) return;

  // Dimmed backdrop over pitch (30% visibility)
  ctx.save();
  ctx.fillStyle = isMaydanGoldTheme(theme.id)
    ? 'rgba(6, 7, 9, 0.78)'
    : 'rgba(11, 13, 12, 0.72)';
  ctx.fillRect(0, SAFE_ZONES.headerBottom + 20, CANVAS_WIDTH, 1260);

  const font = makeFont(700, TYPOGRAPHY.checklistSize);
  ctx.font = font;
  ctx.textBaseline = 'middle';

  const startY = SAFE_ZONES.pitchTop + 90;
  const spacing = Math.min(200, Math.floor(900 / Math.max(1, items.length)));
  const perItemStep = Math.min(850, (sceneDurationMs * 0.7) / Math.max(1, items.length));

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (!item) continue;
    const appearMs = localTimeMs - i * perItemStep;
    if (appearMs <= 0) continue;

    const p = easeOutCubic(Math.min(1, appearMs / 350));
    const y = startY + i * spacing + 14 * (1 - p);

    ctx.save();
    ctx.globalAlpha = p;

    const lines = computeWrappedLines(ctx, cleanArOverlay(item.text), font, 840, item.accentWord);
    // Subtle index marker on the right
    ctx.fillStyle = theme.accent;
    ctx.font = makeFont(900, 26);
    ctx.textAlign = 'center';
    ctx.fillText(`0${i + 1}`, CANVAS_WIDTH - 120, y);

    ctx.font = font;
    let ly = y;
    for (const line of lines.slice(0, 2)) {
      drawRtlSpannedLine(ctx, line, CANVAS_WIDTH * 0.5, ly, 'center', theme.textPrimary, theme.accent);
      ly += 60;
    }

    // Hairline divider
    if (i < items.length - 1) {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(160, y + spacing * 0.52);
      ctx.lineTo(CANVAS_WIDTH - 160, y + spacing * 0.52);
      ctx.stroke();
    }

    ctx.restore();
  }
  ctx.restore();
}

export function drawOutroOverlay(
  ctx: AnyCtx,
  scene: ReelScene,
  brand: BrandConfig,
  localTimeMs: number,
  theme: BrandTheme,
  viralCommentCTA?: string
): void {
  const isMaydan = isMaydanGoldTheme(theme.id);
  const resolvedBrand = applyDualThemeBrandDefaults(
    brand,
    isMaydan ? 'maydan-gold' : 'tactix-classic'
  );
  const p = easeReturn2D(Math.min(1, localTimeMs / 360));
  const cx = CANVAS_WIDTH * 0.5;
  const cy = CANVAS_HEIGHT * 0.42;

  ctx.save();
  ctx.fillStyle = isMaydan ? 'rgba(6, 7, 9, 0.90)' : 'rgba(11, 13, 12, 0.86)';
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

  ctx.globalAlpha = 0.25 + 0.75 * p;
  ctx.translate(0, 16 * (1 - p));

  // Optional Series Episode Pill above emblem (strictly "الحلقة XX / 100")
  const outroSeriesTag = formatRtlCanvasText(
    sanitizeSeriesBadgeForCanvas(resolvedBrand.seriesTag ?? '')
  );
  if (outroSeriesTag) {
    applyCanvasTextDirection(ctx, outroSeriesTag);
    ctx.font = makeFont(700, 26);
    const spW = Math.min(440, Math.max(220, ctx.measureText(outroSeriesTag).width + 52));
    const spY = cy - 236;
    ctx.fillStyle = isMaydan ? 'rgba(250, 204, 21, 0.14)' : 'rgba(201, 247, 58, 0.14)';
    ctx.strokeStyle = isMaydan ? 'rgba(250, 204, 21, 0.45)' : theme.accent;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(cx - spW * 0.5, spY, spW, 44, 22);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = theme.accent;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(outroSeriesTag, cx, spY + 23);
  }

  // Brand emblem box (Clean Maydan Logo)
  ctx.fillStyle = isMaydan ? 'rgba(11, 14, 20, 0.92)' : 'transparent';
  ctx.strokeStyle = theme.accent;
  ctx.lineWidth = isMaydan ? 2.5 : 4;
  ctx.beginPath();
  ctx.roundRect(cx - 220, cy - 170, 440, 158, 24);
  if (isMaydan) ctx.fill();
  ctx.stroke();

  const arName = formatRtlCanvasText(resolvedBrand.brandNameAr || (isMaydan ? 'ميدان' : 'خُطّة'));
  applyCanvasTextDirection(ctx, arName);
  ctx.fillStyle = theme.accent;
  ctx.font = makeFont(900, 82);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(arName, cx, cy - 108);

  ctx.direction = 'ltr';
  ctx.fillStyle = theme.textPrimary;
  ctx.font = makeFont(700, 28);
  ctx.fillText(
    stripTemplateBrackets(resolvedBrand.brandNameEn || (isMaydan ? 'MAYDAN • 6v6' : 'TACTIX')),
    cx,
    cy - 40
  );

  // Beat 4 Dedicated Viral Comment CTA Card (debate-sparking question prompting comment/mention)
  const rawCta =
    viralCommentCTA?.trim() ||
    (resolvedBrand.showPromoOutro
      ? resolvedBrand.promoCtaText || scene.subtitle || scene.title
      : scene.subtitle || scene.title);
  const ctaText = formatRtlCanvasText(
    cleanArOverlay(
      resolvedBrand.showMaydanPlug !== true && rawCta.includes('رتّب فريقك السداسي')
        ? scene.subtitle || scene.title
        : rawCta
    )
  );

  const ctaFont = makeFont(900, 44);
  const ctaLines = computeWrappedLines(ctx, ctaText, ctaFont, 780);
  const visibleCtaLines = ctaLines.slice(0, 3);
  const ctaCardH = Math.max(150, 72 + visibleCtaLines.length * 64 + 34);
  const ctaCardY = cy + 32;

  ctx.fillStyle = isMaydan ? 'rgba(11, 14, 20, 0.94)' : 'rgba(18, 23, 20, 0.94)';
  ctx.strokeStyle = isMaydan ? 'rgba(250, 204, 21, 0.45)' : theme.accent;
  ctx.lineWidth = isMaydan ? 2 : 2.5;
  ctx.beginPath();
  ctx.roundRect(cx - 430, ctaCardY, 860, ctaCardH, 26);
  ctx.fill();
  ctx.stroke();

  // Small top cue pill inside CTA card
  const cuePillText = formatRtlCanvasText('شاركنا رأيك بالتعليقات');
  applyCanvasTextDirection(ctx, cuePillText);
  ctx.fillStyle = isMaydan ? 'rgba(250, 204, 21, 0.16)' : 'rgba(201, 247, 58, 0.16)';
  ctx.beginPath();
  ctx.roundRect(cx - 150, ctaCardY + 22, 300, 38, 19);
  ctx.fill();
  ctx.fillStyle = theme.accent;
  ctx.font = makeFont(700, 22);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(cuePillText, cx, ctaCardY + 42);

  // Main Viral Comment CTA question
  ctx.font = ctaFont;
  ctx.textBaseline = 'top';
  let ly = ctaCardY + 80;
  for (const line of visibleCtaLines) {
    drawRtlSpannedLine(ctx, line, cx, ly, 'center', theme.textPrimary, theme.accent);
    ly += 64;
  }

  // Subtle @handle profile cue capsule below CTA card
  const handleY = ctaCardY + ctaCardH + 34;
  ctx.fillStyle = theme.accent;
  ctx.beginPath();
  ctx.roundRect(cx - 185, handleY, 370, 60, 30);
  ctx.fill();

  ctx.fillStyle = '#090B10';
  ctx.font = makeFont(700, 29);
  ctx.direction = 'ltr';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(
    stripTemplateBrackets(resolvedBrand.igHandle || (isMaydan ? '@Maydan.tactics' : '@tactix.football')),
    cx,
    handleY + 31
  );

  // Subtle profile follow cue
  const profileCue = formatRtlCanvasText('تابع الحساب لتكتيك سداسي يومي');
  applyCanvasTextDirection(ctx, profileCue);
  ctx.fillStyle = theme.textMuted;
  ctx.font = makeFont(500, 25);
  ctx.fillText(profileCue, cx, handleY + 94);

  if (resolvedBrand.showMaydanPlug === true) {
    const plugText = formatRtlCanvasText(
      resolvedBrand.maydanPlugText ||
        'رتّب فريقك السداسي مجاناً على تطبيق ميدان • الرابط بالبايو'
    );
    applyCanvasTextDirection(ctx, plugText);
    ctx.fillStyle = isMaydan ? '#FACC15' : theme.textMuted;
    ctx.font = makeFont(700, 24);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(plugText, cx, SAFE_ZONES.bottomCaptionTop - 54);
  }

  ctx.restore();
}

export function drawWatermark(ctx: AnyCtx, brand: BrandConfig, theme: BrandTheme): void {
  const isMaydan = isMaydanGoldTheme(theme.id);
  const resolvedBrand = applyDualThemeBrandDefaults(
    brand,
    isMaydan ? 'maydan-gold' : 'tactix-classic'
  );
  ctx.save();
  ctx.direction = 'ltr';
  ctx.fillStyle = theme.textMuted;
  ctx.font = makeFont(500, 26);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(
    `${stripTemplateBrackets(resolvedBrand.igHandle)}  ·  ${stripTemplateBrackets(resolvedBrand.brandNameEn)}`,
    CANVAS_WIDTH * 0.5,
    SAFE_ZONES.watermarkY
  );
  ctx.restore();
}

export function drawIgSafeZoneGhost(ctx: AnyCtx, showProfileSquareCrop = false): void {
  ctx.save();
  // Top status bar safe boundary (0..120px)
  ctx.fillStyle = 'rgba(255, 59, 92, 0.14)';
  ctx.fillRect(0, 0, CANVAS_WIDTH, SAFE_ZONES.topStatusBarHeight);

  // Right Instagram Reels action rail (Like / Comment / Share / Audio)
  const railX = CANVAS_WIDTH - SAFE_ZONES.rightRailWidth;
  ctx.fillStyle = 'rgba(255, 59, 92, 0.12)';
  ctx.fillRect(railX, 920, SAFE_ZONES.rightRailWidth, 700);

  // Ghost circles for IG action buttons
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
  ctx.lineWidth = 2.5;
  const railCenterX = railX + 115;
  for (const by of [1040, 1170, 1300, 1430, 1545]) {
    ctx.beginPath();
    ctx.arc(railCenterX, by, 30, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Bottom caption & audio bar safe area (Y: 1620..1920)
  ctx.fillStyle = 'rgba(255, 59, 92, 0.14)';
  ctx.fillRect(0, SAFE_ZONES.bottomCaptionTop, CANVAS_WIDTH, CANVAS_HEIGHT - SAFE_ZONES.bottomCaptionTop);

  // Pitch Safe Boundary outline
  ctx.strokeStyle = 'rgba(201, 247, 58, 0.65)';
  ctx.lineWidth = 2;
  ctx.setLineDash([12, 8]);
  ctx.strokeRect(
    SAFE_ZONES.pitchLeft,
    SAFE_ZONES.pitchTop,
    SAFE_ZONES.pitchWidth,
    SAFE_ZONES.pitchHeight
  );

  // Optional 1:1 Profile Grid Safe Crop Frame for Reel Covers
  if (showProfileSquareCrop) {
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.9)';
    ctx.lineWidth = 4;
    ctx.setLineDash([18, 12]);
    ctx.strokeRect(
      4,
      SAFE_ZONES.coverProfileCropTop,
      SAFE_ZONES.coverProfileCropSize - 8,
      SAFE_ZONES.coverProfileCropSize
    );
  }
  ctx.setLineDash([]);

  const safeLabel = formatRtlCanvasText('منطقة أمان إنستغرام ريلز (1080×1920)');
  applyCanvasTextDirection(ctx, safeLabel);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.font = makeFont(500, 22);
  ctx.textAlign = 'center';
  ctx.fillText(safeLabel, CANVAS_WIDTH * 0.5, 64);
  ctx.restore();
}
