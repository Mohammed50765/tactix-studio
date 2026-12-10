import { BeatEndsTuple, BeatMeta, DEFAULT_BEAT_ENDS, SCENE_META, SCENE_SPLIT_RATIOS } from './beats';
import { DEFAULT_SCENE_SCRIPTS } from './ttsClient';

export type MaydanPresetId =
  | '7v7-231'
  | '5v5-121'
  | 'blind-side-001'
  | 'position-001'
  | '7v7-321';
export type AspectRatioId = '9:16' | '4:5' | '16:9';

export interface AspectRatioConfig {
  id: AspectRatioId;
  label: string;
  width: number;
  height: number;
}

export const ASPECT_RATIO_CONFIGS: Record<AspectRatioId, AspectRatioConfig> = {
  '9:16': { id: '9:16', label: '9:16 Reels', width: 1080, height: 1920 },
  '4:5': { id: '4:5', label: '4:5 Feed', width: 1080, height: 1350 },
  '16:9': { id: '16:9', label: '16:9 Wide', width: 1920, height: 1080 },
};

export const PRESET_5V5_BEAT_ENDS: BeatEndsTuple = [
  3.04,  // Phase 1 [0.00–0.08] (0:00–0:03): Contrast Hook
  7.98,  // Phase 2 [0.08–0.21] (0:03–0:08): Base 1-2-1 Structure
  12.92, // Phase 3 [0.21–0.34] (0:08–0:13): The Fatal Error — Static Freezing
  17.86, // Phase 4 [0.34–0.47] (0:13–0:18): The Secret — The Moving Diamond
  26.98, // Phase 5 [0.47–0.71] (0:18–0:27): Organized Attack — Width, Triangles & Depth
  33.82, // Phase 6 [0.71–0.89] (0:27–0:34): Defensive Danger & Transition Solution
  38.0,  // Phase 7 [0.89–1.00] (0:34–0:38): High-Save Final Rule
];

export const PRESET_5V5_SPLIT_RATIOS: number[] = [0.08, 0.21, 0.34, 0.47, 0.71, 0.89];

export const PRESET_5V5_SCENE_META: BeatMeta[] = [
  {
    index: 0,
    label: 'المرحلة 1 — الخطاف المتناقض (0:00–0:03)',
    defaultEndSec: 3.04,
    topCallout: 'سيطرة أو مرتدة! ❌',
    defaultSubtitle: 'خطة 1-2-1 بالخماسي… يا بتسيطر، يا بتاكل مرتدات!',
  },
  {
    index: 1,
    label: 'المرحلة 2 — التمركز الأساسي (0:03–0:08)',
    defaultEndSec: 7.98,
    topCallout: 'التمركز الأساسي 1-2-1 💎',
    defaultSubtitle: 'حارس، مدافع بالعمق، جناحين عالأطراف، ومهاجم محطة',
  },
  {
    index: 2,
    label: 'المرحلة 3 — الغلط القاتل: التجمّد (0:08–0:13)',
    defaultEndSec: 12.92,
    topCallout: 'الغلط القاتل: التجمّد ❌',
    defaultSubtitle: 'لما كل لاعب يثبت بمكانه… بتنقفل التمريرات وبتنكشف',
  },
  {
    index: 3,
    label: 'المرحلة 4 — السر: المعيّن المتحرّك (0:13–0:18)',
    defaultEndSec: 17.86,
    topCallout: 'السر: المعيّن المتحرّك 🎯',
    defaultSubtitle: '1-2-1 شكل بيتحرّك مع الكرة بدون ما يكسر مسافاته',
  },
  {
    index: 4,
    label: 'المرحلة 5 — الهجوم: عرض ومثلثات وعمق (0:18–0:27)',
    defaultEndSec: 26.98,
    topCallout: 'الهجوم: عرض + مثلثات ⚽',
    defaultSubtitle:
      'الجناحان يوسّعا الملعب، والمدافع يبني ويحمي الظهر. المهاجم يسحب المدافع ليفتح العمق للجناح العكسي.',
  },
  {
    index: 5,
    label: 'المرحلة 6 — خطر التحول والحل الدفاعي (0:27–0:34)',
    defaultEndSec: 33.82,
    topCallout: 'الحل الدفاعي السريع 🛡️',
    defaultSubtitle:
      'انقطعت والوسط بعيد؟ المدافع صار وحده! الأقرب يضغط، العكسي يغطّي العمق، والمدافع يؤخّر.',
  },
  {
    index: 6,
    label: 'المرحلة 7 — القاعدة الذهبية (0:34–0:38)',
    defaultEndSec: 38.0,
    topCallout: 'قاعدة 1-2-1 الذهبية 📌',
    defaultSubtitle: 'وسّع المثلث بالهجوم • ضمّ العمق بأول ثانية تحوّل',
  },
];

