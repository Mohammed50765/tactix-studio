import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  CheckCircle2,
  Clapperboard,
  Download,
  FolderOpen,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Volume2,
} from 'lucide-react';
import { HumanMotionEngine, HumanMotionEngineStateSnapshot } from '../HumanMotionEngine';
import { CameraPresetId, ProductionViewportAspect } from '../types';
import { buildAutonomousSceneGraph } from '../director/autonomousDirector';
import { applyCinematicDirection } from '../director/cinematicDirector';
import {
  analyzeFootballScriptWithAi,
  FootballProductionPlan,
} from '../director/footballIntelligence';
import {
  deleteSavedDirectorProject,
  listSavedDirectorProjects,
  loadDirectorProjectGraph,
  saveDirectorProject,
  SavedDirectorProject,
} from '../director/projectStore';
import {
  QualityControlReport,
  runQualityControlAndAutoRepair,
} from '../director/qualityControl';
import { DirectorLanguage, TacticalSceneGraph } from '../director/sceneGraph';
import { createMaydanProjectFromSceneGraph } from '../../core/project/adapters';
import { getMaydanProjectRepository } from '../../core/project/projectRepository';
import { MaydanProjectSchema, type MaydanProject } from '../../core/project/projectSchema';

export interface AutonomousDirectorPanelProps {
  isEn: boolean;
  engineRef: React.RefObject<HumanMotionEngine | null>;
  snapshot: HumanMotionEngineStateSnapshot | null;
  isExporting: boolean;
  onExportDirectedVideo: (includeVoiceover: boolean) => Promise<{ ok: boolean; error?: string }>;
  canonicalProject?: MaydanProject | null;
  onCanonicalProjectUpdated?: (project: MaydanProject) => void;
  onCanonicalProjectDetached?: () => void;
}

async function waitForPreviewFrameRender(): Promise<void> {
  if (typeof window === 'undefined' || typeof requestAnimationFrame !== 'function') return;
  await new Promise<void>((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      resolve();
    };
    const timer = setTimeout(finish, 120);
    requestAnimationFrame(() => {
      clearTimeout(timer);
      finish();
    });
  });
}

type WorkflowStage =
  | 'script'
  | 'analysis'
  | 'scene'
  | 'direction'
  | 'preview'
  | 'edit'
  | 'qc'
  | 'export'
  | 'save';

const STAGE_ORDER: Array<{ id: WorkflowStage; labelAr: string; labelEn: string }> = [
  { id: 'script', labelAr: 'السكربت', labelEn: 'Script' },
  { id: 'analysis', labelAr: 'التحليل', labelEn: 'Analysis' },
  { id: 'scene', labelAr: 'المشهد', labelEn: 'Scene' },
  { id: 'direction', labelAr: 'الإخراج', labelEn: 'Direction' },
  { id: 'preview', labelAr: 'المعاينة', labelEn: 'Preview' },
  { id: 'edit', labelAr: 'التحرير', labelEn: 'Edit' },
  { id: 'qc', labelAr: 'الجودة', labelEn: 'QC' },
  { id: 'export', labelAr: 'التصدير', labelEn: 'Export' },
  { id: 'save', labelAr: 'الحفظ', labelEn: 'Save' },
];

const CAMERA_OPTIONS: Array<{ id: CameraPresetId; labelAr: string; labelEn: string }> = [
  { id: 'stadium_aerial', labelAr: 'لقطة جوية للملعب', labelEn: 'Stadium Aerial' },
  { id: 'tactical_overview', labelAr: 'تكتيكية علوية', labelEn: 'Tactical Overview' },
  { id: 'broadcast', labelAr: 'زاوية البث', labelEn: 'Broadcast' },
  { id: 'follow', labelAr: 'تتبع حركي', labelEn: 'Follow Cam' },
  { id: 'three_quarter', labelAr: 'زاوية 3/4', labelEn: '3/4 Angle' },
  { id: 'touchline', labelAr: 'خط التماس', labelEn: 'Touchline' },
  { id: 'low_action', labelAr: 'زاوية حركة منخفضة', labelEn: 'Low Action' },
  { id: 'action_closeup', labelAr: 'لقطة قريبة للحركة', labelEn: 'Action Close-Up' },
  { id: 'player_track', labelAr: 'ملاصقة اللاعب', labelEn: 'Player Track' },
];

const SAMPLE_SCRIPTS = {
  ar: 'في خطة 4-3-3 يخترق الجناح الأيمن من الطرف إلى نصف المساحة ثم يمرر تمريرة متزامنة للمهاجم المنطلق الذي يروض الكرة بلمسة أولى ويسدد نحو المرمى.',
  en: 'In a 4-3-3, the central midfielder hits a third-man line-breaking pass into the striker who lays it back in stride for the weak-side winger to burst into the box and finish.',
};

