import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyElementTextTransformAndLimit,
  formatPhoneForConstraints,
} from '../src/filler/valueFormatter.js';
import { DEFAULT_STATE } from '../src/shared/constants.js';
import {
  decryptVaultToState,
  encryptStateToVault,
  isEncryptedVaultPayload,
  mergeExtensionStates,
} from '../src/shared/cryptoVault.js';
import { generateSamplePersona } from '../src/shared/generator.js';
import { getFieldLabel, tr } from '../src/shared/i18n.js';
import { buildQuickSlashItems, expandDynamicMacros } from '../src/shared/macroEngine.js';
import { normalizeState } from '../src/shared/storage.js';
import type { ExtensionState, FillableElement } from '../src/shared/types.js';

test('encryptStateToVault + decryptVaultToState mã hóa/giải mã chuẩn AES-256-GCM và giữ nguyên dữ liệu', async () => {
  const original: ExtensionState = structuredClone(DEFAULT_STATE);
  original.aiSettings.apiKey = 'sk-secret-vault-key-999';
  original.profiles[0].fields.identityId = '079098014628';

  const envelope = await encryptStateToVault(original, 'MatKhauVault#2026', true);
  assert.equal(isEncryptedVaultPayload(envelope), true);
  assert.equal(envelope.format, 'afb-encrypted-vault');
  assert.equal(envelope.kdf, 'PBKDF2-SHA256');
  // Đảm bảo plaintext nhạy cảm không bao giờ xuất hiện trong phong bì mã hóa
  const rawEnvelopeText = JSON.stringify(envelope);
  assert.equal(rawEnvelopeText.includes('sk-secret-vault-key-999'), false);
  assert.equal(rawEnvelopeText.includes('079098014628'), false);

  const decrypted = await decryptVaultToState(envelope, 'MatKhauVault#2026');
  assert.equal(decrypted.aiSettings.apiKey, 'sk-secret-vault-key-999');
  assert.equal(decrypted.profiles[0].fields.identityId, '079098014628');
  assert.equal(decrypted.profiles.length, original.profiles.length);
});

test('decryptVaultToState từ chối sai mật khẩu và encryptStateToVault chặn mật khẩu dưới 4 ký tự', async () => {
  await assert.rejects(
    () => encryptStateToVault(DEFAULT_STATE, '123'),
    /tối thiểu 4 ký tự/,
  );

  const envelope = await encryptStateToVault(DEFAULT_STATE, 'PassDung2026');
  await assert.rejects(
    () => decryptVaultToState(envelope, 'PassSai2026'),
    /không đúng|bị hỏng/,
  );
  assert.equal(isEncryptedVaultPayload(DEFAULT_STATE), false);
});

test('mergeExtensionStates gộp thông minh hồ sơ trùng, thêm hồ sơ mới không phá mặc định và khử trùng siteBindings', () => {
  const current: ExtensionState = structuredClone(DEFAULT_STATE);
  current.profiles = [structuredClone(DEFAULT_STATE.profiles[0])];
  current.profiles[0].fields.company = '';
  current.settings.disabledDomains = ['docs.google.com'];
  current.settings.siteBindings = [
    {
      id: 'b-1',
      hostname: 'app.example.vn',
      selectorKey: 'input#f1',
      fieldLabel: 'Họ và tên',
      targetKind: 'fullName',
      createdAt: 1000,
    },
  ];

  const incoming: ExtensionState = structuredClone(DEFAULT_STATE);
  incoming.profiles = [
    {
      ...structuredClone(DEFAULT_STATE.profiles[0]),
      fields: {
        ...DEFAULT_STATE.profiles[0].fields,
        company: 'Công ty Cổ phần Sao Việt',
      },
      preferredDomains: ['staging.example.vn'],
    },
    {
      id: 'profile-team-qa',
      name: 'QA Staging Team',
      subtitle: 'Hồ sơ nhập từ đồng đội',
      isDefault: true,
      preferredDomains: ['qa.example.vn'],
      fields: {
        fullName: 'Trần Quốc Tuấn',
        email: 'qa.team@example.vn',
      },
      customFields: [],
      updatedAt: 2000,
    },
  ];
  incoming.settings.disabledDomains = ['docs.google.com', 'mail.google.com'];
  incoming.settings.autoFillDomains = ['localhost'];
  incoming.settings.siteBindings = [
    {
      id: 'b-dup',
      hostname: 'app.example.vn',
      selectorKey: 'input#f1',
      fieldLabel: 'Họ và tên',
      targetKind: 'fullName',
      createdAt: 2000,
    },
    {
      id: 'b-2',
      hostname: 'app.example.vn',
      selectorKey: 'input#f2',
      fieldLabel: 'Mã số thuế',
      targetKind: 'taxId',
      createdAt: 2001,
    },
  ];

  const report = mergeExtensionStates(current, incoming);
  assert.equal(report.addedProfiles, 1);
  assert.equal(report.updatedProfiles, 1);
  assert.equal(report.addedBindings, 1);
  assert.equal(report.state.profiles.length, 2);
  assert.equal(report.state.profiles[0].isDefault, true);
  assert.equal(report.state.profiles[1].isDefault, false);
  assert.equal(report.state.profiles[0].fields.company, 'Công ty Cổ phần Sao Việt');
  assert.deepEqual(report.state.settings.disabledDomains, ['docs.google.com', 'mail.google.com']);
  assert.deepEqual(report.state.settings.autoFillDomains, ['localhost']);
  assert.equal(report.state.settings.siteBindings.length, 2);
});

