import type {
  CardBrand,
  PaymentScenarioId,
  PaymentScenarioOutcome,
  SandboxPaymentCard,
} from './types.js';

function randomInt(maxExclusive: number): number {
  if (maxExclusive <= 1) return 0;
  const buf = new Uint32Array(1);
  globalThis.crypto.getRandomValues(buf);
  return buf[0] % maxExclusive;
}

function stripDiacriticsUpper(raw: string): string {
  return (
    raw
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'D')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .toUpperCase() || 'NGUYEN MINH KHOI'
  );
}

/**
 * Tính chữ số kiểm tra cuối cùng theo thuật toán Luhn (Modulo 10).
 * Giúp mọi số thẻ kiểm thử Sandbox đều vượt qua bước xác thực frontend (Stripe, Zod, React Hook Form).
 */
export function computeLuhnCheckDigit(partialDigits: string): string {
  const digits = partialDigits.replace(/\D/g, '');
  let sum = 0;
  let shouldDouble = true;

  for (let i = digits.length - 1; i >= 0; i -= 1) {
    let d = Number(digits[i]);
    if (shouldDouble) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    shouldDouble = !shouldDouble;
  }

  const checkDigit = (10 - (sum % 10)) % 10;
  return String(checkDigit);
}

/**
 * Kiểm tra tính hợp lệ Luhn chuẩn cho một chuỗi số thẻ (bỏ qua khoảng trắng và dấu gạch nối).
 */
export function isValidLuhn(cardNumber: string): boolean {
  const digits = cardNumber.replace(/\D/g, '');
  if (digits.length < 13 || digits.length > 19) return false;

  let sum = 0;
  let shouldDouble = false;
  for (let i = digits.length - 1; i >= 0; i -= 1) {
    let d = Number(digits[i]);
    if (shouldDouble) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    shouldDouble = !shouldDouble;
  }
  return sum % 10 === 0;
}

/**
 * Định dạng hiển thị số thẻ theo chuẩn từng mạng thẻ:
 * - Amex 15 số: 4-6-5 (3782 822463 10005)
 * - Visa / Mastercard / JCB 16 số: 4-4-4-4 (4242 4242 4242 4242)
 */
export function formatCardNumberDisplay(digits: string, brand?: CardBrand): string {
  const clean = digits.replace(/\D/g, '');
  if (brand === 'amex' || clean.length === 15) {
    return [clean.slice(0, 4), clean.slice(4, 10), clean.slice(10, 15)].filter(Boolean).join(' ');
  }
  return clean.replace(/(.{4})/g, '$1 ').trim();
}

/**
 * Bộ thẻ kiểm thử chuẩn tài liệu Sandbox (Stripe / Braintree / Adyen / PCI).
 * Các đầu số test này chỉ chấp nhận ở môi trường Sandbox/Dev và luôn bị từ chối trên mạng thanh toán thật.
 */
export const SANDBOX_CARD_PRESETS: Record<
  CardBrand,
  {
    brand: CardBrand;
    label: string;
    cardNumber: string;
    cvc: string;
    expiryMonth: string;
    expiryYearFull: string;
    testBinPrefix: string;
    totalLength: number;
    cvcLength: number;
  }
> = {
  visa: {
    brand: 'visa',
    label: 'Visa Sandbox 4242',
    cardNumber: '4242424242424242',
    cvc: '424',
    expiryMonth: '08',
    expiryYearFull: '2029',
    testBinPrefix: '400000',
    totalLength: 16,
    cvcLength: 3,
  },
  mastercard: {
    brand: 'mastercard',
    label: 'Mastercard Sandbox 5555',
    cardNumber: '5555555555554444',
    cvc: '555',
    expiryMonth: '11',
    expiryYearFull: '2029',
    testBinPrefix: '222300',
    totalLength: 16,
    cvcLength: 3,
  },
  amex: {
    brand: 'amex',
    label: 'Amex Sandbox 15 số',
    cardNumber: '378282246310005',
    cvc: '1005',
    expiryMonth: '06',
    expiryYearFull: '2030',
    testBinPrefix: '378282',
    totalLength: 15,
    cvcLength: 4,
  },
  jcb: {
    brand: 'jcb',
    label: 'JCB Sandbox 3566',
    cardNumber: '3566002020360505',
    cvc: '356',
    expiryMonth: '09',
    expiryYearFull: '2030',
    testBinPrefix: '353011',
    totalLength: 16,
    cvcLength: 3,
  },
};

