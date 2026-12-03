export interface BroadcastMasteringParams {
  highpassHz: number;
  lowshelfHz: number;
  lowshelfGainDb: number;
  presenceHz: number;
  presenceQ: number;
  presenceGainDb: number;
  compressorThresholdDb: number;
  compressorRatio: number;
  compressorAttackSec: number;
  compressorReleaseSec: number;
  targetPeakDbfs: number;
}

export const BROADCAST_MASTERING_PARAMS: BroadcastMasteringParams = {
  highpassHz: 75,
  lowshelfHz: 120,
  lowshelfGainDb: 3.5,
  presenceHz: 3400,
  presenceQ: 1.2,
  presenceGainDb: 2.5,
  compressorThresholdDb: -18,
  compressorRatio: 4,
  compressorAttackSec: 0.005,
  compressorReleaseSec: 0.15,
  targetPeakDbfs: -1,
};

export interface MasteringChainNodes {
  input: AudioNode;
  output: AudioNode;
  highpass: BiquadFilterNode;
  lowshelf: BiquadFilterNode;
  presence: BiquadFilterNode;
  compressor: DynamicsCompressorNode;
}

/**
 * Connects the deterministic Studio Broadcast Mastering Chain:
 * Highpass 75Hz -> Lowshelf 120Hz (+3.5dB) -> Peaking 3400Hz (Q 1.2, +2.5dB) -> DynamicsCompressor.
 */
export function createBroadcastMasteringChain(
  ctx: BaseAudioContext,
  params: BroadcastMasteringParams = BROADCAST_MASTERING_PARAMS
): MasteringChainNodes {
  const highpass = ctx.createBiquadFilter();
  highpass.type = 'highpass';
  highpass.frequency.value = params.highpassHz;

  const lowshelf = ctx.createBiquadFilter();
  lowshelf.type = 'lowshelf';
  lowshelf.frequency.value = params.lowshelfHz;
  lowshelf.gain.value = params.lowshelfGainDb;

  const presence = ctx.createBiquadFilter();
  presence.type = 'peaking';
  presence.frequency.value = params.presenceHz;
  presence.Q.value = params.presenceQ;
  presence.gain.value = params.presenceGainDb;

  const compressor = ctx.createDynamicsCompressor();
  compressor.threshold.value = params.compressorThresholdDb;
  compressor.ratio.value = params.compressorRatio;
  compressor.attack.value = params.compressorAttackSec;
  compressor.release.value = params.compressorReleaseSec;

  highpass.connect(lowshelf);
  lowshelf.connect(presence);
  presence.connect(compressor);

  return {
    input: highpass,
    output: compressor,
    highpass,
    lowshelf,
    presence,
    compressor,
  };
}

/**
 * Peak-normalizes a Float32Array or multi-channel AudioBuffer to -1 dBFS (0.89125) in-place.
 */
export function normalizeChannelsToDbfs(
  channels: Float32Array[],
  targetDbfs = BROADCAST_MASTERING_PARAMS.targetPeakDbfs
): number {
  let maxPeak = 0;
  for (const ch of channels) {
    for (let i = 0; i < ch.length; i++) {
      const abs = Math.abs(ch[i] ?? 0);
      if (abs > maxPeak) maxPeak = abs;
    }
  }
  if (maxPeak < 1e-6) return 1;

  const targetLinear = Math.pow(10, targetDbfs / 20);
  const gain = Math.min(8, targetLinear / maxPeak);

  for (const ch of channels) {
    for (let i = 0; i < ch.length; i++) {
      const sample = (ch[i] ?? 0) * gain;
      ch[i] = Math.max(-0.99, Math.min(0.99, sample));
    }
  }
  return gain;
}

/**
 * Applies the full Studio Broadcast EQ + Compression + -1dBFS Peak Normalization offline
 * to any decoded AudioBuffer so live preview and MP4 export sound identical.
 */
export async function masterVoiceBuffer(
  sourceBuffer: AudioBuffer,
  enabled: boolean
): Promise<AudioBuffer> {
  if (!enabled || typeof OfflineAudioContext === 'undefined') {
    return sourceBuffer;
  }

  const offline = new OfflineAudioContext(
    sourceBuffer.numberOfChannels,
    sourceBuffer.length,
    sourceBuffer.sampleRate
  );

  const src = offline.createBufferSource();
  src.buffer = sourceBuffer;

  const chain = createBroadcastMasteringChain(offline);
  src.connect(chain.input);
  chain.output.connect(offline.destination);
  src.start(0);

  const rendered = await offline.startRendering();
  const channelArrays: Float32Array[] = [];
  for (let c = 0; c < rendered.numberOfChannels; c++) {
    channelArrays.push(rendered.getChannelData(c));
  }
  normalizeChannelsToDbfs(channelArrays, BROADCAST_MASTERING_PARAMS.targetPeakDbfs);
  return rendered;
}
