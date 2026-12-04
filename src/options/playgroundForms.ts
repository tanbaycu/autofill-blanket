import { tr } from '../shared/i18n.js';
import { identifySandboxScenario, isValidLuhn } from '../shared/paymentGenerator.js';
import type { UILanguage } from '../shared/types.js';
import {
  attachPasswordEyeButton,
  createCustomSelect,
  type CustomSelectController,
} from '../shared/uiControls.js';

export type PlaygroundFormId =
  | 'register'
  | 'auth_security'
  | 'checkout'
  | 'kyc_invoice'
  | 'custom'
  | 'payment_sandbox';

export interface PlaygroundFieldMeta {
  name: string;
  label: string;
  mode: 'autofill' | 'skip';
  reason: string;
  isPassword?: boolean;
}

export interface RenderedPlaygroundHandle {
  formEl: HTMLFormElement;
  fieldsMeta: PlaygroundFieldMeta[];
  getValues: () => Record<string, string>;
  getFieldElement: (name: string) => Element | null;
  destroy: () => void;
}

const CITY_OPTIONS = [
  { value: '79 - Thành phố Hồ Chí Minh', label: '79 - Thành phố Hồ Chí Minh' },
  { value: '01 - Thành phố Hà Nội', label: '01 - Thành phố Hà Nội' },
  { value: '48 - Thành phố Đà Nẵng', label: '48 - Thành phố Đà Nẵng' },
  { value: '92 - Thành phố Cần Thơ', label: '92 - Thành phố Cần Thơ' },
  { value: '31 - Thành phố Hải Phòng', label: '31 - Thành phố Hải Phòng' },
] as const;

const DISTRICTS_BY_CITY: Record<string, ReadonlyArray<{ value: string; label: string }>> = {
  '79 - Thành phố Hồ Chí Minh': [
    { value: 'Q. 10', label: 'Q. 10' },
    { value: 'Q. 1', label: 'Q. 1' },
    { value: 'Q. 3', label: 'Q. 3' },
  ],
  '01 - Thành phố Hà Nội': [
    { value: 'Q. Cầu Giấy', label: 'Q. Cầu Giấy' },
    { value: 'Q. Ba Đình', label: 'Q. Ba Đình' },
  ],
  '48 - Thành phố Đà Nẵng': [
    { value: 'Q. Hải Châu', label: 'Q. Hải Châu' },
    { value: 'Q. Sơn Trà', label: 'Q. Sơn Trà' },
  ],
  '92 - Thành phố Cần Thơ': [{ value: 'Q. Ninh Kiều', label: 'Q. Ninh Kiều' }],
  '31 - Thành phố Hải Phòng': [{ value: 'Q. Ngô Quyền', label: 'Q. Ngô Quyền' }],
};

const WARDS_BY_DISTRICT: Record<string, ReadonlyArray<{ value: string; label: string }>> = {
  'Q. 1': [
    { value: 'P. Bến Thành', label: 'P. Bến Thành' },
    { value: 'P. Bến Nghé', label: 'P. Bến Nghé' },
  ],
  'Q. 10': [{ value: 'P. 12', label: 'P. 12' }],
  'Q. 3': [{ value: 'P. Võ Thị Sáu', label: 'P. Võ Thị Sáu' }],
  'Q. Cầu Giấy': [{ value: 'P. Dịch Vọng Hậu', label: 'P. Dịch Vọng Hậu' }],
  'Q. Ba Đình': [{ value: 'P. Điện Biên', label: 'P. Điện Biên' }],
  'Q. Hải Châu': [{ value: 'P. Thạch Thang', label: 'P. Thạch Thang' }],
  'Q. Sơn Trà': [{ value: 'P. An Hải Bắc', label: 'P. An Hải Bắc' }],
  'Q. Ninh Kiều': [{ value: 'P. Tân An', label: 'P. Tân An' }],
  'Q. Ngô Quyền': [{ value: 'P. Máy Tơ', label: 'P. Máy Tơ' }],
};

const COUNTRY_OPTIONS = [
  { value: 'US', label: 'United States (US)' },
  { value: 'VN', label: 'Việt Nam (VN)' },
  { value: 'GB', label: 'United Kingdom (UK)' },
  { value: 'JP', label: 'Japan (JP)' },
] as const;

function randomVerificationImageCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  const buf = new Uint32Array(5);
  crypto.getRandomValues(buf);
  for (let i = 0; i < 5; i += 1) {
    out += chars[buf[i] % chars.length];
  }
  return out;
}

/**
 * Web Component mẫu sử dụng Open Shadow DOM để kiểm chứng thực tế cơ chế quét & điền xuyên ShadowRoot
 * (tương đương Shoelace, Material Web, Lit, Salesforce LWC) kết hợp mặt nạ định dạng SĐT 4-3-3.
 */
function ensureShadowPhoneComponentDefined(): void {
  if (typeof customElements === 'undefined' || typeof HTMLElement === 'undefined') return;
  if (customElements.get('afb-shadow-phone-input')) return;

  class AfbShadowPhoneInput extends HTMLElement {
    private innerInput: HTMLInputElement;

    constructor() {
      super();
      const shadow = this.attachShadow({ mode: 'open' });
      const style = document.createElement('style');
      style.textContent = `
        :host { display: block; width: 100%; }
        input {
          width: 100%;
          min-height: 44px;
          padding: 10px 14px;
          border-radius: 10px;
          border: 1px solid var(--border-strong, #d4d4d4);
          background: var(--surface, #ffffff);
          color: var(--foreground, #141414);
          font-family: inherit;
          font-size: 14px;
          line-height: 1.4;
          box-sizing: border-box;
          outline: none;
          transition: border-color 140ms ease, box-shadow 140ms ease;
        }
        input::placeholder {
          color: var(--muted, #606060);
        }
        input:focus {
          border-color: var(--foreground, #141414);
          box-shadow: 0 0 0 2px var(--ring, rgba(20, 20, 20, 0.14));
        }
      `;
      this.innerInput = document.createElement('input');
      this.innerInput.id = 'shadow-inner-phone';
      this.innerInput.name = 'shadow_phone';
      this.innerInput.type = 'tel';
      this.innerInput.placeholder = '0912 345 678';
      this.innerInput.autocomplete = 'off';
      this.innerInput.addEventListener('input', () => {
        this.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
      });
      this.innerInput.addEventListener('change', () => {
        this.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
      });
      shadow.append(style, this.innerInput);
    }

    public getInputElement(): HTMLInputElement {
      return this.innerInput;
    }

    public get value(): string {
      return this.innerInput.value;
    }

    public set value(next: string) {
      this.innerInput.value = next;
    }
  }

  customElements.define('afb-shadow-phone-input', AfbShadowPhoneInput);
}