export function buildPresetSandboxCard(
  brand: CardBrand,
  holderName = 'NGUYEN MINH KHOI',
): SandboxPaymentCard {
  const preset = SANDBOX_CARD_PRESETS[brand] ?? SANDBOX_CARD_PRESETS.visa;
  const yearShort = preset.expiryYearFull.slice(-2);
  return {
    brand: preset.brand,
    scenarioId: preset.brand,
    scenarioOutcome: 'success',
    label: preset.label,
    cardNumber: preset.cardNumber,
    formattedNumber: formatCardNumberDisplay(preset.cardNumber, preset.brand),
    cardHolder: stripDiacriticsUpper(holderName),
    expiryMonth: preset.expiryMonth,
    expiryYearShort: yearShort,
    expiryYearFull: preset.expiryYearFull,
    expiryFormatted: `${preset.expiryMonth}/${yearShort}`,
    cvc: preset.cvc,
  };
}

/**
 * Bộ thẻ kiểm thử kịch bản lỗi & xác thực 3D Secure chuẩn tài liệu cổng thanh toán (Stripe / Adyen / Braintree).
 * Mọi số thẻ đều hợp lệ Luhn để vượt qua kiểm tra frontend và kích hoạt đúng mã phản hồi từ cổng Sandbox.
 */
export const SANDBOX_GATEWAY_SCENARIOS: Record<
  Exclude<PaymentScenarioId, CardBrand>,
  {
    id: Exclude<PaymentScenarioId, CardBrand>;
    brand: CardBrand;
    outcome: PaymentScenarioOutcome;
    label: string;
    cardNumber: string;
    cvc: string;
    expiryMonth: string;
    expiryYearFull: string;
    description: string;
  }
> = {
  declined: {
    id: 'declined',
    brand: 'visa',
    outcome: 'declined',
    label: 'Visa Từ chối (Declined)',
    cardNumber: '4000000000000002',
    cvc: '402',
    expiryMonth: '08',
    expiryYearFull: '2029',
    description: 'Kiểm thử luồng thanh toán bị ngân hàng từ chối chung (generic_decline).',
  },
  insufficient: {
    id: 'insufficient',
    brand: 'visa',
    outcome: 'insufficient',
    label: 'Visa Thiếu số dư',
    cardNumber: '4000000000009995',
    cvc: '995',
    expiryMonth: '10',
    expiryYearFull: '2029',
    description: 'Kiểm thử lỗi không đủ hạn mức / số dư (insufficient_funds).',
  },
  auth3ds: {
    id: 'auth3ds',
    brand: 'visa',
    outcome: 'auth3ds',
    label: 'Visa Yêu cầu 3D Secure',
    cardNumber: '4000002760003184',
    cvc: '318',
    expiryMonth: '09',
    expiryYearFull: '2030',
    description: 'Kích hoạt thử thách xác thực 3DS2 / SCA trên cổng thanh toán Sandbox.',
  },
  expired: {
    id: 'expired',
    brand: 'visa',
    outcome: 'expired',
    label: 'Visa Thẻ hết hạn (Sandbox)',
    cardNumber: '4000000000000069',
    cvc: '069',
    expiryMonth: '08',
    expiryYearFull: '2029',
    description: 'Vượt qua kiểm tra ngày frontend để test lỗi expired_card từ backend cổng thanh toán.',
  },
};

