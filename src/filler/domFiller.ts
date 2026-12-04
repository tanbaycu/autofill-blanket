import { normalizeSignalText } from '../detector/fieldPatterns.js';
import { expandDynamicMacros } from '../shared/macroEngine.js';
import type {
  DetectedField,
  DetectedForm,
  FieldKind,
  FillAssignment,
  FillSnapshotItem,
  FillableElement,
  Profile,
  SamplePersona,
  SandboxPaymentCard,
  StandardFieldKind,
} from '../shared/types.js';
import {
  formatBirthDateForElement,
  formatCardExpiryForElement,
  formatCardNumberForElement,
  formatCardYearForElement,
  formatPhoneForElement,
  matchesSelectOption,
  parseBirthDateParts,
} from './valueFormatter.js';

const PAYMENT_KINDS = new Set<string>([
  'cardNumber',
  'cardHolder',
  'cardExpiry',
  'cardExpiryMonth',
  'cardExpiryYear',
  'cardCvc',
]);

export function isPaymentFieldKind(kind: DetectedField['kind']): boolean {
  return PAYMENT_KINDS.has(kind);
}

interface ReactTrackedInput extends HTMLInputElement {
  _valueTracker?: {
    getValue(): string;
    setValue(value: string): void;
  };
}

function splitFullName(fullName: string): { firstName: string; lastName: string } {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) {
    return { firstName: parts[0] ?? '', lastName: '' };
  }
  return {
    lastName: parts[0],
    firstName: parts.slice(1).join(' '),
  };
}

/**
 * Suy luận giá trị hợp lý nhất cho ô đăng nhập gộp ("Email hoặc SĐT / Tên đăng nhập")
 * dựa theo thứ tự gợi ý trên nhãn và dữ liệu thực có trong hồ sơ.
 */
function resolveLoginIdentifierValue(
  fields: Partial<Record<StandardFieldKind, string>>,
  labelText: string,
): string {
  const norm = normalizeSignalText(labelText);
  const emailIdx = norm.indexOf('email');
  const userIdx = Math.min(
    ...[norm.indexOf('ten dang nhap'), norm.indexOf('ten nguoi dung'), norm.indexOf('username'), norm.indexOf('tai khoan')].filter(
      (i) => i >= 0,
    ),
  );
  const phoneIdx = Math.min(
    ...[norm.indexOf('so dien thoai'), norm.indexOf('sdt'), norm.indexOf('phone')].filter((i) => i >= 0),
  );

  const order: StandardFieldKind[] =
    Number.isFinite(userIdx) && (emailIdx < 0 || userIdx < emailIdx)
      ? ['username', 'email', 'phone']
      : Number.isFinite(phoneIdx) && (emailIdx < 0 || phoneIdx < emailIdx)
        ? ['phone', 'email', 'username']
        : ['email', 'username', 'phone'];

  for (const key of order) {
    const val = fields[key]?.trim();
    if (val) return val;
  }
  return '';
}

function getValueFromFields(
  fields: Partial<Record<StandardFieldKind, string>>,
  field: DetectedField,
  siblingPasswordInDom?: string,
): string {
  const kind = field.kind;
  if (kind === 'confirmPassword') {
    return siblingPasswordInDom || fields.password || '';
  }
  if (kind === 'currentPassword') {
    return fields.password?.trim() ?? '';
  }
  if (kind === 'loginIdentifier') {
    return resolveLoginIdentifierValue(fields, field.labelText);
  }
  if (kind === 'birthDay' || kind === 'birthMonth' || kind === 'birthYear') {
    const parsed = fields.birthDate ? parseBirthDateParts(fields.birthDate) : null;
    if (!parsed) return '';
    if (kind === 'birthDay') return parsed.day;
    if (kind === 'birthMonth') return parsed.month;
    return parsed.year;
  }
  if (kind === 'custom' || isPaymentFieldKind(kind)) {
    return '';
  }

  const direct = fields[kind as StandardFieldKind];
  if (direct && direct.trim()) {
    return direct.trim();
  }

  // Suy luận mềm giữa fullName và firstName/lastName khi người dùng chỉ điền 1 trong 2 dạng
  if (kind === 'firstName' && fields.fullName) {
    return splitFullName(fields.fullName).firstName;
  }
  if (kind === 'lastName' && fields.fullName) {
    return splitFullName(fields.fullName).lastName;
  }
  if (kind === 'fullName' && (fields.lastName || fields.firstName)) {
    return [fields.lastName, fields.firstName].filter(Boolean).join(' ').trim();
  }
  return '';
}

