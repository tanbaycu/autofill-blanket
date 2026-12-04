import type {
  CustomFieldRule,
  DetectedField,
  DetectedForm,
  FillableElement,
  StandardFieldKind,
} from '../shared/types.js';
import {
  classifyElement,
  extractElementSignals,
  isElementFillable,
  readElementValue,
} from './fieldClassifier.js';
import { type ClassifyOptions, isExplicitNewPasswordSignal } from './fieldPatterns.js';

const MODAL_SELECTOR = [
  'form',
  '[role="dialog"]',
  '[aria-modal="true"]',
  'dialog',
  '.modal',
  '.dialog',
  '.ant-modal',
  '.el-dialog',
  '.afb-form-scope',
].join(', ');

export const FILLABLE_SELECTOR =
  'input, textarea, select, button[role="combobox"], [role="combobox"][tabindex], [contenteditable="true"]';

function getParentOrShadowHost(node: Element | null): HTMLElement | null {
  if (!node) return null;
  if (node.parentElement) return node.parentElement;
  const root = typeof node.getRootNode === 'function' ? node.getRootNode() : null;
  if (typeof ShadowRoot !== 'undefined' && root instanceof ShadowRoot && root.host instanceof HTMLElement) {
    return root.host;
  }
  return null;
}

/**
 * Quét sâu toàn bộ ô nhập liệu xuyên qua các Open Shadow DOM (Web Components, Shoelace, Lit, Material Web, LWC)
 * theo đúng thứ tự hiển thị tài liệu, tự bỏ qua lớp overlay của chính tiện ích (`#afb-extension-root`).
 */
export function queryFillableDeep(
  root: ParentNode,
  options?: { maxShadowDepth?: number; skipIgnored?: boolean },
): Element[] {
  const maxDepth = options?.maxShadowDepth ?? 4;
  const skipIgnored = options?.skipIgnored ?? false;
  const results: Element[] = [];
  const seen = new Set<Element>();

  const walk = (node: ParentNode, depth: number) => {
    const children = node.children;
    for (let i = 0; i < children.length; i += 1) {
      const el = children[i];
      if (el.id === 'afb-extension-root') continue;
      if (skipIgnored && el.getAttribute('data-afb-ignore') === 'true') continue;

      if (el.matches(FILLABLE_SELECTOR) && !seen.has(el)) {
        seen.add(el);
        results.push(el);
      }

      if (depth < maxDepth && el.shadowRoot) {
        walk(el.shadowRoot, depth + 1);
      }

      if (el.children.length > 0) {
        walk(el, depth);
      }
    }
  };

  walk(root, 0);
  return results;
}

/**
 * Tìm vùng chứa biểu mẫu hợp lý nhất quanh ô đang focus (leo xuyên qua cả Open ShadowRoot lên <form>/modal cha).
 */
export function resolveFormContainer(activeEl: FillableElement): HTMLElement {
  let cursor: HTMLElement | null =
    typeof HTMLElement !== 'undefined' && activeEl instanceof HTMLElement ? activeEl : getParentOrShadowHost(activeEl);

  while (cursor && cursor !== document.body) {
    if (cursor.matches(MODAL_SELECTOR)) {
      return cursor;
    }
    cursor = getParentOrShadowHost(cursor);
  }

  let current: HTMLElement | null = getParentOrShadowHost(activeEl);
  let bestCandidate: HTMLElement = current ?? document.body;

  for (let depth = 0; depth < 6 && current && current !== document.body; depth += 1) {
    const inputs = queryFillableDeep(current);
    if (inputs.length >= 2 && inputs.length <= 24) {
      bestCandidate = current;
      if (inputs.length >= 3) break;
    }
    current = getParentOrShadowHost(current);
  }

  return bestCandidate;
}

/**
 * Quét toàn bộ trường hợp lệ trong cùng biểu mẫu/modal theo 2 pha:
 * - Pha 1: Xác định xem biểu mẫu có ô "Mật khẩu mới" rõ ràng không (nhận diện form Đổi mật khẩu 3 ô).
 * - Pha 2: Phân loại từng trường, chỉ bật `seenPassword` khi gặp `password` chính (không bật trên `currentPassword`),
 *   lưu kèm `reason` để phục vụ chẩn đoán trực tiếp trong Studio.
 */
export function scanFormAroundElement(
  activeEl: FillableElement,
  customFields: readonly CustomFieldRule[] = [],
  options: ClassifyOptions = {},
): DetectedForm | null {
  if (!isElementFillable(activeEl)) {
    return null;
  }

  const container = resolveFormContainer(activeEl);
  const rawElements = queryFillableDeep(container).filter(isElementFillable);

  if (!rawElements.includes(activeEl)) {
    rawElements.unshift(activeEl);
  }

  // Pha 1: Phát hiện ngữ cảnh form Đổi mật khẩu (chứa ô mật khẩu mới)
  const hasNewPasswordInForm = rawElements.some((el) =>
    isExplicitNewPasswordSignal(extractElementSignals(el, false, false)),
  );

  // Pha 2: Phân loại chính xác từng phần tử
  const fields: DetectedField[] = [];
  let seenPassword = false;
  let activeField: DetectedField | null = null;

  for (const el of rawElements) {
    const result = classifyElement(el, customFields, seenPassword, hasNewPasswordInForm, options);

    if (result.kind === 'password') {
      seenPassword = true;
    }

    if (result.kind === 'excluded' || result.kind === 'unknown') {
      continue;
    }

    const detected: DetectedField = {
      element: el,
      kind: result.kind,
      customFieldId: result.customFieldId,
      fallbackKind: result.fallbackKind,
      labelText: result.labelText,
      confidence: result.confidence,
      reason: result.reason,
    };
    fields.push(detected);

    if (el === activeEl) {
      activeField = detected;
    }
  }

  if (!activeField) {
    return null;
  }

  return {
    container,
    fields,
    activeField,
  };
}

