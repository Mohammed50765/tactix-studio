import { buildFormationPlayers, MATCH_FORMAT_PRESETS } from './matchFormats';
import { TacticalScenarioDefinition } from './types';

const PRESET_5V5 = MATCH_FORMAT_PRESETS['5v5'];
const PRESET_6V6 = MATCH_FORMAT_PRESETS['6v6'];
const PRESET_7V7 = MATCH_FORMAT_PRESETS['7v7'];

/**
 * Reusable declarative tactical scenario library for MAYDAN Human Motion Studio.
 * Covers single-player biomechanics + all 5 required multi-player collective football demonstrations:
 * A. Defensive Line, B. Pressing, C. Defensive Cover, D. Attacking Movement (Cut-Inside & One-Two/Overlap), E. Transitions.
 */
export const TACTICAL_SCENARIOS: TacticalScenarioDefinition[] = [
  {
    id: 'single-player-lab',
    category: 'single-lab',
    titleAr: 'ورشة حركة اللاعب الفردي',
    titleEn: 'Single Athlete Motion Workbench',
    descriptionAr: 'مساحة تفاعلية لإتقان حركة لاعب كرة قدم واحد وتزامن ملامسة الكرة.',
    descriptionEn: 'Focused interactive workbench for one football athlete, natural locomotion and ball-contact timing.',
    durationSec: 15.2,
    loop: true,
    ballStart: { x: 0, y: 0.115, z: -3.28, ownerActorId: 'player_1' },
    players: [
      {
        id: 'player_1',
        label: 'Striker #9',
        jerseyNumber: 9,
        team: 'home',
        role: 'ST',
        startX: 0,
        startZ: -4.0,
        startHeadingDeg: 0,
        startsWithBall: true,
      },
    ],
    events: [],
    cameraCues: [],
    markers: [
      { timeSec: 0.0, labelAr: 'جاهز للتحكم التفاعلي', labelEn: 'Interactive Lab Ready' },
    ],
  },

  // A. DEFENSIVE LINE — 4 defenders advancing together, holding spacing, coordinated turning, dropping back & recovering
  {
    id: 'defensive-line-4',
    category: 'defensive-line',
    titleAr: 'A. خط الدفاع الرباعي (تقدم، ثبات المسافات، التفاف وارتداد)',
    titleEn: 'A. 4-Man Defensive Line (Advance, Spacing, Turn & Recovery)',
    descriptionAr: 'أربعة مدافعين يتقدمون معاً بمسافات متوازنة، يلتفون بتوقيت موحد ثم يرتدون بسرعة بعد فشل الضغط.',
    descriptionEn: 'Four defenders step up in unison keeping compact spacing, execute a coordinated 180° turn, and sprint into recovery.',
    durationSec: 13.5,
    loop: true,
    ballStart: { x: 0, y: 0.115, z: 12.0, ownerActorId: null },
    players: [
      { id: 'def_rb', label: 'RB #2', jerseyNumber: 2, team: 'home', role: 'RB', startX: 8.4, startZ: -10.0, startHeadingDeg: 0 },
      { id: 'def_rcb', label: 'CB #4', jerseyNumber: 4, team: 'home', role: 'CB', startX: 2.8, startZ: -10.0, startHeadingDeg: 0 },
      { id: 'def_lcb', label: 'CB #5', jerseyNumber: 5, team: 'home', role: 'CB', startX: -2.8, startZ: -10.0, startHeadingDeg: 0 },
      { id: 'def_lb', label: 'LB #3', jerseyNumber: 3, team: 'home', role: 'LB', startX: -8.4, startZ: -10.0, startHeadingDeg: 0 },
    ],
    events: [
      // Phase 1: Synchronized high-line advance (maintaining exact 5.6m spacing)
      { id: 'dl_adv_1', timeSec: 0.4, actorId: 'def_rb', type: 'move', targetX: 8.4, targetZ: 1.5, pace: 'jog', facingDeg: 0 },
      { id: 'dl_adv_2', timeSec: 0.4, actorId: 'def_rcb', type: 'move', targetX: 2.8, targetZ: 1.5, pace: 'jog', facingDeg: 0 },
      { id: 'dl_adv_3', timeSec: 0.4, actorId: 'def_lcb', type: 'move', targetX: -2.8, targetZ: 1.5, pace: 'jog', facingDeg: 0 },
      { id: 'dl_adv_4', timeSec: 0.4, actorId: 'def_lb', type: 'move', targetX: -8.4, targetZ: 1.5, pace: 'jog', facingDeg: 0 },

      // Phase 2: Lateral compact shift left while facing forward (defensive jockey/shuffle)
      { id: 'dl_shf_1', timeSec: 3.6, actorId: 'def_rb', type: 'move', targetX: 5.4, targetZ: 1.5, pace: 'jockey', facingDeg: 0 },
      { id: 'dl_shf_2', timeSec: 3.6, actorId: 'def_rcb', type: 'move', targetX: -0.2, targetZ: 1.5, pace: 'jockey', facingDeg: 0 },
      { id: 'dl_shf_3', timeSec: 3.6, actorId: 'def_lcb', type: 'move', targetX: -5.8, targetZ: 1.5, pace: 'jockey', facingDeg: 0 },
      { id: 'dl_shf_4', timeSec: 3.6, actorId: 'def_lb', type: 'move', targetX: -11.4, targetZ: 1.5, pace: 'jockey', facingDeg: 0 },

      // Phase 3: Controlled backward drop together (backpedaling while scanning ball)
      { id: 'dl_bck_1', timeSec: 6.2, actorId: 'def_rb', type: 'move', targetX: 5.4, targetZ: -4.5, pace: 'backward', facingDeg: 0 },
      { id: 'dl_bck_2', timeSec: 6.2, actorId: 'def_rcb', type: 'move', targetX: -0.2, targetZ: -4.5, pace: 'backward', facingDeg: 0 },
      { id: 'dl_bck_3', timeSec: 6.2, actorId: 'def_lcb', type: 'move', targetX: -5.8, targetZ: -4.5, pace: 'backward', facingDeg: 0 },
      { id: 'dl_bck_4', timeSec: 6.2, actorId: 'def_lb', type: 'move', targetX: -11.4, targetZ: -4.5, pace: 'backward', facingDeg: 0 },

      // Phase 4: Failed press alert -> coordinated 180° turn & recovery sprint back to box
      { id: 'dl_rec_1', timeSec: 9.2, actorId: 'def_rb', type: 'move', targetX: 6.8, targetZ: -16.5, pace: 'sprint' },
      { id: 'dl_rec_2', timeSec: 9.2, actorId: 'def_rcb', type: 'move', targetX: 2.0, targetZ: -16.5, pace: 'sprint' },
      { id: 'dl_rec_3', timeSec: 9.2, actorId: 'def_lcb', type: 'move', targetX: -2.8, targetZ: -16.5, pace: 'sprint' },
      { id: 'dl_rec_4', timeSec: 9.2, actorId: 'def_lb', type: 'move', targetX: -7.6, targetZ: -16.5, pace: 'sprint' },

      // Phase 5: Reset body orientation toward ball
      { id: 'dl_face_1', timeSec: 12.1, actorId: 'def_rb', type: 'hold_face', facingDeg: 0 },
      { id: 'dl_face_2', timeSec: 12.1, actorId: 'def_rcb', type: 'hold_face', facingDeg: 0 },
      { id: 'dl_face_3', timeSec: 12.1, actorId: 'def_lcb', type: 'hold_face', facingDeg: 0 },
      { id: 'dl_face_4', timeSec: 12.1, actorId: 'def_lb', type: 'hold_face', facingDeg: 0 },
    ],
    cameraCues: [
      { timeSec: 0.0, preset: 'tactical_overview', focusActorId: 'centroid' },
      { timeSec: 5.8, preset: 'broadcast', focusActorId: 'centroid' },
      { timeSec: 9.2, preset: 'tactical_overview', focusActorId: 'centroid' },
    ],
    markers: [
      { timeSec: 0.0, labelAr: '1) تقدم خط الدفاع الرباعي معاً', labelEn: '1) High Line Synchronized Advance' },
      { timeSec: 3.6, labelAr: '2) ترحيل جانبي متقارب', labelEn: '2) Compact Lateral Shift' },
      { timeSec: 6.2, labelAr: '3) تراجع خلفي منظم', labelEn: '3) Coordinated Backward Drop' },
      { timeSec: 9.2, labelAr: '4) التفاف 180° وارتداد سريع بعد كسر الضغط', labelEn: '4) 180° Turn & Recovery Sprint' },
    ],
  },

  // B & C. PRESSING + DEFENSIVE COVER
  {
    id: 'pressing-and-cover',
    category: 'pressing-cover',
    titleAr: 'B+C. الضغط والتغطية الدفاعية وإغلاق زاوية التمرير',
    titleEn: 'B+C. Pressing, Passing-Lane Cover & Line Shift',
    descriptionAr: 'مدافع يندفع للضغط على حامل الكرة، الثاني يغلق زاوية التمرير، وبقية الخط يغطي العمق.',
    descriptionEn: 'One defender initiates pressure on the ball carrier, a second screens the passing lane, and the back line covers depth.',
    durationSec: 11.5,
    loop: true,
    enableLeadTimeWindup: true,
    ballStart: { x: 4.5, y: 0.115, z: 6.2, ownerActorId: 'att_10' },
    players: [
      { id: 'def_press', label: 'CDM #6', jerseyNumber: 6, team: 'home', role: 'CDM', startX: 3.2, startZ: -1.5, startHeadingDeg: 10 },
      { id: 'def_lane', label: 'CB #4', jerseyNumber: 4, team: 'home', role: 'CB', startX: 0.4, startZ: -6.5, startHeadingDeg: 20 },
      { id: 'def_cover', label: 'CB #5', jerseyNumber: 5, team: 'home', role: 'CB', startX: -4.8, startZ: -7.2, startHeadingDeg: 35 },
      { id: 'att_10', label: 'CAM #10', jerseyNumber: 10, team: 'away', role: 'CM', startX: 4.5, startZ: 7.0, startHeadingDeg: 180, startsWithBall: true },
      { id: 'att_9', label: 'ST #9', jerseyNumber: 9, team: 'away', role: 'ST', startX: -1.6, startZ: -0.8, startHeadingDeg: 165 },
    ],
    events: [
      // Attacker #10 advances slightly with ball while #9 checks into pocket
      { id: 'pc_att_adv', timeSec: 0.3, actorId: 'att_10', type: 'move', targetX: 4.2, targetZ: 3.8, pace: 'walk' },
      { id: 'pc_st_chk', timeSec: 0.6, actorId: 'att_9', type: 'move', targetX: -0.8, targetZ: 0.2, pace: 'jog', facingDeg: 35 },

      // #6 initiates immediate curved press toward ball carrier
      { id: 'pc_press_1', timeSec: 0.8, actorId: 'def_press', type: 'press', targetX: 3.8, targetZ: 2.2, pace: 'sprint' },
      // #4 steps up directly into the diagonal passing lane between #10 and #9
      { id: 'pc_lane_1', timeSec: 1.0, actorId: 'def_lane', type: 'move', targetX: 1.6, targetZ: 2.0, pace: 'jog', facingDeg: 25 },
      // #5 tucks behind #4 to cover the central space behind the press
      { id: 'pc_cov_1', timeSec: 1.1, actorId: 'def_cover', type: 'move', targetX: -1.2, targetZ: -6.2, pace: 'jockey', facingDeg: 25 },

      // #10 tries a forced pass into #9, ball travels ~0.42s straight into #4's screen to intercept!
      { id: 'pc_pass_1', timeSec: 4.2, actorId: 'att_10', targetActorId: 'att_9', type: 'pass', targetX: -0.6, targetZ: 0.4, powerMps: 10.5, loftMps: 0.15 },
      { id: 'pc_int_1', timeSec: 4.62, actorId: 'def_lane', type: 'intercept', targetX: 1.5, targetZ: 1.9, pace: 'sprint' },

      // #4 secures possession and plays safe outlet to covering #5 while line reorganizes
      { id: 'pc_outlet', timeSec: 6.4, actorId: 'def_lane', targetActorId: 'def_cover', type: 'pass', targetX: -3.2, targetZ: -4.2, powerMps: 11.0, loftMps: 0.2 },
      { id: 'pc_cov_rec', timeSec: 6.3, actorId: 'def_cover', type: 'move', targetX: -3.2, targetZ: -4.2, pace: 'walk', facingDeg: 15 },
      { id: 'pc_press_drop', timeSec: 6.6, actorId: 'def_press', type: 'move', targetX: 2.4, targetZ: -2.0, pace: 'jog', facingDeg: 10 },
    ],
    cameraCues: [
      { timeSec: 0.0, preset: 'broadcast', focusActorId: 'ball' },
      { timeSec: 3.8, preset: 'follow', focusActorId: 'def_lane' },
      { timeSec: 6.8, preset: 'tactical_overview', focusActorId: 'centroid' },
    ],
    markers: [
      { timeSec: 0.0, labelAr: '1) انطلاق #6 للضغط على حامل الكرة', labelEn: '1) #6 Initiates Press on Carrier' },
      { timeSec: 1.0, labelAr: '2) #4 يغلق ممر التمرير و#5 يغطي العمق', labelEn: '2) #4 Screens Lane & #5 Covers Depth' },
      { timeSec: 4.2, labelAr: '3) قطع التمريرة واستعادة الاستحواذ', labelEn: '3) Interception & Ball Recovery' },
      { timeSec: 6.4, labelAr: '4) تمريرة أمان وتنظيم الخط', labelEn: '4) Safe Outlet & Line Reorganization' },
    ],
  },

  // D1. ATTACKING MOVEMENT — Winger receives wide, cuts inside, passes to supporting striker for shot
  {
    id: 'winger-cut-inside-pass',
    category: 'attacking',
    titleAr: 'D1. اختراق الجناح للعمق وتمريرة للمهاجم المساند',
    titleEn: 'D1. Winger Cut-Inside & Diagonal Striker Finish',
    descriptionAr: 'الجناح #11 يستلم على الخط، يقتحم العمق بالمراوغة، ويمرر بتوقيت متزامن للمهاجم #9 للتسديد.',
    descriptionEn: 'Winger #11 receives wide on the flank, drives diagonally inside, and releases a synchronized pass for striker #9 to shoot.',
    durationSec: 11.0,
    loop: true,
    enableLeadTimeWindup: true,
    ballStart: { x: 11.2, y: 0.115, z: -2.2, ownerActorId: 'att_rw' },
    players: [
      { id: 'att_rw', label: 'RW #11', jerseyNumber: 11, team: 'home', role: 'RW', startX: 11.4, startZ: -3.0, startHeadingDeg: -10, startsWithBall: true },
      { id: 'att_st', label: 'ST #9', jerseyNumber: 9, team: 'home', role: 'ST', startX: -1.8, startZ: 1.2, startHeadingDeg: 18 },
      { id: 'def_lb', label: 'LB #3', jerseyNumber: 3, team: 'away', role: 'LB', startX: 8.6, startZ: 4.5, startHeadingDeg: 165 },
      { id: 'def_cb', label: 'CB #4', jerseyNumber: 4, team: 'away', role: 'CB', startX: 1.2, startZ: 8.8, startHeadingDeg: 175 },
    ],
    events: [
      // Winger #11 drives diagonally from touchline into right half-space
      { id: 'wc_rw_cut', timeSec: 0.4, actorId: 'att_rw', type: 'move', targetX: 5.2, targetZ: 6.4, pace: 'jog' },
      // Defender #3 jockeys inside trying to contain
      { id: 'wc_lb_trk', timeSec: 0.5, actorId: 'def_lb', type: 'move', targetX: 6.2, targetZ: 8.0, pace: 'jockey', facingDeg: 170 },
      // Striker #9 times a curved diagonal run across CB #4 into the penalty zone
      { id: 'wc_st_run', timeSec: 1.2, actorId: 'att_st', type: 'move', targetX: 0.8, targetZ: 12.2, pace: 'sprint' },
      { id: 'wc_cb_trk', timeSec: 1.5, actorId: 'def_cb', type: 'move', targetX: 2.2, targetZ: 12.8, pace: 'jog', facingDeg: 185 },

      // Synchronized inside-foot pass from #11 into #9's stride
      { id: 'wc_pass', timeSec: 3.4, actorId: 'att_rw', targetActorId: 'att_st', type: 'pass', targetX: 0.9, targetZ: 12.5, powerMps: 13.8, loftMps: 0.25 },
      // #9 receives and takes one stride into shooting window
      { id: 'wc_st_set', timeSec: 4.9, actorId: 'att_st', type: 'move', targetX: 0.5, targetZ: 15.2, pace: 'jog' },
      // Synchronized instep strike on goal!
      { id: 'wc_shot', timeSec: 6.3, actorId: 'att_st', type: 'shoot', targetX: -1.8, targetZ: 29.35, powerMps: 22.8, loftMps: 1.9, curveSpin: 2.2 },
    ],
    cameraCues: [
      { timeSec: 0.0, preset: 'tactical_overview', focusActorId: 'centroid' },
      { timeSec: 3.3, preset: 'broadcast', focusActorId: 'ball' },
      { timeSec: 6.0, preset: 'follow', focusActorId: 'att_st' },
    ],
    markers: [
      { timeSec: 0.0, labelAr: '1) انطلاق الجناح #11 من الطرف للعمق', labelEn: '1) Winger #11 Cuts Inside' },
      { timeSec: 3.4, labelAr: '2) تمريرة متزامنة في مسار #9', labelEn: '2) Synchronized Pass to #9' },
      { timeSec: 6.3, labelAr: '3) تسديدة مباشرة نحو المرمى', labelEn: '3) Synchronized Instep Strike' },
    ],
  },

  // D2. ATTACKING MOVEMENT — One-Two Wall Pass + Overlapping Fullback Run
  {
    id: 'attacking-one-two-overlap',
    category: 'attacking',
    titleAr: 'D2. ثنائية (1-2) وانطلاق الظهير في التداخل الطرفي',
    titleEn: 'D2. One-Two Wall Pass + Overlapping Fullback Run',
    descriptionAr: 'تعاون ثنائي سريع (خذ وهات) بين #8 و#11 مع انطلاق الظهير #2 خلف الدفاع للعرضية.',
    descriptionEn: 'Midfielder #8 and Winger #11 execute a crisp one-two combination while Fullback #2 overlaps down the touchline.',
    durationSec: 12.0,
    loop: true,
    enableLeadTimeWindup: true,
    ballStart: { x: 4.5, y: 0.115, z: -4.2, ownerActorId: 'att_cm' },
    players: [
      { id: 'att_cm', label: 'CM #8', jerseyNumber: 8, team: 'home', role: 'CM', startX: 4.5, startZ: -5.0, startHeadingDeg: 18, startsWithBall: true },
      { id: 'att_rw', label: 'RW #11', jerseyNumber: 11, team: 'home', role: 'RW', startX: 9.2, startZ: 2.2, startHeadingDeg: 180 },
      { id: 'att_rb', label: 'RB #2', jerseyNumber: 2, team: 'home', role: 'RB', startX: 12.0, startZ: -7.5, startHeadingDeg: 0 },
      { id: 'def_lb', label: 'LB #3', jerseyNumber: 3, team: 'away', role: 'LB', startX: 8.8, startZ: 6.2, startHeadingDeg: 180 },
    ],
    events: [
      // #8 plays first pass to #11 and immediately sprints forward for return wall-pass
      { id: 'ot_pass1', timeSec: 0.7, actorId: 'att_cm', targetActorId: 'att_rw', type: 'pass', targetX: 8.8, targetZ: 2.0, powerMps: 13.0, loftMps: 0.15 },
      { id: 'ot_cm_run', timeSec: 1.1, actorId: 'att_cm', type: 'move', targetX: 6.2, targetZ: 6.5, pace: 'sprint' },
      // #11 checks toward ball then returns wall-pass into #8's path
      { id: 'ot_rw_chk', timeSec: 0.8, actorId: 'att_rw', type: 'move', targetX: 8.8, targetZ: 2.0, pace: 'walk', facingDeg: -145 },
      { id: 'ot_pass2', timeSec: 2.8, actorId: 'att_rw', targetActorId: 'att_cm', type: 'pass', targetX: 6.4, targetZ: 6.4, powerMps: 12.2, loftMps: 0.15 },
      // Fullback #2 launches high-speed overlapping run outside #11!
      { id: 'ot_rb_ovl', timeSec: 1.8, actorId: 'att_rb', type: 'move', targetX: 11.8, targetZ: 14.5, pace: 'sprint' },
      // Defender #3 is drawn inside by the one-two
      { id: 'ot_lb_draw', timeSec: 2.5, actorId: 'def_lb', type: 'move', targetX: 7.4, targetZ: 8.6, pace: 'jockey', facingDeg: 170 },
      // #8 threads final through-ball to overlapping #2, then surges late into the box for the cutback finish
      { id: 'ot_pass3', timeSec: 5.1, actorId: 'att_cm', targetActorId: 'att_rb', type: 'pass', targetX: 11.6, targetZ: 14.2, powerMps: 15.0, loftMps: 0.25 },
      { id: 'ot_cm_box', timeSec: 5.6, actorId: 'att_cm', type: 'move', targetX: 1.2, targetZ: 17.5, pace: 'sprint' },
      // #2 drives cutback cross directly to arriving #8 inside the box
      { id: 'ot_cross', timeSec: 7.5, actorId: 'att_rb', targetActorId: 'att_cm', type: 'pass', targetX: 1.2, targetZ: 17.5, powerMps: 16.5, loftMps: 0.6 },
      // #8 finishes cleanly into the net before loop restart (>= 2.8s tail)
      { id: 'ot_shot', timeSec: 9.2, actorId: 'att_cm', type: 'shoot', targetX: -1.4, targetZ: 29.35, powerMps: 22.0, loftMps: 1.85 },
    ],
    cameraCues: [
      { timeSec: 0.0, preset: 'broadcast', focusActorId: 'ball' },
      { timeSec: 4.5, preset: 'touchline', focusActorId: 'att_rb' },
      { timeSec: 8.4, preset: 'follow', focusActorId: 'att_cm' },
    ],
    markers: [
      { timeSec: 0.7, labelAr: '1) تمريرة البداية من #8 إلى #11', labelEn: '1) Wall Pass Entry (#8 → #11)' },
      { timeSec: 2.8, labelAr: '2) ردّ الكرة (1-2) وتفريغ الرواق', labelEn: '2) One-Two Return & Defender Drawn' },
      { timeSec: 5.1, labelAr: '3) تمريرة التداخل للظهير #2', labelEn: '3) Through-Ball to Overlapping #2' },
      { timeSec: 9.2, labelAr: '4) عرضية للخلف وإنهاء #8 في المرمى', labelEn: '4) Cutback Arrival & Finish (#8)' },
    ],
  },

  // E. TRANSITIONS — Possession loss -> Counterattack -> Defensive Recovery & Reorganization
  {
    id: 'transition-counter-recovery',
    category: 'transitions',
    titleAr: 'E. التحول الهجومي والارتداد الدفاعي وإعادة التنظيم',
    titleEn: 'E. Transition: Interception, Counterattack & Defensive Recovery',
    descriptionAr: 'فقدان الاستحواذ يتحول فوراً لهجمة مرتدة للخصم، مع سباق ارتداد دفاعي وإعادة تنظيم ثلاثية.',
    descriptionEn: 'Possession turnover sparks an immediate counterattack while three recovering defenders sprint back to reorganize their shape.',
    durationSec: 12.0,
    loop: true,
    enableLeadTimeWindup: true,
    ballStart: { x: -2.0, y: 0.115, z: 5.0, ownerActorId: 'home_cm' },
    players: [
      { id: 'home_cm', label: 'CM #8', jerseyNumber: 8, team: 'home', role: 'CM', startX: -2.0, startZ: 4.2, startHeadingDeg: 10, startsWithBall: true },
      { id: 'home_cb4', label: 'CB #4', jerseyNumber: 4, team: 'home', role: 'CB', startX: 3.5, startZ: 2.2, startHeadingDeg: 0 },
      { id: 'home_cb5', label: 'CB #5', jerseyNumber: 5, team: 'home', role: 'CB', startX: -5.5, startZ: 1.5, startHeadingDeg: 0 },
      { id: 'away_cdm', label: 'CDM #6', jerseyNumber: 6, team: 'away', role: 'CDM', startX: -0.6, startZ: 9.2, startHeadingDeg: 190 },
      { id: 'away_st', label: 'ST #9', jerseyNumber: 9, team: 'away', role: 'ST', startX: 1.5, startZ: 4.5, startHeadingDeg: 180 },
    ],
    events: [
      // Gold #8 attempts vertical pass; ball travels ~0.50s before Crimson #6 steps in to intercept!
      { id: 'tr_pass_err', timeSec: 0.8, actorId: 'home_cm', targetActorId: 'away_cdm', type: 'pass', targetX: -0.8, targetZ: 9.8, powerMps: 12.0, loftMps: 0.1 },
      { id: 'tr_int', timeSec: 1.3, actorId: 'away_cdm', type: 'intercept', targetX: -0.8, targetZ: 8.6, pace: 'sprint' },

      // Instant Counterattack after clean trap window! Crimson #9 darts behind while #6 plays weighted pass into stride
      { id: 'tr_st_cnt', timeSec: 2.1, actorId: 'away_st', type: 'move', targetX: 0.6, targetZ: -10.8, pace: 'sprint' },
      { id: 'tr_cnt_pass', timeSec: 2.85, actorId: 'away_cdm', targetActorId: 'away_st', type: 'pass', targetX: 0.6, targetZ: -9.8, powerMps: 13.5, loftMps: 0.35 },

      // Full-speed defensive recovery sprint & compact reorganization by all 3 Gold players
      { id: 'tr_rec_cb4', timeSec: 2.3, actorId: 'home_cb4', type: 'move', targetX: 2.8, targetZ: -13.5, pace: 'sprint' },
      { id: 'tr_rec_cb5', timeSec: 2.3, actorId: 'home_cb5', type: 'move', targetX: -2.8, targetZ: -13.5, pace: 'sprint' },
      { id: 'tr_rec_cm8', timeSec: 2.5, actorId: 'home_cm', type: 'move', targetX: 0.0, targetZ: -8.8, pace: 'sprint' },

      // Shot strikes cleanly into the net; defenders hold compact orientation AFTER shot resolves
      { id: 'tr_st_shot', timeSec: 7.2, actorId: 'away_st', type: 'shoot', targetX: 1.4, targetZ: -29.35, powerMps: 21.5, loftMps: 1.9 },
      { id: 'tr_org_4', timeSec: 9.8, actorId: 'home_cb4', type: 'hold_face', facingDeg: 0 },
      { id: 'tr_org_5', timeSec: 9.8, actorId: 'home_cb5', type: 'hold_face', facingDeg: 0 },
      { id: 'tr_org_8', timeSec: 9.8, actorId: 'home_cm', type: 'hold_face', facingDeg: 0 },
    ],
    cameraCues: [
      { timeSec: 0.0, preset: 'broadcast', focusActorId: 'ball' },
      { timeSec: 2.5, preset: 'tactical_overview', focusActorId: 'centroid' },
      { timeSec: 6.5, preset: 'follow', focusActorId: 'away_st' },
    ],
    markers: [
      { timeSec: 0.8, labelAr: '1) قطع الكرة وبداية التحول', labelEn: '1) Turnover & Interception' },
      { timeSec: 2.5, labelAr: '2) انطلاق المرتدة وسباق الارتداد', labelEn: '2) Counterattack & Recovery Sprint' },
      { timeSec: 7.2, labelAr: '3) إعادة تنظيم الدفاع وإنهاء المرتدة', labelEn: '3) Defensive Shape Reorganization' },
    ],
  },

  // F. MIDAN PRO MOTION SHOWCASE — Full locomotion, L/R passing, shielding, reception, jockeying, interception & box strike
  {
    id: 'midan-motion-showcase',
    category: 'attacking',
    titleAr: 'F. استعراض حركات MIDAN الكاملة (مراوغة، حماية، L/R تمرير، تسديد)',
    titleEn: 'F. MIDAN Full Motion Showcase (Locomotion, Shield, L/R Pass, Receive & Strike)',
    descriptionAr: 'استعراض شامل لحركة اللاعب التكتيكية: جري، فرملة، حماية الكرة، تمريرات بالقدمين اليمنى واليسرى، استلام، ضغط دفاعي، وإنهاء.',
    descriptionEn: 'Complete 14.5s showcase exercising locomotion transitions, close dribble, shielding, left/right-foot passes, first-touch receive, defensive jockey/backward drop, and a final box strike.',
    durationSec: 14.5,
    loop: true,
    enableLeadTimeWindup: true,
    ballStart: { x: -3.2, y: 0.115, z: -6.2, ownerActorId: 'midan_10' },
    players: [
      { id: 'midan_10', label: 'MIDAN #10', jerseyNumber: 10, team: 'home', role: 'CM', startX: -3.2, startZ: -7.0, startHeadingDeg: 10, startsWithBall: true },
      { id: 'midan_8', label: 'CM #8', jerseyNumber: 8, team: 'home', role: 'CM', startX: 4.2, startZ: -1.5, startHeadingDeg: -10 },
      { id: 'midan_9', label: 'ST #9', jerseyNumber: 9, team: 'home', role: 'ST', startX: -1.4, startZ: 4.5, startHeadingDeg: 15 },
      { id: 'away_6', label: 'CDM #6', jerseyNumber: 6, team: 'away', role: 'CDM', startX: -1.2, startZ: -1.8, startHeadingDeg: 180 },
      { id: 'away_4', label: 'CB #4', jerseyNumber: 4, team: 'away', role: 'CB', startX: 1.8, startZ: 9.2, startHeadingDeg: 185 },
    ],
    events: [
      // Beat 1 (0.4s - 3.6s): #10 jogs -> sprints forward on dribble, then brakes & shields against pressing #6
      { id: 'ms_10_jog', timeSec: 0.4, actorId: 'midan_10', type: 'move', targetX: -2.2, targetZ: -3.6, pace: 'jog' },
      { id: 'ms_away6_press', timeSec: 0.8, actorId: 'away_6', type: 'press', targetX: -2.1, targetZ: -2.2, pace: 'sprint' },
      { id: 'ms_10_shield', timeSec: 2.3, actorId: 'midan_10', type: 'shield', targetX: -2.4, targetZ: -3.2 },
      // Beat 2 (3.7s - 7.0s): #10 executes Right-Foot pass across to #8 while #6 drops back & jockeys
      { id: 'ms_10_pass_r', timeSec: 3.7, actorId: 'midan_10', targetActorId: 'midan_8', type: 'pass', targetX: 4.0, targetZ: -0.5, powerMps: 13.5, loftMps: 0.2, foot: 'right' },
      { id: 'ms_8_check', timeSec: 3.6, actorId: 'midan_8', type: 'move', targetX: 4.0, targetZ: -0.5, pace: 'walk', facingDeg: -120 },
      { id: 'ms_away6_drop', timeSec: 4.1, actorId: 'away_6', type: 'move', targetX: 0.8, targetZ: 1.5, pace: 'jockey', facingDeg: 140 },
      // Beat 3 (5.4s - 9.8s): #8 carries up half-space then delivers Left-Foot diagonal pass into #9's stride
      { id: 'ms_8_carry', timeSec: 5.4, actorId: 'midan_8', type: 'move', targetX: 2.6, targetZ: 4.8, pace: 'jog' },
      { id: 'ms_9_run', timeSec: 5.8, actorId: 'midan_9', type: 'move', targetX: -1.8, targetZ: 11.2, pace: 'sprint' },
      { id: 'ms_away4_back', timeSec: 5.9, actorId: 'away_4', type: 'move', targetX: 1.6, targetZ: 14.2, pace: 'backward', facingDeg: 185 },
      { id: 'ms_8_pass_l', timeSec: 7.4, actorId: 'midan_8', targetActorId: 'midan_9', type: 'pass', targetX: -1.8, targetZ: 11.4, powerMps: 14.2, loftMps: 0.25, foot: 'left' },
      // Beat 4 (9.6s - 14.5s): #9 receives with first touch, cuts inside, and hits a Left-Foot curved strike on goal
      { id: 'ms_9_cut', timeSec: 9.6, actorId: 'midan_9', type: 'move', targetX: -0.2, targetZ: 15.2, pace: 'jog' },
      { id: 'ms_9_shot_l', timeSec: 12.1, actorId: 'midan_9', type: 'shoot', targetX: 0.8, targetZ: 29.35, powerMps: 23.0, loftMps: 1.95, curveSpin: -2.1, foot: 'left' },
    ],
    cameraCues: [
      { timeSec: 0.0, preset: 'three_quarter', focusActorId: 'midan_10' },
      { timeSec: 3.6, preset: 'broadcast', focusActorId: 'ball' },
      { timeSec: 7.2, preset: 'follow', focusActorId: 'midan_9' },
      { timeSec: 11.8, preset: 'player_track', focusActorId: 'midan_9' },
    ],
    markers: [
      { timeSec: 0.0, labelAr: '1) انطلاق وحماية الكرة (Shielding)', labelEn: '1) Dribble Carry & Shielding' },
      { timeSec: 3.7, labelAr: '2) تمريرة بالقدم اليمنى إلى #8', labelEn: '2) Right-Foot Pass (#10 → #8)' },
      { timeSec: 7.4, labelAr: '3) تمريرة قطرية بالقدم اليسرى للمهاجم #9', labelEn: '3) Left-Foot Diagonal Pass (#8 → #9)' },
      { timeSec: 12.1, labelAr: '4) استلام ومراوغة وإنهاء بالقدم اليسرى', labelEn: '4) Cut-Inside & Left-Foot Strike' },
    ],
  },

  // G. ATHLETE EVOLUTION VALIDATION — Complete natural movement, curved run, body feint, L/R pass, jockey, turnover & recovery
  {
    id: 'athlete-evolution-showcase',
    category: 'attacking',
    titleAr: 'G. تطور اللاعب والوعي الذكي في MAYDAN ARENA',
    titleEn: 'G. Athlete Evolution & Football Intelligence (Full 7-Test Showcase)',
    descriptionAr: 'اختبار شامل للوقوف والمشي والانطلاق والفرملة والانعطاف، المراوغة والتمويه الجسدي، الضغط والاستحواذ والتحول في MAYDAN ARENA.',
    descriptionEn: 'End-to-end showcase of pace transitions, sharp cuts, body-feint weight shifts, first-touch receive, shielding, L/R passing, jockeying, turnover recovery, and box finish.',
    durationSec: 15.0,
    loop: true,
    enableLeadTimeWindup: true,
    ballStart: { x: -4.0, y: 0.115, z: -10.2, ownerActorId: 'evo_10' },
    players: [
      { id: 'evo_10', label: 'MIDAN #10', jerseyNumber: 10, team: 'home', role: 'CM', startX: -4.0, startZ: -11.0, startHeadingDeg: 5, startsWithBall: true },
      { id: 'evo_7', label: 'LW #7', jerseyNumber: 7, team: 'home', role: 'LW', startX: -10.5, startZ: 2.0, startHeadingDeg: 20 },
      { id: 'evo_9', label: 'ST #9', jerseyNumber: 9, team: 'home', role: 'ST', startX: 2.2, startZ: 5.5, startHeadingDeg: 0 },
      { id: 'opp_6', label: 'CDM #6', jerseyNumber: 6, team: 'away', role: 'CDM', startX: -2.2, startZ: -1.5, startHeadingDeg: 185 },
      { id: 'opp_4', label: 'CB #4', jerseyNumber: 4, team: 'away', role: 'CB', startX: 1.4, startZ: 11.0, startHeadingDeg: 180 },
    ],
    events: [
      // 1) Idle scan -> Walk -> Sprint -> Sudden stop & 90° cut + defender jockey/press
      { id: 'ev_10_walk', timeSec: 0.6, actorId: 'evo_10', type: 'move', targetX: -3.2, targetZ: -7.5, pace: 'walk' },
      { id: 'ev_10_sprint', timeSec: 2.1, actorId: 'evo_10', type: 'move', targetX: -2.0, targetZ: -2.8, pace: 'sprint' },
      { id: 'ev_opp6_jockey', timeSec: 1.5, actorId: 'opp_6', type: 'move', targetX: -2.4, targetZ: -2.5, pace: 'jockey', facingDeg: 190 },
      // Sharp 90° cut & body-feint evasion under close pressure -> left-foot outlet pass to #7
      { id: 'ev_10_cut', timeSec: 3.6, actorId: 'evo_10', type: 'move', targetX: -5.4, targetZ: -1.8, pace: 'jog' },
      { id: 'ev_10_pass_l', timeSec: 4.9, actorId: 'evo_10', targetActorId: 'evo_7', type: 'pass', targetX: -10.0, targetZ: 2.2, powerMps: 13.8, loftMps: 0.2, foot: 'left' },
      // 2) #7 receives moving pass, dribbles forward, shields against recovering #6
      { id: 'ev_7_run', timeSec: 5.5, actorId: 'evo_7', type: 'move', targetX: -7.8, targetZ: 8.5, pace: 'jog' },
      { id: 'ev_opp6_press', timeSec: 5.7, actorId: 'opp_6', type: 'press', targetX: -6.8, targetZ: 7.4, pace: 'sprint' },
      { id: 'ev_7_shield', timeSec: 7.3, actorId: 'evo_7', type: 'shield', targetX: -7.5, targetZ: 8.2 },
      // 3) #7 turns and plays right-foot diagonal ball to #9 who surges past CB #4 and shoots
      { id: 'ev_9_curve', timeSec: 6.8, actorId: 'evo_9', type: 'move', targetX: 0.4, targetZ: 14.5, pace: 'sprint' },
      { id: 'ev_opp4_drop', timeSec: 7.0, actorId: 'opp_4', type: 'move', targetX: 1.8, targetZ: 16.0, pace: 'backward', facingDeg: 195 },
      { id: 'ev_7_pass_r', timeSec: 8.5, actorId: 'evo_7', targetActorId: 'evo_9', type: 'pass', targetX: 0.4, targetZ: 14.8, powerMps: 15.2, loftMps: 0.25, foot: 'right' },
      { id: 'ev_9_set', timeSec: 10.2, actorId: 'evo_9', type: 'move', targetX: -0.2, targetZ: 18.2, pace: 'jog' },
      { id: 'ev_9_shoot', timeSec: 12.1, actorId: 'evo_9', type: 'shoot', targetX: 1.1, targetZ: 29.35, powerMps: 23.4, loftMps: 1.95, curveSpin: 1.8, foot: 'right' },
    ],
    cameraCues: [
      { timeSec: 0.0, preset: 'stadium_aerial', focusActorId: 'centroid' },
      { timeSec: 2.2, preset: 'low_action', focusActorId: 'evo_10' },
      { timeSec: 5.2, preset: 'broadcast', focusActorId: 'ball' },
      { timeSec: 8.4, preset: 'action_closeup', focusActorId: 'evo_7' },
      { timeSec: 10.6, preset: 'player_track', focusActorId: 'evo_9' },
    ],
    markers: [
      { timeSec: 0.0, labelAr: '1) مسح الملعب + المشي والانطلاق', labelEn: '1) Scan, Walk & Sprint' },
      { timeSec: 3.6, labelAr: '2) انعطاف 90° وتمويه وتمريرة يسارية', labelEn: '2) 90° Cut, Feint & Left Pass' },
      { timeSec: 7.3, labelAr: '3) استلام وحماية الكرة تحت الضغط', labelEn: '3) Receive & Shield Under Press' },
      { timeSec: 12.1, labelAr: '4) انطلاق عمودي وتسديدة داخل المنطقة', labelEn: '4) Box Surge & Clinical Strike' },
    ],
  },

  // INTEGRATED SCENARIO A — 5v5 (10 Players, 2-2 vs 1-2-1, 28x42m Compact Pitch)
  {
    id: 'match-5v5-integrated',
    category: 'attacking',
    titleAr: '5v5. مباراة مصغرة متكاملة (2-2 ضد 1-2-1 · 10 لاعبين)',
    titleEn: '5v5 Integrated Match (2-2 vs 1-2-1 · 10 Players)',
    descriptionAr: 'بناء لعب تعاوني 5 ضد 5 على ملعب 28×42م: مراوغة قريبة، ثنائية 1-2، تمريرة ساقطة فوق الضغط، اعتراض وارتداد.',
    descriptionEn: 'Complete 10-player 5v5 match on a 28x42m pitch featuring close-control dribble, body feint, 1-2 wall pass, lofted chip over the press, interception & counter strike.',
    durationSec: 16.5,
    loop: true,
    matchFormat: '5v5',
    homeFormation: '2-2',
    awayFormation: '1-2-1',
    pitchBounds: PRESET_5V5.playableBounds,
    goalDimensions: PRESET_5V5.goalDimensions,
    enableTeamCooperation: true,
    enableLeadTimeWindup: true,
    ballStart: { x: -4.15, y: 0.115, z: -13.34, ownerActorId: 'home_cb_4' },
    players: [
      ...buildFormationPlayers({
        format: '5v5',
        team: 'home',
        formationName: '2-2',
        idPrefix: 'home',
        ballOwnerSlotIndex: 1,
      }),
      ...buildFormationPlayers({
        format: '5v5',
        team: 'away',
        formationName: '1-2-1',
        idPrefix: 'away',
      }),
    ],
    events: [
      { id: 'm5_b1_drib', timeSec: 0.3, actorId: 'home_cb_4', type: 'move', targetX: -2.8, targetZ: -9.5, pace: 'jog', dribbleStyle: 'close-control' },
      { id: 'm5_b1_pass', timeSec: 1.85, actorId: 'home_cb_4', targetActorId: 'home_cm_8', type: 'pass', targetX: -5.0, targetZ: -5.8, passLoftType: 'wall-pass' },
      { id: 'm5_b2_feint', timeSec: 3.15, actorId: 'home_cm_8', type: 'move', targetX: -1.6, targetZ: -1.4, pace: 'sprint', dribbleStyle: 'body-feint' },
      { id: 'm5_b2_press', timeSec: 3.1, actorId: 'away_st_9', type: 'press', targetX: -1.2, targetZ: 0.4, pace: 'sprint' },
      { id: 'm5_b3_st_run', timeSec: 4.4, actorId: 'home_st_9', type: 'move', targetX: 4.8, targetZ: 5.2, pace: 'sprint' },
      { id: 'm5_b3_chip', timeSec: 5.05, actorId: 'home_cm_8', targetActorId: 'home_st_9', type: 'pass', targetX: 4.8, targetZ: 5.4, passLoftType: 'loft-chip' },
      { id: 'm5_b4_cut', timeSec: 6.95, actorId: 'home_st_9', type: 'move', targetX: 2.0, targetZ: 9.8, pace: 'jog', dribbleStyle: 'outside-cut' },
      { id: 'm5_b4_pass', timeSec: 8.55, actorId: 'home_st_9', targetActorId: 'away_cdm_6', type: 'pass', targetX: -2.0, targetZ: 10.6, passLoftType: 'through-ball' },
      { id: 'm5_b4_int', timeSec: 9.05, actorId: 'away_cdm_6', type: 'intercept', targetX: 0.2, targetZ: 10.2, pace: 'sprint' },
      { id: 'm5_b5_lw_check', timeSec: 9.25, actorId: 'away_lw_7', type: 'move', targetX: 5.8, targetZ: 2.4, pace: 'sprint' },
      { id: 'm5_b5_switch', timeSec: 10.15, actorId: 'away_cdm_6', targetActorId: 'away_lw_7', type: 'pass', targetX: 5.8, targetZ: 2.2, powerMps: 13.5, loftMps: 0.3, passLoftType: 'ground-medium' },
      { id: 'm5_b5_lw_run', timeSec: 11.4, actorId: 'away_lw_7', type: 'move', targetX: 4.4, targetZ: -5.5, pace: 'sprint', dribbleStyle: 'sprint-push' },
      { id: 'm5_b5_pass_st', timeSec: 12.2, actorId: 'away_lw_7', targetActorId: 'away_st_9', type: 'pass', targetX: 0.2, targetZ: -9.5, powerMps: 13.5, loftMps: 0.2, passLoftType: 'ground-short' },
      { id: 'm5_b5_shot', timeSec: 14.0, actorId: 'away_st_9', type: 'shoot', targetX: -0.9, targetZ: -19.75, powerMps: 21.0, loftMps: 1.8, curveSpin: 1.5 },
    ],
    cameraCues: [
      { timeSec: 0.0, preset: 'tactical_overview', focusActorId: 'centroid' },
      { timeSec: 3.1, preset: 'broadcast', focusActorId: 'ball' },
      { timeSec: 8.5, preset: 'follow', focusActorId: 'away_cdm_6' },
      { timeSec: 12.2, preset: 'low_action', focusActorId: 'ball' },
    ],
    markers: [
      { timeSec: 0.0, labelAr: '1) بناء 2-2 ومراوغة قريبة', labelEn: '1) 2-2 Build-Up & Close Control' },
      { timeSec: 5.05, labelAr: '2) تمويه جسدي وتمريرة ساقطة', labelEn: '2) Body Feint & Lofted Chip' },
      { timeSec: 9.05, labelAr: '3) اعتراض وتغيير اتجاه اللعب', labelEn: '3) Interception & Counter Switch' },
      { timeSec: 14.0, labelAr: '4) إنهاء الهجمة المرتدة', labelEn: '4) Counterattack Finish' },
    ],
  },

  // INTEGRATED SCENARIO B — 6v6 (12 Players, 2-2-1 vs 2-1-2, 34x50m Medium Pitch)
  {
    id: 'match-6v6-integrated',
    category: 'attacking',
    titleAr: '6v6. مباراة تعاونية متكاملة (2-2-1 ضد 2-1-2 · 12 لاعباً)',
    titleEn: '6v6 Integrated Match (2-2-1 vs 2-1-2 · 12 Players)',
    descriptionAr: 'تدوير الكرة في 6 ضد 6: مثلثات مساندة، تمريرة هوائية عريضة، اختراق للعمق مع تداخل الظهير، وعرضية ساقطة للمهاجم.',
    descriptionEn: 'Complete 12-player 6v6 match on a 34x50m pitch with support triangles, diagonal lofted switch, cut-inside + stop-and-go, overlapping fullback, and lofted cross.',
    durationSec: 16.0,
    loop: true,
    matchFormat: '6v6',
    homeFormation: '2-2-1',
    awayFormation: '2-1-2',
    pitchBounds: PRESET_6V6.playableBounds,
    goalDimensions: PRESET_6V6.goalDimensions,
    enableTeamCooperation: true,
    enableLeadTimeWindup: true,
    ballStart: { x: -5.7, y: 0.115, z: -16.38, ownerActorId: 'home_lb_3' },
    players: [
      ...buildFormationPlayers({
        format: '6v6',
        team: 'home',
        formationName: '2-2-1',
        idPrefix: 'home',
        ballOwnerSlotIndex: 1,
      }),
      ...buildFormationPlayers({
        format: '6v6',
        team: 'away',
        formationName: '2-1-2',
        idPrefix: 'away',
      }),
    ],
    events: [
      { id: 'm6_b1_drib', timeSec: 0.3, actorId: 'home_lb_3', type: 'move', targetX: -4.2, targetZ: -12.6, pace: 'jog', dribbleStyle: 'close-control' },
      { id: 'm6_b1_pass', timeSec: 1.8, actorId: 'home_lb_3', targetActorId: 'home_rb_2', type: 'pass', targetX: 5.5, targetZ: -11.2, passLoftType: 'ground-medium' },
      { id: 'm6_b2_carry', timeSec: 3.05, actorId: 'home_rb_2', type: 'move', targetX: 6.8, targetZ: -6.2, pace: 'sprint', dribbleStyle: 'sprint-push' },
      { id: 'm6_b2_lw_run', timeSec: 4.1, actorId: 'home_lw_7', type: 'move', targetX: -9.8, targetZ: 2.2, pace: 'jog' },
      { id: 'm6_b2_switch', timeSec: 4.85, actorId: 'home_rb_2', targetActorId: 'home_lw_7', type: 'pass', targetX: -9.8, targetZ: 2.5, passLoftType: 'loft-switch' },
      { id: 'm6_b3_cut', timeSec: 6.95, actorId: 'home_lw_7', type: 'move', targetX: -3.5, targetZ: 9.2, pace: 'sprint', dribbleStyle: 'cut-inside' },
      { id: 'm6_b3_ovl', timeSec: 7.1, actorId: 'home_lb_3', type: 'move', targetX: -11.2, targetZ: 13.0, pace: 'sprint' },
      { id: 'm6_b3_feed', timeSec: 9.45, actorId: 'home_lw_7', targetActorId: 'home_lb_3', type: 'pass', targetX: -11.0, targetZ: 13.4, passLoftType: 'ground-short' },
      { id: 'm6_b4_st_box', timeSec: 10.6, actorId: 'home_st_9', type: 'move', targetX: 0.9, targetZ: 16.5, pace: 'sprint' },
      { id: 'm6_b4_cross', timeSec: 11.4, actorId: 'home_lb_3', targetActorId: 'home_st_9', type: 'pass', targetX: 0.9, targetZ: 16.8, passLoftType: 'loft-cross' },
      { id: 'm6_b4_shot', timeSec: 13.7, actorId: 'home_st_9', type: 'shoot', targetX: -1.3, targetZ: 23.55, powerMps: 22.5, loftMps: 1.9, curveSpin: 1.9 },
    ],
    cameraCues: [
      { timeSec: 0.0, preset: 'tactical_overview', focusActorId: 'centroid' },
      { timeSec: 4.6, preset: 'broadcast', focusActorId: 'ball' },
      { timeSec: 8.8, preset: 'touchline', focusActorId: 'home_lb_3' },
      { timeSec: 12.6, preset: 'follow', focusActorId: 'home_st_9' },
    ],
    markers: [
      { timeSec: 0.0, labelAr: '1) تدوير الكرة وبناء مثلثات', labelEn: '1) 2-2-1 Support Triangles' },
      { timeSec: 4.85, labelAr: '2) تحويل هوائي عريض للجناح', labelEn: '2) Diagonal Lofted Switch' },
      { timeSec: 9.45, labelAr: '3) اختراق للعمق وتداخل الظهير', labelEn: '3) Cut-Inside & Fullback Overlap' },
      { timeSec: 11.4, labelAr: '4) عرضية ساقطة وإنهاء بالصندوق', labelEn: '4) Lofted Cross & Box Finish' },
    ],
  },

  // INTEGRATED SCENARIO C — 7v7 (14 Players, 2-3-1 vs 3-2-1, 42x62m Full 7-a-Side Pitch)
  {
    id: 'match-7v7-integrated',
    category: 'attacking',
    titleAr: '7v7. كسر الضغط بخطة 2-3-1 ضد 3-2-1 (14 لاعباً)',
    titleEn: '7v7 Integrated Match (2-3-1 Press Break vs 3-2-1 · 14 Players)',
    descriptionAr: 'محاكاة كاملة 7 ضد 7 على ملعب 42×62م: كسر ضغط 3-2-1 بالتمريرات الأرضية والالتفاف بالكرة ثم تمريرة هوائية ومراوغة Stepover وإنهاء.',
    descriptionEn: 'Full 14-player 7v7 match on a 42x62m pitch: 2-3-1 build-up breaking a 3-2-1 press with close-control, turn-with-ball, lofted switch, stepover cut, and clinical strike.',
    durationSec: 17.5,
    loop: true,
    matchFormat: '7v7',
    homeFormation: '2-3-1',
    awayFormation: '3-2-1',
    pitchBounds: PRESET_7V7.playableBounds,
    goalDimensions: PRESET_7V7.goalDimensions,
    enableTeamCooperation: true,
    enableLeadTimeWindup: true,
    ballStart: { x: -6.26, y: 0.115, z: -20.99, ownerActorId: 'home_cb_5' },
    players: [
      ...buildFormationPlayers({
        format: '7v7',
        team: 'home',
        formationName: '2-3-1',
        idPrefix: 'home',
        ballOwnerSlotIndex: 1,
      }),
      ...buildFormationPlayers({
        format: '7v7',
        team: 'away',
        formationName: '3-2-1',
        idPrefix: 'away',
      }),
    ],
    events: [
      { id: 'm7_b1_drib', timeSec: 0.3, actorId: 'home_cb_5', type: 'move', targetX: -4.8, targetZ: -17.2, pace: 'jog', dribbleStyle: 'close-control' },
      { id: 'm7_b1_pass_cb', timeSec: 1.8, actorId: 'home_cb_5', targetActorId: 'home_cb_4', type: 'pass', targetX: 5.8, targetZ: -17.0, passLoftType: 'ground-short' },
      { id: 'm7_b1_cm_chk', timeSec: 2.3, actorId: 'home_cm_8', type: 'move', targetX: 0.4, targetZ: -3.2, pace: 'walk', facingDeg: -165 },
      { id: 'm7_b1_pass_cm', timeSec: 3.15, actorId: 'home_cb_4', targetActorId: 'home_cm_8', type: 'pass', targetX: 0.4, targetZ: -3.2, passLoftType: 'ground-medium' },
      { id: 'm7_b2_turn', timeSec: 4.75, actorId: 'home_cm_8', type: 'move', targetX: 1.8, targetZ: 4.5, pace: 'sprint', dribbleStyle: 'turn-with-ball' },
      { id: 'm7_b2_press', timeSec: 4.8, actorId: 'away_cm_6', type: 'press', targetX: 2.2, targetZ: 5.5, pace: 'sprint' },
      { id: 'm7_b2_rw_wide', timeSec: 5.6, actorId: 'home_rw_11', type: 'move', targetX: 11.8, targetZ: 7.5, pace: 'jog' },
      { id: 'm7_b2_switch', timeSec: 6.75, actorId: 'home_cm_8', targetActorId: 'home_rw_11', type: 'pass', targetX: 11.8, targetZ: 7.8, passLoftType: 'loft-switch' },
      { id: 'm7_b3_step', timeSec: 8.95, actorId: 'home_rw_11', type: 'move', targetX: 8.4, targetZ: 14.5, pace: 'sprint', dribbleStyle: 'stepover' },
      { id: 'm7_b3_st_run', timeSec: 10.6, actorId: 'home_st_9', type: 'move', targetX: 1.0, targetZ: 19.6, pace: 'sprint' },
      { id: 'm7_b3_thru', timeSec: 11.45, actorId: 'home_rw_11', targetActorId: 'home_st_9', type: 'pass', targetX: 1.0, targetZ: 20.0, passLoftType: 'loft-through' },
      { id: 'm7_b4_set', timeSec: 13.3, actorId: 'home_st_9', type: 'move', targetX: 0.4, targetZ: 22.8, pace: 'jog', dribbleStyle: 'cut-inside' },
      { id: 'm7_b4_shoot', timeSec: 14.7, actorId: 'home_st_9', type: 'shoot', targetX: -1.8, targetZ: 29.35, powerMps: 23.6, loftMps: 1.95, curveSpin: 2.0 },
    ],
    cameraCues: [
      { timeSec: 0.0, preset: 'tactical_overview', focusActorId: 'centroid' },
      { timeSec: 4.6, preset: 'broadcast', focusActorId: 'ball' },
      { timeSec: 8.8, preset: 'action_closeup', focusActorId: 'home_rw_11' },
      { timeSec: 11.4, preset: 'follow', focusActorId: 'home_st_9' },
      { timeSec: 14.2, preset: 'low_action', focusActorId: 'ball' },
    ],
    markers: [
      { timeSec: 0.0, labelAr: '1) بناء 2-3-1 وكسر الضغط الأول', labelEn: '1) 2-3-1 Build-Up & Line Break' },
      { timeSec: 4.75, labelAr: '2) التفاف بالكرة وتمريرة هوائية عريضة', labelEn: '2) Turn & Diagonal Lofted Switch' },
      { timeSec: 8.95, labelAr: '3) خدعة Stepover وتمريرة ساقطة في العمق', labelEn: '3) Stepover Cut & Lofted Through-Ball' },
      { timeSec: 14.7, labelAr: '4) إنهاء هجومي داخل المنطقة', labelEn: '4) Clinical 7v7 Box Finish' },
    ],
  },
];

export function getTacticalScenarioById(id: string): TacticalScenarioDefinition {
  return TACTICAL_SCENARIOS.find((s) => s.id === id) ?? TACTICAL_SCENARIOS[0]!;
}
