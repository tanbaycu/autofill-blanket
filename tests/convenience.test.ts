import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildProfileAssignments,
  clearDetectedFormFields,
  filterEmptyFieldAssignments,
  restoreFillSnapshot,
} from '../src/filler/domFiller.js';
import { DEFAULT_STATE } from '../src/shared/constants.js';
import { evaluateSubmittedFieldsDiff } from '../src/shared/profileDiff.js';
import { normalizeState } from '../src/shared/storage.js';
import type { DetectedField, DetectedForm, FillableElement } from '../src/shared/types.js';

function makeMockElement(initialValue = ''): FillableElement {
  return {
    value: initialValue,
    isConnected: true,
    dispatchEvent: () => true,
  } as unknown as FillableElement;
}

function makeField(kind: DetectedField['kind'], initialValue = ''): DetectedField {
  return {
    element: makeMockElement(initialValue),
    kind,
    labelText: kind,
    confidence: 0.95,
    reason: 'test',
  };
}

test('evaluateSubmittedFieldsDiff trả về "none" khi toàn bộ dữ liệu đã khớp sẵn với hồ sơ đang lưu', () => {
  const personal = DEFAULT_STATE.profiles[0];
  const diff = evaluateSubmittedFieldsDiff(
    {
      email: personal.fields.email,
      fullName: personal.fields.fullName,
      phone: personal.fields.phone,
    },
    DEFAULT_STATE.profiles,
    'all4vn.id.vn',
  );
  assert.equal(diff.action, 'none');
});

test('evaluateSubmittedFieldsDiff trả về "none" nếu biểu mẫu chỉ có 1 trường (tránh làm phiền trên ô tìm kiếm/newsletter)', () => {
  const diff = evaluateSubmittedFieldsDiff(
    { email: 'brandnew@example.com' },
    DEFAULT_STATE.profiles,
    'news.vn',
  );
  assert.equal(diff.action, 'none');
});

test('evaluateSubmittedFieldsDiff trả về "update" khi trùng email hồ sơ nhưng người dùng bổ sung hoặc sửa trường mới', () => {
  const personal = DEFAULT_STATE.profiles[0];
  const diff = evaluateSubmittedFieldsDiff(
    {
      email: personal.fields.email,
      company: 'Công ty Công nghệ Mới 2026',
      taxId: '0319998887',
    },
    DEFAULT_STATE.profiles,
    'invoice.vn',
  );
  assert.equal(diff.action, 'update');
  if (diff.action === 'update') {
    assert.equal(diff.targetProfile.id, personal.id);
    assert.equal(diff.changedCount, 2);
    assert.equal(diff.mergedFields.company, 'Công ty Công nghệ Mới 2026');
    assert.equal(diff.mergedFields.taxId, '0319998887');
    assert.equal(diff.mergedFields.fullName, personal.fields.fullName);
  }
});

test('evaluateSubmittedFieldsDiff trả về "create" khi người dùng nhập tay danh tính hoàn toàn mới', () => {
  const diff = evaluateSubmittedFieldsDiff(
    {
      fullName: 'Võ Thành Công',
      email: 'thanhcong.vo@startup.vn',
      phone: '0919222333',
    },
    DEFAULT_STATE.profiles,
    'portal.startup.vn',
  );
  assert.equal(diff.action, 'create');
  if (diff.action === 'create') {
    assert.equal(diff.fieldCount, 3);
    assert.equal(diff.suggestedName, 'Võ Thành Công');
    assert.equal(diff.fields.email, 'thanhcong.vo@startup.vn');
  }
});

test('filterEmptyFieldAssignments giữ nguyên tuyệt đối các ô người dùng đã gõ chữ và chỉ lấy các ô trống', () => {
  const typedEmail = makeField('email', 'custom.typed@work.vn');
  const emptyName = makeField('fullName', '');
  const emptyPhone = makeField('phone', '   ');
  const form: DetectedForm = {
    container: {} as HTMLElement,
    activeField: emptyName,
    fields: [typedEmail, emptyName, emptyPhone],
  };

  const full = buildProfileAssignments(form, DEFAULT_STATE.profiles[0], 'form', 'shop.vn');
  assert.equal(full.length, 3);

  const emptyOnly = filterEmptyFieldAssignments(full);
  assert.equal(emptyOnly.length, 2);
  assert.deepEqual(
    emptyOnly.map((a) => a.field.kind),
    ['fullName', 'phone'],
  );
});

test('clearDetectedFormFields xoá trắng các ô có nội dung và restoreFillSnapshot khôi phục chính xác 100%', () => {
  const nameField = makeField('fullName', 'Nguyễn Minh Khôi');
  const emailField = makeField('email', 'taubaycu@gmail.com');
  const emptyField = makeField('phone', '');
  const form: DetectedForm = {
    container: {} as HTMLElement,
    activeField: nameField,
    fields: [nameField, emailField, emptyField],
  };

  const snapshot = clearDetectedFormFields(form);
  assert.equal(snapshot.length, 2);
  assert.equal((nameField.element as HTMLInputElement).value, '');
  assert.equal((emailField.element as HTMLInputElement).value, '');

  restoreFillSnapshot(snapshot);
  assert.equal((nameField.element as HTMLInputElement).value, 'Nguyễn Minh Khôi');
  assert.equal((emailField.element as HTMLInputElement).value, 'taubaycu@gmail.com');
});

test('normalizeState khởi tạo chuẩn preserveExistingValues và promptSaveOnSubmit cho tệp sao lưu cũ', () => {
  const legacy = normalizeState({ settings: { enabled: true } as never });
  assert.equal(legacy.settings.preserveExistingValues, false);
  assert.equal(legacy.settings.promptSaveOnSubmit, true);

  const custom = normalizeState({
    settings: { preserveExistingValues: true, promptSaveOnSubmit: false } as never,
  });
  assert.equal(custom.settings.preserveExistingValues, true);
  assert.equal(custom.settings.promptSaveOnSubmit, false);
});

test('evaluateSubmittedFieldsDiff không phân biệt chữ hoa/thường khi so khớp email và số điện thoại', () => {
  const personal = DEFAULT_STATE.profiles[0];
  const diff = evaluateSubmittedFieldsDiff(
    {
      email: (personal.fields.email ?? '').toUpperCase(),
      fullName: `  ${personal.fields.fullName}  `,
    },
    DEFAULT_STATE.profiles,
    'all4vn.id.vn',
  );
  assert.equal(diff.action, 'none');
});
