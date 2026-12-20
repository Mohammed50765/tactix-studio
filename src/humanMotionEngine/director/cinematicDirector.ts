import {
  evaluateSceneGraphOverlaysAtTime,
  SceneGraphAudioCue,
  SceneGraphCameraShot,
  SceneGraphOverlayCue,
  TacticalSceneGraph,
} from './sceneGraph';

/**
 * Phase 10 Cinematic & Editing Director.
 * Enriches a `TacticalSceneGraph` with multi-angle camera shot coverage, Arabic RTL / English LTR
 * broadcast captions & tactical callout layers, and synchronized narration + match SFX audio cues.
 */
export function applyCinematicDirection(graph: TacticalSceneGraph): TacticalSceneGraph {
  const duration = Math.max(4, graph.durationSec);
  const isRtl = graph.language === 'ar';
  const sortedBeats = [...graph.beats].sort((a, b) => a.startSec - b.startSec);

  const primaryAttacker =
    graph.players.find((p) => p.startsWithBall)?.id ??
    graph.players.find((p) => p.team === 'home')?.id ??
    'ball';
  const finisher =
    graph.actions.find((a) => a.type === 'shoot')?.actorId ??
    graph.players.find((p) => p.role === 'ST')?.id ??
    'ball';

  const cameras: SceneGraphCameraShot[] = [];
  if (sortedBeats.length === 0) {
    cameras.push({
      id: 'shot_1',
      timeSec: 0,
      preset: 'broadcast',
      focusActorId: 'centroid',
      durationSec: duration,
      transition: 'cut',
      labelAr: 'لقطة بث تكتيكية',
      labelEn: 'Tactical Broadcast',
    });
  } else {
    sortedBeats.forEach((beat, idx) => {
      const shotDur = Number(Math.max(0.5, beat.endSec - beat.startSec).toFixed(2));
      if (idx === 0) {
        cameras.push({
          id: `shot_${idx + 1}`,
          timeSec: beat.startSec,
          preset: 'tactical_overview',
          focusActorId: 'centroid',
          durationSec: shotDur,
          transition: 'cut',
          labelAr: 'تأسيس الشكل التكتيكي',
          labelEn: 'Establishing Tactical Shape',
        });
      } else if (idx === sortedBeats.length - 1) {
        const hasShot = graph.actions.some((a) => a.type === 'shoot');
        cameras.push({
          id: `shot_${idx + 1}`,
          timeSec: beat.startSec,
          preset: hasShot ? 'broadcast' : 'three_quarter',
          focusActorId: hasShot ? 'ball' : 'centroid',
          durationSec: shotDur,
          transition: 'smooth',
          labelAr: hasShot ? 'متابعة الاختراق والتسديد' : 'حسم التحرك النهائي',
          labelEn: hasShot ? 'Follow Penetration & Strike' : 'Final Tactical Lock',
        });
      } else {
        cameras.push({
          id: `shot_${idx + 1}`,
          timeSec: beat.startSec,
          preset: 'broadcast',
          focusActorId: graph.ballStart.ownerActorId ? 'ball' : primaryAttacker,
          durationSec: shotDur,
          transition: 'smooth',
          labelAr: 'تتبع الكرة والتحرك',
          labelEn: 'Dynamic Ball Progression',
        });
      }
    });
  }

  // Generate RTL/LTR broadcast overlay layers
  const overlays: SceneGraphOverlayCue[] = [];
  overlays.push({
    id: 'ov_title_banner',
    startSec: 0,
    endSec: Math.min(duration, Math.max(2.4, sortedBeats[0]?.endSec ?? 3.0)),
    kind: 'title',
    textAr: graph.titleAr,
    textEn: graph.titleEn,
    subtextAr: `${graph.homeFormation} · تحليل تكتيكي ثلاثي الأبعاد`,
    subtextEn: `${graph.homeFormation} · Autonomous 3D Breakdown`,
    position: 'top',
    tone: 'gold',
    rtl: isRtl,
  });

  for (const beat of sortedBeats) {
    overlays.push({
      id: `ov_cap_${beat.order}`,
      beatId: beat.id,
      startSec: beat.startSec,
      endSec: beat.endSec,
      kind: 'caption',
      textAr: beat.captionAr,
      textEn: beat.captionEn,
      subtextAr: beat.explanationAr,
      subtextEn: beat.explanationEn,
      position: 'bottom',
      tone: beat.tone,
      rtl: isRtl,
    });
  }

  // Synchronized narration + deterministic strike SFX cues
  const audioCues: SceneGraphAudioCue[] = [];
  for (const beat of sortedBeats) {
    audioCues.push({
      id: `aud_nar_${beat.order}`,
      timeSec: beat.startSec,
      durationSec: Number((beat.endSec - beat.startSec).toFixed(2)),
      kind: 'narration-beat',
      label: beat.titleEn,
      text: isRtl ? beat.narrationAr : beat.narrationEn,
      gain: 1.0,
    });
  }

  audioCues.push({
    id: 'aud_whistle_start',
    timeSec: 0.05,
    kind: 'whistle',
    label: 'Scenario start whistle',
    gain: 0.18,
  });

  for (const act of graph.actions) {
    if (act.type === 'pass' || act.type === 'shoot') {
      const contactOffset = act.type === 'shoot' ? 0.72 : 0.56;
      const cueTime = Number(Math.min(duration - 0.1, act.timeSec + contactOffset).toFixed(2));
      audioCues.push({
        id: `aud_sfx_${act.id}`,
        timeSec: cueTime,
        kind: act.type === 'shoot' ? 'shot-strike' : 'pass-kick',
        label: act.type === 'shoot' ? 'Instep strike contact' : 'Pass contact',
        gain: act.type === 'shoot' ? 0.52 : 0.38,
      });
    }
  }

  audioCues.sort((a, b) => a.timeSec - b.timeSec);

  return {
    ...graph,
    cameras,
    overlays,
    audioCues,
  };
}