/**
 * Đọc giá trị hiện tại mà người dùng vừa tự nhập trên các trường hợp lệ của biểu mẫu
 * (bỏ qua ô loại trừ bảo mật & ô xác nhận mật khẩu) để lưu nhanh thành Hồ sơ cá nhân mới (Smart Capture).
 */
export function captureFilledFieldsFromContainer(
  container: HTMLElement,
  customFields: readonly CustomFieldRule[] = [],
): Partial<Record<StandardFieldKind, string>> {
  const rawElements = queryFillableDeep(container).filter(isElementFillable);
  const hasNewPasswordInForm = rawElements.some((el) =>
    isExplicitNewPasswordSignal(extractElementSignals(el, false, false)),
  );

  const captured: Partial<Record<StandardFieldKind, string>> = {};
  let seenPassword = false;
  let splitDay = '';
  let splitMonth = '';
  let splitYear = '';

  for (const el of rawElements) {
    // Tuyệt đối không thu thập số thẻ/CVV vào hồ sơ cá nhân khi dùng Smart Capture
    const result = classifyElement(el, customFields, seenPassword, hasNewPasswordInForm, {
      enablePaymentSandbox: false,
    });
    if (result.kind === 'password') seenPassword = true;
    if (
      result.kind === 'excluded' ||
      result.kind === 'unknown' ||
      result.kind === 'confirmPassword' ||
      result.kind === 'custom' ||
      result.kind === 'cardNumber' ||
      result.kind === 'cardHolder' ||
      result.kind === 'cardExpiry' ||
      result.kind === 'cardExpiryMonth' ||
      result.kind === 'cardExpiryYear' ||
      result.kind === 'cardCvc'
    ) {
      continue;
    }

    const rawVal = readElementValue(el).trim();
    if (!rawVal) continue;

    if (result.kind === 'birthDay') {
      splitDay = rawVal.replace(/\D/g, '').padStart(2, '0');
      continue;
    }
    if (result.kind === 'birthMonth') {
      splitMonth = rawVal.replace(/\D/g, '').padStart(2, '0');
      continue;
    }
    if (result.kind === 'birthYear') {
      splitYear = rawVal.replace(/\D/g, '');
      continue;
    }

    if (result.kind === 'currentPassword') {
      if (!captured.password) captured.password = rawVal;
      continue;
    }

    if (result.kind === 'loginIdentifier') {
      if (rawVal.includes('@')) {
        if (!captured.email) captured.email = rawVal;
      } else if (/^\+?\d[\d\s-]{7,}$/.test(rawVal)) {
        if (!captured.phone) captured.phone = rawVal;
      } else if (!captured.username) {
        captured.username = rawVal;
      }
      continue;
    }

    if (!captured[result.kind]) {
      captured[result.kind] = rawVal;
    }
  }

  if (!captured.birthDate && splitDay && splitMonth && splitYear.length === 4) {
    captured.birthDate = `${splitDay}/${splitMonth}/${splitYear}`;
  }

  return captured;
}

/**
 * Tìm biểu mẫu nổi bật nhất trên trang hiện tại (dùng khi người dùng bấm nút điền từ Popup
 * hoặc phím tắt Alt+Shift+F mà chưa đặt con trỏ vào ô input cụ thể).
 */
export function findPrimaryFormOnPage(
  customFields: readonly CustomFieldRule[] = [],
  options: ClassifyOptions = {},
): DetectedForm | null {
  const active = document.activeElement;
  if (isElementFillable(active)) {
    const aroundActive = scanFormAroundElement(active, customFields, options);
    if (aroundActive) return aroundActive;
  }

  const modalScopes = Array.from(
    document.querySelectorAll<HTMLElement>('[role="dialog"], [aria-modal="true"], dialog[open], .modal, form'),
  );

  for (const scope of modalScopes) {
    if (scope.closest('[data-afb-ignore="true"]')) continue;
    const firstInput = queryFillableDeep(scope, { skipIgnored: true }).find(isElementFillable);
    if (!firstInput) continue;
    const scanned = scanFormAroundElement(firstInput, customFields, options);
    if (scanned && scanned.fields.length > 0) {
      return scanned;
    }
  }

  const anyInput = queryFillableDeep(document, { skipIgnored: true }).find(isElementFillable);
  if (!anyInput) return null;
  return scanFormAroundElement(anyInput, customFields, options);
}
