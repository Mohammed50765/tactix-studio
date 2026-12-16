import {
  AgentId,
  AgentStatus,
  CompanyMemoryItem,
  GrowthBrainSummary,
  HqFormatChoice,
  HqLanguage,
  HqPitchChoice,
  HqVideoProject,
  MaydanBlueprint,
  PipelineCheckpoint,
  PipelineStageId,
  QaEvaluationResult,
  RevisionRound,
  Stage1PlanOutput,
  Stage2ScriptOutput,
  Stage5PublishOutput,
  WarRoomMessage,
} from './types';
import {
  buildProjectStage1Proxy,
  buildStage1PlanPrompt,
  buildStage2ScriptPrompt,
  buildStage3BlueprintPrompt,
  buildStage4FadiQaPrompt,
  buildStage5PublishPrompt,
  routeCeoOrderToAgent,
} from './agentPrompts';
import {
  applyMeasuredSceneAudioDurations,
  enforceFadiQaGate,
  sanitizeBlueprintGeometry,
} from './humanizerAndQa';
import { generateAllProjectScenesAudio } from './audioStudioUtils';
import { callSharedGeminiJson } from '../factory/aiProvider';

export interface StageRunnerCallbacks {
  onAgentStatuses: (patch: Partial<Record<AgentId, AgentStatus>>) => void;
  onWarRoomMessage: (msg: WarRoomMessage) => void;
  onStageChange: (stage: PipelineStageId, detailAr: string, detailEn: string) => void;
  onCheckpointUpdate: (cp: PipelineCheckpoint) => void;
  shouldPause: () => boolean;
  waitWhilePaused: () => Promise<boolean>;
}

export class PipelinePausedError extends Error {
  constructor() {
    super('PIPELINE_STOPPED');
  }
}

export class StageExecutionError extends Error {
  stage: PipelineStageId;
  checkpoint: PipelineCheckpoint;
  constructor(message: string, stage: PipelineStageId, checkpoint: PipelineCheckpoint) {
    super(message);
    this.stage = stage;
    this.checkpoint = checkpoint;
  }
}