export const AutonomousDirectorPanel: React.FC<AutonomousDirectorPanelProps> = ({
  isEn,
  engineRef,
  snapshot,
  isExporting,
  onExportDirectedVideo,
  canonicalProject,
  onCanonicalProjectUpdated,
  onCanonicalProjectDetached,
}) => {
  const [script, setScript] = useState<string>(isEn ? SAMPLE_SCRIPTS.en : SAMPLE_SCRIPTS.ar);
  const [language, setLanguage] = useState<DirectorLanguage>(isEn ? 'en' : 'ar');
  const [durationSec, setDurationSec] = useState<number>(15);
  const [aspect, setAspect] = useState<ProductionViewportAspect>(snapshot?.aspectMode ?? '9:16');
  const [includeVoiceover, setIncludeVoiceover] = useState<boolean>(true);
  const [isDirecting, setIsDirecting] = useState<boolean>(false);
  const [isApplyingEdits, setIsApplyingEdits] = useState<boolean>(false);
  const [isSavingProject, setIsSavingProject] = useState<boolean>(false);
  const [stage, setStage] = useState<WorkflowStage>('script');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const [plan, setPlan] = useState<FootballProductionPlan | null>(null);
  const [qcReport, setQcReport] = useState<QualityControlReport | null>(null);
  const [savedProjects, setSavedProjects] = useState<SavedDirectorProject[]>(() =>
    listSavedDirectorProjects()
  );

  // Beat-level editing controls (synced with activeSceneGraph)
  const activeGraph = snapshot?.activeSceneGraph ?? null;
  const safeSelectedCameraIdx = activeGraph?.cameras.length
    ? Math.min(selectedCameraIdx, activeGraph.cameras.length - 1)
    : 0;
  const [selectedBeatIdx, setSelectedBeatIdx] = useState<number>(0);
  const [selectedCameraIdx, setSelectedCameraIdx] = useState<number>(0);
  const [editCaption, setEditCaption] = useState<string>('');
  const [editNarration, setEditNarration] = useState<string>('');
  const [editCamPreset, setEditCamPreset] = useState<CameraPresetId>('broadcast');
  const [editFocusId, setEditFocusId] = useState<string>('centroid');

  useEffect(() => {
    if (!activeGraph) return;
    const beat = activeGraph.beats[selectedBeatIdx] ?? activeGraph.beats[0];
    const cam = activeGraph.cameras[safeSelectedCameraIdx] ?? activeGraph.cameras[0];
    if (beat) {
      setEditCaption(activeGraph.language === 'ar' ? beat.captionAr : beat.captionEn);
      setEditNarration(activeGraph.language === 'ar' ? beat.narrationAr : beat.narrationEn);
    }
    if (cam) {
      setEditCamPreset(cam.preset);
      setEditFocusId(cam.focusActorId ?? 'centroid');
    }
  }, [activeGraph, selectedBeatIdx, safeSelectedCameraIdx]);

  const handleRunAutonomousDirector = async () => {
    onCanonicalProjectDetached?.();
    const trimmed = script.trim();
    if (!trimmed || !engineRef.current || isDirecting) return;

    setIsDirecting(true);
    setStage('analysis');
    setStatusMessage(
      isEn ? 'Analyzing tactical intent & formations...' : 'جاري تحليل التكتيك والتشكيل...'
    );

    try {
      const aiRes = await analyzeFootballScriptWithAi({
        script: trimmed,
        targetDurationSec: durationSec,
        language,
        aspect,
      });
      setPlan(aiRes.plan);

      setStage('scene');
      setStatusMessage(
        isEn ? 'Constructing 3D Tactical Scene Graph...' : 'بناء المشهد التكتيكي ثلاثي الأبعاد...'
      );
      const rawGraph = buildAutonomousSceneGraph(aiRes.plan);

      setStage('direction');
      setStatusMessage(
        isEn
          ? 'Directing cameras, captions & match audio...'
          : 'توجيه الكاميرات والنصوص والمؤثرات الصوتية...'
      );
      const directedGraph = applyCinematicDirection(rawGraph);
      const qc = runQualityControlAndAutoRepair(directedGraph, 2);
      setQcReport(qc.report);

      setStage('preview');
      setStatusMessage(
        isEn
          ? 'Rendering 3D preview & verifying scene readiness...'
          : 'جاري تجهيز المعاينة ثلاثية الأبعاد والتحقق من جاهزية المشهد...'
      );
      engineRef.current.setAspectMode(qc.graph.aspect);
      await engineRef.current.loadSceneGraph(qc.graph);
      await waitForPreviewFrameRender();
      if (engineRef.current.getState().diagnostics.actors.length === 0) {
        throw new Error(
          isEn ? '3D preview scene failed to hydrate actors.' : 'تعذر تحميل اللاعبين في مشهد المعاينة 3D.'
        );
      }
      setSelectedBeatIdx(0);
      setSelectedCameraIdx(0);

      setStage('edit');
      setStatusMessage(
        aiRes.note ??
          (isEn
            ? '3D preview verified — ready for Editing, QC & Export.'
            : 'اكتملت المعاينة 3D — المشهد جاهز للتحرير وفحص الجودة والتصدير.')
      );
    } catch (err) {
      setStatusMessage(
        err instanceof Error ? err.message : isEn ? 'Director pipeline failed.' : 'تعذر الإخراج.'
      );
    } finally {
      setIsDirecting(false);
    }
  };

  const handleApplyEditsAndReVerify = async () => {
    if (!activeGraph || !engineRef.current || isApplyingEdits || isDirecting) return;
    setIsApplyingEdits(true);
    setStage('edit');
    setStatusMessage(
      isEn ? 'Applying timeline edits & camera updates...' : 'جاري تطبيق التعديلات وتحديث الكاميرات...'
    );

    try {
      const safeDur = Math.max(6, Math.min(40, Number(durationSec) || activeGraph.durationSec));
      const ratio = safeDur / Math.max(0.5, activeGraph.durationSec);

      const updatedBeats = activeGraph.beats.map((b, idx) => {
        const startSec = Number((b.startSec * ratio).toFixed(2));
        const endSec = Number((b.endSec * ratio).toFixed(2));
        if (idx !== selectedBeatIdx) {
          return { ...b, startSec, endSec };
        }
        return {
          ...b,
          startSec,
          endSec,
          ...(activeGraph.language === 'ar'
            ? { captionAr: editCaption, narrationAr: editNarration }
            : { captionEn: editCaption, narrationEn: editNarration }),
        };
      });

      const updatedCameras = activeGraph.cameras.map((c, idx) => {
        const timeSec = Number((c.timeSec * ratio).toFixed(2));
        const shotDur = Number((c.durationSec * ratio).toFixed(2));
        if (idx !== safeSelectedCameraIdx) {
          return { ...c, timeSec, durationSec: shotDur };
        }
        return {
          ...c,
          timeSec,
          durationSec: shotDur,
          preset: editCamPreset,
          focusActorId: editFocusId,
        };
      });

      const updatedActions = activeGraph.actions.map((a) => ({
        ...a,
        timeSec: Number((a.timeSec * ratio).toFixed(2)),
      }));

      const updatedOverlays = activeGraph.overlays.map((ov) => {
        const targetBeat = updatedBeats[selectedBeatIdx];
        const baseOv = {
          ...ov,
          startSec: Number((ov.startSec * ratio).toFixed(2)),
          endSec: Number((ov.endSec * ratio).toFixed(2)),
          rtl: activeGraph.language === 'ar',
        };
        if (targetBeat && ov.beatId === targetBeat.id && ov.kind === 'caption') {
          return activeGraph.language === 'ar'
            ? { ...baseOv, textAr: editCaption }
            : { ...baseOv, textEn: editCaption };
        }
        return baseOv;
      });

      const updatedAudio = activeGraph.audioCues.map((aud) => ({
        ...aud,
        timeSec: Number((aud.timeSec * ratio).toFixed(2)),
        durationSec: aud.durationSec ? Number((aud.durationSec * ratio).toFixed(2)) : undefined,
      }));

      const editedGraph: TacticalSceneGraph = {
        ...activeGraph,
        aspect,
        durationSec: safeDur,
        beats: updatedBeats,
        cameras: updatedCameras,
        actions: updatedActions,
        overlays: updatedOverlays,
        audioCues: updatedAudio,
      };

      setStage('qc');
      const qc = runQualityControlAndAutoRepair(editedGraph, 2);
      setQcReport(qc.report);
      engineRef.current.setAspectMode(qc.graph.aspect);
      await engineRef.current.loadSceneGraph(qc.graph);
      await waitForPreviewFrameRender();
      setStage('qc');
      setStatusMessage(
        qc.report.passed
          ? isEn
            ? 'Quality Control passed — ready for MP4 Export.'
            : 'نجح فحص الجودة — جاهز للتصدير النهائي.'
          : isEn
            ? `Quality Control flagged ${qc.report.remainingIssues.length} issue(s) — review before export.`
            : `رصد فحص الجودة ${qc.report.remainingIssues.length} ملاحظات — راجعها قبل التصدير.`
      );
    } catch (err) {
      setStatusMessage(
        err instanceof Error ? err.message : isEn ? 'Failed to apply edits or run QC.' : 'تعذر تطبيق التعديلات أو فحص الجودة.'
      );
    } finally {
      setIsApplyingEdits(false);
    }
  };

  const handleSaveProject = async () => {
    if (!activeGraph || isSavingProject) return;
    setIsSavingProject(true);
    const next = saveDirectorProject(activeGraph);
    setSavedProjects(next);
    setStage('save');
    setStatusMessage(
      isEn ? 'Saved to the existing studio library. Syncing canonical project...' : 'تم الحفظ في مكتبة الاستوديو الحالية. جارٍ ربط المشروع الموحد...'
    );

    try {
      const confidence =
        plan?.interpretationConfidence === 'high'
          ? 'high'
          : plan?.interpretationConfidence === 'moderate'
            ? 'moderate'
            : plan?.interpretationConfidence === 'conservative-fallback'
              ? 'low'
              : canonicalProject?.tacticalPlan?.confidence ?? 'unresolved';
      const now = Math.max(Date.now(), canonicalProject?.createdAt ?? 0, canonicalProject?.updatedAt ?? 0);
      const generatedProject = createMaydanProjectFromSceneGraph(activeGraph, {
        id: canonicalProject?.id ?? activeGraph.id,
        title: canonicalProject?.title ?? undefined,
        createdAt: canonicalProject?.createdAt ?? undefined,
        updatedAt: now,
        tacticalConfidence: confidence,
        uncertainties: [
          ...(canonicalProject?.tacticalPlan?.uncertainties ?? []),
          ...(plan?.uncertainties ?? []),
        ].slice(0, 80),
        unsupportedActions: [
          ...(canonicalProject?.tacticalPlan?.unsupportedActions ?? []),
          ...(plan?.unsupportedRequests ?? []),
        ].slice(0, 80),
        sourceReferences: canonicalProject?.sourceReferences ?? [
          { system: 'director-project', id: activeGraph.id },
        ],
      });

      const mergedProject = canonicalProject
        ? MaydanProjectSchema.parse({
            ...canonicalProject,
            ...generatedProject,
            id: canonicalProject.id,
            title: canonicalProject.title,
            description: canonicalProject.description || generatedProject.description,
            createdAt: canonicalProject.createdAt,
            updatedAt: now,
            tacticalBrief: {
              ...canonicalProject.tacticalBrief,
              sourceText: activeGraph.sourceScript || canonicalProject.tacticalBrief.sourceText,
              objective: canonicalProject.tacticalBrief.objective || generatedProject.tacticalBrief.objective,
            },
            tacticalPlan: {
              ...(generatedProject.tacticalPlan ?? {}),
              ...(canonicalProject.tacticalPlan ?? {}),
              homeFormation: activeGraph.homeFormation,
              awayFormation: activeGraph.awayFormation,
              confidence,
              uncertainties: [
                ...(canonicalProject.tacticalPlan?.uncertainties ?? []),
                ...(plan?.uncertainties ?? []),
              ].slice(0, 80),
              unsupportedActions: [
                ...(canonicalProject.tacticalPlan?.unsupportedActions ?? []),
                ...(plan?.unsupportedRequests ?? []),
              ].slice(0, 80),
            },
            sceneGraph: activeGraph,
            assets: canonicalProject.assets,
            sourceReferences: canonicalProject.sourceReferences,
            legacySnapshots: canonicalProject.legacySnapshots,
            userEdits: canonicalProject.userEdits,
            revisions: [
              ...canonicalProject.revisions,
              {
                revision: Math.max(0, ...canonicalProject.revisions.map((revision) => revision.revision)) + 1,
                savedAt: now,
                summary: 'Updated the original MAYDAN project from the Human Motion Director.',
              },
            ].slice(-500),
            qualityReport: qcReport
              ? {
                  checkedAt: now,
                  passed: qcReport.passed && confidence === 'high' &&
                    !(plan?.uncertainties.length) && !(plan?.unsupportedRequests.length),
                  issues: qcReport.remainingIssues.map((issue) => ({
                    id: issue.id,
                    severity: issue.severity,
                    category: issue.category,
                    message: issue.message,
                    repairable: issue.repairable,
                  })),
                }
              : canonicalProject.qualityReport,
            status:
              canonicalProject.status === 'review' ||
              confidence !== 'high' ||
              Boolean(plan?.uncertainties.length) ||
              Boolean(plan?.unsupportedRequests.length)
                ? 'review'
                : 'ready-to-export',
          })
        : generatedProject;

      const savedCanonicalProject = await getMaydanProjectRepository().save(mergedProject);
      onCanonicalProjectUpdated?.(savedCanonicalProject);
      setStatusMessage(
        isEn
          ? canonicalProject
            ? 'Updated the original MAYDAN project. Its Factory/HQ source record and snapshots were preserved.'
            : 'Project saved to both the existing studio library and the canonical MAYDAN project store.'
          : canonicalProject
            ? 'تم تحديث المشروع الأصلي مع الحفاظ على مصدر Factory/HQ ونسخه التاريخية.'
            : 'تم حفظ المشروع في مكتبة الاستوديو وربطه بمستودع مشاريع MAYDAN الموحد.'
      );
    } catch (err) {
      const detail = err instanceof Error ? err.message : 'Unknown project storage error.';
      setStatusMessage(
        isEn
          ? `Legacy studio copy is saved, but canonical sync failed: ${detail}`
          : `تم حفظ نسخة الاستوديو القديمة، لكن فشل الحفظ الموحد: ${detail}`
      );
    } finally {
      setIsSavingProject(false);
    }
  };

  const handleDeleteSavedProject = (projectId: string) => {
    setSavedProjects(deleteSavedDirectorProject(projectId));
    void getMaydanProjectRepository()
      .delete(projectId)
      .catch((err: unknown) => {
        const detail = err instanceof Error ? err.message : 'Unknown project storage error.';
        setStatusMessage(
          isEn
            ? `Legacy copy deleted, but canonical cleanup failed: ${detail}`
            : `تم حذف النسخة القديمة، لكن فشل تنظيف النسخة الموحدة: ${detail}`
        );
      });
  };

  const handleLoadProject = async (proj: SavedDirectorProject) => {
    onCanonicalProjectDetached?.();
    if (!engineRef.current) return;
    try {
      setStage('preview');
      const loaded = loadDirectorProjectGraph(proj);
      setLanguage(loaded.language);
      setAspect(loaded.aspect);
      setDurationSec(loaded.durationSec);
      setSelectedCameraIdx(0);
      setScript(loaded.sourceScript);
      const qc = runQualityControlAndAutoRepair(loaded, 2);
      setQcReport(qc.report);
      engineRef.current.setAspectMode(qc.graph.aspect);
      await engineRef.current.loadSceneGraph(qc.graph);
      await waitForPreviewFrameRender();
      setSelectedBeatIdx(0);
      setStage('edit');

      let canonicalSynced = false;
      try {
        const createdAt = Date.parse(loaded.createdAtIso);
        const updatedAt = Date.parse(proj.updatedAtIso);
        const canonicalProject = createMaydanProjectFromSceneGraph(qc.graph, {
          id: proj.id,
          title: proj.title,
          createdAt: Number.isFinite(createdAt) && createdAt >= 0 ? createdAt : undefined,
          updatedAt: Number.isFinite(updatedAt) && updatedAt >= 0 ? updatedAt : undefined,
          sourceReferences: [{ system: 'director-project', id: proj.id }],
        });
        await getMaydanProjectRepository().save(canonicalProject);
        canonicalSynced = true;
      } catch {
        // The legacy project is still loaded in the active engine; canonical migration can be retried on save.
      }

      setStatusMessage(
        canonicalSynced
          ? isEn
            ? `Loaded "${proj.title}" and synced it to the canonical MAYDAN project store.`
            : `تم تحميل "${proj.title}" وربطه بمستودع مشاريع MAYDAN الموحد.`
          : isEn
            ? `Loaded "${proj.title}" from the existing studio library; canonical sync will retry on save.`
            : `تم تحميل "${proj.title}" من المكتبة الحالية؛ ستتم إعادة محاولة ربطه عند الحفظ.`
      );
    } catch (err) {
      setStatusMessage(
        err instanceof Error ? err.message : isEn ? 'Failed to load saved project.' : 'تعذر تحميل المشروع المحفوظ.'
      );
    }
  };

  const handleExportClick = async () => {
    if (exportBlockedByQc) {
      setStage('qc');
      setStatusMessage(
        isEn
          ? 'Export is blocked until all critical quality issues are repaired.'
          : 'تم إيقاف التصدير حتى إصلاح جميع مشكلات الجودة الحرجة.'
      );
      return;
    }
    setStage('export');
    try {
      const result = await onExportDirectedVideo(includeVoiceover);
      if (result.ok) {
        setStatusMessage(
          isEn ? 'MP4 export completed successfully.' : 'اكتمل تصدير الفيديو MP4 بنجاح.'
        );
      } else {
        setStatusMessage(
          result.error ?? (isEn ? 'MP4 export failed.' : 'تعذر تصدير الفيديو MP4.')
        );
      }
    } catch (err) {
      setStatusMessage(
        err instanceof Error ? err.message : isEn ? 'MP4 export failed.' : 'تعذر تصدير الفيديو MP4.'
      );
    }
  };

  const mocapCount = activeGraph
    ? activeGraph.actions.filter((a) => a.executionSource === 'mocap-clip').length
    : 0;
  const approxCount = activeGraph
    ? activeGraph.actions.filter((a) => a.executionSource === 'procedural-approx').length
    : 0;
  const exportBlockedByQc = Boolean(qcReport && !qcReport.passed);

  return (
    <section
      data-testid="autonomous-director-panel"
      data-workflow-stage={stage}
      className="bg-[#12161D] border border-[#F5C518]/35 rounded-xl p-3 space-y-3"
    >
      {/* Header & Complete Workflow Progress Bar */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xs font-black text-[#F5C518] inline-flex items-center gap-1.5">
            <Clapperboard className="w-3.5 h-3.5" />
            <span>
              {isEn ? 'Autonomous Tactical Film Director' : 'المخرج الكروي الذاتي 3D'}
            </span>
          </h2>
          {activeGraph && (
            <span className="text-[10px] font-mono text-emerald-300">
              {activeGraph.durationSec.toFixed(1)}s · {activeGraph.aspect}
            </span>
          )}
        </div>

        <div className="grid grid-cols-3 sm:grid-cols-5 gap-1">
          {STAGE_ORDER.map((s, idx) => {
            const activeIdx = STAGE_ORDER.findIndex((item) => item.id === stage);
            const reached = idx <= activeIdx;
            return (
              <div
                key={s.id}
                className={`px-1.5 py-0.5 rounded text-center text-[9px] font-bold border ${
                  s.id === stage
                    ? 'bg-[#F5C518] text-[#090B0E] border-[#F5C518]'
                    : reached
                      ? 'bg-[#F5C518]/12 text-[#F5C518] border-[#F5C518]/30'
                      : 'bg-[#090B0E] text-[#64748B] border-white/[0.06]'
                }`}
              >
                {isEn ? s.labelEn : s.labelAr}
              </div>
            );
          })}
        </div>
      </div>

      {/* Step 1: Script Input, Duration, Language & Format */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor="director-script-input"
            className="text-[10px] font-bold text-[#CBD5E1]"
          >
            {isEn ? 'Football Tactical Script' : 'السكربت الكروي التكتيكي'}
          </label>
          <button
            type="button"
            onClick={() => setScript(language === 'ar' ? SAMPLE_SCRIPTS.ar : SAMPLE_SCRIPTS.en)}
            className="text-[10px] text-[#94A3B8] hover:text-[#F5C518] font-bold"
          >
            {isEn ? 'Load Sample' : 'نموذج جاهز'}
          </button>
        </div>

        <textarea
          id="director-script-input"
          data-testid="director-script-input"
          rows={3}
          value={script}
          onChange={(e) => setScript(e.target.value)}
          dir={language === 'ar' ? 'rtl' : 'ltr'}
          placeholder={
            isEn
              ? 'Describe formation, player runs, passes, pressing triggers, or shot...'
              : 'اكتب الفكرة التكتيكية: التشكيل، تحركات اللاعبين، التمريرات، الضغط، أو التسديد...'
          }
          className="w-full bg-[#090B0E] border border-white/[0.12] focus:border-[#F5C518] rounded-lg p-2 text-[11px] text-[#F4F5F7] focus:outline-none leading-relaxed"
        />

        <div className="grid grid-cols-3 gap-1.5">
          <div>
            <span className="block text-[9px] text-[#94A3B8] mb-0.5">
              {isEn ? 'Duration' : 'المدة'}
            </span>
            <select
              aria-label={isEn ? 'Target Duration' : 'المدة المستهدفة'}
              data-testid="director-duration-select"
              value={durationSec}
              onChange={(e) => setDurationSec(Number(e.target.value))}
              className="w-full bg-[#090B0E] border border-white/[0.12] rounded-lg px-2 py-1 text-[10px] font-bold text-[#F4F5F7]"
            >
              <option value={6}>6s</option>
              <option value={8}>8s</option>
              <option value={10}>10s</option>
              <option value={12}>12s</option>
              <option value={15}>15s · Reel</option>
              <option value={16}>16s</option>
              <option value={30}>30s</option>
              <option value={32}>32s</option>
              <option value={35}>35s</option>
            </select>
          </div>
          <div>
            <span className="block text-[9px] text-[#94A3B8] mb-0.5">
              {isEn ? 'Language' : 'اللغة'}
            </span>
            <select
              aria-label={isEn ? 'Script Language' : 'لغة الإنتاج'}
              data-testid="director-language-select"
              value={language}
              onChange={(e) => setLanguage(e.target.value as DirectorLanguage)}
              className="w-full bg-[#090B0E] border border-white/[0.12] rounded-lg px-2 py-1 text-[10px] font-bold text-[#F4F5F7]"
            >
              <option value="ar">العربية (RTL)</option>
              <option value="en">English (LTR)</option>
            </select>
          </div>
          <div>
            <span className="block text-[9px] text-[#94A3B8] mb-0.5">
              {isEn ? 'Format' : 'الأبعاد'}
            </span>
            <select
              aria-label={isEn ? 'Video Aspect Ratio' : 'أبعاد الفيديو'}
              data-testid="director-aspect-select"
              value={aspect}
              onChange={(e) => setAspect(e.target.value as ProductionViewportAspect)}
              className="w-full bg-[#090B0E] border border-white/[0.12] rounded-lg px-2 py-1 text-[10px] font-bold text-[#F4F5F7]"
            >
              <option value="9:16">9:16 Reels</option>
              <option value="16:9">16:9 Wide</option>
            </select>
          </div>
        </div>

        <label className="flex items-center gap-2 text-[10px] text-[#CBD5E1] cursor-pointer select-none">
          <input
            type="checkbox"
            data-testid="director-voiceover-toggle"
            checked={includeVoiceover}
            onChange={(e) => setIncludeVoiceover(e.target.checked)}
            className="accent-[#F5C518]"
          />
          <Volume2 className="w-3.5 h-3.5 text-[#F5C518]" />
          <span>
            {isEn
              ? 'Include synthesized match SFX + Gemini TTS voiceover on export'
              : 'دمج مؤثرات الملعب والتعليق الصوتي عند التصدير'}
          </span>
        </label>

        <button
          type="button"
          data-testid="director-generate-btn"
          disabled={isDirecting || !script.trim()}
          onClick={() => void handleRunAutonomousDirector()}
          className="w-full px-3 py-2 rounded-lg bg-[#F5C518] hover:bg-[#eab308] disabled:opacity-50 text-[#090B0E] text-xs font-black flex items-center justify-center gap-1.5"
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>
            {isDirecting
              ? isEn
                ? 'Directing 3D Production...'
                : 'جاري الإخراج الذاتي...'
              : isEn
                ? 'Direct Tactical Film (Autonomous)'
                : 'إخراج الفيلم التكتيكي ذاتياً'}
          </span>
        </button>

        {statusMessage && (
          <div
            data-testid="director-status-banner"
            className="text-[10px] bg-[#090B0E] border border-white/[0.08] rounded-lg px-2.5 py-1.5 text-[#E2E8F0]"
          >
            {statusMessage}
          </div>
        )}
      </div>

      {/* Step 2: Extracted Football Intelligence & Animation Coverage */}
      {plan && (
        <div
          data-testid="director-analysis-readout"
          className="bg-[#090B0E] border border-white/[0.08] rounded-lg p-2.5 space-y-1.5 text-[10px]"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-black text-[#F5C518]">
              {language === 'ar' ? plan.conceptLabelAr : plan.conceptLabelEn}
            </span>
            <span className="font-mono text-[#94A3B8]">
              {plan.homeFormation} vs {plan.awayFormation}
            </span>
          </div>
          <p className="text-[#CBD5E1] leading-snug">
            {language === 'ar' ? plan.teachingObjectiveAr : plan.teachingObjectiveEn}
          </p>
          <div className="flex flex-wrap gap-x-3 gap-y-1 text-[9px] font-mono text-[#94A3B8]">
            <span>Confidence: {plan.interpretationConfidence}</span>
            <span>Engine: {plan.analysisSource}</span>
            {activeGraph && (
              <span>
                Actions: {mocapCount} Mocap · {approxCount} Procedural
              </span>
            )}
          </div>
          {plan.unsupportedRequests.length > 0 && (
            <div className="bg-amber-950/35 border border-amber-500/35 rounded p-1.5 text-[9px] text-amber-200 space-y-0.5">
              {plan.unsupportedRequests.map((u, i) => (
                <div key={i}>• {u}</div>
              ))}
            </div>
          )}
          {plan.uncertainties.length > 0 && (
            <div className="text-[9px] text-[#94A3B8]">
              {plan.uncertainties[0]}
            </div>
          )}
        </div>
      )}

      {/* Step 6: Interactive Editing (Beat Captions, Narration, Shot Camera, Duration) */}
      {activeGraph && (
        <div
          data-testid="director-editor-section"
          className="bg-[#090B0E] border border-white/[0.08] rounded-lg p-2.5 space-y-2"
        >
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black text-[#F5C518]">
              {isEn ? 'Edit Timeline Beats & Cameras' : 'تحرير المقاطع والكاميرات'}
            </span>
            <div className="flex gap-1">
              {activeGraph.beats.map((b, idx) => (
                <button
                  key={b.id}
                  type="button"
                  data-testid={`director-beat-tab-${idx}`}
                  onClick={() => setSelectedBeatIdx(idx)}
                  className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-bold ${
                    selectedBeatIdx === idx
                      ? 'bg-[#F5C518] text-[#090B0E]'
                      : 'bg-[#191F29] text-[#CBD5E1]'
                  }`}
                >
                  #{b.order}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1">
            <span className="block text-[9px] font-bold text-[#94A3B8]">
              {isEn ? 'Camera shot timeline' : 'تسلسل لقطات الكاميرا'}
            </span>
            <div data-testid="director-camera-tabs" className="flex flex-wrap gap-1">
              {activeGraph.cameras.map((camera, idx) => (
                <button
                  key={camera.id}
                  type="button"
                  data-testid={`director-camera-tab-${idx}`}
                  aria-label={`Camera shot ${idx + 1} at ${camera.timeSec.toFixed(1)} seconds`}
                  aria-pressed={safeSelectedCameraIdx === idx}
                  title={isEn ? camera.labelEn ?? camera.preset : camera.labelAr ?? camera.preset}
                  onClick={() => setSelectedCameraIdx(idx)}
                  className={`px-1.5 py-1 rounded text-[9px] font-mono font-bold ${
                    safeSelectedCameraIdx === idx
                      ? 'bg-[#F5C518] text-[#090B0E]'
                      : 'bg-[#191F29] text-[#CBD5E1]'
                  }`}
                >
                  #{idx + 1} · {camera.timeSec.toFixed(1)}s
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <input
              type="text"
              data-testid="director-edit-caption"
              value={editCaption}
              onChange={(e) => setEditCaption(e.target.value)}
              dir={activeGraph.language === 'ar' ? 'rtl' : 'ltr'}
              placeholder={isEn ? 'On-screen caption' : 'النص على الشاشة'}
              className="w-full bg-[#12161D] border border-white/[0.1] rounded px-2 py-1 text-[10px] text-[#F4F5F7]"
            />
            <textarea
              rows={2}
              data-testid="director-edit-narration"
              value={editNarration}
              onChange={(e) => setEditNarration(e.target.value)}
              dir={activeGraph.language === 'ar' ? 'rtl' : 'ltr'}
              placeholder={isEn ? 'Narration script' : 'نص التعليق الصوتي'}
              className="w-full bg-[#12161D] border border-white/[0.1] rounded px-2 py-1 text-[10px] text-[#CBD5E1]"
            />
            <div className="grid grid-cols-2 gap-1.5">
              <select
                aria-label={isEn ? 'Shot Camera Preset' : 'زاوية اللقطة'}
                data-testid="director-edit-camera"
                value={editCamPreset}
                onChange={(e) => setEditCamPreset(e.target.value as CameraPresetId)}
                className="bg-[#12161D] border border-white/[0.1] rounded px-2 py-1 text-[10px] text-[#F4F5F7]"
              >
                {CAMERA_OPTIONS.map((cam) => (
                  <option key={cam.id} value={cam.id}>
                    {isEn ? cam.labelEn : cam.labelAr}
                  </option>
                ))}
              </select>
              <select
                aria-label={isEn ? 'Shot Focus Target' : 'هدف تتبع الكاميرا'}
                data-testid="director-edit-focus"
                value={editFocusId}
                onChange={(e) => setEditFocusId(e.target.value)}
                className="bg-[#12161D] border border-white/[0.1] rounded px-2 py-1 text-[10px] text-[#F4F5F7]"
              >
                <option value="centroid">{isEn ? 'Team Centroid' : 'المجموعة'}</option>
                <option value="ball">{isEn ? 'Match Ball' : 'الكرة'}</option>
                {activeGraph.players.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              data-testid="director-apply-edits-btn"
              disabled={isDirecting || isApplyingEdits || isExporting}
              onClick={() => void handleApplyEditsAndReVerify()}
              className="w-full px-2.5 py-1.5 rounded-lg bg-[#191F29] hover:bg-[#232B39] disabled:opacity-50 border border-[#F5C518]/45 text-[10px] font-bold text-[#F5C518] inline-flex items-center justify-center gap-1"
            >
              <RefreshCw className={`w-3 h-3 ${isApplyingEdits ? 'animate-spin' : ''}`} />
              <span>
                {isApplyingEdits
                  ? isEn
                    ? 'Applying Edits & QC...'
                    : 'جاري تطبيق التعديلات والفحص...'
                  : isEn
                    ? 'Apply Edits & Re-Run QC'
                    : 'تطبيق التعديلات وإعادة فحص الجودة'}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* Step 7: Quality Control & Bounded Auto-Repair Readout */}
      {qcReport && (
        <div
          data-testid="director-qc-report"
          className="bg-[#090B0E] border border-white/[0.08] rounded-lg p-2.5 space-y-1.5 text-[10px]"
        >
          <div className="flex items-center justify-between">
            <span className="font-black inline-flex items-center gap-1 text-emerald-300">
              {qcReport.passed ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
              )}
              <span>
                {isEn ? 'Quality Control (60Hz)' : 'تقرير فحص الجودة (60Hz)'}
              </span>
            </span>
            <span dir="ltr" className="font-mono text-[9px] text-[#94A3B8]">
              {qcReport.repairAttemptsRun}/{qcReport.maxRepairAttempts} repairs
            </span>
          </div>

          <div dir="ltr" className="grid grid-cols-2 gap-1 font-mono text-[9px] text-[#CBD5E1]">
            <div>Min Sep: {qcReport.metrics.minPlayerSeparationM.toFixed(2)}m</div>
            <div>
              Passes: {qcReport.metrics.passesCompletedOrIntercepted}/
              {qcReport.metrics.passesAttempted}
            </div>
            <div>Shots: {qcReport.metrics.shotsFired}</div>
            <div>
              Cams/Ov: {qcReport.metrics.cameraShotCount}/{qcReport.metrics.overlayCount}
            </div>
          </div>

          {qcReport.repairsApplied.length > 0 && (
            <div className="text-[9px] text-emerald-300 space-y-0.5">
              {qcReport.repairsApplied.map((rep, i) => (
                <div key={i}>✓ {rep}</div>
              ))}
            </div>
          )}
          {qcReport.remainingIssues.length > 0 && (
            <div className="text-[9px] text-amber-300 space-y-0.5">
              {qcReport.remainingIssues.map((iss) => (
                <div key={iss.id}>• {iss.message}</div>
              ))}
            </div>
          )}
        </div>
      )}

      {exportBlockedByQc && (
        <div
          role="alert"
          data-testid="director-export-blocked"
          className="rounded-lg border border-red-500/35 bg-red-950/25 px-2.5 py-2 text-[10px] text-red-200"
        >
          {isEn
            ? 'Final export is disabled because critical QC issues remain. Repair the scene and run QC again.'
            : 'زر التصدير النهائي متوقف لوجود مشكلات حرجة لم تُحل. أصلح المشهد وأعد فحص الجودة.'}
        </div>
      )}

      {/* Step 8 & 9: Final Export & Project Save Library */}
      {activeGraph && (
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            data-testid="director-export-final-btn"
            disabled={isDirecting || isApplyingEdits || isExporting || exportBlockedByQc}
            onClick={() => void handleExportClick()}
            className="px-2.5 py-2 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 disabled:opacity-50 border border-emerald-400/50 text-[10px] font-black text-emerald-300 inline-flex items-center justify-center gap-1"
          >
            <Download className="w-3.5 h-3.5" />
            <span>
              {isExporting
                ? '...'
                : isEn
                  ? `Export ${activeGraph.aspect}`
                  : `تصدير ${activeGraph.aspect}`}
            </span>
          </button>

          <button
            type="button"
            data-testid="director-save-project-btn"
            disabled={isSavingProject || isDirecting || isApplyingEdits || isExporting}
            onClick={() => void handleSaveProject()}
            className="px-2.5 py-2 rounded-lg bg-[#191F29] hover:bg-[#232B39] disabled:opacity-50 border border-white/[0.12] text-[10px] font-bold text-[#F4F5F7] inline-flex items-center justify-center gap-1"
          >
            <Bookmark className="w-3.5 h-3.5 text-[#F5C518]" />
            <span>{isSavingProject ? '...' : isEn ? 'Save Project' : 'حفظ المشروع'}</span>
          </button>
        </div>
      )}

      {savedProjects.length > 0 && (
        <div className="space-y-1 pt-1 border-t border-white/[0.06]">
          <div className="text-[9px] font-bold text-[#94A3B8] flex items-center gap-1">
            <ShieldCheck className="w-3 h-3 text-[#F5C518]" />
            <span>
              {isEn
                ? `Saved Productions (${savedProjects.length})`
                : `المشاريع المحفوظة (${savedProjects.length})`}
            </span>
          </div>
          <div className="max-h-24 overflow-y-auto space-y-1">
            {savedProjects.map((p) => (
              <div
                key={p.id}
                className="flex items-center justify-between gap-1.5 bg-[#090B0E] border border-white/[0.06] rounded px-2 py-1 text-[9px]"
              >
                <button
                  type="button"
                  onClick={() => void handleLoadProject(p)}
                  className="text-left truncate font-bold text-[#E2E8F0] hover:text-[#F5C518] inline-flex items-center gap-1 min-w-0"
                >
                  <FolderOpen className="w-3 h-3 shrink-0 text-[#F5C518]" />
                  <span className="truncate">
                    {p.title} ({p.aspect})
                  </span>
                </button>
                <button
                  type="button"
                  aria-label="Delete Saved Project"
                  onClick={() => handleDeleteSavedProject(p.id)}
                  className="text-[#64748B] hover:text-red-400 shrink-0"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
};
