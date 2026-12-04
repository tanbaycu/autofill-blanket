# Auto-Fill Blanket

Tiện ích trình duyệt Chromium **Manifest V3** (Chrome / Edge / Brave / Cốc Cốc) giúp tự động nhận diện biểu mẫu, gợi ý điền thông tin cá nhân hóa theo tên miền, xem trước đa trường (Live Preview) và sinh dữ liệu kiểm thử **FakeXYZ / Sandbox Payment** hoàn toàn offline.

## Tính năng chính

- **Gợi ý nội tuyến chuẩn Shadow DOM (Inline Popover)**: tự bật gọn ngay ô nhập liệu, hỗ trợ xem trước đa trường khi rê chuột, chọn điền cả biểu mẫu hoặc 1 ô (`Shift + Enter`), điều hướng bàn phím đầy đủ và **Hoàn tác (Undo)** 1 chạm.
- **Hồ sơ cá nhân hóa theo tên miền (`preferredDomains`)**: ưu tiên hồ sơ khớp tên miền hiện tại (hỗ trợ cả subdomain), hỗ trợ quy tắc trường tùy chỉnh theo từ khóa (MSSV, GitHub, mã bộ phận...) và **Smart Capture (`Lưu thành hồ sơ`)** trực tiếp từ biểu mẫu đang nhập.
- **Xử lý chuẩn các tình huống thực tế**:
  - Phân biệt rõ 3 ô trong biểu mẫu **Đổi mật khẩu** (`currentPassword`, `password`, `confirmPassword`) và đồng bộ mật khẩu mạnh mới không ghi đè mật khẩu cũ.
  - Chuẩn hóa và khớp địa danh hành chính **3 cấp Việt Nam** (Tỉnh/TP, Quận/Huyện, Phường/Xã), tự chuyển định dạng số điện thoại (`+84` / `09x`) và ngày sinh (`yyyy-mm-dd` / `dd/mm/yyyy` / `mm/dd/yyyy`).
  - Hỗ trợ Floating Label, Custom Select / UI-kit wrapper, React / Vue / Angular input tracking và Open Shadow DOM (`composedPath`).
- **FakeXYZ Sandbox Payment & Đa quốc gia (100% offline qua Web Crypto)**:
  - Bộ thẻ kiểm thử hợp lệ **Luhn (Modulo-10)** khóa chặt trên các đầu BIN test được tài liệu hóa (Sandbox/PCI): **Visa `4242`**, **Mastercard `5555`**, **Amex 15 số `3782`** (CID 4 số), **JCB `3566`** và bộ sinh thẻ Luhn ngẫu nhiên.
  - Tự định dạng theo ràng buộc từng cổng thanh toán (`maxLength: 16`, `MMYY`, `MM/YYYY`, nhóm `4-6-5` cho Amex) kèm địa chỉ & mã bưu chính **4 vùng (`VN`, `US`, `UK`, `JP`)** (bao gồm bang miễn thuế US như Delaware `19801`, Oregon `97204`).
  - Công tắc bật/tắt **Payment Sandbox** độc lập; hồ sơ cá nhân thật tuyệt đối không lưu và không điền vào ô thẻ.
- **Bảo vệ an toàn tuyệt đối**: luôn chặn cứng các trường nhạy cảm như **OTP / 2FA**, **Captcha**, **Mã giảm giá**, **Honeypot** và **Mã PIN ngân hàng / ví điện tử**.
- **Studio & Phòng thử nghiệm (6 kịch bản)**: tích hợp sẵn 6 biểu mẫu thực tế kèm chẩn đoán tín hiệu `classifyElement` trực tiếp, hỗ trợ Light / Dark mode và sao lưu/khôi phục JSON.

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
│   └── manifest.json        # Cấu hình Chromium Manifest V3
├── scripts/
│   ├── build.mjs            # Đóng gói JS/CSS bằng esbuild & sinh icon
│   ├── generate-icons.mjs   # Sinh bộ icon PNG của extension
│   └── run-tests.mjs        # Biên dịch và chạy unit tests bằng node --test
├── src/
│   ├── background/          # Service worker quản lý shortcut & thông điệp
│   ├── content/             # Content script, Inline Popover Shadow DOM & Live Preview
│   ├── detector/            # Bộ trích xuất tín hiệu, phân loại trường & quét biểu mẫu
│   ├── filler/              # Bộ lập kế hoạch điền, định dạng ràng buộc & ghi DOM
│   ├── options/             # Studio quản lý hồ sơ, FakeXYZ & 6 kịch bản thử nghiệm
│   ├── popup/               # Toolbar popup bật/tắt theo tên miền & điền nhanh
│   └── shared/              # Types, storage, bộ sinh FakeXYZ/Luhn & design tokens
└── tests/                   # 32 unit tests (classifier, filler, generator & Luhn)
```
