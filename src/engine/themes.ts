import type { BrandConfig, DualThemeMode, ThemeId } from '../schema/projectSchema';

export interface BrandTheme {
  id: ThemeId;
  nameAr: string;
  nameEn: string;
  stageBg: string;
  dotGrid: string;
  pitchLine2D: string;
  pitchLine3D: string;
  accent: string;
  accentSecondary: string;
  accentRgb: [number, number, number];
  opponentFill: string;
  opponentStroke: string;
  ballColor: string;
  textPrimary: string;
  textMuted: string;
  danger: string;
  success: string;
  surfaceUi: string;
  borderUi: string;
}

export const DUAL_THEME_STORAGE_KEY = 'tactix_dual_theme_v1';

const MAYDAN_GOLD_SPEC: Omit<BrandTheme, 'id' | 'nameAr' | 'nameEn'> = {
  stageBg: '#090B10',
  dotGrid: '#151923',
  pitchLine2D: 'rgba(250, 204, 21, 0.18)',
  pitchLine3D: 'rgba(250, 204, 21, 0.24)',
  accent: '#FACC15',
  accentSecondary: '#EAB308',
  accentRgb: [250, 204, 21],
  opponentFill: '#11151C',
  opponentStroke: '#94A3B8',
  ballColor: '#FFFFFF',
  textPrimary: '#F8FAFC',
  textMuted: '#94A3B8',
  danger: '#F43F5E',
  success: '#10B981',
  surfaceUi: '#0B0E14',
  borderUi: 'rgba(234, 179, 8, 0.4)',
};

const TACTIX_CLASSIC_SPEC: Omit<BrandTheme, 'id' | 'nameAr' | 'nameEn'> = {
  stageBg: '#0B0D0C',
  dotGrid: '#222724',
  pitchLine2D: '#4E5450',
  pitchLine3D: '#6B736E',
  accent: '#C9F73A',
  accentSecondary: '#E7FF8A',
  accentRgb: [201, 247, 58],
  opponentFill: '#101311',
  opponentStroke: '#B5BDB8',
  ballColor: '#FFFFFF',
  textPrimary: '#F4F7F5',
  textMuted: '#8A948E',
  danger: '#FF455E',
  success: '#C9F73A',
  surfaceUi: '#121614',
  borderUi: '#242B27',
};

export const THEMES: Record<ThemeId, BrandTheme> = {
  'maydan-gold': {
    id: 'maydan-gold',
    nameAr: 'ميدان الذهبي 👑',
    nameEn: 'Maydan Obsidian & Royal Gold',
    ...MAYDAN_GOLD_SPEC,
  },
  'tactix-classic': {
    id: 'tactix-classic',
    nameAr: 'الكلاسيكي ⚡',
    nameEn: 'Classic TACTIX Lime',
    ...TACTIX_CLASSIC_SPEC,
  },
  volt: {
    id: 'volt',
    nameAr: 'فولت تكتيكي',
    nameEn: 'Volt Tactical',
    ...TACTIX_CLASSIC_SPEC,
  },
  obsidian_gold: {
    id: 'obsidian_gold',
    nameAr: 'أوبسيديان ذهبي',
    nameEn: 'Obsidian Gold',
    ...MAYDAN_GOLD_SPEC,
  },
  euro_cyan: {
    id: 'euro_cyan',
    nameAr: 'يورو سماوي',
    nameEn: 'Euro Cyan',
    stageBg: '#080D14',
    dotGrid: '#18222C',
    pitchLine2D: '#465868',
    pitchLine3D: '#667E94',
    accent: '#38BDF8',
    accentSecondary: '#BAE6FD',
    accentRgb: [56, 189, 248],
    opponentFill: '#0E1621',
    opponentStroke: '#B3C2D1',
    ballColor: '#FFFFFF',
    textPrimary: '#F2F8FC',
    textMuted: '#8599AC',
    danger: '#FB5670',
    success: '#38BDF8',
    surfaceUi: '#0E1722',
    borderUi: '#1E2D3D',
  },
  red_alert: {
    id: 'red_alert',
    nameAr: 'إنذار أحمر',
    nameEn: 'Red Alert',
    stageBg: '#0D080A',
    dotGrid: '#26181B',
    pitchLine2D: '#59454A',
    pitchLine3D: '#7A6066',
    accent: '#FF3B5C',
    accentSecondary: '#FDA4AF',
    accentRgb: [255, 59, 92],
    opponentFill: '#160E11',
    opponentStroke: '#C9B9BD',
    ballColor: '#FFFFFF',
    textPrimary: '#FAF4F5',
    textMuted: '#9E888D',
    danger: '#FF3B5C',
    success: '#4ADE80',
    surfaceUi: '#160E11',
    borderUi: '#2F1F23',
  },
};

