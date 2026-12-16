import {
  HoloCameraMode,
  HoloLang,
  HoloPitchFormat,
  HoloPitchTheme,
  HoloScenarioId,
} from './types';

export interface HoloSimDictionary {
  appTitle: string;
  appSubtitle: string;
  langToggle: string;
  scenarios: Record<HoloScenarioId, { title: string; short: string; brief: string }>;
  cameras: Record<HoloCameraMode, string>;
  pitchFormats: Record<HoloPitchFormat, string>;
  pitchThemes: Record<HoloPitchTheme, string>;
  controls: {
    play: string;
    pause: string;
    freeze: string;
    unfreeze: string;
    restart: string;
    speed: string;
    multiverse: string;
    decisionTimer: string;
    visor: string;
    aspectReels: string;
    aspectWide: string;
    liteCapture: string;
    audioOn: string;
    audioOff: string;
    generateAudio: string;
    audioActive: string;
    audioPopoverTitle: string;
    audioPopoverSub: string;
    downloadAudioWav: string;
    renderingWav: string;
    uploadVoiceover: string;
    voiceoverReady: string;
    removeVoiceover: string;
    voiceoverError: string;
    downloadVideo: string;
    exportingVideo: string;
    cancelExport: string;
    exportUnsupported: string;
    hideUi: string;
    restoreUi: string;
    importJson: string;
    shareCode: string;
    scriptBtn: string;
    collapseDock: string;
    expandDock: string;
    tapPlayerHint: string;
    scenarioLabel: string;
    pitchLabel: string;
    themeLabel: string;
    cameraLabel: string;
  };
  scriptEditor: {
    title: string;
    subtitle: string;
    runScript: string;
    resetDefault: string;
    loadTemplate: string;
    copy: string;
    paste: string;
    copied: string;
    validStatus: string;
    errorStatus: string;
    commandsLabel: string;
    linePrefix: string;
    quickInsertLabel: string;
    activeBadge: string;
    close: string;
    templates: Record<string, string>;
    chips: {
      fpv: string;
      freeze: string;
      xray: string;
      orbit: string;
      slowmo: string;
      split: string;
      shot: string;
    };
  };
  hud3d: {
    you: string;
    blindSpot: string;
    press: string;
    whereDoYouPass: string;
    wrongClone: string;
    optimalClone: string;
    save: string;
    goal: string;
    post: string;
    bulletTime: string;
    multiverse: string;
    fpvBadge: string;
    redX: string;
    statue: string;
    saveCtaLabel: string;
    ctaSubtext: string;
  };
  phases: Record<string, string>;
  litePrompt: {
    message: string;
    enable: string;
    dismiss: string;
  };
  shareModal: {
    title: string;
    subtitle: string;
    exportTab: string;
    importTab: string;
    codeLabel: string;
    linkLabel: string;
    copyCode: string;
    copyLink: string;
    copied: string;
    pastePlaceholder: string;
    applyCode: string;
    invalidCode: string;
    includesScriptHint: string;
    close: string;
  };
  importModal: {
    title: string;
    subtitle: string;
    pastePlaceholder: string;
    loadFile: string;
    applyFormation: string;
    sampleFormation: string;
    invalidJson: string;
    importedCount: string;
    close: string;
  };
}