// Spelled-out Arabic numbers for 100% natural, glitch-free TTS pronunciation (~35–38s at 1.00x)
export const DEFAULT_5V5_SCENE_SCRIPTS: string[] = [
  'خطة واحد اثنين واحد بالخماسي… يا بتسيطر عالملعب، يا بتاكل مرتدات!',
  'التمركز: حارس، مدافع بالعمق، جناحين عالأطراف، ومهاجم محطة قدّام بمسافات متوازنة.',
  'الغلط القاتل؟ لما يتجمّد كل لاعب بمكانه… بتنقفل التمريرات وبتنكشف بأول قطع.',
  'السر؟ واحد اثنين واحد مو رسمة ثابتة… معيّن بيتحرّك مع الكرة بدون ما يكسر مسافاته.',
  'بالهجوم: الجناحان يوسّعا العرض لتكوين مثلثات، المدافع يبني ويحمي الظهر، والمهاجم يسحب آخر مدافع ليفتح العمق للمساحة البعيدة.',
  'انقطعت والوسط بعيد؟ المدافع انعزل! الحل: الأقرب يضغط، العكسي يغطّي العمق، المدافع يؤخّر، والمهاجم يقفل التمريرة.',
  'تذكّرها قبل حجزك: وسّع المثلث بالهجوم، وضمّ العمق بأول ثانية تحوّل!',
];

// =========================================================================
// PROJECT 001 — MAYDAN — BLIND-SIDE MOVEMENT — REEL 001 (34.0s, 6 Scenes)
// =========================================================================
export const PRESET_BLINDSIDE_BEAT_ENDS: BeatEndsTuple = [
  3.0,  // Scene 01 (00:00–00:03): THE HOOK
  8.0,  // Scene 02 (00:03–00:08): THE POSITION
  14.0, // Scene 03 (00:08–00:14): THE TIMING
  21.0, // Scene 04 (00:14–00:21): THE DIAGONAL MOVEMENT
  27.0, // Scene 05 (00:21–00:27): PASS INTO SPACE
  34.0, // Scene 06 (00:27–00:34): PAYOFF
];

export const PRESET_BLINDSIDE_SPLIT_RATIOS: number[] = [0.09, 0.24, 0.41, 0.62, 0.79];

export const PRESET_BLINDSIDE_SCENE_META: BeatMeta[] = [
  {
    index: 0,
    label: 'المشهد 1 — الهوك (00:00–00:03)',
    defaultEndSec: 3.0,
    topCallout: 'قريب منك… بس مو منتبه إلك!',
    defaultSubtitle: 'المدافع قريب منك؟ فيك تفلت منه بدون مراوغة!',
  },
  {
    index: 1,
    label: 'المشهد 2 — الموقع (00:03–00:08)',
    defaultEndSec: 8.0,
    topCallout: 'الموقع يصنع الفرق',
    defaultSubtitle: 'خليك بموقع خارج اتجاه انتباهه، وراقب حركة الكرة.',
  },
  {
    index: 2,
    label: 'المشهد 3 — التوقيت (00:08–00:14)',
    defaultEndSec: 14.0,
    topCallout: 'لا تتحرك مبكراً',
    defaultSubtitle: 'لا تنطلق بكير… استنى اللحظة اللي ينشغل فيها بالكرة.',
  },
  {
    index: 3,
    label: 'المشهد 4 — الانطلاق القطري (00:14–00:21)',
    defaultEndSec: 21.0,
    topCallout: 'الانطلاق القطري',
    defaultSubtitle: 'غيّر مسارك وانطلق قطرياً نحو المساحة.',
  },
  {
    index: 4,
    label: 'المشهد 5 — مرّر للمساحة (00:21–00:27)',
    defaultEndSec: 27.0,
    topCallout: 'مرّر للمساحة',
    defaultSubtitle: 'وخلي زميلك يمرر قدّامك، مو لمكانك الحالي.',
  },
  {
    index: 5,
    label: 'المشهد 6 — النتيجة (00:27–00:34)',
    defaultEndSec: 34.0,
    topCallout: 'المكان + التوقيت = مساحة',
    defaultSubtitle: 'هيك بتسبق الرقابة بالتوقيت والمكان، مو بالسرعة!',
  },
];

