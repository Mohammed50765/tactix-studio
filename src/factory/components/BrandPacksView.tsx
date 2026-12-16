import React, { useMemo, useState } from 'react';
import { Check, Palette, Plus, Trash2, Upload } from 'lucide-react';
import { BUILTIN_BRAND_PACKS, createClientBrandPackDraft } from '../brandPacks';
import { BrandPack, ReelLanguage } from '../types';

interface BrandPacksViewProps {
  brandPacks: BrandPack[];
  activeBrandPackId: string;
  language: ReelLanguage;
  onSelectActivePack: (packId: string) => void;
  onSaveBrandPacks: (packs: BrandPack[]) => Promise<void>;
  onNotify: (msg: string) => void;
}

export const BrandPacksView: React.FC<BrandPacksViewProps> = ({
  brandPacks,
  activeBrandPackId,
  language,
  onSelectActivePack,
  onSaveBrandPacks,
  onNotify,
}) => {
  const isEn = language === 'en';
  const [editingId, setEditingId] = useState<string>(activeBrandPackId || brandPacks[0]?.id || 'maydan-obsidian-gold');

  const editingPack = useMemo(
    () => brandPacks.find((p) => p.id === editingId) ?? brandPacks[0] ?? BUILTIN_BRAND_PACKS[0]!,
    [brandPacks, editingId]
  );

  const patchEditingPack = async (patch: Partial<BrandPack>) => {
    const nextList = brandPacks.map((p) =>
      p.id === editingPack.id ? { ...p, ...patch, updatedAt: Date.now() } : p
    );
    await onSaveBrandPacks(nextList);
  };

  const handleCreateClientPack = async () => {
    const clientNum = brandPacks.filter((p) => !p.isBuiltIn).length + 1;
    const draft = createClientBrandPackDraft({
      name: isEn ? `Client Pack #${clientNum}` : `هوية عميل #${clientNum}`,
      clientLabel: isEn ? `Client #${clientNum}` : `عميل #${clientNum}`,
      handle: `@CLIENT_${clientNum}`,
    });
    const nextList = [...brandPacks, draft];
    await onSaveBrandPacks(nextList);
    setEditingId(draft.id);
    onSelectActivePack(draft.id);
    onNotify(isEn ? `Created & activated ${draft.name}` : `تم إنشاء وتفعيل حزمة «${draft.name}»`);
  };

  const handleDeleteCustomPack = async (id: string) => {
    const target = brandPacks.find((p) => p.id === id);
    if (!target || target.isBuiltIn) return;
    const nextList = brandPacks.filter((p) => p.id !== id);
    await onSaveBrandPacks(nextList);
    const fallbackId = BUILTIN_BRAND_PACKS[0]!.id;
    setEditingId(fallbackId);
    if (activeBrandPackId === id) {
      onSelectActivePack(fallbackId);
    }
    onNotify(isEn ? 'Deleted custom client pack.' : 'تم حذف حزمة العميل المخصصة.');
  };

  const handleUploadLogo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        void patchEditingPack({ logoDataUrl: reader.result });
        onNotify(isEn ? 'Client logo saved locally.' : 'تم حفظ شعار الهوية محلياً.');
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <section className="bg-[#12161D] border border-white/[0.08] rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-extrabold text-[#F4F5F7] flex items-center gap-2">
            <Palette className="w-5 h-5 text-[#F5C518]" />
            {isEn ? 'Visual Identity & Client Brand Packs' : 'حزم الهوية البصرية (ميدان + العملاء)'}
          </h1>
          <p className="text-xs text-[#94A3B8] mt-1">
            {isEn
              ? 'Switch studio, 3D pitch stripes, gold focal lines, and @handle watermarks instantly for MAYDAN or any client.'
              : 'تبديل فوري لألوان الملعب الـ 3D والخطوط والعلامة المائية (@handle) لهويتك أو لأي عميل مستقبلي بضغطة واحدة.'}
          </p>
        </div>

        <button
          type="button"
          data-testid="create-brand-pack-btn"
          onClick={() => void handleCreateClientPack()}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#F5C518] hover:bg-[#FFD60A] text-[#090B0E] text-xs font-extrabold transition-colors"
        >
          <Plus className="w-4 h-4" />
          {isEn ? 'New Client Pack' : 'إضافة هوية عميل'}
        </button>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Packs List (4 cols) */}
        <section className="lg:col-span-4 space-y-2.5">
          {brandPacks.map((pack) => {
            const isSelectedForEdit = pack.id === editingPack.id;
            const isActive = pack.id === activeBrandPackId;
            return (
              <div
                key={pack.id}
                onClick={() => setEditingId(pack.id)}
                className={`cursor-pointer rounded-xl p-3.5 border transition-colors ${
                  isSelectedForEdit
                    ? 'bg-[#171C26] border-[#F5C518]/60'
                    : 'bg-[#12161D] border-white/[0.08] hover:border-white/20'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-sm font-extrabold text-[#F4F5F7] truncate">{pack.name}</div>
                    <div className="text-[11px] font-mono-tabular text-[#94A3B8] truncate mt-0.5">
                      {pack.handle} · {pack.clientLabel}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span
                      className="w-4 h-4 rounded-sm border border-white/20"
                      style={{ backgroundColor: pack.pitchStripeEven }}
                    />
                    <span
                      className="w-4 h-4 rounded-sm border border-white/20"
                      style={{ backgroundColor: pack.accentGold }}
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 mt-3 pt-2.5 border-t border-white/[0.06]">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectActivePack(pack.id);
                      onNotify(
                        isEn
                          ? `Activated Brand Pack: ${pack.name}`
                          : `تم تفعيل الهوية النشطة: ${pack.name}`
                      );
                    }}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors ${
                      isActive
                        ? 'bg-[#F5C518] text-[#090B0E]'
                        : 'bg-[#090B0E] text-[#CBD5E1] hover:text-white border border-white/10'
                    }`}
                  >
                    {isActive && <Check className="w-3 h-3" />}
                    {isActive
                      ? isEn
                        ? 'Active'
                        : 'مفعّلة الآن'
                      : isEn
                        ? 'Activate'
                        : 'تفعيل'}
                  </button>

                  {!pack.isBuiltIn && (
                    <button
                      type="button"
                      aria-label="حذف الحزمة"
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleDeleteCustomPack(pack.id);
                      }}
                      className="p-1.5 rounded-md text-[#94A3B8] hover:text-[#FF3B30]"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </section>

        {/* Visual Token Editor & Live Swatch Card (8 cols) */}
        <section className="lg:col-span-8 bg-[#12161D] border border-white/[0.08] rounded-xl p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-white/[0.08]">
            <div>
              <h2 className="text-base font-extrabold text-[#F4F5F7]">{editingPack.name}</h2>
              <p className="text-xs text-[#94A3B8]">
                {editingPack.isBuiltIn
                  ? isEn
                    ? 'Built-in studio identity (customizable locally anytime)'
                    : 'هوية قياسية مدمجة (قابلة للتعديل والحفظ محلياً)'
                  : isEn
                    ? 'Custom white-label client pack'
                    : 'حزمة عميل مخصصة (White-Label)'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onSelectActivePack(editingPack.id)}
              className="px-3.5 py-1.5 rounded-lg bg-[#1A202B] border border-[#F5C518]/40 text-xs font-bold text-[#F5C518]"
            >
              {editingPack.id === activeBrandPackId
                ? isEn
                  ? 'Currently Applied to 3D Canvas'
                  : 'مطبّقة حالياً على الـ 3D'
                : isEn
                  ? 'Apply to 3D Canvas'
                  : 'تطبيق على اللوحة'}
            </button>
          </div>

          {/* Identity Fields */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <label className="block space-y-1">
              <span className="text-xs text-[#94A3B8]">{isEn ? 'Pack Name' : 'اسم الحزمة'}</span>
              <input
                type="text"
                value={editingPack.name}
                onChange={(e) => void patchEditingPack({ name: e.target.value })}
                className="w-full bg-[#090B0E] border border-white/10 rounded-lg px-3 py-2 text-xs text-[#F4F5F7]"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs text-[#94A3B8]">
                {isEn ? 'Watermark @Handle' : 'الوسم المائي (@Handle)'}
              </span>
              <input
                type="text"
                dir="ltr"
                value={editingPack.handle}
                onChange={(e) => void patchEditingPack({ handle: e.target.value })}
                className="w-full bg-[#090B0E] border border-white/10 rounded-lg px-3 py-2 text-xs font-mono-tabular text-[#F5C518]"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs text-[#94A3B8]">{isEn ? 'Arabic Tagline' : 'الشعار الختامي (AR)'}</span>
              <input
                type="text"
                value={editingPack.taglineAr}
                onChange={(e) => void patchEditingPack({ taglineAr: e.target.value })}
                className="w-full bg-[#090B0E] border border-white/10 rounded-lg px-3 py-2 text-xs text-[#F4F5F7]"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs text-[#94A3B8]">{isEn ? 'English Tagline' : 'الشعار الختامي (EN)'}</span>
              <input
                type="text"
                dir="ltr"
                value={editingPack.taglineEn}
                onChange={(e) => void patchEditingPack({ taglineEn: e.target.value })}
                className="w-full bg-[#090B0E] border border-white/10 rounded-lg px-3 py-2 text-xs text-[#F4F5F7]"
              />
            </label>
          </div>

          {/* Color Swatches */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {(
              [
                ['bgCanvas', isEn ? 'Backdrop' : 'خلفية الأوبسيديان'],
                ['pitchStripeEven', isEn ? 'Pitch Stripe A' : 'شريط الملعب ١'],
                ['pitchStripeOdd', isEn ? 'Pitch Stripe B' : 'شريط الملعب ٢'],
                ['accentGold', isEn ? 'Royal Accent' : 'الذهبي المحوري'],
                ['opponentSlate', isEn ? 'Opponent Slate' : 'لون الخصم الهادئ'],
                ['successColor', isEn ? 'Success Emerald' : 'لون الحل الأخضر'],
              ] as Array<[keyof BrandPack, string]>
            ).map(([field, label]) => (
              <label
                key={field}
                className="flex items-center justify-between gap-2 bg-[#090B0E] border border-white/10 rounded-lg px-3 py-2 text-xs"
              >
                <span className="text-[#CBD5E1] truncate">{label}</span>
                <input
                  type="color"
                  value={String(editingPack[field] || '#090B0E')}
                  onChange={(e) => void patchEditingPack({ [field]: e.target.value })}
                  className="w-7 h-7 rounded bg-transparent border-0 cursor-pointer"
                />
              </label>
            ))}
          </div>

          {/* Watermark Opacity & Logo Upload */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-white/[0.06] items-center">
            <label className="block space-y-1.5">
              <div className="flex items-center justify-between text-xs text-[#94A3B8]">
                <span>{isEn ? 'Watermark Opacity' : 'شفافية العلامة المائية'}</span>
                <span className="font-mono-tabular text-[#F5C518]">
                  {Math.round(editingPack.watermarkOpacity * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.08}
                max={0.85}
                step={0.02}
                value={editingPack.watermarkOpacity}
                onChange={(e) =>
                  void patchEditingPack({ watermarkOpacity: Number(e.target.value) })
                }
                className="w-full accent-[#F5C518]"
              />
            </label>

            <div className="flex items-center gap-3">
              <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#090B0E] border border-white/15 hover:border-[#F5C518]/60 text-xs font-bold text-[#F4F5F7] cursor-pointer">
                <Upload className="w-3.5 h-3.5 text-[#F5C518]" />
                {isEn ? 'Upload Client Logo PNG' : 'رفع شعار عميل (PNG)'}
                <input
                  type="file"
                  accept="image/png,image/webp,image/jpeg"
                  onChange={(e) => void handleUploadLogo(e)}
                  className="sr-only"
                />
              </label>
              {editingPack.logoDataUrl && (
                <img
                  src={editingPack.logoDataUrl}
                  alt={editingPack.name}
                  className="w-9 h-9 rounded-lg object-contain bg-[#090B0E] border border-white/10 p-1"
                />
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