function drawRoundedPanel(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number
): void {
  const r = Math.min(radius, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.trim().split(/\s+/);
  if (words.length === 0 || !words[0]) return [];
  const lines: string[] = [];
  let current = words[0];
  for (let i = 1; i < words.length; i++) {
    const next = `${current} ${words[i]}`;
    if (ctx.measureText(next).width <= maxWidth) {
      current = next;
    } else {
      lines.push(current);
      current = words[i]!;
    }
  }
  lines.push(current);
  return lines.slice(0, 2);
}

/**
 * Renders deterministic Arabic RTL / English LTR broadcast overlays on the 2D export canvas
 * (respecting 9:16 Reels safe zones vs 16:9 widescreen framing).
 */
export function renderSceneGraphOverlayOnCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  graph: TacticalSceneGraph | null,
  timeSec: number
): void {
  if (!graph) return;
  const { topBanner, bottomCaption, activeBeat } = evaluateSceneGraphOverlaysAtTime(graph, timeSec);
  const isPortrait = height > width;
  const isRtl = graph.language === 'ar';

  ctx.save();
  ctx.direction = isRtl ? 'rtl' : 'ltr';
  ctx.textBaseline = 'middle';

  // Top safe-zone title hook banner
  if (topBanner) {
    const titleText = isRtl ? topBanner.textAr : topBanner.textEn;
    const subText = isRtl ? topBanner.subtextAr : topBanner.subtextEn;
    const marginLeft = isPortrait ? 44 : 56;
    const marginRight = isPortrait ? 104 : 56;
    const topY = isPortrait ? 118 : 34;
    const boxW = width - marginLeft - marginRight;
    const boxH = subText ? 70 : 50;
    const centerX = marginLeft + boxW / 2;
    const topAccent =
      topBanner.tone === 'emerald'
        ? '#34D399'
        : topBanner.tone === 'crimson'
          ? '#F87171'
          : topBanner.tone === 'white'
            ? '#F8FAFC'
            : '#F5C518';

    drawRoundedPanel(ctx, marginLeft, topY, boxW, boxH, 14);
    ctx.fillStyle = 'rgba(9, 11, 14, 0.84)';
    ctx.fill();
    ctx.strokeStyle = topAccent;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.font = `bold ${isPortrait ? 24 : 20}px sans-serif`;
    ctx.fillStyle = topAccent;
    ctx.fillText(titleText, centerX, topY + (subText ? 25 : boxH / 2), boxW - 28);

    if (subText) {
      ctx.font = `600 ${isPortrait ? 14 : 13}px sans-serif`;
      ctx.fillStyle = '#E2E8F0';
      ctx.fillText(subText, centerX, topY + 50, boxW - 28);
    }
  }

  // Bottom broadcast caption & short explanation (cleared for Instagram 9:16 UI safe zones)
  if (bottomCaption) {
    const mainText = isRtl ? bottomCaption.textAr : bottomCaption.textEn;
    const explainText = isRtl ? bottomCaption.subtextAr : bottomCaption.subtextEn;
    const accent =
      bottomCaption.tone === 'emerald'
        ? '#34D399'
        : bottomCaption.tone === 'crimson'
          ? '#FF3B30'
          : bottomCaption.tone === 'white'
            ? '#F8FAFC'
            : '#F5C518';

    // 0.18s pop-in ease for crisp short-form Reels motion feel
    const elapsedInCaption = Math.max(0, timeSec - bottomCaption.startSec);
    const popT = Math.min(1, elapsedInCaption / 0.18);
    const popEase = 1 - Math.pow(1 - popT, 3);
    const scaleY = 0.92 + 0.08 * popEase;
    const alphaPop = 0.35 + 0.65 * popEase;

    const fontFamily = '"Cairo", "Tajawal", sans-serif';
    const scalePx = isPortrait ? width / 720 : 1;
    const marginLeft = Math.round((isPortrait ? 44 : 74) * scalePx);
    const marginRight = Math.round((isPortrait ? 112 : 74) * scalePx);
    const boxW = width - marginLeft - marginRight;
    const centerX = marginLeft + boxW / 2;
    const mainFontPx = Math.round((isPortrait ? 31 : 22) * scalePx);
    const subFontPx = Math.round((isPortrait ? 16 : 14) * scalePx);

    ctx.font = `800 ${mainFontPx}px ${fontFamily}`;
    const mainLines = wrapTextLines(ctx, mainText, boxW - Math.round(40 * scalePx));
    ctx.font = `600 ${subFontPx}px ${fontFamily}`;
    const subLines = explainText ? wrapTextLines(ctx, explainText, boxW - Math.round(40 * scalePx)) : [];

    const lineHMain = Math.round((isPortrait ? 38 : 28) * scalePx);
    const lineHSub = Math.round(22 * scalePx);
    const boxH =
      Math.round(30 * scalePx) +
      mainLines.length * lineHMain +
      (subLines.length > 0 ? Math.round(8 * scalePx) + subLines.length * lineHSub : 0);
    const bottomSafe = Math.round((isPortrait ? 236 : 56) * scalePx);
    const boxY = height - bottomSafe - boxH;

    ctx.save();
    ctx.globalAlpha = alphaPop;
    ctx.translate(centerX, boxY + boxH * 0.5);
    ctx.scale(scaleY, scaleY);
    ctx.translate(-centerX, -(boxY + boxH * 0.5));

    // Luxury Obsidian-glass pill with vertical sheen + subtle elevation shadow
    ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
    ctx.shadowBlur = Math.round(20 * scalePx);
    ctx.shadowOffsetY = Math.round(6 * scalePx);
    const glassGrad = ctx.createLinearGradient(marginLeft, boxY, marginLeft, boxY + boxH);
    glassGrad.addColorStop(0, 'rgba(18, 22, 30, 0.88)');
    glassGrad.addColorStop(1, 'rgba(9, 11, 14, 0.82)');
    drawRoundedPanel(ctx, marginLeft, boxY, boxW, boxH, Math.round(18 * scalePx));
    ctx.fillStyle = glassGrad;
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = accent;
    ctx.lineWidth = Math.max(2, 2.5 * scalePx);
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.font = `800 ${mainFontPx}px ${fontFamily}`;
    ctx.fillStyle = accent;
    mainLines.forEach((line, i) => {
      ctx.fillText(line, centerX, boxY + Math.round(32 * scalePx) + i * lineHMain, boxW - Math.round(32 * scalePx));
    });

    if (subLines.length > 0) {
      ctx.font = `600 ${subFontPx}px ${fontFamily}`;
      ctx.fillStyle = '#E2E8F0';
      const subStartY = boxY + Math.round(32 * scalePx) + mainLines.length * lineHMain + Math.round(4 * scalePx);
      subLines.forEach((line, i) => {
        ctx.fillText(line, centerX, subStartY + i * lineHSub, boxW - Math.round(32 * scalePx));
      });
    }
    ctx.restore();
  }

  // Subtle scanline / rewind pulse cue during rewind/reset beats
  if (activeBeat && (activeBeat.id.toLowerCase().includes('rewind') || activeBeat.id.toLowerCase().includes('reset'))) {
    ctx.save();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.045)';
    for (let y = 0; y < height; y += 6) {
      ctx.fillRect(0, y, width, 2);
    }
    ctx.restore();
  }

  // Minimal beat counter badge positioned strictly inside Instagram safe header (top: 132px, left: 48px)
  if (activeBeat) {
    const scalePx = isPortrait ? width / 1080 : 1;
    const badgeW = Math.round(isPortrait ? 112 * scalePx : 92);
    const badgeH = Math.round(isPortrait ? 44 * scalePx : 28);
    const bx = isPortrait ? Math.round(48 * scalePx) : 24;
    const by = isPortrait ? Math.round(110 * scalePx) : 24;
    drawRoundedPanel(ctx, bx, by, badgeW, badgeH, Math.round(12 * scalePx));
    ctx.fillStyle = 'rgba(9, 11, 14, 0.82)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(245, 197, 24, 0.55)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.font = `bold ${Math.round(isPortrait ? 20 * scalePx : 13)}px monospace`;
    ctx.fillStyle = '#F5C518';
    ctx.textAlign = 'center';
    ctx.direction = 'ltr';
    ctx.fillText(`${activeBeat.order}/${graph.beats.length}`, bx + badgeW / 2, by + badgeH / 2);
  }

  ctx.restore();
}

