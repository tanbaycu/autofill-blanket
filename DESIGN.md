# DESIGN.md — Auto-Fill Blanket

## Hướng thẩm mỹ & Bộ mặt (S12, P13)
- **Nguồn cảm hứng thiết kế (`S12`)**: Dùng bộ ảnh mẫu **Credor Bank** do người dùng cung cấp làm design ref — áp dụng toàn bộ bố cục Swiss-Editorial phẳng đồng nhất, bảng màu Jet Ink + 3 sắc pastel phẳng, tỷ lệ chữ và vạch chia `1px` cho đúng sản phẩm **Auto-Fill Blanket**.
- **Bộ mặt (`Face`)**: **Paper Unified** — nền trắng đồng nhất (`#ffffff` / tối `#121212`), chia vùng bằng đường kẻ tóc `1px solid #e5e5e5` (tối `#2d2d2d`), khối thương hiệu góc trên trái đen Jet Ink `#141414` cao `64px` nối liền mạch thanh Header kẻ ô công cụ. Không bóng đổ trên thẻ trong trang (`M15`), không gradient, không chồng viền đôi (`F26`).
- **Chế độ mặc định**: **Sáng (Light)** theo đúng ảnh mẫu Credor, hỗ trợ chuyển nhanh Sáng/Tối ngay trên Header và đầy đủ 3 chế độ `Sáng / Tối / Hệ thống` trong mục `Ngoại lệ & Sao lưu`.

## Chữ & Bảng màu
- **Font chữ**: `Space Grotesk` (400 / 500 / 600 / 700, đã kiểm chứng hỗ trợ đầy đủ tiếng Việt) + fallback `Inter`, system sans. Đổi tại 1 dòng `--app-font` trong [`src/shared/uiTokens.css`](src/shared/uiTokens.css#L12) và `font-family` trong [`src/content/styles.ts`](src/content/styles.ts#L11).
- **Màu nhấn thương hiệu**:
  - Sáng (`:root`): `--primary: #141414` (`#2e2e2e` khi rê), `--primary-foreground: #ffffff` (tương phản `18.3:1`).
  - Tối (`.dark`): `--primary: #f3f3f3` (`#dadada` khi rê), `--primary-foreground: #141414` (tương phản `15.8:1`).
- **3 sắc thẻ hồ sơ Pastel phẳng (Credor Ref)**:
  - Thẻ 1 (Orchid Pink): `#f1c4ef` (hover `#e6b0e4` · tối `#362235`)
  - Thẻ 2 (Warm Sand): `#f2e0b5` (hover `#e5ce98` · tối `#332c1d`)
  - Thẻ 3 (Sky Blue): `#d0e4f3` (hover `#b8d4ea` · tối `#1d2b36`)
  - Chữ chính `--card-pastel-ink: #141414` (`> 12:1`), chữ phụ `--card-pastel-muted: #424242` (`>= 6.6:1` trên cả 3 nền pastel).
- **Bề mặt phụ**: Soft Alabaster `#f3f3f3` (hover `#e2e2e2`, lệch >= 12 bậc sáng cho các nút tròn `+ / ⇄ / ↗`, dải mẫu biểu mẫu và hàng rê chuột).

## Linh kiện chuẩn hóa (Dáng)
- Không dùng control mặc định trình duyệt (`<select>`, `<input type="checkbox">`, `<input type="range">`, `<input type="date">`, `<input type="file">` trên DOM).
- Bộ linh kiện dùng chung đặt tại [`src/shared/uiControls.ts`](src/shared/uiControls.ts) và [`src/shared/uiTokens.css`](src/shared/uiTokens.css):
  - **Custom Select Combobox** (portal `document.body`, tự lật lên khi chạm đáy viewport).
  - **Custom Switch** `24×44px` với vùng bấm mở rộng `40px` (`::before { inset: -8px }`, `N11`).
  - **Quantity Stepper `− / +`** thay thế thanh trượt cho độ dài mật khẩu `8–24`.
  - **Nút mắt ẩn/hiện mật khẩu** nằm trong ô nhập (`I27`).
  - **Avatar Pastel đồng bộ Credor** (3 sắc pastel đầu cố định cho 3 hồ sơ mặc định) + cắt email giữ nguyên `@domain`.
  - **Confirm Dialog** xác nhận hành động nguy hiểm (`Xoá hồ sơ`, `Khôi phục mặc định`) focus mặc định nút `Huỷ`.
  - **Thanh cuộn tự ẩn `4px`** (`I18`).
- **Inline Popover & Live Preview (Shadow DOM)** tại [`src/content/styles.ts`](src/content/styles.ts): bo góc đồng tâm `10px / 6px` (`10 = 6 + 4`), lớp phủ xem trước đa trường mờ đục `100%` (`#e6f1f9` sáng / `#1c2933` tối) để tránh chữ placeholder xuyên qua.
