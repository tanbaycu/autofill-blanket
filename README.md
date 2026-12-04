<div align="center">

# Autofill Blanket

**Privacy-first Chromium Manifest V3 Autofill Studio, AI Vision Context Engine, AES-256-GCM Vault & Live X-Ray Field Inspector**

[![Manifest V3](https://img.shields.io/badge/Chrome%20%2F%20Edge%20%2F%20Brave-Manifest%20V3-141414?style=flat-square)](https://developer.chrome.com/docs/extensions/mv3/intro/)
[![TypeScript 5](https://img.shields.io/badge/TypeScript-5.7-141414?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Zero Runtime Deps](https://img.shields.io/badge/Runtime%20Dependencies-0-16a34a?style=flat-square)](#architecture)
[![Web Crypto AES-256-GCM](https://img.shields.io/badge/Vault-AES--256--GCM%20%2F%20PBKDF2-1d4ed8?style=flat-square)](#security--privacy)
[![Bilingual EN/VI](https://img.shields.io/badge/Language-English%20%7C%20Ti%E1%BA%BFng%20Vi%E1%BB%87t-141414?style=flat-square)](#tiếng-việt)

[English](#english) · [Tiếng Việt](#tiếng-việt)

</div>

---

## English

**Autofill Blanket v2.0** is an open-source, local-first **Chromium Manifest V3** extension engineered for power users, frontend developers, and QA engineers. It combines deterministic multi-tier form classification, an isolated **Shadow DOM** inline popover with multi-field Live Preview, a **2026 Multimodal AI Vision Engine** (`Gemini 3 Flash`, `Gemini 3.1 Pro`, `GPT-5 Mini`, and local `Qwen3-VL`), **FakeXYZ Luhn Sandbox Payment** generators, **AES-256-GCM encrypted vault backups**, and an interactive **Page X-Ray Field Inspector**.

### Why Autofill Blanket?

Modern web apps break naive autofill tools: fields live inside **Open Shadow DOM Web Components**, dropdowns are custom **ARIA Comboboxes** (Ant Design, Radix UI, MUI) with async cascading APIs, payment fields sit inside **cross-origin iframes** (Stripe Elements / Adyen / Braintree), and SPAs split forms across multi-step wizards without native `<form>` submits. **Autofill Blanket** handles all of them cleanly with **zero runtime npm dependencies** and **strict privacy guardrails**.

### Key Capabilities

| Area | Capabilities |
| :--- | :--- |
| **Inline Shadow DOM Popover** | Zero-CSS-leak popover with multi-field hover **Live Preview**, 1-click **Undo**, **Empty-Only Safe Fill** (`Alt+Enter` / `Empty` button), **1-Field Fill** (`Shift+Enter`), **1-Click Clear Form**, quick pick (`Alt+1..9`), quick copy (`Ctrl/Cmd+C`), and ultra-compact horizontal strip for short payment iframes (`< 180px`). |
| **AI Vision & Context (`src/ai/`)** | Captures a compressed viewport JPEG (`<= 1280px`, auto-hiding the extension overlay) + structured DOM descriptors & bounding `rect` coordinates to fill unlabeled or open-ended fields (salary expectations, cover notes, surveys). Supports **Google Gemini API** (`gemini-3-flash-preview`, `gemini-3.1-pro-preview`), **OpenAI-Compatible** (`gpt-5-mini`, OpenRouter), and **local Ollama / LM Studio** (`qwen3-vl:8b`, no API key required). |
| **Deep Shadow DOM & ARIA Engine** | Pierces **Open Shadow DOM** Web Components (`queryFillableDeep`), reads light-DOM & host `label` attributes, drives **3-tier Async Cascading Selects** via `MutationObserver`, fills third-party ARIA Comboboxes, handles `contenteditable="true"` rich-text editors (Gmail, Notion, Jira), selects gender radio groups, and preserves input masks (`0912 345 678`, `(503) 555-0192`, `NGUYEN VAN A`, ISO `YYYY-MM-DD`). |
| **Live Page X-Ray Inspector** | Press **`Alt+Shift+I`** (or toggle from Popup / Context Menu) to overlay classification boxes and confidence tags over every visible input on any webpage — click any badge to re-bind (`siteBindings`) in one click without DevTools. |
| **Slash Palette (`//`) & Dynamic Macros** | Type `//` (`//email`, `//phone`, `//tax`, `//visa`, `//alias`, `//pass`, `//phone_rand`, `//cccd_rand`, `//next7d`, `//uuid`) or press **`Alt+K`** in any input or rich-text box. Supports dynamic profile macros: `{{domain}}`, `{{host}}`, `{{rand4}}`, `{{rand6}}`, `{{alpha4}}`, `{{phone_vn}}`, `{{tax_vn}}`, `{{cccd_vn}}`, `{{date}}`, `{{iso_date}}`, `{{plus_days:N}}`, `{{date_plus:N}}`, `{{timestamp}}`, `{{uuid}}`. |
| **FakeXYZ Luhn Sandbox & Cross-Frame Sync** | 100% offline Web Crypto generator with 4 passing networks (**Visa `4242`**, **Mastercard `5555`**, **Amex 15-digit `3782`**, **JCB `3566`**), PCI test-BIN random Luhn cards, 4 gateway outcome scenarios (**Declined**, **Insufficient Funds**, **3D Secure**, **Expired**), and 4 regional address/ZIP datasets (**VN**, **US Tax-Free**, **UK**, **JP**) synchronized across multiple iframes. |
| **Smart Workflows & Bilingual EN/VI** | **Smart Paste** (offline parser extracts 15+ fields from signatures/CVs/invoices), **Post-Submit & SPA Soft-Submit Detector**, **90s SPA Multi-Step Continuation**, **Toolbar Quick-Copy Vault**, **1-Click Site Pinning**, **Auto-Fill on Load** (`localhost` / staging), and live **English / Vietnamese (`EN` / `VI`)** switching across Studio, Popup, Popover, X-Ray, and Context Menus. |
| **AES-256-GCM Encrypted Vault** | Export password-protected `.afbvault` files encrypted locally via **Web Crypto PBKDF2-SHA256 (150,000 iterations) + AES-256-GCM**, plus non-destructive **Merge** vs **Replace** import modes. |

### Architecture

```mermaid
flowchart LR
  subgraph Page["Active Web Page & Iframes"]
    DOM["Light DOM + Open Shadow DOM + Rich Text"]
    CS["src/content/\nPopover · Slash // · X-Ray · Multi-Step"]
    DET["src/detector/\nClassifier · Deep Scanner · siteBindings"]
    FILL["src/filler/\nReact/Vue/ARIA · Mask Formatter · Async Cascade"]
  end

  subgraph BG["Manifest V3 Service Worker (src/background/)"]
    SW["Dynamic Context Menus · Badge · Cross-Frame Broadcast"]
    AI["src/ai/\nVision JPEG Capture · Sanitizer · Gemini 3 / GPT-5 / Qwen3-VL"]
  end

  subgraph UI["Bilingual Extension UI (EN / VI)"]
    POP["src/popup/\nQuick Copy · Site Pin · Region · X-Ray"]
    STU["src/options/\nStudio · 6 Live Playgrounds · Smart Paste · AES-256 Vault"]
  end

  DOM <--> DET
  DET --> CS
  CS --> FILL
  FILL --> DOM
  CS <--> SW
  SW <--> AI
  POP <--> SW
  STU <--> SW
```

### Keyboard Shortcuts

| Shortcut | Scope | Action |
| :--- | :--- | :--- |
| **`Alt + Shift + F`** | Global | Open inline suggestion popover or fill active form with default/pinned profile |
| **`Alt + Shift + X`** | Global | Fill coordinated FakeXYZ sample identity / Luhn sandbox card across all frames |
| **`Alt + K`** or type **`//`** | Any Input / Rich Text | Open Slash Command Palette for instant insertion |
| **`Alt + Shift + I`** | Global | Toggle **Page X-Ray Field Inspector** overlay (press `Esc` to close) |
| **`Shift + Enter`** | Popover Open | Fill active field only (`1 field`) |
| **`Alt + Enter`** | Popover Open | Safe partial fill — fill **empty fields only** without overwriting typed text |
| **`Alt + 1..9`** | Popover Open | Instantly apply suggestion row 1–9 |
| **`Ctrl / Cmd + C`** | Popover Open | Copy highlighted suggestion value directly to clipboard |

### Security & Privacy

- **Zero Telemetry & Local-First Storage**: All profiles, bindings, and API keys live exclusively in `chrome.storage.local` — never sent to third-party servers unless you explicitly trigger **AI Vision**.
- **Hard Security Guardrails**: OTP / 2FA / Captcha / split 6-box verification codes, Bank / Wallet PINs, search inputs, promo coupons, chat/code editors, and bank account / amount inputs are strictly excluded. Personal profiles **never** fill payment card fields.
- **AI Privacy Filter (`src/ai/promptBuilder.ts`)**: Passwords, National IDs (`identityId`), OTPs, Captchas, and PINs are stripped before any AI prompt is built. Plain JSON exports automatically scrub `aiSettings.apiKey`; use **AES-256-GCM `.afbvault`** for full encrypted portability.

### Quick Start & Development

Requires **Node.js >= 20**.

```bash
git clone https://github.com/tanbaycu/autofill-blanket.git
cd autofill-blanket
npm install
npm run typecheck
npm test
npm run build
```

#### Load Unpacked in Chrome / Edge / Brave

1. Run `npm run build` to generate the production bundle in `dist/`.
2. Navigate to `chrome://extensions` (or `edge://extensions`) and enable **Developer mode**.
3. Click **Load unpacked** and select the `dist/` directory.
4. Open the extension popup or **Studio & Playground** (`options.html`) and switch between **EN / VI** anytime from the top bar.

### Project Structure

```text
autofill-blanket/
├── public/
│   ├── manifest.json          # Chromium MV3 manifest (v2.0, 4 commands, _locales)
│   └── _locales/              # Native Chrome i18n catalogs (en, vi)
├── scripts/
│   ├── build.mjs              # Parallel esbuild bundler for content/background/popup/options + icons & locales
│   ├── generate-icons.mjs     # Extension icon generator
│   └── run-tests.mjs          # Zero-dependency Node native test runner (68 unit tests)
├── src/
│   ├── ai/                    # Independent AI Vision module (Gemini 3, GPT-5, Ollama/Qwen3-VL)
│   ├── background/            # MV3 Service Worker (bilingual context menus, badge, Vision capture, cross-frame sync)
│   ├── content/               # Shadow DOM Popover, Slash Palette, Live Preview, Page X-Ray & Multi-Step tracker
│   ├── detector/              # Signal extractor, Deep Open Shadow DOM scanner, pattern classifier & siteBindings
│   ├── filler/                # React/Vue/ARIA Combobox/contenteditable/radio filler, mask formatter & async cascade
│   ├── options/               # Studio (Credor Paper Unified UI), 6 real-world Playgrounds & AES-256 Vault UI
│   ├── popup/                 # Compact 360px Toolbar Popup (Quick-Copy Vault, Site Pin, FakeXYZ region, X-Ray, EN/VI)
│   └── shared/                # Types, storage, i18n, cryptoVault (AES-256-GCM), macroEngine, smartParser, profileDiff, Luhn
└── tests/                     # Automated unit tests (classifier, filler, generator, ai, innovations, convenience, vault)
```

---

## Tiếng Việt

**Autofill Blanket v2.0** là tiện ích trình duyệt **Chromium Manifest V3** (Chrome / Edge / Brave / Cốc Cốc) hoạt động cục bộ (local-first), thiết kế riêng cho người dùng chuyên nghiệp, lập trình viên và đội ngũ QA. Tiện ích kết hợp bộ nhận diện biểu mẫu đa tầng, **Inline Popover chuẩn Shadow DOM** có xem trước đa trường, **Module AI Vision 2026** (`Gemini 3 Flash`, `Gemini 3.1 Pro`, `GPT-5 Mini`, `Qwen3-VL` cục bộ), **bộ sinh thẻ thanh toán kiểm thử FakeXYZ chuẩn Luhn**, **kho sao lưu mã hóa AES-256-GCM (`.afbvault`)** và **chế độ soi trường trực tiếp X-Ray (`Alt+Shift+I`)**.

### Tính năng nổi bật

- **Inline Popover Shadow DOM & Tiện ích hằng ngày**: Xem trước đa trường khi rê chuột, **Hoàn tác (Undo)** 1 chạm, **Chỉ điền ô trống** (`Alt+Enter` / nút `Trống`), **Điền 1 ô** (`Shift+Enter`), **Xoá trắng biểu mẫu**, chọn nhanh (`Alt+1..9`), sao chép nhanh (`Ctrl/Cmd+C`) và thanh ngang siêu gọn cho iframe thanh toán thấp (`< 180px`).
- **Song ngữ đầy đủ (`Tiếng Việt` / `English`)**: Hỗ trợ chuẩn Chrome `_locales` (`en`, `vi`) kèm nút chuyển nhanh **`VI / EN`** ngay trên Topbar Studio, Toolbar Popup và Cài đặt — đồng bộ tức thì cho Studio, Popup, Popover, Slash Palette, X-Ray và Menu chuột phải.
- **AI Vision & Đọc ngữ cảnh giao diện (`src/ai/`)**: Chụp ảnh viewport nén JPEG (`<= 1280px`, tự ẩn overlay) kết hợp cấu trúc DOM và tọa độ `rect` để điền chính xác các trường tự do (lý do ứng tuyển, mức lương, khảo sát). Hỗ trợ **Google Gemini 3** (`gemini-3-flash-preview`, `gemini-3.1-pro-preview`), **OpenAI-Compatible** (`gpt-5-mini`, OpenRouter) và **Ollama / LM Studio cục bộ** (`qwen3-vl:8b`, không cần API Key). Luôn loại bỏ mật khẩu, CCCD, OTP và mã PIN trước khi gửi.
- **Xuyên Open Shadow DOM, ARIA Combobox & Mặt nạ định dạng**: Quét và điền sâu bên trong Web Components (`queryFillableDeep`), hỗ trợ dropdown ARIA bên thứ ba (AntD, Radix, MUI), khung soạn thảo `contenteditable="true"` (Gmail, Notion, Jira), radio Giới tính, **Async Cascading Select 3 cấp VN** (Tỉnh → Quận/Huyện → Phường/Xã) và tự khớp mặt nạ SĐT (`0912 345 678`, `(503) 555-0192`, `NGUYEN VAN A`, ngày ISO).
- **Chế độ X-Ray soi trường trực tiếp (`Alt+Shift+I`)**: Vẽ khung & nhãn phân loại ngay trên mọi ô nhập liệu của trang web đang mở; bấm trực tiếp vào nhãn bất kỳ để gán thủ công (`siteBindings`) trong 1 chạm.
- **Tự động phát hiện Lưu/Cập nhật & Nối tiếp SPA Đa bước**: Tự đối chiếu khi bạn gửi biểu mẫu (cả `<form>` lẫn SPA Soft-Submit) để hỏi lưu/cập nhật hồ sơ 1 chạm; ghi nhớ phiên điền 90 giây để đề xuất **`Điền tiếp`** khi chuyển sang Bước 2 của biểu mẫu đa bước.
- **Slash Palette (`//` & `Alt+K`) + Biến động QA**: Chèn nhanh trong mọi ô nhập hoặc khung Rich Text (`//email`, `//phone`, `//tax`, `//visa`, `//phone_rand`, `//cccd_rand`, `//next7d`, `//uuid`) và biến động `{{domain}}`, `{{rand4}}`, `{{phone_vn}}`, `{{tax_vn}}`, `{{cccd_vn}}`, `{{plus_days:7}}`, `{{iso_date}}`, `{{uuid}}`.
- **FakeXYZ Luhn Sandbox & Đồng bộ đa Iframe**: Đủ 4 mạng thẻ (**Visa `4242`**, **Mastercard `5555`**, **Amex 15 số**, **JCB `3566`**), 4 kịch bản cổng thanh toán (**Từ chối**, **Thiếu số dư**, **3DS**, **Hết hạn**) và địa chỉ/ZIP 4 vùng (**VN**, **US**, **UK**, **JP**).
- **Kho sao lưu mã hóa AES-256-GCM (`.afbvault`)**: Mã hóa cục bộ bằng **Web Crypto PBKDF2-SHA256 (150.000 vòng) + AES-256-GCM**, hỗ trợ nhập **Gộp thêm (Giữ cũ)** hoặc **Ghi đè toàn bộ**.

### Cài đặt & Chạy thử (Node.js >= 20)

```powershell
git clone https://github.com/tanbaycu/autofill-blanket.git
cd autofill-blanket
npm install
npm run typecheck
npm test
npm run build
```

1. Mở `chrome://extensions` hoặc `edge://extensions` và bật **Developer mode**.
2. Chọn **Load unpacked** trỏ vào thư mục `dist/` (hoặc bấm **Reload ↻** sau khi build lại).

---

<div align="center">
Built with TypeScript &amp; Web Crypto API · Zero runtime dependencies · MIT License
</div>