export const DEFAULT_BLINDSIDE_SCENE_SCRIPTS: string[] = [
  'المدافع قريب منك؟ فيك تفلت منه بدون مراوغة!',
  'خليك بموقع خارج اتجاه انتباهه، وراقب حركة الكرة.',
  'لا تنطلق بكير… استنى اللحظة اللي ينشغل فيها بالكرة.',
  'غيّر مسارك وانطلق قطرياً نحو المساحة.',
  'وخلي زميلك يمرر قدّامك، مو لمكانك الحالي.',
  'هيك بتسبق الرقابة بالتوقيت والمكان، مو بالسرعة!',
];

export const DEFAULT_BLINDSIDE_PUBLISH_META = {
  projectCode: 'MAYDAN — BLIND-SIDE MOVEMENT — REEL 001',
  coverHeadline: 'فلت من الرقابة بدون مراوغة!',
  pinnedComment: 'عندك زميل بيضل واقف تحت رقابة المدافع؟ شاركه هالفكرة.',
  caption: `مو كل مرة لازم تراوغ حتى تتخلص من الرقابة.

أحياناً موقعك خارج اتجاه انتباه المدافع، وتوقيت انطلاقتك، بيصنعوا لك مساحة كاملة.

راقب المدافع، اختَر اللحظة، وخلي التمريرة للمساحة.

المكان + التوقيت = مساحة ⚽

ابعتها لزميلك اللي بيضل تحت الرقابة.

#كرة_القدم #تكتيك_كرة_القدم #ذكاء_كروي #MAYDAN`,
};

// =========================================================================
// MAYDAN — POSITION INTELLIGENCE — EPISODE 001 (30.0s, 6 Scenes)
// Series: MAYDAN — POSITION INTELLIGENCE LAB (Episode 01 / 11)
// Topic: Defensive Midfielder / Pivot (#6) — Cover Shadow Escape & 45° Half-Turn
// =========================================================================
export const PRESET_POSITION001_BEAT_ENDS: BeatEndsTuple = [
  2.5,  // Scene 1 (0:00.0–0:02.5): Scroll-Stop Hook
  9.0,  // Scene 2 (0:02.5–0:09.0): Consequence + Share Mirror
  15.5, // Scene 3 (0:09.0–0:15.5): Reveal #1 — Cover Shadow Escape
  22.5, // Scene 4 (0:15.5–0:22.5): Reveal #2 — 45° Half-Turn Line Break
  26.0, // Scene 5 (0:22.5–0:26.0): Rapid Save Card (Pause + Save Trigger)
  30.0, // Scene 6 (0:26.0–0:30.0): Polarized Debate + Follow Anchor
];

export const PRESET_POSITION001_SPLIT_RATIOS: number[] = [0.083, 0.30, 0.517, 0.75, 0.867];

export const PRESET_POSITION001_SCENE_META: BeatMeta[] = [
  {
    index: 0,
    label: 'المشهد 1 — الهوك (0:00.0–0:02.5)',
    defaultEndSec: 2.5,
    topCallout: 'يطلب الكرة.. لكنه ميت تكتيكياً ❌',
    defaultSubtitle: 'يطلب الكرة.. لكنه ميت تكتيكياً!',
  },
  {
    index: 1,
    label: 'المشهد 2 — فخّ ظل التغطية والمرتدة (0:02.5–0:09.0)',
    defaultEndSec: 9.0,
    topCallout: 'فخّ ظل التغطية ❌',
    defaultSubtitle:
      'المشكلة؟ واقف بـ «ظل التغطية» خلف المهاجم.. لو المدافع مررله بتتقطع وتنقلب مرتدة، ولو ما مررله بيصرخ: ليش ما عطيتني؟',
  },
  {
    index: 2,
    label: 'المشهد 3 — الخروج من الظل (0:09.0–0:15.5)',
    defaultEndSec: 15.5,
    topCallout: '1. امسح الملعب قبل التمريرة',
    defaultSubtitle:
      'شوف الارتكاز الذكي وين بيوقف قبل التمريرة: مسح سريع للملعب.. وخطوتين للجانب، بيخرج من الظل الأحمر وبيفتح ممر نظيف.',
  },
  {
    index: 3,
    label: 'المشهد 4 — زاوية 45° والتمريرة الحاسمة (0:15.5–0:22.5)',
    defaultEndSec: 22.5,
    topCallout: '3. استلام بزاوية 45°',
    defaultSubtitle:
      'وما بيستلم ووجهه لمرماه.. بيفتح زاويته 45 درجة، بيكسر لاعبين بلمسة، وبيمرّر فوراً للأمام للمهاجم أو الجناح الفاضي!',
  },
  {
    index: 4,
    label: 'المشهد 5 — قاعدة رقم 6 (0:22.5–0:26.0)',
    defaultEndSec: 26.0,
    topCallout: 'قاعدة رقم 6 (احفظها):',
    defaultSubtitle: 'قاعدة رقم 6: امسح قبل التمريرة.. اخرج من الظل.. استلم بـ 45 درجة ومرّر للأمام.',
  },
  {
    index: 5,
    label: 'المشهد 6 — نقاش السداسي (0:26.0–0:30.0)',
    defaultEndSec: 30.0,
    topCallout: 'تحت الضغط العالي:\nيثبت بالنص 🆚 ينزل بين المدافعين؟',
    defaultSubtitle:
      'سؤال للّاعبين: تحت الضغط العالي، الأصح رقم 6 يثبت بالنص ولا ينزل بين المدافعين؟',
  },
];

