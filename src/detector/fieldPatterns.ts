import { removeVietnameseDiacritics } from '../shared/generator.js';
import type {
  ClassificationResult,
  CustomFieldRule,
  FieldSignals,
  PaymentFieldKind,
  SiteFieldBinding,
  StandardFieldKind,
} from '../shared/types.js';

export interface ClassifyOptions {
  enablePaymentSandbox?: boolean;
  hostname?: string;
  siteBindings?: readonly SiteFieldBinding[];
}

/**
 * Chuẩn hóa chuỗi tín hiệu DOM về dạng chữ thường không dấu để khớp đồng nhất
 * cả tiếng Việt có dấu, không dấu lẫn tiếng Anh.
 */
export function normalizeSignalText(raw: string): string {
  return removeVietnameseDiacritics(raw)
    .toLowerCase()
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const NON_TEXT_INPUT_TYPES = new Set([
  'hidden',
  'submit',
  'button',
  'reset',
  'checkbox',
  'radio',
  'file',
  'image',
  'range',
  'color',
]);

/**
 * Danh sách loại trừ cứng: OTP, Captcha, 2FA, Mã xác nhận.
 * Chặn các mẫu "nhập mã" nói chung nhưng chừa các cụm có nghĩa hợp lệ như "nhập mã số thuế", "nhập mã bưu chính".
 */
const OTP_CAPTCHA_PATTERNS: RegExp[] = [
  /\bma xac nhan\b/,
  /\bma xac thuc\b/,
  /\bma bao mat\b/,
  /\bma kiem tra\b/,
  /\bma kich hoat\b/,
  /\bma otp\b/,
  /\botp\b/,
  /\bcaptcha\b/,
  /\bverification code\b/,
  /\bverify code\b/,
  /\bsecurity code\b/,
  /\bconfirmation code\b/,
  /\bemail code\b/,
  /\bsms code\b/,
  /\bauth code\b/,
  /\b2fa\b/,
  /\btotp\b/,
  /\bone time code\b/,
  /\bdoi hinh anh\b/,
  /\bdoi ma khac\b/,
  /\bverification image\b/,
  /\bgui ma xac nhan\b/,
  /\bsend verification\b/,
  /\bnhap ma\b(?!\s+(?:so thue|buu chinh|buu dien|sinh vien|nhan vien|nhan su|dinh danh|giam gia|khuyen mai))/,
];

/**
 * Mã PIN ngân hàng / ví điện tử LUÔN bị chặn cứng tuyệt đối ở mọi chế độ.
 */
const BANK_PIN_PATTERNS: RegExp[] = [
  /\bma pin\b/,
  /\bpin code\b/,
  /\bbank pin\b/,
  /\bwallet pin\b/,
  /\batm pin\b/,
  /\bpin vi\b/,
];

/**
 * Các mẫu ô thẻ thanh toán kiểm thử (FakeXYZ / Sandbox):
 * Khi bật `enablePaymentSandbox`, trả về các loại trường `card*` riêng biệt (chỉ điền bằng thẻ Sandbox,
 * không bao giờ điền bằng Hồ sơ cá nhân). Khi tắt, chặn cứng `excluded`.
 */
const CARD_NUMBER_PATTERNS: RegExp[] = [
  /\bso the\b/,
  /\bcard number\b/,
  /\bcard no\b/,
  /\bcredit card\b/,
  /\bdebit card\b/,
  /\bcc number\b/,
  /\bcardnumber\b/,
];

const CARD_HOLDER_PATTERNS: RegExp[] = [
  /\bten chu the\b/,
  /\bten in tren the\b/,
  /\bchu the\b/,
  /\bname on card\b/,
  /\bcardholder\b/,
  /\bcard holder\b/,
  /\bcc name\b/,
];

const CARD_EXPIRY_MONTH_PATTERNS: RegExp[] = [
  /\bthang het han\b/,
  /\bexp month\b/,
  /\bexpiry month\b/,
  /\bexpiration month\b/,
  /\bcc exp month\b/,
];

const CARD_EXPIRY_YEAR_PATTERNS: RegExp[] = [
  /\bnam het han\b/,
  /\bexp year\b/,
  /\bexpiry year\b/,
  /\bexpiration year\b/,
  /\bcc exp year\b/,
];

const CARD_EXPIRY_PATTERNS: RegExp[] = [
  /\bngay het han\b/,
  /\bhan the\b/,
  /\bexpiry date\b/,
  /\bexpiration date\b/,
  /\bvalid thru\b/,
  /\bmm\s*\/\s*yy\b/,
  /\bmm\s*\/\s*yyyy\b/,
  /\bcc exp\b/,
];

const CARD_CVC_PATTERNS: RegExp[] = [
  /\bcvv\b/,
  /\bcvc\b/,
  /\bcard security\b/,
  /\bma cvv\b/,
  /\bma cvc\b/,
  /\bma bao mat the\b/,
  /\bcc csc\b/,
];

const COUNTRY_PATTERNS: RegExp[] = [
  /\bquoc gia\b/,
  /\bcountry\b/,
  /\bnation\b/,
];

const SEARCH_COUPON_PATTERNS: RegExp[] = [
  /\btim kiem\b/,
  /\btra cuu\b/,
  /\bsearch\b/,
  /\bfilter\b/,
  /\bma giam gia\b/,
  /\bcoupon\b/,
  /\bvoucher\b/,
  /\bpromo code\b/,
  /\bma khuyen mai\b/,
];

/**
 * Chặn các ô không phải dữ liệu cá nhân (tài khoản ngân hàng, số tiền, số lượng, tên sản phẩm, mã đơn hàng)
 * và các ô chat / bình luận / AI prompt / trình soạn code để không bao giờ bật gợi ý gây phiền ngoài đời thực.
 */
const NON_PERSONAL_COMMERCE_PATTERNS: RegExp[] = [
  /\bso tai khoan\b/,
  /\btai khoan ngan hang\b/,
  /\bbank account\b/,
  /\biban\b/,
  /\bswift code\b/,
  /\brouting number\b/,
  /\bso tien\b/,
  /\bgia ban\b/,
  /\bdon gia\b/,
  /\bamount\b/,
  /\bprice\b/,
  /\bso luong\b/,
  /\bquantity\b/,
  /\bqty\b/,
  /\bten san pham\b/,
  /\bproduct name\b/,
  /\bten cua hang\b/,
  /\bshop name\b/,
  /\bstore name\b/,
  /\bten du an\b/,
  /\bproject name\b/,
  /\bten khoa hoc\b/,
  /\bma don hang\b/,
  /\border id\b/,
  /\btracking number\b/,
];

const CHAT_CODE_EDITOR_PATTERNS: RegExp[] = [
  /\bprompt\b/,
  /\bask anything\b/,
  /\bhoi bat cu\b/,
  /\bchat\b/,
  /\bbinh luan\b/,
  /\bcomment\b/,
  /\btra loi\b/,
  /\breply\b/,
  /\btin nhan\b/,
  /\bcommit message\b/,
  /\bmarkdown\b/,
  /\bcode editor\b/,
  /\bsql\b/,
  /\bjson\b/,
  /\bnoi dung bai viet\b/,
  /\btieu de bai viet\b/,
];

const CURRENT_PASSWORD_PATTERNS: RegExp[] = [
  /\bmat khau hien tai\b/,
  /\bmat khau cu\b/,
  /\bcurrent password\b/,
  /\bold password\b/,
  /\bexisting password\b/,
  /\bcurrent pass\b/,
  /\bold pass\b/,
  /\bcurrentpassword\b/,
  /\boldpassword\b/,
];

const NEW_PASSWORD_PATTERNS: RegExp[] = [
  /\bmat khau moi\b/,
  /\btao mat khau\b/,
  /\bnew password\b/,
  /\bcreate password\b/,
  /\bnewpassword\b/,
];

const CONFIRM_PASSWORD_PATTERNS: RegExp[] = [
  /\bxac nhan mat khau\b/,
  /\bnhap lai mat khau\b/,
  /\bgo lai mat khau\b/,
  /\bconfirm password\b/,
  /\bconfirm pass\b/,
  /\bretype password\b/,
  /\brepeat password\b/,
  /\bre enter password\b/,
  /\bpassword confirmation\b/,
  /\bpassword confirm\b/,
  /\bconfirm new password\b/,
  /\bmat khau xac nhan\b/,
  /\bconfirmpassword\b/,
  /\brepassword\b/,
  /\bpwd2\b/,
];

const PASSWORD_PATTERNS: RegExp[] = [
  /\bmat khau\b/,
  /\bpassword\b/,
  /\bpasswd\b/,
  /\bpasscode\b/,
  /\bpwd\b/,
];

/**
 * Các ô đăng nhập gộp nhiều loại định danh (ví dụ "Email hoặc Số điện thoại", "Tên đăng nhập / Email").
 */
const LOGIN_IDENTIFIER_PATTERNS: RegExp[] = [
  /\bemail\s*(?:hoac|\/|\bor\b)\s*(?:so dien thoai|dien thoai|sdt|phone|mobile|ten dang nhap|ten nguoi dung|username|tai khoan)\b/,
  /\b(?:ten dang nhap|ten nguoi dung|tai khoan|username|so dien thoai|sdt|phone)\s*(?:hoac|\/|\bor\b)\s*(?:email|e mail|so dien thoai|sdt|phone)\b/,
  /\blogin identifier\b/,
];

const EMAIL_PATTERNS: RegExp[] = [
  /\bdia chi email\b/,
  /\bthu dien tu\b/,
  /\be mail\b/,
  /\bemail\b/,
  /\bmail\b/,
];

const USERNAME_PATTERNS: RegExp[] = [
  /\bten nguoi dung\b/,
  /\bten dang nhap\b/,
  /\bten tai khoan\b/,
  /\btai khoan\b/,
  /\busername\b/,
  /\buser name\b/,
  /\blogin name\b/,
  /\blogin id\b/,
  /\buser id\b/,
  /\bnickname\b/,
  /\bhandle\b/,
  /\baccount\b/,
];

const PHONE_PATTERNS: RegExp[] = [
  /\bso dien thoai\b/,
  /\bdien thoai\b/,
  /\bsdt\b/,
  /\bdi dong\b/,
  /\bphone\b/,
  /\bmobile\b/,
  /\btelephone\b/,
  /\btel\b/,
  /\bhotline\b/,
];

const FULL_NAME_PATTERNS: RegExp[] = [
  /\bho va ten\b/,
  /\bho ten\b/,
  /\bten day du\b/,
  /\bten nguoi nhan\b/,
  /\bnguoi nhan\b/,
  /\bfull name\b/,
  /\bfullname\b/,
  /\byour name\b/,
  /\bdisplay name\b/,
  /\bten cua ban\b/,
];

const FIRST_NAME_PATTERNS: RegExp[] = [
  /\bfirst name\b/,
  /\bfirstname\b/,
  /\bgiven name\b/,
  /\bten goi\b/,
  /^ten(?:\s*\*)?$/,
];

const LAST_NAME_PATTERNS: RegExp[] = [
  /\blast name\b/,
  /\blastname\b/,
  /\bfamily name\b/,
  /\bsurname\b/,
  /\bho va ten dem\b/,
  /^ho(?:\s*\*)?$/,
];

const GENDER_PATTERNS: RegExp[] = [
  /\bgioi tinh\b/,
  /\bgender\b/,
  /\bsex\b/,
];

const BIRTH_DAY_PATTERNS: RegExp[] = [
  /\bngay sinh\s*\(?ngay\)?\b/,
  /\bbirth day\b/,
  /\bbirthday day\b/,
  /\bbday day\b/,
  /\bdob day\b/,
  /^ngay(?:\s*\*)?$/,
];

const BIRTH_MONTH_PATTERNS: RegExp[] = [
  /\bthang sinh\b/,
  /\bbirth month\b/,
  /\bbday month\b/,
  /\bdob month\b/,
  /^thang(?:\s*\*)?$/,
];

const BIRTH_YEAR_PATTERNS: RegExp[] = [
  /\bnam sinh\b/,
  /\bbirth year\b/,
  /\bbday year\b/,
  /\bdob year\b/,
  /^nam(?:\s*\*)?$/,
];

const BIRTH_DATE_PATTERNS: RegExp[] = [
  /\bngay sinh\b/,
  /\bsinh nhat\b/,
  /\bbirthday\b/,
  /\bbirth date\b/,
  /\bdate of birth\b/,
  /\bdob\b/,
];

const TAX_ID_PATTERNS: RegExp[] = [
  /\bma so thue\b/,
  /\bmst\b/,
  /\btax id\b/,
  /\btax code\b/,
  /\btax number\b/,
  /\bvat number\b/,
  /\bvat id\b/,
  /\btaxid\b/,
];

const IDENTITY_ID_PATTERNS: RegExp[] = [
  /\bso cccd\b/,
  /\bcan cuoc cong dan\b/,
  /\bcan cuoc\b/,
  /\bcccd\b/,
  /\bcmnd\b/,
  /\bchung minh nhan dan\b/,
  /\bso dinh danh\b/,
  /\bso ho chieu\b/,
  /\bpassport\b/,
  /\bnational id\b/,
  /\bcitizen id\b/,
  /\bidentity number\b/,
  /\bidentity id\b/,
];

const JOB_TITLE_PATTERNS: RegExp[] = [
  /\bchuc danh\b/,
  /\bchuc vu\b/,
  /\bnghe nghiep\b/,
  /\bvi tri ung tuyen\b/,
  /\bvi tri cong viec\b/,
  /\bphong ban\b/,
  /\bjob title\b/,
  /\bjobtitle\b/,
  /\boccupation\b/,
  /\bposition\b/,
  /\bdepartment\b/,
];

const COMPANY_PATTERNS: RegExp[] = [
  /\bcong ty\b/,
  /\bto chuc\b/,
  /\bdoanh nghiep\b/,
  /\bdon vi\b/,
  /\bcompany\b/,
  /\borganization\b/,
  /\bemployer\b/,
  /\bworkplace\b/,
];

const POSTAL_CODE_PATTERNS: RegExp[] = [
  /\bma buu chinh\b/,
  /\bma buu dien\b/,
  /\bpostal code\b/,
  /\bzip code\b/,
  /\bpostcode\b/,
  /\bzipcode\b/,
  /\bzip\b/,
];

const WARD_PATTERNS: RegExp[] = [
  /\bphuong xa\b/,
  /\bphuong \/ xa\b/,
  /\bxa phuong\b/,
  /\bthi tran\b/,
  /\bward\b/,
  /\bcommune\b/,
  /\bphuong\b/,
];

const DISTRICT_PATTERNS: RegExp[] = [
  /\bquan huyen\b/,
  /\bquan \/ huyen\b/,
  /\bhuyen quan\b/,
  /\bthi xa\b/,
  /\bdistrict\b/,
  /\bsuburb\b/,
  /\bquan\b/,
];

const CITY_PATTERNS: RegExp[] = [
  /\btinh thanh\b/,
  /\bthanh pho\b/,
  /\btinh \/ thanh pho\b/,
  /\bcity\b/,
  /\bprovince\b/,
  /\bstate\b/,
];

const ADDRESS_PATTERNS: RegExp[] = [
  /\bdia chi\b/,
  /\bso nha\b/,
  /\bduong\b/,
  /\bnoi o\b/,
  /\baddress\b/,
  /\bstreet\b/,
  /\bshipping\b/,
];

const WEBSITE_PATTERNS: RegExp[] = [
  /\bwebsite\b/,
  /\btrang web\b/,
  /\btrang ca nhan\b/,
  /\bportfolio\b/,
  /\bhomepage\b/,
  /\burl\b/,
];

const BIO_PATTERNS: RegExp[] = [
  /\bgioi thieu\b/,
  /\bghi chu\b/,
  /\bloi nhan\b/,
  /\bmo ta ban than\b/,
  /\bdelivery note\b/,
  /\bcover letter\b/,
  /\babout you\b/,
  /\bbio\b/,
  /\bnote\b/,
  /\bmessage\b/,
];

const AUTOCOMPLETE_MAP: Record<
  string,
  StandardFieldKind | PaymentFieldKind | 'birthDay' | 'birthMonth' | 'birthYear' | 'excluded'
> = {
  username: 'username',
  email: 'email',
  'current-password': 'password',
  'new-password': 'password',
  name: 'fullName',
  'given-name': 'firstName',
  'family-name': 'lastName',
  sex: 'gender',
  tel: 'phone',
  'tel-national': 'phone',
  bday: 'birthDate',
  'bday-day': 'birthDay',
  'bday-month': 'birthMonth',
  'bday-year': 'birthYear',
  organization: 'company',
  'organization-title': 'jobTitle',
  'street-address': 'address',
  'address-line1': 'address',
  'address-level3': 'district',
  'address-level2': 'city',
  'address-level1': 'city',
  country: 'country',
  'country-name': 'country',
  'postal-code': 'postalCode',
  url: 'website',
  'cc-name': 'cardHolder',
  'cc-number': 'cardNumber',
  'cc-exp': 'cardExpiry',
  'cc-exp-month': 'cardExpiryMonth',
  'cc-exp-year': 'cardExpiryYear',
  'cc-csc': 'cardCvc',
  'one-time-code': 'excluded',
  'transaction-amount': 'excluded',
};

const PAYMENT_FIELD_KINDS = new Set<string>([
  'cardNumber',
  'cardHolder',
  'cardExpiry',
  'cardExpiryMonth',
  'cardExpiryYear',
  'cardCvc',
]);

function detectPaymentFieldKind(acToken: string, primaryText: string): PaymentFieldKind | null {
  const mapped = acToken ? AUTOCOMPLETE_MAP[acToken] : undefined;
  if (mapped && PAYMENT_FIELD_KINDS.has(mapped)) {
    return mapped as PaymentFieldKind;
  }
  if (matchesAny(primaryText, CARD_CVC_PATTERNS)) return 'cardCvc';
  if (matchesAny(primaryText, CARD_NUMBER_PATTERNS)) return 'cardNumber';
  if (matchesAny(primaryText, CARD_HOLDER_PATTERNS)) return 'cardHolder';
  if (matchesAny(primaryText, CARD_EXPIRY_MONTH_PATTERNS)) return 'cardExpiryMonth';
  if (matchesAny(primaryText, CARD_EXPIRY_YEAR_PATTERNS)) return 'cardExpiryYear';
  if (matchesAny(primaryText, CARD_EXPIRY_PATTERNS)) return 'cardExpiry';
  return null;
}

function matchesAny(text: string, patterns: readonly RegExp[]): boolean {
  if (!text) return false;
  return patterns.some((pattern) => pattern.test(text));
}

function matchCustomField(
  combinedSignal: string,
  customFields: readonly CustomFieldRule[],
): CustomFieldRule | null {
  if (!combinedSignal || customFields.length === 0) return null;
  for (const rule of customFields) {
    for (const kw of rule.keywords) {
      const normalizedKw = normalizeSignalText(kw);
      if (normalizedKw.length >= 2 && combinedSignal.includes(normalizedKw)) {
        return rule;
      }
    }
  }
  return null;
}

/**
 * Kiểm tra xem tín hiệu của một ô có mang nghĩa "Mật khẩu mới" rõ ràng hay không
 * (dùng ở pha 1 trong formScanner để phân biệt form Đổi mật khẩu 3 ô với form Đăng nhập 1 ô).
 */
export function isExplicitNewPasswordSignal(signals: FieldSignals): boolean {
  const acToken = signals.autocomplete.trim().toLowerCase().split(/\s+/).pop() ?? '';
  if (acToken === 'new-password') return true;
  const primaryText = normalizeSignalText(
    [signals.labelText, signals.placeholder, signals.ariaLabel, signals.name, signals.id].join(' '),
  );
  return matchesAny(primaryText, NEW_PASSWORD_PATTERNS);
}

/**
 * Hàm phân loại thuần túy (không phụ thuộc DOM) dựa trên tín hiệu đã trích xuất.
 * Thứ tự ưu tiên chặt chẽ:
 * 1. Loại trừ kiểu input không nhập chữ, ô tìm kiếm, autocomplete bị chặn (OTP, thẻ thanh toán) và ô OTP tách ký tự.
 * 2. Loại trừ cứng thẻ thanh toán / CVV / Mã PIN ngân hàng.
 * 3. Trường tùy chỉnh do người dùng chủ động định nghĩa từ khóa.
 * 4. Phân loại thông minh 3 vai trò mật khẩu: currentPassword (mật khẩu cũ) vs password (mật khẩu đăng nhập/mới) vs confirmPassword.
 * 5. Loại trừ cứng OTP / Captcha / Mã xác nhận & Tìm kiếm / Mã giảm giá.
 * 6. Định danh gộp (Email / Username / SĐT), input type / autocomplete chuẩn và từ điển song ngữ Việt - Anh.
 */
export function classifySignals(
  signals: FieldSignals,
  customFields: readonly CustomFieldRule[] = [],
  options: ClassifyOptions = {},
): ClassificationResult {
  const enablePaymentSandbox = options.enablePaymentSandbox !== false;
  const inputType = signals.type.toLowerCase();
  const displayLabel =
    signals.labelText.trim() || signals.placeholder.trim() || signals.ariaLabel.trim() || signals.name.trim();

  if (signals.tagName === 'input' && NON_TEXT_INPUT_TYPES.has(inputType)) {
    return {
      kind: 'excluded',
      confidence: 1,
      reason: `Loại input không hỗ trợ điền văn bản (${inputType})`,
      labelText: displayLabel,
    };
  }

  if (inputType === 'search' || signals.role.toLowerCase() === 'searchbox') {
    return {
      kind: 'excluded',
      confidence: 1,
      reason: 'Ô tìm kiếm',
      labelText: displayLabel,
    };
  }

  const inputMode = (signals.inputMode ?? '').toLowerCase();
  if (
    signals.isSplitOtpBox ||
    (signals.maxLength === 1 &&
      (inputMode === 'numeric' || inputMode === 'decimal' || inputType === 'tel' || inputType === 'number'))
  ) {
    return {
      kind: 'excluded',
      confidence: 0.99,
      reason: 'Ô mã OTP tách ký tự',
      labelText: displayLabel || 'Mã OTP',
    };
  }

  const primaryText = normalizeSignalText(
    [signals.labelText, signals.placeholder, signals.ariaLabel, signals.name, signals.id].join(' '),
  );
  const fullContextText = normalizeSignalText(`${primaryText} ${signals.surroundingText}`);
  const acToken = signals.autocomplete.trim().toLowerCase().split(/\s+/).pop() ?? '';

  if (acToken && AUTOCOMPLETE_MAP[acToken] === 'excluded') {
    return {
      kind: 'excluded',
      confidence: 1,
      reason: `autocomplete="${acToken}"`,
      labelText: displayLabel,
    };
  }

  // Mã PIN ngân hàng / ví điện tử LUÔN bị chặn cứng bất kể chế độ Sandbox
  if (matchesAny(primaryText, BANK_PIN_PATTERNS)) {
    return {
      kind: 'excluded',
      confidence: 0.99,
      reason: 'Ô mã PIN ngân hàng / ví điện tử bảo mật',
      labelText: displayLabel,
    };
  }

  // Ô thẻ thanh toán (FakeXYZ / Sandbox): nhận diện khi bật Sandbox, chặn cứng khi tắt
  const paymentKind = detectPaymentFieldKind(acToken, primaryText);
  if (paymentKind) {
    if (!enablePaymentSandbox) {
      return {
        kind: 'excluded',
        confidence: 0.99,
        reason: 'Đã tắt điền thẻ kiểm thử (chế độ bảo vệ thẻ thật)',
        labelText: displayLabel,
      };
    }
    return {
      kind: paymentKind,
      confidence: 0.97,
      reason: `Ô thanh toán kiểm thử FakeXYZ (${paymentKind})`,
      labelText: displayLabel || paymentKind,
    };
  }

  // Trường tùy chỉnh ưu tiên khớp khi người dùng đã khai báo từ khóa rõ ràng;
  // đồng thời tính kèm fallbackKind chuẩn để hồ sơ khác không có customFieldId này vẫn điền được trường chuẩn tương ứng
  const customMatch = matchCustomField(primaryText, customFields);
  if (customMatch) {
    const standardFallback = classifySignals(signals, [], options);
    const fallbackKind =
      standardFallback.kind !== 'excluded' &&
      standardFallback.kind !== 'unknown' &&
      standardFallback.kind !== 'custom' &&
      standardFallback.kind !== 'confirmPassword' &&
      standardFallback.kind !== 'currentPassword' &&
      standardFallback.kind !== 'loginIdentifier' &&
      !PAYMENT_FIELD_KINDS.has(standardFallback.kind)
        ? (standardFallback.kind as StandardFieldKind)
        : undefined;
    return {
      kind: 'custom',
      customFieldId: customMatch.id,
      fallbackKind,
      confidence: 0.96,
      reason: `Khớp trường tùy chỉnh "${customMatch.label}"`,
      labelText: displayLabel || customMatch.label,
    };
  }

  // Xử lý mật khẩu với 3 vai trò tách biệt (currentPassword / password / confirmPassword)
  if (inputType === 'password' || matchesAny(primaryText, PASSWORD_PATTERNS)) {
    if (matchesAny(primaryText, CONFIRM_PASSWORD_PATTERNS)) {
      return {
        kind: 'confirmPassword',
        confidence: 0.98,
        reason: 'Ô xác nhận mật khẩu',
        labelText: displayLabel || 'Xác nhận mật khẩu',
      };
    }

    if (
      matchesAny(primaryText, CURRENT_PASSWORD_PATTERNS) ||
      (acToken === 'current-password' && signals.hasNewPasswordInForm)
    ) {
      return {
        kind: 'currentPassword',
        confidence: 0.98,
        reason: 'Ô mật khẩu hiện tại (tách biệt với mật khẩu mới)',
        labelText: displayLabel || 'Mật khẩu hiện tại',
      };
    }

    if (matchesAny(primaryText, NEW_PASSWORD_PATTERNS) || acToken === 'new-password') {
      return {
        kind: 'password',
        confidence: 0.98,
        reason: 'Ô mật khẩu mới',
        labelText: displayLabel || 'Mật khẩu mới',
      };
    }

    if (inputType === 'password' && signals.hasPasswordSiblingBefore) {
      return {
        kind: 'confirmPassword',
        confidence: 0.95,
        reason: 'Ô xác nhận mật khẩu (đứng sau ô mật khẩu chính)',
        labelText: displayLabel || 'Xác nhận mật khẩu',
      };
    }

    return {
      kind: 'password',
      confidence: 0.97,
      reason: 'Ô mật khẩu',
      labelText: displayLabel || 'Mật khẩu',
    };
  }

  // Loại trừ cứng OTP / Captcha / Mã xác nhận (kiểm tra cả ngữ cảnh nút cùng hàng như "Gửi mã xác nhận", "Đổi hình ảnh")
  if (matchesAny(primaryText, OTP_CAPTCHA_PATTERNS) || matchesAny(fullContextText, OTP_CAPTCHA_PATTERNS)) {
    return {
      kind: 'excluded',
      confidence: 0.99,
      reason: 'Ô mã xác nhận OTP hoặc mã bảo mật',
      labelText: displayLabel,
    };
  }

  if (matchesAny(primaryText, SEARCH_COUPON_PATTERNS)) {
    return {
      kind: 'excluded',
      confidence: 0.95,
      reason: 'Ô tìm kiếm hoặc mã khuyến mãi',
      labelText: displayLabel,
    };
  }

  if (matchesAny(primaryText, NON_PERSONAL_COMMERCE_PATTERNS)) {
    return {
      kind: 'excluded',
      confidence: 0.95,
      reason: 'Ô số tài khoản / số tiền / số lượng / thông tin sản phẩm',
      labelText: displayLabel,
    };
  }

  if (matchesAny(primaryText, CHAT_CODE_EDITOR_PATTERNS)) {
    return {
      kind: 'excluded',
      confidence: 0.94,
      reason: 'Ô bình luận / hội thoại / soạn thảo nội dung',
      labelText: displayLabel,
    };
  }

  // Ô định danh đăng nhập gộp (ví dụ "Email hoặc Số điện thoại", "Tên đăng nhập / Email")
  if (matchesAny(primaryText, LOGIN_IDENTIFIER_PATTERNS)) {
    return {
      kind: 'loginIdentifier',
      confidence: 0.94,
      reason: 'Ô định danh đăng nhập gộp (Email / Username / SĐT)',
      labelText: displayLabel || 'Email hoặc Tên đăng nhập',
    };
  }

  // Ưu tiên input type và thuộc tính autocomplete chuẩn HTML
  if (inputType === 'email') {
    return { kind: 'email', confidence: 0.98, reason: 'type="email"', labelText: displayLabel || 'Email' };
  }
  if (inputType === 'tel') {
    return { kind: 'phone', confidence: 0.95, reason: 'type="tel"', labelText: displayLabel || 'Số điện thoại' };
  }
  if (inputType === 'date' && (matchesAny(primaryText, BIRTH_DATE_PATTERNS) || !primaryText)) {
    return { kind: 'birthDate', confidence: 0.96, reason: 'type="date" ngày sinh', labelText: displayLabel || 'Ngày sinh' };
  }
  if (inputType === 'url') {
    return { kind: 'website', confidence: 0.92, reason: 'type="url"', labelText: displayLabel || 'Trang web' };
  }

  if (acToken && AUTOCOMPLETE_MAP[acToken] && AUTOCOMPLETE_MAP[acToken] !== 'excluded') {
    const mapped = AUTOCOMPLETE_MAP[acToken] as Exclude<
      (typeof AUTOCOMPLETE_MAP)[string],
      'excluded'
    >;
    return {
      kind: mapped,
      confidence: 0.94,
      reason: `autocomplete="${acToken}"`,
      labelText: displayLabel,
    };
  }

  // Đối chiếu bộ từ điển song ngữ Việt - Anh (ưu tiên trường đặc thù trước trường chung)
  const orderedMatchers: Array<
    [StandardFieldKind | 'birthDay' | 'birthMonth' | 'birthYear', readonly RegExp[], number]
  > = [
    ['taxId', TAX_ID_PATTERNS, 0.94],
    ['identityId', IDENTITY_ID_PATTERNS, 0.94],
    ['email', EMAIL_PATTERNS, 0.93],
    ['username', USERNAME_PATTERNS, 0.9],
    ['phone', PHONE_PATTERNS, 0.91],
    ['birthDay', BIRTH_DAY_PATTERNS, 0.92],
    ['birthMonth', BIRTH_MONTH_PATTERNS, 0.92],
    ['birthYear', BIRTH_YEAR_PATTERNS, 0.92],
    ['birthDate', BIRTH_DATE_PATTERNS, 0.9],
    ['gender', GENDER_PATTERNS, 0.9],
    ['postalCode', POSTAL_CODE_PATTERNS, 0.9],
    ['ward', WARD_PATTERNS, 0.9],
    ['district', DISTRICT_PATTERNS, 0.9],
    ['country', COUNTRY_PATTERNS, 0.9],
    ['city', CITY_PATTERNS, 0.88],
    ['address', ADDRESS_PATTERNS, 0.86],
    ['jobTitle', JOB_TITLE_PATTERNS, 0.88],
    ['company', COMPANY_PATTERNS, 0.86],
    ['website', WEBSITE_PATTERNS, 0.86],
    ['fullName', FULL_NAME_PATTERNS, 0.88],
    ['firstName', FIRST_NAME_PATTERNS, 0.82],
    ['lastName', LAST_NAME_PATTERNS, 0.82],
    ['bio', BIO_PATTERNS, 0.84],
  ];

  for (const [kind, patterns, confidence] of orderedMatchers) {
    if (matchesAny(primaryText, patterns)) {
      return {
        kind,
        confidence,
        reason: `Khớp từ điển ngữ cảnh (${kind})`,
        labelText: displayLabel,
      };
    }
  }

  return {
    kind: 'unknown',
    confidence: 0,
    reason: 'Không khớp mẫu trường đã biết',
    labelText: displayLabel,
  };
}
