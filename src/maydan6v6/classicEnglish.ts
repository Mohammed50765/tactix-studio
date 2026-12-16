import { MaydanFrameState } from './choreography';
import { MAYDAN_PRESETS, MaydanPresetConfig, MaydanPresetId, MaydanPublishMeta } from './presets';

export type ClassicStudioLanguage = 'ar' | 'en';

export interface LocalizedClassicPresetPack {
  selectLabel: string;
  headerTitle: string;
  shortChipLabels: string[];
  sceneLabels: string[];
  sceneTopCallouts: string[];
  defaultScripts: string[];
  defaultSubtitles: string[];
  defaultSubtitlesText: string;
  publishMeta?: MaydanPublishMeta;
}

const CLASSIC_EN_PRESET_PACKS: Record<MaydanPresetId, LocalizedClassicPresetPack> = {
  '7v7-231': {
    selectLabel: '7v7 2-3-1 Formation — Total Control (40s)',
    headerTitle: '7v7 2-3-1 Tactical Lab',
    shortChipLabels: [
      '1 · 2-3-1',
      '2 · Static',
      '3 · Attack',
      '4 · Triangles',
      '5 · 3v2',
      '6 · Wingers',
    ],
    sceneLabels: [
      'Scene 1 — Contrast Hook',
      'Scene 2 — Flat Static Lines',
      'Scene 3 — Attacking Shape',
      'Scene 4 — Passing Triangles & Depth',
      'Scene 5 — Transition Test (3v2)',
      'Scene 6 — Golden Rule',
    ],
    sceneTopCallouts: [
      '2-3-1: Total Control...',
      'Flat Static Lines ❌',
      'Attacking Shape',
      'Triangles + Depth',
      '3v2 Counter ⚠️',
      'Winger Discipline',
    ],
    defaultScripts: [
      'In 7v7, the 2-3-1 either lets you dominate the whole match — or destroys you on the counter-attack.',
      'The mistake every team makes? Standing in three flat lines. No passing angles, and one turnover leaves your defenders exposed 3v2.',
      'The secret? The 2-3-1 shifts with the ball. In possession, both wingers push high and wide, while the central Pivot links defense to attack.',
      'Watch what opens up: your wingers stretch the press, passing triangles appear everywhere, and your striker splits the center in two touches.',
      'So when does it collapse? The second you lose the ball. If your wingers stay lazy, you concede a 3v2 — drop back fast and lock a wall of four.',
      'Simple rule: stretch wide with the ball, lock a four-man block without it. What wins the 2-3-1 is not your striker — it is winger discipline.',
    ],
    defaultSubtitles: [
      'In 7v7, 2-3-1 either gives you total control — or destroys you on the counter-attack!',
      'The mistake? Flat static lines — one turnover leaves your defense exposed 3v2!',
      'The secret? It shifts with the ball! Wingers push wide and the Pivot links defense to attack.',
      'Wingers stretch the block, passing triangles open — and the striker splits the center!',
      'Lazy wingers mean a 3v2 counter-attack — drop back fast to lock a four-man wall!',
      'Stretch wide with the ball, lock a four-man block without it — winger discipline wins 2-3-1!',
    ],
    defaultSubtitlesText: '',
  },
  '5v5-121': {
    selectLabel: '5-a-side 1-2-1 — The Moving Diamond (38s)',
    headerTitle: '5-a-side 1-2-1 — Moving Diamond',
    shortChipLabels: [
      '1 · Hook',
      '2 · Base',
      '3 · Freeze',
      '4 · Diamond',
      '5 · Attack',
      '6 · Drop Back',
      '7 · Rule',
    ],
    sceneLabels: [
      'Phase 1 — Contrast Hook (0:00–0:03)',
      'Phase 2 — Base 1-2-1 Structure (0:03–0:08)',
      'Phase 3 — Fatal Error: Freezing (0:08–0:13)',
      'Phase 4 — Secret: Moving Diamond (0:13–0:18)',
      'Phase 5 — Attack: Width & Triangles (0:18–0:27)',
      'Phase 6 — Counter Danger & Drop Back (0:27–0:34)',
      'Phase 7 — Golden Rule (0:34–0:38)',
    ],
    sceneTopCallouts: [
      'Control or Counter! ❌',
      'Base 1-2-1 Shape 💎',
      'Fatal Error: Freezing ❌',
      'Secret: Moving Diamond 🎯',
      'Attack: Width + Triangles ⚽',
      'Instant Drop Back 🛡️',
      'Golden 1-2-1 Rule 📌',
    ],
    defaultScripts: [
      'In 5-a-side, the 1-2-1 diamond either dominates the pitch — or gets shredded on the counter-attack!',
      'Base setup: goalkeeper, deep Anchor, two wide wingers, and a target Pivot up top with balanced spacing.',
      'The fatal mistake? Everyone freezes in place. Passing lanes shut down, and one interception exposes your goal.',
      'The secret? 1-2-1 is not a static shape — it is a Moving Diamond that shifts together with the ball.',
      'In attack: wingers stretch width for passing triangles, the Anchor shields the back, and the Pivot drags the defender to open the back post.',
      'Turnover with wingers high? Your Anchor is isolated! Closest player presses, far winger drops back inside, and the Anchor delays.',
      'Remember before kick-off: stretch the diamond in attack, and drop back to seal the center in one second!',
    ],
    defaultSubtitles: [
      'In 5-a-side, 1-2-1 either dominates — or gets shredded on the counter-attack!',
      'Goalkeeper, deep Anchor, two wide wingers, and a target Pivot up top.',
      'When every player freezes in place, passing lanes shut and you get exposed!',
      '1-2-1 is a Moving Diamond that shifts with the ball without breaking shape.',
      'Wingers stretch width while the Anchor shields the back. The Pivot drags the defender to open the back post.',
      'Turnover with wingers high? Anchor isolated! Closest presses, far winger drops back, Anchor delays.',
      'Stretch the diamond in attack • Drop back and seal the center in one second',
    ],
    defaultSubtitlesText: '',
  },
  'blind-side-001': {
    selectLabel: '7v7 Blind-Side Movement — Beat Tight Marking (34s)',
    headerTitle: 'MAYDAN — BLIND-SIDE MOVEMENT — REEL 001',
    shortChipLabels: [
      '1 · Hook',
      '2 · Position',
      '3 · Timing',
      '4 · Diagonal',
      '5 · Space',
      '6 · Payoff',
    ],
    sceneLabels: [
      'Scene 1 — Hook (00:00–00:03)',
      'Scene 2 — Blind-Side Position (00:03–00:08)',
      'Scene 3 — Hold the Trigger (00:08–00:14)',
      'Scene 4 — Diagonal Burst (00:14–00:21)',
      'Scene 5 — Pass Into Space (00:21–00:27)',
      'Scene 6 — Payoff (00:27–00:34)',
    ],
    sceneTopCallouts: [
      'Tight on You… Yet Completely Blind!',
      'Position Creates Space',
      'Hold Your Trigger',
      'Diagonal Burst',
      'Pass Into Space',
      'Position + Timing = Space',
    ],
    defaultScripts: [
      'Defender glued to you? Shake him off without a single dribble!',
      'Step outside his line of sight into his blind side, and track the ball.',
      'Do not sprint too early — wait for the exact split-second he ball-watches.',
      'Switch your angle and explode diagonally straight into open space.',
      'Have your teammate play it into space ahead of you, not to your feet.',
      'That is how you beat tight marking with timing and position — not pure pace!',
    ],
    defaultSubtitles: [
      'Defender glued to you? Shake him off without a single dribble!',
      'Step into his blind side outside his line of sight, and track the ball.',
      'Do not run too early — wait for the split-second he ball-watches.',
      'Switch your angle and explode diagonally into open space.',
      'Get the pass played into space ahead of you, not to your feet.',
      'Beat tight marking with timing and position — not pure pace!',
    ],
    defaultSubtitlesText: '',
    publishMeta: {
      projectCode: 'MAYDAN — BLIND-SIDE MOVEMENT — REEL 001',
      coverHeadline: 'Lose Your Marker — Zero Dribbles!',
      pinnedComment: 'Got a teammate who stays stuck under tight marking? Send them this!',
      caption: `You don't need flashy skills to escape a tight marker.

Hold a blind-side position outside the defender's line of sight, wait for the split-second they ball-watch, and explode diagonally into open space.

Position + Timing = Space ⚽

Send this to your teammate who always asks for the ball to feet.

#footballtactics #7v7 #offtheball #blindside #MAYDAN`,
    },
  },
  'position-001': {
    selectLabel: '6v6 Position IQ — Pivot #6 Escaping the Press (30s)',
    headerTitle: '6v6 Position IQ — Pivot #6',
    shortChipLabels: [
      '1 · Hook',
      '2 · Shadow',
      '3 · Escape',
      '4 · 45° Turn',
      '5 · Rule #6',
      '6 · Debate',
    ],
    sceneLabels: [
      'Scene 1 — Hook (0:00.0–0:02.5)',
      'Scene 2 — Cover Shadow Trap (0:02.5–0:09.0)',
      'Scene 3 — Escape the Shadow (0:09.0–0:15.5)',
      'Scene 4 — 45° Half-Turn Line Break (0:15.5–0:22.5)',
      'Scene 5 — The #6 Rule (0:22.5–0:26.0)',
      'Scene 6 — 6v6 High Press Debate (0:26.0–0:30.0)',
    ],
    sceneTopCallouts: [
      'Asking for It… Tactically Dead ❌',
      'Cover Shadow Trap ❌',
      '1. Scan Before the Pass',
      '3. Open 45° Half-Turn',
      'THE #6 RULE (SAVE IT):',
      'Against a High Press:\nHold Midfield 🆚 Drop Between CBs?',
    ],
    defaultScripts: [
      'Calling for the ball — yet tactically dead!',
      'The problem? He is trapped in the striker cover shadow. Force that pass and it turns into an instant counter-attack — skip him, and he shouts for the ball!',
      'Watch what a smart 6v6 Pivot does before the pass: quick shoulder scan, two steps wide, escaping the red shadow to open a clean lane.',
      'Never receive facing your own goal — open on a 45-degree half-turn, break the press in one touch, and thread it forward to the free winger!',
      'Number 6 rule: scan before the pass, escape the shadow, receive at 45 degrees and play forward.',
      'Question for ballers: against a high press in 6v6, should your number 6 hold midfield or drop between the defenders?',
    ],
    defaultSubtitles: [
      'Calling for the ball — yet tactically dead!',
      'Trapped in the cover shadow — force that pass and eat an instant counter-attack!',
      'Smart Pivot #6: quick scan, two steps wide, escape the red shadow and open the lane.',
      'Open at a 45-degree half-turn, break the press in one touch, and play forward!',
      'Rule #6: scan before the pass, escape the shadow, 45° half-turn and play forward.',
      'Against a high press in 6v6: should #6 hold midfield or drop between defenders?',
    ],
    defaultSubtitlesText: '',
    publishMeta: {
      projectCode: 'MAYDAN — POSITION INTELLIGENCE — EPISODE 001',
      seriesLabel: 'MAYDAN — POSITION INTELLIGENCE LAB (Episode 01 / 11 · 6v6)',
      coverHeadline: 'Tactically Dead ❌ — #6 IQ',
      pinnedComment:
        'Episode 01/11 broke down the #6 Pivot ♟️ Which role should we decode in Episode 02: #10 Playmaker, #9 Striker, or Winger? 👇',
      hashtags: '#footballtactics #6v6 #pivot #midfieldiq #breakthepress #MAYDAN',
      audioNotes:
        'Clean fast-paced English male analyst voiceover + 6 timed pitch SFX cues only for smooth playback and export.',
      caption: `90% of midfield turnovers don't start on your first touch — they start two seconds before the pass.

In Episode 01/11 of MAYDAN Position Intelligence Lab (6v6), we break down the #6 Pivot: escaping the striker's cover shadow, opening on a 45° half-turn, and breaking the press in one touch.

Save this before your next 6v6 game and send it to your central midfielder ♟️

Against a high press: should #6 hold midfield or drop back between defenders? 👇

#footballtactics #6v6 #pivot #midfieldiq #breakthepress #MAYDAN`,
    },
  },
  '7v7-321': {
    selectLabel: '7v7 3-2-1 Secret — Live Shape Morph (42s)',
    headerTitle: '7v7 3-2-1 Tactical Secret',
    shortChipLabels: [
      '1 · Hook',
      '2 · Pain',
      '3 · Morph',
      '4 · Balance',
      '5 · Debate',
    ],
    sceneLabels: [
      'Scene 1 — Anti-Skip Hook (0:00–0:03)',
      'Scene 2 — Flat Back 3 Pain (0:03–0:11)',
      'Scene 3 — Live Morph 3-2-1 → 2-3-1 (0:11–0:28)',
      'Scene 4 — The Balance Rule (0:28–0:37)',
      'Scene 5 — Squad Debate & CTA (0:37–0:42)',
    ],
    sceneTopCallouts: [
      '3-2-1 Wrong ❌',
      'Flat Back Three ❌',
      '3-2-1  →  2-3-1',
      'The Balance Rule ⚖️',
      '3-2-1  or  2-3-1 ?',
    ],
    defaultScripts: [
      'Most 7v7 teams play 3-2-1 completely wrong — and one mistake costs them the midfield.',
      'When your back three sit in a flat line, your striker gets isolated up top, and your two midfielders burn out in ten minutes.',
      'The secret? Your 3-2-1 must disappear the second you win the ball! Ball-side fullback overlaps as a winger right away, far fullback tucks inside beside the center-back so you never get countered. In midfield, one crashes the box as a second striker, while the other anchors to stop the counter-attack.',
      'Save this two-line balance rule: one fullback overlaps, the other tucks in — one midfielder crashes the box, the other anchors.',
      'Send this to your fullback who bombs forward and never tracks back — and comment below: in 7v7, 3-2-1 or 2-3-1?',
    ],
    defaultSubtitles: [
      'Most 7v7 teams play 3-2-1 wrong — and one mistake loses the midfield.',
      'Flat back three? Your striker gets isolated and both midfielders burn out fast.',
      'The secret? Morph 3-2-1 into 2-3-1! Fullback overlaps, far fullback tucks in — one mid crashes, one anchors.',
      'Save the balance rule: fullback overlaps, opposite tucks in — mid crashes, partner anchors.',
      'Send this to your flying fullback! Comment below: 7v7 3-2-1 or 2-3-1?',
    ],
    defaultSubtitlesText: '',
    publishMeta: {
      projectCode: 'MAYDAN — 7v7 3-2-1 TACTICAL SECRET',
      seriesLabel: 'MAYDAN — 7v7 TACTICAL LAB · 3-2-1 SECRET',
      coverHeadline: '3-2-1 Wrong ❌ — 7v7 Secret',
      pinnedComment:
        'In 7v7, do you start in 3-2-1 and morph to 2-3-1 in possession, or run 2-3-1 from kick-off? 👇',
      hashtags: '#footballtactics #7v7 #321formation #overlap #sundayleague #MAYDAN',
      audioNotes:
        'Engaging fast-paced English male analyst voiceover + clean timed pitch SFX cues only.',
      caption: `Most 7v7 teams lose the midfield not because of fitness — because their back three sit flat on one line!

The secret to 3-2-1 is morphing straight into 2-3-1 the second you win possession:
• Ball-side fullback overlaps → far fullback tucks beside the CB
• One mid crashes the box → partner anchors against the counter-attack

Send this to your flying fullback 😅👇
In 7v7: 3-2-1 or 2-3-1?

#footballtactics #7v7 #321formation #overlap #sundayleague #MAYDAN`,
    },
  },
  '8v8-331': {
    selectLabel: '8v8 3-3-1 Formation — Total Control (30s)',
    headerTitle: '8v8 3-3-1 Tactical System',
    shortChipLabels: [
      '1 · Hook',
      '2 · 3-2-2',
      '3 · 3-3-1',
      '4 · Back 3',
      '5 · Mid 3',
      '6 · Attack',
      '7 · 5-1-1',
      '8 · CTA',
    ],
    sceneLabels: [
      'Scene 1 — Hook (0:00–0:03)',
      'Scene 2 — Common Mistake 3-2-2 (0:03–0:07)',
      'Scene 3 — The Fix: 3-3-1 (0:07–0:10)',
      'Scene 4 — Back 3 Balance Rule (0:10–0:14)',
      'Scene 5 — Midfield 3 Triangles (0:14–0:18)',
      'Scene 6 — Striker Pull & Finish (0:18–0:22)',
      'Scene 7 — Drop Back: 5-1-1 Wall (0:22–0:26)',
      'Scene 8 — CTA & Comments (0:26–0:30)',
    ],
    sceneTopCallouts: [
      'Strongest 8v8 Formation ⚡',
      'Chaotic 3-2-2 ❌',
      'The Fix: Balanced 3-3-1 ✦',
      'Back 3: Balance Rule 🛡️',
      'Midfield: Passing Triangles 🔺',
      'Drag CBs → Attack the Gap ⚽',
      'Drop Back: 5-1-1 Wall 🧱',
      'Send to Your Squad Chat! 👇',
    ],
    defaultScripts: [
      'The strongest 8v8 formation — and why your team gets destroyed in midfield!',
      'Most squads play chaotic 3-2-2. The result? Empty center, endless counter-attacks.',
      'One formation fixes it all: the 3-3-1. Watch how it works:',
      'Back three: center-back holds as Anchor, and fullbacks never overlap together — one pushes up, the other tucks in.',
      'Midfield three — the secret: a Pivot locks the center, while both wingers create passing triangles everywhere.',
      'Up top: your lone striker drags both defenders wide, opening the central pocket for midfielders to strike and score.',
      'Out of possession? Both wide mids drop back instantly into a 5-1-1 — an unbreakable defensive wall!',
      'Send this to your squad group chat! Next up: 1- How to break the 3-3-1, or 2- Your team formation? Comment below.',
    ],
    defaultSubtitles: [
      'The strongest 8v8 formation — and why your team gets lost in midfield!',
      'Most teams play chaotic 3-2-2: empty center and endless counter-attacks.',
      'One formation fixes it all: the 3-3-1. Watch how it works:',
      'Back three: Anchor holds central, fullbacks never overlap together — one goes, one covers.',
      'Midfield three: Pivot locks the center, wingers create passing triangles everywhere.',
      'Attack: lone striker drags defenders wide, opening the pocket for midfielders to score.',
      'Out of possession? Wingers drop back fast into a 5-1-1 unbreakable wall!',
      'Send to your squad chat! Next: 1- Break the 3-3-1 or 2- Your formation? Comment!',
    ],
    defaultSubtitlesText: '',
    publishMeta: {
      projectCode: 'MAYDAN — 8v8 3-3-1 TACTICAL SYSTEM',
      seriesLabel: 'MAYDAN — 8v8 TACTICAL LAB · 3-3-1 SYSTEM',
      coverHeadline: 'Best 8v8 System: 3-3-1',
      pinnedComment:
        'Next video: 1️⃣ How to break the 3-3-1, or 2️⃣ Breakdown of your team formation? Drop 1 or 2 below 👇',
      hashtags: '#footballtactics #8v8 #331formation #passingtriangles #dropback #MAYDAN',
      audioNotes:
        '30.0s fast-paced English male analyst voiceover synced across 8 tactical scenes with crisp pitch SFX.',
      caption: `The strongest 8v8 formation — the balanced 3-3-1 ♟️

Why do most squads collapse in 3-2-2? The midfield empties out and counter-attacks never stop!
In 3-3-1:
• Back 3: Anchor CB stays locked, one fullback overlaps while the other tucks in
• Mid 3: Central Pivot shuts the core + two wingers build passing triangles
• Attack (1): Striker drags CBs wide to open the pocket for late runners
• Drop Back: Wingers sprint back instantly into an unbreakable 5-1-1 wall!

Send this to your squad group chat 👇 Next: 1- How to break the 3-3-1 or 2- Your formation?

#footballtactics #8v8 #331formation #passingtriangles #dropback #MAYDAN`,
    },
  },
  '7v7-break-231': {
    selectLabel: 'How to Break 2-3-1 — 7v7 Tactics (30s)',
    headerTitle: 'How to Break 2-3-1 (30s Continuous)',
    shortChipLabels: [
      '1 · The Flaw',
      '2 · Why Wide',
      '3 · 2v1 Drag',
      '4 · Pin & 3rd Man',
      '5 · Goal Loop',
    ],
    sceneLabels: [
      'Scene 1 — Freeze-Frame Hook (0:00–0:04)',
      'Scene 2 — Why the Flaw Exists (0:04–0:10)',
      'Scene 3 — Step 1: 2v1 Wide Overload & CB Drag (0:10–0:17)',
      'Scene 4 — Steps 2 & 3: Pin Last CB + Third-Man Run (0:17–0:25)',
      'Scene 5 — Far-Corner Finish & Seamless Loop (0:25–0:30)',
    ],
    sceneTopCallouts: [
      'The 2-3-1 Fatal Flaw ❌',
      'Why? Only 2 Defenders Back! ⚠️',
      '1️⃣ Create a 2v1 Wide & Drag the CB',
      '2️⃣ Striker Pins… 3️⃣ CM Slices In! 🎯',
      'Part 2: Break the 3-2-1 🔥 | Follow',
    ],
    defaultScripts: [
      'Most 7-a-side teams play 2-3-1 to pack midfield — yet it has one fatal flaw you can break in 3 simple steps!',
      'The flaw? 2-3-1 leaves only two defenders at the back, and the moment their wingers press high, both flanks empty out completely.',
      "Step one: switch fast to the flank and create a 2v1 overlap — their winger can't cover both, forcing one center-back out of the middle.",
      "Now the killer blow: your striker doesn't ask for the ball — he pins the last defender opposite, while your deep midfielder explodes as the third-man runner into the central gap!",
      'One slice pass, clean 1-on-1 finish. Send this reel to your squad chat and follow for Part 2 to break the 3-2-1 — and now you know why...',
    ],
    defaultSubtitles: [
      'Most 7-a-side teams play 2-3-1 — yet it has one fatal flaw you break in 3 steps!',
      '2-3-1 leaves only two defenders back — when wingers press high, both flanks empty out.',
      'Step 1: switch wide for a 2v1 overlap — forcing one center-back out of the middle.',
      'Step 2 & 3: Striker pins the last CB opposite — your midfielder explodes as the third man!',
      'One slice pass, 1-on-1 finish! Send to your squad chat & follow for Part 2: Break 3-2-1.',
    ],
    defaultSubtitlesText: '',
    publishMeta: {
      projectCode: 'MAYDAN-7V7-BREAK-231',
      seriesLabel: 'MAYDAN 7V7 COUNTER-TACTICS — BREAKING 2-3-1 (30S CONTINUOUS)',
      coverHeadline: 'The 2-3-1 Fatal Flaw ❌ — Break It in 3 Steps!',
      pinnedComment:
        'Want Part 2: How to Break the 3-2-1? Drop "2" below and send this to your 7-a-side squad chat! 🔥⚽',
      hashtags: '#7v7 #footballtactics #231formation #thirdmanrun #overlap #sundayleague #MAYDAN',
      audioNotes:
        '30.0s continuous 1.10x English male analyst voiceover with zero inter-paragraph silence gaps, freeze-frame thud at 1.2s, and seamless loop ending.',
      caption: `How to break the 7-a-side 2-3-1 in 3 tactical steps! ⚡

Most squads play 2-3-1 to pack midfield — yet its fatal flaw is leaving only TWO defenders at the back:
1️⃣ Switch wide fast and create a 2v1 overlap to drag one center-back out of the middle.
2️⃣ Your striker doesn't ask for the ball — he pins the last defender opposite 🔒
3️⃣ Your deep midfielder explodes as the third-man runner into the central void — curved slice pass, 1-on-1 finish! 🎯

Send this to your squad chat and follow for Part 2: Breaking the 3-2-1 🔥

#7v7 #footballtactics #231formation #thirdmanrun #overlap #sundayleague #MAYDAN`,
    },
  },
  'fc-viral-3roles': {
    selectLabel: 'Sunday League Excuses vs 3-Role Rule — Viral (38s · 60fps)',
    headerTitle: 'Excuses vs 3-Role Rule — Viral (6v6 & 7v7 · 60fps)',
    shortChipLabels: [
      '0 · Cold Open',
      '1 · Hook',
      '2 · Excuses',
      '3 · Chaos',
      '4 · Rewind',
      '5 · 3 Roles',
      '6 · CTA',
    ],
    sceneLabels: [
      'Scene 0 — Cold Open Freeze (0:00–0:01.2 · Silent)',
      'Scene 1 — Hook (VO_1)',
      'Scene 2 — The Excuses (VO_2)',
      'Scene 3 — Magnet Chaos & GK Up Top (VO_3)',
      'Scene 4 — Rewind Back in Time (VO_4)',
      'Scene 5 — The 3-Role Rule (VO_5)',
      'Scene 6 — Counter + CTA + 0.6s Loop (VO_6)',
    ],
    sceneTopCallouts: [
      'GK Went Up Top as Striker 🤯',
      'Why Do You Always Lose? 🤔',
      'Zero More Excuses ❌',
      'Magnet Chaos + Open Goal ❌',
      '⏪ Turn Back Time',
      '3-Role Rule: Press · Cover · Lock ✅',
      'Tag Your Goalkeeper 😂👇',
    ],
    defaultScripts: [
      '',
      "Stop right there! Your squad isn't losing pickup games because of bad luck...",
      "Not the bad turf... not slippery boots... and not because the other team brought older ringers!",
      "Here's the truth on your pitch: the second they touch the ball, all five of you sprint at it like magnets! Five players in one square meter — even your keeper abandons the goal to play striker! One chip over the top? Wide open net.",
      "Forget the excuses... rewind ten seconds and watch the real fix.",
      "Apply the 3-Role Rule: First, only ONE player presses the ball — not the whole team! Second, ONE teammate covers the blind space at a 45-degree angle. Third, everyone else locks the passing lanes inside — and the keeper? Stay home in your box! The second they panic, win it clean and launch the counter.",
      "Send this straight to your squad group chat before they invent a new excuse next game!",
    ],
    defaultSubtitles: [
      '',
      "Stop! You aren't losing pickup games because of luck...",
      'Not bad turf, not slippery boots, not older opponents!',
      'Everyone sprints to the ball like magnets — even the keeper leaves goal!',
      'Forget excuses... rewind and see the 10-second fix.',
      '3-Role Rule: 1 presses, 1 covers at 45°, teammates lock lanes, GK stays home ✅',
      'Send to your squad chat before next Saturday! 😂👇',
    ],
    defaultSubtitlesText: '',
    publishMeta: {
      projectCode: 'FC_AR_VIRAL_3ROLES_V1',
      seriesLabel: 'FC_AR_VIRAL_3ROLES_V1 · 6v6 & 7v7 · 60fps · Seed 734219',
      coverHeadline: 'GK Went Up Top as Striker 🤯',
      pinnedComment: "What's the funniest pickup excuse your teammate used? 👇",
      hashtags: '#footballtactics #7v7 #6v6 #sundayleague #pickupfootball #MAYDAN',
      audioNotes:
        '3-Layer Mix: Fixed base voice Fenrir (6 per-scene style prompts) + 100 BPM Bass-Heavy Lo-Fi Trap Bed + Dynamic -6dB ducked SFX (bass_drop, pop, whoosh, tape_rewind, tick, ding, network_pop).',
      caption: `Your pickup team isn't losing because of bad turf or slippery boots 😅⚽

The real bug? Everyone runs at the ball like a magnet — leaving 40 yards open behind and your keeper stranded up top!

Use the 3-Role Rule next match:
1️⃣ Only 1 player presses the ball.
2️⃣ 1 teammate holds a 45° cover angle behind.
3️⃣ Everyone else shuts central passing lanes — and the GK stays in the box! 🔒

Tag your goalkeeper who plays striker 😂👇

#footballtactics #7v7 #6v6 #sundayleague #pickupfootball #MAYDAN`,
    },
  },
  'build-out-331': {
    selectLabel: 'Break the High Press 3-3-1 (Build-Out — 30s)',
    headerTitle: 'Break the High Press 3-3-1 (Build-Out — 30s)',
    shortChipLabels: [
      '1 · Shock',
      '2 · 3-3-1',
      '3 · 4v2',
      '4 · GK Valve',
      '5 · Loop',
    ],
    sceneLabels: [
      'Scene 1 — High Press Shock Hook (0:00–0:03.0)',
      'Scene 2 — Stretch into 3-3-1 (0:03.0–0:11.0)',
      'Scene 3 — Twin Triangles & 4v2 Break (0:11.0–0:18.5)',
      'Scene 4 — GK Safety Valve & Switch (0:18.5–0:25.5)',
      'Scene 5 — Tactical Frame & Loop (0:25.5–0:29.5)',
    ],
    sceneTopCallouts: [
      '❌ Square Pass = Free Goal',
      '3-3-1 = Extra Man at the Back 🧠',
      '2 Touches = 4v2 Break ⚡',
      '✅ Goalkeeper = Safety Valve',
      '💾 Save | 📤 Share',
    ],
    defaultScripts: [
      'The second they press you high — you either hoof it away, or gift them a free goal.',
      'The fix is not faster passing. Spacing. Your goalkeeper is your third defender — ready in 8v8, and in 7v7 it morphs the second he steps up.',
      'Two triangles — one touch, two touches. In two passes, half their team is behind the ball: 4v2 counter-attack.',
      'And if they lock every lane? Never pass square across your own box. Use the keeper as your safety valve — switch it clean to the opposite flank.',
      'Save this, and send it to your defenders before your next match.',
    ],
    defaultSubtitles: [
      'The second they press high — you either hoof it, or gift a free goal.',
      'Spacing beats speed. GK is your 3rd defender — ready in 8v8, morphs in 7v7.',
      'Two triangles, two touches — half their team is beat: 4v2 counter!',
      'Locked down? Never pass across goal. GK safety valve — switch opposite!',
      'Save it and send to your defenders before next game.',
    ],
    defaultSubtitlesText: '',
    publishMeta: {
      projectCode: 'MAYDAN_BUILD_OUT_331_V1',
      seriesLabel: 'MAYDAN PRO TACTICS · 8v8 & 7v7 · 30s · Diegetic Sound Bed (Zero Music)',
      coverHeadline: 'Break the High Press 3-3-1 ⚡',
      pinnedComment: 'Does your keeper step up as a 3rd defender when building out, or do you hoof it long? 👇⚽',
      hashtags: '#buildout #highpress #footballtactics #8v8 #7v7 #331formation #MAYDAN',
      audioNotes:
        'Zero music — 5 per-scene directed voiceovers + 0.00s instant start + 1.08x pacing + diegetic stadium turf sound bed (-28dB / -32dB / -35dB Breath Moment) + tactical pitch SFX.',
      caption: `When opponents press high in 7v7 or 8v8, the fix isn't frantic passing — it's 3-3-1 spacing! 🧠⚽

1️⃣ Stretch wide & use your GK as your 3rd defender (ready in 8v8, step-up morph in 7v7).
2️⃣ Twin green triangles: two touches bypass half their team into a 4v2 break ⚡
3️⃣ Locked down? Never pass square across your goal ⛔ Bounce to the GK safety valve and switch to the open flank ✅

Save & send this to your defenders and keeper before next match 💾📤

#buildout #highpress #footballtactics #8v8 #7v7 #331formation #MAYDAN`,
    },
  },
  'sideline-trap-6v6': {
    selectLabel: 'The Sideline Trap — Stop the Dribbler (6v6)',
    headerTitle: 'The Sideline Trap — Stop the Dribbler',
    shortChipLabels: [
      '1 · Warning',
      '2 · Mistake',
      '3 · Trap',
      '4 · 3rd Def',
      '5 · Collapse',
      '6 · Rule',
    ],
    sceneLabels: [
      '1. Never Dive at the Dribbler',
      '2. The Mistake',
      '3. The Sideline Trap',
      '4. The Line Is Defender #3',
      '5. When It Collapses',
      '6. The Golden Rule',
    ],
    sceneTopCallouts: [
      "Don't Dive at the Dribbler!",
      '2 Diving Together = Open Highway',
      'Sideline Trap: Angle + Cover',
      'The Touchline = Defender #3',
      "Don't Stick a Foot In!",
      'Take Away Space… Never Dive',
    ],
    defaultScripts: [
      'If your defender dives straight at the dribbler… you lose the match.',
      'The mistake? Two defenders rushing together. One sharp touch skips past both… and opens a highway straight to goal.',
      'The secret is the Sideline Trap. Defender one holds an angled stance blocking the inside… and the midfielder drops two steps behind to cover without diving in.',
      'Look: the touchline becomes your third defender. Boxed inside a tight triangle… his only choice is passing backwards or losing it.',
      'So when does the trap collapse? The second you stick a foot in. The dribbler waits for your lunge… cuts inside and goes 1v1.',
      "The rule: don't tackle the dribbler, take away his space. Angles and patience shut him down. Save this and send it to your teammate who dives into every ball.",
    ],
    defaultSubtitles: [
      "Don't Dive at the Dribbler!",
      '2 Diving Together = Open Highway',
      'Sideline Trap: Angle + Cover',
      'The Touchline = Defender #3',
      "Don't Stick a Foot In!",
      'Take Away Space… Never Dive',
    ],
    defaultSubtitlesText: '',
    publishMeta: {
      projectCode: 'MAYDAN_SIDELINE_TRAP_6V6_EN',
      seriesLabel: 'MAYDAN EPISODES · 6v6 · The Sideline Trap (Fenrir 1.00x · Zero Music)',
      coverHeadline: 'How to Shut Down the Best Dribbler!',
      pinnedComment:
        'How many times did two defenders dive in and leave an open highway to goal? Tag your reckless teammate 👇⚽',
      hashtags: '#SidelineTrap #StopTheDribbler #6v6Tactics #FootballTactics #Defending101 #MAYDAN',
      audioNotes:
        'Fenrir 48kHz at 1.00x natural speed + 28% natural stadium SFX + sharp Scene 5 warning + zero music.',
      caption: `If your defender dives straight at the dribbler… you lose the match! 🔥⚽

Shut him down in 6v6 with The Sideline Trap:
1️⃣ Defender 1 holds an angled stance blocking the inside lane.
2️⃣ Midfielder drops two diagonal steps behind for interior cover.
3️⃣ The touchline acts as your third defender — trapping him in a tight triangle!
⛔ Stick a foot in recklessly and the trap collapses instantly.

Take away his space… never dive in 💾📤

#SidelineTrap #StopTheDribbler #6v6Tactics #FootballTactics #Defending101 #MAYDAN`,
    },
  },
  'pedri-vs-bellingham': {
    selectLabel: 'Pedri VS Bellingham — What Is the Real Difference?',
    headerTitle: 'Pedri VS Bellingham — What Is the Real Difference?',
    shortChipLabels: [
      '1 · VS',
      '2 · Zones',
      '3 · Pedri',
      '4 · Bellingham',
      '5 · Combo',
      '6 · Pick One',
    ],
    sceneLabels: [
      '1. Pedri VS Bellingham',
      '2. Control vs Decisive Impact',
      "3. Pedri's Superpower: Escape Under Pressure",
      "4. Bellingham's Superpower: Killer Box Timing",
      "5. Pedri's Brain VS Bellingham's Finish",
      '6. You Are Coach: Pedri or Bellingham?',
    ],
    sceneTopCallouts: [
      'Pedri VS Bellingham',
      'Control vs Finishing',
      'Pedri: Escape Under Pressure',
      'Bellingham: Killer Box Timing',
      'Pedri Brain VS Bellingham Finish',
      'Coach Pick: Pedri or Bellingham?',
    ],
    defaultScripts: [
      'Pedri or Bellingham? Everyone thinks they play the same role… yet the real difference decides who controls the game and who wins it.',
      'The real difference is not skill… it is the zone where each player creates danger.',
      'When Pedri receives surrounded by three markers, he never panics… one half-turn pulls the press in and splits a whole line.',
      'Bellingham can stay quiet for thirty minutes… then read the cross, arrive late in the box, and bury it.',
      'Pedri is the brain building the attack from zero… Bellingham is the finisher deciding it inside the box.',
      'If you were the manager today… would you build around Pedri’s brain or Bellingham’s finishing? Comment your pick.',
    ],
    defaultSubtitles: [
      'Same pitch… different roles',
      'Pedri controls • Bellingham finishes',
      'Half-turn → line broken',
      'Killer box timing → goal',
      'Pedri builds → Bellingham finishes',
      'Comment your pick: Pedri or Bellingham?',
    ],
    defaultSubtitlesText: '',
    publishMeta: {
      projectCode: 'MAYDAN_PEDRI_VS_BELLINGHAM_EN',
      seriesLabel: 'MAYDAN ANALYSIS · Pedri VS Bellingham (Fenrir 1.00x · Zero Music)',
      coverHeadline: 'Pedri VS Bellingham: Real Difference?',
      pinnedComment:
        'If you are the coach today… Pedri’s control or Bellingham’s box impact? Comment below 👇⚽',
      hashtags: '#Pedri #Bellingham #FootballTactics #MidfieldMaestro #MAYDAN',
      audioNotes:
        'Fenrir 48kHz at 1.00x natural speed + 28% natural stadium SFX + interactive Micro-SFX + zero music.',
      caption: `Pedri or Bellingham? Same midfield area… totally different superpowers! 🔥⚽

1️⃣ Pedri = Control Zone: Half-turn between 3 markers and split an entire line.
2️⃣ Bellingham = Decisive Zone: Ghost quietly, then crash the box with killer timing!

If you were the manager today, who do you pick first? 💬👇

#Pedri #Bellingham #FootballTactics #MidfieldMaestro #MAYDAN`,
    },
  },
};

