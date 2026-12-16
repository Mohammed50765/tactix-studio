import { BeatEndsTuple, BeatMeta, DEFAULT_BEAT_ENDS, SCENE_META, SCENE_SPLIT_RATIOS } from './beats';
import { DEFAULT_SCENE_SCRIPTS } from './ttsClient';

export type MaydanPresetId =
  | '7v7-231'
  | '5v5-121'
  | 'blind-side-001'
  | 'position-001'
  | '7v7-321'
  | '7v7-break-231'
  | '8v8-331'
  | 'fc-viral-3roles'
  | 'build-out-331'
  | 'sideline-trap-6v6'
  | 'pedri-vs-bellingham';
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

// =========================================================================
// NEW EPISODE: "خطة الثماني 3-3-1 (8v8)" (30.0s, 8 scenes, exact 8v8)
// Standalone editable project inside MAYDAN Classic Episodes — existing
// 5v5, 6v6, and 7v7 presets remain 100% untouched.
// =========================================================================

export const PRESET_8V8_331_BEAT_ENDS: BeatEndsTuple = [
  3.0,  // Scene 1 (0:00–0:03): الهوك (Hook) — pulsing red center danger zone + 2 penetrators
  7.0,  // Scene 2 (0:03–0:07): الغلط الشائع (3-2-2) — huge gap + 3v2 counter
  10.0, // Scene 3 (0:07–0:10): الانتقال إلى الحل (3-3-1) — gold structured morph + spacing lines
  14.0, // Scene 4 (0:10–0:14): قاعدة الدفاع (3 لاعبين) — anchor CB + RB attack + LB cover + X warning
  18.0, // Scene 5 (0:14–0:18): سر الخطة بالوسط (3 لاعبين) — CDM control halo + passing triangles
  22.0, // Scene 6 (0:18–0:22): الهجوم واستغلال المساحة (مهاجم 1) — ST pull + midfield through-ball shot
  26.0, // Scene 7 (0:22–0:26): التحوّل الدفاعي (5-1-1) — wingers sprint back into impenetrable 5-man wall
  30.0, // Scene 8 (0:26–0:30): الخاتمة (CTA) — panoramic pitch + MAYDAN center circle + comment choices
];

export const PRESET_8V8_331_SPLIT_RATIOS: number[] = [
  3.0 / 30.0,
  7.0 / 30.0,
  10.0 / 30.0,
  14.0 / 30.0,
  18.0 / 30.0,
  22.0 / 30.0,
  26.0 / 30.0,
];

export const PRESET_8V8_331_SCENE_META: BeatMeta[] = [
  {
    index: 0,
    label: 'المشهد 1 — الهوك (0:00–0:03)',
    defaultEndSec: 3.0,
    topCallout: 'أقوى خطة بالثماني 8 ضد 8 ⚡',
    defaultSubtitle:
      'أقوى خطة بالثماني 8 ضد 8.. والسبب ليش فريقك بيضيع بنص الملعب!',
  },
  {
    index: 1,
    label: 'المشهد 2 — الغلط الشائع 3-2-2 (0:03–0:07)',
    defaultEndSec: 7.0,
    topCallout: 'فوضى 3-2-2 ❌',
    defaultSubtitle:
      'أغلب الفرق بتلعب 3-2-2 بعشوائية؛ النتيجة؟ وسط فاضي، ومرتدات رايح جاي.',
  },
  {
    index: 2,
    label: 'المشهد 3 — الانتقال إلى الحل 3-3-1 (0:07–0:10)',
    defaultEndSec: 10.0,
    topCallout: 'الحل: 3-3-1 المنظّمة ✦',
    defaultSubtitle:
      'الحل بخطة وحدة: 3-3-1.. شوف كيف بتشتغل صح:',
  },
  {
    index: 3,
    label: 'المشهد 4 — قاعدة الدفاع: 3 لاعبين (0:10–0:14)',
    defaultEndSec: 14.0,
    topCallout: 'الدفاع: قاعدة التوازن 🛡️',
    defaultSubtitle:
      'الدفاع: قلب دفاع ثابت، والظهيرين ما بيطلعوا سوا أبداً؛ واحد بيساند والتاني بيغطّي وراه.',
  },
  {
    index: 4,
    label: 'المشهد 5 — سر الخطة بالوسط: 3 لاعبين (0:14–0:18)',
    defaultEndSec: 18.0,
    topCallout: 'الوسط: مثلثات التمرير 🔺',
    defaultSubtitle:
      'الوسط — سر الخطة: ارتكاز يقفل العمق، وجناحين بيعملولك مثلثات تمرير بكل مكان.',
  },
  {
    index: 5,
    label: 'المشهد 6 — الهجوم واستغلال المساحة (0:18–0:22)',
    defaultEndSec: 22.0,
    topCallout: 'سحب الدفاع ← اختراق العمق ⚽',
    defaultSubtitle:
      'الهجوم: المهاجم بيسحب المدافعين معه، وبيفتح الطريق للاعبي الوسط يسددوا ويسجلوا.',
  },
  {
    index: 6,
    label: 'المشهد 7 — التحوّل الدفاعي 5-1-1 (0:22–0:26)',
    defaultEndSec: 26.0,
    topCallout: 'التحوّل الدفاعي: جدار 5-1-1 🧱',
    defaultSubtitle:
      'وبالدفاع؟ أطراف الوسط بيرجعوا فوراً، فبتتحوّل لـ 5-1-1.. جدار مستحيل ينخترق!',
  },
  {
    index: 7,
    label: 'المشهد 8 — الخاتمة والتعليقات (0:26–0:30)',
    defaultEndSec: 30.0,
    topCallout: 'ابعتها لقروب الحجز! 👇',
    defaultSubtitle:
      'ابعتها لقروب الحجز! والفيديو الجاي: 1- كيف تكسر الـ 3-3-1 ولا 2- خطة فريقكم؟ اكتبوا بالتعليقات.',
  },
];

export const DEFAULT_8V8_331_SCENE_SCRIPTS: string[] = [
  'أقوى خطة بالثماني 8 ضد 8.. والسبب ليش فريقك بيضيع بنص الملعب!',
  'أغلب الفرق بتلعب 3-2-2 بعشوائية؛ النتيجة؟ وسط فاضي، ومرتدات رايح جاي.',
  'الحل بخطة وحدة: 3-3-1.. شوف كيف بتشتغل صح:',
  'الدفاع: قلب دفاع ثابت، والظهيرين ما بيطلعوا سوا أبداً؛ واحد بيساند والتاني بيغطّي وراه.',
  'الوسط — سر الخطة: ارتكاز يقفل العمق، وجناحين بيعملولك مثلثات تمرير بكل مكان.',
  'الهجوم: المهاجم بيسحب المدافعين معه، وبيفتح الطريق للاعبي الوسط يسددوا ويسجلوا.',
  'وبالدفاع؟ أطراف الوسط بيرجعوا فوراً، فبتتحوّل لـ 5-1-1.. جدار مستحيل ينخترق!',
  'ابعتها لقروب الحجز! والفيديو الجاي: 1- كيف تكسر الـ 3-3-1 ولا 2- خطة فريقكم؟ اكتبوا بالتعليقات.',
];