export const THEME_LIST: BrandTheme[] = [
  THEMES['maydan-gold'],
  THEMES['tactix-classic'],
  THEMES.euro_cyan,
  THEMES.red_alert,
];

export function isMaydanGoldTheme(id: ThemeId | string | undefined): boolean {
  return id === 'maydan-gold' || id === 'obsidian_gold';
}

export function resolveDualThemeMode(id: ThemeId | string | undefined): DualThemeMode {
  return isMaydanGoldTheme(id) ? 'maydan-gold' : 'tactix-classic';
}

export function loadPersistedDualTheme(): DualThemeMode {
  if (typeof window === 'undefined') return 'maydan-gold';
  try {
    const raw = window.localStorage.getItem(DUAL_THEME_STORAGE_KEY);
    if (raw === 'tactix-classic' || raw === 'volt') return 'tactix-classic';
    if (raw === 'maydan-gold' || raw === 'obsidian_gold') return 'maydan-gold';
    return 'maydan-gold';
  } catch {
    return 'maydan-gold';
  }
}

export function savePersistedDualTheme(mode: DualThemeMode): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(DUAL_THEME_STORAGE_KEY, mode);
  } catch {
    // Ignore storage errors in private browsing
  }
}

export function applyDualThemeBrandDefaults(
  brand: BrandConfig,
  mode: DualThemeMode
): BrandConfig {
  if (mode === 'maydan-gold') {
    const isClassicDefaultAr =
      !brand.brandNameAr || brand.brandNameAr === 'خُطّة' || brand.brandNameAr === 'تكتيكس';
    const isClassicDefaultEn =
      !brand.brandNameEn || brand.brandNameEn === 'TACTIX';
    const isClassicDefaultHandle =
      !brand.igHandle || brand.igHandle === '@tactix.football';
    return {
      ...brand,
      brandNameAr: isClassicDefaultAr ? 'ميدان' : brand.brandNameAr,
      brandNameEn: isClassicDefaultEn ? 'MAYDAN • 6v6' : brand.brandNameEn,
      igHandle: isClassicDefaultHandle ? '@maydan.6v6' : brand.igHandle,
      promoCtaText:
        !brand.promoCtaText ||
        (brand.showMaydanPlug !== true &&
          brand.promoCtaText.includes('رتّب فريقك السداسي'))
          ? 'احفظ الريل وشاركه مع فريقك قبل المباراة الجاية'
          : brand.promoCtaText,
      showMaydanPlug: brand.showMaydanPlug ?? false,
      maydanPlugText:
        brand.maydanPlugText || 'رتّب فريقك السداسي مجاناً على تطبيق ميدان • الرابط بالبايو',
    };
  }

  const isMaydanDefaultAr = brand.brandNameAr === 'ميدان';
  const isMaydanDefaultEn = brand.brandNameEn === 'MAYDAN • 6v6';
  const isMaydanDefaultHandle = brand.igHandle === '@maydan.6v6';
  return {
    ...brand,
    brandNameAr: isMaydanDefaultAr ? 'خُطّة' : brand.brandNameAr,
    brandNameEn: isMaydanDefaultEn ? 'TACTIX' : brand.brandNameEn,
    igHandle: isMaydanDefaultHandle ? '@tactix.football' : brand.igHandle,
  };
}

export function getTheme(id: ThemeId): BrandTheme {
  return THEMES[id] ?? THEMES['maydan-gold'];
}
