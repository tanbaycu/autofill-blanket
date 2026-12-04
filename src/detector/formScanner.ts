import type {
  CustomFieldRule,
  DetectedField,
  DetectedForm,
  FillableElement,
  StandardFieldKind,
} from '../shared/types.js';
import { classifyElement, extractElementSignals, isElementFillable } from './fieldClassifier.js';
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

const FILLABLE_SELECTOR = 'input, textarea, select, button[role="combobox"][data-afb-field]';

/**
 * Tìm vùng chứa biểu mẫu hợp lý nhất quanh ô đang focus (hỗ trợ cả phần tử nằm trong Open ShadowRoot).
 */
export function resolveFormContainer(activeEl: FillableElement): HTMLElement {
  const directScope = activeEl.closest<HTMLElement>(MODAL_SELECTOR);
  if (directScope) {
    return directScope;
  }

  let current: HTMLElement | null = activeEl.parentElement;
  let bestCandidate: HTMLElement = activeEl.parentElement ?? document.body;

  for (let depth = 0; depth < 6 && current && current !== document.body; depth += 1) {
    const inputs = current.querySelectorAll(FILLABLE_SELECTOR);
    if (inputs.length >= 2 && inputs.length <= 24) {
      bestCandidate = current;
      if (inputs.length >= 3) break;
    }
    current = current.parentElement;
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
  const rawElements = Array.from(container.querySelectorAll(FILLABLE_SELECTOR)).filter(
    isElementFillable,
  );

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
  const rawElements = Array.from(container.querySelectorAll(FILLABLE_SELECTOR)).filter(
    isElementFillable,
  );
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

    const rawVal = (
      el instanceof HTMLButtonElement ? el.dataset.value ?? '' : el.value
    ).trim();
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
    const firstInput = Array.from(scope.querySelectorAll(FILLABLE_SELECTOR)).find(
      isElementFillable,
    );
    if (!firstInput) continue;
    const scanned = scanFormAroundElement(firstInput, customFields, options);
    if (scanned && scanned.fields.length > 0) {
      return scanned;
    }
  }

  const anyInput = Array.from(document.querySelectorAll(FILLABLE_SELECTOR)).find(
    isElementFillable,
  );
  if (!anyInput) return null;
  return scanFormAroundElement(anyInput, customFields, options);
}
