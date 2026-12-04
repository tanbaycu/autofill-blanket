import { normalizeSignalText } from '../detector/fieldPatterns.js';
import type {
  DetectedField,
  DetectedForm,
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
  matchesAdministrativeOption,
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
): FillAssignment[] {
  const targetFields = mode === 'field' ? [form.activeField] : form.fields;

  // Nếu điền riêng ô xác nhận mật khẩu và ô mật khẩu phía trên đã có sẵn nội dung, ưu tiên khớp theo ô đó
  const domPasswordField = form.fields.find((f) => f.kind === 'password');
  const existingDomPassword =
    mode === 'field' && domPasswordField && domPasswordField.element.value
      ? domPasswordField.element.value
      : undefined;

  const assignments: FillAssignment[] = [];
  for (const field of targetFields) {
    let rawValue = '';
    if (field.kind === 'custom' && field.customFieldId) {
      rawValue = profile.customFields.find((cf) => cf.id === field.customFieldId)?.value?.trim() ?? '';
      if (!rawValue && field.fallbackKind) {
        rawValue = getValueFromFields(profile.fields, { ...field, kind: field.fallbackKind }, existingDomPassword);
      }
    } else {
      rawValue = getValueFromFields(profile.fields, field, existingDomPassword);
    }

    const adapted = adaptValueForElement(field, rawValue);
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
 */
export function setNativeControlValue(el: FillableElement, value: string): void {
  if (el instanceof HTMLButtonElement && el.getAttribute('role') === 'combobox') {
    el.dispatchEvent(new CustomEvent('afb:set-value', { detail: value, bubbles: true }));
    return;
  }

  const previousValue = el.value;

  if (el instanceof HTMLSelectElement) {
    const matchedOption = Array.from(el.options).find(
      (opt) =>
        matchesAdministrativeOption(opt.value, value) ||
        matchesAdministrativeOption(opt.textContent ?? '', value),
    );
    if (matchedOption) {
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
    }
    return;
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
}

/**
 * Áp dụng danh sách gán giá trị vào DOM và trả về snapshot để hỗ trợ tính năng Hoàn tác (Undo) 1 lần bấm.
 */
export function applyFillAssignments(assignments: readonly FillAssignment[]): FillSnapshotItem[] {
  const snapshot: FillSnapshotItem[] = [];

  for (const item of assignments) {
    const prev =
      item.field.element instanceof HTMLButtonElement
        ? item.field.element.dataset.value ?? ''
        : item.field.element.value;
    snapshot.push({
      element: item.field.element,
      previousValue: prev,
    });
    setNativeControlValue(item.field.element, item.value);
  }

  return snapshot;
}

export function restoreFillSnapshot(snapshot: readonly FillSnapshotItem[]): void {
  for (const item of snapshot) {
    if (item.element.isConnected) {
      setNativeControlValue(item.element, item.previousValue);
    }
  }
}
