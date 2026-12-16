#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';

const ROOT = process.cwd();
const XBOT_PATH = path.join(ROOT, 'public/assets/human-motion/Xbot.glb');
const OUT_GLB_PATH = path.join(ROOT, 'public/assets/human-motion/midan-player.glb');
const TMP_TEX_DIR = '/tmp/midan_tex_gen';

fs.mkdirSync(TMP_TEX_DIR, { recursive: true });

// ============================================================================
// 1. Minimal CRC32 + PNG Encoder (for procedural MetallicRoughness & Normal maps)
// ============================================================================
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makePngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodeRgbaPng(width, height, rgba) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (width * 4 + 1);
    raw[rowStart] = 0; // filter type 0
    rgba.copy(raw, rowStart + 1, y * width * 4, (y + 1) * width * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const idat = zlib.deflateSync(raw, { level: 6 });
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    makePngChunk('IHDR', ihdr),
    makePngChunk('IDAT', idat),
    makePngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function renderSvgToPng(svgContent, width, height, outPath) {
  const svgPath = outPath.replace(/\.png$/, '.svg');
  fs.writeFileSync(svgPath, svgContent, 'utf8');
  execFileSync(
    'ffmpeg',
    ['-y', '-loglevel', 'error', '-i', svgPath, '-vf', `scale=${width}:${height}:flags=lanczos`, '-frames:v', '1', outPath],
    { stdio: 'pipe' }
  );
  return fs.readFileSync(outPath);
}

// ============================================================================
// 2. High-Resolution UV Texture Atlases Matching Authoritative MIDAN Reference
// ============================================================================
function buildCrestSvgGroup(cx, cy, scale = 1) {
  return `
  <g transform="translate(${cx},${cy}) scale(${scale})">
    <!-- Outer gold shield crest -->
    <path d="M0,-64 L44,-48 L48,4 C48,38 24,58 0,68 C-24,58 -48,38 -48,4 L-44,-48 Z"
          fill="#0B0E14" stroke="#E5B93B" stroke-width="4.5" />
    <path d="M0,-55 L36,-41 L39,2 C39,31 19,48 0,57 C-19,48 -39,31 -39,2 L-36,-41 Z"
          fill="none" stroke="#B7891D" stroke-width="2" />
    <!-- Crown above shield -->
    <path d="M-24,-66 L-28,-82 L-12,-73 L0,-86 L12,-73 L28,-82 L24,-66 Z"
          fill="#F5C518" stroke="#8C640F" stroke-width="1.5" />
    <!-- Football at top inside shield -->
    <circle cx="0" cy="-24" r="15" fill="#F5C518" stroke="#11141B" stroke-width="2" />
    <polygon points="0,-31 6,-26 4,-19 -4,-19 -6,-26" fill="#11141B" />
    <!-- Banner "MIDAN / FOOTBALL" -->
    <rect x="-46" y="-4" width="92" height="22" rx="3" fill="#11151D" stroke="#F5C518" stroke-width="2.5" />
    <text x="0" y="11" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-weight="900" font-size="16" fill="#F5C518" letter-spacing="1.5">MIDAN</text>
    <text x="0" y="29" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-weight="700" font-size="8.0" fill="#E5B93B" letter-spacing="0.9">FOOTBALL</text>
    <!-- Mini athlete silhouette lower shield -->
    <circle cx="0" cy="40" r="3.2" fill="#F5C518" />
    <path d="M-9,50 L0,43 L9,49 M0,43 L-5,56 M0,43 L6,55" stroke="#F5C518" stroke-width="2.6" stroke-linecap="round" fill="none" />
  </g>`;
}

function buildJumpSilhouetteSvg(cx, cy, scale = 1) {
  return `
  <g transform="translate(${cx},${cy}) scale(${scale})">
    <!-- Dynamic athletic footballer silhouette -->
    <circle cx="5" cy="-32" r="6.8" fill="#E9BD3C" />
    <path d="M2,-23 C9,-14 11,-2 8,9 L23,27 L17,31 L3,14 L-12,31 L-18,26 L-2,7 L-4,-8 L-23,-14 L-21,-19 L1,-15 L20,-24 L23,-18 Z"
          fill="#E9BD3C" />
    <circle cx="-25" cy="-17" r="2.8" fill="#F5C518" />
  </g>`;
}

function buildGeometricGoldShardsSvg(x0, y0, w, h, seed = 1) {
  const lines = [];
  // Crisp angular geometric shard network matching the reference black/gold jersey
  const pts = [
    [0.05, 0.18, 0.62, 0.42, 2.2, 0.72],
    [0.95, 0.15, 0.35, 0.48, 2.0, 0.68],
    [0.12, 0.56, 0.88, 0.32, 1.8, 0.62],
    [0.02, 0.74, 0.58, 0.54, 2.5, 0.78],
    [0.98, 0.76, 0.42, 0.52, 2.5, 0.78],
    [0.18, 0.96, 0.74, 0.62, 2.8, 0.84],
    [0.84, 0.96, 0.24, 0.60, 2.6, 0.80],
    [0.08, 0.38, 0.48, 0.78, 1.6, 0.55],
    [0.92, 0.38, 0.52, 0.82, 1.6, 0.55],
    [0.32, 0.08, 0.78, 0.28, 1.5, 0.50],
    [0.68, 0.08, 0.22, 0.28, 1.5, 0.50],
    [0.15, 0.84, 0.92, 0.66, 2.0, 0.68],
    [0.85, 0.86, 0.10, 0.68, 2.0, 0.68],
  ];
  for (let i = 0; i < pts.length; i++) {
    const [ax, ay, bx, by, sw, op] = pts[i];
    const x1 = (x0 + (seed % 2 ? ax : 1 - ax) * w).toFixed(1);
    const y1 = (y0 + ay * h).toFixed(1);
    const x2 = (x0 + (seed % 2 ? bx : 1 - bx) * w).toFixed(1);
    const y2 = (y0 + by * h).toFixed(1);
    lines.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="url(#goldLine)" stroke-width="${sw}" stroke-opacity="${op}" />`);
  }
  // Subtle faceted dark-charcoal highlights
  lines.push(`<polygon points="${x0 + w * 0.15},${y0 + h * 0.58} ${x0 + w * 0.52},${y0 + h * 0.46} ${x0 + w * 0.36},${y0 + h * 0.88}" fill="#171B24" fill-opacity="0.45" />`);
  lines.push(`<polygon points="${x0 + w * 0.85},${y0 + h * 0.62} ${x0 + w * 0.50},${y0 + h * 0.48} ${x0 + w * 0.70},${y0 + h * 0.92}" fill="#141820" fill-opacity="0.45" />`);
  return lines.join('\n');
}

function generateTextures() {
  // ---- A. JERSEY ALBEDO (2048x2048) ----
  // UV Layout:
  // Front Torso: x [40..980], y [40..1360] (u: 0.02..0.48, v_top: 0.02..0.66)
  // Back Torso:  x [1068..2008], y [40..1360] (u: 0.52..0.98, v_top: 0.02..0.66)
  // Left Sleeve: x [40..980], y [1420..2008] (u: 0.02..0.48, v_top: 0.69..0.98)
  // Right Sleeve:x [1068..2008], y [1420..2008] (u: 0.52..0.98, v_top: 0.69..0.98)
  const jerseySvg = `
  <svg xmlns="http://www.w3.org/2000/svg" width="2048" height="2048" viewBox="0 0 2048 2048">
    <defs>
      <linearGradient id="goldGrad" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#FCE068" />
        <stop offset="48%" stop-color="#D4AF37" />
        <stop offset="100%" stop-color="#9B7216" />
      </linearGradient>
      <linearGradient id="goldLine" x1="0%" y1="0%" x2="100%" y2="0%">
        <stop offset="0%" stop-color="#9A7218" />
        <stop offset="50%" stop-color="#F6CE46" />
        <stop offset="100%" stop-color="#B08420" />
      </linearGradient>
      <pattern id="knitWeave" width="16" height="16" patternUnits="userSpaceOnUse">
        <rect width="16" height="16" fill="#0B0D12" />
        <circle cx="4" cy="4" r="1.2" fill="#141822" />
        <circle cx="12" cy="12" r="1.2" fill="#141822" />
        <path d="M0,8 L16,8 M8,0 L8,16" stroke="#10141C" stroke-width="0.6" />
      </pattern>
    </defs>

    <!-- Full dark obsidian athletic knit base -->
    <rect width="2048" height="2048" fill="url(#knitWeave)" />

    <!-- FRONT PANEL [40..980, 40..1360] -->
    <g>
      <rect x="40" y="40" width="940" height="1320" fill="url(#knitWeave)" />
      ${buildGeometricGoldShardsSvg(40, 40, 940, 1320, 1)}

      <!-- Shoulder seam gold accents -->
      <path d="M60,80 L300,260 M960,80 L720,260" stroke="#C5982B" stroke-width="4" stroke-opacity="0.7" />

      <!-- V-Neck double gold collar trim along top of front panel -->
      <path d="M230,40 L510,275 L790,40" fill="none" stroke="#D4AF37" stroke-width="24" stroke-linejoin="round" />
      <path d="M258,40 L510,248 L762,40" fill="none" stroke="#0B0D12" stroke-width="8" stroke-linejoin="round" />
      <path d="M276,40 L510,232 L744,40" fill="none" stroke="#F5C518" stroke-width="5" stroke-linejoin="round" />

      <!-- Right Chest (viewer left = u < 0.25): Athletic Jump Silhouette -->
      ${buildJumpSilhouetteSvg(265, 365, 1.55)}

      <!-- Left Chest (viewer right = u > 0.25): MIDAN FOOTBALL Shield Crest -->
      ${buildCrestSvgGroup(755, 365, 1.38)}

      <!-- Centered Chest Wordmark: MIDAN / TACTICS -->
      <text x="510" y="615" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-weight="900" font-size="112" fill="url(#goldGrad)" letter-spacing="8">MIDAN</text>
      <text x="510" y="685" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-weight="800" font-size="40" fill="#E6BE42" letter-spacing="14">TACTICS</text>

      <!-- Subtle bottom hem gold piping -->
      <rect x="40" y="1332" width="940" height="10" fill="#C89B2C" fill-opacity="0.75" />
    </g>

    <!-- BACK PANEL [1068..2008, 40..1360] -->
    <g>
      <rect x="1068" y="40" width="940" height="1320" fill="url(#knitWeave)" />
      ${buildGeometricGoldShardsSvg(1068, 40, 940, 1320, 2)}

      <!-- Back neck collar gold band -->
      <rect x="1280" y="40" width="516" height="28" fill="#D4AF37" />
      <rect x="1280" y="50" width="516" height="8" fill="#0B0D12" />

      <!-- Back Nameplate: MIDAN -->
      <text x="1538" y="295" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-weight="900" font-size="96" fill="url(#goldGrad)" letter-spacing="12">MIDAN</text>

      <!-- Back Jersey Number: 10 -->
      <text x="1538" y="810" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-weight="900" font-size="520" fill="url(#goldGrad)" stroke="#70510E" stroke-width="8" letter-spacing="-10">10</text>
      <!-- Tiny crest watermark at bottom of 10 -->
      <text x="1538" y="920" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-weight="700" font-size="28" fill="#D4AF37" letter-spacing="8">TACTICS</text>

      <rect x="1068" y="1332" width="940" height="10" fill="#C89B2C" fill-opacity="0.75" />
    </g>

    <!-- LEFT SLEEVE (+X) [40..980, 1420..2008] (cuff is bottom y~1970) -->
    <g>
      <rect x="40" y="1420" width="940" height="588" fill="url(#knitWeave)" />
      ${buildGeometricGoldShardsSvg(40, 1420, 940, 500, 3)}
      <!-- Double gold sleeve cuff bands -->
      <rect x="40" y="1912" width="940" height="14" fill="#E6BE42" />
      <rect x="40" y="1942" width="940" height="22" fill="#D4AF37" />
      <!-- "MIDAN" text above cuff visible on left sleeve outer side (u ~ 0.25) -->
      <text x="510" y="1876" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-weight="900" font-size="68" fill="#F5C518" letter-spacing="8">MIDAN</text>
    </g>

    <!-- RIGHT SLEEVE (-X) [1068..2008, 1420..2008] -->
    <g>
      <rect x="1068" y="1420" width="940" height="588" fill="url(#knitWeave)" />
      ${buildGeometricGoldShardsSvg(1068, 1420, 940, 500, 4)}
      <rect x="1068" y="1912" width="940" height="14" fill="#E6BE42" />
      <rect x="1068" y="1942" width="940" height="22" fill="#D4AF37" />
      <text x="1538" y="1876" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-weight="900" font-size="52" fill="#D4AF37" letter-spacing="6">10</text>
    </g>
  </svg>`;
  const jerseyAlbedoPng = renderSvgToPng(jerseySvg, 2048, 2048, path.join(TMP_TEX_DIR, 'jersey_albedo.png'));

  // ---- B. SHORTS ALBEDO (1024x1024) ----
  // UV Layout:
  // Right Leg (-X): x [30..480], y [40..980] -> front at x~255 (viewer's left = Right leg: Gold "10" + mark; outer side stripe at x~75)
  // Left Leg (+X):  x [544..994], y [40..980] -> front at x~769 (viewer's right = Left leg: MIDAN Crest; outer side stripe at x~950)
  const shortsSvg = `
  <svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
    <defs>
      <linearGradient id="sGold" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#FCE068" />
        <stop offset="55%" stop-color="#D4AF37" />
        <stop offset="100%" stop-color="#9A7015" />
      </linearGradient>
    </defs>
    <rect width="1024" height="1024" fill="#0B0D12" />
    <!-- Subtle geometric shards -->
    <line x1="60" y1="280" x2="450" y2="620" stroke="#8C6B1D" stroke-width="2" stroke-opacity="0.45" />
    <line x1="420" y1="220" x2="120" y2="740" stroke="#8C6B1D" stroke-width="2" stroke-opacity="0.45" />
    <line x1="570" y1="280" x2="960" y2="620" stroke="#8C6B1D" stroke-width="2" stroke-opacity="0.45" />
    <line x1="930" y1="220" x2="630" y2="740" stroke="#8C6B1D" stroke-width="2" stroke-opacity="0.45" />

    <!-- Waistband gold piping -->
    <rect x="0" y="36" width="1024" height="10" fill="#B88D22" />

    <!-- Right leg (-X) outer gold side stripes (outer side is at u ~ 0.08 or u ~ 0.25 depending on wrap; we unwrap each leg 0..1 around X/Z so outer -X is at center of its UV band) -->
    <!-- We map Shorts UV cleanly as: Front face [0.02..0.48], Back face [0.52..0.98] -> super clean, zero distortion! -->
    <!-- FRONT SHORTS [24..492, 40..980] -->
    <rect x="24" y="40" width="468" height="940" fill="none" />
    <!-- Outer side gold stripes on Right (-X -> x~44) and Left (+X -> x~472) -->
    <rect x="30" y="40" width="12" height="910" fill="#D4AF37" />
    <rect x="48" y="40" width="8" height="910" fill="#F5C518" />
    <rect x="474" y="40" width="12" height="910" fill="#D4AF37" />
    <rect x="460" y="40" width="8" height="910" fill="#F5C518" />
    <!-- Bottom gold hem trim (Front) -->
    <rect x="24" y="924" width="468" height="28" fill="#D4AF37" />

    <!-- Right leg front (viewer left, x ~ 135): "10" + mini mark -->
    <text x="135" y="750" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-weight="900" font-size="146" fill="url(#sGold)" letter-spacing="-4">10</text>
    ${buildJumpSilhouetteSvg(135, 835, 0.58)}

    <!-- Left leg front (viewer right, x ~ 382): MIDAN FOOTBALL crest -->
    ${buildCrestSvgGroup(382, 765, 1.08)}

    <!-- BACK SHORTS [532..1000, 40..980] -->
    <rect x="532" y="40" width="12" height="910" fill="#D4AF37" />
    <rect x="550" y="40" width="8" height="910" fill="#F5C518" />
    <rect x="982" y="40" width="12" height="910" fill="#D4AF37" />
    <rect x="968" y="40" width="8" height="910" fill="#F5C518" />
    <rect x="532" y="924" width="468" height="28" fill="#D4AF37" />
  </svg>`;
  const shortsAlbedoPng = renderSvgToPng(shortsSvg, 1024, 1024, path.join(TMP_TEX_DIR, 'shorts_albedo.png'));

  // ---- C. SOCKS ALBEDO (1024x1024) ----
  // Cylindrical wrap per sock: u=0.5 is FRONT (+Z) shin! u=0 / 1 is back calf.
  // v_top=0 is top cuff (y=0.50), v_top=1 is ankle (y=0.085).
  const socksSvg = `
  <svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
    <rect width="1024" height="1024" fill="#0B0D12" />
    <!-- Subtle ribbed knit lines -->
    <g stroke="#141822" stroke-width="2">
      <line x1="0" y1="60" x2="1024" y2="60" />
      <line x1="0" y1="180" x2="1024" y2="180" />
    </g>
    <!-- Double gold top cuff bands -->
    <rect x="0" y="72" width="1024" height="24" fill="#E5B93B" />
    <rect x="0" y="122" width="1024" height="30" fill="#D4AF37" />
    <!-- Front shin (centered u = 0.5 -> x = 512): jump mark + MIDAN -->
    ${buildJumpSilhouetteSvg(512, 345, 1.45)}
    <text x="512" y="470" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-weight="900" font-size="68" fill="#F5C518" letter-spacing="7">MIDAN</text>
  </svg>`;
  const socksAlbedoPng = renderSvgToPng(socksSvg, 1024, 1024, path.join(TMP_TEX_DIR, 'socks_albedo.png'));

  // ---- D. BOOTS ALBEDO (1024x1024) ----
  // Top-down + side UV: white leather upper, gold heel counter + lace trim + soleplate edge
  // v_top: 0..0.70 = upper leather & tongue, 0.70..1.00 = outsole & cleats
  const bootsSvg = `
  <svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
    <rect width="1024" height="1024" fill="#F3F5F8" />
    <!-- Subtle stitched leather paneling -->
    <path d="M40,260 Q512,320 984,260" fill="none" stroke="#DCE1E8" stroke-width="5" />
    <path d="M80,450 Q512,510 944,450" fill="none" stroke="#DCE1E8" stroke-width="4" />
    <!-- Gold athletic swoosh / speed stripe along sides (u ~ 0.18 and u ~ 0.82) -->
    <path d="M90,410 Q220,340 360,395 L320,425 Q210,380 95,435 Z" fill="#D4AF37" />
    <path d="M934,410 Q804,340 664,395 L704,425 Q814,380 929,435 Z" fill="#D4AF37" />
    <!-- Gold lace cage / tongue trim near center front (u ~ 0.5) -->
    <rect x="448" y="130" width="128" height="260" rx="18" fill="#E8ECF2" stroke="#D4AF37" stroke-width="5" />
    <g stroke="#B88D22" stroke-width="7" stroke-linecap="round">
      <line x1="468" y1="175" x2="556" y2="175" />
      <line x1="468" y1="215" x2="556" y2="215" />
      <line x1="468" y1="255" x2="556" y2="255" />
      <line x1="468" y1="295" x2="556" y2="295" />
      <line x1="468" y1="335" x2="556" y2="335" />
    </g>
    <!-- Gold heel counter trim -->
    <rect x="0" y="610" width="1024" height="44" fill="#D4AF37" />
    <!-- Soleplate & cleats region (v_top: 0.70..1.00) -->
    <rect x="0" y="700" width="1024" height="324" fill="#E2C15A" />
    <rect x="0" y="840" width="1024" height="184" fill="#2A2D34" />
  </svg>`;
  const bootsAlbedoPng = renderSvgToPng(bootsSvg, 1024, 1024, path.join(TMP_TEX_DIR, 'boots_albedo.png'));

  // ---- E. PROCEDURAL METALLIC-ROUGHNESS MAPS (512x512) ----
  // In glTF, G = Roughness, B = Metallic
  function makeKitMrPng(size, baseRough = 0.72, goldThresholdLum = 95) {
    const rgba = Buffer.alloc(size * size * 4);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const idx = (y * size + x) * 4;
        const weave = ((x + y) % 4 === 0) ? 0.04 : 0;
        rgba[idx] = 255;
        rgba[idx + 1] = Math.round((baseRough + weave) * 255);
        rgba[idx + 2] = 6; // very low metallic for fabric
        rgba[idx + 3] = 255;
      }
    }
    void goldThresholdLum;
    return encodeRgbaPng(size, size, rgba);
  }

  // Derive Jersey MR directly from downsampled jersey albedo pixels so gold text/lines shimmer cleanly!
  const jerseySmallRgbPath = path.join(TMP_TEX_DIR, 'jersey_512.rgb');
  execFileSync(
    'convert',
    [path.join(TMP_TEX_DIR, 'jersey_albedo.png'), '-resize', '512x512!', '-depth', '8', `rgb:${jerseySmallRgbPath}`],
    { stdio: 'pipe' }
  );
  const jRgb = fs.readFileSync(jerseySmallRgbPath);
  const jMrRgba = Buffer.alloc(512 * 512 * 4);
  for (let i = 0; i < 512 * 512; i++) {
    const r = jRgb[i * 3];
    const g = jRgb[i * 3 + 1];
    const b = jRgb[i * 3 + 2];
    const isGold = r > 110 && g > 85 && r > b + 35;
    const x = i % 512;
    const y = (i / 512) | 0;
    const weave = ((x ^ y) & 3) === 0 ? 12 : 0;
    jMrRgba[i * 4] = 255;
    jMrRgba[i * 4 + 1] = isGold ? 72 : Math.min(245, 186 + weave); // roughness: 0.28 for gold, ~0.74 fabric
    jMrRgba[i * 4 + 2] = isGold ? 215 : 8; // metallic: ~0.84 gold, 0.03 fabric
    jMrRgba[i * 4 + 3] = 255;
  }
  const jerseyMrPng = encodeRgbaPng(512, 512, jMrRgba);

  // Micro-knit fabric normal map (256x256) for subtle cloth richness under stadium lights
  const normSize = 256;
  const normRgba = Buffer.alloc(normSize * normSize * 4);
  for (let y = 0; y < normSize; y++) {
    for (let x = 0; x < normSize; x++) {
      const idx = (y * normSize + x) * 4;
      const nx = Math.sin((x * Math.PI * 2) / 4) * 14;
      const ny = Math.cos((y * Math.PI * 2) / 4) * 14;
      normRgba[idx] = Math.round(128 + nx);
      normRgba[idx + 1] = Math.round(128 + ny);
      normRgba[idx + 2] = 252;
      normRgba[idx + 3] = 255;
    }
  }
  const fabricNormalPng = encodeRgbaPng(normSize, normSize, normRgba);
  const fabricMrPng = makeKitMrPng(256, 0.72);

  return {
    jerseyAlbedoPng,
    jerseyMrPng,
    fabricNormalPng,
    shortsAlbedoPng,
    fabricMrPng,
    socksAlbedoPng,
    bootsAlbedoPng,
  };
}

// ============================================================================
// 3. Read Xbot Skeleton & Compute Exact Bone Weights Field
// ============================================================================
const xbotBuf = fs.readFileSync(XBOT_PATH);
const xbotJsonLen = xbotBuf.readUInt32LE(12);
const xbotGltf = JSON.parse(xbotBuf.slice(20, 20 + xbotJsonLen).toString('utf8'));
const xbotBinStart = 20 + xbotJsonLen + 8;
const xbotBin = xbotBuf.slice(xbotBinStart);

function matInv(m) {
  const inv = new Float32Array(16);
  inv[0] = m[5] * m[10] * m[15] - m[5] * m[11] * m[14] - m[9] * m[6] * m[15] + m[9] * m[7] * m[14] + m[13] * m[6] * m[11] - m[13] * m[7] * m[10];
  inv[4] = -m[4] * m[10] * m[15] + m[4] * m[11] * m[14] + m[8] * m[6] * m[15] - m[8] * m[7] * m[14] - m[12] * m[6] * m[11] + m[12] * m[7] * m[10];
  inv[8] = m[4] * m[9] * m[15] - m[4] * m[11] * m[13] - m[8] * m[5] * m[15] + m[8] * m[7] * m[13] + m[12] * m[5] * m[11] - m[12] * m[7] * m[9];
  inv[12] = -m[4] * m[9] * m[14] + m[4] * m[10] * m[13] + m[8] * m[5] * m[14] - m[8] * m[6] * m[13] - m[12] * m[5] * m[10] + m[12] * m[6] * m[9];
  inv[1] = -m[1] * m[10] * m[15] + m[1] * m[11] * m[14] + m[9] * m[2] * m[15] - m[9] * m[3] * m[14] - m[13] * m[2] * m[11] + m[13] * m[3] * m[10];
  inv[5] = m[0] * m[10] * m[15] - m[0] * m[11] * m[14] - m[8] * m[2] * m[15] + m[8] * m[3] * m[14] + m[12] * m[2] * m[11] - m[12] * m[3] * m[10];
  inv[9] = -m[0] * m[9] * m[15] + m[0] * m[11] * m[13] + m[8] * m[1] * m[15] - m[8] * m[3] * m[13] - m[12] * m[1]*m[11] + m[12] * m[3] * m[9];
  inv[13] = m[0] * m[9] * m[14] - m[0] * m[10] * m[13] - m[8] * m[1] * m[14] + m[8] * m[2] * m[13] + m[12] * m[1] * m[10] - m[12] * m[2] * m[9];
  inv[2] = m[1] * m[6] * m[15] - m[1] * m[7] * m[14] - m[5] * m[2] * m[15] + m[5] * m[3] * m[14] + m[13] * m[2] * m[7] - m[13] * m[3] * m[6];
  inv[6] = -m[0] * m[6] * m[15] + m[0] * m[7] * m[14] + m[4] * m[2] * m[15] - m[4] * m[3] * m[14] - m[12] * m[2] * m[7] + m[12] * m[3] * m[6];
  inv[10] = m[0] * m[5] * m[15] - m[0] * m[7] * m[13] - m[4] * m[1] * m[15] + m[4] * m[3] * m[13] + m[12] * m[1] * m[7] - m[12] * m[3] * m[5];
  inv[14] = -m[0] * m[5] * m[14] + m[0] * m[6] * m[13] + m[4] * m[1] * m[14] - m[4] * m[2] * m[13] - m[12] * m[1] * m[6] + m[12] * m[2] * m[5];
  inv[3] = -m[1] * m[6] * m[11] + m[1] * m[7] * m[10] + m[5] * m[2] * m[11] - m[5] * m[3] * m[10] - m[9] * m[2] * m[7] + m[9] * m[3] * m[6];
  inv[7] = m[0] * m[6] * m[11] - m[0] * m[7] * m[10] - m[4] * m[2] * m[11] + m[4] * m[3] * m[10] + m[8] * m[2] * m[7] - m[8] * m[3] * m[6];
  inv[11] = -m[0] * m[5] * m[11] + m[0] * m[7] * m[9] + m[4] * m[1] * m[11] - m[4] * m[3] * m[9] - m[8] * m[1] * m[7] + m[8] * m[3] * m[5];
  inv[15] = m[0] * m[5] * m[10] - m[0] * m[6] * m[9] - m[4] * m[1] * m[10] + m[4] * m[2] * m[9] + m[8] * m[1] * m[6] - m[8] * m[2] * m[5];
  const det = m[0] * inv[0] + m[1] * inv[4] + m[2] * inv[8] + m[3] * inv[12];
  for (let i = 0; i < 16; i++) inv[i] /= det;
  return inv;
}

const skin = xbotGltf.skins[0];
const ibmAcc = xbotGltf.accessors[skin.inverseBindMatrices];
const ibmBv = xbotGltf.bufferViews[ibmAcc.bufferView];
const ibmOffset = ibmBv.byteOffset || 0;

const jointPos = {};
const jointIdx = {};
skin.joints.forEach((ni, idx) => {
  const name = xbotGltf.nodes[ni].name;
  const ibm = new Float32Array(16);
  for (let k = 0; k < 16; k++) ibm[k] = xbotBin.readFloatLE(ibmOffset + idx * 64 + k * 4);
  const w = matInv(ibm);
  jointPos[name] = [w[12], w[13], w[14]];
  jointIdx[name] = idx;
});

function J(name) {
  const idx = jointIdx[name];
  if (idx === undefined) throw new Error(`Missing joint ${name}`);
  return idx;
}
function P(name) {
  return jointPos[name];
}

// ============================================================================
// 4. Anatomical Geometry Builder Helpers & Smooth Skinning Functions
// ============================================================================
function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function normalizeWeights(pairs) {
  // pairs: Array<[jointIndex, weight]>
  const merged = new Map();
  for (const [j, w] of pairs) {
    if (w > 1e-5) merged.set(j, (merged.get(j) || 0) + w);
  }
  const sorted = [...merged.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
  let sum = sorted.reduce((s, [, w]) => s + w, 0);
  if (sum <= 1e-6) return [[0, 1], [0, 0], [0, 0], [0, 0]];
  const out = sorted.map(([j, w]) => [j, w / sum]);
  while (out.length < 4) out.push([0, 0]);
  return out;
}

class MeshBuilder {
  constructor(name, materialIndex) {
    this.name = name;
    this.materialIndex = materialIndex;
    this.positions = [];
    this.normals = [];
    this.uvs = [];
    this.joints = [];
    this.weights = [];
    this.indices = [];
  }

  addVertex(x, y, z, u, v, weightFn) {
    const idx = this.positions.length / 3;
    this.positions.push(x, y, z);
    this.normals.push(0, 1, 0);
    this.uvs.push(u, v);
    const jw = normalizeWeights(weightFn(x, y, z));
    for (let k = 0; k < 4; k++) {
      this.joints.push(jw[k][0]);
      this.weights.push(jw[k][1]);
    }
    return idx;
  }

  addTri(a, b, c) {
    this.indices.push(a, b, c);
  }

  addQuad(a, b, c, d) {
    this.indices.push(a, b, c, a, c, d);
  }

  /**
   * Adds a lofted tube of rings. Each ring is array of { x, y, z, u, v }.
   */
  addLoft(rings, closedRadial = true, flipWinding = false, weightFn, capStart = false, capEnd = false) {
    const segs = rings[0].length;
    const ringStartIdx = [];
    for (let r = 0; r < rings.length; r++) {
      const start = this.positions.length / 3;
      ringStartIdx.push(start);
      for (let s = 0; s < segs; s++) {
        const pt = rings[r][s];
        this.addVertex(pt.x, pt.y, pt.z, pt.u, pt.v, weightFn);
      }
    }
    const radialQuads = closedRadial ? segs - 1 : segs - 1;
    for (let r = 0; r < rings.length - 1; r++) {
      const a0 = ringStartIdx[r];
      const b0 = ringStartIdx[r + 1];
      for (let s = 0; s < radialQuads; s++) {
        const a = a0 + s;
        const b = a0 + s + 1;
        const c = b0 + s + 1;
        const d = b0 + s;
        if (flipWinding) {
          this.addQuad(a, d, c, b);
        } else {
          this.addQuad(a, b, c, d);
        }
      }
    }

    if (capStart) {
      const ring0 = rings[0];
      let cx = 0, cy = 0, cz = 0, cu = 0, cv = 0;
      const count = closedRadial ? segs - 1 : segs;
      for (let s = 0; s < count; s++) {
        cx += ring0[s].x; cy += ring0[s].y; cz += ring0[s].z;
        cu += ring0[s].u; cv += ring0[s].v;
      }
      const centerIdx = this.addVertex(cx / count, cy / count, cz / count, cu / count, cv / count, weightFn);
      for (let s = 0; s < segs - 1; s++) {
        const p1 = ringStartIdx[0] + s;
        const p2 = ringStartIdx[0] + s + 1;
        if (flipWinding) this.addTri(centerIdx, p1, p2);
        else this.addTri(centerIdx, p2, p1);
      }
    }

    if (capEnd) {
      const last = rings.length - 1;
      const ringL = rings[last];
      let cx = 0, cy = 0, cz = 0, cu = 0, cv = 0;
      const count = closedRadial ? segs - 1 : segs;
      for (let s = 0; s < count; s++) {
        cx += ringL[s].x; cy += ringL[s].y; cz += ringL[s].z;
        cu += ringL[s].u; cv += ringL[s].v;
      }
      const centerIdx = this.addVertex(cx / count, cy / count, cz / count, cu / count, cv / count, weightFn);
      for (let s = 0; s < segs - 1; s++) {
        const p1 = ringStartIdx[last] + s;
        const p2 = ringStartIdx[last] + s + 1;
        if (flipWinding) this.addTri(centerIdx, p2, p1);
        else this.addTri(centerIdx, p1, p2);
      }
    }
  }

  /**
   * Computes smooth area-weighted vertex normals, welding duplicate seam vertices
   * (same spatial position) so UV seams and closed radial loops have ZERO creases!
   */
  computeSmoothNormals() {
    const nVerts = this.positions.length / 3;
    const accum = new Float32Array(nVerts * 3);
    for (let i = 0; i < this.indices.length; i += 3) {
      const ia = this.indices[i] * 3;
      const ib = this.indices[i + 1] * 3;
      const ic = this.indices[i + 2] * 3;
      const ax = this.positions[ia], ay = this.positions[ia + 1], az = this.positions[ia + 2];
      const bx = this.positions[ib], by = this.positions[ib + 1], bz = this.positions[ib + 2];
      const cx = this.positions[ic], cy = this.positions[ic + 1], cz = this.positions[ic + 2];
      const abx = bx - ax, aby = by - ay, abz = bz - az;
      const acx = cx - ax, acy = cy - ay, acz = cz - az;
      const nx = aby * acz - abz * acy;
      const ny = abz * acx - abx * acz;
      const nz = abx * acy - aby * acx;
      accum[ia] += nx; accum[ia + 1] += ny; accum[ia + 2] += nz;
      accum[ib] += nx; accum[ib + 1] += ny; accum[ib + 2] += nz;
      accum[ic] += nx; accum[ic + 1] += ny; accum[ic + 2] += nz;
    }

    // Weld coincident vertex normals (e.g. UV seam at s=0 and s=segs-1)
    const buckets = new Map();
    for (let v = 0; v < nVerts; v++) {
      const key = `${Math.round(this.positions[v * 3] * 2000)}_${Math.round(this.positions[v * 3 + 1] * 2000)}_${Math.round(this.positions[v * 3 + 2] * 2000)}`;
      let b = buckets.get(key);
      if (!b) {
        b = [0, 0, 0];
        buckets.set(key, b);
      }
      b[0] += accum[v * 3];
      b[1] += accum[v * 3 + 1];
      b[2] += accum[v * 3 + 2];
    }

    for (let v = 0; v < nVerts; v++) {
      const key = `${Math.round(this.positions[v * 3] * 2000)}_${Math.round(this.positions[v * 3 + 1] * 2000)}_${Math.round(this.positions[v * 3 + 2] * 2000)}`;
      const b = buckets.get(key);
      const nx = b[0], ny = b[1], nz = b[2];
      const len = Math.hypot(nx, ny, nz) || 1;
      this.normals[v * 3] = nx / len;
      this.normals[v * 3 + 1] = ny / len;
      this.normals[v * 3 + 2] = nz / len;
    }
  }
}

// ============================================================================
// 5. Shared Biomechanical Skin Weight Fields (keeps body + clothing 100% locked!)
// ============================================================================
function weightTorsoAndShoulders(x, y, z) {
  const ax = Math.abs(x);
  const side = x >= 0 ? 'Left' : 'Right';
  // Arm bones ONLY influence vertices in the upper shoulder/arm zone (y >= 1.28),
  // NEVER the waist/hem/lower ribcage (which caused lower-hem flaps!).
  const armHeightGate = smoothstep(1.27, 1.35, y);
  const armStart = 0.145;
  if (ax > armStart && y >= 1.27) {
    const tShRaw = smoothstep(0.09, 0.17, ax);
    const tArmRaw = smoothstep(0.15, 0.22, ax);
    const tSh = tShRaw * armHeightGate;
    const tArm = tArmRaw * armHeightGate;
    const tFore = smoothstep(0.405, 0.455, ax);
    const tHand = smoothstep(0.695, 0.725, ax);
    if (ax < 0.24) {
      const wSpine2 = Math.max(0.02, (1 - tSh) * 0.88);
      const wSh = tSh * (1 - tArm) + (armHeightGate * 0.12);
      const wArm = tArm;
      return [
        [J('mixamorig:Spine2'), wSpine2],
        [J(`mixamorig:${side}Shoulder`), wSh],
        [J(`mixamorig:${side}Arm`), wArm],
      ];
    }
    if (ax < 0.46) {
      return [
        [J(`mixamorig:${side}Arm`), 1 - tFore],
        [J(`mixamorig:${side}ForeArm`), tFore],
      ];
    }
    return [
      [J(`mixamorig:${side}ForeArm`), 1 - tHand],
      [J(`mixamorig:${side}Hand`), tHand],
    ];
  }

  // Spine vertical bands
  const wHips = 1 - smoothstep(1.01, 1.15, y);
  const wSp0 = smoothstep(1.01, 1.14, y) * (1 - smoothstep(1.16, 1.26, y));
  const wSp1 = smoothstep(1.16, 1.25, y) * (1 - smoothstep(1.27, 1.37, y));
  const wSp2 = smoothstep(1.27, 1.36, y) * (1 - smoothstep(1.44, 1.52, y));
  const wNeck = smoothstep(1.44, 1.52, y) * (1 - smoothstep(1.56, 1.63, y));
  const wHead = smoothstep(1.56, 1.63, y);
  const shBlend = smoothstep(0.06, 0.145, ax) * smoothstep(1.36, 1.44, y) * (1 - smoothstep(1.47, 1.52, y));

  const res = [
    [J('mixamorig:Hips'), wHips],
    [J('mixamorig:Spine'), wSp0],
    [J('mixamorig:Spine1'), wSp1],
    [J('mixamorig:Spine2'), wSp2 * (1 - shBlend * 0.48)],
    [J('mixamorig:Neck'), wNeck],
    [J('mixamorig:Head'), wHead],
  ];
  if (shBlend > 0.01) {
    res.push([J(`mixamorig:${side}Shoulder`), shBlend * 0.48]);
  }
  return res;
}

function weightLowerBody(x, y, z) {
  const side = x >= 0 ? 'Left' : 'Right';
  const opp = x >= 0 ? 'Right' : 'Left';
  // Above crotch: blend smoothly across Hips & both UpLegs near centerline
  const hipRatio = smoothstep(0.90, 1.03, y);
  const sideBias = smoothstep(-0.04, 0.055, Math.abs(x));
  const wKnee = smoothstep(0.495, 0.56, y); // 1 in thigh, 0 in shin
  const wAnkle = smoothstep(0.06, 0.11, y); // 1 in shin, 0 in foot
  const wToe = smoothstep(0.055, 0.115, z) * (1 - smoothstep(0.055, 0.11, y));

  if (y > 0.94) {
    const legW = (1 - hipRatio) * sideBias;
    const hipsW = 1 - legW;
    return [
      [J('mixamorig:Hips'), hipsW],
      [J(`mixamorig:${side}UpLeg`), legW],
      [J(`mixamorig:${opp}UpLeg`), (1 - sideBias) * (1 - hipRatio) * 0.15],
    ];
  }
  if (y > 0.48) {
    return [
      [J('mixamorig:Hips'), hipRatio * 0.45],
      [J(`mixamorig:${side}UpLeg`), (1 - hipRatio * 0.45) * wKnee],
      [J(`mixamorig:${side}Leg`), (1 - hipRatio * 0.45) * (1 - wKnee)],
    ];
  }
  if (y > 0.075) {
    return [
      [J(`mixamorig:${side}Leg`), wAnkle],
      [J(`mixamorig:${side}Foot`), 1 - wAnkle],
    ];
  }
  const wToeEnd = smoothstep(0.12, 0.165, z);
  return [
    [J(`mixamorig:${side}Foot`), (1 - wToe) * 0.95],
    [J(`mixamorig:${side}ToeBase`), wToe * (1 - wToeEnd * 0.4)],
    [J(`mixamorig:${side}Toe_End`), wToe * wToeEnd * 0.4],
  ];
}

// ============================================================================
// 6. Build Anatomical Meshes
// ============================================================================
function buildBodyMesh() {
  const mb = new MeshBuilder('MIDAN_Body_Mannequin', 0);

  // ---- A. Smooth Faceless Head + Neck + Upper Chest Base (y: 1.32 .. 1.80) ----
  // Completely featureless ovoid cranium + realistic jawline + muscular neck/trapezius
  const headSlices = [
    // [y, rx, rz, zCenter, frontJawSharpen]
    [1.30, 0.148, 0.096, -0.002, 0],
    [1.36, 0.144, 0.092, -0.005, 0],
    [1.415, 0.118, 0.076, -0.015, 0],
    [1.452, 0.072, 0.060, -0.022, 0],
    [1.485, 0.058, 0.058, -0.024, 0],
    [1.525, 0.054, 0.056, -0.020, 0],
    [1.555, 0.056, 0.064, -0.008, 0.06], // under-chin / neck junction
    [1.582, 0.068, 0.088, 0.012, 0.14],  // smooth jawline + chin contour (zero mouth!)
    [1.615, 0.077, 0.098, 0.015, 0.09],  // cheek / smooth faceless mask contour
    [1.652, 0.081, 0.102, 0.011, 0.04],  // temple / brow plane (smooth, NO eyes/nose)
    [1.692, 0.080, 0.101, 0.005, 0],     // forehead curve
    [1.732, 0.072, 0.092, -0.001, 0],
    [1.766, 0.055, 0.072, -0.003, 0],
    [1.790, 0.030, 0.040, -0.004, 0],
    [1.800, 0.004, 0.005, -0.004, 0],
  ];
  const radialSegs = 28;
  const headRings = headSlices.map(([y, rx, rz, zc, jaw], ri) => {
    const v = ri / (headSlices.length - 1);
    const ring = [];
    for (let s = 0; s <= radialSegs; s++) {
      const a = (s / radialSegs) * Math.PI * 2;
      const sinA = Math.sin(a);
      const cosA = Math.cos(a);
      // Slight subtle taper on front chin/cheek without creating facial features
      const frontFactor = Math.max(0, cosA);
      const effRx = rx * (1 - jaw * 0.42 * frontFactor);
      const effZ = rz * cosA + zc + jaw * 0.012 * Math.pow(frontFactor, 2);
      ring.push({ x: effRx * sinA, y, z: effZ, u: s / radialSegs, v });
    }
    return ring;
  });
  mb.addLoft(headRings, true, false, weightTorsoAndShoulders, true, true);

  // ---- B. Left & Right Athletic Arms + Hands + 5 Fingers ----
  for (const side of ['Left', 'Right']) {
    const sign = side === 'Left' ? 1 : -1;
    // Arm profile along |x| from 0.145 (inside sleeve) to 0.718 (wrist)
    const armSlices = [
      // [|x|, ry, rz, yCenter, zCenter]
      [0.145, 0.058, 0.056, 1.434, -0.048],
      [0.215, 0.056, 0.054, 1.436, -0.050],
      [0.285, 0.054, 0.052, 1.437, -0.050], // bicep peak (under cuff)
      [0.345, 0.047, 0.046, 1.438, -0.050], // exposed lower bicep
      [0.415, 0.041, 0.040, 1.438, -0.050], // elbow taper
      [0.450, 0.043, 0.041, 1.438, -0.050], // elbow
      [0.515, 0.044, 0.042, 1.438, -0.050], // upper forearm muscle
      [0.595, 0.036, 0.034, 1.438, -0.050], // mid forearm
      [0.670, 0.028, 0.026, 1.438, -0.050], // distal forearm
      [0.713, 0.023, 0.029, 1.438, -0.050], // wrist
      [0.752, 0.017, 0.041, 1.436, -0.052], // mid palm
      [0.798, 0.015, 0.043, 1.435, -0.056], // knuckle bridge
      [0.808, 0.010, 0.036, 1.435, -0.056], // distal palm cap
    ];
    const armSegs = 20;
    const armRings = armSlices.map(([ax, ry, rz, yc, zc], ri) => {
      const ring = [];
      for (let s = 0; s <= armSegs; s++) {
        const a = (s / armSegs) * Math.PI * 2;
        ring.push({
          x: sign * ax,
          y: yc + ry * Math.sin(a),
          z: zc + rz * Math.cos(a),
          u: s / armSegs,
          v: ri / (armSlices.length - 1),
        });
      }
      return ring;
    });
    const handWeight = (x, y, z) => {
      const ax = Math.abs(x);
      if (ax < 0.70) return weightTorsoAndShoulders(x, y, z);
      const tHand = smoothstep(0.68, 0.73, ax);
      return [
        [J(`mixamorig:${side}ForeArm`), 1 - tHand],
        [J(`mixamorig:${side}Hand`), tHand],
      ];
    };
    mb.addLoft(armRings, true, side === 'Left', handWeight, true, true);

    // 5 Articulated Fingers per Hand aligned cleanly to Xbot finger joints!
    const fingerSpecs = [
      { key: 'Thumb', joints: [`mixamorig:${side}HandThumb1`, `mixamorig:${side}HandThumb2`, `mixamorig:${side}HandThumb3`, `mixamorig:${side}HandThumb4`], rBase: 0.011, rTip: 0.007 },
      { key: 'Index', joints: [`mixamorig:${side}HandIndex1`, `mixamorig:${side}HandIndex2`, `mixamorig:${side}HandIndex3`, `mixamorig:${side}HandIndex4`], rBase: 0.0095, rTip: 0.0062 },
      { key: 'Middle', joints: [`mixamorig:${side}HandMiddle1`, `mixamorig:${side}HandMiddle2`, `mixamorig:${side}HandMiddle3`, `mixamorig:${side}HandMiddle4`], rBase: 0.0098, rTip: 0.0065 },
      { key: 'Ring', joints: [`mixamorig:${side}HandRing1`, `mixamorig:${side}HandRing2`, `mixamorig:${side}HandRing3`, `mixamorig:${side}HandRing4`], rBase: 0.009, rTip: 0.006 },
      { key: 'Pinky', joints: [`mixamorig:${side}HandPinky1`, `mixamorig:${side}HandPinky2`, `mixamorig:${side}HandPinky3`, `mixamorig:${side}HandPinky4`], rBase: 0.008, rTip: 0.0055 },
    ];
    for (const f of fingerSpecs) {
      const pts = f.joints.map(P);
      const fRings = [];
      const fSegs = 8;
      for (let pi = 0; pi < pts.length; pi++) {
        const p = pts[pi];
        const nextP = pts[Math.min(pts.length - 1, pi + 1)];
        const prevP = pts[Math.max(0, pi - 1)];
        let tx = nextP[0] - prevP[0], ty = nextP[1] - prevP[1], tz = nextP[2] - prevP[2];
        const tLen = Math.hypot(tx, ty, tz) || 1;
        tx /= tLen; ty /= tLen; tz /= tLen;
        // Build orthonormal basis around tangent
        const up = Math.abs(ty) < 0.9 ? [0, 1, 0] : [0, 0, 1];
        let bx = ty * up[2] - tz * up[1], by = tz * up[0] - tx * up[2], bz = tx * up[1] - ty * up[0];
        const bLen = Math.hypot(bx, by, bz) || 1;
        bx /= bLen; by /= bLen; bz /= bLen;
        const cx = ty * bz - tz * by, cy = tz * bx - tx * bz, cz = tx * by - ty * bx;
        const rad = f.rBase + (f.rTip - f.rBase) * (pi / (pts.length - 1));
        const ring = [];
        for (let s = 0; s <= fSegs; s++) {
          const a = (s / fSegs) * Math.PI * 2;
          const ca = Math.cos(a), sa = Math.sin(a);
          ring.push({
            x: p[0] + (bx * ca + cx * sa) * rad,
            y: p[1] + (by * ca + cy * sa) * rad,
            z: p[2] + (bz * ca + cz * sa) * rad,
            u: s / fSegs,
            v: pi / (pts.length - 1),
          });
        }
        fRings.push(ring);
      }
      const fingerWeight = (x, y, z) => {
        let bestI = 0, bestD = 1e9;
        for (let k = 0; k < pts.length; k++) {
          const d = Math.hypot(x - pts[k][0], y - pts[k][1], z - pts[k][2]);
          if (d < bestD) { bestD = d; bestI = k; }
        }
        const j0 = J(f.joints[Math.min(2, bestI)]);
        const j1 = bestI === 0 ? J(`mixamorig:${side}Hand`) : J(f.joints[Math.min(2, bestI - 1)]);
        return [[j0, 0.78], [j1, 0.22]];
      };
      mb.addLoft(fRings, true, false, fingerWeight, true, true);
    }
  }

  // ---- C. Sculpted Exposed Athletic Legs (Upper Thigh under Shorts -> Knee -> Calf) ----
  // Starts inside shorts (y=0.80) down to inside socks (y=0.44) so there is zero gap during knee bends!
  for (const side of ['Left', 'Right']) {
    const sign = side === 'Left' ? 1 : -1;
    const legSlices = [
      // [y, rx, rz, xCenter, zCenter]
      [0.82, 0.081, 0.084, sign * 0.095, 0.008],
      [0.74, 0.075, 0.078, sign * 0.091, 0.010],
      [0.66, 0.068, 0.071, sign * 0.087, 0.010], // right at shorts hem exit
      [0.60, 0.062, 0.065, sign * 0.085, 0.011], // vastus medialis quad definition
      [0.55, 0.055, 0.059, sign * 0.083, 0.012], // upper knee
      [0.525, 0.052, 0.057, sign * 0.082, 0.014], // patella / knee joint
      [0.495, 0.051, 0.054, sign * 0.082, 0.009], // just above sock cuff
      [0.455, 0.053, 0.056, sign * 0.082, 0.005], // tucked cleanly inside top of sock
    ];
    const legSegs = 24;
    const legRings = legSlices.map(([y, rx, rz, xc, zc], ri) => {
      const ring = [];
      for (let s = 0; s <= legSegs; s++) {
        const a = (s / legSegs) * Math.PI * 2;
        ring.push({
          x: xc + rx * Math.sin(a),
          y,
          z: zc + rz * Math.cos(a),
          u: s / legSegs,
          v: ri / (legSlices.length - 1),
        });
      }
      return ring;
    });
    mb.addLoft(legRings, true, true, weightLowerBody, true, true);
  }

  mb.computeSmoothNormals();
  return mb;
}

function buildJerseyMesh() {
  const mb = new MeshBuilder('MIDAN_Jersey', 1);

  // Build Torso as Front Shell + Back Shell welded cleanly at side seams so UV maps cleanly with zero distortion!
  // Torso slices: [y, rx, rz, zCenter, vNeckCutDepth]
  const torsoSlices = [
    [1.002, 0.132, 0.094, 0.015, 0],     // inner hem return lip (tucked cleanly over shorts waistband)
    [0.992, 0.141, 0.102, 0.015, 0],     // hem (tailored athletic fit over shorts waistband)
    [1.045, 0.137, 0.098, 0.017, 0],     // waist
    [1.115, 0.136, 0.098, 0.018, 0],     // lower abdomen
    [1.195, 0.145, 0.105, 0.015, 0],     // ribcage
    [1.275, 0.157, 0.112, 0.009, 0],     // chest mid
    [1.350, 0.165, 0.113, -0.001, 0],    // pectoral peak
    [1.402, 0.160, 0.103, -0.011, 0.14], // upper chest (V-neck begins dipping)
    [1.444, 0.132, 0.086, -0.019, 0.48], // shoulder line / V-neck slope
    [1.468, 0.075, 0.063, -0.022, 0.84], // snug collar outer edge (hugs neck cleanly)
    [1.454, 0.062, 0.055, -0.022, 0.84], // inner collar return lip tucked against neck
  ];

  // UV layout matches generateTextures():
  // Front panel: u in [0.02 .. 0.48], v_top in [0.02 .. 0.66] -> in glTF V=0 is top!
  // Back panel:  u in [0.52 .. 0.98], v_top in [0.02 .. 0.66]
  const panelSegs = 16; // 16 quads across front (-X to +X), 16 quads across back (+X to -X)

  // Front Shell: angle from -PI/2 (-X right side) through 0 (+Z front) to +PI/2 (+X left side)
  const frontRings = torsoSlices.map(([y, rx, rz, zc, vCut], ri) => {
    const geomRi = Math.max(0, Math.min(torsoSlices.length - 2, ri - 1));
    const vNorm = 1 - geomRi / (torsoSlices.length - 3); // 0 at top collar, 1 at bottom hem
    const texV = 0.02 + Math.max(0, Math.min(1, vNorm)) * 0.64;
    const ring = [];
    for (let s = 0; s <= panelSegs; s++) {
      const frac = s / panelSegs; // 0 = right side (-X), 0.5 = front center (+Z), 1 = left side (+X)
      const a = -Math.PI * 0.5 + frac * Math.PI;
      // Dip V-neck opening cleanly near frac = 0.5 at top slices
      const centerProximity = Math.max(0, 1 - Math.abs(frac - 0.5) * 4.2);
      const yFinal = y - vCut * 0.070 * centerProximity;
      const vAdj = texV + vCut * 0.090 * centerProximity;
      const isInnerCollarLip = ri === torsoSlices.length - 1;
      const zVOffset = isInnerCollarLip
        ? vCut * 0.014 * centerProximity
        : vCut * 0.028 * centerProximity;
      ring.push({
        x: rx * Math.sin(a),
        y: yFinal,
        z: zc + rz * Math.cos(a) + zVOffset,
        u: 0.02 + frac * 0.46,
        v: vAdj,
      });
    }
    return ring;
  });
  mb.addLoft(frontRings, false, false, weightTorsoAndShoulders, false, false);

  // Back Shell: angle from +PI/2 (+X left side) through PI (-Z back) to +3PI/2 (-X right side)
  const backRings = torsoSlices.map(([y, rx, rz, zc, vCut], ri) => {
    const geomRi = Math.max(0, Math.min(torsoSlices.length - 2, ri - 1));
    const vNorm = 1 - geomRi / (torsoSlices.length - 3);
    const texV = 0.02 + Math.max(0, Math.min(1, vNorm)) * 0.64;
    const ring = [];
    for (let s = 0; s <= panelSegs; s++) {
      const frac = s / panelSegs;
      const a = Math.PI * 0.5 + frac * Math.PI;
      const centerProximity = Math.max(0, 1 - Math.abs(frac - 0.5) * 3.6);
      const yFinal = y - vCut * 0.012 * centerProximity;
      ring.push({
        x: rx * Math.sin(a),
        y: yFinal,
        z: zc + rz * Math.cos(a),
        u: 0.52 + frac * 0.46,
        v: texV,
      });
    }
    return ring;
  });
  mb.addLoft(backRings, false, false, weightTorsoAndShoulders, false, false);

  // Short Sleeves (Left +X and Right -X): deeply anchored inside upper chest/shoulder (|x|=0.088 -> 0.318)
  // and capped on inner face so arm swings NEVER expose an underarm gap!
  for (const side of ['Left', 'Right']) {
    const sign = side === 'Left' ? 1 : -1;
    const uBase = side === 'Left' ? 0.02 : 0.52;
    // [|x|, ry, rz, yCenter, zCenter]
    const sleeveSlices = [
      [0.088, 0.072, 0.078, 1.392, -0.018], // deeply anchored inside torso shoulder core
      [0.125, 0.080, 0.084, 1.404, -0.026], // shoulder-to-armpit bridge
      [0.165, 0.075, 0.075, 1.422, -0.040], // deltoid crest
      [0.220, 0.069, 0.068, 1.434, -0.048], // upper bicep sleeve
      [0.278, 0.065, 0.064, 1.436, -0.050], // mid sleeve
      [0.318, 0.063, 0.061, 1.437, -0.050], // sleeve cuff edge
      [0.312, 0.057, 0.055, 1.437, -0.050], // inner cuff return lip
    ];
    const sSegs = 22;
    const sleeveRings = sleeveSlices.map(([ax, ry, rz, yc, zc], ri) => {
      const texV = 0.695 + (Math.max(0, ri - 1) / (sleeveSlices.length - 2)) * 0.28;
      const ring = [];
      for (let s = 0; s <= sSegs; s++) {
        // Angle centered so s/sSegs = 0.5 sits on TOP outer deltoid (+Y) where MIDAN sleeve text is!
        const a = -Math.PI + (s / sSegs) * Math.PI * 2;
        ring.push({
          x: sign * ax,
          y: yc + ry * (-Math.cos(a)), // a=PI -> +Y top of shoulder/bicep
          z: zc + rz * Math.sin(a),
          u: uBase + (s / sSegs) * 0.46,
          v: Math.min(0.985, texV),
        });
      }
      return ring;
    });
    mb.addLoft(sleeveRings, true, side === 'Left', weightTorsoAndShoulders, true, false);
  }

  mb.computeSmoothNormals();
  return mb;
}

function buildShortsMesh() {
  const mb = new MeshBuilder('MIDAN_Shorts', 2);

  // Shorts cleanly wrap Waistband (tucked inside jersey hem) -> Pelvis -> Left/Right thighs down to y = 0.655
  const waistSlices = [
    [1.030, 0.130, 0.092, 0.015], // waistband top (cleanly tucked inside jersey hem)
    [0.985, 0.146, 0.106, 0.015], // hip crest
    [0.925, 0.155, 0.114, 0.013], // upper thigh join
  ];
  const segs = 16;

  const frontWaist = waistSlices.map(([y, rx, rz, zc], ri) => {
    const texV = 0.04 + (ri / 2) * 0.22;
    const ring = [];
    for (let s = 0; s <= segs; s++) {
      const frac = s / segs; // 0 = Right (-X), 0.5 = Center Front, 1 = Left (+X)
      const a = -Math.PI * 0.5 + frac * Math.PI;
      ring.push({
        x: rx * Math.sin(a),
        y,
        z: zc + rz * Math.cos(a),
        u: 0.024 + frac * 0.456,
        v: texV,
      });
    }
    return ring;
  });
  mb.addLoft(frontWaist, false, true, weightLowerBody, false, false);

  const backWaist = waistSlices.map(([y, rx, rz, zc], ri) => {
    const texV = 0.04 + (ri / 2) * 0.22;
    const ring = [];
    for (let s = 0; s <= segs; s++) {
      const frac = s / segs;
      const a = Math.PI * 0.5 + frac * Math.PI;
      ring.push({
        x: rx * Math.sin(a),
        y,
        z: zc + rz * Math.cos(a),
        u: 0.52 + frac * 0.456,
        v: texV,
      });
    }
    return ring;
  });
  mb.addLoft(backWaist, false, true, weightLowerBody, false, false);

  // Left & Right Shorts Legs (y: 0.945 -> 0.652)
  for (const side of ['Left', 'Right']) {
    const sign = side === 'Left' ? 1 : -1;
    // Left leg sits on right side of Front UV [0.252..0.48], Right leg on [0.024..0.252]
    const uFrontStart = side === 'Right' ? 0.024 : 0.252;
    const uBackStart = side === 'Right' ? 0.52 : 0.748;
    const uSpan = 0.228;

    const legSlices = [
      [0.945, 0.088, 0.106, sign * 0.082, 0.011],
      [0.865, 0.092, 0.102, sign * 0.090, 0.010],
      [0.765, 0.090, 0.096, sign * 0.090, 0.010],
      [0.655, 0.088, 0.092, sign * 0.087, 0.010], // hem well outside thigh (rx 0.088 vs thigh 0.068)
      [0.660, 0.076, 0.080, sign * 0.087, 0.010], // inner hem return lip for fabric thickness
    ];
    const lSegs = 12;

    const legFront = legSlices.map(([y, rx, rz, xc, zc], ri) => {
      const texV = ri === legSlices.length - 1 ? 0.945 : 0.26 + (ri / (legSlices.length - 2)) * 0.70;
      const ring = [];
      for (let s = 0; s <= lSegs; s++) {
        const frac = s / lSegs;
        const a = -Math.PI * 0.5 + frac * Math.PI;
        ring.push({
          x: xc + rx * Math.sin(a),
          y,
          z: zc + rz * Math.cos(a),
          u: uFrontStart + frac * uSpan,
          v: texV,
        });
      }
      return ring;
    });
    mb.addLoft(legFront, false, true, weightLowerBody, false, false);

    const legBack = legSlices.map(([y, rx, rz, xc, zc], ri) => {
      const texV = ri === legSlices.length - 1 ? 0.945 : 0.26 + (ri / (legSlices.length - 2)) * 0.70;
      const ring = [];
      for (let s = 0; s <= lSegs; s++) {
        const frac = s / lSegs;
        const a = Math.PI * 0.5 + frac * Math.PI;
        ring.push({
          x: xc + rx * Math.sin(a),
          y,
          z: zc + rz * Math.cos(a),
          u: uBackStart + frac * uSpan,
          v: texV,
        });
      }
      return ring;
    });
    mb.addLoft(legBack, false, true, weightLowerBody, false, false);
  }

  mb.computeSmoothNormals();
  return mb;
}

function buildSocksMesh() {
  const mb = new MeshBuilder('MIDAN_Socks', 3);

  for (const side of ['Left', 'Right']) {
    const sign = side === 'Left' ? 1 : -1;
    // Knee-high socks from y = 0.495 down to y = 0.072 (inside boot collar)
    const sockSlices = [
      [0.495, 0.056, 0.059, sign * 0.082, 0.008], // top gold double-band cuff
      [0.440, 0.058, 0.062, sign * 0.082, 0.005],
      [0.375, 0.059, 0.064, sign * 0.082, -0.002], // gastrocnemius calf muscle bulge
      [0.300, 0.053, 0.058, sign * 0.082, -0.007], // shin taper
      [0.215, 0.044, 0.049, sign * 0.082, -0.012],
      [0.135, 0.040, 0.045, sign * 0.082, -0.017], // Achilles/ankle
      [0.075, 0.041, 0.047, sign * 0.082, -0.021], // inside boot ankle collar
    ];
    const segs = 24;
    const sockRings = sockSlices.map(([y, rx, rz, xc, zc], ri) => {
      const texV = 0.03 + (ri / (sockSlices.length - 1)) * 0.94;
      const ring = [];
      for (let s = 0; s <= segs; s++) {
        // Center u = 0.5 on FRONT (+Z) shin!
        const a = -Math.PI + (s / segs) * Math.PI * 2;
        ring.push({
          x: xc + rx * Math.sin(a),
          y,
          z: zc + rz * (-Math.cos(a)), // a=PI -> +Z front
          u: s / segs,
          v: texV,
        });
      }
      return ring;
    });
    mb.addLoft(sockRings, true, false, weightLowerBody, true, false);
  }

  mb.computeSmoothNormals();
  return mb;
}

function buildBootsMesh() {
  const mb = new MeshBuilder('MIDAN_Boots', 4);

  for (const side of ['Left', 'Right']) {
    const sign = side === 'Left' ? 1 : -1;
    const xc = sign * 0.082;

    // Build sculpted football boot along Z from heel (-0.082) to toe (+0.192), bottom soleplate+cleats at y = 0.000!
    // Boot profile sections along Z:
    // [z, xHalfWidth, yBottom, yTop, texV]
    const bootSections = [
      [-0.082, 0.022, 0.018, 0.088, 0.65], // rear heel cap
      [-0.068, 0.036, 0.006, 0.104, 0.62], // heel counter + ankle rim
      [-0.035, 0.043, 0.004, 0.104, 0.56], // collar & malleolus
      [0.015, 0.043, 0.006, 0.090, 0.45],  // instep / midfoot arch
      [0.068, 0.047, 0.004, 0.072, 0.32],  // forefoot / lace bridge
      [0.125, 0.049, 0.004, 0.052, 0.18],  // metatarsal flex ball
      [0.168, 0.041, 0.006, 0.036, 0.08],  // toebox taper
      [0.190, 0.022, 0.012, 0.024, 0.02],  // toe tip
    ];
    const segs = 20;
    const bootRings = bootSections.map(([z, hw, yBot, yTop, texV]) => {
      const yc = (yBot + yTop) * 0.5;
      const hr = (yTop - yBot) * 0.5;
      const ring = [];
      for (let s = 0; s <= segs; s++) {
        // s=0.5 -> top center (+Y, lace cage u=0.5); s=0,1 -> bottom center (soleplate)
        const a = -Math.PI + (s / segs) * Math.PI * 2;
        const cosA = Math.cos(a);
        const sinA = Math.sin(a);
        // Flat soleplate on bottom (cosA > 0), rounded upper on top (cosA < 0)
        const yOff = cosA > 0 ? -hr * Math.pow(cosA, 0.55) : hr * Math.pow(-cosA, 0.88);
        const xOff = hw * sinA * (cosA > 0 ? 0.92 : 1.0);
        // Slight anatomical big-toe vs pinky asymmetry
        const toeAsym = z > 0.05 ? -sign * 0.004 * smoothstep(0.05, 0.18, z) : 0;
        const vCoord = cosA > 0.35 ? 0.78 : texV;
        ring.push({
          x: xc + xOff + toeAsym,
          y: yc + yOff,
          z,
          u: s / segs,
          v: vCoord,
        });
      }
      return ring;
    });
    mb.addLoft(bootRings, true, false, weightLowerBody, true, true);

    // Subtle molded cleats resting EXACTLY at y = 0.000 so sole contact is razor-sharp!
    const cleatPositions = [
      [xc - 0.024, -0.052], [xc + 0.024, -0.052],
      [xc - 0.026, -0.022], [xc + 0.026, -0.022],
      [xc - 0.028, 0.088], [xc + 0.028, 0.088],
      [xc - 0.024, 0.132], [xc + 0.024, 0.132],
      [xc, 0.162],
    ];
    for (const [cx, cz] of cleatPositions) {
      const cleatSegs = 6;
      const rTop = 0.0085, rBot = 0.0055;
      const topR = [], botR = [];
      for (let s = 0; s <= cleatSegs; s++) {
        const a = (s / cleatSegs) * Math.PI * 2;
        topR.push({ x: cx + rTop * Math.cos(a), y: 0.010, z: cz + rTop * Math.sin(a), u: 0.5, v: 0.92 });
        botR.push({ x: cx + rBot * Math.cos(a), y: 0.000, z: cz + rBot * Math.sin(a), u: 0.5, v: 0.96 });
      }
      mb.addLoft([topR, botR], true, false, weightLowerBody, false, true);
    }
  }

  mb.computeSmoothNormals();
  return mb;
}

// ============================================================================
// 7. Assemble Clean glTF 2.0 GLB Using Xbot's Exact 67-Bone Skeleton + Native Clips
// ============================================================================
const tex = generateTextures();
const bodyMesh = buildBodyMesh();
const jerseyMesh = buildJerseyMesh();
const shortsMesh = buildShortsMesh();
const socksMesh = buildSocksMesh();
const bootsMesh = buildBootsMesh();

const builtMeshes = [bodyMesh, jerseyMesh, shortsMesh, socksMesh, bootsMesh];

// Pack binary buffer starting with original Xbot binary untouched (so IBM & animations keep exact byteOffsets!)
const chunks = [xbotBin];
let byteCursor = xbotBin.length;
function align4() {
  const pad = (4 - (byteCursor % 4)) % 4;
  if (pad > 0) {
    chunks.push(Buffer.alloc(pad));
    byteCursor += pad;
  }
}
function appendBufferView(buf, target) {
  align4();
  const offset = byteCursor;
  chunks.push(buf);
  byteCursor += buf.length;
  const bv = { buffer: 0, byteOffset: offset, byteLength: buf.length };
  if (target !== undefined) bv.target = target;
  return bv;
}

const bufferViews = [...xbotGltf.bufferViews];
const accessors = [...xbotGltf.accessors];

// Embed PNG images
function addImageAndTexture(pngBuf, name) {
  const bvIdx = bufferViews.length;
  bufferViews.push(appendBufferView(pngBuf));
  const imgIdx = images.length;
  images.push({ name, bufferView: bvIdx, mimeType: 'image/png' });
  const texIdx = textures.length;
  textures.push({ name: `${name}_tex`, sampler: 0, source: imgIdx });
  return texIdx;
}

const images = [];
const textures = [];
const samplers = [
  { magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }, // LINEAR / LINEAR_MIPMAP_LINEAR
];

const texJerseyAlbedo = addImageAndTexture(tex.jerseyAlbedoPng, 'midan_jersey_albedo');
const texJerseyMr = addImageAndTexture(tex.jerseyMrPng, 'midan_jersey_mr');
const texFabricNorm = addImageAndTexture(tex.fabricNormalPng, 'midan_fabric_normal');
const texShortsAlbedo = addImageAndTexture(tex.shortsAlbedoPng, 'midan_shorts_albedo');
const texFabricMr = addImageAndTexture(tex.fabricMrPng, 'midan_fabric_mr');
const texSocksAlbedo = addImageAndTexture(tex.socksAlbedoPng, 'midan_socks_albedo');
const texBootsAlbedo = addImageAndTexture(tex.bootsAlbedoPng, 'midan_boots_albedo');

// Define 5 High-Craft PBR Materials
const materials = [
  {
    name: 'MIDAN_Body_Porcelain',
    doubleSided: false,
    pbrMetallicRoughness: {
      baseColorFactor: [0.91, 0.925, 0.945, 1.0],
      metallicFactor: 0.04,
      roughnessFactor: 0.54,
    },
  },
  {
    name: 'MIDAN_Jersey_Kit',
    doubleSided: true,
    pbrMetallicRoughness: {
      baseColorFactor: [1.0, 1.0, 1.0, 1.0],
      baseColorTexture: { index: texJerseyAlbedo },
      metallicRoughnessTexture: { index: texJerseyMr },
      metallicFactor: 1.0,
      roughnessFactor: 1.0,
    },
    normalTexture: { index: texFabricNorm, scale: 0.25 },
  },
  {
    name: 'MIDAN_Shorts_Kit',
    doubleSided: true,
    pbrMetallicRoughness: {
      baseColorFactor: [1.0, 1.0, 1.0, 1.0],
      baseColorTexture: { index: texShortsAlbedo },
      metallicRoughnessTexture: { index: texFabricMr },
      metallicFactor: 0.15,
      roughnessFactor: 0.82,
    },
    normalTexture: { index: texFabricNorm, scale: 0.2 },
  },
  {
    name: 'MIDAN_Socks_Kit',
    doubleSided: true,
    pbrMetallicRoughness: {
      baseColorFactor: [1.0, 1.0, 1.0, 1.0],
      baseColorTexture: { index: texSocksAlbedo },
      metallicRoughnessTexture: { index: texFabricMr },
      metallicFactor: 0.12,
      roughnessFactor: 0.85,
    },
  },
  {
    name: 'MIDAN_Boots_White',
    doubleSided: true,
    pbrMetallicRoughness: {
      baseColorFactor: [1.0, 1.0, 1.0, 1.0],
      baseColorTexture: { index: texBootsAlbedo },
      metallicFactor: 0.12,
      roughnessFactor: 0.34,
    },
  },
];

// Pack Mesh Geometry Accessors
const gltfMeshes = [];
for (const mb of builtMeshes) {
  const vCount = mb.positions.length / 3;
  const posArr = new Float32Array(mb.positions);
  const normArr = new Float32Array(mb.normals);
  const uvArr = new Float32Array(mb.uvs);
  const jntArr = new Uint8Array(mb.joints);
  const wgtArr = new Float32Array(mb.weights);
  const idxArr = new Uint16Array(mb.indices);

  // Compute min/max bounds
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < vCount; i++) {
    for (let k = 0; k < 3; k++) {
      const val = posArr[i * 3 + k];
      if (val < min[k]) min[k] = val;
      if (val > max[k]) max[k] = val;
    }
  }

  const makeAcc = (typedArr, target, componentType, type, withMinMax = false) => {
    const buf = Buffer.from(typedArr.buffer, typedArr.byteOffset, typedArr.byteLength);
    const bvIdx = bufferViews.length;
    bufferViews.push(appendBufferView(buf, target));
    const accIdx = accessors.length;
    const acc = { bufferView: bvIdx, componentType, count: typedArr === idxArr ? idxArr.length : vCount, type };
    if (withMinMax) { acc.min = min; acc.max = max; }
    accessors.push(acc);
    return accIdx;
  };

  const accPos = makeAcc(posArr, 34962, 5126, 'VEC3', true);
  const accNorm = makeAcc(normArr, 34962, 5126, 'VEC3');
  const accUv = makeAcc(uvArr, 34962, 5126, 'VEC2');
  const accJnt = makeAcc(jntArr, 34962, 5121, 'VEC4');
  const accWgt = makeAcc(wgtArr, 34962, 5126, 'VEC4');
  const accIdx = makeAcc(idxArr, 34963, 5123, 'SCALAR');

  gltfMeshes.push({
    name: mb.name,
    primitives: [
      {
        attributes: {
          POSITION: accPos,
          NORMAL: accNorm,
          TEXCOORD_0: accUv,
          JOINTS_0: accJnt,
          WEIGHTS_0: accWgt,
        },
        indices: accIdx,
        material: mb.materialIndex,
      },
    ],
  });
}

// Update Xbot nodes cleanly: replace Beta_Joints (node 67) & Beta_Surface (node 68) with our 5 skinned meshes under Armature (node 69)
const nodes = xbotGltf.nodes.slice(0, 67).map((n) => ({ ...n }));
const meshNodeIndices = [];
for (let mi = 0; mi < gltfMeshes.length; mi++) {
  const ni = nodes.length;
  nodes.push({
    name: builtMeshes[mi].name,
    mesh: mi,
    skin: 0,
  });
  meshNodeIndices.push(ni);
}
const armatureIdx = nodes.length;
nodes.push({
  name: 'Armature',
  scale: [0.01, 0.01, 0.01],
  children: [...meshNodeIndices, 66], // 66 = mixamorig:Hips
});

const finalBin = Buffer.concat(chunks);
const padBinLen = (4 - (finalBin.length % 4)) % 4;
const paddedBin = padBinLen > 0 ? Buffer.concat([finalBin, Buffer.alloc(padBinLen)]) : finalBin;

const finalGltf = {
  asset: {
    version: '2.0',
    generator: 'MAYDAN MIDAN 3D Character Builder v1.0',
  },
  scene: 0,
  scenes: [{ name: 'MIDAN_Scene', nodes: [armatureIdx] }],
  nodes,
  skins: xbotGltf.skins,
  meshes: gltfMeshes,
  materials,
  textures,
  images,
  samplers,
  animations: xbotGltf.animations,
  accessors,
  bufferViews,
  buffers: [{ byteLength: paddedBin.length }],
};

const jsonStr = JSON.stringify(finalGltf);
const jsonBufRaw = Buffer.from(jsonStr, 'utf8');
const jsonPad = (4 - (jsonBufRaw.length % 4)) % 4;
const jsonBuf = jsonPad > 0 ? Buffer.concat([jsonBufRaw, Buffer.from(' '.repeat(jsonPad))]) : jsonBufRaw;

const totalLength = 12 + 8 + jsonBuf.length + 8 + paddedBin.length;
const header = Buffer.alloc(12);
header.writeUInt32LE(0x46546c67, 0); // "glTF"
header.writeUInt32LE(2, 4);
header.writeUInt32LE(totalLength, 8);

const jsonHeader = Buffer.alloc(8);
jsonHeader.writeUInt32LE(jsonBuf.length, 0);
jsonHeader.writeUInt32LE(0x4e4f534a, 4); // "JSON"

const binHeader = Buffer.alloc(8);
binHeader.writeUInt32LE(paddedBin.length, 0);
binHeader.writeUInt32LE(0x004e4942, 4); // "BIN\0"

const outGlb = Buffer.concat([header, jsonHeader, jsonBuf, binHeader, paddedBin]);
fs.writeFileSync(OUT_GLB_PATH, outGlb);

// ============================================================================
// 8. Validate Generated GLB Integrity
// ============================================================================
let totalVerts = 0, totalTris = 0;
let gMinY = Infinity, gMaxY = -Infinity;
for (const mb of builtMeshes) {
  const vCount = mb.positions.length / 3;
  totalVerts += vCount;
  totalTris += mb.indices.length / 3;
  for (let i = 0; i < vCount; i++) {
    const y = mb.positions[i * 3 + 1];
    if (y < gMinY) gMinY = y;
    if (y > gMaxY) gMaxY = y;
    const wSum = mb.weights[i * 4] + mb.weights[i * 4 + 1] + mb.weights[i * 4 + 2] + mb.weights[i * 4 + 3];
    if (Math.abs(wSum - 1.0) > 1e-4) {
      throw new Error(`Unnormalized weight on ${mb.name} v${i}: ${wSum}`);
    }
  }
}

console.log(JSON.stringify({
  output: OUT_GLB_PATH,
  sizeKB: +(outGlb.length / 1024).toFixed(1),
  meshes: builtMeshes.map((m) => ({ name: m.name, verts: m.positions.length / 3, tris: m.indices.length / 3 })),
  totalVerts,
  totalTris,
  bones: skin.joints.length,
  minY: +gMinY.toFixed(4),
  maxY: +gMaxY.toFixed(4),
  heightM: +(gMaxY - gMinY).toFixed(4),
}, null, 2));
