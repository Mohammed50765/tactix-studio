import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdir, stat, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { chromium } from "playwright";

const baseUrl = process.env.MAYDAN_BASE_URL || "http://127.0.0.1:4317";
const artifactDir = resolve(process.env.MAYDAN_ARTIFACT_DIR || "artifacts");
const expectedDurationSec = 15.2;
const expectedFrames = 456;
const browserErrors = [];
const httpErrors = [];

await mkdir(artifactDir, { recursive: true });

async function createToneWav(path, durationSec, sampleRate = 48000) {
  const sampleCount = Math.round(durationSec * sampleRate);
  const pcm = Buffer.alloc(sampleCount * 2);
  for (let i = 0; i < sampleCount; i += 1) {
    const fadeIn = Math.min(1, i / (sampleRate * 0.04));
    const fadeOut = Math.min(1, (sampleCount - i) / (sampleRate * 0.08));
    const envelope = Math.max(0, Math.min(fadeIn, fadeOut));
    const sample = Math.sin((2 * Math.PI * 440 * i) / sampleRate) * 0.18 * envelope;
    pcm.writeInt16LE(Math.round(sample * 32767), i * 2);
  }

  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(pcm.length, 40);
  await writeFile(path, Buffer.concat([header, pcm]));
}

function run(binary, args) {
  const result = spawnSync(binary, args, { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(binary + " failed (" + result.status + "): " + (result.stderr || result.stdout));
  }
  return (result.stdout || "") + "\n" + (result.stderr || "");
}

const browser = await chromium.launch({
  channel: "chrome",
  headless: true,
  args: [
    "--no-sandbox",
    "--disable-dev-shm-usage",
    "--enable-webgl",
    "--enable-unsafe-swiftshader",
    "--ignore-gpu-blocklist",
    "--use-gl=angle",
    "--use-angle=swiftshader",
  ],
});

try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1100 },
    deviceScaleFactor: 1,
    acceptDownloads: true,
  });

  page.on("pageerror", (error) => browserErrors.push("pageerror: " + error.message));
  page.on("console", (message) => {
    if (message.type() === "error") browserErrors.push("console: " + message.text());
  });
  page.on("response", (response) => {
    try {
      if (new URL(response.url()).origin === new URL(baseUrl).origin && response.status() >= 400) {
        httpErrors.push(response.status() + " " + response.url());
      }
    } catch {
      // Ignore non-HTTP response URLs.
    }
  });

  const response = await page.goto(baseUrl + "/?tab=human_motion", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  assert.ok(response && response.ok(), "MAYDAN application did not return a successful page response.");

  await page.locator('[data-testid="human-motion-stage"]').waitFor({
    state: "visible",
    timeout: 60000,
  });
  const canvas = page.locator('[data-testid="human-motion-canvas"]');
  await canvas.waitFor({ state: "visible", timeout: 30000 });

  await page.waitForFunction(() => {
    const stage = document.querySelector('[data-testid="human-motion-stage"]');
    return stage !== null &&
      Number(stage.getAttribute("data-actor-count")) >= 1 &&
      stage.getAttribute("data-is-skinned") === "true";
  }, null, { timeout: 120000 });

  await page.waitForFunction(() => {
    const canvasElement = document.querySelector('[data-testid="human-motion-canvas"]');
    if (!(canvasElement instanceof HTMLCanvasElement)) return false;
    const gl = canvasElement.getContext("webgl2") || canvasElement.getContext("webgl");
    if (!gl) return false;
    const pixels = new Uint8Array(4);
    const colors = new Set();
    const width = gl.drawingBufferWidth;
    const height = gl.drawingBufferHeight;
    if (width < 300 || height < 300) return false;
    for (let row = 1; row <= 7; row += 1) {
      for (let col = 1; col <= 7; col += 1) {
        gl.readPixels(
          Math.floor((width * col) / 8),
          Math.floor((height * row) / 8),
          1,
          1,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          pixels
        );
        colors.add(pixels[0] + "," + pixels[1] + "," + pixels[2] + "," + pixels[3]);
      }
    }
    return colors.size >= 4;
  }, null, { timeout: 30000 });

  const renderDiagnostics = await canvas.evaluate((element) => {
    const gl = element.getContext("webgl2") || element.getContext("webgl");
    const stage = document.querySelector('[data-testid="human-motion-stage"]');
    if (!gl || !stage) return null;
    return {
      canvasWidth: gl.drawingBufferWidth,
      canvasHeight: gl.drawingBufferHeight,
      webglVersion: gl.getParameter(gl.VERSION),
      shadingLanguageVersion: gl.getParameter(gl.SHADING_LANGUAGE_VERSION),
      actorCount: stage.getAttribute("data-actor-count"),
      characterSource: stage.getAttribute("data-character-source"),
      isSkinned: stage.getAttribute("data-is-skinned"),
      footIkStatus: stage.getAttribute("data-foot-ik-status"),
      activeClip: stage.getAttribute("data-active-clip"),
    };
  });

  assert.ok(renderDiagnostics, "Could not read the Babylon.js WebGL diagnostics.");
  assert.match(renderDiagnostics.webglVersion, /WebGL 2/i, "The 3D workspace did not use WebGL 2.");
  assert.equal(renderDiagnostics.isSkinned, "true", "The production skinned athlete did not load.");
  assert.ok(Number(renderDiagnostics.actorCount) >= 1, "The player actor was not mounted.");

  const codecProbe = await page.evaluate(async () => {
    const videoCandidates = [
      { codec: "avc1.4d002a", width: 1080, height: 1920 },
      { codec: "avc1.42001f", width: 720, height: 1280 },
      { codec: "avc1.64002a", width: 1080, height: 1920 },
    ];
    const videoEncoderSupport = [];
    if (typeof VideoEncoder !== "undefined") {
      for (const candidate of videoCandidates) {
        try {
          const result = await VideoEncoder.isConfigSupported({
            ...candidate,
            bitrate: 8_000_000,
            framerate: 30,
            hardwareAcceleration: "no-preference",
            avc: { format: "avc" },
          });
          videoEncoderSupport.push({ codec: candidate.codec, supported: result.supported === true });
        } catch (error) {
          videoEncoderSupport.push({ codec: candidate.codec, supported: false, error: String(error) });
        }
      }
    }

    let audioEncoderOpus = false;
    if (typeof AudioEncoder !== "undefined") {
      try {
        const result = await AudioEncoder.isConfigSupported({
          codec: "opus",
          sampleRate: 48000,
          numberOfChannels: 1,
          bitrate: 128_000,
        });
        audioEncoderOpus = result.supported === true;
      } catch {
        audioEncoderOpus = false;
      }
    }

    const mediaRecorderMimeSupport = [
      "video/mp4;codecs=avc1.42E01E,opus",
      "video/mp4;codecs=avc1,opus",
      "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
      "video/mp4;codecs=avc1",
      "video/mp4",
      "video/webm;codecs=vp9,opus",
      "video/webm;codecs=vp8,opus",
    ].map((mimeType) => ({
      mimeType,
      supported: typeof MediaRecorder !== "undefined" &&
        typeof MediaRecorder.isTypeSupported === "function" &&
        MediaRecorder.isTypeSupported(mimeType),
    }));

    return {
      videoEncoderAvailable: typeof VideoEncoder !== "undefined",
      audioEncoderAvailable: typeof AudioEncoder !== "undefined",
      videoEncoderSupport,
      audioEncoderOpus,
      mediaRecorderMimeSupport,
    };
  });
  console.log("MAYDAN_CODEC_PROBE " + JSON.stringify(codecProbe));
  assert.ok(
    codecProbe.videoEncoderSupport.some((item) => item.supported),
    "This browser cannot encode H.264 with WebCodecs. " + JSON.stringify(codecProbe)
  );
  const mediaRecorderMp4Opus = codecProbe.mediaRecorderMimeSupport.some((item) =>
    item.mimeType.startsWith("video/mp4") &&
    item.mimeType.includes("avc1") &&
    item.mimeType.includes("opus") &&
    item.supported
  );
  assert.ok(
    codecProbe.audioEncoderOpus || mediaRecorderMp4Opus,
    "This browser has no supported H.264 + Opus MP4 encoder path. " + JSON.stringify(codecProbe)
  );

  await page.waitForTimeout(500);
  await canvas.screenshot({ path: join(artifactDir, "maydan-human-motion-stage.png") });

  await page.locator('[data-testid="camera-preset-broadcast"]').click();
  await page.locator('[data-testid="aspect-16-9-btn"]').click();
  await page.waitForFunction(() =>
    document.querySelector('[data-testid="human-motion-stage"]')?.getAttribute("data-aspect-mode") === "16:9"
  );
  await page.locator('[data-testid="aspect-9-16-btn"]').click();
  await page.waitForFunction(() =>
    document.querySelector('[data-testid="human-motion-stage"]')?.getAttribute("data-aspect-mode") === "9:16"
  );

  const pauseButton = page.locator('[data-testid="action-pause-btn"]');
  await pauseButton.click();
  assert.equal(await pauseButton.getAttribute("aria-pressed"), "true", "Pause control did not pause playback.");
  await pauseButton.click();
  assert.equal(await pauseButton.getAttribute("aria-pressed"), "false", "Resume control did not resume playback.");

  await page.locator('[data-testid="camera-preset-player_track"]').click();
  await page.waitForTimeout(500);

  // Verify a real locomotion state transition and visible skeletal motion, not just
  // a mounted skinned mesh. The browser test drives the same keyboard input as a player.
  const readStagePixelSignature = async () => canvas.evaluate((element) => {
    const gl = element.getContext("webgl2") || element.getContext("webgl");
    if (!gl) throw new Error("WebGL context is unavailable while sampling player motion.");
    const width = gl.drawingBufferWidth;
    const height = gl.drawingBufferHeight;
    const pixels = new Uint8Array(width * height * 4);
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    let hash = 2166136261;
    for (let y = 0; y < height; y += 9) {
      for (let x = 0; x < width; x += 9) {
        const offset = (y * width + x) * 4;
        hash = Math.imul(hash ^ pixels[offset], 16777619) >>> 0;
        hash = Math.imul(hash ^ pixels[offset + 1], 16777619) >>> 0;
        hash = Math.imul(hash ^ pixels[offset + 2], 16777619) >>> 0;
      }
    }
    return hash.toString(16);
  });

  const idlePixelSignature = await readStagePixelSignature();
  await page.keyboard.down("w");
  await page.waitForFunction(() => {
    const stage = document.querySelector('[data-testid="human-motion-stage"]');
    const state = stage?.getAttribute("data-locomotion-state");
    return state === "jog" || state === "sprint";
  }, null, { timeout: 10000 });
  await page.waitForTimeout(900);
  const joggingStageState = await page.locator('[data-testid="human-motion-stage"]').getAttribute("data-locomotion-state");
  const joggingClip = await page.locator('[data-testid="human-motion-stage"]').getAttribute("data-active-clip");
  const joggingPixelSignature = await readStagePixelSignature();
  await page.screenshot({
    path: join(artifactDir, "maydan-human-motion-jog.png"),
    fullPage: false,
  });
  await page.keyboard.down("Shift");
  await page.waitForFunction(() =>
    document.querySelector('[data-testid="human-motion-stage"]')?.getAttribute("data-locomotion-state") === "sprint",
  null, { timeout: 10000 });
  await page.waitForTimeout(600);
  const sprintClip = await page.locator('[data-testid="human-motion-stage"]').getAttribute("data-active-clip");
  const sprintPixelSignature = await readStagePixelSignature();
  await page.screenshot({
    path: join(artifactDir, "maydan-human-motion-sprint.png"),
    fullPage: false,
  });
  await page.keyboard.up("Shift");
  await page.keyboard.up("w");
  assert.ok(joggingClip && joggingClip !== renderDiagnostics.activeClip,
    "The player did not switch away from the initial idle animation clip when movement began.");
  assert.ok(sprintClip && sprintClip !== joggingClip,
    "The player did not switch to a sprint-specific animation clip.");
  assert.notEqual(joggingPixelSignature, idlePixelSignature,
    "The rendered WebGL stage did not change while the player was jogging.");
  assert.notEqual(sprintPixelSignature, joggingPixelSignature,
    "The rendered WebGL stage did not change while the player was sprinting.");
  console.log("MAYDAN_MOTION_VALIDATION " + JSON.stringify({
    locomotionState: joggingStageState,
    joggingClip,
    sprintClip,
    idlePixelSignature,
    joggingPixelSignature,
    sprintPixelSignature,
  }));

  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(500);
  const mobileCanvas = await canvas.boundingBox();
  assert.ok(mobileCanvas && mobileCanvas.width >= 250 && mobileCanvas.height >= 400,
    "The 9:16 player canvas is not visible at the mobile viewport.");
  await page.screenshot({
    path: join(artifactDir, "maydan-human-motion-mobile.png"),
    fullPage: false,
  });
  await page.setViewportSize({ width: 1440, height: 1100 });
  await page.waitForTimeout(500);

  // A deterministic 15.2-second test tone verifies that the actual browser export
  // contains a real audio stream, not merely a green mocked export test.
  const testVoicePath = join(artifactDir, "maydan-export-test-tone.wav");
  await createToneWav(testVoicePath, expectedDurationSec);
  const audioInput = page.locator('input[type="file"][accept*=".wav"]');
  await audioInput.setInputFiles(testVoicePath);
  await page.locator('[data-testid="voiceover-ready-badge"]').waitFor({
    state: "visible",
    timeout: 30000,
  });

  const exportButton = page.locator('[data-testid="export-3d-video-btn"]');
  await exportButton.waitFor({ state: "visible", timeout: 30000 });
  assert.equal(await exportButton.isEnabled(), true, "The real 3D export button stayed disabled after engine readiness.");

  const exportTimeoutMs = 420000;
  const downloadPromise = page.waitForEvent("download", { timeout: exportTimeoutMs })
    .then((download) => ({ kind: "download", download }));
  const uiCompletionPromise = page.waitForFunction(() => {
    const errorBanner = document.querySelector('[data-testid="export-3d-error"]');
    const readyCard = document.querySelector('[data-testid="exported-video-ready-card"]');
    return Boolean(
      (errorBanner && (errorBanner.textContent || "").trim()) ||
      readyCard
    );
  }, null, { timeout: exportTimeoutMs }).then(() => ({ kind: "ui-complete" }));

  await exportButton.click();
  let exportOutcome;
  try {
    exportOutcome = await Promise.race([downloadPromise, uiCompletionPromise]);
  } catch (error) {
    const exportError = await page.locator('[data-testid="export-3d-error"]').textContent().catch(() => "");
    const exportProgress = await page.locator('[data-testid="export-progress-panel"]').innerText().catch(() => "progress panel hidden");
    const exportButtonLabel = await exportButton.innerText().catch(() => "unknown");
    throw new Error(
      "15.2-second browser export did not reach a downloadable or ready state. " +
      String(error) + " Export error: " + (exportError || "none") +
      " Progress: " + exportProgress + " Button: " + exportButtonLabel
    );
  }

  if (exportOutcome.kind === "ui-complete") {
    const exportError = await page.locator('[data-testid="export-3d-error"]').textContent().catch(() => "");
    if (exportError?.trim()) {
      throw new Error("15.2-second browser export failed: " + exportError.trim());
    }
    await page.locator('[data-testid="exported-video-ready-card"]').waitFor({
      state: "visible",
      timeout: 5000,
    });
    // The product exposes a manual download card for iframe/mobile browsers where
    // automatic anchor.click() can be blocked. Exercise that real fallback as well.
    const manualDownload = page.locator('[data-testid="manual-download-video-link"]');
    const manualDownloadPromise = page.waitForEvent("download", { timeout: 30000 });
    await manualDownload.click();
    exportOutcome = { kind: "download", download: await manualDownloadPromise };
  }

  const download = exportOutcome.download;

  const filename = download.suggestedFilename();
  const exportPath = join(artifactDir, filename);
  await download.saveAs(exportPath);
  await page.locator('[data-testid="exported-video-ready-card"]').waitFor({
    state: "visible",
    timeout: 30000,
  });

  const mediaProbeText = run("ffprobe", [
    "-v", "error",
    "-count_frames",
    "-show_entries", "format=duration:stream=codec_type,codec_name,width,height,r_frame_rate,nb_read_frames,duration",
    "-of", "json",
    exportPath,
  ]);
  const jsonStart = mediaProbeText.indexOf("{");
  const jsonEnd = mediaProbeText.lastIndexOf("}");
  assert.ok(jsonStart >= 0 && jsonEnd > jsonStart, "ffprobe did not return valid JSON.");
  const probe = JSON.parse(mediaProbeText.slice(jsonStart, jsonEnd + 1));
  const streams = Array.isArray(probe.streams) ? probe.streams : [];
  const video = streams.find((stream) => stream.codec_type === "video");
  const audio = streams.find((stream) => stream.codec_type === "audio");
  const durationSec = Number(probe.format?.duration ?? video?.duration ?? 0);
  const exportSize = (await stat(exportPath)).size;

  assert.ok(exportSize > 50000, "Browser export is unexpectedly small (" + exportSize + " bytes).");
  assert.ok(video, "The exported file has no video stream. ffprobe output: " + mediaProbeText);
  assert.ok(audio, "The exported file has no audio stream.");
  assert.equal(filename.toLowerCase().endsWith(".mp4"), true,
    "Expected an MP4 file, but the browser produced " + filename + ".");
  assert.equal(video.codec_name, "h264", "The MP4 video stream is not H.264.");
  assert.equal(Number(video.width), 1080, "The exported video width is not 1080.");
  assert.equal(Number(video.height), 1920, "The exported video height is not 1920.");
  assert.equal(audio.codec_name, "opus", "The MP4 audio stream is not Opus.");
  assert.ok(Math.abs(durationSec - expectedDurationSec) <= 0.15,
    "Export duration " + durationSec + "s differs from expected " + expectedDurationSec + "s.");
  assert.equal(Number(video.nb_read_frames), expectedFrames,
    "Expected exactly " + expectedFrames + " video frames; received " + video.nb_read_frames + ".");
  assert.equal(video.r_frame_rate, "30/1", "The exported frame rate is not 30 fps.");

  const volumeText = run("ffmpeg", [
    "-hide_banner", "-i", exportPath,
    "-af", "volumedetect",
    "-f", "null", "-",
  ]);
  const meanVolumeMatch = volumeText.match(/mean_volume:\s*(-?[\d.]+)\s*dB/i);
  assert.ok(meanVolumeMatch, "ffmpeg could not measure the exported audio volume.");
  const meanVolumeDb = Number(meanVolumeMatch[1]);
  assert.ok(meanVolumeDb > -50, "The exported audio is silent or nearly silent (" + meanVolumeDb + " dB).");

  const sampleTimes = [0, 3.8, 7.6, 11.4, 15.05];
  for (let index = 0; index < sampleTimes.length; index += 1) {
    const framePath = join(artifactDir, "maydan-export-frame-" + (index + 1) + ".jpg");
    run("ffmpeg", [
      "-y", "-hide_banner", "-loglevel", "error",
      "-ss", String(sampleTimes[index]),
      "-i", exportPath,
      "-frames:v", "1",
      "-vf", "scale=540:960",
      "-q:v", "2",
      framePath,
    ]);
  }

  const loopSsimOutput = run("ffmpeg", [
    "-hide_banner", "-i", exportPath,
    "-filter_complex",
    "[0:v]split=2[first_src][last_src];" +
      "[first_src]select='eq(n,0)',setpts=N/FRAME_RATE/TB[first];" +
      "[last_src]select='eq(n,455)',setpts=N/FRAME_RATE/TB[last];" +
      "[first][last]ssim",
    "-frames:v", "1",
    "-f", "null", "-",
  ]);
  const loopSsimMatch = loopSsimOutput.match(/All:([0-9.]+)/);
  assert.ok(loopSsimMatch, "FFmpeg could not compute first/last loop-frame SSIM.");
  const loopFrameSsim = Number(loopSsimMatch[1]);
  assert.ok(
    loopFrameSsim >= 0.95,
    "Loop cut is visibly discontinuous: first/last frame SSIM " + loopFrameSsim + " is below 0.95."
  );

  assert.equal(browserErrors.length, 0,
    "Browser console/runtime errors:\n" + browserErrors.join("\n"));
  assert.equal(httpErrors.length, 0,
    "Same-origin HTTP errors:\n" + httpErrors.join("\n"));

  console.log(JSON.stringify({
    browser: "Google Chrome headless + SwiftShader",
    render: renderDiagnostics,
    mobileCanvas: { width: Math.round(mobileCanvas.width), height: Math.round(mobileCanvas.height) },
    export: {
      filename,
      bytes: exportSize,
      durationSec,
      videoCodec: video.codec_name,
      width: video.width,
      height: video.height,
      fps: video.r_frame_rate,
      frames: video.nb_read_frames,
      audioCodec: audio.codec_name,
      meanVolumeDb,
    },
    loopFrameSsim,
    browserErrors: browserErrors.length,
    sameOriginHttpErrors: httpErrors.length,
    screenshots: [
      "maydan-human-motion-stage.png",
      "maydan-human-motion-mobile.png",
    ],
  }, null, 2));
} finally {
  await browser.close();
}
