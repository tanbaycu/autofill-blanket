import { removeVietnameseDiacritics } from '../shared/generator.js';
import { normalizeDomain } from '../shared/storage.js';
import type {
  ClassificationResult,
  CustomFieldRule,
  FieldSignals,
  FillableElement,
  SiteFieldBinding,
} from '../shared/types.js';
import { type ClassifyOptions, classifySignals } from './fieldPatterns.js';

const MAX_LABEL_TEXT_LEN = 64;
const FIELD_GROUP_SELECTOR =
  '.ant-form-item, .el-form-item, .mui-form-control, .MuiFormControl-root, .form-group, .form-field, .ui-field, [data-field-wrapper]';

/**
 * Kiểm tra phần tử có phải khung soạn thảo Rich Text (`contenteditable="true"`) độc lập không
 * (phổ biến trên Gmail, Zalo Web, Notion, Jira, Tiptap, Lexical).
 */
export function isContentEditableBox(el: Element | null): boolean {
  if (typeof HTMLElement === 'undefined' || !(el instanceof HTMLElement)) return false;
  if (
    (typeof HTMLInputElement !== 'undefined' && el instanceof HTMLInputElement) ||
    (typeof HTMLTextAreaElement !== 'undefined' && el instanceof HTMLTextAreaElement) ||
    (typeof HTMLSelectElement !== 'undefined' && el instanceof HTMLSelectElement) ||
    (typeof HTMLButtonElement !== 'undefined' && el instanceof HTMLButtonElement)
  ) {
    return false;
  }
  const attr = el.getAttribute('contenteditable');
  if (attr === 'false') return false;
  return attr === 'true' || attr === '' || el.isContentEditable;
}

const COMBOBOX_PLACEHOLDER_RE =
  /^(?:--+|—+|chon\b|lua chon\b|select\b|please select\b|choose\b)/i;

/**
 * Đọc giá trị văn bản thống nhất từ mọi loại ô nhập được hỗ trợ
 * (`input`, `textarea`, `select`, Custom Combobox `[role="combobox"]`, và `contenteditable`).
 */
export function readElementValue(el: FillableElement): string {
  const isNativeInput = typeof HTMLInputElement !== 'undefined' && el instanceof HTMLInputElement;
  const isNativeTextarea =
    typeof HTMLTextAreaElement !== 'undefined' && el instanceof HTMLTextAreaElement;
  const isNativeSelect = typeof HTMLSelectElement !== 'undefined' && el instanceof HTMLSelectElement;

  if (
    !isNativeInput &&
    typeof el.getAttribute === 'function' &&
    el.getAttribute('role') === 'combobox'
  ) {
    if ('dataset' in el && el.dataset && typeof el.dataset.value === 'string') {
      return el.dataset.value;
    }
    const text = (el.textContent ?? '').replace(/\s+/g, ' ').trim();
    if (!text || COMBOBOX_PLACEHOLDER_RE.test(removeVietnameseDiacritics(text))) {
      return '';
    }
    return text;
  }
  if (typeof HTMLButtonElement !== 'undefined' && el instanceof HTMLButtonElement) {
    return el.dataset.value ?? '';
  }
  if (isNativeInput || isNativeTextarea || isNativeSelect) {
    return el.value ?? '';
  }
  if (typeof (el as { value?: unknown }).value === 'string') {
    return (el as unknown as { value: string }).value;
  }
  return (el.textContent ?? '').trim();
}

/**
 * Kiểm tra phần tử có đang hiển thị thực tế và cho phép tương tác nhập liệu hay không.
 * Loại bỏ các ô honeypot chống bot (ẩn ngoài màn hình, aria-hidden, inert) hoặc input đang ẩn trong tab khác.
 */