export const HOLOSIM_I18N: Record<HoloLang, HoloSimDictionary> = {
  en: {
    appTitle: 'HoloSim 3D',
    appSubtitle: 'Neuro-Tactical Holographic Simulation Engine',
    langToggle: 'EN | عربي',
    scenarios: {
      s1_dribble_curl: {
        title: '1. 1v2 Dribble, Give-and-Go & Top-Corner Curl',
        short: 'S1: 1v2 Curl',
        brief: 'Leading pass → cutback → 0.25s body feint → S-curve → 26 m/s Magnus top-corner goal.',
      },
      s2_shot_duel: {
        title: '2. Shot Quality Duel (Save vs. Goal)',
        short: 'S2: Save vs Goal',
        brief: 'Central rushed shot parried wide by diving GK vs. setup touch clinical corner finish.',
      },
      s3_press_escape: {
        title: '3. 6v6 High-Press Escape',
        short: 'S3: 6v6 Press',
        brief: 'FPV 55° Scan + Countdown → Bullet-Time X-Ray → Multiverse Split → Half-Turn Goal.',
      },
      s4_weak_side_7v7: {
        title: '4. 7v7 (3-2-1) Weak-Side Blind-Spot & Cutback',
        short: 'S4: 7v7 Switch',
        brief: 'Strong-side overload pulls defensive block → diagonal switch to weak-side blind spot → cutback finish.',
      },
      s5_messi_10_dna: {
        title: '5. Messi #10 DNA: The Walk, Impossible Pass & R2 Curler (6v6)',
        short: 'S5: Messi #10 DNA',
        brief: 'Calm walk scan → impossible no-look curve through 1.1m gap → shoulder-drop S-feint → left-foot top-90 R2 curler.',
      },
      s6_magic_half_turn: {
        title: 'The Magic Half-Turn: 1-Touch Escape (30s)',
        short: 'Magic Half-Turn · 30s',
        brief: '30.0s 5-beat Reels timeline: Hook → Flat Reception Steal → Golden Rewind & 130° Half-Turn → Frozen Statue + 2 Lanes → Top-Corner Goal & Save CTA.',
      },
      custom_import: {
        title: 'Imported MAYDAN Formation',
        short: 'Imported JSON',
        brief: 'Custom player coordinates imported one-way from MAYDAN HQ tactical board.',
      },
    },
    cameras: {
      auto: 'Auto-Director',
      fpv: 'FPV',
      xray: 'X-Ray 85°',
      broadcast: 'Side 35°',
      closeup: 'Close-Up YOU',
    },
    pitchFormats: {
      '5v5': '5v5 (36×20m)',
      '6v6': '6v6 (44×24m)',
      '7v7': '7v7 (50×30m)',
      '8v8': '8v8 (56×34m)',
      '11v11': '11v11 (100×64m)',
    },
    pitchThemes: {
      maydan_obsidian: 'MAYDAN Obsidian',
      dark_slate: 'Dark Slate',
    },
    controls: {
      play: 'Play',
      pause: 'Pause',
      freeze: 'Freeze',
      unfreeze: 'Resume',
      restart: 'Replay',
      speed: 'Speed',
      multiverse: 'Multiverse Split',
      decisionTimer: 'Decision Timer',
      visor: 'Gaze Visor',
      aspectReels: '9:16 Reels',
      aspectWide: '16:9 Coach',
      liteCapture: 'Lite Capture',
      audioOn: 'Audio SFX On',
      audioOff: 'Generate Audio',
      generateAudio: 'Generate Audio',
      audioActive: 'Audio SFX On',
      audioPopoverTitle: 'Procedural Sound Director',
      audioPopoverSub: 'Offline Web Audio SFX synced to passes, shots, bullet-time freeze, countdown & net ripple.',
      downloadAudioWav: 'Download Audio WAV',
      renderingWav: 'Rendering WAV...',
      uploadVoiceover: 'Upload AI Voiceover (MP3/WAV)',
      voiceoverReady: 'Voiceover synced (1.0× / SFX 0.45×)',
      removeVoiceover: 'Remove',
      voiceoverError: 'Could not decode audio file. Please use MP3 or WAV.',
      downloadVideo: 'Download Video',
      exportingVideo: 'Exporting',
      cancelExport: 'Cancel',
      exportUnsupported: 'Video recording is not supported in this browser.',
      hideUi: 'Hide UI',
      restoreUi: 'Restore UI',
      importJson: 'Import JSON',
      shareCode: 'Share Code',
      scriptBtn: 'Script',
      collapseDock: 'Minimize Controls',
      expandDock: 'Director Controls',
      tapPlayerHint: 'Orbit 360° or tap any player for FPV',
      scenarioLabel: 'Scenario',
      pitchLabel: 'Pitch',
      themeLabel: 'Pitch Theme',
      cameraLabel: 'Camera',
    },
    scriptEditor: {
      title: 'Scriptable Camera & Scene Director',
      subtitle: 'Write timestamped camera, freeze, overlay, and match commands (line syntax or JSON).',
      runScript: 'Run Script',
      resetDefault: 'Scenario Default',
      loadTemplate: 'Load Template',
      copy: 'Copy',
      paste: 'Paste',
      copied: 'Copied',
      validStatus: 'Syntax valid',
      errorStatus: 'Syntax issues found',
      commandsLabel: 'commands',
      linePrefix: 'Line',
      quickInsertLabel: 'Quick Insert:',
      activeBadge: 'Script Active',
      close: 'Close',
      templates: {
        s1_dribble_curl: 'S1: 1v2 Dribble & Magnus Curl',
        s2_shot_duel: 'S2: Shot Quality Duel (Save vs Goal)',
        s3_press_escape: 'S3: 6v6 High-Press Escape (Full FPV → Split)',
        s4_weak_side_7v7: 'S4: 7v7 Weak-Side Switch & Cutback',
        s5_messi_10_dna: 'S5: Messi #10 DNA (Walk → Impossible Pass → R2 Curler)',
        s6_magic_half_turn: '6: The Magic Half-Turn (30.0s Reels Timeline)',
        orbit_showcase: 'Template: Cinematic 360° Orbit + 0.25× Slow-Mo',
        reels_hook: 'Template: Viral Reels Press Hook + Center Save',
      },
      chips: {
        fpv: '+ FPV',
        freeze: '+ Freeze',
        xray: '+ X-Ray',
        orbit: '+ Orbit',
        slowmo: '+ Slow-Mo',
        split: '+ Split',
        shot: '+ Shot',
      },
    },
    hud3d: {
      you: 'YOU',
      blindSpot: 'BLIND SPOT',
      press: 'PRESS',
      whereDoYouPass: 'WHERE DO YOU PASS?',
      wrongClone: 'WRONG · INTERCEPTED',
      optimalClone: 'OPTIMAL · BLIND SPOT',
      save: 'GK PARRY SAVE',
      goal: 'CLINICAL GOAL',
      post: 'WOODWORK REBOUND',
      bulletTime: 'BULLET-TIME X-RAY',
      multiverse: 'MULTIVERSE SPLIT · 0.65×',
      fpvBadge: 'FPV EYE-LEVEL',
      redX: '✕',
      statue: '🧊 FROZEN',
      saveCtaLabel: 'SAVE',
      ctaSubtext: 'Save this video & send it to your teammate 👇',
    },
    phases: {
      s1_pass: 'Leading Give-and-Go Pass',
      s1_feint: '0.25s Shoulder Feint · Momentum Trap',
      s1_scurve: 'Bézier S-Curve Acceleration',
      s1_curl: 'Magnus Top-Corner Curl · Net Ripple',
      s2_poor: 'Attempt 1 · Central Shot (T_gk ≤ T_ball)',
      s2_save: 'Full-Stretch GK Parry Deflection',
      s2_setup: 'Attempt 2 · Setup Touch & Angle',
      s2_goal: 'Clinical Corner Finish (T_gk > T_ball)',
      s3_scan: 'FPV 55° Shoulder Check & Press',
      s3_freeze: 'Bullet-Time Freeze · X-Ray Crane Lift',
      s3_split: 'Multiverse Split · Mistake vs Blind Spot',
      s3_halfturn: 'FPV 125° Half-Turn & Killer Finish',
      s4_cue: '7v7 Strong-Side Overload Pressure Cue',
      s4_shift: 'Defensive Block Shift · Momentum Vectors',
      s4_switch: 'Weak-Side Blind-Spot Diagonal Switch',
      s4_cutback: 'Hard Cutback Brake & First-Time Finish',
      s5_walk: 'Calm Walk Scan (1.3 m/s) · Reading the 1.1m Gap',
      s5_xray: 'Bullet-Time X-Ray · Impossible Passing Corridor',
      s5_nolook: 'No-Look Curve Pass (35° Bait) & Low-CG Burst',
      s5_feint: '0.22s Shoulder-Drop S-Feint · Momentum Lock',
      s5_curler: 'Left-Foot Top-90 R2 Curler · Extreme Magnus Arc',
      s6_hook: 'The Hook · 0.9m Tight Pressure Trap',
      s6_mistake: "The Mistake · Don't Stop Back-to-Goal",
      s6_halfturn: 'The Solution · 130° Half-Turn & 1-Touch Escape',
      s6_statue: 'Defender Frozen · Pass & Shoot Lanes Wide Open',
      s6_result: 'The Result · Clinical Top-Corner Finish',
      s6_cta: 'Save & Share · @maydan.6v6',
      custom_idle: 'Imported Tactical Shape · Tap Player for FPV',
    },
    litePrompt: {
      message: 'Frame rate dropped below 35 FPS. Enable Lite Capture Mode (1024px shadows, 1.5× DPR) for smooth recording?',
      enable: 'Enable Lite Mode',
      dismiss: 'Keep Full',
    },
    shareModal: {
      title: 'Shareable Coach Code',
      subtitle: 'Export or import the exact 3D scenario, pitch theme, camera script, and timestamp.',
      exportTab: 'Export Code',
      importTab: 'Load Code',
      codeLabel: 'Compact Coach Code',
      linkLabel: 'Direct URL Link',
      copyCode: 'Copy Code',
      copyLink: 'Copy Link',
      copied: 'Copied',
      pastePlaceholder: 'Paste HS1-... code or full URL here',
      applyCode: 'Load Drill',
      invalidCode: 'Invalid HoloSim share code. Check and try again.',
      includesScriptHint: 'Includes active pitch theme and custom Script Director choreography.',
      close: 'Close',
    },
    importModal: {
      title: 'Import MAYDAN HQ Formation JSON',
      subtitle: 'One-way coordinate import from MAYDAN HQ board without coupling state stores.',
      pastePlaceholder: 'Paste exported MAYDAN JSON formation or { "pitchFormat": "7v7", "players": [...] }',
      loadFile: 'Choose JSON File',
      applyFormation: 'Load onto 3D Pitch',
      sampleFormation: 'Load Sample 7v7 JSON',
      invalidJson: 'Could not extract valid player coordinates from JSON.',
      importedCount: 'Imported players:',
      close: 'Close',
    },
  },
  ar: {
    appTitle: 'HoloSim 3D',
    appSubtitle: 'محرك المحاكاة التكتيكية الهولوغرافية ثلاثية الأبعاد',
    langToggle: 'عربي | EN',
    scenarios: {
      s1_dribble_curl: {
        title: '١. مراوغة 1 ضد 2 وخذ وهات وتسديدة R2 في الزاوية 90',
        short: '١: مراوغة و R2',
        brief: 'تمريرة استباقية ← عكسية ← تمويه كتف 0.25ث ← منحنى S ← تسديدة ماغنوس 26 م/ث وهز الشباك.',
      },
      s2_shot_duel: {
        title: '٢. اختبار جودة التسديد (تصدي ضد هدف)',
        short: '٢: تصدي ضد هدف',
        brief: 'تسديدة متسرعة بالمنتصف يتصدى لها الحارس بإبعاد خارجي مقابل لمسة تهيئة وإنهاء قاتل بالزاوية.',
      },
      s3_press_escape: {
        title: '٣. كسر الضغط العالي 6 ضد 6 (رؤية اللاعب)',
        short: '٣: كسر الضغط 6v6',
        brief: 'مسح كتف 55° وعد تنازلي ← تجميد بوليت تايم ← انقسام الأشباح ← نصف التفاف وإنهاء.',
      },
      s4_weak_side_7v7: {
        title: '٤. النقطة العمياء بالجانب الضعيف 7 ضد 7 (3-2-1)',
        short: '٤: 7v7 جانب ضعيف',
        brief: 'سحب الكتلة الدفاعية للجانب القوي ← تحويل قطري للنقطة العمياء ← كبح وعكسية للإنهاء.',
      },
      s5_messi_10_dna: {
        title: '5. أسطورة رقم 10: المشي، التمريرة المستحيلة والآرتو (6v6)',
        short: '٥: أسطورة رقم 10',
        brief: 'مشي هادئ ومسح ← تمريرة مقوسة بدون نظر عبر ثغرة 1.1م ← تمويه كتف ← آرتو باليسرى بالزاوية 90.',
      },
      s6_magic_half_turn: {
        title: 'اللمسة السحرية: الاستلام بنصف دوران (30 ثانية)',
        short: 'اللمسة السحرية · 30ث',
        brief: 'ريلز 30 ثانية بـ 5 مراحل: الخطاف ← خطأ الوقوف بالظهر ← إعادة ذهبية ونصف دوران 130° ← تجميد المدافع وممرين ← هدف بالزاوية وبطاقة حفظ.',
      },
      custom_import: {
        title: 'تشكيلة MAYDAN المستوردة',
        short: 'تشكيلة JSON',
        brief: 'إحداثيات لاعبين مستوردة باتجاه واحد من لوحة MAYDAN HQ التكتيكية.',
      },
    },
    cameras: {
      auto: 'المخرج الآلي',
      fpv: 'رؤية اللاعب FPV',
      xray: 'أشعة علوية 85°',
      broadcast: 'جانبي 35°',
      closeup: 'قريب على أنت',
    },
    pitchFormats: {
      '5v5': '5v5 (36×20م)',
      '6v6': '6v6 (44×24م)',
      '7v7': '7v7 (50×30م)',
      '8v8': '8v8 (56×34م)',
      '11v11': '11v11 (100×64م)',
    },
    pitchThemes: {
      maydan_obsidian: 'ملعب MAYDAN الداكن',
      dark_slate: 'استوديو داكن',
    },
    controls: {
      play: 'تشغيل',
      pause: 'إيقاف',
      freeze: 'تجميد',
      unfreeze: 'استئناف',
      restart: 'إعادة',
      speed: 'السرعة',
      multiverse: 'انقسام الأشباح',
      decisionTimer: 'عداد القرار',
      visor: 'مؤشر النظرة',
      aspectReels: '9:16 ريلز',
      aspectWide: '16:9 تدريبي',
      liteCapture: 'وضع التسجيل الخفيف',
      audioOn: 'الصوت التكتيكي مفعّل',
      audioOff: 'توليد صوت',
      generateAudio: 'توليد صوت',
      audioActive: 'الصوت مفعّل',
      audioPopoverTitle: 'مخرج الصوت التكتيكي التلقائي',
      audioPopoverSub: 'مؤثرات Web Audio فورية للتمريرات والتسديد وتجميد بوليت تايم والعد التنازلي وهز الشباك.',
      downloadAudioWav: 'تحميل الصوت WAV',
      renderingWav: 'جاري توليد WAV...',
      uploadVoiceover: 'رفع ملف صوتي (AI Voiceover MP3/WAV)',
      voiceoverReady: 'التعليق الصوتي جاهز (صوت 1.0× / مؤثرات 0.45×)',
      removeVoiceover: 'حذف',
      voiceoverError: 'تعذر قراءة الملف الصوتي. استخدم ملف MP3 أو WAV.',
      downloadVideo: 'تحميل فيديو',
      exportingVideo: 'جاري التصدير',
      cancelExport: 'إلغاء',
      exportUnsupported: 'تسجيل الفيديو المباشر غير مدعوم في هذا المتصفح.',
      hideUi: 'وضع التصوير النظيف',
      restoreUi: 'إظهار التحكم',
      importJson: 'استيراد JSON',
      shareCode: 'كود المشاركة',
      scriptBtn: 'سكربت الكاميرا',
      collapseDock: 'تصغير الشريط',
      expandDock: 'أدوات المخرج',
      tapPlayerHint: 'حرّك 360° أو اضغط على أي لاعب لدخول FPV',
      scenarioLabel: 'السيناريو',
      pitchLabel: 'الملعب',
      themeLabel: 'ثيم الملعب',
      cameraLabel: 'الكاميرا',
    },
    scriptEditor: {
      title: 'مخرج السكربت والكاميرا التفاعلي',
      subtitle: 'اكتب أو الصق أوامر الكاميرا والتجميد والتكتيك والتسديد بتوقيت زمني (أو بصيغة JSON).',
      runScript: 'تشغيل السكربت',
      resetDefault: 'السكربت الافتراضي',
      loadTemplate: 'قالب جاهز',
      copy: 'نسخ',
      paste: 'لصق',
      copied: 'تم النسخ',
      validStatus: 'الصيغة سليمة',
      errorStatus: 'توجد أخطاء في السكربت',
      commandsLabel: 'أوامر',
      linePrefix: 'سطر',
      quickInsertLabel: 'إدراج سريع:',
      activeBadge: 'السكربت مفعّل',
      close: 'إغلاق',
      templates: {
        s1_dribble_curl: '١: مراوغة 1 ضد 2 وتسديدة R2',
        s2_shot_duel: '٢: اختبار التسديد (تصدي ضد هدف)',
        s3_press_escape: '٣: كسر الضغط 6v6 (FPV ← تجميد ← أشباح)',
        s4_weak_side_7v7: '٤: تحويل الجانب الضعيف 7v7 وعكسية',
        s5_messi_10_dna: '٥: أسطورة رقم 10 (المشي ← التمريرة المستحيلة ← الآرتو)',
        s6_magic_half_turn: '٦: اللمسة السحرية (نصف الدوران · 30 ثانية)',
        orbit_showcase: 'قالب: دوران سينمائي 360° + بطيء 0.25×',
        reels_hook: 'قالب: هوك ريلز + تصدي الحارس بالمنتصف',
      },
      chips: {
        fpv: '+ FPV',
        freeze: '+ تجميد',
        xray: '+ X-Ray',
        orbit: '+ دوران',
        slowmo: '+ بطيء',
        split: '+ أشباح',
        shot: '+ تسديدة',
      },
    },
    hud3d: {
      you: 'أنت',
      blindSpot: 'نقطة عمياء',
      press: 'ضغط',
      whereDoYouPass: 'أين تمرر؟',
      wrongClone: 'خطأ · تم الاعتراض',
      optimalClone: 'الحل الأمثل · نقطة عمياء',
      save: 'تصدي وإبعاد الحارس',
      goal: 'هدف مثالي في الشباك',
      post: 'ارتداد من القائم',
      bulletTime: 'تجميد بوليت تايم · أشعة X-Ray',
      multiverse: 'انقسام الأشباح · 0.65×',
      fpvBadge: 'منظور اللاعب FPV',
      redX: '✕',
      statue: '🧊 تمثال',
      saveCtaLabel: 'حفظ',
      ctaSubtext: 'احفظ الفيديو وابعته لصاحبك 👇',
    },
    phases: {
      s1_pass: 'تمريرة استباقية خذ وهات',
      s1_feint: 'تمويه كتف 0.25ث · فخ الزخم الدفاعي',
      s1_scurve: 'انطلاقة منحنى S وتجاوز المدافع الثاني',
      s1_curl: 'تسديدة ماغنوس المقوسة وهز الشباك',
      s2_poor: 'المحاولة ١ · تسديدة منتصف متسرعة',
      s2_save: 'ارتماء الحارس وإبعاد الكرة للخارج',
      s2_setup: 'المحاولة ٢ · لمسة تهيئة وفتح الزاوية',
      s2_goal: 'إنهاء قاتل بالزاوية وهز الشباك',
      s3_scan: 'مسح كتف 55° تحت الضغط العالي',
      s3_freeze: 'تجميد بوليت تايم · صعود أشعة X-Ray',
      s3_split: 'انقسام الأشباح · الخطأ مقابل النقطة العمياء',
      s3_halfturn: 'نصف التفاف 125° وتمريرة حاسمة وهدف',
      s4_cue: 'إشارة ضغط الجانب القوي 7 ضد 7',
      s4_shift: 'انزياح الكتلة الدفاعية ومتجهات الزخم',
      s4_switch: 'تحويل قطري للنقطة العمياء بالجانب الضعيف',
      s4_cutback: 'كبح حاد وعكسية للإنهاء من لمسة واحدة',
      s5_walk: 'المشي الهادئ (1.3 م/ث) · قراءة الثغرة المستحيلة',
      s5_xray: 'تجميد بوليت تايم · كشف ممر التمريرة المستحيلة',
      s5_nolook: 'تمريرة بدون نظر (خداع 35°) وانطلاقة منخفضة',
      s5_feint: 'تمويه كتف 0.22ث · قفل زخم المدافع #4',
      s5_curler: 'آرتو بالقدم اليسرى في الزاوية 90 · انحناء ماغنوس',
      s6_hook: 'الخطاف · ضغط خلفي خانق (0.9م)',
      s6_mistake: 'المشكلة · لا توقف بظهرك للخصم ❌',
      s6_halfturn: 'الحل · نصف لفة 130° واستلام بالمساحة الفاضية ⚡',
      s6_statue: 'المدافع صار تمثال... وممران مفتوحان للتمرير والتسديد!',
      s6_result: 'النتيجة · انطلاقة وإنهاء مقوس بالزاوية 👑',
      s6_cta: 'احفظ الفيديو وابعته لصاحبك 👇',
      custom_idle: 'تشكيلة مستوردة · اضغط أي لاعب لدخول FPV',
    },
    litePrompt: {
      message: 'انخفضت الإطارات عن 35 FPS. هل تفعّل وضع التسجيل الخفيف (ظلال 1024px) لضمان سلاسة التصوير؟',
      enable: 'تفعيل الوضع الخفيف',
      dismiss: 'إبقاء الجودة الكاملة',
    },
    shareModal: {
      title: 'كود مشاركة التمرين للمدربين',
      subtitle: 'انسخ الكود أو الرابط لفتح نفس المشهد وثيم الملعب وسكربت الكاميرا على أي جهاز آخر.',
      exportTab: 'تصدير الكود',
      importTab: 'استيراد كود',
      codeLabel: 'كود المدرب المختصر',
      linkLabel: 'رابط مباشر للتمرين',
      copyCode: 'نسخ الكود',
      copyLink: 'نسخ الرابط',
      copied: 'تم النسخ',
      pastePlaceholder: 'الصق كود HS1-... أو الرابط المباشر هنا',
      applyCode: 'فتح التمرين',
      invalidCode: 'كود HoloSim غير صالح. تأكد من النسخ وحاول مجدداً.',
      includesScriptHint: 'يتضمن ثيم الملعب النشط وسكربت الكاميرا والتكتيك المخصص.',
      close: 'إغلاق',
    },
    importModal: {
      title: 'استيراد تشكيلة JSON من MAYDAN HQ',
      subtitle: 'استيراد أحادي الاتجاه لإحداثيات اللاعبين دون ربط مخازن الحالة.',
      pastePlaceholder: 'الصق ملف JSON المصدّر من MAYDAN أو {"pitchFormat":"7v7","players":[...]}',
      loadFile: 'اختيار ملف JSON',
      applyFormation: 'تطبيق على ملعب 3D',
      sampleFormation: 'تحميل نموذج 7v7 جاهز',
      invalidJson: 'تعذّر قراءة إحداثيات لاعبين صالحة من ملف JSON.',
      importedCount: 'عدد اللاعبين المستوردين:',
      close: 'إغلاق',
    },
  },
};

export function getHoloDict(lang: HoloLang): HoloSimDictionary {
  return HOLOSIM_I18N[lang];
}