export const DEFAULT_8V8_331_SCENE_PROMPTS: string[] = [
  'Scene 1 (0:00–0:03) — Dynamic 3D angled shot of 8v8 pitch with embedded 3D MAYDAN center-circle watermark (18% opacity). Pulsing red danger zone in empty midfield while 2 opponent attackers slice through the center toward goal.',
  'Scene 2 (0:03–0:07) — Chaotic 3-2-2 shape with huge gap between defense and attack. Dashed red arrows highlight midfield turnover and rapid 3v2 counter-attack against exposed defenders.',
  'Scene 3 (0:07–0:10) — Red alert clears cleanly as all 7 outfield gold discs glide smoothly into balanced 3-3-1 structure with champagne-gold glow and thin spacing lines connecting all three lines.',
  'Scene 4 (0:10–0:14) — Smooth zoom on the back 3: golden anchor ring locked under CB, RB advances with emerald attacking arrow, LB tucks inward with dashed gold cover arrow, plus quick red X warning showing danger if both fullbacks push together.',
  'Scene 5 (0:14–0:18) — Smooth zoom on midfield 3: control halo & shield arc around CDM, luminous emerald/gold passing triangles linking CDM, LM, RM, and fullbacks with rapid ball circulation breaking the press.',
  'Scene 6 (0:18–0:22) — Lone striker makes diagonal run toward right flank dragging 2 opponent CBs (tracking arrows), opening a glowing golden pocket in the center where RM bursts through to receive a through-ball and strike into goal.',
  'Scene 7 (0:22–0:26) — Opponent regains possession; LM and RM sprint back rapidly along blue/gold defensive arrows to align beside the back 3, locking into an impenetrable 5-1-1 defensive wall.',
  'Scene 8 (0:26–0:30) — Smooth panoramic camera pull-out showing balanced 8v8 shape, clear 3D MAYDAN watermark inside the center circle, and clear comment CTA choices (1- كيف تكسر الـ 3-3-1 | 2- خطة فريقكم؟) in the Reels safe zone.',
];

export const DEFAULT_8V8_331_PUBLISH_META: MaydanPublishMeta = {
  projectCode: 'MAYDAN — خطة الثماني 3-3-1 (8v8)',
  seriesLabel: 'MAYDAN — 8v8 TACTICAL LAB · خطة الثماني 3-3-1',
  coverHeadline: 'أقوى خطة بالثماني 3-3-1 (8v8)',
  pinnedComment:
    'الفيديو الجاي بدكم: 1️⃣ كيف تكسر خطة 3-3-1 ولا 2️⃣ تحليل خطة فريقكم؟ اكتبوا الرقم بالتعليقات 👇',
  hashtags: '#تكتيك_كرة_القدم #ثماني #خطة_3_3_1 #كرة_قدم_ثمانية #تحليل_تكتيكي #MAYDAN',
  scenePrompts: DEFAULT_8V8_331_SCENE_PROMPTS,
  audioNotes:
    '30.0s natural 1.00x Arabic voiceover synced across 8 tactical scenes with crisp pitch SFX and zero music clutter.',
  caption: `أقوى خطة بملعب الثماني (8 ضد 8) — خطة 3-3-1 المتوازنة ♟️

ليش أغلب الفرق بتضيع بـ 3-2-2؟ لأن الوسط بيفضى والمرتدات ما بتوقف!
أما بخطة 3-3-1:
• الدفاع (3): قلب دفاع ثابت، وظهير يطلع والآخر يغطّي
• الوسط (3): ارتكاز يقفل العمق + جناحين لمثلثات التمرير
• الهجوم (1): مهاجم يسحب الدفاع ليفتح العمق للوسط
• التحوّل الدفاعي: تتحوّل فوراً إلى جدار 5-1-1 مستحيل ينخترق!

ابعتها لقروب الحجز 👇 واكتب بالتعليقات: الفيديو الجاي 1- كيف تكسر الـ 3-3-1 ولا 2- خطة فريقكم؟

#تكتيك_كرة_القدم #ثماني #خطة_3_3_1 #تحليل_تكتيكي #MAYDAN`,
};

// =========================================================================
// 7v7 HIGH-RETENTION EPISODE — "كيف تكسر الـ 2-3-1 (How to Break 2-3-1)"
// 18.0s exact, 4 tight scenes (0:00–0:02.5, 0:02.5–0:07.5, 0:07.5–0:13.5, 0:13.5–0:18.0)
// Exact 7v7 (1 GK + 6 outfield per team = 14 discs) + 3D center-circle MAYDAN mark
// =========================================================================

export const PRESET_7V7_BREAK_231_BEAT_ENDS: BeatEndsTuple = [
  4.0,  // Scene 1 (0:00–0:04): Freeze-Frame Hook & Dual Flank Exposure
  10.0, // Scene 2 (0:04–0:10): Why the Flaw Exists (High Pressing Wingers + Isolated 2 CBs)
  17.0, // Scene 3 (0:10–0:17): Step 1 — 2v1 Wide Overload + RB Overlap & CB Drag
  25.0, // Scene 4 (0:17–0:25): Steps 2 & 3 — ST Pins Last CB + CM Third-Man Slice Pass
  30.0, // Scene 5 (0:25–0:30): Far-Corner Finish (0.4s Slow-Mo) & Seamless Loop
];

export const PRESET_7V7_BREAK_231_SPLIT_RATIOS: number[] = [
  4.0 / 30.0,
  10.0 / 30.0,
  17.0 / 30.0,
  25.0 / 30.0,
];

export const PRESET_7V7_BREAK_231_SCENE_META: BeatMeta[] = [
  {
    index: 0,
    label: 'المشهد 1 — الخطاف التكتيكي والتجميد (0:00–0:04)',
    defaultEndSec: 4.0,
    topCallout: 'ثغرة خطة الـ \u20662-3-1\u2069 ❌',
    defaultSubtitle: 'أغلب فرق السباعي بتلعب 2-3-1 لأنها قوية بالوسط، بس فيها ثغرة قاتلة بتكسرها بـ 3 خطوات بس!',
  },
  {
    index: 1,
    label: 'المشهد 2 — ليش هي الثغرة موجودة؟ (0:04–0:10)',
    defaultEndSec: 10.0,
    topCallout: 'السبب: مدافعين بس بالخلف! ⚠️',
    defaultSubtitle: 'المشكلة إن الـ 2-3-1 بتترك مدافعين اتنين بس بالخلف، وبمجرد ما تتقدم أجنحتهم للضغط بتفضى المساحات عالأطراف بالكامل.',
  },
  {
    index: 2,
    label: 'المشهد 3 — الخطوة 1: زيادة 2 ضد 1 وسحب المدافع (0:10–0:17)',
    defaultEndSec: 17.0,
    topCallout: '1️⃣ اعمل 2 ضد 1 عالطرف واسحب المدافع',
    defaultSubtitle: 'أول خطوة: انقل اللعب بسرعة للطرف واعمل زيادة عددية 2 ضد 1؛ جناح الخصم ما بيكفي، فبينجبر واحد من المدافعين يترك العمق ويطلع يغطي.',
  },
  {
    index: 3,
    label: 'المشهد 4 — الخطوة 2 و 3: التثبيت واختراق الرجل الثالث (0:17–0:25)',
    defaultEndSec: 25.0,
    topCallout: '2️⃣ المهاجم يثبّت.. 3️⃣ والوسط يخترق! 🎯',
    defaultSubtitle: 'وهون الضربة القاضية: مهاجمك ما بيطلب الكرة، بس بيثبّت آخر مدافع معاه للجهة التانية، وبنفس الثانية لاعب وسطك القادم من الخلف بيضرب الفراغ اللي انفتح بالعمق!',
  },
  {
    index: 4,
    label: 'المشهد 5 — الإنهاء والـ Seamless Loop (0:25–0:30)',
    defaultEndSec: 30.0,
    topCallout: 'الحلقة 2: كسر الـ \u20663-2-1\u2069 🔥 | تابع للمزيد',
    defaultSubtitle: 'تمريرة وحدة وانفراد صريح، ابعت الريل لقروب الحجز وتابع للحلقة الجاية عشان تكسر الـ 3-2-1، وهيك عرفت ليش...',
  },
];