export const DEFAULT_POSITION001_SCENE_SCRIPTS: string[] = [
  'يطلب الكرة.. لكنه ميت تكتيكياً!',
  'المشكلة؟ واقف بـ «ظل التغطية» خلف المهاجم.. لو المدافع مررله بتتقطع وتنقلب مرتدة، ولو ما مررله بيصرخ: ليش ما عطيتني؟',
  'شوف الارتكاز الذكي وين بيوقف قبل التمريرة: مسح سريع للملعب.. وخطوتين للجانب، بيخرج من الظل الأحمر وبيفتح ممر نظيف.',
  'وما بيستلم ووجهه لمرماه.. بيفتح زاويته 45 درجة، بيكسر لاعبين بلمسة، وبيمرّر فوراً للأمام للمهاجم أو الجناح الفاضي!',
  'قاعدة رقم 6: امسح قبل التمريرة.. اخرج من الظل.. استلم بـ 45 درجة ومرّر للأمام.',
  'سؤال للّاعبين: تحت الضغط العالي، الأصح رقم 6 يثبت بالنص ولا ينزل بين المدافعين؟',
];

export const DEFAULT_POSITION001_SCENE_PROMPTS: string[] = [
  'Scene 1 (0:00.0–0:02.5) — Full 6v6 on existing dark obsidian pitch using existing circular 3D discs (#1,#4,#5,#6,#7,#9 gold vs #1,#4,#5,#7,#8,#9 opponent) and 3D football. Low-angle sightline behind #4; Opp #9 presses #4 casting a sharp translucent red cover-shadow cone over #6. #6 pulses a gold ring that turns into a red X at 0:00.8. STRICTLY NO humans or living creatures.',
  'Scene 2 (0:02.5–0:09.0) — Smooth crane-up to mid-diagonal view showing full 6v6 collapse. #4 forces pass into red shadow; Opp #9 and #8 snap inward, intercept at 0:05.0, and launch a fast red counter-attack arrow toward Home #1 while #4/#5 are caught out of shape and #7/#9 are stranded ahead. Crisp 0.3s rewind at 0:08.7 resets all 12 discs cleanly.',
  'Scene 3 (0:09.0–0:15.5) — High diagonal 60° view of full 6v6 reset before the pass. Thin gold 180° radar scan arc sweeps behind #6. #6 slides two tactical paces laterally right outside Opp #9 red cover shadow. Instantly, a bright glowing green passing corridor opens cleanly between #4 and #6 while #7 holds right width and #9 pins the defense.',
  'Scene 4 (0:15.5–0:22.5) — Steady 1.00x tactical framing as #4 fires pass along green lane. #6 opens directional indicator to 45° half-turn (green 45° arc), bypasses both pressing Opp #9 and #8 in one smooth touch as red pressure dissolves, and threads a glowing green forward pass to #7 with #9 making a diagonal box run. Corner badge 01 / 11.',
  'Scene 5 (0:22.5–0:26.0) — Clean 90° top-down overhead view of existing 6v6 pitch softly dimmed, spotlighting #6 in the center of the 2-1-2 shape with 3 sequential symbols (gold radar arc, green lateral step arrow, green 45° forward pass arrow toward #7/#9) below the stacked Arabic save card.',
  'Scene 6 (0:26.0–0:30.0) — Wide cinematic hold on full 6v6 pitch under opponent high press. Path A (gold arrow shifting inside central midfield pocket) vs Path B (white-silver arrow dropping back between defenders #4 and #5). Safe-zone series bar (24% above bottom): MAYDAN  •  EP 01 / 11  •  NEXT: EP 02.',
];

