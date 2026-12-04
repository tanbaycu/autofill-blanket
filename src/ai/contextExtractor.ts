import { classifyElement, extractElementSignals, isElementFillable } from '../detector/fieldClassifier.js';
import { type ClassifyOptions, isExplicitNewPasswordSignal } from '../detector/fieldPatterns.js';
import { resolveFormContainer } from '../detector/formScanner.js';
import type { CustomFieldRule, FillableElement } from '../shared/types.js';
import type {
  AIFieldOptionItem,
  AIFormFieldDescriptor,
  AIPageContextSnapshot,
} from './types.js';

const FILLABLE_SELECTOR = 'input, textarea, select, button[role="combobox"][data-afb-field]';
const MAX_AI_FIELDS = 28;
const MAX_OPTIONS_PER_SELECT = 24;

/**
 * Các loại trường nhạy cảm TUYỆT ĐỐI không gửi cho AI sinh hoặc điền
 * (mật khẩu thật, OTP, Captcha, 2FA, mã PIN ngân hàng/ví, tìm kiếm, mã giảm giá).
 */
const AI_BLOCKED_KINDS = new Set<string>([
  'excluded',
  'password',
  'confirmPassword',
  'currentPassword',
]);

function cleanSnippet(raw: string | null | undefined, maxLen = 140): string {
  const clean = (raw ?? '').replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1)}…`;
}

function findNearestHeading(el: Element, container: HTMLElement): string {
  let cursor: Element | null = el;
  for (let depth = 0; depth < 5 && cursor && cursor !== container.parentElement; depth += 1) {
    let sibling = cursor.previousElementSibling;
    while (sibling) {
      if (/^H[1-6]$/.test(sibling.tagName) || sibling.getAttribute('role') === 'heading') {
        const text = cleanSnippet(sibling.textContent, 90);
        if (text) return text;
      }
      const nestedHeading = sibling.querySelector('h1, h2, h3, h4, .card-heading, [role="heading"]');
      if (nestedHeading) {
        const text = cleanSnippet(nestedHeading.textContent, 90);
        if (text) return text;
      }
      sibling = sibling.previousElementSibling;
    }
    cursor = cursor.parentElement;
  }
  const topHeading = container.querySelector('h1, h2, h3, .card-heading, [role="heading"]');
  return cleanSnippet(topHeading?.textContent, 90);
}

function findHelperDescription(el: FillableElement): string {
  const describedBy = el.getAttribute('aria-describedby');
  if (describedBy) {
    const rootNode = el.getRootNode();
    const queryRoot: Document | ShadowRoot =
      rootNode instanceof ShadowRoot ? rootNode : el.ownerDocument;
    const texts = describedBy
      .split(/\s+/)
      .map((id) => {
        const node =
          queryRoot instanceof Document
            ? queryRoot.getElementById(id)
            : queryRoot.querySelector(`#${CSS.escape(id)}`);
        return cleanSnippet(node?.textContent, 100);
      })
      .filter(Boolean);
    if (texts.length > 0) return texts.join(' · ');
  }

  const fieldWrapper = el.closest('.ui-field, .form-group, .ant-form-item, .el-form-item, .MuiFormControl-root');
  if (fieldWrapper) {
    const hint = fieldWrapper.querySelector('.ui-hint, .help-text, .form-text, .ant-form-item-extra, small');
    const text = cleanSnippet(hint?.textContent, 100);
    if (text) return text;
  }

  return '';
}

function extractSelectOptions(el: FillableElement): AIFieldOptionItem[] | undefined {
  if (el instanceof HTMLSelectElement) {
    const items: AIFieldOptionItem[] = [];
    for (const opt of Array.from(el.options)) {
      if (items.length >= MAX_OPTIONS_PER_SELECT) break;
      const val = opt.value.trim();
      const label = cleanSnippet(opt.textContent, 64);
      if (!val && !label) continue;
      items.push({ value: val, label: label || val });
    }
    return items.length > 0 ? items : undefined;
  }
  return undefined;
}

function extractFormSummaryText(container: HTMLElement): string {
  const parts: string[] = [];
  const candidates = container.querySelectorAll(
    'h1, h2, h3, .card-heading, .demo-site-meta, .card-sub, p.lead, [role="heading"]',
  );
  for (const node of Array.from(candidates)) {
    const text = cleanSnippet(node.textContent, 140);
    if (text && !parts.includes(text)) {
      parts.push(text);
    }
    if (parts.join(' | ').length >= 360) break;
  }
  return cleanSnippet(parts.join(' | '), 380);
}

