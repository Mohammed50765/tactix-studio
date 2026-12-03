import type { ReelScene } from '../schema/projectSchema';

export interface ActiveMicSession {
  stop: () => Promise<Blob>;
  cancel: () => void;
}

/**
 * Starts a clean per-scene live microphone recording and guarantees
 * MediaStream track disposal on stop or cancel to prevent leaks.
 */
export async function startMicRecording(): Promise<ActiveMicSession> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    throw new Error('الميكروفون غير مدعوم في هذا المتصفح [MIC/UNSUPPORTED]');
  }

  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: false,
    },
  });

  const mimeCandidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'];
  const mimeType =
    typeof MediaRecorder !== 'undefined'
      ? mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m))
      : undefined;

  const recorder = mimeType
    ? new MediaRecorder(stream, { mimeType })
    : new MediaRecorder(stream);

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data.size > 0) chunks.push(ev.data);
  };

  const cleanupTracks = (): void => {
    for (const track of stream.getTracks()) {
      track.stop();
    }
  };

  recorder.start(100);

  return {
    stop: () =>
      new Promise<Blob>((resolve, reject) => {
        recorder.onerror = () => {
          cleanupTracks();
          reject(new Error('فشل إنهاء التسجيل الصوتي [MIC/RECORD_ERROR]'));
        };
        recorder.onstop = () => {
          cleanupTracks();
          const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
          resolve(blob);
        };
        if (recorder.state !== 'inactive') {
          recorder.stop();
        } else {
          cleanupTracks();
          resolve(new Blob(chunks, { type: recorder.mimeType || 'audio/webm' }));
        }
      }),
    cancel: () => {
      try {
        if (recorder.state !== 'inactive') {
          recorder.stop();
        }
      } finally {
        cleanupTracks();
      }
    },
  };
}

/**
 * Tap-to-Sync stamper: maps a list of tapped beat times (in ms relative to scene start)
 * onto the scene's tactical events as normalized 0..1 startRatio/endRatio cues.
 */
export function applyTapSyncToScene(
  scene: ReelScene,
  tapTimestampsMs: number[]
): ReelScene {
  if (tapTimestampsMs.length === 0 || scene.events.length === 0) {
    return scene;
  }

  const sorted = [...tapTimestampsMs]
    .filter((t) => Number.isFinite(t) && t >= 0)
    .sort((a, b) => a - b);

  const dur = Math.max(1500, scene.durationMs);
  const updatedEvents = scene.events.map((ev, idx) => {
    const tapMs = sorted[idx];
    if (tapMs === undefined) return ev;
    const span = Math.max(0.12, ev.endRatio - ev.startRatio);
    const newStart = Math.min(0.92, Math.max(0, tapMs / dur));
    const newEnd = Math.min(1, Math.max(newStart + 0.08, newStart + span));
    return {
      ...ev,
      startRatio: Number(newStart.toFixed(3)),
      endRatio: Number(newEnd.toFixed(3)),
    };
  });

  return {
    ...scene,
    events: updatedEvents,
  };
}
