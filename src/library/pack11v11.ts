import { DEFAULT_BRAND } from '../schema/defaults';
import type { PlayerToken, ReelProject } from '../schema/projectSchema';

const NOW = 1764670000000;

function p(
  id: string,
  number: number,
  team: 'home' | 'away',
  x: number,
  y: number,
  role?: string,
  highlight?: boolean
): PlayerToken {
  return { id, number, team, x, y, role, highlight };
}

const FORMATION_433: PlayerToken[] = [
  p('h1', 1, 'home', 0.5, 0.94, 'GK'),
  p('h2', 2, 'home', 0.84, 0.78, 'RB'),
  p('h3', 4, 'home', 0.62, 0.8, 'CB'),
  p('h4', 5, 'home', 0.38, 0.8, 'CB'),
  p('h5', 3, 'home', 0.16, 0.78, 'LB'),
  p('h6', 6, 'home', 0.5, 0.62, 'CDM'),
  p('h7', 8, 'home', 0.72, 0.46, 'RCM', true),
  p('h8', 10, 'home', 0.28, 0.46, 'LCM', true),
  p('h9', 7, 'home', 0.86, 0.24, 'RW'),
  p('h10', 9, 'home', 0.5, 0.18, 'ST'),
  p('h11', 11, 'home', 0.14, 0.24, 'LW'),
  p('a1', 1, 'away', 0.5, 0.05),
  p('a2', 2, 'away', 0.22, 0.24),
  p('a3', 4, 'away', 0.42, 0.24),
  p('a4', 5, 'away', 0.58, 0.24),
  p('a5', 3, 'away', 0.78, 0.24),
  p('a6', 6, 'away', 0.36, 0.42),
  p('a7', 8, 'away', 0.64, 0.42),
];

const FORMATION_4231: PlayerToken[] = [
  p('h1', 1, 'home', 0.5, 0.94, 'GK'),
  p('h2', 2, 'home', 0.84, 0.78, 'RB'),
  p('h3', 4, 'home', 0.62, 0.8, 'CB'),
  p('h4', 5, 'home', 0.38, 0.8, 'CB'),
  p('h5', 3, 'home', 0.16, 0.78, 'LB'),
  p('h6', 6, 'home', 0.38, 0.62, 'CDM'),
  p('h7', 8, 'home', 0.62, 0.62, 'CDM'),
  p('h8', 10, 'home', 0.5, 0.42, 'CAM', true),
  p('h9', 7, 'home', 0.84, 0.36, 'RW'),
  p('h10', 11, 'home', 0.16, 0.36, 'LW'),
  p('h11', 9, 'home', 0.5, 0.2, 'ST'),
  ...FORMATION_433.slice(11),
];

