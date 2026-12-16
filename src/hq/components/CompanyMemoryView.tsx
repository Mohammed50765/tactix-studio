import React, { useMemo, useState } from 'react';
import { Archive, CheckCircle2, Search, ShieldBan, Sparkles } from 'lucide-react';
import { VIRAL_FORMAT_MAP } from '../agents';
import { CompanyMemoryItem, HqLanguage } from '../types';

interface CompanyMemoryViewProps {
  lang: HqLanguage;
  memory: CompanyMemoryItem[];
}

export const CompanyMemoryView: React.FC<CompanyMemoryViewProps> = ({ lang, memory }) => {
  const [query, setQuery] = useState('');
  const [outcomeFilter, setOutcomeFilter] = useState<'all' | 'approved' | 'produced' | 'rejected'>('all');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return memory.filter((item) => {
      if (outcomeFilter !== 'all' && item.outcome !== outcomeFilter) return false;
      if (!q) return true;
      return (
        item.titleAr.toLowerCase().includes(q) ||
        item.titleEn.toLowerCase().includes(q) ||
        item.hookAr.toLowerCase().includes(q) ||
        item.hookEn.toLowerCase().includes(q) ||
        (item.reasonAr ?? '').toLowerCase().includes(q) ||
        (item.reasonEn ?? '').toLowerCase().includes(q)
      );
    });
  }, [memory, query, outcomeFilter]);

  return (
    <section className="bg-[#12141A] border border-[#D4AF37]/25 rounded-2xl p-4 sm:p-5 space-y-4">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-extrabold text-[#F5F2E8] flex items-center gap-2">
            <Archive className="w-4 h-4 text-[#D4AF37]" />
            <span>
              {lang === 'en'
                ? 'Company Memory & Anti-Repetition Vault'
                : 'أرشيف ذاكرة الشركة ومنع التكرار نهائياً'}
            </span>
          </h2>
          <p className="text-xs text-[#9CA3AF] mt-0.5">
            {lang === 'en'
              ? 'Tariq reads every produced and rejected entry before pitching a new reel so mistakes and topics never repeat.'
              : 'يقرأ طارق كل فكرة منتجة أو مرفوضة من هذا السجل قبل اقتراح أي فيديو جديد لمنع التكرار وتجنّب الأخطاء.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 sm:flex-initial">
            <Search className="w-3.5 h-3.5 text-[#8B93A1] absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
            <input
              type="text"
              data-testid="hq-memory-search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={lang === 'en' ? 'Search memory...' : 'ابحث في الأرشيف...'}
              className="min-h-[40px] ps-9 pe-3 py-1.5 rounded-xl bg-[#0A0B0E] border border-[#D4AF37]/25 text-xs text-[#F5F2E8] placeholder:text-[#6B7280] w-full sm:w-52 focus:outline-none focus:border-[#D4AF37]"
            />
          </div>

          <div className="inline-flex p-1 rounded-xl bg-[#0A0B0E] border border-white/8">
            {(
              [
                { id: 'all', label: lang === 'en' ? 'All' : 'الكل' },
                { id: 'approved', label: lang === 'en' ? 'Approved' : 'معتمد' },
                { id: 'produced', label: lang === 'en' ? 'Produced' : 'منتج' },
                { id: 'rejected', label: lang === 'en' ? 'Rejected' : 'مرفوض' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setOutcomeFilter(f.id)}
                className={`min-h-[34px] px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                  outcomeFilter === f.id
                    ? 'bg-[#D4AF37] text-[#0A0B0E]'
                    : 'text-[#9CA3AF] hover:text-white'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="p-8 text-center text-xs text-[#8B93A1] border border-dashed border-white/10 rounded-xl">
          {lang === 'en'
            ? 'No memory entries match your filter.'
            : 'لا توجد سجلات مطابقة للبحث حالياً.'}
        </div>
      ) : (
        <div className="divide-y divide-white/8 border border-white/8 rounded-xl bg-[#0A0B0E] overflow-hidden">
          {filtered.map((item) => {
            const fmt = VIRAL_FORMAT_MAP[item.format];
            return (
              <div
                key={item.id}
                data-testid={`hq-memory-row-${item.id}`}
                className="p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono-tabular">
                    {item.outcome === 'rejected' ? (
                      <span className="inline-flex items-center gap-1 font-extrabold text-[#EF4444]">
                        <ShieldBan className="w-3.5 h-3.5" />
                        {lang === 'en' ? 'REJECTED (BLOCKED)' : 'مرفوض (محظور التكرار)'}
                      </span>
                    ) : item.outcome === 'approved' ? (
                      <span className="inline-flex items-center gap-1 font-extrabold text-[#10B981]">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        {lang === 'en' ? 'APPROVED' : 'معتمد للنشر'}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 font-extrabold text-[#D4AF37]">
                        <Sparkles className="w-3.5 h-3.5" />
                        {lang === 'en' ? 'PRODUCED' : 'تم إنتاجه'}
                      </span>
                    )}
                    <span className="text-[#6B7280]">·</span>
                    <span className="text-[#9CA3AF]">{item.pitchType}</span>
                    <span className="text-[#6B7280]">·</span>
                    <span className="text-[#9CA3AF]">
                      {lang === 'en' ? fmt.shortEn : fmt.shortAr}
                    </span>
                    <span className="text-[#6B7280]">·</span>
                    <span className="text-[#D4AF37] font-bold">QA {item.qaScore}/100</span>
                  </div>

                  <p className="text-sm font-extrabold text-[#F5F2E8]">
                    {lang === 'en' ? item.titleEn : item.titleAr}
                  </p>
                  <p className="text-xs text-[#9CA3AF]">
                    {lang === 'en' ? item.hookEn : item.hookAr}
                  </p>
                  {(item.reasonAr || item.reasonEn) && (
                    <p className="text-xs text-[#FCA5A5] font-semibold">
                      {lang === 'en'
                        ? `Lesson logged: ${item.reasonEn || item.reasonAr}`
                        : `الدرس المسجّل: ${item.reasonAr || item.reasonEn}`}
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
