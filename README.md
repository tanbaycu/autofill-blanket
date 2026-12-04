# Auto-Fill Blanket

Tiện ích trình duyệt Chromium **Manifest V3** (Chrome / Edge / Brave / Cốc Cốc) giúp tự động nhận diện biểu mẫu, gợi ý điền thông tin cá nhân hóa theo tên miền, xem trước đa trường (Live Preview), sinh dữ liệu **FakeXYZ / Sandbox Payment** offline và hỗ trợ **AI Vision & Đọc ngữ cảnh giao diện (`src/ai/`)**.

## Tính năng chính

- **Gợi ý nội tuyến chuẩn Shadow DOM (Inline Popover)**: tự bật gọn ngay ô nhập liệu, hỗ trợ xem trước đa trường khi rê chuột, chọn điền cả biểu mẫu hoặc 1 ô (`Shift + Enter`), chế độ thanh ngang siêu gọn cho iframe thanh toán thấp (`< 180px`) và **Hoàn tác (Undo)** 1 chạm.
- **Slash Command Palette (`//` & `Alt+K`) + Biến động (`{{...}}` Dynamic Macros)**:
  - Gõ `//` (như `//email`, `//phone`, `//tax`, `//visa`, `//alias`, `//pass`, `//uuid`, `//date`...) hoặc bấm `Alt+K` trong **bất kỳ ô input/textarea nào** để lọc và chèn tức thì giá trị cần dùng (chống nhầm URL `https://`).
  - Hỗ trợ biến động trong hồ sơ: `{{domain}}`, `{{host}}`, `{{rand4}}`, `{{rand6}}`, `{{alpha4}}`, `{{date}}`, `{{iso_date}}`, `{{timestamp}}`, `{{uuid}}` (đồng bộ cùng 1 giá trị cho cặp Mật khẩu & Xác nhận mật khẩu).
- **Thiết lập tức thì (Zero-Friction Onboarding)**:
  - **Smart Paste (`src/shared/smartParser.ts`)**: dán trực tiếp chữ ký email, tin nhắn Zalo, CV hay thông tin hóa đơn VAT để tự động bóc tách 15+ trường hoàn toàn offline.
  - **4 Mẫu khởi tạo 1 chạm**: *QA Automation (Macro động)*, *Xuất Hóa đơn VAT & B2B*, *Ứng viên IT / Tuyển dụng*, *US SaaS Trial (Delaware 19801)*.
  - **Smart Capture (`Lưu thành hồ sơ`)**, **Gán trường thủ công bằng chuột phải (`siteBindings`)** và **Tự điền khi mở trang cho Dev/Staging (`autoFillDomains`)**.
- **AI Vision & Đọc ngữ cảnh giao diện (`src/ai/`)**:
  - Module độc lập kết hợp chụp ảnh giao diện nén JPEG (`captureVisibleTab` + `OffscreenCanvas` ≤ 1280px, tự ẩn Popover khi chụp) với cấu trúc DOM + tọa độ `rect` để điền chính xác các trường tự do/không nhãn (lý do ứng tuyển, mức lương mong muốn, khảo sát...).
  - Hỗ trợ **Google Gemini API** (`gemini-2.5-flash`), **OpenAI-Compatible** (`gpt-4o-mini`, OpenRouter, DeepSeek) và **Ollama / LM Studio cục bộ** (`http://localhost:11434/v1` không cần API Key).
  - Bộ lọc riêng tư loại bỏ tuyệt đối mật khẩu, CCCD, OTP, Captcha, Mã PIN trước khi gửi; API Key lưu cục bộ và tự động ẩn khi xuất sao lưu JSON.