/**
 * Pure float-buffer audio cue mixer for deterministic football SFX + optional TTS narration.
 * Tested directly in Node without requiring DOM WebAudio.
 */
export function renderSceneGraphSfxTrack(
  graph: TacticalSceneGraph,
  sampleRate = 48000
): Float32Array {
  const totalSamples = Math.max(sampleRate, Math.round(graph.durationSec * sampleRate));
  const out = new Float32Array(totalSamples);

  for (const cue of graph.audioCues) {
    if (cue.kind === 'narration-beat') continue;
    const startIdx = Math.max(0, Math.min(totalSamples - 1, Math.round(cue.timeSec * sampleRate)));
    const gain = Math.max(0.05, Math.min(0.85, cue.gain));

    if (cue.kind === 'whistle') {
      const len = Math.min(totalSamples - startIdx, Math.round(0.24 * sampleRate));
      for (let i = 0; i < len; i++) {
        const t = i / sampleRate;
        const env = Math.sin((i / len) * Math.PI);
        const carrier = Math.sin(2 * Math.PI * 2650 * t) * 0.65 + Math.sin(2 * Math.PI * 2920 * t) * 0.35;
        out[startIdx + i] = Math.max(-0.95, Math.min(0.95, (out[startIdx + i] ?? 0) + carrier * env * gain * 0.45));
      }
    } else if (cue.kind === 'pass-kick' || cue.kind === 'shot-strike') {
      const dur = cue.kind === 'shot-strike' ? 0.15 : 0.10;
      const startFreq = cue.kind === 'shot-strike' ? 165 : 135;
      const len = Math.min(totalSamples - startIdx, Math.round(dur * sampleRate));
      for (let i = 0; i < len; i++) {
        const t = i / sampleRate;
        const env = Math.exp(-t * (cue.kind === 'shot-strike' ? 28 : 38));
        const thump = Math.sin(2 * Math.PI * (startFreq * Math.exp(-t * 14)) * t);
        out[startIdx + i] = Math.max(-0.95, Math.min(0.95, (out[startIdx + i] ?? 0) + thump * env * gain));
      }
    }
  }

  return out;
}