export const DEFAULT_7V7_BREAK_231_SCENE_SCRIPTS: string[] = [
  'أغلب فرق السباعي بتلعب 2-3-1 لأنها قوية بالوسط، بس فيها ثغرة قاتلة بتكسرها بـ 3 خطوات بس!',
  'المشكلة إن الـ 2-3-1 بتترك مدافعين اتنين بس بالخلف، وبمجرد ما تتقدم أجنحتهم للضغط بتفضى المساحات عالأطراف بالكامل.',
  'أول خطوة: انقل اللعب بسرعة للطرف واعمل زيادة عددية 2 ضد 1؛ جناح الخصم ما بيكفي، فبينجبر واحد من المدافعين يترك العمق ويطلع يغطي.',
  'وهون الضربة القاضية: مهاجمك ما بيطلب الكرة، بس بيثبّت آخر مدافع معاه للجهة التانية، وبنفس الثانية لاعب وسطك القادم من الخلف بيضرب الفراغ اللي انفتح بالعمق!',
  'تمريرة وحدة وانفراد صريح، ابعت الريل لقروب الحجز وتابع للحلقة الجاية عشان تكسر الـ 3-2-1، وهيك عرفت ليش...',
];

export const DEFAULT_7V7_BREAK_231_PUBLISH_META: MaydanPublishMeta = {
  projectCode: 'MAYDAN-7V7-BREAK-231',
  seriesLabel: 'MAYDAN 7V7 COUNTER-TACTICS — BREAKING 2-3-1 (30S CONTINUOUS)',
  coverHeadline: 'ثغرة خطة الـ 2-3-1 ❌ — كسرها بـ 3 خطوات!',
  pinnedComment: 'تبي الحلقة 2: كيف تكسر الـ 3-2-1؟ اكتب "2" بالتعليقات وابعت الريل لقروب الحجز! 🔥⚽',
  caption: `كيف تكسر خطة 2-3-1 بالسباعي (7v7) بـ 3 خطوات تكتيكية فقط! ⚡

أغلب فرق السباعي بتلعب 2-3-1 لأنها قوية بالوسط، بس ثغرتها القاتلة إنها بتترك مدافعين بس بالخلف:
1️⃣ انقل اللعب عالطرف واعمل زيادة عددية 2 ضد 1 (تداخل الظهير مع الجناح) لتجبر أول مدافع يطلع من العمق.
2️⃣ مهاجمك ما بيطلب الكرة.. بيثبّت آخر مدافع معاه للجهة العكسية 🔒
3️⃣ لاعب وسطك (الرجل الثالث) بيضرب الفراغ بالعمق.. تمريرة مقوّسة وانفراد صريح بالزاوية البعيدة! 🎯

ابعت الريل لقروب الحجز وتابع للحلقة 2: كسر الـ 3-2-1 🔥

#تكتيك_كرة_القدم #سباعي #كسر_2_3_1 #الرجل_الثالث #تحليل_تكتيكي #MAYDAN`,
};

// =========================================================================
// HARDCODE PRO PRESET — FC_AR_VIRAL_3ROLES_V1 (6v6 & 7v7 | 38s / 30s | 60fps)
// «حجج الحجز vs قاعدة الـ 3 أدوار — نسخة الفيرال (30 ثانية)»
// =========================================================================

export const PRESET_FC_VIRAL_3ROLES_BEAT_ENDS: BeatEndsTuple = [
  1.2,  // Scene 0 (0.0–1.2s): Cold Open Freeze (silent — GK#1 stranded up pitch)
  3.5,  // Scene 1 (VO_1): The Hook
  8.0,  // Scene 2 (VO_2): The Excuses (omitted in 30s fallback)
  18.0, // Scene 3 (VO_3): Magnet Chaos + GK Head + Lofted Long Ball + Open-Goal Tap-In
  21.0, // Scene 4 (VO_4): Smooth Rewind + Desaturate Restore
  31.8, // Scene 5 (VO_5): Solution — 3-Role Rule + GK Shield + Clean Interception
  38.0, // Scene 6 (VO_6): Counter-Attack Goal + 3-Layer CTA + 0.6s Seamless Loop Tail
];

export const PRESET_FC_VIRAL_3ROLES_SPLIT_RATIOS: number[] = [
  1.2 / 38.0,
  3.5 / 38.0,
  8.0 / 38.0,
  18.0 / 38.0,
  21.0 / 38.0,
  31.8 / 38.0,
];

export const FC_VIRAL_3ROLES_VO_SCRIPTS: string[] = [
  'وقّف شوي! فريقكم ما عم يخسر بالحجز عشان الحظ...',
  'لا العشب تعبان.. ولا البوط عم يزحلق.. ولا الخصم جايبين لاعبين كبار وألعب منكم!',
  'الحقيقة بملعبكم؟ أول ما الخصم يمسك الطابة، الفريق كله بيندفع عليها مثل المغناطيس! خمس لاعبين بمتر واحد.. وشوي تانية حتى الحارس بيترك مرماه وبيطلع راس حربة! تمريرة وحدة بالظهر؟ والمرمى فاضي.',
  'انسى الأعذار.. ارجع بالزمن وشوف الحل بـ 10 ثواني.',
  'طبقوا قاعدة الـ 3 أدوار: أولاً، لاعب واحد بس بيضغط عالطابة — مو الفريق كله! ثانياً، لاعب واحد بيغطي ظهره بزاوية مائلة. ثالثاً، الباقي بيقفلوا زوايا التمرير بالعمق.. والحارس؟ يثبت بمرماه! أول ما الخصم ينحشر، بتقطعوها وتقلبوا الهجمة.',
  'ابعت الفيديو لغروب فريقك فوراً.. قبل ما يخترعوا حجة جديدة بالحجز الجاي!',
];

