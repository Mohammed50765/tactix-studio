import { AgentId, AgentProfile, HqFormatId, HqPitchType } from './types';

export const HQ_AGENTS: AgentProfile[] = [
  {
    id: 'tariq',
    nameAr: 'طارق',
    nameEn: 'Tariq',
    roleAr: 'مدير النمو والبيانات',
    roleEn: 'Growth & Algorithm Lead',
    bioAr: 'يحلّل توجيه الـ CEO أو ذاكرة الشركة وأرقام إنستغرام لبناء زاوية الانتشار الأقوى.',
    bioEn: 'Analyzes CEO briefs, memory, and Instagram metrics to lock the highest-reach viral angle.',
    accentHex: '#D4AF37',
    stageNumber: 1,
  },
  {
    id: 'samer',
    nameAr: 'كابتن سامر',
    nameEn: 'Coach Samer',
    roleAr: 'المحلل التكتيكي',
    roleEn: 'Small-Sided Tactical Analyst',
    bioAr: 'يصمّم الخطة التكتيكية الواقعية لملاعب 5v5 إلى 8v8 بدقة تموضع وتحرك حقيقية.',
    bioEn: 'Designs authentic small-sided tactical plans (5v5–8v8) with exact pitch geometry.',
    accentHex: '#10B981',
    stageNumber: 1,
  },
  {
    id: 'karim',
    nameAr: 'د. كريم',
    nameEn: 'Dr. Karim',
    roleAr: 'خبير علم نفس المشاهد',
    roleEn: 'Audience Psychologist',
    bioAr: 'يصوغ الهوك النفسي الحاد الذي يوقف التمرير ويفجّر المشاركات والجدل.',
    bioEn: 'Engineers scroll-stopping psychological hooks that spark shares and debate.',
    accentHex: '#F59E0B',
    stageNumber: 2,
  },
  {
    id: 'zain',
    nameAr: 'زين',
    nameEn: 'Zain',
    roleAr: 'كاتب الهوك والإيقاع',
    roleEn: 'Viral Hook & Scriptwriter',
    bioAr: 'يقسّم الخطة إلى مشاهد شبابية واثقة ملتزماً بتوجيه الـ CEO وحلقة ربط سلسة.',
    bioEn: 'Turns the tactical plan into confident scene-by-scene scripts with seamless loops.',
    accentHex: '#EAB308',
    stageNumber: 2,
  },
  {
    id: 'laith',
    nameAr: 'ليث',
    nameEn: 'Laith',
    roleAr: 'محرّر اللغة البشرية',
    roleEn: 'Humanizer & Anti-AI Editor',
    bioAr: 'يشطب أي لغة آلية ويحوّل كل مشهد إلى أسلوب ملاعب حيّ بإشارات أداء صوتي.',
    bioEn: 'Eliminates robotic phrasing and sharpens every scene into live turf voice.',
    accentHex: '#34D399',
    stageNumber: 2,
  },
  {
    id: 'omar',
    nameAr: 'عمر',
    nameEn: 'Omar',
    roleAr: 'مخرج الـ 3D والكاميرا',
    roleEn: '3D & Camera Director',
    bioAr: 'يولّد مصفوفة المشاهد الموحدة (Unified Scenes JSON) بفيزياء الكرة الطويلة وزوايا الكاميرا.',
    bioEn: 'Directs Unified Scenes JSON with lofted ball physics and dynamic 3D camera cuts.',
    accentHex: '#D4AF37',
    stageNumber: 3,
  },
  {
    id: 'rami',
    nameAr: 'رامي',
    nameEn: 'Rami',
    roleAr: 'مصمم الموشن والـ VFX',
    roleEn: 'Motion & VFX Artist',
    bioAr: 'يرسم ظل التغطية ومناطق الضغط والمساحة والأسهم المنحنية وتأثير ترجيع الزمن.',
    bioEn: 'Crafts cover shadows, pressure/space zones, curved arrows, and rewind effects.',
    accentHex: '#F59E0B',
    stageNumber: 3,
  },
  {
    id: 'fadi',
    nameAr: 'فادي',
    nameEn: 'Fadi',
    roleAr: 'المدقق القاسي (QA)',
    roleEn: 'Executive QA Gatekeeper',
    bioAr: 'يقيّم السكربت ومشاهد الـ 3D فعلياً من 100 ويرفض ويعيد التصحيح تلقائياً تحت 88.',
    bioEn: 'Audits both script and 3D scenes out of 100 and forces real regeneration below 88.',
    accentHex: '#EF4444',
    stageNumber: 4,
  },
  {
    id: 'bassel',
    nameAr: 'باسل',
    nameEn: 'Bassel',
    roleAr: 'مهندس الصوت والنشر',
    roleEn: 'Audio SFX & Publishing Lead',
    bioAr: 'يولّد الصوت النهائي الفعلي لكل مشهد عبر TTS ويربط توقيت الـ 3D بمدة الصوت الدقيقة.',
    bioEn: 'Generates real per-scene TTS audio, locks 3D timing to actual audio duration, and packs publishing assets.',
    accentHex: '#10B981',
    stageNumber: 5,
  },
];

