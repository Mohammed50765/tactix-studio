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
    const marginX = isPortrait ? 38 : 56;
    const topY = isPortrait ? 92 : 34;
    const boxW = width - marginX * 2;
    const boxH = subText ? 68 : 48;

    drawRoundedPanel(ctx, marginX, topY, boxW, boxH, 14);
    ctx.fillStyle = 'rgba(9, 11, 14, 0.82)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(245, 197, 24, 0.72)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.font = `bold ${isPortrait ? 22 : 20}px sans-serif`;
    ctx.fillStyle = '#F5C518';
    ctx.fillText(titleText, width / 2, topY + (subText ? 24 : boxH / 2), boxW - 28);

    if (subText) {
      ctx.font = `600 ${isPortrait ? 14 : 13}px sans-serif`;
      ctx.fillStyle = '#E2E8F0';
      ctx.fillText(subText, width / 2, topY + 49, boxW - 28);
    }
  }

  // Bottom broadcast caption & short explanation
  if (bottomCaption) {
    const mainText = isRtl ? bottomCaption.textAr : bottomCaption.textEn;
    const explainText = isRtl ? bottomCaption.subtextAr : bottomCaption.subtextEn;
    const accent =
      bottomCaption.tone === 'emerald'
        ? '#34D399'
        : bottomCaption.tone === 'crimson'
          ? '#F87171'
          : '#F5C518';

    const marginX = isPortrait ? 34 : 74;
    const boxW = width - marginX * 2;
    ctx.font = `bold ${isPortrait ? 25 : 22}px sans-serif`;
    const mainLines = wrapTextLines(ctx, mainText, boxW - 40);
    ctx.font = `500 ${isPortrait ? 15 : 14}px sans-serif`;
    const subLines = explainText ? wrapTextLines(ctx, explainText, boxW - 40) : [];

    const lineHMain = isPortrait ? 30 : 28;
    const lineHSub = 20;
    const boxH = 22 + mainLines.length * lineHMain + (subLines.length > 0 ? 6 + subLines.length * lineHSub : 0);
    const bottomSafe = isPortrait ? 132 : 56;
    const boxY = height - bottomSafe - boxH;

    drawRoundedPanel(ctx, marginX, boxY, boxW, boxH, 16);
    ctx.fillStyle = 'rgba(9, 11, 14, 0.84)';
    ctx.fill();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.font = `bold ${isPortrait ? 25 : 22}px sans-serif`;
    ctx.fillStyle = accent;
    mainLines.forEach((line, i) => {
      ctx.fillText(line, width / 2, boxY + 24 + i * lineHMain, boxW - 32);
    });

    if (subLines.length > 0) {
      ctx.font = `500 ${isPortrait ? 15 : 14}px sans-serif`;
      ctx.fillStyle = '#E2E8F0';
      const subStartY = boxY + 24 + mainLines.length * lineHMain + 4;
      subLines.forEach((line, i) => {
        ctx.fillText(line, width / 2, subStartY + i * lineHSub, boxW - 32);
      });
    }
  }

  // Minimal beat counter badge (top corner)
  if (activeBeat) {
    const badgeW = 92;
    const badgeH = 28;
    const bx = isRtl ? width - badgeW - 24 : 24;
    const by = 24;
    drawRoundedPanel(ctx, bx, by, badgeW, badgeH, 10);
    ctx.fillStyle = 'rgba(9, 11, 14, 0.78)';
    ctx.fill();
    ctx.font = 'bold 13px monospace';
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
