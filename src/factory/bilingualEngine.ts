import {
  EnglishHookCandidate,
  EnglishIdeaSummary,
  EnglishProductionPack,
  HookPattern,
  IdeaRecord,
  PitchFormat,
  ProductionPackage18,
  ReelLanguage,
  TacticalMoveId,
} from './types';

export function pitchLabelEn(format: PitchFormat): string {
  switch (format) {
    case '5v5':
      return '5-a-side';
    case '6v6':
      return '6-a-side';
    case '7v7':
      return '7-a-side';
    case '11v11':
      return 'Sunday League 11v11';
  }
}

export function pitchHashtagEn(format: PitchFormat): string {
  switch (format) {
    case '5v5':
      return '#5aside';
    case '6v6':
      return '#6aside';
    case '7v7':
      return '#7aside';
    case '11v11':
      return '#SundayLeague';
  }
}

const HOOK_PATTERN_EN: Record<HookPattern, string> = {
  'كشف غير متوقع': 'Hidden Tactical Reveal',
  'خطأ شائع ومكلف': 'Costly Common Mistake',
  'سؤال وموقف يثير الفضول': 'Curiosity Question',
  'مقارنة حاسمة بين خيارين': 'Binary Tactical Choice',
  'مشكلة يعيشها اللاعب بالملعب': 'On-Pitch Pain Point',
  'نتيجة تكتيكية صادمة': 'High-Payoff Result',
  'إعادة تفسير موقف مألوف': 'Pattern Reframe',
};

export const MOVE_ENGLISH_META: Record<
  TacticalMoveId,
  { name: string; zoneLabel?: string; shortCue: string }
> = {
  third_man_combination: {
    name: 'Third-Man Run',
    zoneLabel: 'THIRD-MAN LANE',
    shortCue: 'Bounce off the striker into the late third-man runner',
  },
  fullback_overlap: {
    name: 'Fullback Overlap',
    zoneLabel: 'WIDE OVERLOAD',
    shortCue: 'Winger pins inside while fullback bombs round the outside',
  },
  central_channel_lock: {
    name: 'Central Channel Lock',
    zoneLabel: 'CENTRAL LOCK',
    shortCue: 'Screen the middle and force play toward the touchline',
  },
  touchline_pressing_trap: {
    name: 'Touchline Press Trap',
    zoneLabel: 'PRESS TRAP',
    shortCue: 'Spring the trap on the touchline as soon as the ball arrives',
  },
  blind_side_ghost_run: {
    name: 'Blind-Side Ghost Run',
    zoneLabel: 'BLIND SIDE',
    shortCue: 'Drift off the defender’s shoulder before darting across',
  },
  cover_shadow_escape: {
    name: 'Cover Shadow Escape',
    zoneLabel: 'OPEN POCKET',
    shortCue: 'Two steps out of the cover shadow with hips open at 45°',
  },
  morph_321_to_222: {
    name: '3-2-1 to 2-3-1 Morph',
    zoneLabel: 'SHAPE SHIFT',
    shortCue: 'Ball-side fullback pushes high while far-side tucks into a back two',
  },
  rest_defense_4man_wall: {
    name: 'Rest Defense Lock',
    zoneLabel: 'REST DEFENSE',
    shortCue: 'Lock the back door so counters die before they start',
  },
  corner_near_post_flick: {
    name: 'Near-Post Corner Flick',
    zoneLabel: 'NEAR POST',
    shortCue: 'Decoy screen frees the near-post dart for a glancing flick',
  },
  kickoff_direct_diagonal: {
    name: '6-Second Kickoff Diagonal',
    zoneLabel: 'BACK-POST RUN',
    shortCue: 'Two-pass bait opens a whipped diagonal behind a sleeping line',
  },
  throw_in_overload: {
    name: 'Throw-In Overload',
    zoneLabel: 'TOUCHLINE',
    shortCue: 'Pin two markers on the line and bounce back into the open pocket',
  },
  split_cb_buildup: {
    name: 'Split-CB Build-Up',
    zoneLabel: 'BUILD-UP',
    shortCue: 'Split centre-backs wide to stretch the first wave of the press',
  },
  half_space_cutback: {
    name: 'Half-Space Cutback',
    zoneLabel: 'CUTBACK ZONE',
    shortCue: 'Drive to the byline and pull it back to the penalty spot',
  },
  inverted_winger_pin: {
    name: 'Inverted Winger Pin',
    zoneLabel: 'HALF-SPACE',
    shortCue: 'Tuck inside to drag their fullback narrow and open the flank',
  },
  false9_drop_space_attack: {
    name: 'False 9 Drop & Burst',
    zoneLabel: 'POCKET SPACE',
    shortCue: 'Striker drops deep to drag the CB while the winger attacks in behind',
  },
  high_line_offside_trap: {
    name: 'High-Line Offside Trap',
    zoneLabel: 'OFFSIDE LINE',
    shortCue: 'Step up together the instant the passer drops their head',
  },
  counter_press_5sec: {
    name: '5-Second Counter-Press',
    zoneLabel: 'COUNTER-PRESS',
    shortCue: 'Swarm the ball carrier for 5 seconds before they can look up',
  },
  diamond_rotation_121: {
    name: 'Moving Diamond Rotation',
    zoneLabel: 'DIAMOND',
    shortCue: 'Pass and rotate clockwise so man-markers collide',
  },
  back_post_isolation: {
    name: 'Back-Post Isolation',
    zoneLabel: 'BACK POST',
    shortCue: 'Overload one side then switch to the isolated far-post runner',
  },
  switch_of_play_diagonal: {
    name: 'Diagonal Switch of Play',
    zoneLabel: 'WEAK SIDE',
    shortCue: 'Pull the block across then whip the diagonal into acres of space',
  },
  decoy_run_opening_lane: {
    name: 'Decoy Run Lane Opener',
    zoneLabel: 'PASSING LANE',
    shortCue: 'Sprint across the CB to drag him away and clear the vertical lane',
  },
  flank_2v1_overload: {
    name: 'Flank 2v1 Overload',
    zoneLabel: '2v1 FLANK',
    shortCue: 'Fix the fullback on the ball and slide the spare runner through',
  },
  goalkeeper_plus_one: {
    name: 'Keeper +1 Build-Up',
    zoneLabel: 'GK +1',
    shortCue: 'Step the keeper up as the spare man to break a high press',
  },
  box_midfield_superiority: {
    name: 'Box Midfield 4v3',
    zoneLabel: 'BOX MIDFIELD',
    shortCue: 'Two deep pivots + two high 10s always outnumber a flat three',
  },
  mid_block_compact_shift: {
    name: 'Compact Mid-Block Shift',
    zoneLabel: 'MID-BLOCK',
    shortCue: 'Slide as a unit on a string so there is zero space between lines',
  },
  fast_vertical_counter_3v2: {
    name: '3v2 Transition Delay',
    zoneLabel: '3v2 COUNTER',
    shortCue: 'Delay the ball carrier for two seconds until recovery runs arrive',
  },
  wall_pass_give_and_go: {
    name: 'Give-and-Go Wall Pass',
    zoneLabel: 'ONE-TWO',
    shortCue: 'Bounce it off the wall and explode past the flat-footed marker',
  },
  underlap_inside_channel: {
    name: 'Inside Half-Space Underlap',
    zoneLabel: 'HALF-SPACE',
    shortCue: 'Winger holds width while the fullback slices into the half-space',
  },
  free_kick_decoy_wall: {
    name: 'Decoy Free-Kick Slip',
    zoneLabel: 'WALL BLIND',
    shortCue: 'Dummy run freezes the wall while the slider slips inside',
  },
  rest_defense_pivot_anchor: {
    name: 'Pivot Balance Anchor',
    zoneLabel: 'PIVOT SHIELD',
    shortCue: 'One midfielder joins the attack; the other locks the counter lane',
  },
  pressing_cue_bad_backpass: {
    name: 'Back-Pass Press Trigger',
    zoneLabel: 'PRESS CUE',
    shortCue: 'Jump on every backwards pass with curved runs blocking the middle',
  },
  double_pivot_screen: {
    name: 'Double-Pivot Seesaw',
    zoneLabel: 'DOUBLE PIVOT',
    shortCue: 'One steps to press, one drops to screen — never both at once',
  },
};

