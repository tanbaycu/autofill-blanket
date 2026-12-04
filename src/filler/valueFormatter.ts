import { removeVietnameseDiacritics } from '../shared/generator.js';
import { formatCardNumberDisplay } from '../shared/paymentGenerator.js';
import type { CardBrand, FieldKind, FillableElement } from '../shared/types.js';

export interface DateFormatHints {
  type?: string;
  placeholder?: string;
  dateFormat?: string;
}

export interface PhoneFormatHints {
  placeholder?: string;
  maxLength?: number;
}

interface ParsedDate {
  year: string;
  month: string;
  day: string;
}

/**
 * Tách chuỗi ngày sinh linh hoạt từ các định dạng phổ biến (DD/MM/YYYY, DD-MM-YYYY, YYYY-MM-DD).
 */
export function parseBirthDateParts(raw: string): ParsedDate | null {
  const clean = raw.trim();
  if (!clean) return null;

  const isoMatch = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(clean);
  if (isoMatch) {
    return {
      year: isoMatch[1],
      month: isoMatch[2].padStart(2, '0'),
      day: isoMatch[3].padStart(2, '0'),
    };
  }

  const dmyMatch = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(clean);
  if (dmyMatch) {
    return {
      day: dmyMatch[1].padStart(2, '0'),
      month: dmyMatch[2].padStart(2, '0'),
      year: dmyMatch[3],
    };
  }

  return null;
}

/**
 * Tự động chuyển đổi định dạng ngày sinh cho khớp tuyệt đối với yêu cầu của từng ô nhập:
 * - <input type="date"> hoặc ô gợi ý yyyy-mm-dd -> YYYY-MM-DD (tránh bị trình duyệt bỏ trắng giá trị).
 * - Ô gợi ý mm/dd/yyyy -> MM/DD/YYYY.
 * - Mặc định ô text tại Việt Nam -> DD/MM/YYYY.
 */
export function formatBirthDateForConstraints(rawDate: string, hints: DateFormatHints): string {
  const parts = parseBirthDateParts(rawDate);
  if (!parts) return rawDate.trim();

  const type = (hints.type ?? '').toLowerCase();
  const fmt = (hints.dateFormat ?? '').toLowerCase();
  const ph = (hints.placeholder ?? '').toLowerCase();

  if (type === 'date' || fmt === 'iso' || /yyyy[-/.]mm[-/.]dd/.test(ph)) {
    return `${parts.year}-${parts.month}-${parts.day}`;
  }

  if (/mm[-/.]dd[-/.]yyyy/.test(ph)) {
    return `${parts.month}/${parts.day}/${parts.year}`;
  }

  if (/dd-mm-yyyy/.test(ph)) {
    return `${parts.day}-${parts.month}-${parts.year}`;
  }

  return `${parts.day}/${parts.month}/${parts.year}`;
}

export function formatBirthDateForElement(rawDate: string, el: FillableElement): string {
  const type = 'type' in el && typeof el.type === 'string' ? el.type : '';
  const placeholder = 'placeholder' in el && typeof el.placeholder === 'string' ? el.placeholder : '';
  const dateFormat =
    'dataset' in el && el.dataset && typeof el.dataset.dateFormat === 'string'
      ? el.dataset.dateFormat
      : '';
  return formatBirthDateForConstraints(rawDate, { type, placeholder, dateFormat });
}

/**
 * Chuyển đổi số điện thoại Việt Nam linh hoạt giữa dạng nội địa (09xxxxxxxx) và quốc tế (+849xxxxxxxx)
 * tùy theo placeholder và giới hạn maxLength của ô nhập.
 */
