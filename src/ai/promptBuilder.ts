import type { Profile, SampleLocale, SandboxPaymentCard } from '../shared/types.js';
import type { AIPageContextSnapshot } from './types.js';

const SENSITIVE_CUSTOM_KW = /(password|mat khau|secret|token|api key|pin|cccd|cmnd|passport|cvv|cvc)/i;

export interface SanitizedProfileContext {
  profileName: string;
  fields: Record<string, string>;
  customFields: Array<{ label: string; value: string }>;
}

/**
 * Lọc sạch dữ liệu nhạy cảm khỏi hồ sơ cá nhân trước khi tạo prompt gửi tới AI:
 * - TUYỆT ĐỐI loại bỏ `password` (mật khẩu thật) và `identityId` (số CCCD/hộ chiếu thật).
 * - Loại bỏ các trường tùy chỉnh có từ khóa liên quan đến mật khẩu, token, PIN, CCCD.
 */
export function sanitizeProfileForAI(profile: Profile): SanitizedProfileContext {
  const safeFields: Record<string, string> = {};
  const blockedStdKeys = new Set(['password', 'identityId']);

  for (const [key, val] of Object.entries(profile.fields)) {
    if (blockedStdKeys.has(key)) continue;
    if (typeof val === 'string' && val.trim().length > 0) {
      safeFields[key] = val.trim();
    }
  }

  const safeCustom = profile.customFields
    .filter((cf) => {
      if (!cf.value.trim()) return false;
      const joined = `${cf.label} ${cf.keywords.join(' ')}`;
      return !SENSITIVE_CUSTOM_KW.test(joined);
    })
    .map((cf) => ({
      label: cf.label.trim(),
      value: cf.value.trim(),
    }));

  return {
    profileName: profile.name,
    fields: safeFields,
    customFields: safeCustom,
  };
}

export interface BuildPromptOptions {
  profile?: Profile | null;
  includeProfileContext?: boolean;
  locale: SampleLocale;
  customInstruction?: string;
  useVision: boolean;
  sandboxCard?: SandboxPaymentCard | null;
  enablePaymentSandbox?: boolean;
}

export interface BuiltAIPrompt {
  systemInstruction: string;
  userPrompt: string;
}

/**
 * Xây dựng bộ prompt chuẩn cấu trúc JSON giúp mô hình AI (hỗ trợ Vision đa phương thức)
 * kết hợp cả ảnh chụp giao diện thực tế lẫn lược đồ DOM để điền chính xác từng trường,
 * đặc biệt là các trường tự do / không nhãn / đặc thù nghiệp vụ.
 */
export function buildAIFillPrompt(
  snapshot: AIPageContextSnapshot,
  options: BuildPromptOptions,
): BuiltAIPrompt {
  const regionLabel =
    options.locale === 'us'
      ? 'United States (English)'
      : options.locale === 'uk'
        ? 'United Kingdom (English)'
        : options.locale === 'jp'
          ? 'Japan (Japanese / English)'
          : 'Vietnam (Vietnamese)';

  const systemInstruction = [
    'You are the intelligent Vision & Context autofill engine inside the Auto-Fill Blanket browser extension.',
    'Your job is to inspect the provided webpage context (and attached UI screenshot when present) and return accurate, realistic, ready-to-submit values for the listed form fields.',
    'STRICT SAFETY & ACCURACY RULES:',
    '1. Return ONLY valid JSON matching the schema: {"pageSummary":"short summary","fields":[{"fieldId":"f0","value":"...","detectedPurpose":"...","confidence":0.95}]}. Do NOT wrap in commentary.',
    '2. Only use fieldId values present in the input fields list. Never invent extra fieldIds.',
    '3. NEVER fill OTP, 2FA, Captcha, bank/wallet PIN, password, or search/coupon boxes. If the UI screenshot reveals a field is actually a security verification/OTP/CAPTCHA/PIN box, OMIT its fieldId completely.',
    '4. If a field has an `options` list, `value` MUST match one of those options (prefer option `value` or exact `label`).',
    '5. Respect input constraints strictly: `type="date"` MUST be `YYYY-MM-DD`; respect `maxLength` (> 0); respect `pattern` and placeholder format (e.g., `+84...` phone or `MM/YY`).',
    '6. Match the language and tone of the webpage/form shown in the screenshot & headings.',
    '7. Prefer concrete facts from the user profile when provided. For open-ended, domain-specific, or `unknown` fields (job application answers, expected salary, motivation, bio, project notes, custom business fields), synthesize natural, concise, context-aware content tailored to the exact page & role shown.',
    options.enablePaymentSandbox && options.sandboxCard
      ? '8. If payment card fields exist, ONLY use the explicitly provided Sandbox/Luhn test card values — NEVER invent real payment card numbers.'
      : '8. OMIT all payment card number / CVV / card expiry fields.',
  ].join('\n');

  const payload: Record<string, unknown> = {
    visionAttached: options.useVision,
    preferredRegion: regionLabel,
    page: {
      url: snapshot.url,
      hostname: snapshot.hostname,
      title: snapshot.pageTitle,
      language: snapshot.pageLanguage,
      formHeading: snapshot.formHeading,
      summary: snapshot.formSummaryText,
      viewport: snapshot.viewport,
    },
    fields: snapshot.fields,
  };

  if (options.includeProfileContext && options.profile) {
    payload.userProfile = sanitizeProfileForAI(options.profile);
  }

  if (options.enablePaymentSandbox && options.sandboxCard) {
    payload.sandboxTestCard = {
      cardNumber: options.sandboxCard.formattedNumber,
      cardHolder: options.sandboxCard.cardHolder,
      expiryFormatted: options.sandboxCard.expiryFormatted,
      expiryMonth: options.sandboxCard.expiryMonth,
      expiryYearFull: options.sandboxCard.expiryYearFull,
      cvc: options.sandboxCard.cvc,
    };
  }

  const userLines: string[] = [];
  if (options.useVision) {
    userLines.push(
      'Inspect the attached screenshot of the webpage UI together with the field bounding boxes (`rect: x, y, w, h`) and DOM metadata below to understand visual labels, section headers, and form intent.',
    );
  } else {
    userLines.push(
      'Analyze the webpage DOM context and field metadata below to determine the purpose of every field and produce accurate fill values.',
    );
  }

  if (options.customInstruction?.trim()) {
    userLines.push(`User custom instruction: ${options.customInstruction.trim()}`);
  }

  userLines.push('Context JSON:');
  userLines.push(JSON.stringify(payload, null, 2));

  return {
    systemInstruction,
    userPrompt: userLines.join('\n'),
  };
}