export function isElementFillable(el: Element | null): el is FillableElement {
  if (!el) return false;

  const isNativeInput = typeof HTMLInputElement !== 'undefined' && el instanceof HTMLInputElement;
  const isNativeTextarea =
    typeof HTMLTextAreaElement !== 'undefined' && el instanceof HTMLTextAreaElement;
  const isNativeSelect = typeof HTMLSelectElement !== 'undefined' && el instanceof HTMLSelectElement;
  const isCustomCombobox =
    typeof HTMLElement !== 'undefined' &&
    el instanceof HTMLElement &&
    !isNativeInput &&
    el.getAttribute('role') === 'combobox';

  const isEditableRich = isContentEditableBox(el);

  if (!isNativeInput && !isNativeTextarea && !isNativeSelect && !isCustomCombobox && !isEditableRich) {
    return false;
  }

  if ('disabled' in el && Boolean((el as HTMLInputElement).disabled)) return false;
  if ('readOnly' in el && Boolean((el as HTMLInputElement).readOnly)) return false;
  if (el.closest('[aria-hidden="true"], [inert]')) return false;

  if (el instanceof HTMLInputElement) {
    const t = el.type.toLowerCase();
    if (
      t === 'hidden' ||
      t === 'submit' ||
      t === 'button' ||
      t === 'reset' ||
      t === 'checkbox' ||
      t === 'radio' ||
      t === 'file' ||
      t === 'image' ||
      t === 'range' ||
      t === 'color'
    ) {
      return false;
    }
  }

  const style = window.getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) {
    return false;
  }

  const rect = el.getBoundingClientRect();
  if (rect.width < 20 || rect.height < 16) return false;
  // Chặn bẫy honeypot đẩy ra ngoài màn hình (left: -9999px)
  if (rect.right < -50 || rect.bottom < -50) return false;

  return true;
}

function cleanText(raw: string | null | undefined): string {
  return (raw ?? '').replace(/\s+/g, ' ').trim();
}

function getElementLabelCandidate(node: Element | null, requireLabelTag = false): string {
  if (!node) return '';
  if (node.querySelector('input, textarea, select')) return '';
  const tag = node.tagName.toLowerCase();
  if (requireLabelTag && tag !== 'label') return '';
  if (tag === 'button' || tag === 'script' || tag === 'style') return '';
  const text = cleanText(node.textContent);
  return text && text.length <= MAX_LABEL_TEXT_LEN ? text : '';
}

/**
 * Tìm nhãn hiển thị gắn với ô nhập liệu theo 5 lớp phủ rộng mọi UI kit hiện đại:
 * 1) aria-labelledby, label[for] (hỗ trợ cả ShadowRoot), hoặc label bao ngoài.
 * 2) Floating Label kiểu Bootstrap/MUI/Tailwind (`input + label` nằm ngay sau ô nhập).
 * 3) Nhãn anh em đứng liền trước ô nhập.
 * 4) Leo tối đa 3 tầng wrapper cha chỉ bọc duy nhất 1 input (AntD affix-wrapper, MUI input-base).
 * 5) Tìm nhãn trong nhóm trường cha chuẩn UI kit (.ant-form-item, .el-form-item, .form-group, .ui-field).
 */