export const HQ_AGENT_MAP: Record<AgentId, AgentProfile> = HQ_AGENTS.reduce(
  (acc, agent) => {
    acc[agent.id] = agent;
    return acc;
  },
  {} as Record<AgentId, AgentProfile>
);

export interface ViralFormatMeta {
  id: HqFormatId;
  labelAr: string;
  labelEn: string;
  shortAr: string;
  shortEn: string;
  goalAr: string;
  goalEn: string;
}

export const VIRAL_FORMATS: ViralFormatMeta[] = [
  {
    id: 'tactical_breakdown',
    labelAr: 'كسر الخطط (Tactical Breakdown)',
    labelEn: 'Tactical Breakdown',
    shortAr: 'كسر الخطط',
    shortEn: 'Breakdown',
    goalAr: 'كسر خطة شهيرة بحل مباشر وسريع خلال خطوات عملية.',
    goalEn: 'Crack popular small-sided shapes in sharp practical steps.',
  },
  {
    id: 'pitch_roast',
    labelAr: 'فضايح ومواقف الحجز (Pitch Roasts)',
    labelEn: 'Relatable Pitch Roasts',
    shortAr: 'فضايح الحجز',
    shortEn: 'Pitch Roast',
    goalAr: 'تمثيل أغبى خطأ بملاعب الحجز بأسلوب ساخر لتفجير المشاركات.',
    goalEn: 'Roast classic Sunday-league blunders to explode group-chat shares.',
  },
  {
    id: 'iq_freeze_test',
    labelAr: 'اختبار الذكاء بـ 3 ثواني (IQ Freeze Test)',
    labelEn: '3-Second IQ Freeze Test',
    shortAr: 'اختبار الذكاء',
    shortEn: 'IQ Freeze',
    goalAr: 'تجميد ذكي مع خيارات (A, B, C) لإجبار المشاهد عالإعادة والجدال.',
    goalEn: 'Freeze-frame decision test with A/B/C options to drive replays and debate.',
  },
  {
    id: 'pro_hot_take',
    labelAr: 'محاكاة النجوم والجدل (Pro-to-Turf)',
    labelEn: 'Pro-to-Turf & Hot Takes',
    shortAr: 'نجوم وجدل',
    shortEn: 'Pro & Hot Take',
    goalAr: 'تطبيق حركة نجم عالمي بالسباعي أو طرح رأي كروي جدلي يشعل التعليقات.',
    goalEn: 'Translate pro moves to small-sided turf or spark spicy tactical debates.',
  },
];

export const VIRAL_FORMAT_MAP: Record<HqFormatId, ViralFormatMeta> = VIRAL_FORMATS.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<HqFormatId, ViralFormatMeta>
);

export const HQ_PITCH_OPTIONS: HqPitchType[] = ['5v5', '6v6', '7v7', '8v8'];