interface EnglishScenarioTemplate {
  keySubjectAr: string;
  subjectEn: string;
  shortCalloutEn: string;
  problemEn: string;
  solutionEn: string;
  ruleLine1En: string;
  ruleLine2En: string;
  debateEn: string;
}

const ENGLISH_SCENARIO_MAP: EnglishScenarioTemplate[] = [
  {
    keySubjectAr: 'تحوّل 3-2-1 إلى 2-3-1 بالاستحواذ',
    subjectEn: 'the 3-2-1 to 2-3-1 shape shift',
    shortCalloutEn: 'FLAT BACK 3 ❌',
    problemEn: 'Your back three stay flat in possession, starving your striker and burning out your midfield in ten minutes.',
    solutionEn: 'The ball-side fullback bombs on as a winger while the far-side fullback tucks next to the centre-back to lock rest defense.',
    ruleLine1En: 'Ball-side fullback bombs on → Far-side tucks in',
    ruleLine2En: 'One mid joins the attack → One locks the counter',
    debateEn: 'In 7-a-side: start 3-2-1 and morph, or run 2-3-1 from minute one?',
  },
  {
    keySubjectAr: 'دوران المعيّن المتحرّك 1-2-1',
    subjectEn: 'the 1-2-1 moving diamond rotation',
    shortCalloutEn: 'STATIC DIAMOND ❌',
    problemEn: 'Standing still against tight man-marking kills every passing lane and traps the ball carrier.',
    solutionEn: 'Rotate the diamond clockwise on every pass — winger vacates the pocket and the defender steps straight into it.',
    ruleLine1En: 'Pass and rotate clockwise immediately',
    ruleLine2En: 'Stretch the depth → Back man locks rest defense',
    debateEn: 'In 5-a-side: do you trust 1v1 skills or nonstop diamond rotation?',
  },
  {
    keySubjectAr: 'تشكيل مربع الوسط لكسر الضغط',
    subjectEn: 'the box midfield overload',
    shortCalloutEn: 'FLAT MIDFIELD ❌',
    problemEn: 'Standing on one horizontal line lets a three-man press shut down all your angles in one step.',
    solutionEn: 'Build a box midfield — two deep pivots and two high pockets — creating a 4v3 overload every single time.',
    ruleLine1En: 'Never stand flat on the same line in midfield',
    ruleLine2En: 'Form a diagonal box → Break the press in two touches',
    debateEn: 'Can a Sunday League team pull off a box midfield without training?',
  },
  {
    keySubjectAr: 'البناء بثلاثي خلفي مع صعود الحارس',
    subjectEn: 'Keeper +1 build-up from the back',
    shortCalloutEn: 'HOOFING IT LONG ❌',
    problemEn: 'Panicking and lumping it long against a high press hands possession straight back within four seconds.',
    solutionEn: 'Split your centre-backs wide and step the keeper up as the extra man — bait the striker, then clip it into the free lane.',
    ruleLine1En: 'Split the CBs wide → Keeper steps up as +1',
    ruleLine2En: 'Bait the first presser → Play into the open lane',
    debateEn: 'Do you let your keeper build with his feet or clear it first time?',
  },
  {
    keySubjectAr: 'تحرك النقطة العمياء خلف المدافع',
    subjectEn: 'the blind-side ghost run',
    shortCalloutEn: 'IN HIS VISION ❌',
    problemEn: 'Waiting for the ball to feet inside the defender’s sightline lets him watch both you and the ball effortlessly.',
    solutionEn: 'Peel behind his shoulder out of his vision, then explode diagonally the exact split-second the passer lifts his head.',
    ruleLine1En: 'Disappear behind the defender’s shoulder first',
    ruleLine2En: 'Dart diagonally the moment he ball-watches',
    debateEn: 'Deadlier striker: raw pace on the ball or lethal blind-side runs?',
  },
  {
    keySubjectAr: 'الهروب من ظل التغطية في الوسط',
    subjectEn: 'escaping the cover shadow',
    shortCalloutEn: 'COVER SHADOW ❌',
    problemEn: 'Calling for the ball while hiding directly behind the opponent’s striker gives your centre-back zero passing lane.',
    solutionEn: 'Take two sharp lateral steps out of the cover shadow and open your hips at 45° to receive on the half-turn.',
    ruleLine1En: 'Two lateral steps out of the cover shadow',
    ruleLine2En: 'Open your hips 45° → Receive on the half-turn',
    debateEn: 'Honest question: how many midfielders actually check their cover shadow?',
  },
  {
    keySubjectAr: 'ركض التمويه لفتح ممر التمرير',
    subjectEn: 'the decoy run lane opener',
    shortCalloutEn: 'BLOCKED LANE ❌',
    problemEn: 'Every teammate waits statically for the ball, leaving the middle completely clogged.',
    solutionEn: 'Sprint diagonally across the centre-back to drag him out of position, opening a clean vertical lane for your teammate.',
    ruleLine1En: 'Run to clear space — not just to get the ball',
    ruleLine2En: 'Drag the CB across → Open the lane behind you',
    debateEn: 'Would you rate the selfless decoy runner higher than the goalscorer?',
  },
  {
    keySubjectAr: 'سقوط المهاجم الوهمي وانطلاق الجناح',
    subjectEn: 'the False 9 drop and winger burst',
    shortCalloutEn: 'PINNED STRIKER ❌',
    problemEn: 'Your striker wrestles with the centre-back all match while the wingers stay glued to the touchline.',
    solutionEn: 'Drop the striker deep to drag the CB out, triggering an immediate diagonal burst from the winger into the space left behind.',
    ruleLine1En: 'Striker drops deep → CB gets dragged out',
    ruleLine2En: 'Winger bursts diagonally into the vacated lane',
    debateEn: 'Target man up top or False 9 with flying wingers?',
  },
  {
    keySubjectAr: 'عزل القائم البعيد بالطرف العكسي',
    subjectEn: 'back-post isolation',
    shortCalloutEn: 'CROWDED FLANK ❌',
    problemEn: 'Forcing crosses into a packed near post hands defenders an easy clearance every time.',
    solutionEn: 'Overload the ball side to suck the whole defense over, then whip the switch to your isolated runner on the back post.',
    ruleLine1En: 'Overload one side to pull the whole block across',
    ruleLine2En: 'Switch to the weak side → Free back-post tap-in',
    debateEn: 'Best weapon against a low block: quick combinations or far-post switches?',
  },
  {
    keySubjectAr: 'تمريرة الرجل الثالث لكسر الخطوط',
    subjectEn: 'the third-man combination',
    shortCalloutEn: 'TELEGRAPHED PASS ❌',
    problemEn: 'Trying to force a direct pass into your marked midfielder gets intercepted and sparks an instant counter.',
    solutionEn: 'Clip it into the striker to bounce first-time into the third-man runner arriving unmarked facing forward.',
    ruleLine1En: 'Can’t hit your teammate direct? Bounce off the 9',
    ruleLine2En: 'Third-man runner arrives facing goal unopposed',
    debateEn: 'Is the third-man run the single most unstoppable pattern in football?',
  },
  {
    keySubjectAr: 'قرار الـ 2 ضد 1 على الطرف',
    subjectEn: 'executing a wide 2v1 overload',
    shortCalloutEn: 'RUSHED 2v1 ❌',
    problemEn: 'Passing too early in a 2v1 lets the lone fullback recover and shut down both options.',
    solutionEn: 'Drive straight at the fullback to commit his hips, then slip the weighted pass into the spare runner’s stride.',
    ruleLine1En: 'Drive at the defender to freeze his hips first',
    ruleLine2En: 'Wait for him to commit → Slide the spare man in',
    debateEn: 'In a 2v1: slip the overlap early or commit the defender first?',
  },
  {
    keySubjectAr: 'التمريرة الخلفية الأرضية (Cutback) مقابل العرضية العالية',
    subjectEn: 'the half-space cutback vs floated cross',
    shortCalloutEn: 'HOPEFUL CROSS ❌',
    problemEn: 'Floating high crosses into a crowded six-yard box gives centre-backs and keepers a 90% win rate.',
    solutionEn: 'Attack the byline to drag defenders onto the goal line, then cut it back along the grass to the late runner at the penalty spot.',
    ruleLine1En: 'Skip floated crosses — drive to the byline',
    ruleLine2En: 'Low cutback to the penalty spot beats every keeper',
    debateEn: 'Floated cross to the big striker or low cutback every time?',
  },
  {
    keySubjectAr: 'قراءة التوقيت الصحيح للاختراق الداخلي (Underlap)',
    subjectEn: 'the half-space underlap',
    shortCalloutEn: 'CLOGGED WING ❌',
    problemEn: 'Always overlapping outside crowds the touchline and kills your shooting angle.',
    solutionEn: 'Keep the winger wide to pin the fullback while the supporting runner slices straight through the inside half-space.',
    ruleLine1En: 'Winger hugs the touchline to pin the fullback',
    ruleLine2En: 'Support slices inside the half-space for the shot',
    debateEn: 'Deadlier flank move: classic outside overlap or inside underlap?',
  },
  {
    keySubjectAr: 'فخ مصيدة الضغط على الخط الجانبي',
    subjectEn: 'the touchline press trap',
    shortCalloutEn: 'RANDOM PRESS ❌',
    problemEn: 'Chasing the ball in the middle wastes stamina and gets bypassed with one simple wall pass.',
    solutionEn: 'Show them outside on purpose, then spring a 3-man press trap the instant the ball hits the touchline.',
    ruleLine1En: 'Funnel them outside — the touchline is your extra defender',
    ruleLine2En: 'Trigger the trap on the pass, never after the control',
    debateEn: 'High press from the first whistle or set touchline traps in a mid-block?',
  },
  {
    keySubjectAr: 'الضغط العكسي خلال 5 ثوانٍ بعد الفقدان',
    subjectEn: 'the 5-second counter-press',
    shortCalloutEn: 'SWITCHING OFF ❌',
    problemEn: 'Throwing your hands up for two seconds after losing the ball gives the opponent an easy counter-attack.',
    solutionEn: 'The nearest three players swarm the ball carrier immediately for five seconds — win it high or drop into shape.',
    ruleLine1En: 'Lose the ball → Swarm for 5 seconds immediately',
    ruleLine2En: 'No win in 5 seconds? Sprint back into compact shape',
    debateEn: 'Can your weekend squad actually sustain a 5-second counter-press?',
  },
  {
    keySubjectAr: 'إشارة الضغط على التمريرة الخلفية',
    subjectEn: 'the back-pass pressing trigger',
    shortCalloutEn: 'PRESSING BLIND ❌',
    problemEn: 'One player sprinting alone at the defence leaves massive holes behind him.',
    solutionEn: 'Use every slow back-pass or bouncing touch as the collective trigger — curve your run to cut the pitch in half.',
    ruleLine1En: 'Back-pass or heavy touch = instant team press trigger',
    ruleLine2En: 'Curve your run → Cut off the switch across the back',
    debateEn: 'Best pressing trigger: a slow back-pass or a fullback facing his own goal?',
  },
  {
    keySubjectAr: 'إغلاق العمق وإجبار الخصم للطرف',
    subjectEn: 'locking the central channel',
    shortCalloutEn: 'OPEN MIDDLE ❌',
    problemEn: 'Jumping out wide leaves the central corridor wide open for line-breaking vertical passes.',
    solutionEn: 'Keep your midfield narrow to lock the middle and funnel every attack into harmless wide areas.',
    ruleLine1En: 'Protect the middle first — never open the central lane',
    ruleLine2En: 'Force them wide → Defend crosses with numbers back',
    debateEn: 'Defending a lead: lock the middle narrow or press them high?',
  },
  {
    keySubjectAr: 'ثنائية الأوفرلاب المتوازنة على الطرف',
    subjectEn: 'the balanced fullback overlap',
    shortCalloutEn: 'EXPOSED FLANK ❌',
    problemEn: 'Sending the fullback forward without cover leaves a highway behind him on the counter.',
    solutionEn: 'Winger tucks into the half-space as the fullback overlaps, while the pivot slides across to cover the vacated channel.',
    ruleLine1En: 'Winger tucks inside → Fullback overlaps at pace',
    ruleLine2En: 'Pivot slides over → Zero counter space left behind',
    debateEn: 'Who covers the overlapping fullback: the pivot or the near centre-back?',
  },
  {
    keySubjectAr: 'ثنائي الارتكاز وتبادل التغطية (قاعدة الميزان)',
    subjectEn: 'the double-pivot seesaw rule',
    shortCalloutEn: 'BOTH JUMPING ❌',
    problemEn: 'Both central midfielders chasing the ball at once rips a giant hole straight in front of your defence.',
    solutionEn: 'Move like a seesaw — when one pivot steps up to press or join the attack, the other automatically anchors the centre.',
    ruleLine1En: 'One pivot steps out → The other anchors the middle',
    ruleLine2En: 'Never leave both pivots on the same horizontal line',
    debateEn: 'Single holding 6 or a double pivot seesaw in small-sided games?',
  },
  {
    keySubjectAr: 'تثبيت الظهير بالجناح العكسي وفتح المثلث',
    subjectEn: 'the inverted winger triangle',
    shortCalloutEn: 'ISOLATED WINGER ❌',
    problemEn: 'Hugging the touchline every time traps your winger 1v2 with nowhere to combine.',
    solutionEn: 'Tuck inside to pin their fullback narrow, creating a sharp passing triangle with your midfielder and overlapping runner.',
    ruleLine1En: 'Tuck into the half-space to pin their fullback',
    ruleLine2En: 'Triangle opens both the inside shot and outside run',
    debateEn: 'Touchline winger whipping crosses or inverted winger attacking the half-space?',
  },
  {
    keySubjectAr: 'جملة الركنية — لمسة القائم القريب القاتلة',
    subjectEn: 'the near-post corner flick routine',
    shortCalloutEn: 'WASTED CORNER ❌',
    problemEn: 'Floating slow corners into the keeper’s gloves wastes your best set-piece chances.',
    solutionEn: 'Screen the front marker while your sharpest runner darts to the near post to flick it across the six-yard box.',
    ruleLine1En: 'Whip it flat and hard toward the near post',
    ruleLine2En: 'Near-post flick turns the far post into a tap-in',
    debateEn: 'Better corner routine: near-post flick or short corner overload?',
  },
  {
    keySubjectAr: 'جملة رمية التماس (الأوت) وكسر الضغط الجانبي',
    subjectEn: 'the throw-in press breaker',
    shortCalloutEn: 'LOST THROW-IN ❌',
    problemEn: 'Throwing blindly down the line into a marked teammate gives away possession 70% of the time.',
    solutionEn: 'One runner checks short to drag the marker while a second spins into the pocket for a clean one-touch bounce.',
    ruleLine1En: 'Never throw straight into a flat-footed marker',
    ruleLine2En: 'Double movement: decoy checks, spare man spins open',
    debateEn: 'Do Sunday League teams underestimate how many goals come from throw-ins?',
  },
  {
    keySubjectAr: 'جملة ضربة البداية المفاجئة في 6 ثوانٍ',
    subjectEn: 'the 6-second kickoff routine',
    shortCalloutEn: 'SLOW KICKOFF ❌',
    problemEn: 'Passing lazily backwards at kickoff wastes the one moment the opposition isn’t fully locked in.',
    solutionEn: 'Two crisp decoy passes pull their line two yards up, launching an instant diagonal into the winger sprinting in behind.',
    ruleLine1En: 'Two decoy touches pull their defence up two yards',
    ruleLine2En: 'Whip the diagonal behind before they settle',
    debateEn: 'Smart planned kickoff play or keep calm possession from second one?',
  },
  {
    keySubjectAr: 'جملة الركلة الحرة الذكية بجانب الحائط',
    subjectEn: 'the decoy wall free-kick slip',
    shortCalloutEn: 'HITTING THE WALL ❌',
    problemEn: 'Smashing every free kick straight into the wall wastes prime edge-of-the-box zones.',
    solutionEn: 'Fake the shot over the wall while a runner slips round the blind side of the wall for a low first-time finish.',
    ruleLine1En: 'Sell the direct strike to freeze the wall',
    ruleLine2En: 'Slip the runner round the wall’s blind side',
    debateEn: 'Edge of the box: whip it over the wall or run a sneaky slip play?',
  },
  {
    keySubjectAr: 'إنقاذ أزمة التقدم بفارق هدف بآخر 5 دقائق',
    subjectEn: 'seeing out a 1-goal lead in the final 5 minutes',
    shortCalloutEn: 'PANIC CLEARANCE ❌',
    problemEn: 'Dropping onto your own penalty spot and hoofing every ball back invites wave after wave until you concede.',
    solutionEn: 'Keep a compact mid-block, hold the ball in the corners with triangles, and force the opponent to chase.',
    ruleLine1En: 'Don’t park inside your own 6-yard box',
    ruleLine2En: 'Compact mid-block + corner triangles kill the clock',
    debateEn: 'Up 1-0 with 5 minutes left: drop deep to defend or keep the ball high?',
  },
  {
    keySubjectAr: 'التعامل مع المرتدة القاتلة 3 ضد 2',
    subjectEn: 'defending a 3v2 counter-attack',
    shortCalloutEn: 'DIVING IN 3v2 ❌',
    problemEn: 'Diving into a reckless tackle in a 3v2 leaves your partner exposed 2v1 and concedes instantly.',
    solutionEn: 'Backpedal and delay the ball carrier toward the outside for just two seconds — that buys time for recovery runs.',
    ruleLine1En: 'In a 3v2, your job is to DELAY — never dive in',
    ruleLine2En: 'Buy just two seconds → Recovery runs kill the threat',
    debateEn: 'In a 3v2 counter: delay the ball carrier or gamble on the early tackle?',
  },
  {
    keySubjectAr: 'فك التكتل الدفاعي المتأخر بـ 3 خطوات',
    subjectEn: 'unlocking a stubborn low block',
    shortCalloutEn: 'STUCK VS LOW BLOCK ❌',
    problemEn: 'Slow side-to-side passes in front of a low block never move a single defender out of shape.',
    solutionEn: 'Pull the block across with a fast overload, switch into the half-space, and strike with a third-man dart.',
    ruleLine1En: 'Shift the low block side-to-side at high tempo',
    ruleLine2En: 'Strike the half-space the second a gap opens',
    debateEn: 'Best low-block killer: rapid switches of play or brave 1v1 dribbling?',
  },
  {
    keySubjectAr: 'ضبط خط الدفاع المتقدم ومصيدة التسلل',
    subjectEn: 'timing the high-line offside trap',
    shortCalloutEn: 'BROKEN LINE ❌',
    problemEn: 'One defender dropping a yard deeper plays the entire opposition attack onside.',
    solutionEn: 'Hold the line strictly on the centre-back’s voice and step up in unison the instant the passer looks down.',
    ruleLine1En: 'No pressure on the ball = drop early, don’t hold high',
    ruleLine2En: 'Passer drops his head = step up together as one',
    debateEn: 'High line with an offside trap or play it safe five yards deeper?',
  },
];