function adaptValueForElement(field: DetectedField, rawValue: string): string {
  if (!rawValue) return '';
  if (field.kind === 'birthDate') {
    return formatBirthDateForElement(rawValue, field.element);
  }
  if (field.kind === 'phone') {
    return formatPhoneForElement(rawValue, field.element);
  }
  return rawValue;
}

function maskForPreview(kind: DetectedField['kind'], value: string): string {
  if (kind === 'password' || kind === 'confirmPassword' || kind === 'currentPassword') {
    return '•'.repeat(Math.min(12, Math.max(8, value.length)));
  }
  return value;
}

/**
 * Lập kế hoạch giá trị sẽ điền từ một Hồ sơ cá nhân cho 1 ô hoặc toàn bộ biểu mẫu.
 * - Tự động chuyển đổi ngày sinh (ISO/VN) và SĐT (+84/09x) theo ràng buộc thực tế của ô nhập.
 * - Bảo đảm cặp Mật khẩu và Xác nhận mật khẩu luôn đồng nhất tuyệt đối.
 */
export function buildProfileAssignments(
  form: DetectedForm,
  profile: Profile,
  mode: 'form' | 'field',
  hostname: string = typeof window !== 'undefined' ? window.location.hostname : '',
): FillAssignment[] {
  const targetFields = mode === 'field' ? [form.activeField] : form.fields;

  // Nếu điền riêng ô xác nhận mật khẩu và ô mật khẩu phía trên đã có sẵn nội dung, ưu tiên khớp theo ô đó
  const domPasswordField = form.fields.find((f) => f.kind === 'password');
  const existingDomPassword =
    mode === 'field' && domPasswordField && domPasswordField.element.value
      ? domPasswordField.element.value
      : undefined;

  // Mở rộng biến động cho password ĐÚNG 1 LẦN để cặp Mật khẩu + Xác nhận mật khẩu luôn khớp nhau 100%
  const resolvedPassword = profile.fields.password?.trim()
    ? expandDynamicMacros(profile.fields.password.trim(), hostname)
    : undefined;
  const effectiveProfileFields =
    resolvedPassword !== undefined && resolvedPassword !== profile.fields.password
      ? { ...profile.fields, password: resolvedPassword }
      : profile.fields;

  const assignments: FillAssignment[] = [];
  for (const field of targetFields) {
    let rawValue = '';
    if (field.kind === 'custom' && field.customFieldId) {
      rawValue = profile.customFields.find((cf) => cf.id === field.customFieldId)?.value?.trim() ?? '';
      if (!rawValue && field.fallbackKind) {
        rawValue = getValueFromFields(effectiveProfileFields, { ...field, kind: field.fallbackKind }, existingDomPassword);
      }
    } else {
      rawValue = getValueFromFields(effectiveProfileFields, field, existingDomPassword);
    }

    const expanded = rawValue ? expandDynamicMacros(rawValue, hostname) : '';
    const adapted = adaptValueForElement(field, expanded);
    if (!adapted) continue;
    assignments.push({
      field,
      value: adapted,
      maskedPreview: maskForPreview(field.kind, adapted),
    });
  }

  return assignments;
}

