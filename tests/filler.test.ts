import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildPaymentCardAssignments,
  buildProfileAssignments,
  buildSampleAssignments,
  buildStrongPasswordAssignments,
} from '../src/filler/domFiller.js';
import {
  formatBirthDateForConstraints,
  formatCardExpiryForConstraints,
  formatCardNumberForConstraints,
  formatPhoneForConstraints,
  matchesAdministrativeOption,
  matchesSelectOption,
  normalizeAdministrativeName,
} from '../src/filler/valueFormatter.js';
import { DEFAULT_STATE } from '../src/shared/constants.js';
import { generateSamplePersona } from '../src/shared/generator.js';
import { buildPresetSandboxCard, isValidLuhn } from '../src/shared/paymentGenerator.js';
import { isDomainDisabled, isDomainMatchedForProfile, normalizeState } from '../src/shared/storage.js';
import type { DetectedField, DetectedForm, FillableElement } from '../src/shared/types.js';

function fakeField(
  kind: DetectedField['kind'],
  value = '',
  customFieldId?: string,
  extraElement?: Record<string, unknown>,
  labelText?: string,
): DetectedField {
  const element = { value, ...(extraElement ?? {}) } as unknown as FillableElement;
  return {
    element,
    kind,
    customFieldId,
    labelText: labelText ?? kind,
    confidence: 0.95,
    reason: 'test',
  };
}

function makeRegisterForm(): DetectedForm {
  const username = fakeField('username');
  const email = fakeField('email');
  const password = fakeField('password');
  const confirmPassword = fakeField('confirmPassword');
  return {
    container: {} as HTMLElement,
    activeField: username,
    fields: [username, email, password, confirmPassword],
  };
}

test('buildProfileAssignments điền đủ 4 trường đăng ký và khớp 100% mật khẩu + xác nhận mật khẩu', () => {
  const form = makeRegisterForm();
  const profile = DEFAULT_STATE.profiles[0];

  const assignments = buildProfileAssignments(form, profile, 'form');
  assert.equal(assignments.length, 4);

  const byKind = Object.fromEntries(assignments.map((a) => [a.field.kind, a]));
  assert.equal(byKind.username.value, profile.fields.username);
  assert.equal(byKind.email.value, profile.fields.email);
  assert.equal(byKind.password.value, profile.fields.password);
  assert.equal(byKind.confirmPassword.value, byKind.password.value);

  // Preview của mật khẩu phải được che bằng dấu chấm tròn để không lộ trên màn hình khi hover
  assert.match(byKind.password.maskedPreview, /^•+$/);
  assert.match(byKind.confirmPassword.maskedPreview, /^•+$/);
});

test('buildProfileAssignments chế độ điền 1 ô chỉ điền đúng ô đang focus', () => {
  const form = makeRegisterForm();
  const profile = DEFAULT_STATE.profiles[0];

  const single = buildProfileAssignments(form, profile, 'field');
  assert.equal(single.length, 1);
  assert.equal(single[0].field.kind, 'username');
  assert.equal(single[0].value, profile.fields.username);
});

test('buildProfileAssignments khớp chính xác trường tùy chỉnh theo customFieldId', () => {
  const customField = fakeField('custom', '', 'cf-student-id');
  const form: DetectedForm = {
    container: {} as HTMLElement,
    activeField: customField,
    fields: [customField],
  };

  const assignments = buildProfileAssignments(form, DEFAULT_STATE.profiles[0], 'form');
  assert.equal(assignments.length, 1);
  assert.equal(assignments[0].value, 'SE180429');
});

test('buildSampleAssignments và buildStrongPasswordAssignments giữ đồng bộ cặp mật khẩu', () => {
  const form = makeRegisterForm();
  const persona = generateSamplePersona('all4vn.id.vn', DEFAULT_STATE.sampleSettings);

  const sampleAssignments = buildSampleAssignments(form, persona, 'form', true);
  const byKind = Object.fromEntries(sampleAssignments.map((a) => [a.field.kind, a]));
  assert.equal(byKind.email.value, 'taubaycu+all4vn@gmail.com');
  assert.equal(byKind.password.value, byKind.confirmPassword.value);

  const strongPwd = 'K9#mP2$vL8@qR4';
  const pwdOnly = buildStrongPasswordAssignments(form, strongPwd);
  assert.equal(pwdOnly.length, 2);
  assert.equal(pwdOnly[0].value, strongPwd);
  assert.equal(pwdOnly[1].value, strongPwd);
});

