import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildAIFillPrompt,
  isLocalEndpoint,
  parseAIResponseJson,
  requestAIFillPlan,
  sanitizeProfileForAI,
  type AIPageContextSnapshot,
  type AISettings,
  type FetchLike,
} from '../src/ai/index.js';
import { DEFAULT_STATE } from '../src/shared/constants.js';
import { normalizeState } from '../src/shared/storage.js';

function makeSampleSnapshot(): AIPageContextSnapshot {
  return {
    url: 'https://career.example.vn/apply',
    hostname: 'career.example.vn',
    pageTitle: 'Ứng tuyển Senior Frontend Engineer',
    pageLanguage: 'vi',
    formHeading: 'Hồ sơ ứng tuyển trực tuyến',
    formSummaryText: 'Ứng tuyển Senior Frontend Engineer · React & TypeScript',
    viewport: { width: 1440, height: 900 },
    fields: [
      {
        index: 0,
        fieldId: 'f0',
        tagName: 'input',
        type: 'text',
        name: 'fullname',
        label: 'Họ và tên',
        placeholder: '',
        ariaLabel: '',
        helperText: '',
        nearbyHeading: 'Hồ sơ ứng tuyển trực tuyến',
        heuristicKind: 'fullName',
        required: true,
        maxLength: -1,
        pattern: '',
        currentValuePreview: '',
        rect: { x: 120, y: 210, w: 320, h: 40 },
      },
      {
        index: 1,
        fieldId: 'f1',
        tagName: 'input',
        type: 'text',
        name: 'expected_salary',
        label: 'Mức lương mong muốn',
        placeholder: 'Ví dụ: 35 - 45 triệu VND',
        ariaLabel: '',
        helperText: '',
        nearbyHeading: 'Hồ sơ ứng tuyển trực tuyến',
        heuristicKind: 'unknown',
        required: false,
        maxLength: 20,
        pattern: '',
        currentValuePreview: '',
        rect: { x: 120, y: 270, w: 320, h: 40 },
      },
    ],
  };
}

test('sanitizeProfileForAI loại bỏ tuyệt đối mật khẩu, CCCD và các trường tùy chỉnh nhạy cảm', () => {
  const profileWithSecret = {
    ...DEFAULT_STATE.profiles[0],
    customFields: [
      ...DEFAULT_STATE.profiles[0].customFields,
      { id: 'cf-secret', label: 'API Key nội bộ', keywords: ['api key', 'secret'], value: 'sk-super-secret-123' },
      { id: 'cf-pin', label: 'Mã PIN thẻ', keywords: ['pin'], value: '998877' },
    ],
  };

  const sanitized = sanitizeProfileForAI(profileWithSecret);
  assert.equal(sanitized.fields.fullName, 'Nguyễn Minh Khôi');
  assert.equal(sanitized.fields.email, 'taubaycu@gmail.com');
  assert.equal('password' in sanitized.fields, false);
  assert.equal('identityId' in sanitized.fields, false);
  assert.equal(
    sanitized.customFields.some((c) => c.value.includes('sk-super-secret') || c.value === '998877'),
    false,
  );
  assert.equal(
    sanitized.customFields.some((c) => c.value === 'SE180429'),
    true,
  );
});

test('buildAIFillPrompt đính kèm tọa độ rect, chỉ dẫn Vision và không rò rỉ mật khẩu/CCCD vào chuỗi prompt', () => {
  const snapshot = makeSampleSnapshot();
  const profile = DEFAULT_STATE.profiles[0];

  const built = buildAIFillPrompt(snapshot, {
    profile,
    includeProfileContext: true,
    locale: 'vi',
    customInstruction: 'Trả lời ngắn gọn chuyên nghiệp',
    useVision: true,
    enablePaymentSandbox: false,
  });

  assert.match(built.userPrompt, /screenshot/i);
  assert.match(built.userPrompt, /Mức lương mong muốn/);
  assert.match(built.userPrompt, /Trả lời ngắn gọn chuyên nghiệp/);
  assert.match(built.userPrompt, /"rect"/);
  assert.equal(built.userPrompt.includes(profile.fields.password ?? ''), false);
  assert.equal(built.userPrompt.includes(profile.fields.identityId ?? ''), false);
});

test('parseAIResponseJson bóc tách khối ```json```, lọc bỏ fieldId bịa đặt và cắt theo maxLength', () => {
  const snapshot = makeSampleSnapshot();
  const rawModelOutput = [
    '```json',
    JSON.stringify({
      pageSummary: 'Biểu mẫu ứng tuyển Senior Frontend',
      fields: [
        { fieldId: 'f0', value: 'Nguyễn Minh Khôi', detectedPurpose: 'Họ và tên', confidence: 0.99 },
        {
          fieldId: 'f1',
          value: '40 - 50 triệu VND Gross mỗi tháng (thương lượng)',
          detectedPurpose: 'Mức lương mong muốn',
          confidence: 0.91,
        },
        { fieldId: 'f999', value: 'Hallucinated', detectedPurpose: 'Không tồn tại', confidence: 0.5 },
      ],
    }),
    '```',
  ].join('\n');

  const parsed = parseAIResponseJson(rawModelOutput, snapshot);
  assert.equal(parsed.pageSummary, 'Biểu mẫu ứng tuyển Senior Frontend');
  assert.equal(parsed.suggestions.length, 2);
  assert.equal(parsed.suggestions[0].fieldId, 'f0');
  assert.equal(parsed.suggestions[1].fieldId, 'f1');
  // maxLength của f1 là 20 -> phải được cắt an toàn đúng 20 ký tự
  assert.equal(parsed.suggestions[1].value.length, 20);
});