// Populate defaultSubtitlesText cleanly for every preset pack
(Object.keys(CLASSIC_EN_PRESET_PACKS) as MaydanPresetId[]).forEach((id) => {
  CLASSIC_EN_PRESET_PACKS[id].defaultSubtitlesText =
    CLASSIC_EN_PRESET_PACKS[id].defaultSubtitles.join('\n');
});

export function getLocalizedClassicPreset(
  presetId: MaydanPresetId,
  language: ClassicStudioLanguage
): LocalizedClassicPresetPack {
  if (language === 'en') {
    const base = MAYDAN_PRESETS[presetId];
    const en = CLASSIC_EN_PRESET_PACKS[presetId];
    return {
      ...en,
      publishMeta: en.publishMeta
        ? {
            ...en.publishMeta,
            scenePrompts: base.publishMeta?.scenePrompts,
          }
        : undefined,
    };
  }
  const ar: MaydanPresetConfig = MAYDAN_PRESETS[presetId];
  return {
    selectLabel: ar.selectLabel,
    headerTitle: ar.headerTitle,
    shortChipLabels: ar.shortChipLabels,
    sceneLabels: ar.scenes.map((s) => s.label),
    sceneTopCallouts: ar.scenes.map((s) => s.topCallout),
    defaultScripts: [...ar.defaultScripts],
    defaultSubtitles: ar.scenes.map((s) => s.defaultSubtitle),
    defaultSubtitlesText: ar.defaultSubtitlesText,
    publishMeta: ar.publishMeta,
  };
}

