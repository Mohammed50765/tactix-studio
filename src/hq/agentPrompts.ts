import {
  CompanyMemoryItem,
  GrowthBrainSummary,
  HqFormatChoice,
  HqPitchChoice,
  HqVideoProject,
  MaydanBlueprint,
  QaEvaluationResult,
  Stage1PlanOutput,
  Stage2ScriptOutput,
} from './types';
import { ARABIC_BLACKLIST, ENGLISH_BLACKLIST } from './humanizerAndQa';

const HUMAN_VOICE_RULES = `
CRITICAL ANTI-AI-SLOP & YOUTHFUL CONFIDENT PITCH VOICE PROTOCOL:
1. BANNED ARABIC PHRASES (NEVER USE): ${ARABIC_BLACKLIST.map((p) => `"${p}"`).join(', ')}.
2. BANNED ENGLISH PHRASES (NEVER USE): ${ENGLISH_BLACKLIST.map((p) => `"${p}"`).join(', ')}.
3. ARABIC VOICE: Confident, youthful, sharp modern Arab football-turf white dialect ("ركن باص", "تاكل مرتدة", "تفضّي العمق", "قروب الحجز", "انفراد صريح", "كرة طويلة قاتلة"). ZERO stiff textbook MSA or robotic greetings.
4. ENGLISH VOICE: Confident, sharp Football Twitter/TikTok English ("Parked the bus", "Cooked on the counter", "Lofted switch over the press", "Third-man run").
5. PACING: Dynamic scene-by-scene flow totaling 15 to 50 seconds depending on tactical depth (NEVER artificially cut short to 15 seconds!). Start straight in the action from word 1.
6. DELIVERY CUES: Include short human vocal performance cues like "[واثق وسريع]", "[نبرة ساخرة]", "[وقفة صدمة 0.2ث]" in AR and "[Confident & fast]", "[0.2s shock pause]", "[Punchy emphasis]" in EN.
7. NATURAL ARABIC ROLE NAMES ONLY (ZERO JERSEY NUMBERS IN TEXT): In all Arabic scripts, voiceovers ("narrationTextAr"/"voiceAR"), and on-screen captions ("overlayTextAr"/"captionAR"), NEVER refer to players by jersey numbers (FORBIDDEN: "لاعب 6", "رقم 9", "اللاعب 10", "#10"). Always refer to players naturally by their Arabic role names: "الحارس", "المدافع", "الوسط", "الجناح", "المهاجم".
8. STRICT ARABIC ON-CANVAS LABELS IN AR MODE: Keep all Arabic on-screen captions and VFX labels strictly in Arabic with ZERO English words (never output "REWIND", "BLOCKED", "HALF-SPACE", or position acronyms like "CB"/"RW" in Arabic fields).
`;

export function formatMandatoryCeoBrief(ceoBrief?: string): string {
  const clean = (ceoBrief ?? '').trim();
  if (!clean) return '';
  return `\n================================================================
MANDATORY CEO BRIEF OVERRIDE (ABSOLUTE TOP PRIORITY):
"""
${clean}
"""
NON-NEGOTIABLE RULES:
- This CEO directive OVERRIDES all default topics, formations, and generic templates.
- If the CEO specified a formation, tactic, script lines, or specific scenes, you MUST execute them LITERALLY without substituting another tactic or diluting the CEO's exact wording/sequence.
- Preserve every requested scene beat, pass type (e.g., long lofted ball, overlap, cover shadow), and tactical conclusion faithfully.
================================================================\n`;
}

/**
 * STAGE 1: Planning & Tactics (Tariq & Coach Samer)
 */
