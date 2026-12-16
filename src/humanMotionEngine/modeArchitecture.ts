import { MaydanProductionMode, ProductionModeDescriptor } from './types';

export const MAYDAN_PRODUCTION_MODES: ProductionModeDescriptor[] = [
  {
    id: 'tactical-disc',
    labelAr: 'وضع الأقراص التكتيكية',
    labelEn: 'Tactical Disc Mode',
    descriptionAr: 'محرك MAYDAN التكتيكي الأساسي للأقراص — محفوظ ويعمل بشكل مستقل في التبويبات الرئيسية.',
    descriptionEn: 'Primary MAYDAN tactical disc engine — preserved independently in the main studio tabs.',
    implementedInHumanEngine: false,
    available: true,
    statusTagAr: 'الاستوديو الأساسي',
    statusTagEn: 'Primary Studio',
  },
  {
    id: 'human-player',
    labelAr: 'وضع اللاعب البشري 3D',
    labelEn: 'Human Player Mode',
    descriptionAr: 'محرك Babylon.js للشخصيات البشرية المهيكلة (GLB/glTF) والتحريك الهيكلي ونظام الحركة الكروية.',
    descriptionEn: 'Babylon.js rigged human football character engine with skeletal clips, GLB/glTF loading & locomotion.',
    implementedInHumanEngine: true,
    available: true,
    statusTagAr: 'نشط ومفعّل',
    statusTagEn: 'Active Mode',
  },
  {
    id: 'hybrid',
    labelAr: 'الوضع الهجين (قريباً)',
    labelEn: 'Hybrid Mode (Reserved)',
    descriptionAr: 'معمارية محجوزة للمرحلة القادمة لدمج الأقراص مع الشخصيات البشرية — غير مفعّل حالياً.',
    descriptionEn: 'Reserved future compatibility architecture — disc conversion and hybrid mixing are intentionally deferred.',
    implementedInHumanEngine: false,
    available: false,
    statusTagAr: 'محجوز للمستقبل',
    statusTagEn: 'Future Phase',
  },
];

export function resolveProductionModeDescriptor(
  mode: MaydanProductionMode
): ProductionModeDescriptor {
  return (
    MAYDAN_PRODUCTION_MODES.find((entry) => entry.id === mode) ??
    MAYDAN_PRODUCTION_MODES[1]!
  );
}

/**
 * Architectural guardrail: Human Motion Engine executes ONLY Human Player Mode.
 * Disc conversion and Hybrid mixing are explicitly blocked until a future phase.
 */
export function assertHumanPlayerModeActive(mode: MaydanProductionMode): void {
  if (mode !== 'human-player') {
    throw new Error(
      `Unsupported mode "${mode}" inside Human Motion Engine: only "human-player" is active in this phase.`
    );
  }
}