/**
 * Exact dictionary mapping every Arabic canvas overlay string across all 6 classic presets
 * (5v5, 6v6, 7v7, 8v8) to authentic, high-retention English football broadcast labels.
 *
 * Notice: NEVER touches player coordinates, ball physics, arrows, camera angles, or timings.
 */
const CANVAS_TEXT_AR_TO_EN: Record<string, string> = {
  // 7v7 2-3-1
  '2-3-1: سيطرة كاملة...': '2-3-1: Total Control...',
  'أو كارثة مرتدة! ❌': 'Or Counter Chaos! ❌',
  'صفوف جامدة ❌': 'Flat Static Lines ❌',
  'حالة الهجوم': 'Attacking Shape',
  'مثلثات + عمق': 'Triangles + Depth',
  '3 ضد 2 ⚠️': '3v2 Counter ⚠️',
  'جدار من 4 ✓': '4-Man Wall ✓',
  'التزام الأطراف': 'Winger Discipline',

  // 5v5 1-2-1 Moving Diamond
  'سيطرة أو مرتدة! ❌': 'Control or Counter! ❌',
  'التمركز الأساسي 1-2-1 💎': 'Base 1-2-1 Shape 💎',
  'الغلط القاتل: التجمّد ❌': 'Fatal Error: Freezing ❌',
  'مقفول ❌': 'Blocked ❌',
  'انكشاف فوري ❌': 'Instant Exposure ❌',
  'السر: المعيّن المتحرّك 🎯': 'Secret: Moving Diamond 🎯',
  'الهجوم: عرض + مثلثات ⚽': 'Attack: Width + Triangles ⚽',
  'فتح العمق والمساحة البعيدة ✅': 'Split Center & Back Post ✅',
  'عمق مفتوح ✨': 'Open Pocket ✨',
  'خطر التحول: عزل المدافع ⚠️': 'Counter Danger: Isolated Anchor ⚠️',
  'عمق مكشوف ❌': 'Center Exposed ❌',
  'الحل الدفاعي السريع 🛡️': 'Instant Drop Back 🛡️',
  'قاعدة 1-2-1 الذهبية 📌': 'Golden 1-2-1 Rule 📌',
  'وسّع المثلث بالهجوم ⚽': 'Stretch Triangles in Attack ⚽',
  'ضمّ العمق بأول ثانية تحوّل 🛡️': 'Drop Back & Seal Center 🛡️',
  // 5v5 token aboveLabels
  'حارس': 'GK',
  'مدافع': 'ANCHOR',
  'يمين': 'RW',
  'يسار': 'LW',
  'مهاجم': 'PIVOT',

  // 6v6 Position Intelligence — Episode 001 (#6 Pivot)
  'يطلب الكرة.. لكنه ميت تكتيكياً ❌': 'Asking for It… Tactically Dead ❌',
  '❌ ميت تكتيكياً': '❌ Tactically Dead',
  'فخّ ظل التغطية ❌': 'Cover Shadow Trap ❌',
  'مرتدة فورية.. أو صراخ عالفاضي!': 'Instant Counter… Or Pointless Shouting!',
  'مرتدة فورية ❌': 'Instant Counter ❌',
  '1. امسح الملعب قبل التمريرة': '1. Scan Before the Pass',
  '2. خطوتان خارج الظل ✅': '2. Two Steps Out of Shadow ✅',
  'ممر تمرير مفتوح ✓': 'Passing Lane Open ✓',
  '3. استلام بزاوية 45°': '3. Open 45° Half-Turn',
  'كسر خطّين + تمريرة حاسمة للأمام ⚡': 'Break the Press + Forward Pass ⚡',
  'قاعدة رقم 6 (احفظها):': 'THE #6 RULE (SAVE IT):',
  '• امسح قبل التمريرة': '• Scan before the pass',
  '• اخرج من الظل': '• Escape the cover shadow',
  '• استلم 45° ومرّر للأمام': '• 45° half-turn & play forward',
  'تحت الضغط العالي:\nيثبت بالنص 🆚 ينزل بين المدافعين؟':
    'Against a High Press:\nHold Midfield 🆚 Drop Between CBs?',
  'يثبت بالنص': 'Hold Midfield',
  'ينزل بين المدافعين': 'Drop Between CBs',
  'ميت تكتيكياً ❌ — ذكاء رقم 6': 'Tactically Dead ❌ — #6 IQ',

  // 7v7 Blind-Side Movement — Reel 001
  'قريب منك… بس مو منتبه إلك!': 'Tight on You… Yet Completely Blind!',
  'قريب منك': 'Close to You',
  'الموقع يصنع الفرق': 'Position Creates Space',
  'اتجاه الانتباه': 'Line of Sight',
  'المنطقة العمياء': 'Blind Side',
  'لا تتحرك مبكراً': 'Hold Your Trigger',
  'منشغل بالكرة!': 'Ball-Watching!',
  'الانطلاق القطري': 'Diagonal Burst',
  'مساحة مفتوحة': 'Open Space',
  'المساحة المفتوحة': 'Open Space',
  'استلام بالمساحة ✓': 'Receive in Space ✓',
  'مرّر للمساحة': 'Pass Into Space',
  'مو لمكانك الحالي': 'Not to Feet',
  'المكان + التوقيت = مساحة': 'Position + Timing = Space',
  'قاعدة التحرر من الرقابة': 'Blind-Side Formula',
  'موقع خارج الانتباه + توقيت مثالي': 'Blind-Side Position + Sharp Timing',
  'انطلاق قطري + تمريرة للمساحة ⚽': 'Diagonal Run + Pass Into Space ⚽',
  'فلت من الرقابة بدون مراوغة!': 'Lose Your Marker — Zero Dribbles!',

  // 7v7 3-2-1 Secret
  '3-2-1 غلط ❌': '3-2-1 Wrong ❌',
  '3 مدافعين على خط واحد ❌': 'Flat Back Three ❌',
  'إرهاق الوسط وعزل الهجوم ⚠️': 'Midfield Burnout & Isolated ST ⚠️',
  'مهاجم معزول': 'Isolated Striker',
  'إرهاق الوسط': 'Midfield Burnout',
  '3-2-1  ←  2-3-1': '3-2-1  →  2-3-1',
  '2 ضد 1 ⚡': '2v1 Overload ⚡',
  'قاعدة الميزان ⚖️': 'The Balance Rule ⚖️',
  'ظهير يطلع ← الثاني يقفل': 'Fullback Overlaps → Opposite Tucks In',
  'وسط يدخل ← الثاني يثبت': 'Mid Crashes Box → Partner Anchors',
  '\u20663-2-1\u2069  أم  \u20662-3-1\u2069 ؟': '3-2-1  or  2-3-1 ?',
  '3-2-1  أم  2-3-1 ؟': '3-2-1  or  2-3-1 ?',
  'الظهير الطائر ⚡': 'Flying Fullback ⚡',
  '3-2-1 غلط ❌ — سر السباعي': '3-2-1 Wrong ❌ — 7v7 Secret',

  // 8v8 3-3-1 Tactical System
  'أقوى خطة بالثماني 8 ضد 8 ⚡': 'Strongest 8v8 Formation ⚡',
  'وسط فاضي ❌': 'Empty Midfield ❌',
  'فوضى \u20663-2-2\u2069 ❌': 'Chaotic 3-2-2 ❌',
  'فوضى 3-2-2 ❌': 'Chaotic 3-2-2 ❌',
  'فجوة \u20663-2-2\u2069': '3-2-2 Gap',
  'فجوة 3-2-2': '3-2-2 Gap',
  'مرتدة 3 ضد 2 ⚠️': '3v2 Counter ⚠️',
  'الحل: \u20663-3-1\u2069 المنظّمة ✦': 'The Fix: Balanced 3-3-1 ✦',
  'الحل: 3-3-1 المنظّمة ✦': 'The Fix: Balanced 3-3-1 ✦',
  'توازن \u20663-3-1\u2069 ✦': '3-3-1 Balance ✦',
  'توازن 3-3-1 ✦': '3-3-1 Balance ✦',
  'الدفاع: قاعدة التوازن 🛡️': 'Back 3: Balance Rule 🛡️',
  'لا يطلعوا سوا ❌': 'Never Both Up ❌',
  'الوسط: مثلثات التمرير 🔺': 'Midfield: Passing Triangles 🔺',
  'سحب الدفاع ← اختراق العمق ⚽': 'Drag CBs → Attack the Gap ⚽',
  'عمق مفتوح ⚡': 'Open Pocket ⚡',
  'التحوّل الدفاعي: جدار \u20665-1-1\u2069 🧱': 'Drop Back: 5-1-1 Wall 🧱',
  'التحوّل الدفاعي: جدار 5-1-1 🧱': 'Drop Back: 5-1-1 Wall 🧱',
  'جدار \u20665-1-1\u2069 🛡️': '5-1-1 Wall 🛡️',
  'جدار 5-1-1 🛡️': '5-1-1 Wall 🛡️',
  'ابعتها لقروب الحجز! 👇': 'Send to Your Squad Chat! 👇',
  '1- كيف تكسر الـ \u20663-3-1\u2069 ؟': '1- How to Break the 3-3-1?',
  '1- كيف تكسر الـ 3-3-1 ؟': '1- How to Break the 3-3-1?',
  '2- خطة فريقكم؟ اكتبوا بالتعليقات 👇': '2- Your Team Formation? Comment 👇',
  'أقوى خطة بالثماني \u20663-3-1\u2069 (\u20668v8\u2069)': 'Best 8v8 System: 3-3-1',
  'أقوى خطة بالثماني 3-3-1 (8v8)': 'Best 8v8 System: 3-3-1',

  // 7v7 Break 2-3-1 (30s High-Retention Continuous Breakdown)
  'ثغرة خطة الـ \u20662-3-1\u2069 ❌': 'The 2-3-1 Fatal Flaw ❌',
  'ثغرة خطة الـ 2-3-1 ❌': 'The 2-3-1 Fatal Flaw ❌',
  'ثغرة الطرف ❌': 'Flank Gap ❌',
  'مدافعين بس! ❌': 'Only 2 Defenders! ❌',
  'السبب: مدافعين بس بالخلف! ⚠️': 'Why? Only 2 Defenders Back! ⚠️',
  'مدافعين معزولين ⚠️': 'Isolated Back Two ⚠️',
  'مساحة مفتوحة ⚠️': 'Wide Open Flank ⚠️',
  '1️⃣ اعمل \u20662 ضد 1\u2069 عالطرف واسحب المدافع': '1️⃣ Create a 2v1 Wide & Drag the CB',
  '1️⃣ اعمل 2 ضد 1 عالطرف واسحب المدافع': '1️⃣ Create a 2v1 Wide & Drag the CB',
  'فراغ العمق ⚠️': 'Central Void ⚠️',
  '2️⃣ المهاجم يثبّت.. 3️⃣ والوسط يخترق! 🎯': '2️⃣ Striker Pins… 3️⃣ CM Slices In! 🎯',
  '🔒 تثبيت آخر مدافع': '🔒 Last CB Pinned',
  'الرجل الثالث ⚡': 'Third-Man Run ⚡',
  'انفراد 1 ضد 1 ⚡': '1-on-1 Breakthrough ⚡',
  'الحلقة 2: كسر الـ \u20663-2-1\u2069 🔥 | تابع للمزيد': 'Part 2: Break 3-2-1 🔥 | Follow',
  'الحلقة 2: كسر الـ 3-2-1 🔥 | تابع للمزيد': 'Part 2: Break 3-2-1 🔥 | Follow',
  'ابعتها لقروب الحجز وتابع للمزيد 🔥': 'Send to Squad & Follow 🔥',
  'ثغرة خطة الـ \u20662-3-1\u2069 — كسرها بـ 3 خطوات! ❌': 'The 2-3-1 Flaw — Break in 3 Steps! ❌',
  'ثغرة خطة الـ 2-3-1 — كسرها بـ 3 خطوات! ❌': 'The 2-3-1 Flaw — Break in 3 Steps! ❌',

  // FC_AR_VIRAL_3ROLES_V1 (Excuses vs 3-Role Rule)
  'الحارس جا راس حربة 🤯': 'GK Went Up Top as Striker 🤯',
  'GK?! 😂': 'GK?! 😂',
  'GK#1 داخل الصندوق! 🤯': 'GK#1 In Opp Box! 🤯',
  'ليش دايماً بتخسروا بالحجز؟ 🤔': 'Why Do You Always Lose? 🤔',
  'العشب تعبان ❌': 'Bad Pitch ❌',
  'البوط بيزحلق ❌': 'Slippery Boots ❌',
  'الخصم كبار وألعب مننا ❌': 'Older Opponents ❌',
  'فراغ قاتل ⚠️': 'Deadly Space ⚠️',
  'GK?! راس حربة؟ 😂': 'GK?! Playing Striker? 😂',
  'فوضى المغناطيس 🧲': 'Magnet Chaos 🧲',
  'الحارس طلع راس حربة! 🤯': 'Keeper Played Striker! 🤯',
  'المرمى فاضي ❌': 'Wide Open Goal ❌',
  '⏪ ارجع بالزمن': '⏪ Turn Back Time',
  '1. ضغط': '1. Press',
  '2. تغطية 45°': '2. 45° Cover',
  '3. إغلاق الزوايا 🔒': '3. Lock Lanes 🔒',
  '✅ الحارس بمرماه': '✅ GK Stays Home',
  'انقطعت بنظافة ✅': 'Clean Interception ✅',
  '1. ضغط واحد بس 🔥': '1. Just ONE Presses 🔥',
  '2. تغطية بزاوية 45° 🛡️': '2. 45° Cover Angle 🛡️',
  '3. إغلاق زوايا التمرير 🔒': '3. Shut Passing Lanes 🔒',
  '✅ الحارس يثبت بمرماه': '✅ GK Stays in Box',
  '⚽ قواعد الحجز': '⚽ Pickup Rules',
  'الحل في آخر 40 ثانية': 'Fix in Last 40 Seconds',
  'منشن حارس فريقك 😂👇': 'Tag Your Goalkeeper 😂👇',
  '🔖 احفظه للسبت': '🔖 Save for Saturday',

  // MAYDAN_BUILD_OUT_331_V1 (Break the High Press 3-3-1)
  '❌ التمريرة العرضية = جول هدية': '❌ Square Pass = Free Goal',
  '3-3-1 = لاعب زيادة بالخلف 🧠': '3-3-1 = Extra Man at the Back 🧠',
  '8 ضد 8 ✅ | 7 ضد 7 ✅': '8v8 Ready ✅ | 7v7 Morph ✅',
  '3-3-1 جاهزة ✅': '3-3-1 Ready ✅',
  'الحارس = مدافع 3 🧠': 'GK = 3rd Defender 🧠',
  'بلمستين = 4 ضد 2 ⚡': '2 Touches = 4v2 Break ⚡',
  'مرتدة 4 ضد 2 ⚡': '4v2 Breakaway ⚡',
  '4 ضد 2 ⚡': '4v2 ⚡',
  '⛔ ممنوع العرضي قدام مرماك': '⛔ Never Pass Across Goal',
  '✅ الحارس = صمام الأمان': '✅ Goalkeeper = Safety Valve',
  'مقفل ❌': 'Locked ❌',
  'مساحة مفتوحة ✅': 'Open Flank ✅',
  '💾 احفظ | 📤 شارك': '💾 Save | 📤 Share',
  'توسيع 3-3-1 · مثلثات · صمام الأمان': '3-3-1 Width · Triangles · GK Valve',
  'كسر الضغط العالي 3-3-1 ⚡': 'Break the High Press 3-3-1 ⚡',

  // MAYDAN_SIDELINE_TRAP_6V6
  'لا تهجم على المراوغ!': "Don't Dive at the Dribbler!",
  'مدافعين سوا = شارع للمرمى': '2 Diving Together = Open Highway',
  'فخ الخط: زاوية + تغطية': 'Sideline Trap: Angle + Cover',
  'الخط = مدافع ثالث': 'The Touchline = Defender #3',
  'الخط مدافع ثالث': 'Line = 3rd Defender',
  'لا تمد رجلك!': "Don't Stick a Foot In!",
  'اسحب المساحة… لا تندفع': 'Take Away Space… Never Dive',
  'كيف تطفّي أخطر لاعب\nبالحجز!': 'How to Shut Down\nThe Best Dribbler!',
  'كيف تطفّي أخطر لاعب بالحجز!': 'How to Shut Down the Best Dribbler!',

  // MAYDAN_PEDRI_VS_BELLINGHAM
  'بيدري VS بيلينغهام': 'Pedri VS Bellingham',
  'التحكم vs الحسم': 'Control vs Finishing',
  'منطقة التحكم': 'Control Zone',
  'منطقة الحسم': 'Decisive Zone',
  'قوة بيدري: فتح اللعب تحت الضغط': 'Pedri: Escape Under Pressure',
  'كسر خط كامل': 'Line Broken',
  'كسر الخط': 'Line Broken',
  'قوة بيلينغهام: التوقيت جوا الصندوق': 'Bellingham: Killer Box Timing',
  'وقت قاتل': 'Killer Timing',
  'عقل بيدري VS حسم بيلينغهام': 'Pedri Brain VS Bellingham Finish',
  'لو مدرب: بيدري ولا بيلينغهام؟': 'Coach Pick: Pedri or Bellingham?',
  'عقل بيدري  🆚  حسم بيلينغهام': 'Pedri Brain  🆚  Bellingham Finish',
  'بيدري': 'Pedri',
  'بيلينغهام': 'Bellingham',
  'بيدري VS بيلينغهام: شو الفرق الحقيقي؟': 'Pedri VS Bellingham: Real Difference?',
  'حلقة خاصة': 'Special',
  'السيناريو 1/6': 'Scene 1/6',
  'السيناريو 2/6': 'Scene 2/6',
  'السيناريو 3/6': 'Scene 3/6',
  'السيناريو 4/6': 'Scene 4/6',
  'السيناريو 5/6': 'Scene 5/6',
  'السيناريو 6/6': 'Scene 6/6',
};