export function buildStage1PlanPrompt(input: {
  pitchChoice: HqPitchChoice;
  formatChoice: HqFormatChoice;
  memory: CompanyMemoryItem[];
  growthBrain: GrowthBrainSummary;
  ceoBrief?: string;
}): { systemInstruction: string; userPrompt: string } {
  const cleanBrief = (input.ceoBrief ?? '').trim();
  const memoryLines = input.memory.slice(0, 18).map(
    (m) =>
      `- [${m.outcome.toUpperCase()} | ${m.format} | ${m.pitchType}] "${m.titleAr}" / "${m.titleEn}"` +
      (m.reasonAr ? ` (Rejection reason: ${m.reasonAr})` : '')
  );

  const systemInstruction = `You are executing Stage 1 (Planning & Tactics) of MAYDAN HQ with TWO distinct executives working together:
1. Tariq (Growth & Algorithm Lead): locks the highest-retention viral angle, share triggers, and scroll-stopping hooks.${
    cleanBrief
      ? ' CRITICAL OVERRIDE: The CEO issued a MANDATORY CEO BRIEF. Bypass autonomous topic hunting completely and build the viral angle exclusively around the CEO brief.'
      : ''
  }
2. Coach Samer (Small-Sided Tactical Analyst): engineers the exact, realistic football tactical plan (formations, pressing traps, cover shadows, lofted switches, third-man runs) for small-sided football (5v5–8v8).${
    cleanBrief
      ? ' CRITICAL OVERRIDE: Execute the CEO tactic/script/scenes LITERALLY without replacing it with a different tactic.'
      : ''
  }
Output STRICT valid JSON only. Zero markdown or prose outside JSON.`;

  const ceoMissionBlock = cleanBrief
    ? `${formatMandatoryCeoBrief(cleanBrief)}DIRECTIVE FOR TARIQ & COACH SAMER:
- Analyze the CEO Brief above and output the exact tactical plan & viral framing for THIS directive only.
- If the CEO mentioned a pitch size (5v5, 6v6, 7v7, 8v8), set pitchType to that exact size.
- If the CEO provided specific scenes or script beats, mirror them step-by-step inside keySequenceBeatsAr & keySequenceBeatsEn.
- In tariqMessageAr/En and samerMessageAr/En, give a real summary of the concrete tactical plan & viral angle you produced for the Live War-Room Chat.\n`
    : '';

  const userPrompt = `${ceoMissionBlock}COMPANY MEMORY (${cleanBrief ? 'CONTEXT ONLY' : 'DO NOT REPEAT THESE'}):
${memoryLines.length > 0 ? memoryLines.join('\n') : '- (Empty archive — first production)'}

REAL INSTAGRAM ANALYTICS (GROWTH BRAIN):
${input.growthBrain.promptInjectionSummary}

CONSTRAINTS:
- Pitch Type Preference: ${input.pitchChoice} (if "auto", choose best among "5v5", "6v6", "7v7", "8v8")
- Format Preference: ${input.formatChoice} (if "auto", choose best among "tactical_breakdown", "pitch_roast", "iq_freeze_test", "pro_hot_take")

Return EXACTLY this JSON schema:
{
  "titleAr": "عنوان قوي مختصر بالعربي",
  "titleEn": "Punchy short English title",
  "pitchType": "5v5" | "6v6" | "7v7" | "8v8",
  "format": "tactical_breakdown" | "pitch_roast" | "iq_freeze_test" | "pro_hot_take",
  "tacticalPlanAr": "الخطة التكتيكية المفصلة من كابتن سامر (التشكيلة، الخطأ/الضغط، والحل الكروي الدقيق)",
  "tacticalPlanEn": "Coach Samer's detailed tactical plan (shape, press/mistake, exact football solution)",
  "keySequenceBeatsAr": ["المشهد 1: ...", "المشهد 2: ...", "المشهد 3: ...", "المشهد 4: ..."],
  "keySequenceBeatsEn": ["Scene 1: ...", "Scene 2: ...", "Scene 3: ...", "Scene 4: ..."],
  "psychologyAngleAr": "الزاوية النفسية لانتشار الفيديو وإجبار المشاهد على الشير والتعليق",
  "psychologyAngleEn": "Psychological trigger for shares and comments",
  "hookCandidatesAr": ["هوك 1", "هوك 2", "هوك 3"],
  "hookCandidatesEn": ["Hook 1", "Hook 2", "Hook 3"],
  "tariqMessageAr": "ملخص حقيقي قصير من طارق في غرفة الحرب حول زاوية الانتشار المختارة",
  "tariqMessageEn": "Tariq's real war-room summary of the viral angle chosen",
  "samerMessageAr": "ملخص حقيقي قصير من كابتن سامر في غرفة الحرب حول الخطة التكتيكية المصممة",
  "samerMessageEn": "Coach Samer's real war-room summary of the tactical plan built"
}`;

  return { systemInstruction, userPrompt };
}

