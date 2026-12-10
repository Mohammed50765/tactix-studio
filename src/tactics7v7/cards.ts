export type PhaseId = 'intro' | '01' | '02' | '03' | '04' | '05' | '06';

export interface TacticCard {
  id: PhaseId;
  badge: string;
  jumpLabel: string;
  category: string;
  startSec: number;
  endSec: number;
  headlineWhite: string;
  headlineGold: string;
  /** True when the gold phrase appears first on the RTL right side (e.g. Intro) */
  goldFirst?: boolean;
  subtitle: string;
  voiceoverText: string;
}

export const TOTAL_DURATION_SEC = 33.0;
export const DEFAULT_HANDLE = '@yourhandle';
export const DEFAULT_VOICE_SPEED = 1.12;

export const DEFAULT_TACTIC_CARDS: TacticCard[] = [
  {
    id: 'intro',
    badge: '',
    jumpLabel: 'Intro',
    category: 'تكتيك السباعي 7v7',
    startSec: 0.0,
    endSec: 2.5,
    headlineGold: 'تكتيك السباعي',
    headlineWhite: '2-3-1',
    goldFirst: true,
    subtitle: 'كيف تفوز بالبطولة بدون عشوائية ⚽🔥',
    voiceoverText: 'خطة وحدة بالسباعي… بتخنق أي خصم قدامك.',
  },
  {
    id: '01',
    badge: '01',
    jumpLabel: '01',
    category: 'المشكلة',
    startSec: 2.5,
    endSec: 7.0,
    headlineWhite: 'الكل ورا',
    headlineGold: 'الكرة 😂',
    subtitle: '10 لاعبين بمتر مربع… ونص الملعب فاضي للخصم',
    voiceoverText: 'المشكلة الأولى: الكل ورا الطوبة! عشرة لاعبين بمتر مربع، وسايبين الملعب كله للخصم.',
  },
  {
    id: '02',
    badge: '02',
    jumpLabel: '02',
    category: 'التشكيلة الذهبية',
    startSec: 7.0,
    endSec: 12.0,
    headlineWhite: 'الأساس:',
    headlineGold: '2-3-1',
    subtitle: 'مدافعَين، ارتكاز، جناحين… ومهاجم محطة',
    voiceoverText: 'التأسيس الصح: خطة اتنين تلاتة واحد. مدافعَين أمان، ارتكاز بالعمق، جناحين طايرين، ومهاجم محطة.',
  },
  {
    id: '03',
    badge: '03',
    jumpLabel: '03',
    category: 'الهجوم',
    startSec: 12.0,
    endSec: 17.5,
    headlineWhite: 'بتتحوّل',
    headlineGold: 'لـ 2-1-3',
    subtitle: 'الأجنحة تفتح عالخط… والمدافعين ممنوع يطلعوا سوا ⚠️',
    voiceoverText: 'وقت الهجوم، بتتحول اتنين واحد تلاتة. الأجنحة تفتح عالخط فوراً. وخط أحمر: المدافعين ممنوع يطلعوا سوا!',
  },
  {
    id: '04',
    badge: '04',
    jumpLabel: '04',
    category: 'الدفاع',
    startSec: 17.5,
    endSec: 23.0,
    headlineWhite: 'ارجعوا',
    headlineGold: 'بـ 3 ثواني',
    subtitle: 'الأجنحة تقفل الأطراف… وصاحبنا اللي واقف قدام، الكلام إلك 😅',
    voiceoverText: 'انقطعت الكرة؟ ارتداد سريع خلال تلات ثواني لـ اربعة واحد واحد. وصاحبنا الجناح اللي لساته واقف يتفرج فوق؟ الكلام إلك!',
  },
  {
    id: '05',
    badge: '05',
    jumpLabel: '05',
    category: 'سرّ البطولات',
    startSec: 23.0,
    endSec: 28.0,
    headlineWhite: 'الجناح',
    headlineGold: 'العكسي',
    subtitle: 'الكرة يمين؟ الجناح اليسار يدخل كمهاجم ثاني فوراً 🎯',
    voiceoverText: 'سر الفوز: الكرة عاليمين؟ الجناح اليسار LW بيدخل كمهاجم تاني عالعكسي. والنتيجة؟ قول مضمون.',
  },
  {
    id: '06',
    badge: '06',
    jumpLabel: '06',
    category: 'الورقة الأخيرة',
    startSec: 28.0,
    endSec: 33.0,
    headlineWhite: 'خسرانين',
    headlineGold: 'آخر دقيقتين؟',
    subtitle: 'اقلبها 1-3-2 واضغط عالي… احفظها لفريقك قبل المباراة 🏆',
    voiceoverText: 'خسرانين بآخر دقيقتين؟ اقلبوها واحد تلاتة اتنين واضغطوا بكل الملعب. احفظ اللوحة لرجالك قبل المباراة!',
  },
];

export function cloneDefaultCards(): TacticCard[] {
  return DEFAULT_TACTIC_CARDS.map((card) => ({ ...card }));
}

export function getActiveCard(timeSec: number, cards: TacticCard[] = DEFAULT_TACTIC_CARDS): TacticCard {
  const clamped = Math.max(0, Math.min(TOTAL_DURATION_SEC, timeSec));
  for (const card of cards) {
    if (clamped >= card.startSec && clamped < card.endSec) {
      return card;
    }
  }
  return cards[cards.length - 1] ?? DEFAULT_TACTIC_CARDS[DEFAULT_TACTIC_CARDS.length - 1]!;
}