export const FC_VIRAL_3ROLES_STYLE_PROMPTS: string[] = [
  'Urgent, punchy, commanding stop-scroll hook in youthful Arabic; fast start with a brief dramatic pause at the end.',
  'Playful sarcastic mocking rhythm listing funny excuses in youthful Arabic; rising exasperated pitch on each excuse.',
  'High-energy comical disbelief escalating fast; comedic shock and laugh-like exasperation on the goalkeeper leaving his goal.',
  'Sharp decisive pivot, slightly slower lower tone for emphasis (-1 semitone); crisp reset command.',
  'Clear confident tactical breakdown with clean rhythmic articulation (+0.5 semitone, crisp numbering pauses between أولاً، ثانياً، ثالثاً) speeding up smoothly on the interception.',
  'Warm, witty, energetic final CTA punch with a smiling teasing cadence.',
];

export const PRESET_FC_VIRAL_3ROLES_SCENE_META: BeatMeta[] = [
  {
    index: 0,
    label: 'المشهد 0 — Cold Open تجميد (0:00–0:01.2 · صمت)',
    defaultEndSec: 1.2,
    topCallout: 'الحارس جا راس حربة 🤯',
    defaultSubtitle: '',
  },
  {
    index: 1,
    label: 'المشهد 1 — الخطاف الهجومي (VO_1)',
    defaultEndSec: 3.5,
    topCallout: 'ليش دايماً بتخسروا بالحجز؟ 🤔',
    defaultSubtitle: 'وقّف شوي! فريقكم ما عم يخسر بالحجز عشان الحظ...',
  },
  {
    index: 2,
    label: 'المشهد 2 — الأعذار الوهمية (VO_2)',
    defaultEndSec: 8.0,
    topCallout: 'لا العشب.. ولا البوط ❌',
    defaultSubtitle: 'لا العشب تعبان.. ولا البوط عم يزحلق.. ولا الخصم جايبين لاعبين كبار وألعب منكم!',
  },
  {
    index: 3,
    label: 'المشهد 3 — فوضى المغناطيس وخروج الحارس (VO_3)',
    defaultEndSec: 18.0,
    topCallout: 'فوضى المغناطيس 🧲',
    defaultSubtitle:
      'الحقيقة بملعبكم؟ الكل بيندفع مثل المغناطيس وحتى الحارس طلع راس حربة.. والمرمى فاضي!',
  },
  {
    index: 4,
    label: 'المشهد 4 — الـ Rewind والعودة بالزمن (VO_4)',
    defaultEndSec: 21.0,
    topCallout: '⏪ ارجع بالزمن',
    defaultSubtitle: 'انسى الأعذار.. ارجع بالزمن وشوف الحل بـ 10 ثواني.',
  },
  {
    index: 5,
    label: 'المشهد 5 — قاعدة الـ 3 أدوار (VO_5)',
    defaultEndSec: 31.8,
    topCallout: 'قاعدة الـ 3 أدوار ✅',
    defaultSubtitle:
      '1. ضغط واحد بس · 2. تغطية بزاوية 45° · 3. إغلاق الزوايا · ✅ الحارس يثبت بمرماه!',
  },
  {
    index: 6,
    label: 'المشهد 6 — الهجمة المرتدة والـ CTA والـ Loop (VO_6)',
    defaultEndSec: 38.0,
    topCallout: 'منشن حارس فريقك 😂👇',
    defaultSubtitle: 'ابعت الفيديو لغروب فريقك فوراً.. قبل ما يخترعوا حجة جديدة بالحجز الجاي!',
  },
];

export const DEFAULT_FC_VIRAL_3ROLES_SCENE_PROMPTS: string[] = [
  'SCENE 0 (0.0→1.2s): Freeze frame — ball inside empty blue goal net, Blue GK#1 stranded near opponent box, glowing red arrow toward empty net, 0.08s red flash + thin white frame border, bold white headline w/ red shadow "الحارس جا راس حربة 🤯", bass_drop @ 0.00s + network_pop @ 0.05s. Voice intentional silence.',
  'SCENE 1 (VO_1): Smooth slow zoom-in on Blue GK#1 inside opponent box, red pulse ring ×2, typewriter "ليش دايماً بتخسروا بالحجز؟ 🤔", bass_drop + subtle camera shake.',
  'SCENE 2 (VO_2): 3 quick hard cuts (~1.5s each, 3 angles) with animated red strikethrough bars: "العشب تعبان ❌", "البوط بيزحلق ❌", "الخصم كبار وألعب مننا ❌" + pop SFX on each cut.',
  'SCENE 3 (VO_3): 3A Magnet clump around Red #10 + crimson space void ("فوضى المغناطيس 🧲"); 3B Fast zoom-out + GK#1 sprints past halfway ("GK?! راس حربة؟ 😂") + 1-frame RGB glitch + 0.8s speed-ramp motion blur + lofted curved long ball w/ grounded XZ shadow; 3C Red #9 taps into empty goal + red flash + "المرمى فاضي ❌".',
  'SCENE 4 (VO_4): Smooth rewind ("⏪ ارجع بالزمن") w/ cool blue-desaturate grade restoring color at end + tape_rewind SFX + rewind timecode overlay.',
  'SCENE 5 (VO_5): 4 rhythmic beats w/ tick SFX: 1. Press ("1. ضغط"), 2. 45° Cover ("2. تغطية" + cover-shadow triangle), 3. Passing-lane cut ("3. إغلاق الزوايا" + green dashed lines), 4. GK anchored ("✅ الحارس بمرماه" + green shield) -> clean interception freeze cut ("انقطعت بنظافة ✅") + ding.',
  'SCENE 6 (VO_6 + 0.6s Loop Tail): Fast 2-pass counter goal into top net + green flash + ding/bass_drop + 3-layer CTA inside IG safe zones ("منشن حارس فريقك 😂👇" + "🔖 احفظه للسبت" + persistent "⚽ قواعد الحجز" / "الحل في آخر 40 ثانية"). Final 0.6s hard-cuts seamlessly to Scene 0.',
];

export const DEFAULT_FC_VIRAL_3ROLES_PUBLISH_META: MaydanPublishMeta = {
  projectCode: 'FC_AR_VIRAL_3ROLES_V1',
  seriesLabel: 'FC_AR_VIRAL_3ROLES_V1 · 7v7 · 60 FPS · 1.15x Pacing',
  coverHeadline: 'الحارس جا راس حربة 🤯',
  pinnedComment: 'شو أكثر حجة سمعتها عن الحجز؟ 👇',
  hashtags: '#حجز_ملاعب #كرة_قدم #تكتيك #سبيسيال_الحجز #سباعي #سداسي #MAYDAN',
  scenePrompts: DEFAULT_FC_VIRAL_3ROLES_SCENE_PROMPTS,
  audioNotes:
    '3-Layer Mix: أي صوت Gemini TTS مختار مع توجيه أداء متغيّر لكل مشهد (VO_1..VO_6) + قص صمت تلقائي + سرعة 1.15x + Lo-Fi Trap 100 BPM + SFX ديناميكي مع Ducking -6dB.',
  caption: `ليش فريقكم دايماً بيخسر بالحجز؟ مو من العشب ولا من البوط 😅⚽

المشكلة الحقيقية؟ أول ما الخصم يمسك الطابة الكل بيندفع عليها مثل المغناطيس — فبتتركوا الملعب فاضي وحتى الحارس بيطلع راس حربة!

طبقوا قاعدة الـ 3 أدوار بالحجز الجاي:
1️⃣ لاعب واحد بس بيضغط عالطابة.
2️⃣ لاعب واحد بيغطي ظهره بزاوية 45°.
3️⃣ الباقي بيقفلوا زوايا التمرير.. والحارس يثبت بمرماه! 🔒

ابعت الفيديو لغروب فريقك ومنشن حارس فريقك 😂👇

#حجز_ملاعب #كرة_قدم #تكتيك #سبيسيال_الحجز #سباعي #سداسي #MAYDAN`,
};