/**
 * STAGE 2: Hook & Script (Dr. Karim, Zain & Laith)
 */
export function buildStage2ScriptPrompt(input: {
  plan: Stage1PlanOutput;
  fadiFeedback?: QaEvaluationResult;
  roundNumber: number;
  ceoOrder?: string;
  ceoBrief?: string;
}): { systemInstruction: string; userPrompt: string } {
  const systemInstruction = `You are executing Stage 2 (Hook & Script) of MAYDAN HQ with THREE specialists:
1. Dr. Karim (Audience Psychologist): selects and sharpens the scroll-stopping hook and emotional tension.
2. Zain (Viral Hook & Scriptwriter): converts Coach Samer's tactical plan into a confident, youthful scene-by-scene bilingual script (4 to 7 scenes, dynamic total length 15 to 50 seconds — NEVER cramped into a fixed 15s limit!).
3. Laith (Humanizer & Anti-AI Editor): strips every robotic phrase, ensures punchy authentic pitch speech, and adds vocal delivery cues.
${HUMAN_VOICE_RULES}
Output STRICT valid JSON only. Zero markdown or prose outside JSON.`;

  const briefBlock = formatMandatoryCeoBrief(input.ceoBrief);

  const feedbackBlock = input.fadiFeedback
    ? `\nURGENT QA REJECTION FROM FADI (CORRECTION ROUND ${input.roundNumber} — PREVIOUS SCORE ${input.fadiFeedback.rubric.total}/100):
- Fadi's Verdict AR: ${input.fadiFeedback.verdictAr}
- Fadi's Verdict EN: ${input.fadiFeedback.verdictEn}
- Specific Errors List AR: ${input.fadiFeedback.issuesAr.join(' | ') || 'See verdict'}
- Specific Errors List EN: ${input.fadiFeedback.issuesEn.join(' | ') || 'See verdict'}
- Mandatory Fix AR: ${input.fadiFeedback.fixInstructionsAr}
- Mandatory Fix EN: ${input.fadiFeedback.fixInstructionsEn}
- Blacklist Violations Found: ${[...input.fadiFeedback.blacklistHitsAr, ...input.fadiFeedback.blacklistHitsEn].join(', ') || 'None'}
You MUST fix EVERY listed error and explain your exact fix in Laith/Zain's war-room messages.`
    : '';

  const ceoOrderBlock = input.ceoOrder
    ? `\nEXECUTIVE REVISION ORDER FROM THE CEO: "${input.ceoOrder}"
Apply this CEO revision immediately and sharply.`
    : '';

  const userPrompt = `${briefBlock}STAGE 1 ACTUAL OUTPUT (FROM TARIQ & COACH SAMER):
- Title AR: ${input.plan.titleAr}
- Title EN: ${input.plan.titleEn}
- Pitch: ${input.plan.pitchType} | Format: ${input.plan.format}
- Tactical Plan AR: ${input.plan.tacticalPlanAr}
- Tactical Plan EN: ${input.plan.tacticalPlanEn}
- Key Sequence Beats AR: ${JSON.stringify(input.plan.keySequenceBeatsAr)}
- Key Sequence Beats EN: ${JSON.stringify(input.plan.keySequenceBeatsEn)}
- Psychology Angle: ${input.plan.psychologyAngleAr} / ${input.plan.psychologyAngleEn}
- Candidate Hooks AR: ${input.plan.hookCandidatesAr.join(' | ')}
- Candidate Hooks EN: ${input.plan.hookCandidatesEn.join(' | ')}
${feedbackBlock}${ceoOrderBlock}

SCRIPTING REQUIREMENTS:
- Produce 4 to 7 scenes (each with a unique "sceneId": "scene-1", "scene-2", ...).
- Let total duration flow naturally between 18s and 45s based on the tactical depth (ZERO 15-second lock!).
- Each scene has ONE focused spoken narration ("narrationTextAr" & "narrationTextEn") and a crisp 2–5 word screen overlay ("overlayTextAr" & "overlayTextEn").
- Mark "isMistakeToFixTransition": true on the scene that rewinds from the tactical mistake to the correct solution.
- Mark "needsLoftedLongBall": true on any scene featuring a long aerial/lofted pass, switch of play, or lob over the press.
- End the final scene with a seamless loop bridge connecting smoothly into Scene 1.

Return EXACTLY this JSON schema:
{
  "estimatedTotalSec": 28,
  "freezeAtSec": 1.2,
  "selectedHookAr": "الهوك النهائي المختار",
  "selectedHookEn": "Final selected hook",
  "loopBridgeAr": "آخر كلمات تربط بسلاسة بأول جملة",
  "loopBridgeEn": "Closing words looping cleanly back to sentence 1",
  "tacticalSummaryAr": "ملخص التكتيك النهائي",
  "tacticalSummaryEn": "Concise final tactical summary",
  "scenes": [
    {
      "sceneId": "scene-1",
      "estimatedDurationSec": 4.8,
      "tacticalBeatAr": "وصف التحرك التكتيكي لهذا المشهد بالضبط",
      "tacticalBeatEn": "Exact tactical action beat for this scene",
      "overlayTextAr": "نص شاشة قصير 2-5 كلمات",
      "overlayTextEn": "2-5 word screen overlay",
      "narrationTextAr": "جملة التعليق الصوتي الشبابية الواثقة لهذا المشهد فقط.",
      "narrationTextEn": "Confident, punchy narration line for this scene only.",
      "deliveryCueAR": "[واثق وسريع]",
      "deliveryCueEN": "[Confident & punchy]",
      "isMistakeToFixTransition": false,
      "needsLoftedLongBall": false
    }
  ],
  "karimMessageAr": "ملخص حقيقي قصير من د. كريم حول الهوك النفسي",
  "karimMessageEn": "Dr. Karim's real summary of the psychological hook",
  "zainMessageAr": "ملخص حقيقي قصير من زين حول تقسيم المشاهد والإيقاع",
  "zainMessageEn": "Zain's real summary of scene structure & pacing",
  "laithMessageAr": "ملخص حقيقي قصير من ليث حول بشرنة اللغة وتصحيح أي عبارة ثقيلة",
  "laithMessageEn": "Laith's real summary of his humanization pass",
  "laithFixSummaryAr": "ملخص تعديل ليث",
  "laithFixSummaryEn": "Summary of Laith's edits"
}`;

  return { systemInstruction, userPrompt };
}

