import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildDomainEmailAlias,
  clearStickySampleCache,
  extractDomainSlug,
  generateSamplePersona,
  generateStrongPassword,
  getOrCreateStickySamplePersona,
  removeVietnameseDiacritics,
} from '../src/shared/generator.js';
import {
  SANDBOX_CARD_PRESETS,
  SANDBOX_GATEWAY_SCENARIOS,
  buildPresetSandboxCard,
  buildScenarioSandboxCard,
  generateLuhnSandboxCard,
  identifySandboxScenario,
  isValidLuhn,
} from '../src/shared/paymentGenerator.js';
import type { CardBrand, PaymentScenarioId } from '../src/shared/types.js';

test('Chuẩn hóa tiếng Việt có dấu kể cả chữ đ/Đ', () => {
  assert.equal(removeVietnameseDiacritics('Đặng Minh Khôi'), 'Dang Minh Khoi');
  assert.equal(removeVietnameseDiacritics('Địa chỉ email'), 'Dia chi email');
});

test('Tạo đúng email alias theo tên miền kể cả tên miền cấp 2 tại Việt Nam', () => {
  assert.equal(extractDomainSlug('all4vn.id.vn'), 'all4vn');
  assert.equal(extractDomainSlug('www.shopee.vn'), 'shopee');
  assert.equal(
    buildDomainEmailAlias('taubaycu@gmail.com', 'all4vn.id.vn'),
    'taubaycu+all4vn@gmail.com',
  );
  assert.equal(
    buildDomainEmailAlias('taubaycu+oldtag@gmail.com', 'github.com'),
    'taubaycu+github@gmail.com',
  );
  assert.equal(buildDomainEmailAlias('invalid-email', 'all4vn.id.vn'), null);
});