export const DEFAULT_POSITION001_PUBLISH_META: MaydanPublishMeta = {
  projectCode: 'MAYDAN — POSITION INTELLIGENCE — EPISODE 001',
  seriesLabel: 'MAYDAN — POSITION INTELLIGENCE LAB (Episode 01 / 11 · 6v6)',
  coverHeadline: 'ميت تكتيكياً ❌ — ذكاء رقم 6',
  pinnedComment:
    'الحلقة 01 من 11 كانت عن الارتكاز (#6) ♟️ اكتبوا لنا المركز اللي بدكم نفكّك أسراره بالحلقة 02: صانع اللعب (#10) ولا المهاجم (#9) ولا الجناح؟ 👇',
  hashtags: '#تكتيك_كرة_القدم #لاعب_الارتكاز #سداسي #تحليل_تكتيكي #ذكاء_تكتيكي #MAYDAN',
  scenePrompts: DEFAULT_POSITION001_SCENE_PROMPTS,
  audioNotes:
    'Clean natural 1.00x Arabic voiceover + 6 timed SFX cues only (no synthesized background music loop) for smooth playback and export.',
  caption: `90% من خسارة الكرة بوسط الملعب ما بتبدأ عند اللمسة.. بتبدأ قبلها بثانيتين.

بالحلقة الأولى (01/11) من سلسلة مختبر ذكاء المراكز (MAYDAN Position Intelligence Lab) فكّكنا دور لاعب الارتكاز (#6) على أرضية السداسي (6v6): وين يوقف بعيد عن «ظل التغطية»، كيف يستلم بزاوية 45 درجة، وكيف يمرّر للأمام ويكسر ضغط الفريق الخصم بلمسة وحدة.

احفظ القاعدة للحجز الجاي، وابعثها للاعب الوسط بفريقك ♟️

برأيك تحت الضغط العالي: الأصح إن رقم 6 يثبت بالنص ويفتح زاوية تمرير للأمام، ولا ينزل بين المدافعين؟ 👇

#تكتيك_كرة_القدم #لاعب_الارتكاز #سداسي #تحليل_تكتيكي #ذكاء_تكتيكي #MAYDAN`,
};

// =========================================================================
// NEW EPISODE: "سر خطة 3-2-1 — تكتيك السباعي" (7v7, 42.0s, 5 scenes)
// Standalone editable project — existing presets remain 100% untouched.
// =========================================================================

export const PRESET_7V7_321_BEAT_ENDS: BeatEndsTuple = [
  3.0, // Scene 1 (00:00–00:03): Anti-Skip Hook — "3-2-1 غلط ❌"
  11.0, // Scene 2 (00:03–00:11): The Pain / Diagnosis — Isolated Striker + Exhausted Midfield
  28.0, // Scene 3 (00:11–00:28): The Genius Twist — Live Shape Morph (3-2-1 -> 2-3-1)
  37.0, // Scene 4 (00:28–00:37): The Mirror Rule — Save Trigger ("قاعدة الميزان")
  42.0, // Scene 5 (00:37–00:42): Viral Share & Comment Ending + MAYDAN Mark
];

export const PRESET_7V7_321_SPLIT_RATIOS: [number, number, number, number] = [
  3.0 / 42.0,
  11.0 / 42.0,
  28.0 / 42.0,
  37.0 / 42.0,
];