function findAssociatedLabelText(el: FillableElement, shadowDepth = 0): string {
  const rootNode = el.getRootNode();
  const isShadow = typeof ShadowRoot !== 'undefined' && rootNode instanceof ShadowRoot;
  const queryRoot: Document | ShadowRoot = isShadow ? rootNode : el.ownerDocument;

  const labelledBy = el.getAttribute('aria-labelledby');
  if (labelledBy) {
    const joined = labelledBy
      .split(/\s+/)
      .map((id) => {
        const target =
          queryRoot instanceof Document
            ? queryRoot.getElementById(id)
            : queryRoot.querySelector(`#${CSS.escape(id)}`);
        return cleanText(target?.textContent);
      })
      .filter(Boolean)
      .join(' ');
    if (joined) return joined;
  }

  if (el.id) {
    try {
      const explicitLabel = queryRoot.querySelector(`label[for="${CSS.escape(el.id)}"]`);
      const text = cleanText(explicitLabel?.textContent);
      if (text) return text;
    } catch {
      // Bỏ qua nếu id chứa ký tự đặc biệt bất thường
    }
  }

  const wrappingLabel = el.closest('label');
  if (wrappingLabel) {
    const clone = wrappingLabel.cloneNode(true) as HTMLElement;
    clone.querySelectorAll('input, textarea, select, button').forEach((n) => n.remove());
    const text = cleanText(clone.textContent);
    if (text && text.length <= MAX_LABEL_TEXT_LEN) return text;
  }

  // Hỗ trợ chuẩn CSS Floating Label: <input placeholder=" " /><label>Họ và tên</label>
  const nextFloatingLabel = getElementLabelCandidate(el.nextElementSibling, true);
  if (nextFloatingLabel) return nextFloatingLabel;

  const prevDirect = getElementLabelCandidate(el.previousElementSibling, false);
  if (prevDirect) return prevDirect;

  // Leo tối đa 3 tầng wrapper cha chỉ chứa duy nhất 1 ô nhập (AntD, Element Plus, MUI)
  let wrapper: HTMLElement | null = el.parentElement;
  for (let depth = 0; depth < 3 && wrapper; depth += 1) {
    const inputCount = wrapper.querySelectorAll('input, textarea, select').length;
    if (inputCount > 1) break;

    const prevText = getElementLabelCandidate(wrapper.previousElementSibling, false);
    if (prevText) return prevText;

    const nextText = getElementLabelCandidate(wrapper.nextElementSibling, true);
    if (nextText) return nextText;

    wrapper = wrapper.parentElement;
  }

  // Tầng cuối: tìm <label> đầu tiên bên trong field group cha chuẩn UI kit nếu nhóm chỉ chứa 1 ô
  const groupContainer = el.closest<HTMLElement>(FIELD_GROUP_SELECTOR);
  if (groupContainer && groupContainer.querySelectorAll('input, textarea, select').length <= 1) {
    const labelInGroup = groupContainer.querySelector('label');
    const text = getElementLabelCandidate(labelInGroup, true);
    if (text) return text;
  }

  // Xuyên qua ranh giới Open Shadow DOM (Shoelace, Lit, Material Web, Salesforce LWC, Custom Elements)
  if (isShadow && shadowDepth < 3 && rootNode.host instanceof HTMLElement) {
    const host = rootNode.host;
    const hostAttr = cleanText(host.getAttribute('label') || host.getAttribute('aria-label'));
    if (hostAttr && hostAttr.length <= MAX_LABEL_TEXT_LEN) {
      return hostAttr;
    }
    const hostLightLabel = findAssociatedLabelText(host, shadowDepth + 1);
    if (hostLightLabel) return hostLightLabel;
  }

  return '';
}

/**
 * Thu thập văn bản của các nút/nhãn nằm cùng hàng trực tiếp với ô input
 * (ví dụ nút "Gửi mã xác nhận" hoặc "Đổi hình ảnh" cạnh ô nhập OTP/Captcha).
 */
function findInlineSurroundingCues(el: FillableElement): string {
  const parent = el.parentElement;
  if (!parent) return '';
  const siblingInputs = parent.querySelectorAll('input, textarea, select');
  if (siblingInputs.length !== 1) return '';

  const parts: string[] = [];
  for (const child of Array.from(parent.children)) {
    if (child === el || child.contains(el)) continue;
    const text = cleanText(child.textContent);
    if (text && text.length <= 40) {
      parts.push(text);
    }
    const imgAlt = child.querySelector('img')?.getAttribute('alt') ?? child.getAttribute('alt');
    if (imgAlt) {
      parts.push(imgAlt);
    }
  }

  return parts.join(' ');
}

/**
 * Phát hiện cụm ô OTP tách rời 4-8 ký tự (nhiều ô input maxlength="1" xếp cạnh nhau).
 */
function detectSplitOtpSibling(el: FillableElement): boolean {
  if (!(el instanceof HTMLInputElement) || el.maxLength !== 1) {
    return false;
  }
  const container = el.parentElement?.parentElement ?? el.parentElement;
  if (!container) return false;
  const singleCharInputs = container.querySelectorAll('input[maxlength="1"]');
  return singleCharInputs.length >= 4;
}