function getCardValueForField(field: DetectedField, card: SandboxPaymentCard): string {
  switch (field.kind) {
    case 'cardNumber':
      return formatCardNumberForElement(card.cardNumber, card.brand, field.element);
    case 'cardHolder':
      return card.cardHolder;
    case 'cardExpiry':
      return formatCardExpiryForElement(card.expiryMonth, card.expiryYearShort, card.expiryYearFull, field.element);
    case 'cardExpiryMonth':
      return card.expiryMonth;
    case 'cardExpiryYear':
      return formatCardYearForElement(card.expiryYearShort, card.expiryYearFull, field.element);
    case 'cardCvc':
      return card.cvc;
    default:
      return '';
  }
}

/**
 * Lập kế hoạch điền thẻ thanh toán kiểm thử FakeXYZ / Sandbox:
 * - Điền đầy đủ các ô thẻ (Số thẻ Luhn, Chủ thẻ, MM/YY hoặc Tháng/Năm, CVV/CID).
 * - Nếu có `personaFallback`, tự điền kèm các trường địa chỉ thanh toán (Billing Country / ZIP / Address) trong cùng biểu mẫu.
 */
export function buildPaymentCardAssignments(
  form: DetectedForm,
  card: SandboxPaymentCard,
  personaFallback?: SamplePersona,
  mode: 'form' | 'field' = 'form',
): FillAssignment[] {
  const targetFields = mode === 'field' ? [form.activeField] : form.fields;
  const assignments: FillAssignment[] = [];

  for (const field of targetFields) {
    if (isPaymentFieldKind(field.kind)) {
      const value = getCardValueForField(field, card);
      if (!value) continue;
      assignments.push({
        field,
        value,
        maskedPreview: value,
      });
      continue;
    }

    if (personaFallback && mode === 'form') {
      const effectiveField =
        field.kind === 'custom' && field.fallbackKind
          ? { ...field, kind: field.fallbackKind }
          : field;
      if (effectiveField.kind === 'custom') continue;
      const rawValue = getValueFromFields(personaFallback.fields, effectiveField);
      const adapted = adaptValueForElement(effectiveField, rawValue);
      if (!adapted) continue;
      assignments.push({
        field,
        value: adapted,
        maskedPreview: maskForPreview(effectiveField.kind, adapted),
      });
    }
  }

  return assignments;
}

/**
 * Lập kế hoạch giá trị sẽ điền từ bộ Dữ liệu mẫu FakeXYZ (bao gồm cả thẻ kiểm thử Luhn nếu form có ô thẻ).
 */
export function buildSampleAssignments(
  form: DetectedForm,
  persona: SamplePersona,
  mode: 'form' | 'field',
  useAliasEmail = false,
): FillAssignment[] {
  const targetFields = mode === 'field' ? [form.activeField] : form.fields;
  const assignments: FillAssignment[] = [];

  for (const field of targetFields) {
    if (isPaymentFieldKind(field.kind)) {
      const cardVal = getCardValueForField(field, persona.paymentCard);
      if (!cardVal) continue;
      assignments.push({
        field,
        value: cardVal,
        maskedPreview: cardVal,
      });
      continue;
    }

    const effectiveField =
      field.kind === 'custom' && field.fallbackKind
        ? { ...field, kind: field.fallbackKind }
        : field;
    if (effectiveField.kind === 'custom') continue;
    let rawValue = getValueFromFields(persona.fields, effectiveField);
    if ((effectiveField.kind === 'email' || effectiveField.kind === 'loginIdentifier') && useAliasEmail && persona.aliasEmail) {
      rawValue = persona.aliasEmail;
    }
    const adapted = adaptValueForElement(effectiveField, rawValue);
    if (!adapted) continue;
    assignments.push({
      field,
      value: adapted,
      maskedPreview: maskForPreview(effectiveField.kind, adapted),
    });
  }

  return assignments;
}

/**
 * Lập kế hoạch riêng cho thao tác "Đề xuất mật khẩu mạnh":
 * - Tự điền đồng thời ô Mật khẩu mới (`password`) và Xác nhận mật khẩu (`confirmPassword`).
 * - TUYỆT ĐỐI KHÔNG ghi đè mật khẩu ngẫu nhiên mới vào ô `currentPassword` (Mật khẩu hiện tại).
 * - Nếu form có `currentPassword` đang trống và có sẵn `currentProfilePassword`, điền mật khẩu cũ vào ô đó.
 */