export function formatPhoneForConstraints(rawPhone: string, hints: PhoneFormatHints): string {
  const trimmed = rawPhone.trim();
  if (!trimmed) return '';

  const compact = trimmed.replace(/[\s.-]+/g, '');
  const ph = (hints.placeholder ?? '').trim();
  const maxLength = typeof hints.maxLength === 'number' ? hints.maxLength : -1;

  const isVnLocal = /^0\d{9}$/.test(compact);
  const isVnIntlPlus = /^\+84\d{9}$/.test(compact);
  const isVnIntlNoPlus = /^84\d{9}$/.test(compact);

  if (maxLength > 0 && maxLength <= 10) {
    if (isVnIntlPlus) return `0${compact.slice(3)}`;
    if (isVnIntlNoPlus) return `0${compact.slice(2)}`;
    return compact.slice(0, maxLength);
  }

  const wantsIntlPlus = /\+84/.test(ph);
  if (wantsIntlPlus) {
    if (isVnLocal) return `+84${compact.slice(1)}`;
    if (isVnIntlNoPlus) return `+${compact}`;
    return compact;
  }

  // Hỗ trợ tự định dạng theo mặt nạ (Input Mask) hiển thị trên placeholder
  const digitsOnly = compact.replace(/\D/g, '');
  const vnLocalDigits = isVnIntlPlus
    ? `0${compact.slice(3)}`
    : isVnIntlNoPlus
      ? `0${compact.slice(2)}`
      : isVnLocal
        ? compact
        : '';

  // Mặt nạ Mỹ: (503) 555-0192 hoặc (xxx) xxx-xxxx
  if (/\([\dx]{3}\)\s*[\dx]{3}[-.\s][\dx]{4}/i.test(ph)) {
    const us10 =
      digitsOnly.length === 11 && digitsOnly.startsWith('1')
        ? digitsOnly.slice(1)
        : digitsOnly.length === 10
          ? digitsOnly
          : '';
    if (us10 && (maxLength < 0 || maxLength >= 14)) {
      return `(${us10.slice(0, 3)}) ${us10.slice(3, 6)}-${us10.slice(6, 10)}`;
    }
  }

  // Mặt nạ Việt Nam 4-3-3: 0912 345 678 / 0912.345.678 / 0912-345-678
  const vn433Match = /^0[\dx]{3}([\s.-])[\dx]{3}\1[\dx]{3}$/i.exec(ph);
  if (vn433Match && vnLocalDigits && (maxLength < 0 || maxLength >= 12)) {
    const sep = vn433Match[1];
    return `${vnLocalDigits.slice(0, 4)}${sep}${vnLocalDigits.slice(4, 7)}${sep}${vnLocalDigits.slice(7, 10)}`;
  }

  // Mặt nạ 3-3-4: 090-123-4567 hoặc 091 234 5678
  const mask334Match = /^[\dx]{3}([\s-])[\dx]{3}\1[\dx]{4}$/i.exec(ph);
  if (mask334Match) {
    const d10 = vnLocalDigits || (digitsOnly.length === 10 ? digitsOnly : '');
    if (d10 && (maxLength < 0 || maxLength >= 12)) {
      const sep = mask334Match[1];
      return `${d10.slice(0, 3)}${sep}${d10.slice(3, 6)}${sep}${d10.slice(6, 10)}`;
    }
  }

  const wantsLocalZero = /^0\d/.test(ph);
  if (wantsLocalZero) {
    if (isVnIntlPlus) return `0${compact.slice(3)}`;
    if (isVnIntlNoPlus) return `0${compact.slice(2)}`;
  }

  return compact;
}

export function formatPhoneForElement(rawPhone: string, el: FillableElement): string {
  const placeholder = 'placeholder' in el && typeof el.placeholder === 'string' ? el.placeholder : '';
  const maxLength = 'maxLength' in el && typeof el.maxLength === 'number' ? el.maxLength : -1;
  return formatPhoneForConstraints(rawPhone, { placeholder, maxLength });
}

/**
 * Chuẩn hóa chữ in hoa không dấu (ví dụ ô KYC/Chủ thẻ có placeholder "NGUYEN VAN A" hoặc `data-uppercase="true"`)
 * và cắt an toàn theo `maxLength` để tránh lỗi validation âm thầm trên trình duyệt.
 */
export function applyElementTextTransformAndLimit(
  rawValue: string,
  el: FillableElement,
  kind: FieldKind,
): string {
  if (!rawValue) return '';
  if (kind === 'password' || kind === 'confirmPassword' || kind === 'currentPassword') {
    return rawValue;
  }

  let out = rawValue;
  const placeholder =
    'placeholder' in el && typeof (el as HTMLInputElement).placeholder === 'string'
      ? (el as HTMLInputElement).placeholder.trim()
      : el.getAttribute?.('placeholder')?.trim() ?? '';
  const forceUpper =
    ('dataset' in el && el.dataset?.uppercase === 'true') ||
    ((kind === 'fullName' || kind === 'cardHolder') &&
      placeholder.length >= 6 &&
      /^[A-Z]{2,}(?:\s+[A-Z]+)+$/.test(placeholder));

  if (forceUpper) {
    out = removeVietnameseDiacritics(out).toUpperCase();
  }

  if (
    kind !== 'cardNumber' &&
    kind !== 'phone' &&
    kind !== 'birthDate' &&
    'maxLength' in el &&
    typeof (el as HTMLInputElement).maxLength === 'number' &&
    (el as HTMLInputElement).maxLength > 0 &&
    out.length > (el as HTMLInputElement).maxLength
  ) {
    out = out.slice(0, (el as HTMLInputElement).maxLength);
  }

  return out;
}

