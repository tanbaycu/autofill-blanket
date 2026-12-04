import { buildAIFillPrompt, type BuildPromptOptions } from './promptBuilder.js';
import type {
  AIConnectionTestResult,
  AIFillPlanResponse,
  AIFillSuggestionItem,
  AIPageContextSnapshot,
  AISettings,
} from './types.js';

export type FetchLike = typeof fetch;

const DEFAULT_GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta';
const DEFAULT_OPENAI_BASE_URL = 'https://api.openai.com/v1';

export function resolveProviderBaseUrl(settings: AISettings): string {
  const trimmed = settings.baseUrl.trim().replace(/\/+$/, '');
  if (trimmed) return trimmed;
  return settings.provider === 'gemini' ? DEFAULT_GEMINI_BASE_URL : DEFAULT_OPENAI_BASE_URL;
}

export function isLocalEndpoint(baseUrl: string): boolean {
  return /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?(?:\/|$)/i.test(baseUrl.trim());
}

function extractBase64FromDataUrl(dataUrl: string): { mimeType: string; data: string } | null {
  const match = /^data:([^;]+);base64,(.+)$/s.exec(dataUrl.trim());
  if (!match) return null;
  return { mimeType: match[1], data: match[2] };
}

function stripJsonCodeFence(rawText: string): string {
  const trimmed = rawText.trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  if (fenced) return fenced[1].trim();

  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return trimmed;
}

/**
 * Giải mã và kiểm định nghiêm ngặt JSON phản hồi từ AI:
 * - Chấp nhận JSON thuần hoặc bọc trong ```json ... ```.
 * - Chỉ giữ lại các `fieldId` thực sự tồn tại trong snapshot gửi đi (chống hallucination).
 * - Tự cắt theo `maxLength` nếu trường có giới hạn độ dài cứng.
 */
export function parseAIResponseJson(
  rawText: string,
  snapshot: AIPageContextSnapshot,
): { pageSummary?: string; suggestions: AIFillSuggestionItem[] } {
  const cleaned = stripJsonCodeFence(rawText);
  const parsed = JSON.parse(cleaned) as {
    pageSummary?: unknown;
    fields?: unknown;
  };

  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.fields)) {
    throw new Error('Phản hồi AI không đúng định dạng JSON chứa danh sách trường.');
  }

  const fieldById = new Map(snapshot.fields.map((f) => [f.fieldId, f]));
  const seen = new Set<string>();
  const suggestions: AIFillSuggestionItem[] = [];

  for (const item of parsed.fields) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const fieldId = typeof rec.fieldId === 'string' ? rec.fieldId.trim() : '';
    if (!fieldId || seen.has(fieldId)) continue;

    const meta = fieldById.get(fieldId);
    if (!meta) continue;

    const rawVal =
      typeof rec.value === 'string'
        ? rec.value
        : typeof rec.value === 'number'
          ? String(rec.value)
          : '';
    let value = rawVal.trim();
    if (!value) continue;

    if (meta.maxLength > 0 && value.length > meta.maxLength) {
      value = value.slice(0, meta.maxLength);
    }

    const detectedPurpose =
      typeof rec.detectedPurpose === 'string' && rec.detectedPurpose.trim()
        ? rec.detectedPurpose.trim()
        : meta.label || meta.heuristicKind;
    const confNum = Number(rec.confidence);
    const confidence = Number.isFinite(confNum) ? Math.min(1, Math.max(0, confNum)) : 0.85;

    seen.add(fieldId);
    suggestions.push({
      fieldId,
      value,
      detectedPurpose,
      confidence,
    });
  }

  return {
    pageSummary:
      typeof parsed.pageSummary === 'string' && parsed.pageSummary.trim()
        ? parsed.pageSummary.trim()
        : undefined,
    suggestions,
  };
}

