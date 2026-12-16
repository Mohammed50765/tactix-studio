import { BrandPack } from './types';

export const BUILTIN_BRAND_PACKS: BrandPack[] = [
  {
    id: 'maydan-obsidian-gold',
    name: 'ميدان الملكي — الأسود والذهبي (60-30-10)',
    clientLabel: 'MAYDAN Official',
    handle: '@Maydan.tactics',
    taglineAr: 'استوديو التحليل التكتيكي الفاخر',
    taglineEn: 'Luxury Tactical Broadcast',
    bgCanvas: '#090B0E',
    surfacePanel: '#12161D',
    pitchStripeEven: '#11161F',
    pitchStripeOdd: '#171E2A',
    pitchLineColor: 'rgba(226, 232, 240, 0.44)',
    accentGold: '#F5C518',
    accentGlow: '#FFD60A',
    opponentSlate: '#94A3B8',
    errorColor: '#FF3B30',
    successColor: '#34C759',
    watermarkOpacity: 0.34,
    isBuiltIn: true,
    updatedAt: 1700000000000,
  },
  {
    id: 'maydan-emerald-night',
    name: 'ميدان الليلي — عشب داكن وذهب',
    clientLabel: 'MAYDAN Field Drills',
    handle: '@Maydan.tactics',
    taglineAr: 'تطبيقات الملعب السداسي والسباعي',
    taglineEn: 'Small-Sided Field Mastery',
    bgCanvas: '#070A09',
    surfacePanel: '#0F1614',
    pitchStripeEven: '#0A2216',
    pitchStripeOdd: '#0E2D1E',
    pitchLineColor: 'rgba(226, 232, 240, 0.56)',
    accentGold: '#F5C518',
    accentGlow: '#FFD60A',
    opponentSlate: '#475569',
    errorColor: '#FF3B30',
    successColor: '#34C759',
    watermarkOpacity: 0.34,
    isBuiltIn: true,
    updatedAt: 1700000000000,
  },
  {
    id: 'client-academy-royal',
    name: 'قالب عميل — أكاديمية احترافية (White-Label)',
    clientLabel: 'Academy Client Pack',
    handle: '@academy.pro',
    taglineAr: 'تطوير اللاعبين والوعي التكتيكي',
    taglineEn: 'Elite Academy Breakdown',
    bgCanvas: '#080B10',
    surfacePanel: '#111620',
    pitchStripeEven: '#0E131B',
    pitchStripeOdd: '#141B26',
    pitchLineColor: 'rgba(148, 163, 184, 0.38)',
    accentGold: '#EAB308',
    accentGlow: '#FDE047',
    opponentSlate: '#64748B',
    errorColor: '#FF3B30',
    successColor: '#22C55E',
    watermarkOpacity: 0.42,
    isBuiltIn: true,
    updatedAt: 1700000000000,
  },
];

export function resolveActiveBrandPack(
  packs: readonly BrandPack[],
  activeId?: string
): BrandPack {
  const pool = packs.length > 0 ? packs : BUILTIN_BRAND_PACKS;
  if (activeId) {
    const found = pool.find((p) => p.id === activeId);
    if (found) return found;
  }
  return pool[0] ?? BUILTIN_BRAND_PACKS[0]!;
}

export function createClientBrandPackDraft(base?: Partial<BrandPack>): BrandPack {
  const id = `brand-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  return {
    id,
    name: base?.name?.trim() || 'حزمة عميل جديدة',
    clientLabel: base?.clientLabel?.trim() || 'Client Brand',
    handle: base?.handle?.trim() || '@client.fc',
    taglineAr: base?.taglineAr?.trim() || 'تحليل تكتيكي مخصص',
    taglineEn: base?.taglineEn?.trim() || 'Custom Tactical Breakdown',
    bgCanvas: base?.bgCanvas || '#090B0E',
    surfacePanel: base?.surfacePanel || '#12161D',
    pitchStripeEven: base?.pitchStripeEven || '#0E1116',
    pitchStripeOdd: base?.pitchStripeOdd || '#13171E',
    pitchLineColor: base?.pitchLineColor || 'rgba(138, 148, 166, 0.36)',
    accentGold: base?.accentGold || '#F5C518',
    accentGlow: base?.accentGlow || '#FFD60A',
    opponentSlate: base?.opponentSlate || '#475569',
    errorColor: base?.errorColor || '#FF3B30',
    successColor: base?.successColor || '#34C759',
    watermarkOpacity: typeof base?.watermarkOpacity === 'number' ? base.watermarkOpacity : 0.38,
    logoDataUrl: base?.logoDataUrl,
    isBuiltIn: false,
    updatedAt: Date.now(),
  };
}