export function extractElementSignals(
  el: FillableElement,
  hasPasswordSiblingBefore = false,
  hasNewPasswordInForm = false,
): FieldSignals {
  const isRich = isContentEditableBox(el);
  const tagName = isRich ? 'textarea' : el.tagName.toLowerCase();
  const type = isRich
    ? 'contenteditable'
    : el instanceof HTMLInputElement
      ? el.type || 'text'
      : tagName;
  const placeholder =
    'placeholder' in el && typeof (el as HTMLInputElement).placeholder === 'string'
      ? (el as HTMLInputElement).placeholder || ''
      : el.getAttribute('placeholder') || el.dataset?.placeholder || '';
  const maxLength =
    'maxLength' in el && typeof (el as HTMLInputElement).maxLength === 'number'
      ? (el as HTMLInputElement).maxLength
      : -1;

  return {
    tagName,
    type,
    autocomplete: el.getAttribute('autocomplete') || '',
    name: el.getAttribute('name') || '',
    id: el.id || '',
    placeholder,
    ariaLabel: el.getAttribute('aria-label') || '',
    labelText: findAssociatedLabelText(el),
    surroundingText: findInlineSurroundingCues(el),
    role: el.getAttribute('role') || '',
    maxLength,
    inputMode: el.getAttribute('inputmode') || '',
    pattern: el instanceof HTMLInputElement ? el.pattern || '' : '',
    isSplitOtpBox: detectSplitOtpSibling(el),
    hasPasswordSiblingBefore,
    hasNewPasswordInForm,
  };
}

/**
 * Sinh khóa nhận diện ổn định cho phần tử nhập liệu trên một trang web để lưu quy tắc gán thủ công (`siteBindings`).
 * Ưu tiên thuộc tính ngữ nghĩa ổn định (`id` -> `name` -> `data-afb-field` -> `placeholder` -> vị trí cục bộ).
 */
export function computeElementSelectorKey(el: FillableElement): string {
  const buildLocalKey = (target: Element): string => {
    const tag = target.tagName.toLowerCase();
    const id = (target.id ?? '').trim();
    if (id && !/^\d+$/.test(id)) {
      return `${tag}#${id}`;
    }
    const name = (target.getAttribute('name') ?? '').trim();
    if (name) {
      return `${tag}[name="${name}"]`;
    }
    const afbField = (target as HTMLElement).dataset?.afbField?.trim();
    if (afbField) {
      return `${tag}[data-afb-field="${afbField}"]`;
    }
    const placeholder = (
      'placeholder' in target && typeof (target as HTMLInputElement).placeholder === 'string'
        ? (target as HTMLInputElement).placeholder
        : ''
    ).trim();
    if (placeholder) {
      return `${tag}[placeholder="${placeholder.slice(0, 48)}"]`;
    }
    const aria = (target.getAttribute('aria-label') ?? '').trim();
    if (aria) {
      return `${tag}[aria-label="${aria.slice(0, 48)}"]`;
    }
    const parent = target.parentElement;
    const siblings = parent ? Array.from(parent.querySelectorAll(tag)) : [];
    const idx = siblings.indexOf(target);
    return `${tag}:nth(${idx >= 0 ? idx : 0})`;
  };

  const localKey = buildLocalKey(el);
  const rootNode = typeof el.getRootNode === 'function' ? el.getRootNode() : null;
  if (typeof ShadowRoot !== 'undefined' && rootNode instanceof ShadowRoot && rootNode.host) {
    return `${buildLocalKey(rootNode.host)}>>${localKey}`;
  }
  return localKey;
}

export function matchSiteFieldBinding(
  el: FillableElement,
  hostname: string | undefined,
  siteBindings: readonly SiteFieldBinding[] | undefined,
): SiteFieldBinding | null {
  if (!hostname || !siteBindings || siteBindings.length === 0) return null;
  const cleanHost = normalizeDomain(hostname);
  if (!cleanHost) return null;
  const selectorKey = computeElementSelectorKey(el);
  return (
    siteBindings.find(
      (b) => normalizeDomain(b.hostname) === cleanHost && b.selectorKey === selectorKey,
    ) ?? null
  );
}

export function classifyElement(
  el: FillableElement,
  customFields: readonly CustomFieldRule[] = [],
  hasPasswordSiblingBefore = false,
  hasNewPasswordInForm = false,
  options: ClassifyOptions = {},
): ClassificationResult {
  const signals = extractElementSignals(el, hasPasswordSiblingBefore, hasNewPasswordInForm);

  // Ưu tiên cao nhất cho quy tắc gán trường thủ công do người dùng chỉ định trực tiếp trên trang web này
  const binding = matchSiteFieldBinding(el, options.hostname, options.siteBindings);
  if (binding) {
    return {
      kind: binding.targetKind,
      confidence: 1,
      reason: `Đã gán trực tiếp trên ${normalizeDomain(options.hostname ?? '')}`,
      labelText: signals.labelText || signals.placeholder || binding.fieldLabel,
    };
  }

  return classifySignals(signals, customFields, options);
}