export const PRESET_7V7_321_SCENE_META: BeatMeta[] = [
  {
    index: 0,
    label: 'المشهد 1 — الهوك (0:00–0:03)',
    defaultEndSec: 3.0,
    topCallout: '3-2-1 غلط ❌',
    defaultSubtitle:
      'أغلب فرق السباعي بتلعب 3-2-1 غلط... وبسبب غلطة واحدة بيخسروا وسط الملعب.',
  },
  {
    index: 1,
    label: 'المشهد 2 — التشخيص والألم (0:03–0:11)',
    defaultEndSec: 11.0,
    topCallout: '3 مدافعين على خط واحد ❌',
    defaultSubtitle:
      'لما الثلاثة اللي ورا يوقفوا على خط واحد، مهاجمك بيموت لحاله قدام، ولاعبي الوسط بينقطع نفسهم بعد عشر دقائق.',
  },
  {
    index: 2,
    label: 'المشهد 3 — التحوّل الذكي 3-2-1 ← 2-3-1 (0:11–0:28)',
    defaultEndSec: 28.0,
    topCallout: '3-2-1  ←  2-3-1',
    defaultSubtitle:
      'السر؟ خطة 3-2-1 لازم تختفي أول ما تمسك الكرة! الظهير اللي جهة الكرة بيطلع جناح فوراً، والظهير الثاني بيقفل للداخل جنب قلب الدفاع عشان ظهرك ما ينكشف. وبالوسط: واحد بيدخل مهاجم ثاني، والثاني بيثبت يمسك المرتدة.',
  },
  {
    index: 3,
    label: 'المشهد 4 — قاعدة الميزان (0:28–0:37)',
    defaultEndSec: 37.0,
    topCallout: 'قاعدة الميزان ⚖️',
    defaultSubtitle:
      'احفظها لفريقك بجملتين: ظهير يطلع، الثاني يقفل... وسط يدخل، الثاني يثبت.',
  },
  {
    index: 4,
    label: 'المشهد 5 — سؤال التعليقات والختام (0:37–0:42)',
    defaultEndSec: 42.0,
    topCallout: '3-2-1  أم  2-3-1 ؟',
    defaultSubtitle:
      'ابعتها لظهير فريقك اللي بيطلع وما بيرجع، واكتبلي بالتعليقات: بالسباعي بتفضل 3-2-1 ولا 2-3-1؟',
  },
];

export const DEFAULT_7V7_321_SCENE_SCRIPTS: string[] = [
  'أغلب فرق السباعي بتلعب 3-2-1 غلط... وبسبب غلطة واحدة بيخسروا وسط الملعب.',
  'لما الثلاثة اللي ورا يوقفوا على خط واحد، مهاجمك بيموت لحاله قدام، ولاعبي الوسط بينقطع نفسهم بعد عشر دقائق.',
  'السر؟ خطة 3-2-1 لازم تختفي أول ما تمسك الكرة! الظهير اللي جهة الكرة بيطلع جناح فوراً، والظهير الثاني بيقفل للداخل جنب قلب الدفاع عشان ظهرك ما ينكشف. وبالوسط: واحد بيدخل مهاجم ثاني، والثاني بيثبت يمسك المرتدة.',
  'احفظها لفريقك بجملتين: ظهير يطلع، الثاني يقفل... وسط يدخل، الثاني يثبت.',
  'ابعتها لظهير فريقك اللي بيطلع وما بيرجع، واكتبلي بالتعليقات: بالسباعي بتفضل 3-2-1 ولا 2-3-1؟',
];

export const DEFAULT_7V7_321_SCENE_PROMPTS: string[] = [
  'Scene 1 (00:00–00:03) — 7v7 3-2-1 vs opponent 7v7 on existing dark obsidian pitch. Immediate red lock-line across the 3 flat defenders (LB–CB–RB) with crisp red ❌ pulse. Top callout: "3-2-1 غلط ❌".',
  'Scene 2 (00:03–00:11) — 3 flat defenders stay frozen on back line. Lone striker surrounded by 3 opponents with red warning ring + "مهاجم معزول" tag (00:05). Long back-and-forth double-headed exhaustion arrows under LM & RM + "إرهاق الوسط" tag (00:08).',
  'Scene 3 (00:11–00:28) — Live shape morph 3-2-1 -> 2-3-1 in brand gold. Ball moves right: RB sprints up right touchline (00:15) creating 2v1, LB tucks inside next to CB with gold shield link (00:18), RM surges into box as second striker (00:22), LM holds central anchor ring (00:25), followed by a crisp 0.5s hold.',
  'Scene 4 (00:28–00:37) — Brief 0.4s reset to 3-2-1 then exact left-side mirror balance ("قاعدة الميزان"): LB pushes up as left winger, RB tucks beside CB, LM enters box, RM anchors center. Lower-middle safe-zone golden rule: "ظهير يطلع ← الثاني يقفل" / "وسط يدخل ← الثاني يثبت".',
  'Scene 5 (00:37–00:42) — Highlight pushed-up fullback with golden pulse, clean closing prompt "3-2-1  أم  2-3-1 ؟", and smooth transition to MAYDAN closing mark.',
];