export const PACK_11V11_TEMPLATES: ReelProject[] = [
  {
    id: 'tpl-11v11-433-halfspaces',
    name: 'تشكيلة 4-3-3: السيطرة على أنصاف المساحات (Half-Spaces)',
    updatedAt: NOW,
    format: '11v11',
    themeId: 'volt',
    loopSeamless: true,
    brand: { ...DEFAULT_BRAND },
    scenes: [
      {
        id: 'hs-intro',
        badge: '',
        title: '4-3-3',
        subtitle: 'كيف يسيطر غوارديولا على أنصاف المساحات',
        narrationText: 'تشكيلة أربعة ثلاثة ثلاثة... سرّها الحقيقي ليس بالأطراف، بل بأنصاف المساحات.',
        kind: 'intro_3d',
        durationMs: 3400,
        paddingMs: 350,
        players: FORMATION_433,
        events: [
          { id: 'hs-p1', type: 'pulse', startRatio: 0.3, endRatio: 0.95, x: 0.72, y: 0.46 },
        ],
      },
      {
        id: 'hs-01',
        badge: '01',
        title: 'هيكل 4-3-3 وتثبيت عرض الملعب',
        subtitle: 'الأجنحة تفتح الخط لتوسيع المسافة بين قلوب الدفاع',
        narrationText:
          'الأجنحة تلتصق بالخط الجانبي — هذا يجبر الأظهرة على الابتعاد ويفتح ممرين ذهبيين للاعبين رقم ثمانية وعشرة.',
        kind: 'tactical',
        durationMs: 4800,
        paddingMs: 350,
        players: FORMATION_433,
        events: [
          { id: 'hs-b1', type: 'formation_bands', startRatio: 0.08, endRatio: 0.94, bands: [4, 3, 3], labels: ['دفاع', 'وسط', 'هجوم'] },
          { id: 'hs-c1', type: 'callout', startRatio: 0.45, endRatio: 0.92, x: 0.72, y: 0.46, text: 'نصف المساحة', tone: 'accent' },
        ],
      },
      {
        id: 'hs-02',
        badge: '02',
        title: 'الاختراق من نصف المساحة الأيمن',
        subtitle: 'مثلث الجناح + رقم 8 + الظهير المتداخل',
        narrationText:
          'الجناح يسحب الظهير للخارج، ولاعب رقم ثمانية ينطلق بنصف المساحة يستلم التمريرة القطرية بوجهه للمرمى.',
        kind: 'tactical',
        durationMs: 5000,
        paddingMs: 350,
        players: [
          ...FORMATION_433.slice(0, 6),
          p('h7', 8, 'home', 0.72, 0.26, 'Half-Space', true),
          ...FORMATION_433.slice(7),
        ],
        events: [
          { id: 'hs-r1', type: 'run', startRatio: 0.1, endRatio: 0.45, from: { x: 0.72, y: 0.46 }, to: { x: 0.72, y: 0.26 } },
          { id: 'hs-pass1', type: 'pass', startRatio: 0.28, endRatio: 0.62, from: { x: 0.5, y: 0.62 }, to: { x: 0.72, y: 0.26 }, curveOffset: 0.14 },
          { id: 'hs-vc', type: 'vision_cone', startRatio: 0.55, endRatio: 0.92, origin: { x: 0.72, y: 0.26 }, angleDeg: -135, spreadDeg: 52, length: 0.34 },
          { id: 'hs-pass2', type: 'pass', startRatio: 0.68, endRatio: 0.96, from: { x: 0.72, y: 0.26 }, to: { x: 0.5, y: 0.14 }, curveOffset: -0.08 },
        ],
      },
      {
        id: 'hs-outro',
        badge: '',
        title: 'نصف المساحة = أخطر منطقة',
        subtitle: 'احفظ التحليل وتابعنا لتكتيك 4-2-3-1',
        narrationText: 'السيطرة على أنصاف المساحات تعطيك تفوق كامل بالملعب. احفظ التحليل للمباراة الجاية.',
        kind: 'outro',
        durationMs: 2800,
        paddingMs: 350,
        players: FORMATION_433,
        events: [],
      },
    ],
  },
  {
    id: 'tpl-11v11-4231-transitions',
    name: 'تشكيلة 4-2-3-1: التحول القاتل من الدفاع للهجوم',
    updatedAt: NOW - 1000,
    format: '11v11',
    themeId: 'obsidian_gold',
    loopSeamless: false,
    brand: { ...DEFAULT_BRAND },
    scenes: [
      {
        id: 'tr42-intro',
        badge: '',
        title: '4-2-3-1',
        subtitle: 'كيف تقتل الخصم خلال 6 ثواني بالتحول السريع',
        narrationText: 'أربعة اثنين ثلاثة واحد... أقوى تشكيلة للتحول القاتل من الدفاع للهجوم خلال ست ثواني.',
        kind: 'intro_3d',
        durationMs: 3400,
        paddingMs: 350,
        players: FORMATION_4231,
        events: [],
      },
      {
        id: 'tr42-01',
        badge: '01',
        title: 'المحور المزدوج يحمي العمق ويطلق رقم 10',
        subtitle: 'استخلاص الكرة والتمريرة الأولى العمودية',
        narrationText:
          'بمجرد استخلاص الكرة من المحور المزدوج — التمريرة الأولى تروح مباشرة لرقم عشرة بين الخطوط بدون أي تأخير.',
        kind: 'tactical',
        durationMs: 4800,
        paddingMs: 350,
        players: FORMATION_4231,
        events: [
          { id: 'tr42-b1', type: 'formation_bands', startRatio: 0.08, endRatio: 0.9, bands: [4, 2, 3, 1], labels: ['دفاع', 'محورين', 'وسط هجومي', 'مهاجم'] },
          { id: 'tr42-p1', type: 'pass', startRatio: 0.34, endRatio: 0.72, from: { x: 0.62, y: 0.62 }, to: { x: 0.5, y: 0.42 }, curveOffset: -0.08 },
          { id: 'tr42-c1', type: 'callout', startRatio: 0.55, endRatio: 0.95, x: 0.5, y: 0.42, text: 'نقطة الانطلاق', tone: 'accent' },
        ],
      },
      {
        id: 'tr42-02',
        badge: '02',
        title: 'انفجار الأجنحة والضربة القاضية',
        subtitle: 'رقم 10 يضرب المساحة خلف الظهير المتقدم',
        narrationText:
          'الجناحان ينطلقان خلف الأظهرة المتقدمة، ورقم عشرة يرسل تمريرة مقوّسة في العمق تنتهي بانفراد صريح.',
        kind: 'tactical',
        durationMs: 4800,
        paddingMs: 350,
        players: [
          ...FORMATION_4231.slice(0, 8),
          p('h9', 7, 'home', 0.78, 0.16, 'انطلاق', true),
          ...FORMATION_4231.slice(9),
        ],
        events: [
          { id: 'tr42-r1', type: 'run', startRatio: 0.08, endRatio: 0.44, from: { x: 0.84, y: 0.36 }, to: { x: 0.78, y: 0.16 } },
          { id: 'tr42-p2', type: 'pass', startRatio: 0.34, endRatio: 0.68, from: { x: 0.5, y: 0.42 }, to: { x: 0.78, y: 0.16 }, curveOffset: 0.15 },
          { id: 'tr42-s1', type: 'shot', startRatio: 0.68, endRatio: 0.96, from: { x: 0.78, y: 0.16 }, to: { x: 0.42, y: 0.04 }, curveOffset: 0.16, targetCorner: 'top_left' },
        ],
      },
      {
        id: 'tr42-outro',
        badge: '',
        title: '4-3-3 أم 4-2-3-1؟',
        subtitle: 'اكتب تشكيلتك المفضلة بالتعليقات',
        narrationText: 'أنت مع استحواذ أربعة ثلاثة ثلاثة، ولا تحولات أربعة اثنين ثلاثة واحد؟ اكتبها بالتعليقات.',
        kind: 'outro',
        durationMs: 2800,
        paddingMs: 350,
        players: FORMATION_4231,
        events: [],
      },
    ],
  },
];