export interface ExtractedAIFormContext {
  container: HTMLElement;
  snapshot: AIPageContextSnapshot;
  elementMap: Map<string, { element: FillableElement; heuristicKind: string; label: string }>;
}

/**
 * Trích xuất ngữ cảnh đầy đủ của biểu mẫu đang thao tác cho AI Vision:
 * - Giữ lại CẢ những trường `unknown` mà regex không đoán được (lý do ứng tuyển, mức lương, cột bảng không nhãn...)
 *   nhưng vẫn chặn cứng mật khẩu, OTP, Captcha, 2FA, Mã PIN và ô tìm kiếm.
 * - Ghi kèm tọa độ hiển thị (`rect`) tương đối theo viewport để mô hình Vision đối chiếu trực tiếp với ảnh chụp màn hình.
 */
export function extractFormAIContext(
  anchorOrContainer: HTMLElement | FillableElement,
  customFields: readonly CustomFieldRule[] = [],
  options: ClassifyOptions = {},
): ExtractedAIFormContext {
  const container = isElementFillable(anchorOrContainer)
    ? resolveFormContainer(anchorOrContainer)
    : anchorOrContainer;

  const rawElements = Array.from(container.querySelectorAll(FILLABLE_SELECTOR)).filter(
    isElementFillable,
  );
  const hasNewPasswordInForm = rawElements.some((el) =>
    isExplicitNewPasswordSignal(extractElementSignals(el, false, false)),
  );

  const fields: AIFormFieldDescriptor[] = [];
  const elementMap = new Map<
    string,
    { element: FillableElement; heuristicKind: string; label: string }
  >();
  let seenPassword = false;

  for (const el of rawElements) {
    if (fields.length >= MAX_AI_FIELDS) break;

    // Tuyệt đối không đưa ô password vào ngữ cảnh AI
    if (el instanceof HTMLInputElement && el.type.toLowerCase() === 'password') {
      seenPassword = true;
      continue;
    }

    const signals = extractElementSignals(el, seenPassword, hasNewPasswordInForm);
    const classified = classifyElement(el, customFields, seenPassword, hasNewPasswordInForm, options);
    if (classified.kind === 'password') seenPassword = true;

    if (AI_BLOCKED_KINDS.has(classified.kind)) {
      continue;
    }

    const rect = el.getBoundingClientRect();
    const fieldId = `f${fields.length}`;
    const rawCurrent =
      el instanceof HTMLButtonElement ? el.dataset.value ?? '' : el.value;

    const descriptor: AIFormFieldDescriptor = {
      index: fields.length,
      fieldId,
      tagName: signals.tagName,
      type: signals.type,
      name: signals.name,
      label: cleanSnippet(signals.labelText || classified.labelText, 80),
      placeholder: cleanSnippet(signals.placeholder, 80),
      ariaLabel: cleanSnippet(signals.ariaLabel, 80),
      helperText: findHelperDescription(el),
      nearbyHeading: findNearestHeading(el, container),
      heuristicKind: classified.kind,
      required:
        ('required' in el && Boolean(el.required)) ||
        el.getAttribute('aria-required') === 'true',
      maxLength: signals.maxLength,
      pattern: signals.pattern ?? '',
      currentValuePreview: cleanSnippet(rawCurrent, 40),
      options: extractSelectOptions(el),
      rect: {
        x: Math.round(rect.left),
        y: Math.round(rect.top),
        w: Math.round(rect.width),
        h: Math.round(rect.height),
      },
    };

    fields.push(descriptor);
    elementMap.set(fieldId, {
      element: el,
      heuristicKind: classified.kind,
      label: descriptor.label || descriptor.placeholder || descriptor.name || fieldId,
    });
  }

  const formHeading =
    cleanSnippet(
      container.querySelector('h1, h2, h3, .card-heading, [role="heading"]')?.textContent,
      100,
    ) || cleanSnippet(document.title, 100);

  const snapshot: AIPageContextSnapshot = {
    url: `${window.location.origin}${window.location.pathname}`,
    hostname: window.location.hostname || 'local',
    pageTitle: cleanSnippet(document.title, 120),
    pageLanguage: document.documentElement.lang || navigator.language || 'vi',
    formHeading,
    formSummaryText: extractFormSummaryText(container),
    viewport: {
      width: window.innerWidth,
      height: window.innerHeight,
    },
    fields,
  };

  return { container, snapshot, elementMap };
}
