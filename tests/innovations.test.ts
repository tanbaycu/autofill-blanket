import assert from 'node:assert/strict';
import test from 'node:test';
import { buildProfileAssignments } from '../src/filler/domFiller.js';
import { DEFAULT_STATE } from '../src/shared/constants.js';
import { generateSamplePersona } from '../src/shared/generator.js';
import {
  buildQuickSlashItems,
  expandDynamicMacros,
  extractSlashTrigger,
} from '../src/shared/macroEngine.js';
import {
  SMART_PASTE_DEMO_SAMPLE,
  STARTER_PROFILE_TEMPLATES,
  parseRawTextToProfileFields,
} from '../src/shared/smartParser.js';
import { isAutoFillOnLoadEnabled, normalizeState } from '../src/shared/storage.js';
import type { DetectedField, DetectedForm, FillableElement } from '../src/shared/types.js';

function fakeField(kind: DetectedField['kind']): DetectedField {
  return {
    element: { value: '' } as unknown as FillableElement,
    kind,
    labelText: kind,
    confidence: 0.95,
    reason: 'test',
  };
}

test('expandDynamicMacros mở rộng chính xác domain, host, rand4, alpha4, date, iso_date và uuid', () => {
  const expanded = expandDynamicMacros(
    'qa_{{domain}}_{{rand4}}_{{alpha4}}@{{host}} | {{iso_date}} | {{date}} | {{uuid}}',
    'www.shopee.vn',
  );
  assert.match(
    expanded,
    /^qa_shopee_\d{4}_[a-z]{4}@shopee\.vn \| \d{4}-\d{2}-\d{2} \| \d{2}\/\d{2}\/\d{4} \| [0-9a-f-]{36}$/i,
  );
  // Chuỗi thường không chứa {{ phải đi fast-path nguyên vẹn
  assert.equal(expandDynamicMacros('taubaycu@gmail.com', 'shopee.vn'), 'taubaycu@gmail.com');
});