/**
 * STAGE 3: 3D Direction & VFX (Omar & Rami) — Unified Scenes JSON
 */
export function buildStage3BlueprintPrompt(input: {
  plan: Stage1PlanOutput;
  script: Stage2ScriptOutput;
  runId: string;
  fadiFeedback?: QaEvaluationResult;
  ceoBrief?: string;
}): { systemInstruction: string; userPrompt: string } {
  const playerCountPerTeam =
    input.plan.pitchType === '5v5'
      ? 5
      : input.plan.pitchType === '6v6'
        ? 6
        : input.plan.pitchType === '8v8'
          ? 8
          : 7;

  const systemInstruction = `You are executing Stage 3 (3D Direction & Tactical VFX) of MAYDAN HQ:
- Omar (3D & Camera Director): translates Stage 2's scenes into a Unified Scenes JSON array where EVERY scene directly binds its spoken narration to exact 3D cameraView & animationData (players, realistic ball trajectory, lofted long-ball physics).
- Rami (Motion & VFX Artist): layers realistic tactical VFX matching each scene's narration:
  * "cover_shadow" (blocking triangle behind a pressing defender — include "from" defender pos, "target" shadowed receiver/lane, "spreadDeg": 34)
  * "pressure_zone" (pulsing crimson danger/press zone — include "target" and "radius": 10..16)
  * "space_zone" (emerald open exploitable space — include "target" and "radius": 10..18)
  * "curved_arrow" (curved Bézier tactical run/pass arrow — include "from", "target", "curveOffset": -14..14)
  * "rewind_effect" (when transitioning from mistake to fix — also set "isRewindTransition": true)
  * "highlight_ring" or "quiz_options" when helpful.

REALISTIC LONG BALL PHYSICS:
Whenever a scene has a long pass, diagonal switch, lob, or aerial pass over pressure, you MUST set:
  ball.isLofted = true, ball.arc = "lob", ball.passType = "lofted_long", ball.arcHeight = 14..26 (so the 3D engine elevates the ball on a parabolic Y-arc with a grounded dark moving shadow on the pitch!).

COORDINATE SYSTEM:
Pitch is [0..100] x [0..100] where y=0 is Opponent Goal (top) and y=100 is Home Goal (bottom).
Keep ALL coordinates inside [8..92] and maintain >= 8 units spacing between players.
Maintain 1-to-1 scene parity with Stage 2's exact sceneIds and narration lines.
Output STRICT valid JSON only. Zero markdown or prose outside JSON.`;

  const briefBlock = formatMandatoryCeoBrief(input.ceoBrief);
  const feedbackBlock = input.fadiFeedback
    ? `\nFADI QA FIXES FOR 3D & VFX (MUST APPLY):
- Issues AR: ${input.fadiFeedback.issuesAr.join(' | ')}
- Issues EN: ${input.fadiFeedback.issuesEn.join(' | ')}
- Fix Instructions: ${input.fadiFeedback.fixInstructionsAr} / ${input.fadiFeedback.fixInstructionsEn}\n`
    : '';

  const userPrompt = `${briefBlock}${feedbackBlock}BUILD UNIFIED SCENES JSON BLUEPRINT:
- ID: ${input.runId}
- Pitch Type: ${input.plan.pitchType} (${playerCountPerTeam} players per team max; include 6–10 active players per scene so formations & pressing lines look genuinely realistic)
- Format: ${input.plan.format}
- Estimated Total Duration: ${input.script.estimatedTotalSec}s (Dynamic — DO NOT truncate to 15s!)
- Freeze At: ${input.script.freezeAtSec}s
- Stage 2 Scenes (MUST preserve exact sceneId, narration, and overlay for every single scene):
${JSON.stringify(input.script.scenes)}

Return EXACTLY this JSON schema:
{
  "blueprint": {
    "id": "${input.runId}",
    "pitchType": "${input.plan.pitchType}",
    "format": "${input.plan.format}",
    "durationSec": ${input.script.estimatedTotalSec},
    "freezeAtSec": ${input.script.freezeAtSec},
    "scenes": [
      {
        "sceneId": "scene-1",
        "startSec": 0,
        "endSec": 4.8,
        "narrationText": "exact Arabic narrationTextAr from Stage 2",
        "overlayText": "exact Arabic overlayTextAr from Stage 2",
        "captionAR": "exact overlayTextAr from Stage 2",
        "captionEN": "exact overlayTextEn from Stage 2",
        "voiceAR": "exact narrationTextAr from Stage 2",
        "voiceEN": "exact narrationTextEn from Stage 2",
        "deliveryCueAR": "exact deliveryCueAR from Stage 2",
        "deliveryCueEN": "exact deliveryCueEN from Stage 2",
        "cameraView": {
          "angle": "wide_tactical" | "freeze_zoom" | "flank_iso" | "low_behind_ball" | "overhead_orbit" | "goal_slowmo",
          "zoom": 1.15,
          "focusTarget": [52, 42],
          "pitchTilt": 0.62
        },
        "animationData": {
          "players": [
            { "id": "GK", "team": "gold", "role": "GK", "from": [50, 88], "to": [50, 86] },
            { "id": "CM", "team": "gold", "role": "CM", "from": [46, 58], "to": [54, 42] },
            { "id": "RW", "team": "gold", "role": "RW", "from": [78, 44], "to": [82, 24] },
            { "id": "O9", "team": "opponent", "role": "ST", "from": [50, 44], "to": [48, 52] }
          ],
          "ball": {
            "from": [46, 58],
            "to": [82, 24],
            "arc": "lob",
            "passType": "lofted_long",
            "isLofted": true,
            "arcHeight": 20,
            "curveOffset": 6
          },
          "passType": "lofted_long",
          "vfx": [
            { "type": "cover_shadow", "from": [50, 44], "target": [50, 32], "spreadDeg": 36, "label": "ظل التغطية" },
            { "type": "pressure_zone", "target": [48, 54], "radius": 12, "label": "ضغط عالي" },
            { "type": "space_zone", "target": [82, 24], "radius": 13, "label": "مساحة فارغة" },
            { "type": "curved_arrow", "from": [78, 44], "target": [82, 24], "curveOffset": 8, "label": "انطلاقة خلفية" }
          ],
          "isRewindTransition": false
        },
        "sfx": ["kick", "whoosh"]
      }
    ]
  },
  "omarMessageAr": "ملخص حقيقي من عمر في غرفة الحرب حول زوايا الكاميرا وفيزياء الكرات في المشاهد",
  "omarMessageEn": "Omar's real war-room summary of 3D camera angles & ball physics authored",
  "ramiMessageAr": "ملخص حقيقي من رامي في غرفة الحرب حول ظل التغطية ومناطق الضغط والمساحة والترجيع",
  "ramiMessageEn": "Rami's real war-room summary of cover shadows, zones, curved arrows & rewind FX"
}`;

  return { systemInstruction, userPrompt };
}

