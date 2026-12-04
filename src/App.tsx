import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { IdeaVaultModal } from './components/IdeaVaultModal';
import { MasterSeriesModal } from './components/MasterSeriesModal';
import { VoiceToTacticModal } from './components/VoiceToTacticModal';
import { StudioProvider, useStudioStore } from './store/useStudioStore';
import { ExportModal } from './ui/ExportModal';
import { InspectorPanel } from './ui/InspectorPanel';
import { SettingsModal } from './ui/SettingsModal';
import { StageCanvas } from './ui/StageCanvas';
import { TimelineBar } from './ui/TimelineBar';
import { TopBar } from './ui/TopBar';

const ToastRack: React.FC = () => {
  const { toasts, dismissToast } = useStudioStore();
  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed bottom-24 left-4 z-50 flex max-w-sm flex-col gap-2"
    >
      {toasts.map((t) => (
        <div
          key={t.id}
          role={t.tone === 'error' ? 'alert' : 'status'}
          className={`pointer-events-auto flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-xs font-medium shadow-xl ${
            t.tone === 'error'
              ? 'border-[#FF455E]/50 bg-[#1B1013] text-[#FDA4AF]'
              : t.tone === 'success'
              ? 'border-[#C9F73A]/40 bg-[#121913] text-[#E4F7AE]'
              : 'border-[#242B27] bg-[#141916] text-[#E4EAE6]'
          }`}
        >
          <span>{t.message}</span>
          <button
            type="button"
            onClick={() => dismissToast(t.id)}
            aria-label="إغلاق التنبيه"
            className="shrink-0 opacity-70 hover:opacity-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
};

const OfflineBanner: React.FC = () => {
  const [online, setOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const onOnline = (): void => setOnline(true);
    const onOffline = (): void => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  if (online) return null;

  return (
    <div className="bg-[#2B2210] px-4 py-1.5 text-center text-xs font-medium text-[#F3E5AB]">
      وضع عدم الاتصال — جميع القوالب، المعاينة، وتصدير MP4 المحلي تعمل بدون إنترنت.
    </div>
  );
};

const StudioShell: React.FC = () => {
  const [exportOpen, setExportOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [ideaVaultOpen, setIdeaVaultOpen] = useState(false);
  const [masterSeriesOpen, setMasterSeriesOpen] = useState(false);
  const [voiceTacticOpen, setVoiceTacticOpen] = useState(false);
  const [vaultRefreshKey, setVaultRefreshKey] = useState(0);

  return (
    <div dir="rtl" className="flex h-dvh w-dvw flex-col overflow-hidden bg-[#0B0D0C] text-[#F4F7F5]">
      <OfflineBanner />
      <TopBar
        onOpenExport={() => setExportOpen(true)}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenIdeaVault={() => setIdeaVaultOpen(true)}
        onOpenMasterSeries={() => setMasterSeriesOpen(true)}
        onOpenVoiceToTactic={() => setVoiceTacticOpen(true)}
      />

      <main className="flex min-h-0 flex-1 overflow-hidden">
        <InspectorPanel />
        <StageCanvas />
      </main>

      <TimelineBar />

      <ExportModal open={exportOpen} onClose={() => setExportOpen(false)} />
      <SettingsModal open={settingsOpen} onClose={() => setSettingsOpen(false)} />
      <IdeaVaultModal
        key={vaultRefreshKey}
        open={ideaVaultOpen}
        onClose={() => setIdeaVaultOpen(false)}
      />
      <MasterSeriesModal
        open={masterSeriesOpen}
        onClose={() => setMasterSeriesOpen(false)}
        onLegacyIdeasRewritten={() => setVaultRefreshKey((k) => k + 1)}
      />
      <VoiceToTacticModal open={voiceTacticOpen} onClose={() => setVoiceTacticOpen(false)} />
      <ToastRack />
    </div>
  );
};

export default function App(): React.ReactElement {
  return (
    <StudioProvider>
      <StudioShell />
    </StudioProvider>
  );
}