async function callGeminiApi(
  settings: AISettings,
  systemInstruction: string,
  userPrompt: string,
  screenshotDataUrl: string | null,
  fetchFn: FetchLike,
): Promise<string> {
  const baseUrl = resolveProviderBaseUrl(settings);
  const model = settings.model.trim() || 'gemini-3-flash-preview';
  const endpoint = `${baseUrl}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(settings.apiKey.trim())}`;

  const parts: Array<Record<string, unknown>> = [];
  if (screenshotDataUrl) {
    const decoded = extractBase64FromDataUrl(screenshotDataUrl);
    if (decoded) {
      parts.push({
        inline_data: {
          mime_type: decoded.mimeType,
          data: decoded.data,
        },
      });
    }
  }
  parts.push({ text: userPrompt });

  const response = await fetchFn(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      system_instruction: {
        parts: [{ text: systemInstruction }],
      },
      contents: [{ role: 'user', parts }],
      generationConfig: {
        temperature: 0.35,
        responseMimeType: 'application/json',
      },
    }),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new Error(`Gemini API lỗi HTTP ${response.status}: ${errText.slice(0, 180) || response.statusText}`);
  }

  const data = (await response.json()) as {
    candidates?: Array<{
      content?: {
        parts?: Array<{ text?: string }>;
      };
    }>;
  };
  const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('').trim();
  if (!text) {
    throw new Error('Gemini API không trả về nội dung văn bản.');
  }
  return text;
}

async function callOpenAICompatibleApi(
  settings: AISettings,
  systemInstruction: string,
  userPrompt: string,
  screenshotDataUrl: string | null,
  fetchFn: FetchLike,
): Promise<string> {
  const baseUrl = resolveProviderBaseUrl(settings);
  const model = settings.model.trim() || 'gpt-5-mini';
  const endpoint = `${baseUrl}/chat/completions`;

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (settings.apiKey.trim()) {
    headers.Authorization = `Bearer ${settings.apiKey.trim()}`;
  }

  const userContent: unknown = screenshotDataUrl
    ? [
        { type: 'text', text: userPrompt },
        { type: 'image_url', image_url: { url: screenshotDataUrl, detail: 'low' } },
      ]
    : userPrompt;

  const body: Record<string, unknown> = {
    model,
    temperature: 0.35,
    messages: [
      { role: 'system', content: systemInstruction },
      { role: 'user', content: userContent },
    ],
  };

  if (!isLocalEndpoint(baseUrl)) {
    body.response_format = { type: 'json_object' };
  }

  const response = await fetchFn(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new Error(`OpenAI API lỗi HTTP ${response.status}: ${errText.slice(0, 180) || response.statusText}`);
  }

  const data = (await response.json()) as {
    choices?: Array<{
      message?: {
        content?: string | Array<{ text?: string }>;
      };
    }>;
  };

  const content = data.choices?.[0]?.message?.content;
  const text =
    typeof content === 'string'
      ? content.trim()
      : Array.isArray(content)
        ? content.map((c) => c.text ?? '').join('').trim()
        : '';

  if (!text) {
    throw new Error('Mô hình AI không trả về nội dung phản hồi.');
  }
  return text;
}

/**
 * Gửi yêu cầu phân tích ngữ cảnh + ảnh chụp giao diện (Vision) tới mô hình AI đã cấu hình
 * và trả về kế hoạch điền đã được kiểm định chặt chẽ.
 */
