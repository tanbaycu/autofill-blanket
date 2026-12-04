import assert from 'node:assert/strict';
import test from 'node:test';
import { classifySignals } from '../src/detector/fieldPatterns.js';
import type { CustomFieldRule, FieldSignals } from '../src/shared/types.js';

function makeSignals(overrides: Partial<FieldSignals>): FieldSignals {
  return {
    tagName: 'input',
    type: 'text',
    autocomplete: '',
    name: '',
    id: '',
    placeholder: '',
    ariaLabel: '',
    labelText: '',
    surroundingText: '',
    role: '',
    maxLength: -1,
    hasPasswordSiblingBefore: false,
    ...overrides,
  };
}

test('Nhận diện chuẩn tất cả các trường trong modal đăng ký tiếng Việt kiểu ALL4VN', () => {
  const username = classifySignals(
    makeSignals({ labelText: 'Tên người dùng*', placeholder: 'Nhập tên người dùng' }),
  );
  assert.equal(username.kind, 'username');

  const email = classifySignals(
    makeSignals({ labelText: 'Email*', placeholder: 'Địa chỉ email' }),
  );
  assert.equal(email.kind, 'email');

  // Cực kỳ quan trọng: "Mã xác nhận email *" có chứa chữ "email" nhưng PHẢI bị loại trừ là OTP
  const emailOtp = classifySignals(
    makeSignals({
      placeholder: 'Mã xác nhận email *',
      surroundingText: 'Gửi mã xác nhận',
    }),
  );
  assert.equal(emailOtp.kind, 'excluded');

  const password = classifySignals(
    makeSignals({ type: 'password', labelText: 'Mật khẩu*', placeholder: 'Mật khẩu' }),
  );
  assert.equal(password.kind, 'password');

  const confirmPassword = classifySignals(
    makeSignals({
      type: 'password',
      placeholder: 'Xác nhận mật khẩu',
      hasPasswordSiblingBefore: true,
    }),
  );
  assert.equal(confirmPassword.kind, 'confirmPassword');

  // Ô Captcha "Mã xác nhận" + nút "Đổi hình ảnh" PHẢI bị loại trừ hoàn toàn
  const captcha = classifySignals(
    makeSignals({
      placeholder: 'Mã xác nhận',
      surroundingText: 'Đổi hình ảnh',
    }),
  );
  assert.equal(captcha.kind, 'excluded');
});

test('Nhận diện chuẩn ô xác nhận mật khẩu thứ hai ngay cả khi không có nhãn rõ ràng', () => {
  const secondPwd = classifySignals(
    makeSignals({
      type: 'password',
      placeholder: 'Nhập lại',
      hasPasswordSiblingBefore: true,
    }),
  );
  assert.equal(secondPwd.kind, 'confirmPassword');
});

test('Loại trừ các ô tìm kiếm, mã giảm giá và autocomplete="one-time-code"', () => {
  assert.equal(classifySignals(makeSignals({ type: 'search', placeholder: 'Tìm kiếm' })).kind, 'excluded');
  assert.equal(
    classifySignals(makeSignals({ placeholder: 'Nhập mã giảm giá', name: 'coupon' })).kind,
    'excluded',
  );
  assert.equal(
    classifySignals(makeSignals({ autocomplete: 'one-time-code', placeholder: 'Code' })).kind,
    'excluded',
  );
});

test('Nhận diện đúng các trường thanh toán tiếng Việt và trường tùy chỉnh theo từ khóa', () => {
  const customRules: CustomFieldRule[] = [
    {
      id: 'cf-mssv',
      label: 'Mã sinh viên',
      keywords: ['mã sinh viên', 'mssv', 'student id'],
      value: 'SE180429',
    },
  ];

  assert.equal(
    classifySignals(makeSignals({ labelText: 'Họ và tên người nhận' }), customRules).kind,
    'fullName',
  );
  assert.equal(
    classifySignals(makeSignals({ labelText: 'Số điện thoại', type: 'tel' }), customRules).kind,
    'phone',
  );
  assert.equal(
    classifySignals(makeSignals({ labelText: 'Địa chỉ nhận hàng' }), customRules).kind,
    'address',
  );
  assert.equal(
    classifySignals(makeSignals({ labelText: 'Tỉnh / Thành phố', tagName: 'select' }), customRules)
      .kind,
    'city',
  );

  const customMatch = classifySignals(
    makeSignals({ labelText: 'Mã sinh viên / Nhân sự', name: 'student_id' }),
    customRules,
  );
  assert.equal(customMatch.kind, 'custom');
  assert.equal(customMatch.customFieldId, 'cf-mssv');
});