test('normalizeState và isDomainDisabled xử lý an toàn dữ liệu thiếu trường và tiền tố www', () => {
  const recovered = normalizeState({ profiles: [], settings: { disabledDomains: ['WWW.All4VN.id.vn'] } });
  assert.ok(recovered.profiles.length >= 1);
  assert.equal(recovered.profiles.some((p) => p.isDefault), true);
  assert.equal(isDomainDisabled(recovered, 'all4vn.id.vn'), true);
  assert.equal(isDomainDisabled(recovered, 'www.all4vn.id.vn'), true);
  assert.equal(isDomainDisabled(recovered, 'google.com'), false);
});

test('buildStrongPasswordAssignments trên form Đổi mật khẩu 3 ô KHÔNG ghi đè currentPassword bằng mật khẩu mới', () => {
  const cur = fakeField('currentPassword');
  const next = fakeField('password');
  const confirm = fakeField('confirmPassword');
  const form: DetectedForm = {
    container: {} as HTMLElement,
    activeField: next,
    fields: [cur, next, confirm],
  };

  const strongNewPwd = 'New#Str0ng!Pwd99';
  const savedOldPwd = 'OldSaved#123';
  const assignments = buildStrongPasswordAssignments(form, strongNewPwd, savedOldPwd);
  const byKind = Object.fromEntries(assignments.map((a) => [a.field.kind, a.value]));

  assert.equal(byKind.currentPassword, savedOldPwd);
  assert.equal(byKind.password, strongNewPwd);
  assert.equal(byKind.confirmPassword, strongNewPwd);
  assert.notEqual(byKind.currentPassword, byKind.password);
});

test('buildProfileAssignments tự định dạng ngày sinh ISO, SĐT +84 và suy luận loginIdentifier theo nhãn', () => {
  const isoDob = fakeField('birthDate', '', undefined, { type: 'date', placeholder: '' });
  const intlPhone = fakeField('phone', '', undefined, { placeholder: '+84 912 345 678', maxLength: -1 });
  const loginUserFirst = fakeField('loginIdentifier', '', undefined, {}, 'Tên đăng nhập hoặc Email');
  const loginEmailFirst = fakeField('loginIdentifier', '', undefined, {}, 'Email hoặc Số điện thoại');

  const form: DetectedForm = {
    container: {} as HTMLElement,
    activeField: isoDob,
    fields: [isoDob, intlPhone, loginUserFirst, loginEmailFirst],
  };

  const assignments = buildProfileAssignments(form, DEFAULT_STATE.profiles[0], 'form');
  assert.equal(assignments[0].value, '1998-06-14');
  assert.equal(assignments[1].value, '+84918426739');
  assert.equal(assignments[2].value, 'taubaycu');
  assert.equal(assignments[3].value, 'taubaycu@gmail.com');
});

test('valueFormatter chuyển đổi ngày sinh, SĐT và chuẩn hóa địa danh hành chính Việt Nam chính xác', () => {
  assert.equal(formatBirthDateForConstraints('14/06/1998', { type: 'date' }), '1998-06-14');
  assert.equal(formatBirthDateForConstraints('1998-06-14', { placeholder: 'dd/mm/yyyy' }), '14/06/1998');
  assert.equal(formatBirthDateForConstraints('14/06/1998', { placeholder: 'mm/dd/yyyy' }), '06/14/1998');

  assert.equal(formatPhoneForConstraints('0918426739', { placeholder: '+84 912 345 678' }), '+84918426739');
  assert.equal(formatPhoneForConstraints('+84918426739', { maxLength: 10 }), '0918426739');

  assert.equal(normalizeAdministrativeName('79 - Thành phố Hồ Chí Minh'), 'ho chi minh');
  assert.equal(normalizeAdministrativeName('TP. Hồ Chí Minh'), 'ho chi minh');
  assert.equal(matchesAdministrativeOption('79 - Thành phố Hồ Chí Minh', 'TP. Hồ Chí Minh'), true);
  assert.equal(matchesAdministrativeOption('Q. 1', 'Quận 1'), true);
  // Đảm bảo Quận 1 không khớp nhầm Quận 10
  assert.equal(matchesAdministrativeOption('Q. 10', 'Quận 1'), false);
  assert.equal(matchesAdministrativeOption('P. Bến Nghé', 'Phường Bến Nghé'), true);
});

test('isDomainMatchedForProfile khớp tên miền chính và tên miền con (subdomain)', () => {
  const workProfile = DEFAULT_STATE.profiles[1]; // preferredDomains: ['linkedin.com', 'github.com']
  assert.equal(isDomainMatchedForProfile(workProfile, 'github.com'), true);
  assert.equal(isDomainMatchedForProfile(workProfile, 'gist.github.com'), true);
  assert.equal(isDomainMatchedForProfile(workProfile, 'www.linkedin.com'), true);
  assert.equal(isDomainMatchedForProfile(workProfile, 'fakegithub.com'), false);
});