test('requestAIFillPlan gửi đúng payload Vision inline_data cho Google Gemini API', async () => {
  const snapshot = makeSampleSnapshot();
  let capturedUrl = '';
  let capturedBody: Record<string, unknown> = {};

  const mockFetch: FetchLike = (async (input, init) => {
    capturedUrl = String(input);
    capturedBody = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
    return new Response(
      JSON.stringify({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    pageSummary: 'Trang tuyển dụng Frontend',
                    fields: [
                      { fieldId: 'f0', value: 'Nguyễn Minh Khôi', detectedPurpose: 'Họ tên', confidence: 0.98 },
                      { fieldId: 'f1', value: '38 - 45 triệu VND', detectedPurpose: 'Lương', confidence: 0.92 },
                    ],
                  }),
                },
              ],
            },
          },
        ],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  }) as FetchLike;

  const aiSettings: AISettings = {
    enabled: true,
    provider: 'gemini',
    apiKey: 'demo-gemini-key',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    model: 'gemini-3-flash-preview',
    captureScreenshot: true,
    includeProfileContext: true,
    customInstruction: '',
  };

  const res = await requestAIFillPlan(
    aiSettings,
    snapshot,
    {
      profile: DEFAULT_STATE.profiles[0],
      includeProfileContext: true,
      locale: 'vi',
    },
    'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
    mockFetch,
  );

  assert.equal(res.ok, true);
  assert.equal(res.usedVision, true);
  assert.equal(res.suggestions.length, 2);
  assert.match(capturedUrl, /gemini-3-flash-preview:generateContent\?key=demo-gemini-key/);

  const contents = capturedBody.contents as Array<{ parts: Array<Record<string, unknown>> }>;
  assert.ok(contents[0].parts.some((p) => 'inline_data' in p));
});

test('requestAIFillPlan hỗ trợ Ollama / LM Studio cục bộ qua OpenAI-Compatible mà không cần API Key', async () => {
  const snapshot = makeSampleSnapshot();
  assert.equal(isLocalEndpoint('http://localhost:11434/v1'), true);
  assert.equal(isLocalEndpoint('https://api.openai.com/v1'), false);

  let capturedAuthHeader: string | undefined;
  let capturedMessages: unknown;

  const mockFetch: FetchLike = (async (_input, init) => {
    const headers = (init?.headers ?? {}) as Record<string, string>;
    capturedAuthHeader = headers.Authorization;
    const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
    capturedMessages = body.messages;
    return new Response(
      JSON.stringify({
        choices: [
          {
            message: {
              content: JSON.stringify({
                pageSummary: 'Ollama Vision OK',
                fields: [{ fieldId: 'f1', value: '40 triệu VND', detectedPurpose: 'Lương', confidence: 0.9 }],
              }),
            },
          },
        ],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  }) as FetchLike;

  const ollamaSettings: AISettings = {
    enabled: true,
    provider: 'openai',
    apiKey: '',
    baseUrl: 'http://localhost:11434/v1',
    model: 'qwen3-vl:8b',
    captureScreenshot: true,
    includeProfileContext: false,
    customInstruction: '',
  };

  const res = await requestAIFillPlan(
    ollamaSettings,
    snapshot,
    { locale: 'vi' },
    'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
    mockFetch,
  );

  assert.equal(res.ok, true);
  assert.equal(res.usedVision, true);
  assert.equal(capturedAuthHeader, undefined);
  assert.equal(res.suggestions[0].value, '40 triệu VND');
  assert.ok(JSON.stringify(capturedMessages).includes('image_url'));
});

test('requestAIFillPlan báo lỗi thân thiện khi tắt AI hoặc thiếu API Key cloud', async () => {
  const snapshot = makeSampleSnapshot();
  const disabledRes = await requestAIFillPlan(DEFAULT_STATE.aiSettings, snapshot, { locale: 'vi' });
  assert.equal(disabledRes.ok, false);
  assert.match(disabledRes.error ?? '', /đang tắt/i);

  const noKeyRes = await requestAIFillPlan(
    { ...DEFAULT_STATE.aiSettings, enabled: true, apiKey: '' },
    snapshot,
    { locale: 'vi' },
  );
  assert.equal(noKeyRes.ok, false);
  assert.match(noKeyRes.error ?? '', /API Key/i);
});

test('normalizeState khởi tạo mặc định aiSettings chuẩn 2026 và tự nâng cấp model cũ', () => {
  const fromLegacy = normalizeState({ profiles: [] });
  assert.equal(fromLegacy.aiSettings.enabled, false);
  assert.equal(fromLegacy.aiSettings.provider, 'gemini');
  assert.equal(fromLegacy.aiSettings.model, 'gemini-3-flash-preview');
  assert.equal(fromLegacy.aiSettings.captureScreenshot, true);

  const migratedGemini = normalizeState({
    aiSettings: {
      enabled: true,
      provider: 'gemini',
      model: 'gemini-2.5-flash',
      baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
      apiKey: 'demo',
      captureScreenshot: true,
      includeProfileContext: true,
      customInstruction: '',
    },
  });
  assert.equal(migratedGemini.aiSettings.model, 'gemini-3-flash-preview');

  const preserved = normalizeState({
    aiSettings: {
      enabled: true,
      provider: 'openai',
      model: 'gpt-4o-mini',
      baseUrl: 'https://api.openai.com/v1',
      apiKey: '  sk-test  ',
      captureScreenshot: false,
      includeProfileContext: true,
      customInstruction: 'Ngắn gọn',
    },
  });
  assert.equal(preserved.aiSettings.enabled, true);
  assert.equal(preserved.aiSettings.provider, 'openai');
  assert.equal(preserved.aiSettings.model, 'gpt-5-mini');
  assert.equal(preserved.aiSettings.apiKey, 'sk-test');
  assert.equal(preserved.aiSettings.captureScreenshot, false);
});