export function buildScenarioSandboxCard(
  scenario: PaymentScenarioId,
  holderName = 'NGUYEN MINH KHOI',
): SandboxPaymentCard {
  if (scenario === 'visa' || scenario === 'mastercard' || scenario === 'amex' || scenario === 'jcb') {
    return buildPresetSandboxCard(scenario, holderName);
  }
  const spec = SANDBOX_GATEWAY_SCENARIOS[scenario];
  const yearShort = spec.expiryYearFull.slice(-2);
  return {
    brand: spec.brand,
    scenarioId: spec.id,
    scenarioOutcome: spec.outcome,
    label: spec.label,
    cardNumber: spec.cardNumber,
    formattedNumber: formatCardNumberDisplay(spec.cardNumber, spec.brand),
    cardHolder: stripDiacriticsUpper(holderName),
    expiryMonth: spec.expiryMonth,
    expiryYearShort: yearShort,
    expiryYearFull: spec.expiryYearFull,
    expiryFormatted: `${spec.expiryMonth}/${yearShort}`,
    cvc: spec.cvc,
  };
}

/**
 * Nhận diện ngược một số thẻ xem có khớp kịch bản Sandbox chuẩn (Thành công / Từ chối / 3DS / Hết hạn) hay không.
 */
export function identifySandboxScenario(cardNumber: string): {
  id: PaymentScenarioId;
  label: string;
  outcome: PaymentScenarioOutcome;
} | null {
  const digits = cardNumber.replace(/\D/g, '');
  if (!digits) return null;

  for (const preset of Object.values(SANDBOX_CARD_PRESETS)) {
    if (preset.cardNumber === digits) {
      return { id: preset.brand, label: preset.label, outcome: 'success' };
    }
  }
  for (const scenario of Object.values(SANDBOX_GATEWAY_SCENARIOS)) {
    if (scenario.cardNumber === digits) {
      return { id: scenario.id, label: scenario.label, outcome: scenario.outcome };
    }
  }
  return null;
}

/**
 * Sinh thẻ kiểm thử ngẫu nhiên hợp lệ Luhn theo kiểu FakeXYZ hoàn toàn offline (Web Crypto),
 * khóa chặt trên đầu BIN test chuẩn Sandbox/PCI để an toàn tuyệt đối.
 */
export function generateLuhnSandboxCard(
  brand: CardBrand = 'visa',
  holderName = 'NGUYEN MINH KHOI',
): SandboxPaymentCard {
  const spec = SANDBOX_CARD_PRESETS[brand] ?? SANDBOX_CARD_PRESETS.visa;
  let body = spec.testBinPrefix;
  while (body.length < spec.totalLength - 1) {
    body += String(randomInt(10));
  }
  const fullNumber = `${body}${computeLuhnCheckDigit(body)}`;
  const month = String(1 + randomInt(12)).padStart(2, '0');
  const yearFull = String(2029 + randomInt(4));
  const yearShort = yearFull.slice(-2);

  const cvcMin = spec.cvcLength === 4 ? 1000 : 100;
  const cvcRange = spec.cvcLength === 4 ? 8999 : 899;
  const cvc = String(cvcMin + randomInt(cvcRange));

  const brandNames: Record<CardBrand, string> = {
    visa: 'Visa Luhn Test',
    mastercard: 'Mastercard Luhn Test',
    amex: 'Amex Luhn Test',
    jcb: 'JCB Luhn Test',
  };

  return {
    brand: spec.brand,
    scenarioId: spec.brand,
    scenarioOutcome: 'success',
    label: brandNames[spec.brand],
    cardNumber: fullNumber,
    formattedNumber: formatCardNumberDisplay(fullNumber, spec.brand),
    cardHolder: stripDiacriticsUpper(holderName),
    expiryMonth: month,
    expiryYearShort: yearShort,
    expiryYearFull: yearFull,
    expiryFormatted: `${month}/${yearShort}`,
    cvc,
  };
}