/**
 * Dựng 6 biểu mẫu thử nghiệm thực tế (không dùng control gốc trình duyệt):
 * 1) register: Modal đăng ký tiếng Việt kiểu ALL4VN (khớp 2 mật khẩu, chặn OTP & Mã bảo mật).
 * 2) auth_security: Ô đăng nhập gộp + Đổi mật khẩu 3 ô (giữ MK cũ, khớp MK mới, chặn 2FA).
 * 3) checkout: Giao hàng 3 cấp VN (SĐT +84, chuẩn hóa địa danh hành chính, chặn Coupon & Mã PIN ví).
 * 4) kyc_invoice: Hóa đơn VAT & KYC (MST, CCCD, Chức danh, Ngày sinh tự chuyển sang ISO yyyy-mm-dd).
 * 5) payment_sandbox: Thanh toán Sandbox FakeXYZ (Số thẻ Luhn, Chủ thẻ, MM/YY, CVV, Quốc gia & Billing ZIP).
 * 6) custom: Floating Label (nhãn đứng sau input không dùng for), từ khóa tùy chỉnh & Textarea Bio.
 */
export function renderPlaygroundForm(
  mountEl: HTMLElement,
  formId: PlaygroundFormId,
  onValueChange: () => void,
  lang: UILanguage = 'vi',
): RenderedPlaygroundHandle {
  const cleanups: Array<() => void> = [];

  if (formId === 'register') {
    const verifyCode = randomVerificationImageCode();
    mountEl.innerHTML = `
      <form class="demo-form-card afb-form-scope" id="pg-form-register" novalidate>
        <div class="demo-form-head">
          <span class="demo-site-meta">${tr(lang, 'all4vn.id.vn · Modal đăng ký mô phỏng', 'all4vn.id.vn · Simulated Sign-Up Modal')}</span>
          <h2 class="card-heading">${tr(lang, 'Tạo tài khoản mới', 'Create new account')}</h2>
          <p class="card-sub">${tr(lang, 'Mục có dấu <span class="ui-req" aria-hidden="true">*</span> là bắt buộc.', 'Fields marked with <span class="ui-req" aria-hidden="true">*</span> are required.')}</p>
        </div>

        <div class="demo-fields-stack">
          <div class="ui-field">
            <label for="reg-username" class="ui-label">${tr(lang, 'Tên người dùng', 'Username')} <span class="ui-req" aria-hidden="true">*</span></label>
            <input id="reg-username" class="ui-input" name="username" type="text" placeholder="${tr(lang, 'Nhập tên người dùng', 'Enter username')}" autocomplete="off" required />
          </div>

          <div class="ui-field">
            <label for="reg-email" class="ui-label">Email <span class="ui-req" aria-hidden="true">*</span></label>
            <input id="reg-email" class="ui-input" name="email" type="text" placeholder="${tr(lang, 'Địa chỉ email', 'Email address')}" autocomplete="off" required />
          </div>

          <div class="ui-field">
            <label for="reg-email-otp" class="ui-label">${tr(lang, 'Mã xác nhận email', 'Email verification code')} <span class="ui-req" aria-hidden="true">*</span></label>
            <div class="demo-inline-row">
              <input id="reg-email-otp" class="ui-input" name="email_code" type="text" placeholder="${tr(lang, 'Nhập mã 6 số', 'Enter 6-digit OTP')}" autocomplete="off" />
              <button type="button" class="ui-btn ui-btn-outline" id="pg-send-otp" aria-label="${tr(lang, 'Gửi mã xác nhận email', 'Send email verification code')}">${tr(lang, 'Gửi mã', 'Send code')}</button>
            </div>
          </div>

          <div class="ui-field">
            <label for="reg-password" class="ui-label">${tr(lang, 'Mật khẩu', 'Password')} <span class="ui-req" aria-hidden="true">*</span></label>
            <div class="ui-input-wrap">
              <input id="reg-password" class="ui-input has-pwd-toggle" name="password" type="password" placeholder="${tr(lang, 'Tạo mật khẩu', 'Create password')}" autocomplete="new-password" required />
              <button id="reg-pwd-eye" type="button" class="ui-pwd-eye"></button>
            </div>
          </div>

          <div class="ui-field">
            <label for="reg-confirm-password" class="ui-label">${tr(lang, 'Xác nhận mật khẩu', 'Confirm password')} <span class="ui-req" aria-hidden="true">*</span></label>
            <div class="ui-input-wrap">
              <input id="reg-confirm-password" class="ui-input has-pwd-toggle" name="confirm_password" type="password" placeholder="${tr(lang, 'Nhập lại mật khẩu', 'Retype password')}" autocomplete="new-password" required />
              <button id="reg-confirm-eye" type="button" class="ui-pwd-eye"></button>
            </div>
          </div>

          <div class="ui-field">
            <label for="reg-verify-img" class="ui-label">${tr(lang, 'Mã xác nhận', 'Captcha code')}</label>
            <div class="demo-inline-row">
              <input id="reg-verify-img" class="ui-input" name="verification_image_code" type="text" placeholder="${tr(lang, 'Nhập mã', 'Enter code')}" autocomplete="off" />
              <button type="button" class="captcha-chip" id="pg-verify-refresh" aria-label="${tr(lang, 'Đổi mã xác nhận khác', 'Refresh captcha')}">
                <span id="pg-verify-code" class="captcha-code-text">${verifyCode}</span>
                <span class="captcha-refresh-text">${tr(lang, 'Đổi mã', 'Refresh')}</span>
              </button>
            </div>
          </div>
        </div>

        <button type="submit" class="ui-btn ui-btn-primary demo-submit-btn">${tr(lang, 'Đăng ký ngay', 'Sign up now')}</button>
        <p id="pg-form-result" class="demo-feedback" hidden></p>
      </form>
    `;

    const formEl = mountEl.querySelector<HTMLFormElement>('#pg-form-register')!;
    attachPasswordEyeButton(
      formEl.querySelector<HTMLInputElement>('#reg-password')!,
      formEl.querySelector<HTMLButtonElement>('#reg-pwd-eye')!,
    );
    attachPasswordEyeButton(
      formEl.querySelector<HTMLInputElement>('#reg-confirm-password')!,
      formEl.querySelector<HTMLButtonElement>('#reg-confirm-eye')!,
    );

    const otpBtn = formEl.querySelector<HTMLButtonElement>('#pg-send-otp');
    const refreshBtn = formEl.querySelector<HTMLButtonElement>('#pg-verify-refresh');
    const codeSpan = formEl.querySelector<HTMLSpanElement>('#pg-verify-code');
    const resultEl = formEl.querySelector<HTMLParagraphElement>('#pg-form-result');

    otpBtn?.addEventListener('click', () => {
      otpBtn.textContent = 'Đã gửi';
      window.setTimeout(() => {
        if (otpBtn.isConnected) otpBtn.textContent = 'Gửi mã';
      }, 2500);
    });

    refreshBtn?.addEventListener('click', () => {
      if (codeSpan) codeSpan.textContent = randomVerificationImageCode();
    });

    formEl.addEventListener('input', onValueChange);
    formEl.addEventListener('change', onValueChange);

    formEl.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!resultEl) return;
      const data = new FormData(formEl);
      const user = String(data.get('username') ?? '').trim();
      const email = String(data.get('email') ?? '').trim();
      const otp = String(data.get('email_code') ?? '').trim();
      const pwd = String(data.get('password') ?? '');
      const confirmPwd = String(data.get('confirm_password') ?? '');
      const verifyImg = String(data.get('verification_image_code') ?? '').trim();

      const pwdMatch = pwd.length > 0 && pwd === confirmPwd;
      const safeSkipped = otp === '' && verifyImg === '';

      resultEl.hidden = false;
      if (user && email && pwdMatch && safeSkipped) {
        resultEl.dataset.tone = 'ok';
        resultEl.textContent =
          'Kiểm tra đạt: Tên người dùng, Email và cặp Mật khẩu khớp nhau, hai ô Mã xác nhận được giữ trống an toàn.';
      } else if (pwd && !pwdMatch) {
        resultEl.dataset.tone = 'warn';
        resultEl.textContent = 'Mật khẩu và Xác nhận mật khẩu chưa khớp nhau.';
      } else {
        resultEl.dataset.tone = 'warn';
        resultEl.textContent = 'Hãy nhấn vào ô Tên người dùng hoặc bấm "Điền thử biểu mẫu" để kiểm chứng.';
      }
    });

    const fieldsMeta: PlaygroundFieldMeta[] = [
      { name: 'username', label: tr(lang, 'Tên người dùng', 'Username'), mode: 'autofill', reason: tr(lang, 'Tự điền', 'Autofill') },
      { name: 'email', label: 'Email', mode: 'autofill', reason: tr(lang, 'Tự điền', 'Autofill') },
      { name: 'email_code', label: tr(lang, 'Mã xác nhận email', 'Email OTP code'), mode: 'skip', reason: tr(lang, 'Bỏ qua · OTP', 'Skipped · OTP') },
      { name: 'password', label: tr(lang, 'Mật khẩu', 'Password'), mode: 'autofill', reason: tr(lang, 'Tự điền', 'Autofill'), isPassword: true },
      { name: 'confirm_password', label: tr(lang, 'Xác nhận mật khẩu', 'Confirm password'), mode: 'autofill', reason: tr(lang, 'Khớp mật khẩu', 'Matches password'), isPassword: true },
      { name: 'verification_image_code', label: tr(lang, 'Mã xác nhận', 'Captcha code'), mode: 'skip', reason: tr(lang, 'Bỏ qua · Mã bảo mật', 'Skipped · Captcha') },
    ];

    return {
      formEl,
      fieldsMeta,
      getValues: () => {
        const data = new FormData(formEl);
        return {
          username: String(data.get('username') ?? ''),
          email: String(data.get('email') ?? ''),
          email_code: String(data.get('email_code') ?? ''),
          password: String(data.get('password') ?? ''),
          confirm_password: String(data.get('confirm_password') ?? ''),
          verification_image_code: String(data.get('verification_image_code') ?? ''),
        };
      },
      getFieldElement: (name) => formEl.querySelector(`[name="${name}"]`),
      destroy: () => cleanups.forEach((fn) => fn()),
    };
  }

  if (formId === 'auth_security') {
    mountEl.innerHTML = `
      <form class="demo-form-card afb-form-scope" id="pg-form-auth" novalidate>
        <div class="demo-form-head">
          <span class="demo-site-meta">account.example.vn · Đổi mật khẩu &amp; Định danh gộp</span>
          <h2 class="card-heading">Cập nhật mật khẩu tài khoản</h2>
          <p class="card-sub">Thử bấm vào ô Mật khẩu mới rồi chọn "Đề xuất mật khẩu mạnh": ô Mật khẩu hiện tại giữ nguyên mật khẩu cũ trong hồ sơ.</p>
        </div>

        <div class="demo-fields-stack">
          <div class="ui-field">
            <label for="auth-login-id" class="ui-label">Email hoặc Tên đăng nhập <span class="ui-req" aria-hidden="true">*</span></label>
            <input id="auth-login-id" class="ui-input" name="login_id" type="text" placeholder="Email hoặc Số điện thoại" autocomplete="off" required />
          </div>

          <div class="ui-field">
            <label for="auth-current-pwd" class="ui-label">Mật khẩu hiện tại <span class="ui-req" aria-hidden="true">*</span></label>
            <div class="ui-input-wrap">
              <input id="auth-current-pwd" class="ui-input has-pwd-toggle" name="current_password" type="password" placeholder="Nhập mật khẩu cũ" autocomplete="current-password" required />
              <button id="auth-cur-eye" type="button" class="ui-pwd-eye"></button>
            </div>
          </div>

          <div class="ui-field">
            <label for="auth-new-pwd" class="ui-label">Mật khẩu mới <span class="ui-req" aria-hidden="true">*</span></label>
            <div class="ui-input-wrap">
              <input id="auth-new-pwd" class="ui-input has-pwd-toggle" name="new_password" type="password" placeholder="Tạo mật khẩu mới" autocomplete="new-password" required />
              <button id="auth-new-eye" type="button" class="ui-pwd-eye"></button>
            </div>
          </div>

          <div class="ui-field">
            <label for="auth-confirm-new-pwd" class="ui-label">Nhập lại mật khẩu mới <span class="ui-req" aria-hidden="true">*</span></label>
            <div class="ui-input-wrap">
              <input id="auth-confirm-new-pwd" class="ui-input has-pwd-toggle" name="confirm_new_password" type="password" placeholder="Xác nhận mật khẩu mới" autocomplete="new-password" required />
              <button id="auth-cfm-eye" type="button" class="ui-pwd-eye"></button>
            </div>
          </div>

          <div class="ui-field">
            <label for="auth-2fa" class="ui-label">Mã xác thực 2FA (6 số)</label>
            <input id="auth-2fa" class="ui-input" name="totp_code" type="text" inputmode="numeric" maxlength="6" placeholder="Nhập mã 6 số từ ứng dụng" autocomplete="one-time-code" />
          </div>
        </div>

        <button type="submit" class="ui-btn ui-btn-primary demo-submit-btn">Lưu mật khẩu mới</button>
        <p id="pg-form-result" class="demo-feedback" hidden></p>
      </form>
    `;

    const formEl = mountEl.querySelector<HTMLFormElement>('#pg-form-auth')!;
    attachPasswordEyeButton(
      formEl.querySelector<HTMLInputElement>('#auth-current-pwd')!,
      formEl.querySelector<HTMLButtonElement>('#auth-cur-eye')!,
    );
    attachPasswordEyeButton(
      formEl.querySelector<HTMLInputElement>('#auth-new-pwd')!,
      formEl.querySelector<HTMLButtonElement>('#auth-new-eye')!,
    );
    attachPasswordEyeButton(
      formEl.querySelector<HTMLInputElement>('#auth-confirm-new-pwd')!,
      formEl.querySelector<HTMLButtonElement>('#auth-cfm-eye')!,
    );

    const resultEl = formEl.querySelector<HTMLParagraphElement>('#pg-form-result');
    formEl.addEventListener('input', onValueChange);
    formEl.addEventListener('change', onValueChange);

    formEl.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!resultEl) return;
      const data = new FormData(formEl);
      const curPwd = String(data.get('current_password') ?? '');
      const newPwd = String(data.get('new_password') ?? '');
      const cfmPwd = String(data.get('confirm_new_password') ?? '');
      const totp = String(data.get('totp_code') ?? '').trim();

      resultEl.hidden = false;
      if (newPwd && newPwd === cfmPwd && totp === '') {
        resultEl.dataset.tone = 'ok';
        resultEl.textContent =
          curPwd && curPwd !== newPwd
            ? 'Xuất sắc: Mật khẩu hiện tại giữ riêng, cặp Mật khẩu mới khớp nhau và mã 2FA được bảo vệ trống.'
            : 'Cặp Mật khẩu mới khớp nhau và mã 2FA được bỏ qua an toàn.';
      } else {
        resultEl.dataset.tone = 'warn';
        resultEl.textContent = 'Hãy thử chọn "Đề xuất mật khẩu mạnh" trên ô Mật khẩu mới để kiểm chứng tách 3 ô mật khẩu.';
      }
    });

    const fieldsMeta: PlaygroundFieldMeta[] = [
      { name: 'login_id', label: 'Email / Tên đăng nhập', mode: 'autofill', reason: 'Định danh gộp' },
      { name: 'current_password', label: 'Mật khẩu hiện tại', mode: 'autofill', reason: 'Giữ MK cũ', isPassword: true },
      { name: 'new_password', label: 'Mật khẩu mới', mode: 'autofill', reason: 'MK mới', isPassword: true },
      { name: 'confirm_new_password', label: 'Nhập lại MK mới', mode: 'autofill', reason: 'Khớp MK mới', isPassword: true },
      { name: 'totp_code', label: 'Mã xác thực 2FA', mode: 'skip', reason: 'Bỏ qua · 2FA' },
    ];

    return {
      formEl,
      fieldsMeta,
      getValues: () => {
        const data = new FormData(formEl);
        return {
          login_id: String(data.get('login_id') ?? ''),
          current_password: String(data.get('current_password') ?? ''),
          new_password: String(data.get('new_password') ?? ''),
          confirm_new_password: String(data.get('confirm_new_password') ?? ''),
          totp_code: String(data.get('totp_code') ?? ''),
        };
      },
      getFieldElement: (name) => formEl.querySelector(`[name="${name}"]`),
      destroy: () => cleanups.forEach((fn) => fn()),
    };
  }

  if (formId === 'checkout') {
    mountEl.innerHTML = `
      <form class="demo-form-card afb-form-scope" id="pg-form-checkout" novalidate>
        <div class="demo-form-head">
          <span class="demo-site-meta">shop.example.vn · Giao hàng 3 cấp VN &amp; Chặn mã PIN</span>
          <h2 class="card-heading">Thông tin giao nhận hàng</h2>
        </div>

        <div class="form-two-col">
          <div class="ui-field">
            <label for="ck-name" class="ui-label">Họ và tên người nhận</label>
            <input id="ck-name" class="ui-input" name="fullname" type="text" autocomplete="off" />
          </div>

          <div class="ui-field">
            <label for="ck-phone" class="ui-label">Số điện thoại quốc tế</label>
            <input id="ck-phone" class="ui-input" name="phone" type="tel" placeholder="+84 912 345 678" autocomplete="off" />
          </div>

          <div class="ui-field field-span-2">
            <label for="ck-email" class="ui-label">Email nhận hóa đơn</label>
            <input id="ck-email" class="ui-input" name="email" type="email" autocomplete="off" />
          </div>

          <div class="ui-field field-span-2">
            <label for="ck-address" class="ui-label">Số nhà, tên đường</label>
            <input id="ck-address" class="ui-input" name="address" type="text" autocomplete="off" />
          </div>

          <div class="ui-field">
            <label for="ck-city" class="ui-label">Tỉnh / Thành phố</label>
            <div id="ck-city-mount"></div>
          </div>

          <div class="ui-field">
            <label for="ck-district" class="ui-label">Quận / Huyện</label>
            <div id="ck-district-mount"></div>
          </div>

          <div class="ui-field">
            <label for="ck-ward" class="ui-label">Phường / Xã</label>
            <div id="ck-ward-mount"></div>
          </div>

          <div class="ui-field">
            <label for="ck-zip" class="ui-label">Mã bưu chính</label>
            <input id="ck-zip" class="ui-input" name="postal_code" type="text" autocomplete="off" />
          </div>

          <div class="ui-field">
            <label for="ck-coupon" class="ui-label">Mã giảm giá</label>
            <input id="ck-coupon" class="ui-input" name="coupon" type="text" placeholder="Tự động bỏ qua" autocomplete="off" />
          </div>

          <div class="ui-field">
            <label for="ck-pin" class="ui-label">Mã PIN ví điện tử</label>
            <input id="ck-pin" class="ui-input" name="wallet_pin" type="text" placeholder="Luôn chặn bảo mật" autocomplete="off" />
          </div>

          <div class="ui-field field-span-2">
            <label for="ck-note" class="ui-label">Ghi chú giao hàng</label>
            <textarea id="ck-note" class="ui-textarea" name="delivery_note" placeholder="Ví dụ: giao giờ hành chính"></textarea>
          </div>
        </div>

        <button type="submit" class="ui-btn ui-btn-primary demo-submit-btn">Xác nhận đơn hàng</button>
        <p id="pg-form-result" class="demo-feedback" hidden></p>
      </form>
    `;

    const formEl = mountEl.querySelector<HTMLFormElement>('#pg-form-checkout')!;
    let districtTimer: number | null = null;
    let wardTimer: number | null = null;

    const wardSelect: CustomSelectController = createCustomSelect({
      id: 'ck-ward',
      options: [],
      value: '',
      placeholder: 'Chọn quận/huyện trước',
      ariaLabel: 'Phường / Xã',
      afbFieldName: 'ward',
      onChange: () => onValueChange(),
    });

    const districtSelect: CustomSelectController = createCustomSelect({
      id: 'ck-district',
      options: [],
      value: '',
      placeholder: 'Chọn tỉnh/TP trước',
      ariaLabel: 'Quận / Huyện',
      afbFieldName: 'district',
      onChange: (districtVal) => {
        if (wardTimer !== null) window.clearTimeout(wardTimer);
        wardSelect.setOptions([], districtVal ? 'Đang tải phường/xã...' : 'Chọn quận/huyện trước');
        if (districtVal && WARDS_BY_DISTRICT[districtVal]) {
          wardTimer = window.setTimeout(() => {
            wardTimer = null;
            wardSelect.setOptions(WARDS_BY_DISTRICT[districtVal], 'Chọn phường, xã');
            onValueChange();
          }, 100);
        }
        onValueChange();
      },
    });

    const citySelect: CustomSelectController = createCustomSelect({
      id: 'ck-city',
      options: CITY_OPTIONS,
      value: '',
      placeholder: 'Chọn tỉnh, thành phố',
      ariaLabel: 'Tỉnh / Thành phố',
      afbFieldName: 'city',
      onChange: (cityVal) => {
        if (districtTimer !== null) window.clearTimeout(districtTimer);
        if (wardTimer !== null) window.clearTimeout(wardTimer);
        districtSelect.setOptions([], cityVal ? 'Đang tải quận/huyện...' : 'Chọn tỉnh/TP trước');
        wardSelect.setOptions([], 'Chọn quận/huyện trước');
        if (cityVal && DISTRICTS_BY_CITY[cityVal]) {
          districtTimer = window.setTimeout(() => {
            districtTimer = null;
            districtSelect.setOptions(DISTRICTS_BY_CITY[cityVal], 'Chọn quận, huyện');
            onValueChange();
          }, 100);
        }
        onValueChange();
      },
    });

    formEl.querySelector('#ck-city-mount')!.appendChild(citySelect.root);
    formEl.querySelector('#ck-district-mount')!.appendChild(districtSelect.root);
    formEl.querySelector('#ck-ward-mount')!.appendChild(wardSelect.root);
    cleanups.push(
      () => {
        if (districtTimer !== null) window.clearTimeout(districtTimer);
        if (wardTimer !== null) window.clearTimeout(wardTimer);
      },
      () => citySelect.destroy(),
      () => districtSelect.destroy(),
      () => wardSelect.destroy(),
    );

    const resultEl = formEl.querySelector<HTMLParagraphElement>('#pg-form-result');
    formEl.addEventListener('input', onValueChange);
    formEl.addEventListener('change', onValueChange);

    const getValues = (): Record<string, string> => {
      const data = new FormData(formEl);
      return {
        fullname: String(data.get('fullname') ?? ''),
        phone: String(data.get('phone') ?? ''),
        email: String(data.get('email') ?? ''),
        address: String(data.get('address') ?? ''),
        city: citySelect.getValue(),
        district: districtSelect.getValue(),
        ward: wardSelect.getValue(),
        postal_code: String(data.get('postal_code') ?? ''),
        coupon: String(data.get('coupon') ?? ''),
        wallet_pin: String(data.get('wallet_pin') ?? ''),
        delivery_note: String(data.get('delivery_note') ?? ''),
      };
    };

    formEl.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!resultEl) return;
      const vals = getValues();
      const filled = ['fullname', 'phone', 'email', 'address', 'city', 'district', 'ward', 'postal_code', 'delivery_note'].filter(
        (key) => vals[key].trim().length > 0,
      );
      const safe = vals.coupon.trim() === '' && vals.wallet_pin.trim() === '';
      resultEl.hidden = false;
      resultEl.dataset.tone = filled.length >= 7 && safe ? 'ok' : 'warn';
      resultEl.textContent = `Đã điền ${filled.length}/9 trường giao hàng (SĐT tự đổi +84, khớp 3 cấp địa danh) · Mã giảm giá & Mã PIN ${safe ? 'giữ trống an toàn' : 'cần kiểm tra'}.`;
    });

    const fieldsMeta: PlaygroundFieldMeta[] = [
      { name: 'fullname', label: 'Họ và tên', mode: 'autofill', reason: 'Tự điền' },
      { name: 'phone', label: 'SĐT (+84 tự đổi)', mode: 'autofill', reason: 'Định dạng +84' },
      { name: 'email', label: 'Email nhận hóa đơn', mode: 'autofill', reason: 'Tự điền' },
      { name: 'address', label: 'Số nhà, đường', mode: 'autofill', reason: 'Tự điền' },
      { name: 'city', label: 'Tỉnh / Thành phố', mode: 'autofill', reason: 'Chuẩn hóa VN' },
      { name: 'district', label: 'Quận / Huyện', mode: 'autofill', reason: 'Chuẩn hóa VN' },
      { name: 'ward', label: 'Phường / Xã', mode: 'autofill', reason: 'Chuẩn hóa VN' },
      { name: 'coupon', label: 'Mã giảm giá', mode: 'skip', reason: 'Bỏ qua · Khuyến mãi' },
      { name: 'wallet_pin', label: 'Mã PIN ví', mode: 'skip', reason: 'Bỏ qua · Mã PIN' },
    ];

    return {
      formEl,
      fieldsMeta,
      getValues,
      getFieldElement: (name) => formEl.querySelector(`[name="${name}"], [data-afb-field="${name}"]`),
      destroy: () => cleanups.forEach((fn) => fn()),
    };
  }

  if (formId === 'kyc_invoice') {
    mountEl.innerHTML = `
      <form class="demo-form-card afb-form-scope" id="pg-form-kyc" novalidate>
        <div class="demo-form-head">
          <span class="demo-site-meta">invoice.saoviet-digital.vn · Xuất hóa đơn VAT &amp; Định danh KYC</span>
          <h2 class="card-heading">Thông tin xuất hóa đơn &amp; Định danh</h2>
          <p class="card-sub">Ngày sinh lưu dạng dd/mm/yyyy tự động chuyển đổi sang chuẩn ISO yyyy-mm-dd khi điền vào ô này.</p>
        </div>

        <div class="form-two-col">
          <div class="ui-field field-span-2">
            <label for="kyc-company" class="ui-label">Tên công ty / Đơn vị</label>
            <input id="kyc-company" class="ui-input" name="company" type="text" placeholder="Nhập tên công ty" autocomplete="organization" />
          </div>

          <div class="ui-field">
            <label for="kyc-tax" class="ui-label">Mã số thuế (MST)</label>
            <input id="kyc-tax" class="ui-input" name="tax_id" type="text" placeholder="Nhập mã số thuế 10 số" autocomplete="off" />
          </div>

          <div class="ui-field">
            <label for="kyc-job" class="ui-label">Chức danh / Phòng ban</label>
            <input id="kyc-job" class="ui-input" name="job_title" type="text" placeholder="Ví dụ: Trưởng phòng" autocomplete="organization-title" />
          </div>

          <div class="ui-field">
            <label for="kyc-cccd" class="ui-label">Số CCCD / Hộ chiếu</label>
            <input id="kyc-cccd" class="ui-input" name="identity_id" type="text" placeholder="12 chữ số định danh" autocomplete="off" />
          </div>

          <div class="ui-field">
            <label for="kyc-dob" class="ui-label">Ngày sinh (ISO yyyy-mm-dd)</label>
            <input id="kyc-dob" class="ui-input" name="birth_date" type="text" placeholder="yyyy-mm-dd" data-date-format="iso" autocomplete="bday" />
          </div>

          <div class="ui-field field-span-2">
            <label for="kyc-pin" class="ui-label">Mã PIN ngân hàng (chặn điền)</label>
            <input id="kyc-pin" class="ui-input" name="bank_pin" type="text" placeholder="Luôn giữ trống bảo mật" autocomplete="off" />
          </div>
        </div>

        <button type="submit" class="ui-btn ui-btn-primary demo-submit-btn">Xác nhận xuất hóa đơn</button>
        <p id="pg-form-result" class="demo-feedback" hidden></p>
      </form>
    `;

    const formEl = mountEl.querySelector<HTMLFormElement>('#pg-form-kyc')!;
    const resultEl = formEl.querySelector<HTMLParagraphElement>('#pg-form-result');
    formEl.addEventListener('input', onValueChange);
    formEl.addEventListener('change', onValueChange);

    formEl.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!resultEl) return;
      const data = new FormData(formEl);
      const dob = String(data.get('birth_date') ?? '').trim();
      const pin = String(data.get('bank_pin') ?? '').trim();
      const isoOk = /^\d{4}-\d{2}-\d{2}$/.test(dob);
      resultEl.hidden = false;
      resultEl.dataset.tone = isoOk && pin === '' ? 'ok' : 'warn';
      resultEl.textContent =
        isoOk && pin === ''
          ? `Đạt chuẩn: Ngày sinh đã chuyển sang ISO (${dob}), MST & CCCD đã điền và Mã PIN ngân hàng được giữ trống.`
          : 'Hãy bấm "Điền thử biểu mẫu" để kiểm chứng chuyển đổi ngày sinh ISO và chặn Mã PIN.';
    });

    const fieldsMeta: PlaygroundFieldMeta[] = [
      { name: 'company', label: 'Tên công ty / Đơn vị', mode: 'autofill', reason: 'Tự điền' },
      { name: 'tax_id', label: 'Mã số thuế (MST)', mode: 'autofill', reason: 'Thuế GTGT' },
      { name: 'job_title', label: 'Chức danh', mode: 'autofill', reason: 'Nghề nghiệp' },
      { name: 'identity_id', label: 'Số CCCD / Định danh', mode: 'autofill', reason: 'Định danh KYC' },
      { name: 'birth_date', label: 'Ngày sinh (ISO)', mode: 'autofill', reason: 'Tự đổi yyyy-mm-dd' },
      { name: 'bank_pin', label: 'Mã PIN ngân hàng', mode: 'skip', reason: 'Bỏ qua · Mã PIN' },
    ];

    return {
      formEl,
      fieldsMeta,
      getValues: () => {
        const data = new FormData(formEl);
        return {
          company: String(data.get('company') ?? ''),
          tax_id: String(data.get('tax_id') ?? ''),
          job_title: String(data.get('job_title') ?? ''),
          identity_id: String(data.get('identity_id') ?? ''),
          birth_date: String(data.get('birth_date') ?? ''),
          bank_pin: String(data.get('bank_pin') ?? ''),
        };
      },
      getFieldElement: (name) => formEl.querySelector(`[name="${name}"]`),
      destroy: () => cleanups.forEach((fn) => fn()),
    };
  }

  if (formId === 'payment_sandbox') {
    mountEl.innerHTML = `
      <form class="demo-form-card afb-form-scope" id="pg-form-payment" novalidate>
        <div class="demo-form-head">
          <span class="demo-site-meta">checkout.sandbox.dev · Thẻ kiểm thử Luhn &amp; Billing FakeXYZ</span>
          <h2 class="card-heading">Thanh toán Sandbox (FakeXYZ)</h2>
          <p class="card-sub">Nhấn vào ô Số thẻ để chọn Visa 4242, Mastercard 5555, Amex 15 số hoặc sinh số Luhn ngẫu nhiên kèm mã ZIP.</p>
        </div>

        <div class="form-two-col">
          <div class="ui-field field-span-2">
            <label for="pay-holder" class="ui-label">Tên in trên thẻ <span class="ui-req" aria-hidden="true">*</span></label>
            <input id="pay-holder" class="ui-input" name="cc_name" type="text" placeholder="NGUYEN MINH KHOI" autocomplete="cc-name" required />
          </div>

          <div class="ui-field field-span-2">
            <label for="pay-number" class="ui-label">Số thẻ thanh toán <span class="ui-req" aria-hidden="true">*</span></label>
            <input id="pay-number" class="ui-input" name="cc_number" type="text" inputmode="numeric" placeholder="4242 4242 4242 4242" autocomplete="cc-number" required />
          </div>

          <div class="ui-field">
            <label for="pay-exp" class="ui-label">Ngày hết hạn (MM/YY) <span class="ui-req" aria-hidden="true">*</span></label>
            <input id="pay-exp" class="ui-input" name="cc_exp" type="text" placeholder="MM/YY" autocomplete="cc-exp" required />
          </div>

          <div class="ui-field">
            <label for="pay-cvc" class="ui-label">Mã bảo mật CVV / CVC <span class="ui-req" aria-hidden="true">*</span></label>
            <input id="pay-cvc" class="ui-input" name="cc_csc" type="text" inputmode="numeric" placeholder="3 hoặc 4 chữ số" autocomplete="cc-csc" required />
          </div>

          <div class="ui-field">
            <label for="pay-country" class="ui-label">Quốc gia thanh toán</label>
            <div id="pay-country-mount"></div>
          </div>

          <div class="ui-field">
            <label for="pay-zip" class="ui-label">Mã bưu chính / Billing ZIP</label>
            <input id="pay-zip" class="ui-input" name="postal_code" type="text" placeholder="19801" autocomplete="postal-code" />
          </div>
        </div>

        <button type="submit" class="ui-btn ui-btn-primary demo-submit-btn">Kiểm tra thẻ Luhn</button>
        <p id="pg-form-result" class="demo-feedback" hidden></p>
      </form>
    `;

    const formEl = mountEl.querySelector<HTMLFormElement>('#pg-form-payment')!;
    const countrySelect: CustomSelectController = createCustomSelect({
      id: 'pay-country',
      options: COUNTRY_OPTIONS,
      value: '',
      placeholder: 'Chọn quốc gia',
      ariaLabel: 'Quốc gia thanh toán',
      afbFieldName: 'country',
      onChange: () => onValueChange(),
    });
    formEl.querySelector('#pay-country-mount')!.appendChild(countrySelect.root);
    cleanups.push(() => countrySelect.destroy());

    const resultEl = formEl.querySelector<HTMLParagraphElement>('#pg-form-result');
    formEl.addEventListener('input', onValueChange);
    formEl.addEventListener('change', onValueChange);

    const getValues = (): Record<string, string> => {
      const data = new FormData(formEl);
      return {
        cc_name: String(data.get('cc_name') ?? ''),
        cc_number: String(data.get('cc_number') ?? ''),
        cc_exp: String(data.get('cc_exp') ?? ''),
        cc_csc: String(data.get('cc_csc') ?? ''),
        country: countrySelect.getValue(),
        postal_code: String(data.get('postal_code') ?? ''),
      };
    };

    formEl.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!resultEl) return;
      const vals = getValues();
      const luhnOk = isValidLuhn(vals.cc_number);
      const expOk = /^\d{2}\/\d{2,4}$/.test(vals.cc_exp.trim());
      const cvcOk = /^\d{3,4}$/.test(vals.cc_csc.trim());
      const scenario = identifySandboxScenario(vals.cc_number);

      resultEl.hidden = false;
      if (!luhnOk || !expOk || !cvcOk) {
        resultEl.dataset.tone = 'warn';
        resultEl.textContent = 'Hãy nhấn vào ô Số thẻ để chọn thẻ Visa/Mastercard/Amex, thẻ Declined/3DS hoặc thẻ Luhn FakeXYZ.';
        return;
      }

      if (scenario && scenario.outcome === 'declined') {
        resultEl.dataset.tone = 'warn';
        resultEl.textContent = `Luhn 100% · Cổng giả lập trả về: generic_decline (${scenario.label}) — sẵn sàng test luồng báo lỗi từ chối.`;
      } else if (scenario && scenario.outcome === 'insufficient') {
        resultEl.dataset.tone = 'warn';
        resultEl.textContent = `Luhn 100% · Cổng giả lập trả về: insufficient_funds (${scenario.label}).`;
      } else if (scenario && scenario.outcome === 'auth3ds') {
        resultEl.dataset.tone = 'ok';
        resultEl.textContent = `Luhn 100% · Cổng giả lập kích hoạt thử thách 3D Secure / SCA (${scenario.label}).`;
      } else if (scenario && scenario.outcome === 'expired') {
        resultEl.dataset.tone = 'warn';
        resultEl.textContent = `Luhn 100% · Cổng giả lập trả về: expired_card (${scenario.label}).`;
      } else {
        resultEl.dataset.tone = 'ok';
        resultEl.textContent = `Hợp lệ Luhn 100%: ${scenario?.label ?? 'Thẻ Luhn FakeXYZ'} (${vals.cc_number}), hạn ${vals.cc_exp}, CVV ${vals.cc_csc}, quốc gia ${vals.country || 'N/A'}.`;
      }
    });

    const fieldsMeta: PlaygroundFieldMeta[] = [
      { name: 'cc_name', label: 'Tên in trên thẻ', mode: 'autofill', reason: 'Chủ thẻ FakeXYZ' },
      { name: 'cc_number', label: 'Số thẻ Luhn', mode: 'autofill', reason: 'BIN test Sandbox' },
      { name: 'cc_exp', label: 'Ngày hết hạn', mode: 'autofill', reason: 'Định dạng MM/YY' },
      { name: 'cc_csc', label: 'Mã CVV / CVC', mode: 'autofill', reason: '3-4 chữ số' },
      { name: 'country', label: 'Quốc gia thanh toán', mode: 'autofill', reason: 'Billing Country' },
      { name: 'postal_code', label: 'Mã ZIP / Postal', mode: 'autofill', reason: 'Billing ZIP' },
    ];

    return {
      formEl,
      fieldsMeta,
      getValues,
      getFieldElement: (name) => formEl.querySelector(`[name="${name}"], [data-afb-field="${name}"]`),
      destroy: () => cleanups.forEach((fn) => fn()),
    };
  }

  ensureShadowPhoneComponentDefined();

  mountEl.innerHTML = `
    <form class="demo-form-card afb-form-scope" id="pg-form-custom" novalidate>
      <div class="demo-form-head">
        <span class="demo-site-meta">career.example.vn · Floating Label, Open Shadow DOM &amp; Từ khóa tùy chỉnh</span>
        <h2 class="card-heading">Hồ sơ ứng tuyển trực tuyến</h2>
        <p class="card-sub">Kết hợp Floating Label (nhãn đặt sau input), Web Component dùng Open Shadow DOM, mặt nạ SĐT 4-3-3 và khung Rich Text.</p>
      </div>

      <div class="form-two-col">
        <div class="floating-field">
          <input class="ui-input floating-input" name="f1" type="text" placeholder=" " autocomplete="off" />
          <label class="floating-label">Họ và tên</label>
        </div>

        <div class="floating-field">
          <input class="ui-input floating-input" name="f2" type="text" placeholder=" " autocomplete="off" />
          <label class="floating-label">Email liên hệ</label>
        </div>

        <div class="ui-field field-span-2">
          <label for="cs-shadow-phone" class="ui-label">Số điện thoại liên hệ (Web Component Open Shadow DOM · Mask 4-3-3)</label>
          <afb-shadow-phone-input id="cs-shadow-phone" label="Số điện thoại liên hệ"></afb-shadow-phone-input>
        </div>

        <div class="ui-field">
          <label for="cs-mssv" class="ui-label">Mã sinh viên / Nhân sự</label>
          <input id="cs-mssv" class="ui-input" name="student_id" type="text" autocomplete="off" />
        </div>

        <div class="ui-field">
          <label for="cs-github" class="ui-label">Link GitHub</label>
          <input id="cs-github" class="ui-input" name="github" type="text" autocomplete="off" />
        </div>

        <div class="ui-field">
          <label for="cs-salary" class="ui-label">Mức lương mong muốn (AI hiểu ngữ cảnh)</label>
          <input id="cs-salary" class="ui-input" name="expected_salary" type="text" placeholder="Ví dụ: 35 - 45 triệu VND" autocomplete="off" />
        </div>

        <div class="ui-field">
          <label for="cs-motivation" class="ui-label">Lý do ứng tuyển Senior Frontend</label>
          <input id="cs-motivation" class="ui-input" name="motivation" type="text" placeholder="AI Vision tự sinh theo vị trí trên trang" autocomplete="off" />
        </div>

        <div class="ui-field field-span-2">
          <label for="cs-bio" class="ui-label">Giới thiệu ngắn (Textarea)</label>
          <textarea id="cs-bio" class="ui-textarea" name="bio" placeholder="Mô tả ngắn gọn về bản thân"></textarea>
        </div>

        <div class="ui-field field-span-2">
          <label for="cs-rich-note" class="ui-label">Lời nhắn ứng tuyển (Rich Text contenteditable · thử gõ //email)</label>
          <div
            id="cs-rich-note"
            class="ui-textarea rich-editable"
            contenteditable="true"
            role="textbox"
            aria-multiline="true"
            aria-label="Lời nhắn ứng tuyển (Rich Text)"
            data-placeholder="Khung soạn thảo Rich Text kiểu Gmail / Notion — hỗ trợ tự điền Bio và gõ //..."
          ></div>
        </div>
      </div>

      <button type="submit" class="ui-btn ui-btn-primary demo-submit-btn">Kiểm tra kết quả</button>
      <p id="pg-form-result" class="demo-feedback" hidden></p>
    </form>
  `;

  const formEl = mountEl.querySelector<HTMLFormElement>('#pg-form-custom')!;
  const shadowPhoneHost = formEl.querySelector<HTMLElement & { getInputElement?: () => HTMLInputElement; value?: string }>(
    '#cs-shadow-phone',
  );
  const resultEl = formEl.querySelector<HTMLParagraphElement>('#pg-form-result');
  formEl.addEventListener('input', onValueChange);
  formEl.addEventListener('change', onValueChange);

  const readShadowPhoneValue = (): string =>
    shadowPhoneHost?.getInputElement?.().value ?? shadowPhoneHost?.shadowRoot?.querySelector('input')?.value ?? '';

  formEl.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!resultEl) return;
    const data = new FormData(formEl);
    const values = [
      String(data.get('f1') ?? ''),
      String(data.get('f2') ?? ''),
      readShadowPhoneValue(),
      String(data.get('student_id') ?? ''),
      String(data.get('github') ?? ''),
      String(data.get('bio') ?? ''),
    ];
    const filledCount = values.filter((v) => v.trim().length > 0).length;
    resultEl.hidden = false;
    resultEl.dataset.tone = filledCount >= 5 ? 'ok' : 'warn';
    resultEl.textContent = `Đã điền ${filledCount}/6 trường (gồm Floating Label, Web Component Open Shadow DOM mask SĐT, từ khóa tùy chỉnh và Textarea).`;
  });

  const fieldsMeta: PlaygroundFieldMeta[] = [
    { name: 'f1', label: 'Họ và tên (Floating)', mode: 'autofill', reason: 'Nhãn đặt sau input' },
    { name: 'f2', label: 'Email (Floating)', mode: 'autofill', reason: 'Nhãn đặt sau input' },
    { name: 'shadow_phone', label: 'SĐT (Shadow DOM)', mode: 'autofill', reason: 'Open ShadowRoot + Mask' },
    { name: 'student_id', label: 'Mã sinh viên / Nhân sự', mode: 'autofill', reason: 'Từ khóa tùy chỉnh' },
    { name: 'github', label: 'Link GitHub', mode: 'autofill', reason: 'Từ khóa tùy chỉnh' },
    { name: 'bio', label: 'Giới thiệu ngắn', mode: 'autofill', reason: 'Textarea Bio' },
  ];

  return {
    formEl,
    fieldsMeta,
    getValues: () => {
      const data = new FormData(formEl);
      return {
        f1: String(data.get('f1') ?? ''),
        f2: String(data.get('f2') ?? ''),
        shadow_phone: readShadowPhoneValue(),
        student_id: String(data.get('student_id') ?? ''),
        github: String(data.get('github') ?? ''),
        bio: String(data.get('bio') ?? ''),
      };
    },
    getFieldElement: (name) => {
      if (name === 'shadow_phone') {
        return shadowPhoneHost?.getInputElement?.() ?? shadowPhoneHost?.shadowRoot?.querySelector('input') ?? null;
      }
      return formEl.querySelector(`[name="${name}"]`);
    },
    destroy: () => cleanups.forEach((fn) => fn()),
  };
}