function matchEnglishTemplate(idea: Pick<IdeaRecord, 'title' | 'pillar' | 'defaultMoves'>): EnglishScenarioTemplate {
  const exact = ENGLISH_SCENARIO_MAP.find((t) => idea.title.includes(t.keySubjectAr));
  if (exact) return exact;

  // Match by first moveId to stay 100% faithful to the 3D choreography
  const move0 = idea.defaultMoves[0];
  if (move0) {
    const moveHintMap: Partial<Record<TacticalMoveId, string>> = {
      morph_321_to_222: 'تحوّل 3-2-1 إلى 2-3-1 بالاستحواذ',
      diamond_rotation_121: 'دوران المعيّن المتحرّك 1-2-1',
      box_midfield_superiority: 'تشكيل مربع الوسط لكسر الضغط',
      goalkeeper_plus_one: 'البناء بثلاثي خلفي مع صعود الحارس',
      blind_side_ghost_run: 'تحرك النقطة العمياء خلف المدافع',
      cover_shadow_escape: 'الهروب من ظل التغطية في الوسط',
      decoy_run_opening_lane: 'ركض التمويه لفتح ممر التمرير',
      false9_drop_space_attack: 'سقوط المهاجم الوهمي وانطلاق الجناح',
      back_post_isolation: 'عزل القائم البعيد بالطرف العكسي',
      third_man_combination: 'تمريرة الرجل الثالث لكسر الخطوط',
      flank_2v1_overload: 'قرار الـ 2 ضد 1 على الطرف',
      half_space_cutback: 'التمريرة الخلفية الأرضية (Cutback) مقابل العرضية العالية',
      underlap_inside_channel: 'قراءة التوقيت الصحيح للاختراق الداخلي (Underlap)',
      touchline_pressing_trap: 'فخ مصيدة الضغط على الخط الجانبي',
      counter_press_5sec: 'الضغط العكسي خلال 5 ثوانٍ بعد الفقدان',
      pressing_cue_bad_backpass: 'إشارة الضغط على التمريرة الخلفية',
      central_channel_lock: 'إغلاق العمق وإجبار الخصم للطرف',
      fullback_overlap: 'ثنائية الأوفرلاب المتوازنة على الطرف',
      double_pivot_screen: 'ثنائي الارتكاز وتبادل التغطية (قاعدة الميزان)',
      inverted_winger_pin: 'تثبيت الظهير بالجناح العكسي وفتح المثلث',
      corner_near_post_flick: 'جملة الركنية — لمسة القائم القريب القاتلة',
      throw_in_overload: 'جملة رمية التماس (الأوت) وكسر الضغط الجانبي',
      kickoff_direct_diagonal: 'جملة ضربة البداية المفاجئة في 6 ثوانٍ',
      free_kick_decoy_wall: 'جملة الركلة الحرة الذكية بجانب الحائط',
      mid_block_compact_shift: 'إنقاذ أزمة التقدم بفارق هدف بآخر 5 دقائق',
      fast_vertical_counter_3v2: 'التعامل مع المرتدة القاتلة 3 ضد 2',
      switch_of_play_diagonal: 'فك التكتل الدفاعي المتأخر بـ 3 خطوات',
      high_line_offside_trap: 'ضبط خط الدفاع المتقدم ومصيدة التسلل',
    };
    const key = moveHintMap[move0];
    if (key) {
      const byMove = ENGLISH_SCENARIO_MAP.find((t) => t.keySubjectAr === key);
      if (byMove) return byMove;
    }
  }

  // Fallback by pillar
  const pillarIdx: Record<IdeaRecord['pillar'], number> = {
    formations: 0,
    off_ball: 4,
    decision_making: 9,
    pressing_transitions: 13,
    roles_triangles: 17,
    errors_set_pieces: 20,
    match_crises: 25,
  };
  return ENGLISH_SCENARIO_MAP[pillarIdx[idea.pillar]] ?? ENGLISH_SCENARIO_MAP[0]!;
}