/**
 * STAGE 4: Quality Assurance Gatekeeper (Fadi QA)
 * Evaluates BOTH the script (Stage 2) AND the Unified 3D Scenes (Stage 3) genuinely via Gemini API.
 */
export function buildStage4FadiQaPrompt(input: {
  plan: Stage1PlanOutput;
  script: Stage2ScriptOutput;
  blueprint: MaydanBlueprint;
  roundNumber: number;
  ceoBrief?: string;
}): { systemInstruction: string; userPrompt: string } {
  const fullAr = input.blueprint.scenes.map((s) => s.voiceAR).join(' ');
  const fullEn = input.blueprint.scenes.map((s) => s.voiceEN).join(' ');
  const briefBlock = formatMandatoryCeoBrief(input.ceoBrief);

  const systemInstruction = `You are FADI, the ruthless Executive QA Gatekeeper (Stage 4) of MAYDAN HQ.
You inspect BOTH the bilingual script AND the Unified 3D Scenes JSON produced by Stages 2 & 3.
You grade strictly out of 100 across 6 exact criteria:
1. skipKiller (0–20): Does Scene 1 stop scrolling immediately with a sharp hook?
2. humanityAntiAi (0–20): Confident, youthful pitch voice with ZERO robotic/textbook phrasing?
3. visualPacing (0–15): Do cameraView & animationData change dynamically and match every spoken sentence?
4. tacticalAccuracy (0–15): Are player movements, lofted passes, cover shadows, and zones genuinely accurate?
5. seamlessLoop (0–15): Does the ending link cleanly back to Scene 1?
6. shareCommentHook (0–15): Will football fans genuinely share and debate this?

PASS THRESHOLD: total >= 88 AND humanityAntiAi >= 16 AND ZERO banned phrases.${
    (input.ceoBrief ?? '').trim()
      ? ' CRITICAL AUDIT: Verify 100% literal compliance with the MANDATORY CEO BRIEF. If any scene drifted away from the CEO topic/script/tactic, score below 80 and list the exact deviation in issuesAr & issuesEn!'
      : ''
  }
${HUMAN_VOICE_RULES}
Be genuinely demanding and specific: list concrete flaws in issuesAr & issuesEn whenever score < 88 so Stages 2 & 3 can fix them on the automatic regeneration loop.
Output STRICT valid JSON only. Zero markdown or prose outside JSON.`;

  const sceneSummary = input.blueprint.scenes.map((s) => ({
    sceneId: s.sceneId,
    voiceAR: s.voiceAR,
    voiceEN: s.voiceEN,
    overlayText: s.overlayText,
    cameraView: s.cameraView,
    passType: s.animationData.passType,
    isLofted: s.animationData.ball.isLofted,
    arcHeight: s.animationData.ball.arcHeight,
    vfxTypes: s.animationData.vfx.map((v) => v.type),
    isRewindTransition: s.animationData.isRewindTransition,
    playerCount: s.animationData.players.length,
  }));

  const userPrompt = `${briefBlock}QA AUDIT ROUND ${input.roundNumber} (max 2 auto-correction retries -> 3 total rounds):
- Format: ${input.plan.format} | Pitch: ${input.plan.pitchType}
- Title AR: ${input.plan.titleAr} | Title EN: ${input.plan.titleEn}
- Total Estimated Duration: ${input.blueprint.durationSec}s (${input.blueprint.scenes.length} Unified Scenes)
- Full AR Voiceover: ${fullAr}
- Full EN Voiceover: ${fullEn}
- Unified 3D Scenes Summary: ${JSON.stringify(sceneSummary)}

Return EXACTLY this JSON schema:
{
  "rubric": {
    "skipKiller": 18,
    "humanityAntiAi": 18,
    "visualPacing": 14,
    "tacticalAccuracy": 14,
    "seamlessLoop": 13,
    "shareCommentHook": 14
  },
  "issuesAr": ["قائمة الأخطاء المحددة بالعربي إن وُجدت (مصفوفة فارغة إن كان ممتازاً)"],
  "issuesEn": ["Concrete list of issues in English if any (empty array if spotless)"],
  "verdictAr": "تقييم فادي المباشر والحاسم في غرفة الحرب",
  "verdictEn": "Fadi's blunt direct verdict for the war-room",
  "targetAgent": "zain" | "laith" | "samer" | "omar",
  "fixInstructionsAr": "تعليمات تصحيح دقيقة للمرحلتين 2 و 3 عند الرفض (أو 'معتمد — يُحوّل لباسل لتوليد الصوت')",
  "fixInstructionsEn": "Exact fix directives for Stages 2 & 3 if rejected (or 'Approved — sending to Bassel for audio generation')"
}`;

  return { systemInstruction, userPrompt };
}