export async function requestAIFillPlan(
  settings: AISettings,
  snapshot: AIPageContextSnapshot,
  promptOptions: Omit<BuildPromptOptions, 'useVision'>,
  screenshotDataUrl?: string | null,
  fetchFn: FetchLike = fetch,
): Promise<AIFillPlanResponse> {
  const startedAt = Date.now();
  const baseUrl = resolveProviderBaseUrl(settings);
  const model =
    settings.model.trim() || (settings.provider === 'gemini' ? 'gemini-3-flash-preview' : 'gpt-5-mini');

  if (!settings.enabled) {
    return {
      ok: false,
      suggestions: [],
      usedVision: false,
      provider: settings.provider,
      model,
      latencyMs: 0,
      error: 'AI Vision đang tắt. Hãy bật trong tab AI Vision của Studio.',
    };
  }

  if (!settings.apiKey.trim() && !isLocalEndpoint(baseUrl)) {
    return {
      ok: false,
      suggestions: [],
      usedVision: false,
      provider: settings.provider,
      model,
      latencyMs: 0,
      error: 'Chưa nhập API Key AI. Mở tab AI Vision trong Studio để cấu hình (hoặc dùng Ollama cục bộ).',
    };
  }

  if (snapshot.fields.length === 0) {
    return {
      ok: false,
      suggestions: [],
      usedVision: false,
      provider: settings.provider,
      model,
      latencyMs: 0,
      error: 'Không có trường hợp lệ nào cần AI điền trên biểu mẫu này.',
    };
  }

  const effectiveScreenshot = settings.captureScreenshot && screenshotDataUrl ? screenshotDataUrl : null;
  const built = buildAIFillPrompt(snapshot, {
    ...promptOptions,
    useVision: Boolean(effectiveScreenshot),
  });

  try {
    const rawText =
      settings.provider === 'gemini'
        ? await callGeminiApi(settings, built.systemInstruction, built.userPrompt, effectiveScreenshot, fetchFn)
        : await callOpenAICompatibleApi(
            settings,
            built.systemInstruction,
            built.userPrompt,
            effectiveScreenshot,
            fetchFn,
          );

    const parsed = parseAIResponseJson(rawText, snapshot);
    return {
      ok: true,
      pageSummary: parsed.pageSummary,
      suggestions: parsed.suggestions,
      usedVision: Boolean(effectiveScreenshot),
      provider: settings.provider,
      model,
      latencyMs: Date.now() - startedAt,
    };
  } catch (err) {
    return {
      ok: false,
      suggestions: [],
      usedVision: Boolean(effectiveScreenshot),
      provider: settings.provider,
      model,
      latencyMs: Date.now() - startedAt,
      error: err instanceof Error ? err.message : 'Không thể kết nối tới dịch vụ AI.',
    };
  }
}

/**
 * Kiểm tra kết nối nhanh với nhà cung cấp AI (dùng cho nút "Kiểm tra kết nối AI" trong Studio).
 */
export async function testAIConnection(
  settings: AISettings,
  fetchFn: FetchLike = fetch,
): Promise<AIConnectionTestResult> {
  const startedAt = Date.now();
  const baseUrl = resolveProviderBaseUrl(settings);
  const model =
    settings.model.trim() || (settings.provider === 'gemini' ? 'gemini-3-flash-preview' : 'gpt-5-mini');

  if (!settings.apiKey.trim() && !isLocalEndpoint(baseUrl)) {
    return {
      ok: false,
      provider: settings.provider,
      model,
      latencyMs: 0,
      message: 'Vui lòng nhập API Key (hoặc đặt Base URL về http://localhost:11434/v1 nếu dùng Ollama).',
    };
  }

  const testSys = 'Return JSON {"status":"ok"} only.';
  const testUser = 'Reply with {"status":"ok"}.';

  try {
    const raw =
      settings.provider === 'gemini'
        ? await callGeminiApi(settings, testSys, testUser, null, fetchFn)
        : await callOpenAICompatibleApi(settings, testSys, testUser, null, fetchFn);
    const ms = Date.now() - startedAt;
    return {
      ok: raw.length > 0,
      provider: settings.provider,
      model,
      latencyMs: ms,
      message: `Kết nối thành công tới ${model} (${ms}ms).`,
    };
  } catch (err) {
    return {
      ok: false,
      provider: settings.provider,
      model,
      latencyMs: Date.now() - startedAt,
      message: err instanceof Error ? err.message : 'Kết nối thất bại.',
    };
  }
}