export function buildStrongPasswordAssignments(
  form: DetectedForm,
  generatedPassword: string,
  currentProfilePassword?: string,
): FillAssignment[] {
  const assignments: FillAssignment[] = [];

  const currentField = form.fields.find((f) => f.kind === 'currentPassword');
  if (currentField && currentProfilePassword?.trim() && !currentField.element.value) {
    const oldPwd = currentProfilePassword.trim();
    assignments.push({
      field: currentField,
      value: oldPwd,
      maskedPreview: maskForPreview('currentPassword', oldPwd),
    });
  }

  const newTargets = form.fields.filter(
    (f) => f.kind === 'password' || f.kind === 'confirmPassword',
  );
  const effectiveTargets =
    newTargets.length > 0
      ? newTargets
      : form.activeField.kind !== 'currentPassword'
        ? [form.activeField]
        : [];

  for (const field of effectiveTargets) {
    assignments.push({
      field,
      value: generatedPassword,
      maskedPreview: maskForPreview(field.kind, generatedPassword),
    });
  }

  return assignments;
}

/**
 * Ghi giá trị vào phần tử form tương thích với React (16-19), Vue v-model, Angular, AntD/MUI và HTML thuần.
 * Trả về `true` nếu áp dụng thành công, hoặc `false` nếu `<select>` / Custom Combobox chưa nạp kịp option (dùng cho cascade bất đồng bộ).
 */
export function setNativeControlValue(
  el: FillableElement,
  value: string,
  kind?: FieldKind,
): boolean {
  if (el instanceof HTMLButtonElement && el.getAttribute('role') === 'combobox') {
    delete el.dataset.afbMatched;
    el.dispatchEvent(
      new CustomEvent('afb:set-value', {
        detail: { value, kind },
        bubbles: true,
      }),
    );
    if (el.dataset.afbMatched === 'false') {
      return false;
    }
    return true;
  }

  const previousValue = el.value;

  if (el instanceof HTMLSelectElement) {
    const matchedOption = Array.from(el.options).find((opt) =>
      matchesSelectOption(opt.value, opt.textContent ?? '', value, kind),
    );
    if (!matchedOption) {
      return false;
    }
    const selectSetter = Object.getOwnPropertyDescriptor(
      HTMLSelectElement.prototype,
      'value',
    )?.set;
    if (selectSetter) {
      selectSetter.call(el, matchedOption.value);
    } else {
      el.value = matchedOption.value;
    }
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    if (typeof document !== 'undefined' && document.activeElement !== el) {
      el.dispatchEvent(new FocusEvent('blur', { bubbles: false }));
    }
    return true;
  }

  const proto =
    el instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;
  const nativeSetter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;

  if (nativeSetter) {
    nativeSetter.call(el, value);
  } else {
    el.value = value;
  }

  // Đồng bộ _valueTracker của React để sự kiện input kế tiếp chắc chắn cập nhật state controlled input
  const tracked = el as ReactTrackedInput;
  if (tracked._valueTracker) {
    tracked._valueTracker.setValue(previousValue);
  }

  const inputEvent =
    typeof InputEvent !== 'undefined'
      ? new InputEvent('input', { bubbles: true, cancelable: true, inputType: 'insertText', data: value })
      : new Event('input', { bubbles: true, cancelable: true });
  el.dispatchEvent(inputEvent);
  el.dispatchEvent(new Event('change', { bubbles: true, cancelable: true }));

  // Phát sự kiện blur nhẹ cho các ô anh em không đang focus để React Hook Form / Formik / AntD xóa cảnh báo đỏ tức thì
  if (typeof document !== 'undefined' && document.activeElement !== el) {
    el.dispatchEvent(new FocusEvent('blur', { bubbles: false }));
  }
  return true;
}

let activeCascadeCleanup: (() => void) | null = null;