/**
 * Chuẩn hóa tên đơn vị hành chính Việt Nam để khớp mượt giữa các biểu mẫu:
 * "79 - Thành phố Hồ Chí Minh" / "TP. Hồ Chí Minh" / "TP HCM" -> "ho chi minh"
 * "Quận 1" / "Q. 1" -> "1"
 * "Phường Bến Nghé" / "P. Bến Nghé" -> "ben nghe"
 */
export function normalizeAdministrativeName(raw: string): string {
  let clean = removeVietnameseDiacritics(raw)
    .toLowerCase()
    .replace(/^\d+\s*[-.:]\s*/, '')
    .replace(/[.,()/_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Loại bỏ tiền tố cấp hành chính lặp (ví dụ "tp thanh pho ...")
  clean = clean
    .replace(/^(?:thanh pho|tp|tinh|quan|q|huyen|h|thi xa|tx|phuong|p|xa|thi tran|tt)\s+/i, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (clean === 'hcm' || clean === 'tphcm' || clean === 'ho chi minh city') {
    return 'ho chi minh';
  }
  if (clean === 'hn' || clean === 'hanoi') {
    return 'ha noi';
  }
  if (clean === 'dn' || clean === 'danang') {
    return 'da nang';
  }
  return clean;
}

/**
 * So khớp tùy chọn <select> hoặc Custom Select theo tên hành chính chuẩn hóa,
 * bảo đảm số quận ngắn ("1") không khớp nhầm sang "10" hay "11".
 */
export function matchesAdministrativeOption(optionCandidate: string, targetValue: string): boolean {
  const optNorm = normalizeAdministrativeName(optionCandidate);
  const targetNorm = normalizeAdministrativeName(targetValue);
  if (!optNorm || !targetNorm) return false;
  if (optNorm === targetNorm) return true;

  // Nếu tên chuẩn hóa chỉ là số ngắn (ví dụ Quận "1", "3"), bắt buộc khớp chính xác để tránh "1" khớp "10"
  if (/^\d+$/.test(targetNorm) || /^\d+$/.test(optNorm)) {
    return optNorm === targetNorm;
  }

  return optNorm.includes(targetNorm) || targetNorm.includes(optNorm);
}

/**
 * Định dạng số thẻ thanh toán kiểm thử khớp với giới hạn maxLength của từng ô input:
 * - Nếu ô giới hạn cứng 15 hoặc 16 ký tự (không nhận khoảng trắng): trả dãy số liền mạch.
 * - Ngược lại: tách nhóm 4-4-4-4 (hoặc 4-6-5 cho Amex 15 số) chuẩn cổng thanh toán.
 */
export function formatCardNumberForConstraints(
  rawDigits: string,
  brand: CardBrand,
  hints: { maxLength?: number; placeholder?: string },
): string {
  const digits = rawDigits.replace(/\D/g, '');
  const maxLength = typeof hints.maxLength === 'number' ? hints.maxLength : -1;
  if (maxLength > 0 && maxLength <= digits.length) {
    return digits.slice(0, maxLength);
  }
  return formatCardNumberDisplay(digits, brand);
}

export function formatCardNumberForElement(
  rawDigits: string,
  brand: CardBrand,
  el: FillableElement,
): string {
  const maxLength = 'maxLength' in el && typeof el.maxLength === 'number' ? el.maxLength : -1;
  const placeholder = 'placeholder' in el && typeof el.placeholder === 'string' ? el.placeholder : '';
  return formatCardNumberForConstraints(rawDigits, brand, { maxLength, placeholder });
}

/**
 * Định dạng ngày hết hạn thẻ linh hoạt theo placeholder/maxLength:
 * - maxLength === 4 -> MMYY (0829)
 * - placeholder chứa YYYY hoặc maxLength === 7 -> MM/YYYY (08/2029)
 * - Mặc định -> MM/YY (08/29)
 */
export function formatCardExpiryForConstraints(
  month: string,
  yearShort: string,
  yearFull: string,
  hints: { maxLength?: number; placeholder?: string },
): string {
  const maxLength = typeof hints.maxLength === 'number' ? hints.maxLength : -1;
  const ph = (hints.placeholder ?? '').toLowerCase();
  if (maxLength === 4) {
    return `${month}${yearShort}`;
  }
  if (/yyyy/.test(ph) || maxLength === 7) {
    return `${month}/${yearFull}`;
  }
  return `${month}/${yearShort}`;
}

export function formatCardExpiryForElement(
  month: string,
  yearShort: string,
  yearFull: string,
  el: FillableElement,
): string {
  const maxLength = 'maxLength' in el && typeof el.maxLength === 'number' ? el.maxLength : -1;
  const placeholder = 'placeholder' in el && typeof el.placeholder === 'string' ? el.placeholder : '';
  return formatCardExpiryForConstraints(month, yearShort, yearFull, { maxLength, placeholder });
}

export function formatCardYearForConstraints(
  yearShort: string,
  yearFull: string,
  hints: { maxLength?: number; placeholder?: string },
): string {
  const maxLength = typeof hints.maxLength === 'number' ? hints.maxLength : -1;
  const ph = (hints.placeholder ?? '').toLowerCase();
  if (maxLength === 2 || (ph.includes('yy') && !ph.includes('yyyy'))) {
    return yearShort;
  }
  return yearFull;
}

export function formatCardYearForElement(
  yearShort: string,
  yearFull: string,
  el: FillableElement,
): string {
  const maxLength = 'maxLength' in el && typeof el.maxLength === 'number' ? el.maxLength : -1;
  const placeholder = 'placeholder' in el && typeof el.placeholder === 'string' ? el.placeholder : '';
  return formatCardYearForConstraints(yearShort, yearFull, { maxLength, placeholder });
}

const COUNTRY_ALIAS_GROUPS: readonly (readonly string[])[] = [
  ['vn', 'vnm', 'vietnam', 'viet nam', 'cong hoa xa hoi chu nghia viet nam'],
  ['us', 'usa', 'united states', 'united states of america', 'hoa ky', 'my'],
  ['gb', 'uk', 'gbr', 'united kingdom', 'great britain', 'vuong quoc anh', 'anh'],
  ['jp', 'jpn', 'japan', 'nhat ban', 'nhat'],
  ['sg', 'sgp', 'singapore'],
  ['kr', 'kor', 'south korea', 'korea', 'han quoc'],
  ['au', 'aus', 'australia', 'uc'],
  ['ca', 'can', 'canada'],
  ['fr', 'fra', 'france', 'phap'],
  ['de', 'deu', 'germany', 'duc'],
  ['th', 'tha', 'thailand', 'thai lan'],
];

const MONTH_NAME_GROUPS: readonly (readonly string[])[] = [
  ['1', '01', 'jan', 'january', 'thang 1', 'thang 01'],
  ['2', '02', 'feb', 'february', 'thang 2', 'thang 02'],
  ['3', '03', 'mar', 'march', 'thang 3', 'thang 03'],
  ['4', '04', 'apr', 'april', 'thang 4', 'thang 04'],
  ['5', '05', 'may', 'thang 5', 'thang 05'],
  ['6', '06', 'jun', 'june', 'thang 6', 'thang 06'],
  ['7', '07', 'jul', 'july', 'thang 7', 'thang 07'],
  ['8', '08', 'aug', 'august', 'thang 8', 'thang 08'],
  ['9', '09', 'sep', 'sept', 'september', 'thang 9', 'thang 09'],
  ['10', 'oct', 'october', 'thang 10'],
  ['11', 'nov', 'november', 'thang 11'],
  ['12', 'dec', 'december', 'thang 12'],
];

const GENDER_ALIAS_GROUPS: readonly (readonly string[])[] = [
  ['nam', 'male', 'm', 'man', 'mr'],
  ['nu', 'female', 'f', 'woman', 'ms', 'mrs'],
  ['khac', 'other', 'non binary', 'unspecified'],
];

function cleanSimpleOption(raw: string): string {
  return removeVietnameseDiacritics(raw)
    .toLowerCase()
    .replace(/[.,()/_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function matchesAliasGroup(
  candidateA: string,
  candidateB: string,
  target: string,
  groups: readonly (readonly string[])[],
): boolean {
  const normTarget = cleanSimpleOption(target);
  const group = groups.find((g) => g.includes(normTarget));
  if (!group) return false;
  const a = cleanSimpleOption(candidateA);
  const b = cleanSimpleOption(candidateB);
  return group.some(
    (alias) =>
      a === alias ||
      b === alias ||
      (alias.length >= 3 && (b.includes(alias) || a.includes(alias))),
  );
}

/**
 * Bộ so khớp tùy chọn `<select>` / Custom Combobox thông minh theo từng loại trường thực tế:
 * - Quốc gia: khớp chéo mã ISO-2/ISO-3 và tên song ngữ Việt - Anh (`US` <-> `United States` <-> `Hoa Kỳ`).
 * - Tháng (`cardExpiryMonth` / `birthMonth`): khớp `08` <-> `8` <-> `Tháng 8` <-> `08 - August`.
 * - Năm (`cardExpiryYear` / `birthYear`): khớp 2 số <-> 4 số (`29` <-> `2029`).
 * - Ngày (`birthDay`): khớp `04` <-> `4` <-> `Ngày 4`.
 * - Giới tính (`gender`): khớp `Nam`/`Male`/`M` và `Nữ`/`Female`/`F`.
 * - Địa danh hành chính VN (`city`/`district`/`ward`): dùng chuẩn hóa hành chính chống nhầm Quận 1 / Quận 10.
 */
export function matchesSelectOption(
  optionValue: string,
  optionText: string,
  targetValue: string,
  kind?: FieldKind,
): boolean {
  const target = targetValue.trim();
  if (!target) return false;

  const valNorm = cleanSimpleOption(optionValue);
  const textNorm = cleanSimpleOption(optionText);
  const targetNorm = cleanSimpleOption(target);

  if (valNorm === targetNorm || textNorm === targetNorm) {
    return true;
  }

  if (kind === 'country') {
    if (matchesAliasGroup(optionValue, optionText, target, COUNTRY_ALIAS_GROUPS)) {
      return true;
    }
  }

  if (kind === 'cardExpiryMonth' || kind === 'birthMonth') {
    const targetNum = Number(target.replace(/\D/g, ''));
    if (targetNum >= 1 && targetNum <= 12) {
      const group = MONTH_NAME_GROUPS[targetNum - 1];
      const optDigits = (optionValue.trim().match(/^\d{1,2}$/)?.[0] ?? optionText.match(/\b(\d{1,2})\b/)?.[1]);
      if (optDigits && Number(optDigits) === targetNum) return true;
      if (group.some((alias) => valNorm === alias || textNorm === alias || (alias.length >= 3 && textNorm.includes(alias)))) {
        return true;
      }
      return false;
    }
  }

  if (kind === 'cardExpiryYear' || kind === 'birthYear') {
    const tDigits = target.replace(/\D/g, '');
    const tShort = tDigits.slice(-2);
    const vDigits = optionValue.replace(/\D/g, '');
    const txtDigits = optionText.replace(/\D/g, '');
    if (tDigits.length === 4) {
      return vDigits === tDigits || txtDigits === tDigits || vDigits === tShort || txtDigits === tShort;
    }
    if (tDigits.length === 2) {
      return vDigits === tDigits || vDigits.endsWith(tDigits) || txtDigits === tDigits || txtDigits.endsWith(tDigits);
    }
  }

  if (kind === 'birthDay') {
    const tNum = Number(target.replace(/\D/g, ''));
    const vNum = Number(optionValue.replace(/\D/g, ''));
    const txtNum = Number(optionText.replace(/\D/g, ''));
    if (tNum >= 1 && tNum <= 31) {
      return vNum === tNum || txtNum === tNum;
    }
  }

  if (kind === 'gender') {
    if (matchesAliasGroup(optionValue, optionText, target, GENDER_ALIAS_GROUPS)) {
      return true;
    }
    return false;
  }

  return (
    matchesAdministrativeOption(optionValue, target) ||
    matchesAdministrativeOption(optionText, target)
  );
}