// =========================================================================
// HARDCODE PRO PRESET — MAYDAN_BUILD_OUT_331_V1 (8v8 & 7v7 | 29.5s | 0.00s Start)
// «كسر الضغط العالي 3-3-1 (البناء من الخلف — 30 ثانية)»
// =========================================================================

export const PRESET_BUILD_OUT_331_BEAT_ENDS: BeatEndsTuple = [
  3.0,  // Scene 1 (0:00–0:03.0): الصدمة (Shock Hook) — ضغط عالي + تمريرة عرضية قاتلة + جول هدية
  11.0, // Scene 2 (0:03.0–0:11.0): الخطوة 1 — التباعد وتوسيع الملعب إلى 3-3-1 (8v8 / 7v7)
  18.5, // Scene 3 (0:11.0–0:18.5): الخطوة 2 — مثلثين تمرير بلمستين + مرتدة 4 ضد 2
  25.5, // Scene 4 (0:18.5–0:25.5): الخطوة 3 — ممنوع العرضي + الحارس صمام الأمان + قلب اللعب
  29.5, // Scene 5 (0:25.5–0:29.5): اللوب الختامي — Top-down 3-3-1 + 3 أسهم + إطار ذهبي
];

export const PRESET_BUILD_OUT_331_SPLIT_RATIOS: number[] = [
  3.0 / 29.5,
  11.0 / 29.5,
  18.5 / 29.5,
  25.5 / 29.5,
];

export const BUILD_OUT_331_VO_SCRIPTS: string[] = [
  'أول ما الخصم يضغط عليك عالي… إما بتشّتت، أو بتاكل جول هدية.',
  'الحل مو تمرير أسرع. تباعد. الحارس مدافعك الثالث — 8 ضد 8 جاهزة، و7 ضد 7 بتتحول لها بس يطلع.',
  'مثلثين… لمسة ولمسة. بلمستين، نص فريق الخصم صار ورا الكرة — مرتدة 4 ضد 2.',
  'ولو قفلوا كل شي؟ ولا عرضية قدام مرماك. الحارس صمام الأمان — اقلب للجهة العكسية.',
  'احفظها، وابعتها لمدافعين فريقك قبل الحجز الجاي.',
];

export const BUILD_OUT_331_STYLE_PROMPTS: string[] = [
  'Sharp, urgent, punchy Levantine Arabic stop-scroll hook starting immediately at 0.0s with zero hesitation; tense emphasis on "جول هدية".',
  'Calm, confident, authoritative tactical coach tone; crisp dramatic pause after "تباعد." and clear natural Arabic pronunciation of "8 ضد 8" and "7 ضد 7".',
  'Crisp, rhythmic, energetic coaching build-up; quick punchy beat on "لمسة ولمسة", peaking with excitement on "مرتدة 4 ضد 2".',
  'Firm warning tone on "ولا عرضية قدام مرماك", then smooth, calm, reassuring drop on "الحارس صمام الأمان — اقلب للجهة العكسية."',
  'Direct, friendly, sharp closing CTA; tight energy with zero trailing drag.',
];

export const PRESET_BUILD_OUT_331_SCENE_META: BeatMeta[] = [
  {
    index: 0,
    label: 'المشهد 1 — الصدمة والضغط العالي (0:00–0:03.0)',
    defaultEndSec: 3.0,
    topCallout: '❌ التمريرة العرضية = جول هدية',
    defaultSubtitle: 'أول ما الخصم يضغط عليك عالي… إما بتشّتت، أو بتاكل جول هدية.',
  },
  {
    index: 1,
    label: 'المشهد 2 — التباعد وتشكيل 3-3-1 (0:03.0–0:11.0)',
    defaultEndSec: 11.0,
    topCallout: '3-3-1 = لاعب زيادة بالخلف 🧠',
    defaultSubtitle: 'الحل مو تمرير أسرع. تباعد. الحارس مدافعك الثالث — 8 ضد 8 جاهزة، و7 ضد 7 بتتحول لها بس يطلع.',
  },
  {
    index: 2,
    label: 'المشهد 3 — مثلثين ولمستين ← 4 ضد 2 (0:11.0–0:18.5)',
    defaultEndSec: 18.5,
    topCallout: 'بلمستين = 4 ضد 2 ⚡',
    defaultSubtitle: 'مثلثين… لمسة ولمسة. بلمستين، نص فريق الخصم صار ورا الكرة — مرتدة 4 ضد 2.',
  },
  {
    index: 3,
    label: 'المشهد 4 — الحارس صمام الأمان وقلب اللعب (0:18.5–0:25.5)',
    defaultEndSec: 25.5,
    topCallout: '✅ الحارس = صمام الأمان',
    defaultSubtitle: 'ولو قفلوا كل شي؟ ولا عرضية قدام مرماك. الحارس صمام الأمان — اقلب للجهة العكسية.',
  },
  {
    index: 4,
    label: 'المشهد 5 — الإطار التكتيكي والـ Loop (0:25.5–0:29.5)',
    defaultEndSec: 29.5,
    topCallout: '💾 احفظ | 📤 شارك',
    defaultSubtitle: 'احفظها، وابعتها لمدافعين فريقك قبل الحجز الجاي.',
  },
];

export const DEFAULT_BUILD_OUT_331_SCENE_PROMPTS: string[] = [
  'Scene 1 (0:00–0:03.0): Instant 0.00s full-speed high press inside our own penalty box; desperate lateral pass intercepted and tapped in on brief 1.0s slow-mo (0:02.0–0:03.0) with red impact flash and headline "❌ التمريرة العرضية = جول هدية".',
  'Scene 2 (0:03.0–0:11.0): Smooth elevation to 3D tactical overview as wingers stretch touchlines into 3-3-1 (8v8 ready or 7v7 with GK stepping up between LCB & RCB as 3rd defender); emerald glow + headline "3-3-1 = لاعب زيادة بالخلف 🧠" and sub-banner "8 ضد 8 ✅ | 7 ضد 7 ✅".',
  'Scene 3 (0:11.0–0:18.5): Twin emerald passing triangles illuminate; 2-touch wall-pass bypasses 3 pressing opponents in one stroke, illuminating golden #FFD60A 4v2 breakaway corridor + headline "بلمستين = 4 ضد 2 ⚡".',
  'Scene 4 (0:18.5–0:25.5): Opponent seals right wing in #FF3B30 red danger zone + glowing red X blocking fatal lateral pass across goal; Breath Moment dips diegetic bed to -35dB as ball resets to GK safety valve who lofts a true 3D curved emerald pass (with moving ground shadow) to wide-open left flank.',
  'Scene 5 (0:25.5–0:29.5): Crisp top-down 3-3-1 formation with 3 animated tactical arrows, subtle golden #FFD60A loop frame, headline "💾 احفظ | 📤 شارك", and 0.30s clean loop tail.',
];