test('Phân biệt chính xác 3 ô trong form Đổi mật khẩu (currentPassword / password / confirmPassword)', () => {
  const currentPwd = classifySignals(
    makeSignals({
      type: 'password',
      labelText: 'Mật khẩu hiện tại',
      autocomplete: 'current-password',
      hasNewPasswordInForm: true,
    }),
  );
  assert.equal(currentPwd.kind, 'currentPassword');

  // Mật khẩu mới đứng SAU mật khẩu hiện tại vẫn phải là password, tuyệt đối không bị nhầm thành confirmPassword
  const newPwd = classifySignals(
    makeSignals({
      type: 'password',
      labelText: 'Mật khẩu mới',
      autocomplete: 'new-password',
      hasPasswordSiblingBefore: false,
      hasNewPasswordInForm: true,
    }),
  );
  assert.equal(newPwd.kind, 'password');

  const confirmNewPwd = classifySignals(
    makeSignals({
      type: 'password',
      labelText: 'Nhập lại mật khẩu mới',
      autocomplete: 'new-password',
      hasPasswordSiblingBefore: true,
      hasNewPasswordInForm: true,
    }),
  );
  assert.equal(confirmNewPwd.kind, 'confirmPassword');
});

test('Nhận diện chuẩn ô đăng nhập gộp loginIdentifier (Email / SĐT / Tên đăng nhập)', () => {
  assert.equal(
    classifySignals(makeSignals({ labelText: 'Email hoặc Số điện thoại' })).kind,
    'loginIdentifier',
  );
  assert.equal(
    classifySignals(makeSignals({ placeholder: 'Tên đăng nhập / Email' })).kind,
    'loginIdentifier',
  );
  assert.equal(
    classifySignals(makeSignals({ placeholder: 'Username or Email' })).kind,
    'loginIdentifier',
  );
});

test('Chặn cứng thẻ thanh toán khi tắt Sandbox, và luôn chặn Mã PIN ngân hàng/ví cùng ô OTP tách ký tự', () => {
  assert.equal(
    classifySignals(makeSignals({ autocomplete: 'cc-number', placeholder: 'Số thẻ' }), [], {
      enablePaymentSandbox: false,
    }).kind,
    'excluded',
  );
  assert.equal(
    classifySignals(makeSignals({ autocomplete: 'cc-csc', labelText: 'Mã CVV thẻ thanh toán' }), [], {
      enablePaymentSandbox: false,
    }).kind,
    'excluded',
  );
  assert.equal(
    classifySignals(makeSignals({ autocomplete: 'cc-exp', placeholder: 'MM/YY' }), [], {
      enablePaymentSandbox: false,
    }).kind,
    'excluded',
  );
  // Mã PIN ngân hàng / ví điện tử và ô OTP tách ký tự LUÔN bị chặn kể cả khi bật Payment Sandbox
  assert.equal(
    classifySignals(makeSignals({ labelText: 'Mã PIN ngân hàng', name: 'bank_pin' }), [], {
      enablePaymentSandbox: true,
    }).kind,
    'excluded',
  );
  assert.equal(
    classifySignals(makeSignals({ labelText: 'Mã PIN ví điện tử', name: 'wallet_pin' }), [], {
      enablePaymentSandbox: true,
    }).kind,
    'excluded',
  );
  assert.equal(
    classifySignals(makeSignals({ maxLength: 1, inputMode: 'numeric', isSplitOtpBox: true }), [], {
      enablePaymentSandbox: true,
    }).kind,
    'excluded',
  );
});

test('Nhận diện chuẩn các ô thẻ thanh toán kiểm thử FakeXYZ/Sandbox và trường Quốc gia khi bật Sandbox', () => {
  assert.equal(
    classifySignals(makeSignals({ autocomplete: 'cc-number', placeholder: 'Số thẻ thanh toán' })).kind,
    'cardNumber',
  );
  assert.equal(
    classifySignals(makeSignals({ autocomplete: 'cc-name', labelText: 'Tên chủ thẻ (In hoa không dấu)' })).kind,
    'cardHolder',
  );
  assert.equal(
    classifySignals(makeSignals({ autocomplete: 'cc-exp', placeholder: 'MM / YY' })).kind,
    'cardExpiry',
  );
  assert.equal(
    classifySignals(makeSignals({ autocomplete: 'cc-exp-month', labelText: 'Tháng hết hạn' })).kind,
    'cardExpiryMonth',
  );
  assert.equal(
    classifySignals(makeSignals({ autocomplete: 'cc-exp-year', labelText: 'Năm hết hạn' })).kind,
    'cardExpiryYear',
  );
  assert.equal(
    classifySignals(makeSignals({ autocomplete: 'cc-csc', labelText: 'CVV / CVC' })).kind,
    'cardCvc',
  );
  assert.equal(
    classifySignals(makeSignals({ autocomplete: 'country-name', labelText: 'Quốc gia thanh toán' })).kind,
    'country',
  );
});