function translateCanvasText(raw: string): string {
  if (!raw) return raw;
  const exact = CANVAS_TEXT_AR_TO_EN[raw];
  if (exact !== undefined) return exact;
  // Strip any Unicode BiDi isolate controls before fallback lookup
  const stripped = raw.replace(/[\u2066\u2067\u2068\u2069]/g, '');
  return CANVAS_TEXT_AR_TO_EN[stripped] ?? stripped;
}

/**
 * Pure non-destructive frame localizer for the classic MAYDAN formations slide (5v5, 6v6, 7v7, 8v8).
 * - When language === 'ar': returns the exact untouched frame reference (0% mutation, 0% drift).
 * - When language === 'en': preserves 100% identical 3D player coordinates, ball paths, arrows,
 *   polygons, lines, colors, camera parameters, and timings while localizing only text overlays
 *   into crisp LTR English football broadcast copy.
 */
export function localizeClassicFrame(
  frame: MaydanFrameState,
  language: ClassicStudioLanguage
): MaydanFrameState {
  if (language === 'ar') {
    return frame;
  }

  return {
    ...frame,
    textDirection: 'ltr',
    topCallout: translateCanvasText(frame.topCallout),
    turfBadges: frame.turfBadges.map((badge) => ({
      ...badge,
      text: translateCanvasText(badge.text),
    })),
    zoneBoxes: frame.zoneBoxes?.map((box) =>
      box.label ? { ...box, label: translateCanvasText(box.label) } : box
    ),
    tokens: frame.tokens.map((tok) =>
      tok.aboveLabel ? { ...tok, aboveLabel: translateCanvasText(tok.aboveLabel) } : tok
    ),
    saveCard: frame.saveCard
      ? {
          ...frame.saveCard,
          title: translateCanvasText(frame.saveCard.title),
          headline: frame.saveCard.headline
            ? translateCanvasText(frame.saveCard.headline)
            : frame.saveCard.headline,
          items: frame.saveCard.items.map((item) => translateCanvasText(item)),
          compactPills: frame.saveCard.compactPills?.map((pill) => translateCanvasText(pill)),
          ruleLines: frame.saveCard.ruleLines?.map((line) => ({
            ...line,
            text: translateCanvasText(line.text),
          })),
        }
      : frame.saveCard,
    debatePillText: frame.debatePillText
      ? translateCanvasText(frame.debatePillText)
      : frame.debatePillText,
    viralOverlay: frame.viralOverlay
      ? {
          ...frame.viralOverlay,
          kineticHeadline: frame.viralOverlay.kineticHeadline
            ? {
                ...frame.viralOverlay.kineticHeadline,
                text: translateCanvasText(frame.viralOverlay.kineticHeadline.text),
              }
            : frame.viralOverlay.kineticHeadline,
          excuseLines: frame.viralOverlay.excuseLines?.map((line) => ({
            ...line,
            text: translateCanvasText(line.text),
          })),
          persistentBadges: frame.viralOverlay.persistentBadges
            ? {
                topLeft: frame.viralOverlay.persistentBadges.topLeft
                  ? translateCanvasText(frame.viralOverlay.persistentBadges.topLeft)
                  : undefined,
                topRight: frame.viralOverlay.persistentBadges.topRight
                  ? translateCanvasText(frame.viralOverlay.persistentBadges.topRight)
                  : undefined,
              }
            : frame.viralOverlay.persistentBadges,
          ctaStack: frame.viralOverlay.ctaStack
            ? {
                ...frame.viralOverlay.ctaStack,
                mainText: translateCanvasText(frame.viralOverlay.ctaStack.mainText),
                subText: translateCanvasText(frame.viralOverlay.ctaStack.subText),
              }
            : frame.viralOverlay.ctaStack,
          subBanner: frame.viralOverlay.subBanner
            ? {
                ...frame.viralOverlay.subBanner,
                text: translateCanvasText(frame.viralOverlay.subBanner.text),
              }
            : frame.viralOverlay.subBanner,
        }
      : frame.viralOverlay,
    broadcastHud: frame.broadcastHud
      ? {
          ...frame.broadcastHud,
          sceneTag: translateCanvasText(frame.broadcastHud.sceneTag),
          headline: translateCanvasText(frame.broadcastHud.headline),
        }
      : frame.broadcastHud,
    dualCutoutOverlay: frame.dualCutoutOverlay
      ? {
          ...frame.dualCutoutOverlay,
          rightLabel: frame.dualCutoutOverlay.rightLabel
            ? translateCanvasText(frame.dualCutoutOverlay.rightLabel)
            : frame.dualCutoutOverlay.rightLabel,
          leftLabel: frame.dualCutoutOverlay.leftLabel
            ? translateCanvasText(frame.dualCutoutOverlay.leftLabel)
            : frame.dualCutoutOverlay.leftLabel,
        }
      : frame.dualCutoutOverlay,
  };
}
