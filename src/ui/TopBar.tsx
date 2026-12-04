import React from 'react';
import {
  Download,
  Eye,
  EyeOff,
  Lightbulb,
  Mic,
  PanelLeft,
  Redo2,
  Settings,
  Trophy,
  Undo2,
} from 'lucide-react';
import { getTheme, isMaydanGoldTheme } from '../engine/themes';
import { useStudioStore } from '../store/useStudioStore';
import { PWAInstallButton } from './PWAInstallButton';

interface TopBarProps {
  onOpenExport: () => void;
  onOpenSettings: () => void;
  onOpenIdeaVault: () => void;
  onOpenMasterSeries: () => void;
  onOpenVoiceToTactic: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  onOpenExport,
  onOpenSettings,
  onOpenIdeaVault,
  onOpenMasterSeries,
  onOpenVoiceToTactic,
}) => {
  const {
    project,
    savedProjects,
    loadProject,
    setThemeId,
    showSafeZone,
    setShowSafeZone,
    canUndo,
    canRedo,
    undo,
    redo,
    mobileInspectorOpen,
    setMobileInspectorOpen,
  } = useStudioStore();

  const activeTheme = getTheme(project.themeId);
  const isMaydan = isMaydanGoldTheme(project.themeId);

  const handleToggleDualTheme = (target?: 'maydan-gold' | 'tactix-classic'): void => {
    if (target) {
      if ((target === 'maydan-gold' && isMaydan) || (target === 'tactix-classic' && !isMaydan)) {
        // Clicking the already-active pill segment still toggles on 1-click
        setThemeId(isMaydan ? 'tactix-classic' : 'maydan-gold');
      } else {
        setThemeId(target);
      }
      return;
    }
    setThemeId(isMaydan ? 'tactix-classic' : 'maydan-gold');
  };

  return (
    <header
      className="flex min-h-14 shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b px-2.5 py-1.5 sm:flex-nowrap sm:px-4"
      style={{
        backgroundColor: isMaydan ? '#080B10' : '#0F1311',
        borderColor: isMaydan ? 'rgba(234, 179, 8, 0.25)' : '#242B27',
      }}
    >
      {/* Zone 1: Brand Wordmark + Project Switcher */}
      <div className="flex min-w-0 shrink-0 items-center gap-2 sm:gap-2.5">
        <button
          type="button"
          onClick={() => setMobileInspectorOpen(!mobileInspectorOpen)}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#242B27] bg-[#161B18] text-[#F4F7F5] lg:hidden"
          aria-label="فتح أو إغلاق لوحة التحكم"
        >
          <PanelLeft className="h-4 w-4" />
        </button>

        <span className="shrink-0 whitespace-nowrap text-sm font-black tracking-tight text-[#F8FAFC] sm:text-base">
          {isMaydan ? 'ميدان' : 'تكتيكس'}{' '}
          <span style={{ color: activeTheme.accent }}>
            {isMaydan ? 'MAYDAN' : 'TACTIX'}
          </span>
        </span>

        <div className="hidden h-5 w-px bg-[#242B27] xl:block" aria-hidden="true" />

        <label className="sr-only" htmlFor="project-switcher">
          تبديل المشروع
        </label>
        <select
          id="project-switcher"
          value={project.id}
          onChange={(e) => {
            const target = savedProjects.find((p) => p.id === e.target.value);
            if (target) loadProject(target);
          }}
          className="hidden max-w-[170px] truncate rounded-lg border border-[#242B27] bg-[#141916] px-2.5 py-1.5 text-xs font-medium text-[#E4EAE6] focus:outline-none xl:block 2xl:max-w-[210px]"
          style={{ borderColor: isMaydan ? 'rgba(234, 179, 8, 0.28)' : '#242B27' }}
        >
          {savedProjects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name.replace(/\{\{|\}\}/g, '')}
            </option>
          ))}
        </select>
      </div>

      {/* Zone 2: 1-Click Dual-Theme Switcher + Idea Vault (60+) + Voice-to-Tactic + Safe Zone + Undo/Redo */}
      <div className="flex min-w-0 flex-1 items-center justify-center gap-1.5 sm:gap-2">
        {/* 1-Click Dual-Theme Toggle Pill ("ميدان الذهبي 👑" vs "الكلاسيكي ⚡") */}
        <div
          role="group"
          aria-label="مبدّل الثيم الفوري"
          data-testid="dual-theme-switcher"
          className="flex h-9 shrink-0 items-center rounded-lg border p-0.5"
          style={{
            backgroundColor: isMaydan ? '#0B0E14' : '#141916',
            borderColor: isMaydan ? 'rgba(234, 179, 8, 0.42)' : '#242B27',
          }}
        >
          <button
            type="button"
            onClick={() => handleToggleDualTheme('maydan-gold')}
            aria-pressed={isMaydan}
            data-testid="theme-btn-maydan-gold"
            title="ميدان الذهبي 👑 (Maydan Obsidian & Royal Gold)"
            className={`flex h-7 items-center gap-1 rounded-md px-2 text-[11px] font-bold whitespace-nowrap transition-all sm:px-2.5 sm:text-xs ${
              isMaydan
                ? 'bg-[#FACC15] text-[#090B10] shadow-sm'
                : 'text-[#94A3B8] hover:text-[#F8FAFC]'
            }`}
          >
            <span>ميدان الذهبي 👑</span>
          </button>
          <button
            type="button"
            onClick={() => handleToggleDualTheme('tactix-classic')}
            aria-pressed={!isMaydan}
            data-testid="theme-btn-tactix-classic"
            title="الكلاسيكي ⚡ (Classic TACTIX Lime)"
            className={`flex h-7 items-center gap-1 rounded-md px-2 text-[11px] font-bold whitespace-nowrap transition-all sm:px-2.5 sm:text-xs ${
              !isMaydan
                ? 'bg-[#C9F73A] text-[#0B0D0C] shadow-sm'
                : 'text-[#94A3B8] hover:text-[#F8FAFC]'
            }`}
          >
            <span>الكلاسيكي ⚡</span>
          </button>
        </div>

        <button
          type="button"
          data-testid="open-master-series-btn"
          onClick={onOpenMasterSeries}
          aria-label="خطة الـ 100 يوم"
          title="خطة الـ 100 يوم • موسوعة ميدان السداسي (01/100 إلى 100/100)"
          className="flex h-9 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-black whitespace-nowrap transition-colors"
          style={{
            borderColor: 'rgba(250, 204, 21, 0.6)',
            backgroundColor: 'rgba(250, 204, 21, 0.18)',
            color: '#FACC15',
          }}
        >
          <Trophy className="h-4 w-4 shrink-0" />
          <span>خطة الـ 100 يوم</span>
        </button>

        <button
          type="button"
          onClick={onOpenIdeaVault}
          aria-label="مكتبة الأفكار (60+)"
          title="مكتبة الأفكار الفيرال الجاهزة (60+ خطة ريلز)"
          className="flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-[#242B27] bg-[#141916] px-2.5 text-xs font-semibold text-[#E4EAE6] whitespace-nowrap transition-colors hover:border-[#FACC15]/50"
        >
          <Lightbulb className="h-4 w-4 shrink-0" style={{ color: activeTheme.accent }} />
          <span className="hidden sm:inline">مكتبة الأفكار</span>
        </button>

        <button
          type="button"
          onClick={onOpenVoiceToTactic}
          aria-label="بناء تكتيك بالصوت"
          title="بناء الريل التكتيكي بالصوت (Voice-to-Tactic AI)"
          className="hidden h-9 shrink-0 items-center gap-1.5 rounded-lg border border-[#242B27] bg-[#141916] px-2.5 text-xs font-semibold text-[#E4EAE6] whitespace-nowrap transition-colors hover:border-[#FACC15] md:flex"
        >
          <Mic className="h-3.5 w-3.5 shrink-0" style={{ color: activeTheme.accent }} />
          <span className="hidden lg:inline">بناء بالصوت</span>
        </button>

        <button
          type="button"
          onClick={() => setShowSafeZone(!showSafeZone)}
          aria-pressed={showSafeZone}
          aria-label="إظهار أو إخفاء دليل أمان إنستغرام"
          title="دليل أمان إنستغرام ريلز (Safe Zone)"
          className="flex h-9 shrink-0 items-center gap-1.5 rounded-lg border px-2 text-xs font-medium whitespace-nowrap transition-colors"
          style={{
            borderColor: showSafeZone ? activeTheme.accent : '#242B27',
            backgroundColor: showSafeZone
              ? isMaydan
                ? 'rgba(250, 204, 21, 0.15)'
                : 'rgba(201, 247, 58, 0.15)'
              : '#141916',
            color: showSafeZone ? activeTheme.accent : '#B5BDB8',
          }}
        >
          {showSafeZone ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
          <span className="hidden 2xl:inline">أمان IG</span>
        </button>

        <div className="hidden items-center gap-1 lg:flex">
          <button
            type="button"
            onClick={undo}
            disabled={!canUndo}
            aria-label="تراجع"
            title="تراجع (Undo)"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#242B27] bg-[#141916] text-[#D2DAD5] transition-colors hover:border-[#3B4640] disabled:opacity-35"
          >
            <Undo2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={redo}
            disabled={!canRedo}
            aria-label="إعادة"
            title="إعادة (Redo)"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#242B27] bg-[#141916] text-[#D2DAD5] transition-colors hover:border-[#3B4640] disabled:opacity-35"
          >
            <Redo2 className="h-4 w-4" />
          </button>
        </div>

        <button
          type="button"
          onClick={onOpenSettings}
          aria-label="إعدادات الصوت ومفاتيح API"
          title="إعدادات الصوت ومفاتيح API"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#242B27] bg-[#141916] text-[#B5BDB8] transition-colors hover:text-[#F4F7F5]"
        >
          <Settings className="h-4 w-4" />
        </button>

        <PWAInstallButton />
      </div>

      {/* Zone 3: Single Primary Export CTA */}
      <div className="flex shrink-0 items-center">
        <button
          type="button"
          onClick={onOpenExport}
          className="flex h-9 shrink-0 items-center gap-1.5 rounded-lg px-3 text-xs font-bold text-[#090B10] whitespace-nowrap transition-transform active:scale-95 sm:px-3.5"
          style={{ backgroundColor: activeTheme.accent }}
        >
          <Download className="h-4 w-4 shrink-0" />
          <span>تصدير MP4</span>
        </button>
      </div>
    </header>
  );
};