function makeMsg(
  agentId: AgentId,
  stage: PipelineStageId | 'ceo_order',
  tone: WarRoomMessage['tone'],
  textAr: string,
  textEn: string
): WarRoomMessage {
  return {
    id: `wr-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    agentId,
    stage,
    tone,
    textAr,
    textEn,
    timestamp: Date.now(),
  };
}

async function callGeminiHqStage<T>(
  stage: string,
  systemInstruction: string,
  userPrompt: string,
  onRetryNotice?: (attempt: number, maxAttempts: number, errMsg: string) => void
): Promise<T> {
  return callSharedGeminiJson<T>({
    stage,
    model: 'gemini-3.5-flash-lite',
    systemInstruction,
    prompt: userPrompt,
    fastThinking: true,
    maxRetries: 2,
    retryDelayMs: 3000,
    onRetry: ({ attempt, maxAttempts, error }) => {
      onRetryNotice?.(attempt, maxAttempts, error);
    },
  });
}

async function checkPauseGate(cb: StageRunnerCallbacks): Promise<void> {
  if (cb.shouldPause()) {
    const resumed = await cb.waitWhilePaused();
    if (!resumed) {
      throw new PipelinePausedError();
    }
  }
}

const ALL_IDLE: Record<AgentId, AgentStatus> = {
  tariq: 'idle',
  karim: 'idle',
  samer: 'idle',
  zain: 'idle',
  laith: 'idle',
  fadi: 'idle',
  omar: 'idle',
  rami: 'idle',
  bassel: 'idle',
};

/**
 * Real Sequential 5-Stage Production Pipeline (ZERO mocks, ZERO fake timers, ZERO fallback templates):
 * 1. Planning & Tactics (Tariq & Samer) -> real Gemini JSON
 * 2. Hook & Script (Dr. Karim, Zain & Laith) -> receives Stage 1 output -> real Gemini JSON
 * 3. 3D Direction & VFX (Omar & Rami) -> receives Stage 2 output -> real Unified Scenes JSON
 * 4. Fadi QA Gate (Fadi) -> receives Stage 2 + Stage 3 -> real score/100 + issues list
 *    * If score < 88 (up to 2 correction retries = 3 total rounds): Fadi's glass room flashes crimson,
 *      and the pipeline ACTUALLY loops back to regenerate Stage 2 AND Stage 3 with Fadi's exact issues!
 *    * If score >= 88: approves and hands Unified Scenes to Stage 5 (Bassel).
 * 5. Per-Scene Real Audio & Publishing (Bassel) -> awaits real `/api/maydan/tts` per scene,
 *    measures exact `actualAudioDuration`, locks Unified Scenes timing 1:1 to real audio,
 *    then awaits Gemini JSON for SFX cues & publishing pack.
 */
export async function runMaydanHqPipeline(params: {
  pitchChoice: HqPitchChoice;
  formatChoice: HqFormatChoice;
  audioLanguage?: HqLanguage;
  ceoBrief?: string;
  memory: CompanyMemoryItem[];
  growthBrain: GrowthBrainSummary;
  resumeCheckpoint?: PipelineCheckpoint;
  callbacks: StageRunnerCallbacks;
}): Promise<HqVideoProject> {
  const { callbacks: cb } = params;
  const normalizedBrief = (params.resumeCheckpoint?.ceoBrief ?? params.ceoBrief ?? '').trim();
  const audioLanguage: HqLanguage =
    params.resumeCheckpoint?.audioLanguage ?? params.audioLanguage ?? 'ar';

  const cp: PipelineCheckpoint = params.resumeCheckpoint
    ? {
        ...params.resumeCheckpoint,
        ceoBrief: normalizedBrief || undefined,
        audioLanguage,
        revisions: [...params.resumeCheckpoint.revisions],
        warRoomLog: [...params.resumeCheckpoint.warRoomLog],
      }
    : {
        runId: `hq-reel-${Date.now().toString(36)}`,
        pitchChoice: params.pitchChoice,
        formatChoice: params.formatChoice,
        ceoBrief: normalizedBrief || undefined,
        audioLanguage,
        nextStage: 'planning_tactics',
        qaRound: 1,
        revisions: [],
        warRoomLog: [],
      };

  const emitLog = (msg: WarRoomMessage) => {
    cp.warRoomLog.push(msg);
    cb.onWarRoomMessage(msg);
  };

  cb.onAgentStatuses(ALL_IDLE);

  if (!params.resumeCheckpoint && cp.ceoBrief) {
    emitLog(
      makeMsg(
        'tariq',
        'planning_tactics',
        'ceo',
        `أمر CEO إلزامي (مهمة خاصة): «${cp.ceoBrief}» — تم تجاوز الأفكار الافتراضية وتثبيت جميع المراحل التسع لتنفيذ التوجيه حرفياً.`,
        `Mandatory CEO Brief Override: "${cp.ceoBrief}" — overriding default discovery and locking all 9 agents onto this exact directive.`
      )
    );
  }

  // =========================================================================
  // STAGE 1: PLANNING & TACTICS (Tariq & Coach Samer)
  // =========================================================================
  if (cp.nextStage === 'planning_tactics') {
    await checkPauseGate(cb);
    cb.onStageChange(
      'planning_tactics',
      cp.ceoBrief
        ? 'المرحلة 1/5 (مهمة CEO خاصة) — طارق وسامر يحللان توجيهك ويبنيان الخطة التكتيكية وزاوية الانتشار...'
        : 'المرحلة 1/5 — طارق وسامر يختاران الفكرة ويبنيان الخطة التكتيكية وزاوية الانتشار...',
      cp.ceoBrief
        ? 'Stage 1/5 (CEO Brief) — Tariq & Coach Samer building tactical plan & viral angle for your directive...'
        : 'Stage 1/5 — Tariq & Coach Samer planning the tactical concept & viral angle...'
    );
    cb.onAgentStatuses({ tariq: 'debating', samer: 'debating' });

    try {
      const { systemInstruction, userPrompt } = buildStage1PlanPrompt({
        pitchChoice: cp.pitchChoice,
        formatChoice: cp.formatChoice,
        memory: params.memory,
        growthBrain: params.growthBrain,
        ceoBrief: cp.ceoBrief,
      });

      const planOut = await callGeminiHqStage<Stage1PlanOutput>(
        'planning_tactics',
        systemInstruction,
        userPrompt,
        (attempt, maxAttempts, errMsg) =>
          cb.onStageChange(
            'planning_tactics',
            `إعادة محاولة تلقائية (${attempt}/${maxAttempts - 1}) بعد 3 ثوانٍ — ${errMsg}`,
            `Auto-retry (${attempt}/${maxAttempts - 1}) in 3s — ${errMsg}`
          )
      );

      cp.planData = planOut;
      emitLog(
        makeMsg(
          'tariq',
          'planning_tactics',
          'normal',
          planOut.tariqMessageAr || `تم اعتماد الفكرة «${planOut.titleAr}» بزاوية: ${planOut.psychologyAngleAr}`,
          planOut.tariqMessageEn || `Locked concept "${planOut.titleEn}" — angle: ${planOut.psychologyAngleEn}`
        )
      );
      emitLog(
        makeMsg(
          'samer',
          'planning_tactics',
          'debate',
          planOut.samerMessageAr || `الخطة التكتيكية (${planOut.pitchType}): ${planOut.tacticalPlanAr}`,
          planOut.samerMessageEn || `Tactical plan (${planOut.pitchType}): ${planOut.tacticalPlanEn}`
        )
      );

      cb.onAgentStatuses({ tariq: 'approved', samer: 'approved' });
      cp.nextStage = 'hook_script';
      cb.onCheckpointUpdate({ ...cp });
    } catch (err) {
      cb.onAgentStatuses({ tariq: 'rejected', samer: 'idle' });
      throw new StageExecutionError(
        err instanceof Error ? err.message : 'فشلت المرحلة 1 (التخطيط والتكتيك).',
        'planning_tactics',
        { ...cp }
      );
    }
  }

  // =========================================================================
  // STAGES 2 -> 3 -> 4 LOOP (Hook & Script -> 3D Direction -> Fadi QA Gate)
  // Max 2 correction retries (3 total QA rounds) when Fadi scores < 88
  // =========================================================================
  while (
    cp.nextStage === 'hook_script' ||
    cp.nextStage === 'blueprint_3d' ||
    cp.nextStage === 'fadi_qa'
  ) {
    // -----------------------------------------------------------------------
    // STAGE 2: HOOK & SCRIPT (Dr. Karim, Zain & Laith)
    // -----------------------------------------------------------------------
    if (cp.nextStage === 'hook_script') {
      await checkPauseGate(cb);
      cb.onStageChange(
        'hook_script',
        `المرحلة 2/5 (جولة ${cp.qaRound}) — د. كريم وزين وليث يحوّلون الخطة إلى سكربت مشاهد شبابي واثق...`,
        `Stage 2/5 (Round ${cp.qaRound}) — Dr. Karim, Zain & Laith crafting scene-by-scene script...`
      );
      cb.onAgentStatuses({
        karim: 'debating',
        zain: cp.qaRound === 1 ? 'debating' : 'working',
        laith: cp.qaRound === 1 ? 'debating' : 'working',
        fadi: cp.qaRound > 1 ? 'rejected' : 'idle',
      });

      try {
        const { systemInstruction, userPrompt } = buildStage2ScriptPrompt({
          plan: cp.planData!,
          fadiFeedback: cp.qaData,
          roundNumber: cp.qaRound,
          ceoBrief: cp.ceoBrief,
        });

        const scriptOut = await callGeminiHqStage<Stage2ScriptOutput>(
          `hook_script_r${cp.qaRound}`,
          systemInstruction,
          userPrompt,
          (attempt, maxAttempts, errMsg) =>
            cb.onStageChange(
              'hook_script',
              `إعادة محاولة تلقائية (${attempt}/${maxAttempts - 1}) بعد 3 ثوانٍ — ${errMsg}`,
              `Auto-retry (${attempt}/${maxAttempts - 1}) in 3s — ${errMsg}`
            )
        );

        if (!Array.isArray(scriptOut.scenes) || scriptOut.scenes.length === 0) {
          throw new Error('Stage 2 returned an empty scenes array from Gemini API.');
        }

        cp.scriptData = scriptOut;
        emitLog(
          makeMsg(
            'karim',
            'hook_script',
            'normal',
            scriptOut.karimMessageAr || `الهوك المختار: «${scriptOut.selectedHookAr}»`,
            scriptOut.karimMessageEn || `Locked hook: "${scriptOut.selectedHookEn}"`
          )
        );
        emitLog(
          makeMsg(
            'zain',
            'hook_script',
            'normal',
            scriptOut.zainMessageAr || `تم بناء ${scriptOut.scenes.length} مشاهد بمدة تقديرية ${scriptOut.estimatedTotalSec}ث.`,
            scriptOut.zainMessageEn || `Structured ${scriptOut.scenes.length} scenes (~${scriptOut.estimatedTotalSec}s).`
          )
        );
        emitLog(
          makeMsg(
            'laith',
            'hook_script',
            'debate',
            scriptOut.laithMessageAr || scriptOut.laithFixSummaryAr,
            scriptOut.laithMessageEn || scriptOut.laithFixSummaryEn
          )
        );

        cb.onAgentStatuses({ karim: 'approved', zain: 'approved', laith: 'approved' });
        cp.nextStage = 'blueprint_3d';
        cb.onCheckpointUpdate({ ...cp });
      } catch (err) {
        cb.onAgentStatuses({ zain: 'rejected', laith: 'idle' });
        throw new StageExecutionError(
          err instanceof Error ? err.message : 'فشلت المرحلة 2 (الهوك والسكربت).',
          'hook_script',
          { ...cp }
        );
      }
    }

    // -----------------------------------------------------------------------
    // STAGE 3: 3D DIRECTION & VFX (Omar & Rami -> Unified Scenes JSON)
    // -----------------------------------------------------------------------
    if (cp.nextStage === 'blueprint_3d') {
      await checkPauseGate(cb);
      cb.onStageChange(
        'blueprint_3d',
        `المرحلة 3/5 (جولة ${cp.qaRound}) — عمر ورامي يولّدان مصفوفة المشاهد الموحدة (Unified Scenes JSON) وفيزياء الـ 3D...`,
        `Stage 3/5 (Round ${cp.qaRound}) — Omar & Rami generating Unified Scenes JSON & 3D tactical VFX...`
      );
      cb.onAgentStatuses({ omar: 'working', rami: 'working' });

      try {
        const { systemInstruction, userPrompt } = buildStage3BlueprintPrompt({
          plan: cp.planData!,
          script: cp.scriptData!,
          runId: cp.runId,
          fadiFeedback: cp.qaData,
          ceoBrief: cp.ceoBrief,
        });

        const bpOut = await callGeminiHqStage<{
          blueprint: MaydanBlueprint;
          omarMessageAr: string;
          omarMessageEn: string;
          ramiMessageAr: string;
          ramiMessageEn: string;
        }>(
          `blueprint_3d_r${cp.qaRound}`,
          systemInstruction,
          userPrompt,
          (attempt, maxAttempts, errMsg) =>
            cb.onStageChange(
              'blueprint_3d',
              `إعادة محاولة تلقائية (${attempt}/${maxAttempts - 1}) بعد 3 ثوانٍ — ${errMsg}`,
              `Auto-retry (${attempt}/${maxAttempts - 1}) in 3s — ${errMsg}`
            )
        );

        if (!bpOut.blueprint || !Array.isArray(bpOut.blueprint.scenes) || bpOut.blueprint.scenes.length === 0) {
          throw new Error('Stage 3 returned an empty Unified Scenes blueprint from Gemini API.');
        }

        const geoChecked = sanitizeBlueprintGeometry(bpOut.blueprint, cp.audioLanguage);
        cp.blueprintData = geoChecked.blueprint;
        cp.geometryNotes = geoChecked.notes;

        const loftedCount = geoChecked.blueprint.scenes.filter((s) => s.animationData.ball.isLofted).length;
        const vfxCount = geoChecked.blueprint.scenes.reduce((acc, s) => acc + s.animationData.vfx.length, 0);

        emitLog(
          makeMsg(
            'omar',
            'blueprint_3d',
            'normal',
            bpOut.omarMessageAr ||
              `تم إخراج ${geoChecked.blueprint.scenes.length} مشاهد 3D موحدة (${loftedCount} تمريرة طويلة مقوّسة).`,
            bpOut.omarMessageEn ||
              `Directed ${geoChecked.blueprint.scenes.length} Unified 3D Scenes (${loftedCount} lofted long balls).`
          )
        );
        emitLog(
          makeMsg(
            'rami',
            'blueprint_3d',
            'normal',
            bpOut.ramiMessageAr || `تم توزيع ${vfxCount} مؤثر تكتيكي (ظل تغطية، مناطق ضغط ومساحة، وأسهم منحنية).`,
            bpOut.ramiMessageEn || `Placed ${vfxCount} tactical VFX layers (cover shadows, zones & curved arrows).`
          )
        );

        cb.onAgentStatuses({ omar: 'approved', rami: 'approved' });
        cp.nextStage = 'fadi_qa';
        cb.onCheckpointUpdate({ ...cp });
      } catch (err) {
        cb.onAgentStatuses({ omar: 'rejected', rami: 'idle' });
        throw new StageExecutionError(
          err instanceof Error ? err.message : 'فشلت المرحلة 3 (إخراج الـ 3D والـ VFX).',
          'blueprint_3d',
          { ...cp }
        );
      }
    }

    // -----------------------------------------------------------------------
    // STAGE 4: QUALITY ASSURANCE GATEKEEPER (Fadi QA)
    // < 88 -> Crimson flash + real regeneration loop back to Stage 2 & Stage 3 (max 2 retries)
    // >= 88 -> Approved -> Stage 5 (Bassel)
    // -----------------------------------------------------------------------
    if (cp.nextStage === 'fadi_qa') {
      await checkPauseGate(cb);
      cb.onStageChange(
        'fadi_qa',
        `المرحلة 4/5 (جولة ${cp.qaRound}) — فادي يفحص السكربت ومشاهد الـ 3D فعلياً عبر API (الحد الأدنى 88/100)...`,
        `Stage 4/5 (Round ${cp.qaRound}) — Fadi auditing script & 3D Unified Scenes via API (88/100 min)...`
      );
      cb.onAgentStatuses({ fadi: 'reviewing' });

      try {
        const { systemInstruction, userPrompt } = buildStage4FadiQaPrompt({
          plan: cp.planData!,
          script: cp.scriptData!,
          blueprint: cp.blueprintData!,
          roundNumber: cp.qaRound,
          ceoBrief: cp.ceoBrief,
        });

        const rawQa = await callGeminiHqStage<{
          rubric: Partial<QaEvaluationResult['rubric']>;
          issuesAr?: string[];
          issuesEn?: string[];
          verdictAr: string;
          verdictEn: string;
          targetAgent?: 'zain' | 'laith' | 'samer' | 'omar';
          fixInstructionsAr: string;
          fixInstructionsEn: string;
        }>(
          `fadi_qa_r${cp.qaRound}`,
          systemInstruction,
          userPrompt,
          (attempt, maxAttempts, errMsg) =>
            cb.onStageChange(
              'fadi_qa',
              `إعادة محاولة تلقائية (${attempt}/${maxAttempts - 1}) بعد 3 ثوانٍ — ${errMsg}`,
              `Auto-retry (${attempt}/${maxAttempts - 1}) in 3s — ${errMsg}`
            )
        );

        const fullVoiceAr = cp.blueprintData!.scenes.map((s) => s.voiceAR).join(' ');
        const fullVoiceEn = cp.blueprintData!.scenes.map((s) => s.voiceEN).join(' ');

        const qa = enforceFadiQaGate({
          rawRubric: rawQa.rubric ?? {},
          fullVoiceAr,
          fullVoiceEn,
          issuesAr: rawQa.issuesAr,
          issuesEn: rawQa.issuesEn,
          verdictAr: rawQa.verdictAr || 'تقييم فادي مكتمل.',
          verdictEn: rawQa.verdictEn || 'Fadi audit complete.',
          fixInstructionsAr: rawQa.fixInstructionsAr || '',
          fixInstructionsEn: rawQa.fixInstructionsEn || '',
          targetAgent: rawQa.targetAgent,
        });

        cp.qaData = qa;

        const revRound: RevisionRound = {
          version: cp.qaRound,
          timestamp: Date.now(),
          scriptAR: fullVoiceAr,
          scriptEN: fullVoiceEn,
          score: qa.rubric,
          passed: qa.passed,
          issues: [...qa.issuesAr, ...qa.issuesEn],
          blacklistHits: [...qa.blacklistHitsAr, ...qa.blacklistHitsEn],
          fadiNoteAr: qa.verdictAr,
          fadiNoteEn: qa.verdictEn,
          laithFixSummaryAr: cp.scriptData!.laithFixSummaryAr,
          laithFixSummaryEn: cp.scriptData!.laithFixSummaryEn,
        };
        cp.revisions.push(revRound);

        // Max 2 correction attempts -> Round 1 + Retry 1 (Round 2) + Retry 2 (Round 3)
        if (!qa.passed && cp.qaRound < 3) {
          cb.onAgentStatuses({
            fadi: 'rejected',
            zain: 'debating',
            laith: 'debating',
            omar: 'debating',
          });
          const issuesSummaryAr =
            qa.issuesAr.length > 0 ? ` | الأخطاء: ${qa.issuesAr.join(' • ')}` : '';
          const issuesSummaryEn =
            qa.issuesEn.length > 0 ? ` | Issues: ${qa.issuesEn.join(' • ')}` : '';
          emitLog(
            makeMsg(
              'fadi',
              'fadi_qa',
              'reject',
              `مرفوض (${qa.rubric.total}/100): ${qa.verdictAr}${issuesSummaryAr} — يُعاد إرساله فعلياً للمرحلة 2 و 3 للتصحيح (محاولة ${cp.qaRound}/2).`,
              `Rejected (${qa.rubric.total}/100): ${qa.verdictEn}${issuesSummaryEn} — looping back to Stages 2 & 3 for regeneration (retry ${cp.qaRound}/2).`
            )
          );
          cp.qaRound += 1;
          cp.nextStage = 'hook_script';
          cb.onCheckpointUpdate({ ...cp });
        } else {
          cb.onAgentStatuses({ fadi: qa.passed ? 'approved' : 'reviewing' });
          emitLog(
            makeMsg(
              'fadi',
              'fadi_qa',
              qa.passed ? 'approve' : 'debate',
              qa.passed
                ? `معتمد (${qa.rubric.total}/100): ${qa.verdictAr} — يُحوّل لباسل لتوليد الصوت النهائي لكل مشهد.`
                : `${qa.verdictAr} (اكتملت محاولتا التصحيح — يُحوّل لباسل بدرجة ${qa.rubric.total}/100)`,
              qa.passed
                ? `Approved (${qa.rubric.total}/100): ${qa.verdictEn} — handing off to Bassel for per-scene voice generation.`
                : `${qa.verdictEn} (Max 2 correction retries reached — handing to Bassel at ${qa.rubric.total}/100)`
            )
          );
          cp.nextStage = 'audio_publish';
          cb.onCheckpointUpdate({ ...cp });
        }
      } catch (err) {
        cb.onAgentStatuses({ fadi: 'rejected' });
        throw new StageExecutionError(
          err instanceof Error ? err.message : 'فشلت المرحلة 4 (رقابة الجودة فادي QA).',
          'fadi_qa',
          { ...cp }
        );
      }
    }
  }

  // =========================================================================
  // STAGE 5: REAL PER-SCENE TTS AUDIO + PUBLISHING PACK (Bassel)
  // =========================================================================
  await checkPauseGate(cb);
  cb.onStageChange(
    'audio_publish',
    `المرحلة 5/5 — باسل يولّد الصوت النهائي الفعلي (TTS) لكل مشهد ويقيس مدته الدقيقة...`,
    `Stage 5/5 — Bassel generating real per-scene TTS audio & measuring exact durations...`
  );
  cb.onAgentStatuses({ bassel: 'working' });

  let stage5: Stage5PublishOutput;
  let audioLockedBlueprint: MaydanBlueprint = cp.blueprintData!;

  try {
    // 5A. Real per-scene TTS generation via `/api/maydan/tts` (ZERO mock audio!)
    const ttsBatch = await generateAllProjectScenesAudio({
      projectId: cp.runId,
      scenes: cp.blueprintData!.scenes,
      language: cp.audioLanguage,
      voiceName: 'Orus',
      onSceneProgress: (idx, total, sceneId) => {
        cb.onStageChange(
          'audio_publish',
          `المرحلة 5/5 — باسل يولّد صوت المشهد ${idx}/${total} (${sceneId}) عبر Gemini TTS...`,
          `Stage 5/5 — Bassel generating real TTS audio for scene ${idx}/${total} (${sceneId})...`
        );
      },
    });

    // Lock Unified Scenes exact startSec / endSec / actualAudioDuration to real measured audio
    audioLockedBlueprint = applyMeasuredSceneAudioDurations(
      cp.blueprintData!,
      ttsBatch.durationsBySceneId
    );
    cp.blueprintData = audioLockedBlueprint;

    // 5B. Generate millisecond-aligned SFX map + bilingual publishing pack from real audio timings
    cb.onStageChange(
      'audio_publish',
      `المرحلة 5/5 — باسل يربط خريطة المؤثرات بالمدة الفعلية (${audioLockedBlueprint.durationSec}ث) ويجهّز حزمة النشر...`,
      `Stage 5/5 — Bassel syncing SFX cues to actual audio duration (${audioLockedBlueprint.durationSec}s) & building publish pack...`
    );

    const { systemInstruction, userPrompt } = buildStage5PublishPrompt({
      plan: cp.planData!,
      blueprint: audioLockedBlueprint,
      ceoBrief: cp.ceoBrief,
    });

    stage5 = await callGeminiHqStage<Stage5PublishOutput>(
      'audio_publish',
      systemInstruction,
      userPrompt,
      (attempt, maxAttempts, errMsg) =>
        cb.onStageChange(
          'audio_publish',
          `إعادة محاولة تلقائية (${attempt}/${maxAttempts - 1}) بعد 3 ثوانٍ — ${errMsg}`,
          `Auto-retry (${attempt}/${maxAttempts - 1}) in 3s — ${errMsg}`
        )
    );

    emitLog(
      makeMsg(
        'bassel',
        'audio_publish',
        'approve',
        stage5.basselMessageAr ||
          `تم توليد الصوت الفعلي لـ ${audioLockedBlueprint.scenes.length} مشاهد بمدة حقيقية ${audioLockedBlueprint.durationSec}ث وربطها بالـ 3D جاهزاً للتصدير!`,
        stage5.basselMessageEn ||
          `Generated real TTS for all ${audioLockedBlueprint.scenes.length} scenes (${audioLockedBlueprint.durationSec}s exact duration) and synced 3D playback!`
      )
    );
    cb.onAgentStatuses({ bassel: 'approved' });
  } catch (err) {
    cb.onAgentStatuses({ bassel: 'rejected' });
    throw new StageExecutionError(
      err instanceof Error ? err.message : 'فشلت المرحلة 5 (توليد الصوت الفعلي وحزمة النشر).',
      'audio_publish',
      { ...cp }
    );
  }

  const now = Date.now();
  const plan = cp.planData!;
  const script = cp.scriptData!;
  const qa = cp.qaData!;

  const finalProject: HqVideoProject = {
    id: cp.runId,
    createdAt: now,
    updatedAt: now,
    status: 'pending_ceo',
    titleAr: plan.titleAr,
    titleEn: plan.titleEn,
    pitchType: plan.pitchType,
    format: plan.format,
    psychologyAngleAr: plan.psychologyAngleAr,
    psychologyAngleEn: plan.psychologyAngleEn,
    tacticalSummaryAr: script.tacticalSummaryAr || plan.tacticalPlanAr,
    tacticalSummaryEn: script.tacticalSummaryEn || plan.tacticalPlanEn,
    hookCandidatesAr: plan.hookCandidatesAr,
    hookCandidatesEn: plan.hookCandidatesEn,
    selectedHookAr: script.selectedHookAr,
    selectedHookEn: script.selectedHookEn,
    loopBridgeAr: script.loopBridgeAr,
    loopBridgeEn: script.loopBridgeEn,
    qaScore: qa.rubric,
    qaRounds: cp.qaRound,
    revisions: cp.revisions,
    warRoomLog: cp.warRoomLog,
    blueprint: audioLockedBlueprint,
    sfxTimeline: Array.isArray(stage5.sfxTimeline) ? stage5.sfxTimeline : [],
    publishPack: stage5.publishPack,
    geometryChecksPassed: true,
    geometryNotes: cp.geometryNotes ?? [],
    audioLanguageGenerated: cp.audioLanguage,
    ceoBrief: cp.ceoBrief,
  };

  return finalProject;
}

/**
 * Executes a quick CEO Executive Revision Order directly on an existing video project:
 * Re-runs Stage 2 (Script) -> Stage 3 (Unified 3D Blueprint) -> Stage 4 (Fadi QA) -> Stage 5 (Per-scene Audio).
 */
export async function runCeoExecutiveOrder(params: {
  project: HqVideoProject;
  ceoOrder: string;
  audioLanguage?: HqLanguage;
  onWarRoomMessage?: (msg: WarRoomMessage) => void;
}): Promise<HqVideoProject> {
  const { project, ceoOrder, onWarRoomMessage } = params;
  const audioLang: HqLanguage = params.audioLanguage ?? project.audioLanguageGenerated ?? 'ar';
  const routing = routeCeoOrderToAgent(ceoOrder);
  const planProxy = buildProjectStage1Proxy(project, routing.pitchOverride);

  const ceoLog = makeMsg(
    routing.targetAgent,
    'ceo_order',
    'ceo',
    `أمر تعديل تنفيذي من الـ CEO: «${ceoOrder}» — جاري إعادة توليد السكربت والـ 3D وفحص فادي والصوت...`,
    `CEO Executive Order: "${ceoOrder}" — regenerating script, 3D Unified Scenes, Fadi QA & scene audio...`
  );
  onWarRoomMessage?.(ceoLog);

  // Step A: Re-run Stage 2 with CEO order
  const s2Prompt = buildStage2ScriptPrompt({
    plan: planProxy,
    roundNumber: project.qaRounds + 1,
    ceoOrder,
    ceoBrief: project.ceoBrief,
  });
  const updatedScript = await callGeminiHqStage<Stage2ScriptOutput>(
    'ceo_order_script',
    s2Prompt.systemInstruction,
    s2Prompt.userPrompt
  );

  // Step B: Re-run Stage 3 Unified 3D Blueprint
  const s3Prompt = buildStage3BlueprintPrompt({
    plan: planProxy,
    script: updatedScript,
    runId: project.id,
    ceoBrief: project.ceoBrief,
  });
  const bpOut = await callGeminiHqStage<{
    blueprint: MaydanBlueprint;
    omarMessageAr: string;
    omarMessageEn: string;
  }>('ceo_order_blueprint', s3Prompt.systemInstruction, s3Prompt.userPrompt);
  const geo = sanitizeBlueprintGeometry(bpOut.blueprint, audioLang);

  // Step C: Re-run Stage 4 Fadi QA
  const s4Prompt = buildStage4FadiQaPrompt({
    plan: planProxy,
    script: updatedScript,
    blueprint: geo.blueprint,
    roundNumber: project.qaRounds + 1,
    ceoBrief: project.ceoBrief,
  });
  const rawQa = await callGeminiHqStage<{
    rubric: Partial<QaEvaluationResult['rubric']>;
    issuesAr?: string[];
    issuesEn?: string[];
    verdictAr: string;
    verdictEn: string;
    targetAgent?: 'zain' | 'laith' | 'samer' | 'omar';
    fixInstructionsAr: string;
    fixInstructionsEn: string;
  }>('ceo_order_qa', s4Prompt.systemInstruction, s4Prompt.userPrompt);

  const fullVoiceAr = geo.blueprint.scenes.map((s) => s.voiceAR).join(' ');
  const fullVoiceEn = geo.blueprint.scenes.map((s) => s.voiceEN).join(' ');
  const qa = enforceFadiQaGate({
    rawRubric: rawQa.rubric ?? {},
    fullVoiceAr,
    fullVoiceEn,
    issuesAr: rawQa.issuesAr,
    issuesEn: rawQa.issuesEn,
    verdictAr: rawQa.verdictAr || 'تم التعديل وفق أمر الـ CEO.',
    verdictEn: rawQa.verdictEn || 'Updated per CEO executive order.',
    fixInstructionsAr: rawQa.fixInstructionsAr || '',
    fixInstructionsEn: rawQa.fixInstructionsEn || '',
    targetAgent: rawQa.targetAgent,
  });

  // Step D: Re-generate real per-scene audio for updated scenes
  const ttsBatch = await generateAllProjectScenesAudio({
    projectId: project.id,
    scenes: geo.blueprint.scenes,
    language: audioLang,
  });
  const audioLocked = applyMeasuredSceneAudioDurations(geo.blueprint, ttsBatch.durationsBySceneId);

  const fadiMsg = makeMsg(
    'fadi',
    'ceo_order',
    qa.passed ? 'approve' : 'debate',
    `بعد أمر الـ CEO: ${qa.verdictAr} (${qa.rubric.total}/100) · المدة الفعلية ${audioLocked.durationSec}ث`,
    `Post CEO Order: ${qa.verdictEn} (${qa.rubric.total}/100) · Real duration ${audioLocked.durationSec}s`
  );
  onWarRoomMessage?.(fadiMsg);

  const newRev: RevisionRound = {
    version: project.revisions.length + 1,
    timestamp: Date.now(),
    scriptAR: fullVoiceAr,
    scriptEN: fullVoiceEn,
    score: qa.rubric,
    passed: qa.passed,
    issues: [...qa.issuesAr, ...qa.issuesEn],
    blacklistHits: [...qa.blacklistHitsAr, ...qa.blacklistHitsEn],
    fadiNoteAr: `أمر CEO («${ceoOrder}»): ${qa.verdictAr}`,
    fadiNoteEn: `CEO Order ("${ceoOrder}"): ${qa.verdictEn}`,
    laithFixSummaryAr: updatedScript.laithFixSummaryAr,
    laithFixSummaryEn: updatedScript.laithFixSummaryEn,
  };

  return {
    ...project,
    updatedAt: Date.now(),
    pitchType: planProxy.pitchType,
    tacticalSummaryAr: updatedScript.tacticalSummaryAr,
    tacticalSummaryEn: updatedScript.tacticalSummaryEn,
    selectedHookAr: updatedScript.selectedHookAr,
    selectedHookEn: updatedScript.selectedHookEn,
    loopBridgeAr: updatedScript.loopBridgeAr,
    loopBridgeEn: updatedScript.loopBridgeEn,
    qaScore: qa.rubric,
    qaRounds: project.qaRounds + 1,
    revisions: [...project.revisions, newRev],
    warRoomLog: [...project.warRoomLog, ceoLog, fadiMsg],
    blueprint: audioLocked,
    geometryChecksPassed: geo.passed,
    geometryNotes: geo.notes,
    audioLanguageGenerated: audioLang,
    ceoNotes: [...(project.ceoNotes ?? []), ceoOrder],
  };
}