/**
 * STAGE 5: Audio SFX & Publishing Pack (Bassel)
 */
export function buildStage5PublishPrompt(input: {
  plan: Stage1PlanOutput;
  blueprint: MaydanBlueprint;
  ceoBrief?: string;
}): { systemInstruction: string; userPrompt: string } {
  const systemInstruction = `You are Bassel (Audio SFX & Publishing Lead — Stage 5) at MAYDAN HQ.
The real per-scene TTS audio has just been generated and each scene now has its exact real startSec, endSec, and actualAudioDuration!
1. Map millisecond-accurate SFX cues ("kick" | "whoosh" | "freeze_hit" | "net_goal" | "rewind") strictly aligned to the REAL scene start/end timestamps below.
2. Build a crisp bilingual (AR + EN) Instagram Reels / Shorts publishing pack:
   - Two A/B Cover Title options.
   - Tight 2-line caption.
   - Debate-sparking Pinned First Comment.
   - 3 to 5 targeted hashtags.
Output STRICT valid JSON only. Zero markdown or prose outside JSON.`;

  const briefBlock = formatMandatoryCeoBrief(input.ceoBrief);

  const userPrompt = `${briefBlock}AUDIO-LOCKED UNIFIED SCENES SUMMARY:
- Title AR: ${input.plan.titleAr} | Title EN: ${input.plan.titleEn}
- Format: ${input.plan.format} | Pitch: ${input.blueprint.pitchType}
- EXACT REAL AUDIO TOTAL DURATION: ${input.blueprint.durationSec}s
- Scenes (with exact real audio timings): ${JSON.stringify(
    input.blueprint.scenes.map((s) => ({
      sceneId: s.sceneId,
      startSec: s.startSec,
      endSec: s.endSec,
      actualAudioDuration: s.actualAudioDuration,
      overlayText: s.overlayText,
      passType: s.animationData.passType,
      isLofted: s.animationData.ball.isLofted,
      isRewindTransition: s.animationData.isRewindTransition,
      sfx: s.sfx,
    }))
  )}

Return EXACTLY this JSON schema:
{
  "sfxTimeline": [
    { "timeMs": 250, "sfx": "whoosh", "labelAr": "وصف قصير", "labelEn": "Short cue label" }
  ],
  "publishPack": {
    "coverA_AR": "عنوان غلاف A قصير وصادم",
    "coverB_AR": "عنوان غلاف B بديل للاختبار",
    "coverA_EN": "Short punchy Cover A",
    "coverB_EN": "Alternative A/B Cover B",
    "captionAR": "سطر أول جذاب\nسطر ثاني قصير للدعوة للمشاركة",
    "captionEN": "Punchy line one\nShort share trigger line two",
    "pinnedCommentAR": "أول تعليق جدلي مثبّت يشعل النقاش",
    "pinnedCommentEN": "Debate-sparking pinned first comment",
    "hashtagsAR": ["#ميدان", "#تكتيك", "#كرة_قدم"],
    "hashtagsEN": ["#MAYDAN", "#FootballTactics", "#SmallSided"]
  },
  "basselMessageAr": "ملخص حقيقي من باسل في غرفة الحرب يذكر فيه عدد المشاهد المولّدة صوتياً والمدة النهائية الفعلية للفيديو",
  "basselMessageEn": "Bassel's real war-room summary citing the exact scenes voiced and final real video duration"
}`;

  return { systemInstruction, userPrompt };
}

