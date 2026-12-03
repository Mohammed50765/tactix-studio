import React from 'react';
import { BookOpen, Cpu, Film, Volume2, X } from 'lucide-react';
import { getTheme } from '../engine/themes';
import { type InspectorTabId, useStudioStore } from '../store/useStudioStore';
import { AudioTab } from './tabs/AudioTab';
import { FactoryTab } from './tabs/FactoryTab';
import { LibraryTab } from './tabs/LibraryTab';
import { SceneTab } from './tabs/SceneTab';

const TABS: Array<{ id: InspectorTabId; label: string; icon: React.ReactNode }> = [
  { id: 'library', label: 'المكتبة', icon: <BookOpen className="h-3.5 w-3.5" /> },
  { id: 'scene', label: 'المشهد', icon: <Film className="h-3.5 w-3.5" /> },
  { id: 'audio', label: 'الصوت', icon: <Volume2 className="h-3.5 w-3.5" /> },
  { id: 'factory', label: 'المصنع', icon: <Cpu className="h-3.5 w-3.5" /> },
];

export const InspectorPanel: React.FC = () => {
  const {
    project,
    activeTab,
    setActiveTab,
    mobileInspectorOpen,
    setMobileInspectorOpen,
  } = useStudioStore();

  const theme = getTheme(project.themeId);

  const panelBody = (
    <div className="flex h-full flex-col bg-[#0F1311]">
      {/* Tab Bar */}
      <div className="flex items-center justify-between border-b border-[#242B27] px-3 py-2">
        <div
          className="grid flex-1 grid-cols-4 gap-1 rounded-lg bg-[#0B0D0C] p-1"
          role="tablist"
          aria-label="تبويبات المحرر"
        >
          {TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center justify-center gap-1 rounded-md py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  active
                    ? 'text-[#0B0D0C]'
                    : 'text-[#8A948E] hover:text-[#F4F7F5]'
                }`}
                style={active ? { backgroundColor: theme.accent } : undefined}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => setMobileInspectorOpen(false)}
          aria-label="إغلاق لوحة التحكم"
          className="mr-2 flex h-8 w-8 items-center justify-center rounded-lg border border-[#242B27] text-[#B5BDB8] lg:hidden"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Active Tab Content */}
      <div className="flex-1 overflow-y-auto p-4">
        {activeTab === 'library' && <LibraryTab />}
        {activeTab === 'scene' && <SceneTab />}
        {activeTab === 'audio' && <AudioTab />}
        {activeTab === 'factory' && <FactoryTab />}
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Sidebar */}
      <aside
        aria-label="لوحة أدوات الاستوديو"
        className="hidden h-full w-[380px] shrink-0 border-l border-[#242B27] lg:block"
      >
        {panelBody}
      </aside>

      {/* Mobile Collapsible Drawer */}
      {mobileInspectorOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div className="h-full w-[min(92vw,380px)] border-l border-[#242B27] bg-[#0F1311] shadow-2xl">
            {panelBody}
          </div>
          <button
            type="button"
            aria-label="إغلاق الخلفية"
            onClick={() => setMobileInspectorOpen(false)}
            className="flex-1 bg-black/60"
          />
        </div>
      )}
    </>
  );
};