test('Nhận diện đúng 6 trường thực tế mới: Quận/Huyện, Phường/Xã, MST, CCCD, Chức danh và Bio', () => {
  assert.equal(classifySignals(makeSignals({ labelText: 'Quận / Huyện' })).kind, 'district');
  assert.equal(classifySignals(makeSignals({ labelText: 'Phường / Xã' })).kind, 'ward');
  // Kiểm chứng "Nhập mã số thuế" không bị chặn nhầm bởi quy tắc OTP "nhập mã"
  assert.equal(
    classifySignals(makeSignals({ labelText: 'Mã số thuế', placeholder: 'Nhập mã số thuế 10 số' })).kind,
    'taxId',
  );
  assert.equal(
    classifySignals(makeSignals({ labelText: 'Số CCCD / Hộ chiếu', name: 'identity_id' })).kind,
    'identityId',
  );
  assert.equal(
    classifySignals(makeSignals({ labelText: 'Chức danh / Phòng ban', autocomplete: 'organization-title' })).kind,
    'jobTitle',
  );
  assert.equal(
    classifySignals(makeSignals({ tagName: 'textarea', labelText: 'Ghi chú giao hàng' })).kind,
    'bio',
  );
});

test('Chống bật gợi ý nhầm trên ô chat AI, bình luận, trình soạn code và textarea không có nhãn', () => {
  assert.equal(
    classifySignals(makeSignals({ tagName: 'textarea', placeholder: 'Ask anything...' })).kind,
    'excluded',
  );
  assert.equal(
    classifySignals(makeSignals({ tagName: 'textarea', placeholder: 'Viết bình luận của bạn' })).kind,
    'excluded',
  );
  assert.equal(
    classifySignals(makeSignals({ tagName: 'textarea', labelText: 'Commit message' })).kind,
    'excluded',
  );
  // Textarea trống không nhãn KHÔNG được tự đoán là bio (tránh bật nhầm trên web chat/forum)
  assert.equal(
    classifySignals(makeSignals({ tagName: 'textarea', placeholder: '' })).kind,
    'unknown',
  );
});

test('Loại trừ các trường thương mại & ngân hàng không phải dữ liệu cá nhân (tên sản phẩm, số tiền, số tài khoản)', () => {
  assert.equal(
    classifySignals(makeSignals({ labelText: 'Tên sản phẩm', name: 'product_name' })).kind,
    'excluded',
  );
  assert.equal(
    classifySignals(makeSignals({ labelText: 'Số lượng', name: 'quantity' })).kind,
    'excluded',
  );
  assert.equal(
    classifySignals(makeSignals({ labelText: 'Số tiền thanh toán', name: 'amount' })).kind,
    'excluded',
  );
  assert.equal(
    classifySignals(makeSignals({ labelText: 'Số tài khoản ngân hàng', name: 'bank_account' })).kind,
    'excluded',
  );
  assert.equal(
    classifySignals(makeSignals({ labelText: 'Mã đơn hàng', name: 'order_id' })).kind,
    'excluded',
  );
});

test('Nhận diện chuẩn ngày sinh tách 3 ô (birthDay / birthMonth / birthYear) và Giới tính (gender)', () => {
  assert.equal(
    classifySignals(makeSignals({ autocomplete: 'bday-day', labelText: 'Ngày' })).kind,
    'birthDay',
  );
  assert.equal(
    classifySignals(makeSignals({ autocomplete: 'bday-month', labelText: 'Tháng sinh' })).kind,
    'birthMonth',
  );
  assert.equal(
    classifySignals(makeSignals({ autocomplete: 'bday-year', labelText: 'Năm sinh' })).kind,
    'birthYear',
  );
  assert.equal(
    classifySignals(makeSignals({ labelText: 'Giới tính', tagName: 'select' })).kind,
    'gender',
  );
  assert.equal(
    classifySignals(makeSignals({ autocomplete: 'sex', labelText: 'Gender' })).kind,
    'gender',
  );
});