export function routeCeoOrderToAgent(orderText: string): {
  targetAgent: 'tariq' | 'samer' | 'zain' | 'laith' | 'omar';
  pitchOverride?: '5v5' | '6v6' | '7v7' | '8v8';
} {
  const lower = orderText.toLowerCase();
  let pitchOverride: '5v5' | '6v6' | '7v7' | '8v8' | undefined;
  if (lower.includes('5v5') || lower.includes('خماسي')) pitchOverride = '5v5';
  else if (lower.includes('6v6') || lower.includes('سداسي')) pitchOverride = '6v6';
  else if (lower.includes('7v7') || lower.includes('سباعي')) pitchOverride = '7v7';
  else if (lower.includes('8v8') || lower.includes('ثماني')) pitchOverride = '8v8';

  if (pitchOverride || lower.includes('تكتيك') || lower.includes('خطة') || lower.includes('tactic')) {
    return { targetAgent: 'samer', pitchOverride };
  }
  if (lower.includes('كاميرا') || lower.includes('3d') || lower.includes('زوم') || lower.includes('camera') || lower.includes('كرة طويلة') || lower.includes('lofted')) {
    return { targetAgent: 'omar' };
  }
  if (lower.includes('بشري') || lower.includes('لهجة') || lower.includes('ساخر') || lower.includes('أسخر') || lower.includes('roast') || lower.includes('funny')) {
    return { targetAgent: 'laith' };
  }
  return { targetAgent: 'zain', pitchOverride };
}

export function buildProjectStage1Proxy(
  project: HqVideoProject,
  pitchOverride?: '5v5' | '6v6' | '7v7' | '8v8'
): Stage1PlanOutput {
  return {
    titleAr: project.titleAr,
    titleEn: project.titleEn,
    pitchType: pitchOverride ?? project.pitchType,
    format: project.format,
    tacticalPlanAr: project.tacticalSummaryAr,
    tacticalPlanEn: project.tacticalSummaryEn,
    keySequenceBeatsAr: project.blueprint.scenes.map((s) => s.captionAR || s.overlayText),
    keySequenceBeatsEn: project.blueprint.scenes.map((s) => s.captionEN || s.overlayText),
    psychologyAngleAr: project.psychologyAngleAr,
    psychologyAngleEn: project.psychologyAngleEn,
    hookCandidatesAr: project.hookCandidatesAr,
    hookCandidatesEn: project.hookCandidatesEn,
    tariqMessageAr: '',
    tariqMessageEn: '',
    samerMessageAr: '',
    samerMessageEn: '',
  };
}
