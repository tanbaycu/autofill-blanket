import type { AIPageContextSnapshot, AISettings } from '../ai/types.js';

export type { AIProvider, AISettings } from '../ai/types.js';

/**
 * Các loại trường dữ liệu chuẩn mà bộ nhận diện có thể ánh xạ trực tiếp từ hồ sơ người dùng.
 */
export type CardBrand = 'visa' | 'mastercard' | 'amex' | 'jcb';

export type PaymentScenarioId =
  | CardBrand
  | 'declined'
  | 'insufficient'
  | 'auth3ds'
  | 'expired';

export type PaymentScenarioOutcome = 'success' | 'declined' | 'insufficient' | 'auth3ds' | 'expired';

export type SampleLocale = 'vi' | 'us' | 'uk' | 'jp' | 'en';
export type UILanguage = 'vi' | 'en';

export type StandardFieldKind =
  | 'username'
  | 'email'
  | 'password'
  | 'fullName'
  | 'firstName'
  | 'lastName'
  | 'gender'
  | 'phone'
  | 'birthDate'
  | 'company'
  | 'jobTitle'
  | 'taxId'
  | 'identityId'
  | 'address'
  | 'district'
  | 'ward'
  | 'city'
  | 'country'
  | 'postalCode'
  | 'website'
  | 'bio';

export type PaymentFieldKind =
  | 'cardNumber'
  | 'cardHolder'
  | 'cardExpiry'
  | 'cardExpiryMonth'
  | 'cardExpiryYear'
  | 'cardCvc';

/**
 * Bao gồm thêm:
 * - currentPassword: mật khẩu hiện tại trong form Đổi mật khẩu (tách biệt với mật khẩu mới).
 * - confirmPassword: tự đồng bộ khớp với ô password trong cùng biểu mẫu.
 * - loginIdentifier: ô gộp kiểu "Email hoặc Số điện thoại / Tên đăng nhập".
 * - PaymentFieldKind: các ô thẻ thanh toán kiểm thử (chỉ điền bằng thẻ Sandbox / FakeXYZ).
 * - custom: khớp từ khóa do người dùng tự khai báo.
 */
export type FieldKind =
  | StandardFieldKind
  | PaymentFieldKind
  | 'birthDay'
  | 'birthMonth'
  | 'birthYear'
  | 'currentPassword'
  | 'confirmPassword'
  | 'loginIdentifier'
  | 'custom';

export interface SandboxPaymentCard {
  brand: CardBrand;
  scenarioId?: PaymentScenarioId;
  scenarioOutcome?: PaymentScenarioOutcome;
  label: string;
  cardNumber: string;
  formattedNumber: string;
  cardHolder: string;
  expiryMonth: string;
  expiryYearShort: string;
  expiryYearFull: string;
  expiryFormatted: string;
  cvc: string;
}

export type FillableElement =
  | HTMLInputElement
  | HTMLTextAreaElement
  | HTMLSelectElement
  | HTMLButtonElement
  | HTMLElement;

export interface CustomFieldRule {
  id: string;
  label: string;
  keywords: string[];
  value: string;
}

export interface Profile {
  id: string;
  name: string;
  subtitle: string;
  isDefault: boolean;
  preferredDomains?: string[];
  fields: Partial<Record<StandardFieldKind, string>>;
  customFields: CustomFieldRule[];
  updatedAt: number;
}

export interface SampleSettings {
  baseEmailForAlias: string;
  passwordLength: number;
  includeSymbols: boolean;
  locale: SampleLocale;
  autoCopyGeneratedPassword: boolean;
  enablePaymentSandbox: boolean;
  defaultCardBrand: CardBrand;
}

export interface SiteFieldBinding {
  id: string;
  hostname: string;
  selectorKey: string;
  fieldLabel: string;
  targetKind: StandardFieldKind;
  createdAt: number;
}

export interface ExtensionSettings {
  enabled: boolean;
  autoPopupOnFocus: boolean;
  showInlineIcon: boolean;
  fillModeDefault: 'form' | 'field';
  preserveExistingValues: boolean;
  promptSaveOnSubmit: boolean;
  disabledDomains: string[];
  autoFillDomains: string[];
  siteBindings: SiteFieldBinding[];
  theme: 'system' | 'light' | 'dark';
  uiLanguage: UILanguage;
}

export interface ExtensionState {
  version: number;
  profiles: Profile[];
  sampleSettings: SampleSettings;
  aiSettings: AISettings;
  settings: ExtensionSettings;
}

export interface FieldSignals {
  tagName: string;
  type: string;
  autocomplete: string;
  name: string;
  id: string;
  placeholder: string;
  ariaLabel: string;
  labelText: string;
  surroundingText: string;
  role: string;
  maxLength: number;
  inputMode?: string;
  pattern?: string;
  isSplitOtpBox?: boolean;
  hasPasswordSiblingBefore?: boolean;
  hasNewPasswordInForm?: boolean;
}

export interface ClassificationResult {
  kind: FieldKind | 'excluded' | 'unknown';
  customFieldId?: string;
  fallbackKind?: StandardFieldKind;
  confidence: number;
  reason: string;
  labelText: string;
}

export interface DetectedField {
  element: FillableElement;
  kind: FieldKind;
  customFieldId?: string;
  fallbackKind?: StandardFieldKind;
  labelText: string;
  confidence: number;
  reason: string;
}

export interface DetectedForm {
  container: HTMLElement;
  fields: DetectedField[];
  activeField: DetectedField;
}

export interface SamplePersona {
  id: string;
  displayName: string;
  fields: Record<StandardFieldKind, string>;
  aliasEmail: string | null;
  paymentCard: SandboxPaymentCard;
}

export interface FillAssignment {
  field: DetectedField;
  value: string;
  maskedPreview: string;
}

export interface FillSnapshotItem {
  element: FillableElement;
  previousValue: string;
  previousChecked?: boolean;
}

export type ExtensionMessage =
  | { type: 'FILL_ACTIVE_FORM'; profileId?: string }
  | { type: 'FILL_SAMPLE_FORM'; samplePayload?: SamplePersona }
  | {
      type: 'FILL_PAYMENT_CARD';
      brand?: CardBrand;
      scenario?: PaymentScenarioId;
      cardPayload?: SandboxPaymentCard;
      samplePayload?: SamplePersona;
    }
  | { type: 'AI_FILL_TRIGGER' }
  | {
      type: 'AI_FILL_REQUEST';
      snapshot: AIPageContextSnapshot;
      profileId?: string;
    }
  | { type: 'AI_TEST_CONNECTION'; aiSettings: AISettings }
  | { type: 'OPEN_SLASH_PALETTE' }
  | { type: 'BIND_CONTEXT_FIELD'; targetKind: StandardFieldKind | 'clear' }
  | { type: 'CLEAR_ACTIVE_FORM' }
  | { type: 'TOGGLE_XRAY_MODE' }
  | { type: 'CAPTURE_ACTIVE_FORM'; profileName?: string }
  | { type: 'TOGGLE_POPOVER' }
  | { type: 'GET_PAGE_STATUS' }
  | { type: 'UPDATE_BADGE'; fillableCount: number; hasPaymentFields: boolean }
  | { type: 'OPEN_OPTIONS'; tab?: string };

export interface PageStatusResponse {
  hostname: string;
  fillableCount: number;
  hasPaymentFields: boolean;
  isDisabledOnDomain: boolean;
  xrayActive?: boolean;
}