test('Sinh mật khẩu mạnh đủ nhóm ký tự và đúng độ dài yêu cầu', () => {
  const pwd = generateStrongPassword(16, true);
  assert.equal(pwd.length, 16);
  assert.match(pwd, /[a-z]/);
  assert.match(pwd, /[A-Z]/);
  assert.match(pwd, /[0-9]/);
  assert.match(pwd, /[!@#$%&*?]/);

  const pwdNoSymbols = generateStrongPassword(12, false);
  assert.equal(pwdNoSymbols.length, 12);
  assert.doesNotMatch(pwdNoSymbols, /[!@#$%&*?]/);
});

test('Sinh danh tính mẫu tiếng Việt đầy đủ, nhất quán và có SĐT hợp lệ', () => {
  const persona = generateSamplePersona('all4vn.id.vn', {
    baseEmailForAlias: 'taubaycu@gmail.com',
    passwordLength: 14,
    includeSymbols: true,
    locale: 'vi',
    autoCopyGeneratedPassword: true,
    enablePaymentSandbox: true,
    defaultCardBrand: 'visa',
  });

  assert.ok(persona.fields.fullName.length >= 5);
  assert.match(persona.fields.username, /^[a-z0-9]+$/);
  assert.match(persona.fields.email, /^[^\s@]+@[^\s@]+\.[^\s@]+$/);
  assert.equal(persona.aliasEmail, 'taubaycu+all4vn@gmail.com');
  assert.match(persona.fields.phone, /^0\d{9}$/);
  assert.equal(persona.fields.password.length, 14);
  assert.ok(persona.fields.district.length >= 4);
  assert.ok(persona.fields.ward.length >= 4);
  assert.match(persona.fields.taxId, /^\d{10}$/);
  assert.match(persona.fields.identityId, /^\d{12}$/);
  assert.ok(persona.fields.jobTitle.length >= 4);
  assert.ok(persona.fields.bio.length >= 10);
  assert.equal(persona.fields.country, 'Việt Nam');
  assert.equal(isValidLuhn(persona.paymentCard.cardNumber), true);
});

test('getOrCreateStickySamplePersona giữ đồng nhất danh tính mẫu trên cùng tên miền cho tới khi reroll', () => {
  clearStickySampleCache();
  const cfg = {
    baseEmailForAlias: 'taubaycu@gmail.com',
    passwordLength: 14,
    includeSymbols: true,
    locale: 'vi' as const,
    autoCopyGeneratedPassword: true,
    enablePaymentSandbox: true,
    defaultCardBrand: 'visa' as const,
  };

  const first = getOrCreateStickySamplePersona('shop.vn', cfg, false);
  const second = getOrCreateStickySamplePersona('shop.vn', cfg, false);
  assert.equal(first.id, second.id);
  assert.equal(first.fields.email, second.fields.email);

  const rerolled = getOrCreateStickySamplePersona('shop.vn', cfg, true);
  assert.notEqual(first.id, rerolled.id);
});

test('Tất cả thẻ mẫu Sandbox và thẻ Luhn ngẫu nhiên (Visa, Mastercard, Amex, JCB) đều hợp lệ chuẩn Luhn và đúng đầu BIN test', () => {
  const brands: CardBrand[] = ['visa', 'mastercard', 'amex', 'jcb'];
  for (const brand of brands) {
    const preset = buildPresetSandboxCard(brand, 'Đặng Minh Khôi');
    const spec = SANDBOX_CARD_PRESETS[brand];
    assert.equal(isValidLuhn(preset.cardNumber), true, `Preset ${brand} phải hợp lệ Luhn`);
    assert.equal(preset.cardNumber.length, spec.totalLength);
    assert.equal(preset.cvc.length, spec.cvcLength);
    assert.equal(preset.cardHolder, 'DANG MINH KHOI');

    const generated = generateLuhnSandboxCard(brand, 'Trần Hải An');
    assert.equal(isValidLuhn(generated.cardNumber), true, `Generated ${brand} phải hợp lệ Luhn`);
    assert.equal(generated.cardNumber.length, spec.totalLength);
    assert.equal(generated.cardNumber.startsWith(spec.testBinPrefix), true);
    assert.equal(generated.cvc.length, spec.cvcLength);
    assert.equal(generated.cardHolder, 'TRAN HAI AN');
  }
  // Đảm bảo kiểm tra Luhn từ chối số thẻ sai
  assert.equal(isValidLuhn('4242424242424241'), false);
});

test('Bộ sinh danh tính đa quốc gia FakeXYZ (VN, US, UK, JP) trả về quốc gia, mã bưu chính và thẻ Luhn tương ứng', () => {
  const baseCfg = {
    baseEmailForAlias: 'dev@example.com',
    passwordLength: 14,
    includeSymbols: true,
    autoCopyGeneratedPassword: false,
    enablePaymentSandbox: true,
    defaultCardBrand: 'visa' as const,
  };

  const us = generateSamplePersona('billing.test', { ...baseCfg, locale: 'us' });
  assert.equal(us.fields.country, 'United States');
  assert.match(us.fields.postalCode, /^\d{5}$/);
  assert.equal(isValidLuhn(us.paymentCard.cardNumber), true);

  const uk = generateSamplePersona('billing.test', { ...baseCfg, locale: 'uk' });
  assert.equal(uk.fields.country, 'United Kingdom');
  assert.match(uk.fields.postalCode, /^[A-Z0-9]{2,4}\s[0-9][A-Z]{2}$/);

  const jp = generateSamplePersona('billing.test', { ...baseCfg, locale: 'jp', defaultCardBrand: 'jcb' });
  assert.equal(jp.fields.country, 'Japan');
  assert.match(jp.fields.postalCode, /^\d{3}-\d{4}$/);
  assert.equal(jp.paymentCard.brand, 'jcb');
  assert.equal(isValidLuhn(jp.paymentCard.cardNumber), true);
  assert.ok(['Male', 'Female'].includes(jp.fields.gender));
});

test('Bộ thẻ kịch bản cổng thanh toán Sandbox (Declined, Insufficient, 3DS, Expired) hợp lệ Luhn và nhận diện ngược chính xác', () => {
  const scenarioIds: Array<Exclude<PaymentScenarioId, CardBrand>> = [
    'declined',
    'insufficient',
    'auth3ds',
    'expired',
  ];

  for (const id of scenarioIds) {
    const card = buildScenarioSandboxCard(id, 'Nguyễn Minh Khôi');
    assert.equal(isValidLuhn(card.cardNumber), true, `Kịch bản ${id} phải hợp lệ Luhn`);
    assert.equal(card.scenarioId, id);
    assert.equal(card.scenarioOutcome, SANDBOX_GATEWAY_SCENARIOS[id].outcome);
    assert.equal(card.cardHolder, 'NGUYEN MINH KHOI');

    const identified = identifySandboxScenario(card.formattedNumber);
    assert.ok(identified, `Phải nhận diện ngược được kịch bản ${id}`);
    assert.equal(identified.id, id);
    assert.equal(identified.outcome, SANDBOX_GATEWAY_SCENARIOS[id].outcome);
  }

  const visaDetected = identifySandboxScenario('4242 4242 4242 4242');
  assert.equal(visaDetected?.outcome, 'success');
  assert.equal(identifySandboxScenario('4000 0012 3456 7890'), null);
});