export const DEFAULT_7V7_321_PUBLISH_META: MaydanPublishMeta = {
  projectCode: 'MAYDAN — سر خطة 3-2-1 (7v7)',
  seriesLabel: 'MAYDAN — 7v7 TACTICAL LAB · سر خطة 3-2-1',
  coverHeadline: '3-2-1 غلط ❌ — سر السباعي',
  pinnedComment:
    'بالسباعي (7v7) بتفضل تبدأ بـ 3-2-1 وتتحول لـ 2-3-1 بالهجوم، ولا بتلعب 2-3-1 من البداية؟ اكتب رأيك 👇',
  hashtags: '#تكتيك_كرة_القدم #سباعي #خطة_3_2_1 #خطة_2_3_1 #تحليل_تكتيكي #MAYDAN',
  scenePrompts: DEFAULT_7V7_321_SCENE_PROMPTS,
  audioNotes:
    'Natural 1.00x Arabic voiceover + clean timed pitch SFX cues only (music-free for crisp delivery and smooth export).',
  caption: `أغلب فرق السباعي بتخسر وسط الملعب مو لأن لياقتهم ضعيفة… لأن الثلاثة اللي ورا واقفين على خط واحد!

السر بخطة 3-2-1 إن شكلها لازم يختفي أول ما تمسك الكرة وتتحوّل فوراً لـ 2-3-1:
• ظهير جهة الكرة يطلع جناح ← الظهير الثاني يقفل جنب قلب الدفاع
• وسط يدخل مهاجم ثاني ← الوسط الثاني يثبت يمسك المرتدة

احفظ القاعدة وابعثها لظهير فريقك اللي بيطلع وما بيرجع 😅👇
برأيك بالسباعي: 3-2-1 أم 2-3-1؟

#تكتيك_كرة_القدم #سباعي #خطة_3_2_1 #خطة_2_3_1 #تحليل_تكتيكي #MAYDAN`,
};

export interface MaydanPublishMeta {
  projectCode: string;
  seriesLabel?: string;
  coverHeadline: string;
  pinnedComment: string;
  caption: string;
  hashtags?: string;
  scenePrompts?: string[];
  audioNotes?: string;
}

export interface MaydanPresetConfig {
  id: MaydanPresetId;
  selectLabel: string;
  headerTitle: string;
  exportSlug: string;
  pitchFormat: '7v7' | '5v5';
  defaultTotalDurationSec: number;
  defaultBeatEnds: BeatEndsTuple;
  splitRatios: number[];
  scenes: BeatMeta[];
  shortChipLabels: string[];
  defaultScripts: string[];
  defaultSubtitlesText: string;
  publishMeta?: MaydanPublishMeta;
}