test('normalizeState tương thích ngược 100% với tệp sao lưu JSON v1 cũ chưa có preferredDomains', () => {
  const legacyBackup = {
    version: 1,
    profiles: [
      {
        id: 'legacy-1',
        name: 'Hồ sơ cũ',
        subtitle: '',
        isDefault: true,
        fields: { username: 'olduser', email: 'old@example.com' },
        customFields: [],
        updatedAt: 1700000000000,
      },
    ],
  };
  const normalized = normalizeState(legacyBackup);
  assert.equal(normalized.profiles.length, 1);
  assert.deepEqual(normalized.profiles[0].preferredDomains, []);
  assert.equal(normalized.profiles[0].fields.username, 'olduser');
});

test('buildProfileAssignments suy luận firstName và lastName từ fullName và bỏ qua trường trống', () => {
  const first = fakeField('firstName');
  const last = fakeField('lastName');
  const form: DetectedForm = {
    container: {} as HTMLElement,
    activeField: first,
    fields: [first, last],
  };
  const profileOnlyFull = {
    ...DEFAULT_STATE.profiles[0],
    fields: { fullName: 'Trần Hoàng Long' },
  };
  const res = buildProfileAssignments(form, profileOnlyFull, 'form');
  assert.equal(res[0].value, 'Hoàng Long');
  assert.equal(res[1].value, 'Trần');
});

test('buildProfileAssignments tự fallback sang fallbackKind chuẩn khi hồ sơ không chứa customFieldId của hồ sơ khác', () => {
  const shadowedTaxField: DetectedField = {
    ...fakeField('custom', '', 'cf-other-profile-tax'),
    fallbackKind: 'taxId',
  };
  const form: DetectedForm = {
    container: {} as HTMLElement,
    activeField: shadowedTaxField,
    fields: [shadowedTaxField],
  };
  const res = buildProfileAssignments(form, DEFAULT_STATE.profiles[0], 'form');
  assert.equal(res.length, 1);
  assert.equal(res[0].value, DEFAULT_STATE.profiles[0].fields.taxId);
});

test('buildProfileAssignments TUYỆT ĐỐI bỏ qua tất cả ô thẻ thanh toán để bảo vệ hồ sơ cá nhân', () => {
  const holder = fakeField('cardHolder');
  const num = fakeField('cardNumber');
  const exp = fakeField('cardExpiry');
  const cvc = fakeField('cardCvc');
  const zip = fakeField('postalCode');
  const form: DetectedForm = {
    container: {} as HTMLElement,
    activeField: num,
    fields: [holder, num, exp, cvc, zip],
  };

  const assignments = buildProfileAssignments(form, DEFAULT_STATE.profiles[0], 'form');
  assert.equal(assignments.length, 1);
  assert.equal(assignments[0].field.kind, 'postalCode');
});

test('buildPaymentCardAssignments điền đủ thẻ Luhn, tôn trọng maxLength/placeholder và hỗ trợ Amex 15 số', () => {
  const holder = fakeField('cardHolder');
  const numCompact = fakeField('cardNumber', '', undefined, { maxLength: 16 });
  const expShort = fakeField('cardExpiry', '', undefined, { maxLength: 4 });
  const expFull = fakeField('cardExpiry', '', undefined, { placeholder: 'MM/YYYY', maxLength: 7 });
  const cvc = fakeField('cardCvc');
  const country = fakeField('country');
  const zip = fakeField('postalCode');

  const visa = buildPresetSandboxCard('visa', 'Nguyễn Minh Khôi');
  const usPersona = generateSamplePersona('stripe.test', {
    ...DEFAULT_STATE.sampleSettings,
    locale: 'us',
  });
  const form: DetectedForm = {
    container: {} as HTMLElement,
    activeField: numCompact,
    fields: [holder, numCompact, expShort, expFull, cvc, country, zip],
  };

  const assignments = buildPaymentCardAssignments(form, visa, usPersona, 'form');
  assert.equal(assignments.length, 7);
  assert.equal(assignments[0].value, 'NGUYEN MINH KHOI');
  assert.equal(assignments[1].value, '4242424242424242');
  assert.equal(assignments[2].value, '0829');
  assert.equal(assignments[3].value, '08/2029');
  assert.equal(assignments[4].value, '424');
  assert.equal(assignments[5].value, 'United States');
  assert.match(assignments[6].value, /^\d{5}$/);

  const amex = buildPresetSandboxCard('amex', 'Lê Hải Đăng');
  assert.equal(formatCardNumberForConstraints(amex.cardNumber, 'amex', { maxLength: 23 }), '3782 822463 10005');
  assert.equal(formatCardExpiryForConstraints('06', '30', '2030', { placeholder: 'MM/YY' }), '06/30');
  assert.equal(amex.cvc.length, 4);
});