export function buildEnglishIdeaSummary(
  idea: Pick<
    IdeaRecord,
    'title' | 'pitchFormat' | 'pillar' | 'cognitiveFormat' | 'problemSummary' | 'tacticalSolution' | 'hookPreview' | 'defaultMoves'
  >
): EnglishIdeaSummary {
  const tpl = matchEnglishTemplate(idea);
  const pitch = pitchLabelEn(idea.pitchFormat);
  const move0 = MOVE_ENGLISH_META[idea.defaultMoves[0] ?? 'third_man_combination'];

  const title = `${move0.name} in ${pitch} — Tactical Breakdown`;
  const hookPreview = `Stop getting exposed in ${pitch} — master ${tpl.subjectEn} in 30 seconds.`;

  return {
    title,
    hookPreview,
    problemSummary: tpl.problemEn,
    tacticalSolution: tpl.solutionEn,
  };
}

export function buildEnglishProductionPack(
  idea: IdeaRecord,
  arPkg: ProductionPackage18
): {
  en: EnglishProductionPack;
  sceneEnFields: Array<{
    phaseLabelEn: string;
    voiceLineEn: string;
    onScreenTextEn: string;
  }>;
} {
  const tpl = matchEnglishTemplate(idea);
  const pitch = pitchLabelEn(idea.pitchFormat);
  const move0 = MOVE_ENGLISH_META[arPkg.scenes[0]?.moveId ?? idea.defaultMoves[0] ?? 'third_man_combination'];
  const move1 = MOVE_ENGLISH_META[arPkg.scenes[2]?.moveId ?? idea.defaultMoves[1] ?? 'fullback_overlap'];
  const move2 = MOVE_ENGLISH_META[arPkg.scenes[3]?.moveId ?? idea.defaultMoves[2] ?? 'rest_defense_4man_wall'];

  const hookTexts: string[] = [
    `The secret to ${tpl.subjectEn} in ${pitch} happens BEFORE the pass.`,
    `The #1 mistake in ${pitch} that gifts opponents a free counter-attack.`,
    `Why does ${tpl.subjectEn} fail in ${pitch} even with quick players?`,
    `In ${pitch}: force the direct pass or drag the marker first?`,
    `Keep losing the ball under pressure in ${pitch}? Watch this fix.`,
    `One simple movement in ${pitch} unlocks a 1v1 every single game.`,
    `${move1.name} isn’t about skill — it’s a two-touch space trap.`,
  ];

  const hookCandidates: EnglishHookCandidate[] = arPkg.hookLab.candidates.map((c, idx) => ({
    id: c.id,
    patternEn: HOOK_PATTERN_EN[c.pattern] ?? 'Tactical Hook',
    text: hookTexts[idx % hookTexts.length]!,
  }));

  const selectedCand =
    hookCandidates.find((c) => c.id === arPkg.hookLab.selectedHookId) ??
    hookCandidates[0] ?? {
      id: 'hook-1',
      patternEn: 'Hidden Tactical Reveal',
      text: hookTexts[0]!,
    };

  const sceneEnTemplates: Array<{
    phaseLabelEn: string;
    voiceLineEn: string;
    onScreenTextEn: string;
  }> = [
    {
      phaseLabelEn: 'Instant Hook',
      voiceLineEn: selectedCand.text,
      onScreenTextEn: tpl.shortCalloutEn,
    },
    {
      phaseLabelEn: 'Mistake Breakdown',
      voiceLineEn: `Look at what goes wrong: ${tpl.problemEn}`,
      onScreenTextEn: 'THE FATAL GAP ⚠️',
    },
    {
      phaseLabelEn: 'Tactical Fix',
      voiceLineEn: `Here’s the smart fix: ${tpl.solutionEn}`,
      onScreenTextEn: move1.name.toUpperCase(),
    },
    {
      phaseLabelEn: 'Payoff & Balance',
      voiceLineEn: `Watch the pitch open up: ${move2.shortCue} while rest defense locks the counter.`,
      onScreenTextEn: 'LANE UNLOCKED ✅',
    },
    {
      phaseLabelEn: 'Saveable Rule Card',
      voiceLineEn: `Save this two-line rule for your squad: ${tpl.ruleLine1En}. ${tpl.ruleLine2En}.`,
      onScreenTextEn: 'SAVE THE RULE ⚖️',
    },
    {
      phaseLabelEn: '50/50 Debate & Close',
      voiceLineEn: `Send this to your team group chat — and tell me in the comments: ${tpl.debateEn}`,
      onScreenTextEn: 'YOUR TAKE BELOW 👇',
    },
  ];

  // Match exact number of scenes in arPkg (supports custom Text-to-Reel scripts of any length!)
  const sceneEnFields = arPkg.scenes.map((sc, idx) => {
    const moveMeta = MOVE_ENGLISH_META[sc.moveId];
    if (idx < sceneEnTemplates.length) {
      return sceneEnTemplates[idx]!;
    }
    return {
      phaseLabelEn: `Beat ${idx + 1} · ${moveMeta.name}`,
      voiceLineEn: `${moveMeta.shortCue} in ${pitch}.`,
      onScreenTextEn: moveMeta.name.toUpperCase(),
    };
  });

  const fullVoiceoverScript = sceneEnFields.map((s) => s.voiceLineEn).join('\n');
  const hashtags = [
    '#footballtactics',
    pitchHashtagEn(idea.pitchFormat),
    '#tacticalanalysis',
    '#socceriq',
    '#MAYDAN',
  ];

  const caption = `${selectedCand.text}\n\n${tpl.solutionEn}\n\n• ${tpl.ruleLine1En}\n• ${tpl.ruleLine2En}\n\nSave & share this with your squad before your next match 👇\n${tpl.debateEn}\n\n${hashtags.join(' ')}`;

  const en: EnglishProductionPack = {
    title: `${move0.name} — ${pitch} Breakdown`,
    targetAudienceAndPitch: `Football fans, ${pitch} & Sunday League players · ${pitch}`,
    selectedHook: selectedCand.text,
    hookCandidates,
    fullVoiceoverScript,
    voiceAndSfxDirection:
      'Sharp, confident football analyst delivery (1.00x natural pace, Orus TTS or recorded voiceover) + light pitch SFX only (pass crispness, whistle, whoosh) — zero music.',
    finalRevealAndSaveRule: {
      revealBeat: `Shift from the mistake straight into ${move1.name} with rest defense locked.`,
      ruleLine1: tpl.ruleLine1En,
      ruleLine2: tpl.ruleLine2En,
    },
    thumbnailConcept: {
      headline: tpl.shortCalloutEn,
      visualComposition: `Clean top-down 3D ${pitch} Dark Emerald pitch, gold geometric tokens vs matte grey defenders with an emerald tactical arrow.`,
    },
    captionAndHashtags: {
      caption,
      hashtags,
    },
    debateQuestion5050: tpl.debateEn,
  };

  return { en, sceneEnFields };
}