/**
 * Synthesizes an `AudioBuffer` containing synchronized football match SFX mixed with optional
 * decoded voiceover narration (`narrationBuffer`) ready for WebCodecs AAC MP4 export.
 */
export async function synthesizeDirectorAudioBuffer(params: {
  graph: TacticalSceneGraph;
  narrationBuffer?: AudioBuffer | null;
  beatNarrationTracks?: Array<{
    startSec: number;
    endSec: number;
    buffer: AudioBuffer;
  }> | null;
  sampleRate?: number;
}): Promise<AudioBuffer | null> {
  if (typeof AudioContext === 'undefined' && typeof OfflineAudioContext === 'undefined') {
    return null;
  }
  const sampleRate = params.sampleRate ?? 48000;
  const sfxMono = renderSceneGraphSfxTrack(params.graph, sampleRate);
  const length = sfxMono.length;

  let buffer: AudioBuffer;
  if (typeof OfflineAudioContext !== 'undefined') {
    const offline = new OfflineAudioContext(1, length, sampleRate);
    buffer = offline.createBuffer(1, length, sampleRate);
  } else {
    const ctx = new AudioContext({ sampleRate });
    buffer = ctx.createBuffer(1, length, sampleRate);
    void ctx.close();
  }

  const ch = buffer.getChannelData(0);
  ch.set(sfxMono);

  if (params.beatNarrationTracks && params.beatNarrationTracks.length > 0) {
    for (const track of params.beatNarrationTracks) {
      const startSample = Math.max(0, Math.min(length - 1, Math.round(track.startSec * sampleRate)));
      const maxEndSample = Math.min(length, Math.round((track.endSec - 0.1) * sampleRate));
      const srcRate = track.buffer.sampleRate;
      const srcData = track.buffer.getChannelData(0);
      const maxOutSamples = Math.max(0, maxEndSample - startSample);
      for (let i = 0; i < maxOutSamples; i++) {
        const srcPos = (i / sampleRate) * srcRate;
        const idx0 = Math.floor(srcPos);
        if (idx0 >= srcData.length) break;
        const idx1 = Math.min(srcData.length - 1, idx0 + 1);
        const frac = srcPos - idx0;
        const narSample = srcData[idx0]! * (1 - frac) + srcData[idx1]! * frac;
        const outIdx = startSample + i;
        const remaining = maxOutSamples - i;
        const fade = remaining < 1920 ? remaining / 1920 : 1;
        ch[outIdx] = Math.max(-0.98, Math.min(0.98, ch[outIdx]! * 0.52 + narSample * 0.92 * fade));
      }
    }
  } else if (params.narrationBuffer) {
    const srcRate = params.narrationBuffer.sampleRate;
    const srcData = params.narrationBuffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      const srcPos = (i / sampleRate) * srcRate;
      const idx0 = Math.floor(srcPos);
      if (idx0 >= srcData.length) break;
      const idx1 = Math.min(srcData.length - 1, idx0 + 1);
      const frac = srcPos - idx0;
      const narSample = srcData[idx0]! * (1 - frac) + srcData[idx1]! * frac;
      ch[i] = Math.max(-0.98, Math.min(0.98, ch[i]! * 0.68 + narSample * 0.92));
    }
  }

  return buffer;
}