test('buildSampleAssignments tự động điền thẻ kiểm thử Luhn khi biểu mẫu có ô thanh toán', () => {
  const num = fakeField('cardNumber');
  const exp = fakeField('cardExpiry');
  const cvc = fakeField('cardCvc');
  const form: DetectedForm = {
    container: {} as HTMLElement,
    activeField: num,
    fields: [num, exp, cvc],
  };
  const persona = generateSamplePersona('checkout.test', {
    ...DEFAULT_STATE.sampleSettings,
    locale: 'us',
    defaultCardBrand: 'mastercard',
  });

  const assignments = buildSampleAssignments(form, persona, 'form', false);
  assert.equal(assignments.length, 3);
  assert.equal(isValidLuhn(assignments[0].value), true);
  assert.match(assignments[1].value, /^\d{2}\/\d{2}$/);
  assert.match(assignments[2].value, /^\d{3}$/);
});

test('normalizeState chuẩn hóa locale cũ "en" thành "us" và bật mặc định Payment Sandbox', () => {
  const normalized = normalizeState({
    sampleSettings: {
      locale: 'en' as never,
    } as never,
  });
  assert.equal(normalized.sampleSettings.locale, 'us');
  assert.equal(normalized.sampleSettings.enablePaymentSandbox, true);
  assert.equal(normalized.sampleSettings.defaultCardBrand, 'visa');
});

test('buildProfileAssignments tự tách ngày sinh thành 3 ô birthDay / birthMonth / birthYear và điền gender', () => {
  const day = fakeField('birthDay');
  const month = fakeField('birthMonth');
  const year = fakeField('birthYear');
  const gender = fakeField('gender');
  const form: DetectedForm = {
    container: {} as HTMLElement,
    activeField: day,
    fields: [day, month, year, gender],
  };

  const assignments = buildProfileAssignments(form, DEFAULT_STATE.profiles[0], 'form');
  assert.equal(assignments.length, 4);
  assert.equal(assignments[0].value, '14');
  assert.equal(assignments[1].value, '06');
  assert.equal(assignments[2].value, '1998');
  assert.equal(assignments[3].value, 'Nam');
});

test('matchesSelectOption khớp chéo mã quốc gia ISO-2/ISO-3, tháng tên tiếng Anh/Việt, năm 2/4 số và giới tính', () => {
  // Quốc gia ISO-2 <-> tên đầy đủ
  assert.equal(matchesSelectOption('US', 'United States (US)', 'United States', 'country'), true);
  assert.equal(matchesSelectOption('VN', 'Việt Nam (VN)', 'Việt Nam', 'country'), true);
  assert.equal(matchesSelectOption('GB', 'United Kingdom', 'United Kingdom', 'country'), true);
  assert.equal(matchesSelectOption('JP', 'Japan', 'Japan', 'country'), true);
  assert.equal(matchesSelectOption('US', 'United States', 'Việt Nam', 'country'), false);

  // Tháng hết hạn / tháng sinh
  assert.equal(matchesSelectOption('8', '08 - August', '08', 'cardExpiryMonth'), true);
  assert.equal(matchesSelectOption('08', 'Tháng 8', '08', 'birthMonth'), true);
  assert.equal(matchesSelectOption('aug', 'August', '08', 'cardExpiryMonth'), true);
  assert.equal(matchesSelectOption('09', 'September', '08', 'cardExpiryMonth'), false);

  // Năm 2 số <-> 4 số & Ngày
  assert.equal(matchesSelectOption('29', '2029', '2029', 'cardExpiryYear'), true);
  assert.equal(matchesSelectOption('2029', '2029', '29', 'cardExpiryYear'), true);
  assert.equal(matchesSelectOption('4', 'Ngày 04', '04', 'birthDay'), true);

  // Giới tính song ngữ
  assert.equal(matchesSelectOption('M', 'Male', 'Nam', 'gender'), true);
  assert.equal(matchesSelectOption('F', 'Female', 'Nữ', 'gender'), true);
  assert.equal(matchesSelectOption('M', 'Male', 'Nữ', 'gender'), false);
});