- **Xử lý chuẩn các tình huống web thực tế**:
  - Phân biệt rõ 3 ô **Đổi mật khẩu** (`currentPassword`, `password`, `confirmPassword`), hỗ trợ ngày sinh tách 3 ô (`birthDay`/`birthMonth`/`birthYear`) và Giới tính (`gender`).
  - **Async Cascading Select Engine**: tự theo dõi `MutationObserver` để điền nối tiếp các `<select>` phụ thuộc bất đồng bộ (Tỉnh → Quận/Huyện → Phường/Xã, Quốc gia ISO-2 → Bang), kèm chuẩn hóa địa danh 3 cấp VN, SĐT (`+84`/`09x`) và ngày sinh ISO.
  - Chống nhận diện nhầm trên ô chat AI, bình luận, trình soạn code, tên sản phẩm, số lượng, số tiền và số tài khoản ngân hàng.
- **FakeXYZ Sandbox Payment & Đa quốc gia (100% offline qua Web Crypto)**:
  - Đồng bộ 1 payload duy nhất xuyên nhiều iframe (Stripe Elements / Braintree / Adyen).
  - Đủ 4 mạng thành công (**Visa `4242`**, **Mastercard `5555`**, **Amex 15 số `3782`**, **JCB `3566`**), sinh Luhn ngẫu nhiên trên đầu BIN test chuẩn PCI và 4 kịch bản cổng thanh toán (**Từ chối `generic_decline`**, **Thiếu số dư**, **Yêu cầu 3D Secure**, **Thẻ hết hạn**) + địa chỉ/ZIP **4 vùng (`VN`, `US`, `UK`, `JP`)**.
- **Phím tắt & Menu chuột phải động**: `Alt+Shift+F` (mở gợi ý / điền hồ sơ), `Alt+Shift+X` (điền nhanh FakeXYZ), `Alt+K` / gõ `//` (Slash Palette) và Badge đếm trường Jet Ink trên thanh công cụ.

## Cài đặt & Phát triển

Yêu cầu **Node.js >= 20**.

```powershell
npm install
npm run typecheck
npm test
npm run build
```

### Nạp tiện ích lên trình duyệt (Chrome / Edge / Brave)

1. Chạy `npm run build` để đóng gói bản hoàn chỉnh vào thư mục `dist/`.
2. Mở `chrome://extensions` (hoặc `edge://extensions`).
3. Bật **Chế độ dành cho nhà phát triển (Developer mode)**.
4. Chọn **Tải tiện ích đã giải nén (Load unpacked)** và trỏ tới thư mục `dist/`.

## Cấu trúc thư mục

```text
auto-fillblanket/
├── public/
│   └── manifest.json        # Cấu hình Chromium Manifest V3 (3 phím tắt, host_permissions)
├── scripts/
│   ├── build.mjs            # Đóng gói JS/CSS bằng esbuild & sinh icon
│   ├── generate-icons.mjs   # Sinh bộ icon PNG của extension
│   └── run-tests.mjs        # Biên dịch và chạy 53 unit tests bằng node --test
├── src/
│   ├── ai/                  # Module độc lập AI Vision (contextExtractor, promptBuilder, aiClient, screenshotHelper)
│   ├── background/          # Service worker (menu chuột phải động, badge, Vision capture, broadcast iframe)
│   ├── content/             # Content script, Inline Popover Shadow DOM, Slash Palette & Live Preview
│   ├── detector/            # Bộ trích xuất tín hiệu, siteBindings, phân loại trường & quét biểu mẫu
│   ├── filler/              # Bộ điền DOM, khớp <select> đa chuẩn & Async Cascading Select Engine
│   ├── options/             # Studio quản lý hồ sơ, Smart Paste, AI Vision, FakeXYZ & 6 kịch bản thử nghiệm
│   ├── popup/               # Toolbar popup bật/tắt, tự điền khi mở trang & chuyển nhanh vùng FakeXYZ
│   └── shared/              # Types, storage, macroEngine, smartParser, bộ sinh FakeXYZ/Luhn & design tokens
└── tests/                   # 53 unit tests (classifier, filler, generator, ai, innovations)
```