export const DEFAULT_BUILD_OUT_331_PUBLISH_META: MaydanPublishMeta = {
  projectCode: 'MAYDAN_BUILD_OUT_331_V1',
  seriesLabel: 'MAYDAN PRO TACTICS · 8v8 & 7v7 · 30s · Diegetic Sound Bed (Zero Music)',
  coverHeadline: 'كسر الضغط العالي 3-3-1 ⚡',
  pinnedComment: 'تستخدموا الحارس كمدافع ثالث بالبناء من الخلف بالحجز ولا بتشتّتوا؟ 👇⚽',
  hashtags: '#كسر_الضغط_العالي #تكتيك_كرة_القدم #البناء_من_الخلف #ثماني #سباعي #خطة_3_3_1 #MAYDAN',
  scenePrompts: DEFAULT_BUILD_OUT_331_SCENE_PROMPTS,
  audioNotes:
    'صفر موسيقى — تعليق صوتي بـ 5 نبرات مخصصة لكل مشهد + بداية فورية 0.00s + سرعة 1.08x + Diegetic Sound Bed (-28dB / -32dB / -35dB Breath Moment) + مؤثرات ملعب واقعية.',
  caption: `أول ما الخصم يضغط عليك عالي بالحجز… الحل مو تمرير أسرع ولا تشتيت عشوائي! 🧠⚽

هيك بتكسر الضغط العالي بخطة 3-3-1 (تشتغل بـ 8 ضد 8 جاهزة، وبـ 7 ضد 7 لما الحارس يطلع مدافع ثالث):
1️⃣ التباعد: وسّع الأجنحة عالخط لتكسب لاعب زيادة بالخلف.
2️⃣ مثلثين ولمستين: لمسة ولمسة تخلّي نص فريق الخصم ورا الكرة ← مرتدة 4 ضد 2 ⚡
3️⃣ الحارس صمام الأمان: ممنوع التمريرة العرضية قدام مرماك ⛔ ارجع للحارس واقلب للجهة العكسية! ✅

احفظ الفيديو وابعته لمدافعين وحارس فريقك قبل الحجز الجاي 💾📤

#كسر_الضغط_العالي #تكتيك_كرة_القدم #البناء_من_الخلف #ثماني #سباعي #خطة_3_3_1 #MAYDAN`,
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

export const PRESET_SIDELINE_TRAP_BEAT_ENDS: BeatEndsTuple = [
  2.5,  // Scene 1 (0.00s - 2.50s): 1. لا تهجم على المراوغ
  8.0,  // Scene 2 (2.50s - 8.00s): 2. الغلطة
  17.0, // Scene 3 (8.00s - 17.00s): 3. فخ الخط
  24.0, // Scene 4 (17.00s - 24.00s): 4. الخط مدافع ثالث
  32.0, // Scene 5 (24.00s - 32.00s): 5. الانهيار
  38.0, // Scene 6 (32.00s - 38.00s): 6. القاعدة الذهبية
];

export const PRESET_SIDELINE_TRAP_SPLIT_RATIOS: number[] = [
  2.5 / 38.0,
  8.0 / 38.0,
  17.0 / 38.0,
  24.0 / 38.0,
  32.0 / 38.0,
];

export const DEFAULT_SIDELINE_TRAP_SCRIPTS: string[] = [
  'إذا مدافعك اندفع عالمراوغ… خسرت المباراة.',
  'الغلطة؟ مدافعين يهجموا سوا. بلمسة وحدة بيعدي منهم الاتنين… ويفتح شارع للمرمى.',
  'السر اسمه فخ الخط. المدافع الأول يوقف بزاوية مايلة تسكّر العمق… والوسط يقرب خطوتين ويغطي وراه، بدون ما يندفع.',
  'شوف: الخط صار مدافعك الثالث. انحصر بمثلث مسكّر… فما ضل غير يرجعها لورا أو يخسرها.',
  'بس متى ينهار الفخ؟ لو مدّيت رجلك. المراوغ يستنى اندفاعك… ويكسر للعمق وينفرد.',
  'القاعدة: لا تقطع من المراوغ، اسحب منه المساحة. الزاوية والصبر يطفّوه. احفظها، وابعتها لرفيقك اللي بيندفع على كل كرة.',
];

export const PRESET_SIDELINE_TRAP_SCENE_META: BeatMeta[] = [
  {
    index: 0,
    label: '1. لا تهجم على المراوغ',
    defaultEndSec: 2.5,
    topCallout: 'لا تهجم على المراوغ!',
    defaultSubtitle: 'لا تهجم على المراوغ!',
  },
  {
    index: 1,
    label: '2. الغلطة',
    defaultEndSec: 8.0,
    topCallout: 'مدافعين سوا = شارع للمرمى',
    defaultSubtitle: 'مدافعين سوا = شارع للمرمى',
  },
  {
    index: 2,
    label: '3. فخ الخط',
    defaultEndSec: 17.0,
    topCallout: 'فخ الخط: زاوية + تغطية',
    defaultSubtitle: 'فخ الخط: زاوية + تغطية',
  },
  {
    index: 3,
    label: '4. الخط مدافع ثالث',
    defaultEndSec: 24.0,
    topCallout: 'الخط = مدافع ثالث',
    defaultSubtitle: 'الخط = مدافع ثالث',
  },
  {
    index: 4,
    label: '5. الانهيار',
    defaultEndSec: 32.0,
    topCallout: 'لا تمد رجلك!',
    defaultSubtitle: 'لا تمد رجلك!',
  },
  {
    index: 5,
    label: '6. القاعدة الذهبية',
    defaultEndSec: 38.0,
    topCallout: 'اسحب المساحة… لا تندفع',
    defaultSubtitle: 'اسحب المساحة… لا تندفع',
  },
];

export const DEFAULT_SIDELINE_TRAP_PUBLISH_META: MaydanPublishMeta = {
  projectCode: 'MAYDAN_SIDELINE_TRAP_6V6',
  seriesLabel: 'حلقات MAYDAN · سداسي 6v6 · فخ الخط — إيقاف المراوغ (Fenrir 1.00x · صفر موسيقى)',
  coverHeadline: 'كيف تطفّي أخطر لاعب بالحجز!',
  pinnedComment: 'كم مرة اندفعت عالمراوغ وفُتح شارع لمرماك؟ منشن صاحبك اللي بيندفع على كل كرة 👇⚽',
  hashtags: '#فخ_الخط #إيقاف_المراوغ #تكتيك_السداسي #سداسي #كرة_القدم #حجز_ملعب #MAYDAN',
  audioNotes:
    'صوت Fenrir 48kHz بالسرعة الطبيعية 1.00x (بدون مطّ صمت، مدة الفيديو تتكيّف تلقائياً مع طول التعليق الصوتي) + مؤثرات ملعب طبيعية 28% + إنذار حاد في المشهد الخامس + صفر موسيقى.',
  caption: `إذا مدافعك اندفع عالمراوغ… خسرت المباراة! 🔥⚽

السر اسمه فخ الخط بالسداسي (6v6):
1️⃣ المدافع الأول يوقف بزاوية مايلة تسكّر العمق وتجبر المراوغ عالخط.
2️⃣ الوسط يقرب خطوتين ويغطي وراه بدون ما يندفع.
3️⃣ الخط نفسه يصير مدافعك الثالث ← المراوغ ينحصر بمثلث مسكّر!
⛔ بس انتبه: لو مدّيت رجلك بينهار الفخ فوراً!

لا تقطع من المراوغ… اسحب منه المساحة. الزاوية والصبر يطفّوه 💾📤

#فخ_الخط #إيقاف_المراوغ #تكتيك_السداسي #سداسي #كرة_القدم #حجز_ملعب #MAYDAN`,
};

export const PRESET_PEDRI_BELLINGHAM_BEAT_ENDS: BeatEndsTuple = [
  3.5,
  9.0,
  16.5,
  24.0,
  31.0,
  36.5,
];

export const PRESET_PEDRI_BELLINGHAM_SPLIT_RATIOS: number[] = [
  3.5 / 36.5,
  9.0 / 36.5,
  16.5 / 36.5,
  24.0 / 36.5,
  31.0 / 36.5,
];

export const DEFAULT_PEDRI_BELLINGHAM_SCRIPTS: string[] = [
  'بيدري ولا بيلينغهام؟ الكل يحسبهم نفس المركز… بس الفرق بينهم هو اللي يحدد مين يتحكم بالمباراة ومين يحسمها.',
  'الفرق الحقيقي مو في المهارة… الفرق في المكان اللي كل واحد يخلق منه الخطورة.',
  'بيدري إذا استلم بين ثلاثة لاعبين ما يرتبك… نص دورة بجسمه تسحب الضغط وتفتح خط تمرير يكسر خط كامل بلمسة.',
  'أما بيلينغهام… ممكن يختفي نص ساعة بدون لمسة، وفجأة يقرأ العرضية أو الكرة الثانية ويدخل الصندوق بوقت قاتل ويحسمها.',
  'بيدري هو العقل اللي يبني الهجمة من الصفر… وبيلينغهام هو الحسم اللي ينهيها في منطقة الجزاء. واحد بدون الثاني أصعب.',
  'لو إنت مدرب اليوم… بتبدأ فريقك بعقل بيدري ولا بحسم بيلينغهام؟ اكتب اختيارك بالتعليقات.',
];

export const PRESET_PEDRI_BELLINGHAM_SCENE_META: BeatMeta[] = [
  {
    index: 0,
    label: '1. بيدري VS بيلينغهام',
    defaultEndSec: 3.5,
    topCallout: 'بيدري VS بيلينغهام',
    defaultSubtitle: 'نفس الملعب… أدوار مختلفة تماماً',
  },
  {
    index: 1,
    label: '2. التحكم vs الحسم',
    defaultEndSec: 9.0,
    topCallout: 'التحكم vs الحسم',
    defaultSubtitle: 'بيدري للتحكم • بيلينغهام للحسم',
  },
  {
    index: 2,
    label: '3. قوة بيدري: فتح اللعب تحت الضغط',
    defaultEndSec: 16.5,
    topCallout: 'قوة بيدري: فتح اللعب تحت الضغط',
    defaultSubtitle: 'نص دورة ← كسر الخط',
  },
  {
    index: 3,
    label: '4. قوة بيلينغهام: التوقيت جوا الصندوق',
    defaultEndSec: 24.0,
    topCallout: 'قوة بيلينغهام: التوقيت جوا الصندوق',
    defaultSubtitle: 'توقيت قاتل بالصندوق ← هدف',
  },
  {
    index: 4,
    label: '5. عقل بيدري VS حسم بيلينغهام',
    defaultEndSec: 31.0,
    topCallout: 'عقل بيدري VS حسم بيلينغهام',
    defaultSubtitle: 'بيدري يبني ← بيلينغهام ينهي',
  },
  {
    index: 5,
    label: '6. لو مدرب: بيدري ولا بيلينغهام؟',
    defaultEndSec: 36.5,
    topCallout: 'لو مدرب: بيدري ولا بيلينغهام؟',
    defaultSubtitle: 'اختيارك بالتعليقات: بيدري ولا بيلينغهام؟',
  },
];

export const DEFAULT_PEDRI_BELLINGHAM_PUBLISH_META: MaydanPublishMeta = {
  projectCode: 'MAYDAN_PEDRI_VS_BELLINGHAM',
  seriesLabel: 'حلقات MAYDAN · تحليل النجوم · بيدري VS بيلينغهام (Fenrir 1.00x · صفر موسيقى)',
  coverHeadline: 'بيدري VS بيلينغهام: شو الفرق الحقيقي؟',
  pinnedComment: 'لو إنت مدرب اليوم… بتبدأ فريقك بعقل بيدري ولا بحسم بيلينغهام؟ اكتب اختيارك بالتعليقات 👇⚽',
  hashtags: '#بيدري #بيلينغهام #تحليل_تكتيكي #كرة_القدم #خط_الوسط #MAYDAN',
  audioNotes:
    'صوت Fenrir 48kHz بالسرعة الطبيعية 1.00x + مؤثرات ملعب طبيعية 28% + مؤثرات حركة تفاعلية (Micro-SFX) + صفر موسيقى.',
  caption: `بيدري ولا بيلينغهام؟ الكل يحسبهم نفس المركز… بس الفرق التكتيكي بينهم هائل! 🔥⚽

1️⃣ بيدري = منطقة التحكم: يستلم بين ثلاثة، يدور نص دورة، ويكسر خط كامل بتمريرة واحدة.
2️⃣ بيلينغهام = منطقة الحسم: يختفي بهدوء… وفجأة يقتحم الصندوق بالتوقيت القاتل ويحسم المباراة!

لو إنت مدرب اليوم، بتختار مين أول؟ 💬👇

#بيدري #بيلينغهام #تحليل_تكتيكي #كرة_القدم #خط_الوسط #MAYDAN`,
};

export interface MaydanPresetConfig {
  id: MaydanPresetId;
  selectLabel: string;
  headerTitle: string;
  exportSlug: string;
  pitchFormat: '6v6' | '7v7' | '5v5' | '8v8';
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
  '7v7-break-231': {
    id: '7v7-break-231',
    selectLabel: 'كيف تكسر الـ \u20662-3-1\u2069 — السباعي (30 ثانية)',
    headerTitle: 'كيف تكسر الـ \u20662-3-1\u2069 (How to Break 2-3-1)',
    exportSlug: 'maydan-7v7-break-231-loop',
    pitchFormat: '7v7',
    defaultTotalDurationSec: 30.0,
    defaultBeatEnds: [...PRESET_7V7_BREAK_231_BEAT_ENDS],
    splitRatios: [...PRESET_7V7_BREAK_231_SPLIT_RATIOS],
    scenes: PRESET_7V7_BREAK_231_SCENE_META,
    shortChipLabels: [
      '1 · الثغرة',
      '2 · السبب',
      '3 · 2 ضد 1',
      '4 · التثبيت والعمق',
      '5 · الهدف Loop',
    ],
    defaultScripts: [...DEFAULT_7V7_BREAK_231_SCENE_SCRIPTS],
    defaultSubtitlesText: PRESET_7V7_BREAK_231_SCENE_META.map((m) => m.defaultSubtitle).join('\n'),
    publishMeta: DEFAULT_7V7_BREAK_231_PUBLISH_META,
  },
  '8v8-331': {
    id: '8v8-331',
    selectLabel: 'خطة الثماني 3-3-1 (8v8) — 30 ثانية',
    headerTitle: 'خطة الثماني 3-3-1 (8v8)',
    exportSlug: 'maydan-8v8-331-tactics',
    pitchFormat: '8v8',
    defaultTotalDurationSec: 30.0,
    defaultBeatEnds: [...PRESET_8V8_331_BEAT_ENDS],
    splitRatios: [...PRESET_8V8_331_SPLIT_RATIOS],
    scenes: PRESET_8V8_331_SCENE_META,
    shortChipLabels: [
      '1 · الهوك',
      '2 · 3-2-2',
      '3 · 3-3-1',
      '4 · الدفاع',
      '5 · الوسط',
      '6 · الهجوم',
      '7 · 5-1-1',
      '8 · الخاتمة',
    ],
    defaultScripts: [...DEFAULT_8V8_331_SCENE_SCRIPTS],
    defaultSubtitlesText: PRESET_8V8_331_SCENE_META.map((m) => m.defaultSubtitle).join('\n'),
    publishMeta: DEFAULT_8V8_331_PUBLISH_META,
  },
  'fc-viral-3roles': {
    id: 'fc-viral-3roles',
    selectLabel: 'حجج الحجز vs قاعدة الـ 3 أدوار — فيرال (38 ثانية · 60fps)',
    headerTitle: 'حجج الحجز vs قاعدة الـ 3 أدوار — نسخة الفيرال',
    exportSlug: 'fc-ar-viral-3roles-v1',
    pitchFormat: '7v7',
    defaultTotalDurationSec: 38.0,
    defaultBeatEnds: [...PRESET_FC_VIRAL_3ROLES_BEAT_ENDS],
    splitRatios: [...PRESET_FC_VIRAL_3ROLES_SPLIT_RATIOS],
    scenes: PRESET_FC_VIRAL_3ROLES_SCENE_META,
    shortChipLabels: [
      '0 · Cold',
      '1 · Hook',
      '2 · حجج',
      '3 · فوضى',
      '4 · Rewind',
      '5 · 3 أدوار',
      '6 · CTA',
    ],
    defaultScripts: ['', ...FC_VIRAL_3ROLES_VO_SCRIPTS],
    defaultSubtitlesText: PRESET_FC_VIRAL_3ROLES_SCENE_META.map((m) => m.defaultSubtitle).join('\n'),
    publishMeta: DEFAULT_FC_VIRAL_3ROLES_PUBLISH_META,
  },
  'build-out-331': {
    id: 'build-out-331',
    selectLabel: 'كسر الضغط العالي 3-3-1 (البناء من الخلف — 30 ثانية)',
    headerTitle: 'كسر الضغط العالي 3-3-1 (البناء من الخلف — 30 ثانية)',
    exportSlug: 'maydan-break-high-press-331',
    pitchFormat: '8v8',
    defaultTotalDurationSec: 29.5,
    defaultBeatEnds: [...PRESET_BUILD_OUT_331_BEAT_ENDS],
    splitRatios: [...PRESET_BUILD_OUT_331_SPLIT_RATIOS],
    scenes: PRESET_BUILD_OUT_331_SCENE_META,
    shortChipLabels: [
      '1 · الصدمة',
      '2 · 3-3-1',
      '3 · 4 ضد 2',
      '4 · صمام الأمان',
      '5 · Loop',
    ],
    defaultScripts: [...BUILD_OUT_331_VO_SCRIPTS],
    defaultSubtitlesText: PRESET_BUILD_OUT_331_SCENE_META.map((m) => m.defaultSubtitle).join('\n'),
    publishMeta: DEFAULT_BUILD_OUT_331_PUBLISH_META,
  },
  'sideline-trap-6v6': {
    id: 'sideline-trap-6v6',
    selectLabel: 'فخ الخط — إيقاف المراوغ (6v6)',
    headerTitle: 'فخ الخط — إيقاف المراوغ',
    exportSlug: 'maydan-6v6-sideline-trap',
    pitchFormat: '6v6',
    defaultTotalDurationSec: 38.0,
    defaultBeatEnds: [...PRESET_SIDELINE_TRAP_BEAT_ENDS],
    splitRatios: [...PRESET_SIDELINE_TRAP_SPLIT_RATIOS],
    scenes: PRESET_SIDELINE_TRAP_SCENE_META,
    shortChipLabels: [
      '1 · التحذير',
      '2 · الغلطة',
      '3 · فخ الخط',
      '4 · مدافع 3',
      '5 · الانهيار',
      '6 · القاعدة',
    ],
    defaultScripts: [...DEFAULT_SIDELINE_TRAP_SCRIPTS],
    defaultSubtitlesText: PRESET_SIDELINE_TRAP_SCENE_META.map((m) => m.defaultSubtitle).join('\n'),
    publishMeta: DEFAULT_SIDELINE_TRAP_PUBLISH_META,
  },
  'pedri-vs-bellingham': {
    id: 'pedri-vs-bellingham',
    selectLabel: 'بيدري VS بيلينغهام — شو الفرق الحقيقي؟',
    headerTitle: 'بيدري VS بيلينغهام — شو الفرق الحقيقي؟',
    exportSlug: 'maydan-pedri-vs-bellingham',
    pitchFormat: '7v7',
    defaultTotalDurationSec: 36.5,
    defaultBeatEnds: [...PRESET_PEDRI_BELLINGHAM_BEAT_ENDS],
    splitRatios: [...PRESET_PEDRI_BELLINGHAM_SPLIT_RATIOS],
    scenes: PRESET_PEDRI_BELLINGHAM_SCENE_META,
    shortChipLabels: [
      '1 · VS',
      '2 · المناطق',
      '3 · بيدري',
      '4 · بيلينغهام',
      '5 · التكامل',
      '6 · اختيارك',
    ],
    defaultScripts: [...DEFAULT_PEDRI_BELLINGHAM_SCRIPTS],
    defaultSubtitlesText: PRESET_PEDRI_BELLINGHAM_SCENE_META.map((m) => m.defaultSubtitle).join('\n'),
    publishMeta: DEFAULT_PEDRI_BELLINGHAM_PUBLISH_META,
  },
};

export const PRESET_LIST: MaydanPresetConfig[] = [
  MAYDAN_PRESETS['build-out-331'],
  MAYDAN_PRESETS['sideline-trap-6v6'],
  MAYDAN_PRESETS['fc-viral-3roles'],
  MAYDAN_PRESETS['7v7-231'],
  MAYDAN_PRESETS['7v7-break-231'],
  MAYDAN_PRESETS['5v5-121'],
  MAYDAN_PRESETS['blind-side-001'],
  MAYDAN_PRESETS['position-001'],
  MAYDAN_PRESETS['7v7-321'],
  MAYDAN_PRESETS['8v8-331'],
  MAYDAN_PRESETS['pedri-vs-bellingham'],
];
