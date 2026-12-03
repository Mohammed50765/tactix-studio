import { DEFAULT_BRAND } from '../schema/defaults';
import { type ReelProject, ReelProjectSchema } from '../schema/projectSchema';

export interface JsonImportResult {
  success: true;
  projects: ReelProject[];
}

export interface JsonImportError {
  success: false;
  code: 'JSON/PARSE_ERROR' | 'JSON/SCHEMA_ERROR';
  message: string;
  details: string[];
}

/**
 * Parses and strictly validates either a single ReelProject JSON object or an array of ReelProjects.
 * Returns diagnostic [JSON/PARSE_ERROR] or [JSON/SCHEMA_ERROR] with exact field paths on failure.
 */
export function importProjectsFromJson(rawJson: string): JsonImportResult | JsonImportError {
  const trimmed = rawJson.trim();
  if (!trimmed) {
    return {
      success: false,
      code: 'JSON/PARSE_ERROR',
      message: 'حقل JSON فارغ [JSON/PARSE_ERROR]',
      details: ['أدخل كود JSON صالح لحلقة واحدة أو مصفوفة حلقات.'],
    };
  }

  let parsed: unknown;
  try {
    // Strip optional markdown code fences if user pasted directly from an AI response
    const stripped = trimmed
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
    parsed = JSON.parse(stripped);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Syntax error';
    return {
      success: false,
      code: 'JSON/PARSE_ERROR',
      message: `صيغة JSON غير صالحة [JSON/PARSE_ERROR]`,
      details: [msg],
    };
  }

  const rawList: unknown[] = Array.isArray(parsed) ? parsed : [parsed];
  if (rawList.length === 0) {
    return {
      success: false,
      code: 'JSON/SCHEMA_ERROR',
      message: 'المصفوفة لا تحتوي على أي حلقة [JSON/SCHEMA_ERROR]',
      details: ['أضف مشروعاً واحداً على الأقل.'],
    };
  }

  const validated: ReelProject[] = [];
  const errors: string[] = [];

  for (let i = 0; i < rawList.length; i++) {
    const item = rawList[i];
    const enriched =
      item && typeof item === 'object'
        ? {
            id: `import-${Date.now()}-${i}`,
            updatedAt: Date.now(),
            themeId: 'volt',
            loopSeamless: false,
            brand: { ...DEFAULT_BRAND },
            ...(item as Record<string, unknown>),
          }
        : item;

    const result = ReelProjectSchema.safeParse(enriched);
    if (result.success) {
      validated.push(result.data);
    } else {
      for (const issue of result.error.issues) {
        const prefix = rawList.length > 1 ? `[#${i + 1}] ` : '';
        const path = issue.path.length > 0 ? issue.path.join('.') : 'root';
        errors.push(`${prefix}${path}: ${issue.message}`);
      }
    }
  }

  if (errors.length > 0) {
    return {
      success: false,
      code: 'JSON/SCHEMA_ERROR',
      message: `فشل التحقق من مخطط الحلقة (${errors.length} أخطاء) [JSON/SCHEMA_ERROR]`,
      details: errors.slice(0, 8),
    };
  }

  return {
    success: true,
    projects: validated,
  };
}

/**
 * Generates a strict copyable AI prompt so users can ask any AI for ANY new football topic
 * and paste the resulting JSON directly into TACTIX Studio.
 */
export function buildAiReelFactoryPrompt(topicHint = 'أي موضوع تكتيكي تختاره'): string {
  return `أنت مخرج ومحلل تكتيكي لـ TACTIX Studio (ريلز إنستغرام عمودية 1080x1920).
اكتب حلقة تكتيكية عربية جاهزة بصيغة JSON فقط (بدون أي نص خارج JSON) حول موضوع: "${topicHint}".

التزم بالمخطط الصارم التالي (ReelProject):
{
  "id": "reel-unique-id",
  "name": "عنوان الحلقة الجذاب",
  "updatedAt": 1764700000000,
  "format": "6v6" | "7v7" | "5v5" | "11v11" | "freeze_frame",
  "themeId": "volt" | "obsidian_gold" | "euro_cyan" | "red_alert",
  "loopSeamless": true,
  "brand": {
    "brandNameAr": "خُطّة",
    "brandNameEn": "TACTIX",
    "igHandle": "@tactix.football",
    "promoCtaText": "احفظ الريل وشاركه مع فريقك",
    "showPromoOutro": true
  },
  "scenes": [
    {
      "id": "s1",
      "badge": "",
      "title": "عنوان قصير جداً",
      "subtitle": "سطر توضيحي مختصر",
      "narrationText": "نص تعليق وثائقي عربي عميق بإيقاع ريلز مع فواصل درامية (... و —).",
      "kind": "intro_3d" | "tactical" | "wrong_vs_right" | "pause_guess" | "vs_compare" | "checklist" | "outro",
      "durationMs": 4200,
      "paddingMs": 350,
      "players": [
        { "id": "h1", "number": 10, "team": "home", "x": 0.5, "y": 0.45, "role": "CAM", "highlight": true }
      ],
      "events": [
        { "id": "e1", "type": "pass", "startRatio": 0.2, "endRatio": 0.6, "from": { "x": 0.5, "y": 0.45 }, "to": { "x": 0.78, "y": 0.22 }, "curveOffset": 0.14 },
        { "id": "e2", "type": "vision_cone", "startRatio": 0.15, "endRatio": 0.75, "origin": { "x": 0.5, "y": 0.45 }, "angleDeg": -65, "spreadDeg": 55, "length": 0.34 },
        { "id": "e3", "type": "callout", "startRatio": 0.4, "endRatio": 0.9, "x": 0.5, "y": 0.45, "text": "بين الخطوط", "tone": "accent" }
      ]
    }
  ]
}

قواعد إلزامية:
1. جميع الإحداثيات x و y و startRatio و endRatio يجب أن تكون أرقاماً بين 0 و 1 فقط (endRatio >= startRatio).
2. ابدأ بمشهد kind: "intro_3d" وانتهِ بمشهد kind: "outro" مع سؤال يحفز التعليقات.
3. يمكنك إرجاع كائن JSON واحد لحلقة واحدة، أو مصفوفة [ {...}, {...} ] لإنتاج دفعة حلقات كاملة (Batch).`;
}