test('buildProfileAssignments đồng bộ 100% cặp password và confirmPassword khi mật khẩu chứa biến động {{rand4}}', () => {
  const pwd = fakeField('password');
  const confirm = fakeField('confirmPassword');
  const user = fakeField('username');
  const form: DetectedForm = {
    container: {} as HTMLElement,
    activeField: user,
    fields: [user, pwd, confirm],
  };

  const qaProfile = STARTER_PROFILE_TEMPLATES[0].createProfile('taubaycu@gmail.com');
  const assignments = buildProfileAssignments(form, qaProfile, 'form', 'staging.all4vn.id.vn');
  const byKind = Object.fromEntries(assignments.map((a) => [a.field.kind, a.value]));

  assert.match(byKind.username, /^qa_all4vn_\d{4}$/);
  assert.match(byKind.password, /^Qa#\d{4}Auto!26$/);
  assert.equal(byKind.confirmPassword, byKind.password);
});

test('extractSlashTrigger nhận diện cú pháp // ở đầu chuỗi hoặc sau khoảng trắng và KHÔNG nhầm URL https://', () => {
  assert.deepEqual(extractSlashTrigger('//'), { prefixBefore: '', query: '' });
  assert.deepEqual(extractSlashTrigger('//tax'), { prefixBefore: '', query: 'tax' });
  assert.deepEqual(extractSlashTrigger('Liên hệ qua //phone'), {
    prefixBefore: 'Liên hệ qua ',
    query: 'phone',
  });
  // Tuyệt đối không kích hoạt nhầm trên URL chuẩn
  assert.equal(extractSlashTrigger('https://github.com/tanbaycu'), null);
  assert.equal(extractSlashTrigger('http://localhost:3000'), null);
  assert.equal(extractSlashTrigger('foo//bar'), null);
});

test('buildQuickSlashItems sinh đủ nhóm lệnh chèn nhanh từ hồ sơ, alias, mật khẩu, thẻ Visa/Luhn và UUID', () => {
  const sample = generateSamplePersona('all4vn.id.vn', DEFAULT_STATE.sampleSettings);
  const items = buildQuickSlashItems(
    DEFAULT_STATE.profiles[0],
    sample,
    DEFAULT_STATE.sampleSettings,
    'all4vn.id.vn',
  );
  const keys = new Set(items.map((i) => i.slashKey));
  assert.equal(keys.has('email'), true);
  assert.equal(keys.has('tax'), true);
  assert.equal(keys.has('alias'), true);
  assert.equal(keys.has('pass'), true);
  assert.equal(keys.has('visa'), true);
  assert.equal(keys.has('uuid'), true);
  assert.equal(keys.has('date'), true);
});

test('parseRawTextToProfileFields bóc tách chính xác văn bản chữ ký / Zalo / VAT tiếng Việt thành 12+ trường', () => {
  const parsed = parseRawTextToProfileFields(SMART_PASTE_DEMO_SAMPLE);
  assert.ok(parsed.detectedCount >= 12);
  assert.equal(parsed.fields.fullName, 'Trần Quốc Tuấn');
  assert.equal(parsed.fields.lastName, 'Trần');
  assert.equal(parsed.fields.firstName, 'Quốc Tuấn');
  assert.equal(parsed.fields.jobTitle, 'Senior QA Lead');
  assert.equal(parsed.fields.company, 'Công ty TNHH CloudViet');
  assert.equal(parsed.fields.email, 'quoctuan.qa@cloudviet.vn');
  assert.equal(parsed.fields.username, 'quoctuan.qa');
  assert.equal(parsed.fields.phone, '0978412639');
  assert.equal(parsed.fields.birthDate, '22/08/1995');
  assert.equal(parsed.fields.taxId, '0316849201');
  assert.equal(parsed.fields.identityId, '079095018273');
  assert.equal(parsed.fields.address, '85 Cách Mạng Tháng 8');
  assert.equal(parsed.fields.ward, 'Phường Bến Thành');
  assert.equal(parsed.fields.district, 'Quận 1');
  assert.equal(parsed.fields.city, 'TP. Hồ Chí Minh');
  assert.equal(parsed.fields.website, 'https://github.com/quoctuan-qa');
});

test('STARTER_PROFILE_TEMPLATES cung cấp đủ 4 mẫu khởi tạo nhanh hợp lệ cho QA, VAT, Ứng viên IT và US Tax-Free', () => {
  assert.equal(STARTER_PROFILE_TEMPLATES.length, 4);
  for (const tpl of STARTER_PROFILE_TEMPLATES) {
    const profile = tpl.createProfile('taubaycu@gmail.com');
    assert.ok(profile.id.length > 5);
    assert.ok(profile.name.length > 3);
    assert.ok(Object.keys(profile.fields).length >= 8);
  }
  const us = STARTER_PROFILE_TEMPLATES.find((t) => t.id === 'us-taxfree')!.createProfile('');
  assert.equal(us.fields.postalCode, '19801');
  assert.equal(us.fields.country, 'United States');
});

test('normalizeState chuẩn hóa an toàn autoFillDomains và siteBindings đồng thời kiểm tra isAutoFillOnLoadEnabled', () => {
  const state = normalizeState({
    settings: {
      autoFillDomains: ['WWW.Localhost', 'staging.myapp.dev'],
      siteBindings: [
        {
          id: 'b-1',
          hostname: 'WWW.Erp.Internal.vn',
          selectorKey: 'input[name="ctl00$txt04"]',
          fieldLabel: 'Mã số thuế',
          targetKind: 'taxId',
          createdAt: 1700000000000,
        },
        // Mục hỏng thiếu selectorKey phải tự bị lọc bỏ
        { id: 'bad', hostname: 'x.com', selectorKey: '', targetKind: 'email' },
      ],
    } as never,
  });

  assert.equal(isAutoFillOnLoadEnabled(state, 'localhost'), true);
  assert.equal(isAutoFillOnLoadEnabled(state, 'www.staging.myapp.dev'), true);
  assert.equal(isAutoFillOnLoadEnabled(state, 'google.com'), false);
  assert.equal(state.settings.siteBindings.length, 1);
  assert.equal(state.settings.siteBindings[0].hostname, 'erp.internal.vn');
  assert.equal(state.settings.siteBindings[0].targetKind, 'taxId');
});

test('parseRawTextToProfileFields trả về rỗng an toàn khi văn bản đầu vào trống hoặc không có dữ liệu nhận diện', () => {
  const empty = parseRawTextToProfileFields('   \n  ');
  assert.equal(empty.detectedCount, 0);
  assert.deepEqual(empty.fields, {});
});