test('expandDynamicMacros mở rộng đúng các biến QA mới (plus_days, date_plus, phone_vn, tax_vn, cccd_vn)', () => {
  const isoPlus7 = expandDynamicMacros('{{plus_days:7}}');
  const dmyPlus3 = expandDynamicMacros('{{date_plus:3}}');
  const vnPhone = expandDynamicMacros('{{phone_vn}}');
  const vnTax = expandDynamicMacros('{{tax_vn}}');
  const vnCccd = expandDynamicMacros('{{cccd_vn}}');

  assert.match(isoPlus7, /^\d{4}-\d{2}-\d{2}$/);
  assert.match(dmyPlus3, /^\d{2}\/\d{2}\/\d{4}$/);
  assert.match(vnPhone, /^0[3789]\d{8}$/);
  assert.match(vnTax, /^[08]\d{9}$/);
  assert.match(vnCccd, /^(001|031|048|079|092)[01]\d{8}$/);

  const sample = generateSamplePersona('shop.vn', DEFAULT_STATE.sampleSettings);
  const slashItems = buildQuickSlashItems(
    DEFAULT_STATE.profiles[0],
    sample,
    DEFAULT_STATE.sampleSettings,
    'shop.vn',
  );
  const keys = new Set(slashItems.map((i) => i.slashKey));
  assert.equal(keys.has('phone_rand'), true);
  assert.equal(keys.has('cccd_rand'), true);
  assert.equal(keys.has('tax_rand'), true);
  assert.equal(keys.has('next7d'), true);
});

test('formatPhoneForConstraints hỗ trợ mặt nạ SĐT 4-3-3 VN, 3-3-4 gạch ngang và (xxx) xxx-xxxx Mỹ', () => {
  assert.equal(
    formatPhoneForConstraints('0918426739', { placeholder: '0912 345 678' }),
    '0918 426 739',
  );
  assert.equal(
    formatPhoneForConstraints('+84918426739', { placeholder: '0912.345.678' }),
    '0918.426.739',
  );
  assert.equal(
    formatPhoneForConstraints('0918426739', { placeholder: '090-123-4567' }),
    '091-842-6739',
  );
  assert.equal(
    formatPhoneForConstraints('+15035550192', { placeholder: '(503) 555-0192' }),
    '(503) 555-0192',
  );
  // Regression checks cho hành vi cũ
  assert.equal(
    formatPhoneForConstraints('0918426739', { placeholder: '+84 912 345 678' }),
    '+84918426739',
  );
  assert.equal(
    formatPhoneForConstraints('+84918426739', { placeholder: '0912 345 678', maxLength: 10 }),
    '0918426739',
  );
});

test('applyElementTextTransformAndLimit chuyển in hoa không dấu cho ô NGUYEN VAN A và giữ nguyên mật khẩu', () => {
  const upperMock = {
    placeholder: 'NGUYEN VAN A',
    maxLength: 20,
    dataset: {},
  } as unknown as FillableElement;

  assert.equal(
    applyElementTextTransformAndLimit('Nguyễn Minh Khôi', upperMock, 'fullName'),
    'NGUYEN MINH KHOI',
  );
  assert.equal(
    applyElementTextTransformAndLimit('Mk#94Kh0i!26', upperMock, 'password'),
    'Mk#94Kh0i!26',
  );

  const shortMock = {
    placeholder: 'Nhập tên',
    maxLength: 6,
    dataset: {},
  } as unknown as FillableElement;
  assert.equal(
    applyElementTextTransformAndLimit('taubaycu99', shortMock, 'username'),
    'taubay',
  );
});

test('Hỗ trợ song ngữ EN/VI đầy đủ cho uiLanguage, nhãn trường và Slash Command Palette', () => {
  assert.equal(normalizeState({}).settings.uiLanguage, 'vi');
  assert.equal(normalizeState({ settings: { uiLanguage: 'en' } }).settings.uiLanguage, 'en');
  assert.equal(getFieldLabel('fullName', 'en'), 'Full name');
  assert.equal(getFieldLabel('fullName', 'vi'), 'Họ và tên');
  assert.equal(tr('en', 'Hoàn tác', 'Undo'), 'Undo');
  assert.equal(tr('vi', 'Hoàn tác', 'Undo'), 'Hoàn tác');

  const sample = generateSamplePersona('stripe.com', DEFAULT_STATE.sampleSettings);
  const enItems = buildQuickSlashItems(
    DEFAULT_STATE.profiles[0],
    sample,
    DEFAULT_STATE.sampleSettings,
    'stripe.com',
    'en',
  );
  const emailItem = enItems.find((i) => i.slashKey === 'email');
  assert.equal(emailItem?.label, 'Profile email');
});