/**
 * Ensures any IdeaRecord + ProductionPackage18 (including older IndexedDB records)
 * always has complete, non-destructive parallel AR + EN tracks without mutating AR copy.
 */
export function ensureBilingualProduction(
  idea: IdeaRecord,
  pkg: ProductionPackage18
): ProductionPackage18 {
  const hasEnPack = Boolean(pkg.en && pkg.en.fullVoiceoverScript && pkg.en.finalRevealAndSaveRule?.ruleLine1);
  const allScenesHaveEn = pkg.scenes.every(
    (sc) => Boolean(sc.voiceLineEn && sc.onScreenTextEn)
  );
  if (hasEnPack && allScenesHaveEn) {
    return pkg;
  }

  const built = buildEnglishProductionPack(idea, pkg);
  const scenes = pkg.scenes.map((sc, idx) => ({
    ...sc,
    phaseLabelEn: sc.phaseLabelEn || built.sceneEnFields[idx]?.phaseLabelEn || `Scene ${idx + 1}`,
    voiceLineEn: sc.voiceLineEn || built.sceneEnFields[idx]?.voiceLineEn || '',
    onScreenTextEn: sc.onScreenTextEn || built.sceneEnFields[idx]?.onScreenTextEn || 'MAYDAN',
  }));

  return {
    ...pkg,
    scenes,
    en: pkg.en ?? built.en,
  };
}

export function resolveLocalizedZoneLabel(
  arabicLabel: string | undefined,
  moveId: TacticalMoveId,
  lang: ReelLanguage
): string | undefined {
  if (!arabicLabel) return undefined;
  if (lang === 'ar') return arabicLabel;
  return MOVE_ENGLISH_META[moveId]?.zoneLabel ?? 'KEY SPACE';
}