function readControlCurrentValue(el: FillableElement): string {
  return el instanceof HTMLButtonElement ? el.dataset.value ?? '' : el.value;
}

/**
 * Áp dụng danh sách gán giá trị vào DOM và trả về snapshot để hỗ trợ Hoàn tác (Undo) 1 lần bấm.
 * Tích hợp bộ theo dõi bất đồng bộ (Async Cascading Select Engine):
 * - Nếu ô `<select>` hoặc Custom Combobox phụ thuộc (ví dụ Quận/Huyện, Phường/Xã, Bang) chưa có tùy chọn ngay lúc điền
 *   vì trang web đang chờ API sau khi chọn Tỉnh/Quốc gia, engine sẽ lắng nghe MutationObserver tối đa 2.6 giây
 *   và tự hoàn tất ngay khi danh sách tùy chọn xuất hiện.
 */
export function applyFillAssignments(
  assignments: readonly FillAssignment[],
  options?: { cascadeTimeoutMs?: number; onCascadeSettled?: (count: number) => void },
): FillSnapshotItem[] {
  if (activeCascadeCleanup) {
    activeCascadeCleanup();
    activeCascadeCleanup = null;
  }

  const snapshot: FillSnapshotItem[] = [];
  const pendingCascade: Array<{ assignment: FillAssignment; previousValue: string }> = [];

  for (const item of assignments) {
    const prev = readControlCurrentValue(item.field.element);
    const applied = setNativeControlValue(item.field.element, item.value, item.field.kind);
    if (applied) {
      snapshot.push({
        element: item.field.element,
        previousValue: prev,
      });
    } else {
      pendingCascade.push({
        assignment: item,
        previousValue: prev,
      });
    }
  }

  if (
    pendingCascade.length > 0 &&
    typeof MutationObserver !== 'undefined' &&
    typeof window !== 'undefined'
  ) {
    const timeoutMs = options?.cascadeTimeoutMs ?? 2600;
    const observeRoot =
      pendingCascade[0].assignment.field.element.closest('form, .afb-form-scope, [role="dialog"]') ??
      document.body;

    let settledCount = 0;
    let timerId: number | null = null;

    const cleanup = () => {
      observer.disconnect();
      if (timerId !== null) {
        window.clearTimeout(timerId);
        timerId = null;
      }
      if (activeCascadeCleanup === cleanup) {
        activeCascadeCleanup = null;
      }
    };

    const flushPending = () => {
      let progressed = true;
      while (progressed && pendingCascade.length > 0) {
        progressed = false;
        for (let i = 0; i < pendingCascade.length; i += 1) {
          const entry = pendingCascade[i];
          const el = entry.assignment.field.element;
          if (!el.isConnected) {
            pendingCascade.splice(i, 1);
            i -= 1;
            continue;
          }
          const ok = setNativeControlValue(el, entry.assignment.value, entry.assignment.field.kind);
          if (ok) {
            snapshot.push({
              element: el,
              previousValue: entry.previousValue,
            });
            pendingCascade.splice(i, 1);
            i -= 1;
            settledCount += 1;
            progressed = true;
          }
        }
      }
      if (settledCount > 0 && pendingCascade.length === 0) {
        options?.onCascadeSettled?.(settledCount);
        cleanup();
      }
    };

    const observer = new MutationObserver(() => {
      flushPending();
    });

    if (observeRoot) {
      observer.observe(observeRoot, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['disabled', 'data-options-version'],
      });
      timerId = window.setTimeout(() => {
        if (settledCount > 0) {
          options?.onCascadeSettled?.(settledCount);
        }
        cleanup();
      }, timeoutMs);
      activeCascadeCleanup = cleanup;
    }
  }

  return snapshot;
}

export function restoreFillSnapshot(snapshot: readonly FillSnapshotItem[]): void {
  if (activeCascadeCleanup) {
    activeCascadeCleanup();
    activeCascadeCleanup = null;
  }
  for (const item of snapshot) {
    if (item.element.isConnected) {
      setNativeControlValue(item.element, item.previousValue);
    }
  }
}
