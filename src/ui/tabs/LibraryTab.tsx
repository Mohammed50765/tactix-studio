import React, { useMemo, useState } from 'react';
import { ListPlus, Play, Search } from 'lucide-react';
import { getTheme } from '../../engine/themes';
import { type TemplateCategory, filterTemplates } from '../../library/index';
import { getTotalDurationMs } from '../../schema/projectSchema';
import { useStudioStore } from '../../store/useStudioStore';

const CATEGORIES: Array<{ id: TemplateCategory; label: string }> = [
  { id: 'all', label: 'الكل' },
  { id: '6v6', label: 'السداسي 6v6' },
  { id: 'positions', label: 'المراكز' },
  { id: 'viral', label: 'تحديات فايرال' },
  { id: '11v11', label: '11v11' },
];

export const LibraryTab: React.FC = () => {
  const { project, loadTemplate, addToBatchQueue, setMobileInspectorOpen } = useStudioStore();
  const [category, setCategory] = useState<TemplateCategory>('all');
  const [search, setSearch] = useState('');

  const theme = getTheme(project.themeId);
  const filtered = useMemo(() => filterTemplates(category, search), [category, search]);

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h2 className="text-sm font-bold text-[#F4F7F5]">مكتبة التكتيكات والمراكز</h2>
        <p className="mt-1 text-xs text-[#8A948E]">
          16 قالب ريلز عربي جاهز للتحميل الفوري أو الإضافة إلى الإنتاج الدفعي.
        </p>
      </div>

      {/* Search */}
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-[#6F7A74]" />
        <label htmlFor="library-search" className="sr-only">
          بحث في مكتبة التكتيكات
        </label>
        <input
          id="library-search"
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="ابحث عن خطة، مركز، رقم 10، 4-3-3..."
          className="w-full rounded-lg border border-[#242B27] bg-[#141916] py-2 pr-9 pl-3 text-xs text-[#F4F7F5] placeholder-[#6F7A74] focus:border-[#C9F73A] focus:outline-none"
        />
      </div>

      {/* Category Segmented Filter */}
      <div className="flex flex-wrap gap-1 rounded-lg bg-[#0B0D0C] p-1">
        {CATEGORIES.map((cat) => {
          const active = category === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => setCategory(cat.id)}
              className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                active ? 'text-[#0B0D0C] font-bold' : 'text-[#8A948E] hover:text-[#F4F7F5]'
              }`}
              style={active ? { backgroundColor: theme.accent } : undefined}
            >
              {cat.label}
            </button>
          );
        })}
      </div>

      {/* Template List */}
      <div className="flex flex-col divide-y divide-[#1E2420] border-t border-[#1E2420]">
        {filtered.length === 0 ? (
          <div className="py-8 text-center text-xs text-[#8A948E]">
            لا توجد قوالب مطابقة للبحث الحالي.
          </div>
        ) : (
          filtered.map((entry) => {
            const tpl = entry.project;
            const totalSec = (getTotalDurationMs(tpl) / 1000).toFixed(1);
            return (
              <div key={tpl.id} className="flex flex-col gap-2 py-3.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="text-xs font-bold leading-relaxed text-[#F4F7F5]">
                      {tpl.name}
                    </h3>
                    <div className="mt-1 flex items-center gap-2 text-[11px] text-[#8A948E]">
                      <span>{entry.categoryLabelAr}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular">{tpl.format}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular">{tpl.scenes.length} مشاهد</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular">{totalSec}s</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      loadTemplate(tpl);
                      setMobileInspectorOpen(false);
                    }}
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-bold text-[#0B0D0C] transition-opacity hover:opacity-90"
                    style={{ backgroundColor: theme.accent }}
                  >
                    <Play className="h-3.5 w-3.5" />
                    <span>فتح في الاستوديو</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => addToBatchQueue([tpl])}
                    title="إضافة لطابور التصدير الدفعي"
                    aria-label={`إضافة ${tpl.name} إلى الدفعة`}
                    className="flex items-center gap-1 rounded-lg border border-[#242B27] bg-[#141916] px-2.5 py-1.5 text-xs font-medium text-[#D0D8D3] hover:border-[#3A443E]"
                  >
                    <ListPlus className="h-3.5 w-3.5" />
                    <span>للدفعة</span>
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