export const MAYDAN_PRESETS: Record<MaydanPresetId, MaydanPresetConfig> = {
  '7v7-231': {
    id: '7v7-231',
    selectLabel: 'خطة السباعي 2-3-1 (40 ثانية)',
    headerTitle: 'استوديو خطة 2-3-1',
    exportSlug: 'maydan-7v7-231',
    pitchFormat: '7v7',
    defaultTotalDurationSec: 40.0,
    defaultBeatEnds: [...DEFAULT_BEAT_ENDS],
    splitRatios: [...SCENE_SPLIT_RATIOS],
    scenes: SCENE_META,
    shortChipLabels: [
      '1 · 2-3-1',
      '2 · جامدة',
      '3 · هجوم',
      '4 · مثلثات',
      '5 · 3 ضد 2',
      '6 · الأطراف',
    ],
    defaultScripts: [...DEFAULT_SCENE_SCRIPTS],
    defaultSubtitlesText: SCENE_META.map((m) => m.defaultSubtitle).join('\n'),
  },
  '5v5-121': {
    id: '5v5-121',
    selectLabel: 'خطة الخماسي 1-2-1 — المعيّن المتحرّك (38 ثانية)',
    headerTitle: 'خطة الخماسي 1-2-1 — المعيّن المتحرّك',
    exportSlug: 'maydan-5v5-121-moving-diamond',
    pitchFormat: '5v5',
    defaultTotalDurationSec: 38.0,
    defaultBeatEnds: [...PRESET_5V5_BEAT_ENDS],
    splitRatios: [...PRESET_5V5_SPLIT_RATIOS],
    scenes: PRESET_5V5_SCENE_META,
    shortChipLabels: [
      '1 · الخطاف',
      '2 · التمركز',
      '3 · التجمّد',
      '4 · المتحرّك',
      '5 · الهجوم',
      '6 · التحوّل',
      '7 · القاعدة',
    ],
    defaultScripts: [...DEFAULT_5V5_SCENE_SCRIPTS],
    defaultSubtitlesText: PRESET_5V5_SCENE_META.map((m) => m.defaultSubtitle).join('\n'),
  },
  'blind-side-001': {
    id: 'blind-side-001',
    selectLabel: 'MAYDAN — BLIND-SIDE MOVEMENT — REEL 001 (34 ثانية)',
    headerTitle: 'MAYDAN — BLIND-SIDE MOVEMENT — REEL 001',
    exportSlug: 'maydan-blind-side-movement-reel-001',
    pitchFormat: '7v7',
    defaultTotalDurationSec: 34.0,
    defaultBeatEnds: [...PRESET_BLINDSIDE_BEAT_ENDS],
    splitRatios: [...PRESET_BLINDSIDE_SPLIT_RATIOS],
    scenes: PRESET_BLINDSIDE_SCENE_META,
    shortChipLabels: [
      '1 · الهوك',
      '2 · الموقع',
      '3 · التوقيت',
      '4 · القطري',
      '5 · المساحة',
      '6 · النتيجة',
    ],
    defaultScripts: [...DEFAULT_BLINDSIDE_SCENE_SCRIPTS],
    defaultSubtitlesText: PRESET_BLINDSIDE_SCENE_META.map((m) => m.defaultSubtitle).join('\n'),
    publishMeta: DEFAULT_BLINDSIDE_PUBLISH_META,
  },
  'position-001': {
    id: 'position-001',
    selectLabel: 'MAYDAN — POSITION INTELLIGENCE — EPISODE 001 (30 ثانية)',
    headerTitle: 'MAYDAN — POSITION INTELLIGENCE — EPISODE 001',
    exportSlug: 'maydan-position-intelligence-ep001',
    pitchFormat: '7v7',
    defaultTotalDurationSec: 30.0,
    defaultBeatEnds: [...PRESET_POSITION001_BEAT_ENDS],
    splitRatios: [...PRESET_POSITION001_SPLIT_RATIOS],
    scenes: PRESET_POSITION001_SCENE_META,
    shortChipLabels: [
      '1 · الهوك',
      '2 · الظل',
      '3 · الخروج',
      '4 · زاوية 45°',
      '5 · القاعدة',
      '6 · النقاش',
    ],
    defaultScripts: [...DEFAULT_POSITION001_SCENE_SCRIPTS],
    defaultSubtitlesText: PRESET_POSITION001_SCENE_META.map((m) => m.defaultSubtitle).join('\n'),
    publishMeta: DEFAULT_POSITION001_PUBLISH_META,
  },
  '7v7-321': {
    id: '7v7-321',
    selectLabel: 'سر خطة 3-2-1 — تكتيك السباعي (42 ثانية)',
    headerTitle: 'سر خطة 3-2-1 — تكتيك السباعي',
    exportSlug: 'maydan-7v7-321-secret',
    pitchFormat: '7v7',
    defaultTotalDurationSec: 42.0,
    defaultBeatEnds: [...PRESET_7V7_321_BEAT_ENDS],
    splitRatios: [...PRESET_7V7_321_SPLIT_RATIOS],
    scenes: PRESET_7V7_321_SCENE_META,
    shortChipLabels: [
      '1 · الهوك',
      '2 · الألم',
      '3 · التحوّل',
      '4 · الميزان',
      '5 · النقاش',
    ],
    defaultScripts: [...DEFAULT_7V7_321_SCENE_SCRIPTS],
    defaultSubtitlesText: PRESET_7V7_321_SCENE_META.map((m) => m.defaultSubtitle).join('\n'),
    publishMeta: DEFAULT_7V7_321_PUBLISH_META,
  },
};

export const PRESET_LIST: MaydanPresetConfig[] = [
  MAYDAN_PRESETS['7v7-231'],
  MAYDAN_PRESETS['5v5-121'],
  MAYDAN_PRESETS['blind-side-001'],
  MAYDAN_PRESETS['position-001'],
  MAYDAN_PRESETS['7v7-321'],
];
