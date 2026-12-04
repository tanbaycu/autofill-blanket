/**
 * Stylesheet Shadow DOM cô lập hoàn toàn khỏi CSS trang chủ, đồng bộ từng token Credor Ref (Paper Unified):
 * - Khung nổi: bo góc 10px + py 4px + nhóm px 4px + mục bo góc 6px (đồng tâm 10 = 6 + 4, M19).
 * - Khe giữa các dòng bo góc: đúng 4px (luật khoá #19).
 * - Đường chia nhóm và chân menu chạm sát hai mép khung không dùng số âm (F25, N11).
 * - Bảng màu Credor: Jet Ink #141414, 3 pastel #f1c4ef / #f2e0b5 / #d0e4f3, nền hover #f3f3f3, preview xanh mờ đục 100%.
 */
export const SHADOW_STYLES = /* css */ `
  :host {
    all: initial;
    font-family: "Space Grotesk", "Inter", ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    -webkit-font-smoothing: antialiased;
    -moz-osx-font-smoothing: grayscale;
    color-scheme: light dark;
  }

  .afb-layer {
    --afb-surface: #ffffff;
    --afb-surface-overlay: #ffffff;
    --afb-bg-subtle: #f3f3f3;
    --afb-item-hover: #f3f3f3;
    --afb-btn-in-row: #e2e2e2;
    --afb-border: #e5e5e5;
    --afb-border-strong: #d4d4d4;
    --afb-text: #141414;
    --afb-text-soft: rgba(20, 20, 20, 0.74);
    --afb-text-muted: #606060;
    --afb-accent: #141414;
    --afb-accent-light: #f3f3f3;
    --afb-preview-bg: #e6f1f9;
    --afb-preview-ring: #141414;
    --afb-preview-text: #141414;
    --afb-shadow: 0 12px 28px -6px rgb(20 20 20 / 0.14), 0 4px 10px -4px rgb(20 20 20 / 0.08);
    --afb-toast-bg: #141414;
    --afb-toast-text: #ffffff;
    --afb-toast-accent: #d0e4f3;
    --afb-ease-out: cubic-bezier(0.23, 1, 0.32, 1);

    position: fixed;
    inset: 0;
    pointer-events: none;
    z-index: 2147483647;
    font-family: "Space Grotesk", "Inter", ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    font-size: 14px;
    line-height: 1.4;
    color: var(--afb-text);
  }

  .afb-layer[data-theme="dark"] {
    --afb-surface: #121212;
    --afb-surface-overlay: #1a1a1a;
    --afb-bg-subtle: #242424;
    --afb-item-hover: #262626;
    --afb-btn-in-row: #363636;
    --afb-border: #2d2d2d;
    --afb-border-strong: #3d3d3d;
    --afb-text: #f3f3f3;
    --afb-text-soft: rgba(243, 243, 243, 0.76);
    --afb-text-muted: #a1a1a1;
    --afb-accent: #f3f3f3;
    --afb-accent-light: #2a2a2a;
    --afb-preview-bg: #1c2933;
    --afb-preview-ring: #d0e4f3;
    --afb-preview-text: #f3f3f3;
    --afb-shadow: 0 14px 32px -6px rgb(0 0 0 / 0.6), 0 4px 10px -4px rgb(0 0 0 / 0.5);
    --afb-toast-bg: #1f1f1f;
    --afb-toast-text: #f3f3f3;
    --afb-toast-accent: #f2e0b5;
  }

  @media (prefers-color-scheme: dark) {
    .afb-layer[data-theme="system"] {
      --afb-surface: #121212;
      --afb-surface-overlay: #1a1a1a;
      --afb-bg-subtle: #242424;
      --afb-item-hover: #262626;
      --afb-btn-in-row: #363636;
      --afb-border: #2d2d2d;
      --afb-border-strong: #3d3d3d;
      --afb-text: #f3f3f3;
      --afb-text-soft: rgba(243, 243, 243, 0.76);
      --afb-text-muted: #a1a1a1;
      --afb-accent: #f3f3f3;
      --afb-accent-light: #2a2a2a;
      --afb-preview-bg: #1c2933;
      --afb-preview-ring: #d0e4f3;
      --afb-preview-text: #f3f3f3;
      --afb-shadow: 0 14px 32px -6px rgb(0 0 0 / 0.6), 0 4px 10px -4px rgb(0 0 0 / 0.5);
      --afb-toast-bg: #1f1f1f;
      --afb-toast-text: #f3f3f3;
      --afb-toast-accent: #f2e0b5;
    }
  }

  *, *::before, *::after {
    box-sizing: border-box;
  }

  /* Thanh cuộn tự ẩn 4px trong danh sách gợi ý dài (I18) */
  .afb-list {
    --scrollbar-thumb: transparent;
  }
  .afb-list:hover {
    --scrollbar-thumb: color-mix(in srgb, var(--afb-text) 16%, transparent);
  }
  .afb-list::-webkit-scrollbar {
    width: 4px;
  }
  .afb-list::-webkit-scrollbar-track {
    background: transparent;
    margin: 8px 0;
  }
  .afb-list::-webkit-scrollbar-thumb {
    background: var(--scrollbar-thumb);
    border-radius: 9999px;
  }

  /* Nút biểu tượng nhỏ bên phải ô input đang focus */
  .afb-trigger {
    position: fixed;
    width: 26px;
    height: 26px;
    padding: 0;
    border: 1px solid transparent;
    border-radius: 6px;
    background: var(--afb-surface-overlay);
    color: var(--afb-text-muted);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    pointer-events: auto;
    outline: none;
    opacity: 0;
    transform: scale(0.95);
    transition: opacity 130ms var(--afb-ease-out), transform 130ms var(--afb-ease-out), color 120ms ease, background-color 120ms ease, border-color 120ms ease;
  }

  .afb-trigger[data-visible="true"] {
    opacity: 1;
    transform: scale(1);
    border-color: var(--afb-border-strong);
  }

  .afb-trigger[data-active="true"] {
    color: var(--afb-accent);
    background: var(--afb-accent-light);
    border-color: transparent;
  }

  @media (hover: hover) and (pointer: fine) {
    .afb-trigger:hover {
      color: var(--afb-accent);
      background: var(--afb-item-hover);
    }
  }

  /* Lớp phủ xem trước đa trường kiểu Google Chrome Autofill */
  .afb-preview-layer {
    position: fixed;
    inset: 0;
    pointer-events: none;
  }

  .afb-preview-cell {
    position: fixed;
    pointer-events: none;
    background: var(--afb-preview-bg);
    box-shadow: inset 0 0 0 1.5px var(--afb-preview-ring);
    color: var(--afb-preview-text);
    display: flex;
    align-items: center;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    opacity: 0;
    transition: opacity 110ms ease-out;
  }

  .afb-preview-cell[data-visible="true"] {
    opacity: 1;
  }

  /* Khung Popover kiến trúc Credor: bo góc 10px, py 4px, nhóm px 4px, mục 6px đồng tâm (10 = 6 + 4) */
  .afb-popover {
    position: fixed;
    min-width: 312px;
    max-width: 384px;
    background: var(--afb-surface-overlay);
    border: 1px solid var(--afb-border);
    border-radius: 10px;
    padding: 4px 0;
    box-shadow: var(--afb-shadow);
    pointer-events: auto;
    user-select: none;
    opacity: 0;
    /* Điểm xuất phát chuyển động mở popover (N11 không tính số âm cho hướng trượt vào) */
    transform: translateY(-4px) scale(0.98);
    transform-origin: top left;
    transition: opacity 150ms var(--afb-ease-out), transform 150ms var(--afb-ease-out);
  }

  .afb-popover[data-placement="top"] {
    transform: translateY(4px) scale(0.98);
    transform-origin: bottom left;
  }

  .afb-popover[data-open="true"] {
    opacity: 1;
    transform: translateY(0) scale(1);
  }

  .afb-popover[data-closing="true"] {
    opacity: 0;
    pointer-events: none;
    transition: opacity 110ms ease-out, transform 110ms ease-out;
  }

  .afb-list {
    max-height: 324px;
    overflow-y: auto;
  }

  .afb-group {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 0 4px;
  }

  .afb-divider {
    height: 1px;
    background: var(--afb-border);
    margin: 4px 0;
  }

  /* Mục gợi ý: min-h 44px, bo đồng tâm 6px (10 = 6 + 4), cách nhau đúng 4px */
  .afb-row {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    min-height: 44px;
    padding: 6px 10px;
    border: none;
    border-radius: 6px;
    background: transparent;
    color: var(--afb-text);
    text-align: left;
    cursor: pointer;
    outline: none;
    font: inherit;
    transition: background-color 110ms ease;
  }

  .afb-popover[data-nav="keyboard"] .afb-row {
    transition: none;
  }

  .afb-row[data-active="true"] {
    background: var(--afb-item-hover);
  }

  .afb-row-avatar {
    width: 32px;
    height: 32px;
    border-radius: 9999px;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 13px;
    font-weight: 600;
    flex-shrink: 0;
  }

  .afb-row-icon {
    width: 32px;
    height: 32px;
    border-radius: 9999px;
    background: var(--afb-bg-subtle);
    color: var(--afb-text);
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    transition: background-color 110ms ease, color 110ms ease;
  }

  /* Luật I32: ô icon tròn #f3f3f3 tự đảo sang #ffffff khi dòng rê để nổi bật khỏi nền hover */
  .afb-row[data-active="true"] .afb-row-icon {
    background: var(--afb-surface);
    color: var(--afb-accent);
  }

  .afb-row-content {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .afb-row-primary {
    font-size: 14px;
    font-weight: 500;
    line-height: 18px;
    color: var(--afb-text);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .afb-row-primary[data-mono="true"] {
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 13px;
    font-variant-numeric: tabular-nums;
  }

  .afb-row-secondary {
    display: flex;
    align-items: center;
    min-width: 0;
    gap: 4px;
    font-size: 12px;
    font-weight: 400;
    line-height: 16px;
    color: var(--afb-text-muted);
    font-variant-numeric: tabular-nums;
  }

  .afb-sec-trunc {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .afb-sec-keep {
    flex-shrink: 0;
    white-space: nowrap;
  }

  .afb-row-actions {
    display: flex;
    align-items: center;
    gap: 4px;
    flex-shrink: 0;
  }

  /* Nút phụ trong dòng dùng lớp phủ /8 khi rê để tách khỏi nền hover của dòng (I10) */
  .afb-mini-btn {
    height: 28px;
    padding: 0 8px;
    border: none;
    border-radius: 6px;
    background: transparent;
    color: var(--afb-text-muted);
    font-family: inherit;
    font-size: 12px;
    font-weight: 500;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    outline: none;
    transition: background-color 110ms ease, color 110ms ease;
  }

  .afb-mini-btn[data-icon-only="true"] {
    width: 28px;
    padding: 0;
  }

  @media (hover: hover) and (pointer: fine) {
    .afb-mini-btn:hover {
      background: var(--afb-btn-in-row);
      color: var(--afb-text);
    }
  }

  /* Phím tắt viết thẳng bằng ký tự mảnh, không bọc khung viền thừa (overlay.md) */
  .afb-shortcut {
    font-size: 12px;
    color: var(--afb-text-muted);
    min-width: 14px;
    text-align: center;
  }

  /* Chân Popover chạm vạch 2 mép */
  .afb-footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-top: 4px;
    padding: 4px 4px 0 4px;
    border-top: 1px solid var(--afb-border);
  }

  .afb-footer-btn {
    height: 36px;
    padding: 0 10px;
    border: none;
    border-radius: 6px;
    background: transparent;
    color: var(--afb-text-soft);
    font-family: inherit;
    font-size: 13px;
    font-weight: 500;
    display: inline-flex;
    align-items: center;
    gap: 8px;
    cursor: pointer;
    outline: none;
    transition: background-color 110ms ease, color 110ms ease;
  }

  .afb-footer-btn[data-icon-only="true"] {
    width: 36px;
    padding: 0;
    justify-content: center;
  }

  @media (hover: hover) and (pointer: fine) {
    .afb-footer-btn:hover {
      background: var(--afb-item-hover);
      color: var(--afb-text);
    }
  }

  .afb-footer-right {
    display: flex;
    align-items: center;
    gap: 6px;
    padding-right: 6px;
  }

  /* Toast trượt ra/vào mượt từ đáy góc phải, rộng vừa chữ (overlay.md) */
  .afb-toast {
    position: fixed;
    right: 20px;
    bottom: 20px;
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 44px;
    max-width: calc(100vw - 40px);
    padding: 8px 10px 8px 16px;
    border-radius: 8px;
    border: 1px solid rgba(255, 255, 255, 0.12);
    background: var(--afb-toast-bg);
    color: var(--afb-toast-text);
    box-shadow: var(--afb-shadow);
    pointer-events: auto;
    font-size: 13.5px;
    font-weight: 400;
    opacity: 0;
    transform: translateY(16px);
    transition: opacity 200ms var(--afb-ease-out), transform 200ms var(--afb-ease-out);
  }

  .afb-toast[data-visible="true"] {
    opacity: 1;
    transform: translateY(0);
  }

  .afb-toast-actions {
    display: flex;
    align-items: center;
    gap: 4px;
    margin-left: auto;
  }

  .afb-toast-undo {
    height: 32px;
    padding: 0 10px;
    border: none;
    border-radius: 6px;
    background: transparent;
    color: var(--afb-toast-accent);
    font-family: inherit;
    font-size: 13px;
    font-weight: 500;
    cursor: pointer;
    outline: none;
    transition: background-color 110ms ease;
  }

  .afb-toast-undo:hover {
    background: rgba(208, 228, 243, 0.16);
  }

  .afb-toast-close {
    width: 32px;
    height: 32px;
    padding: 0;
    border: none;
    border-radius: 6px;
    background: transparent;
    color: rgba(243, 243, 243, 0.72);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    outline: none;
    transition: background-color 110ms ease, color 110ms ease;
  }

  .afb-toast-close:hover {
    background: rgba(255, 255, 255, 0.1);
    color: #ffffff;
  }

  /* Chế độ siêu gọn dành riêng cho iframe thanh toán thấp (< 180px như Stripe Elements / Braintree) */
  .afb-popover[data-compact="true"] {
    min-width: 220px;
    max-width: calc(100vw - 8px);
    padding: 3px;
  }

  .afb-popover[data-compact="true"] .afb-list {
    display: flex;
    flex-direction: row;
    align-items: center;
    gap: 4px;
    max-height: 44px;
    overflow-x: auto;
    overflow-y: hidden;
  }

  .afb-popover[data-compact="true"] .afb-group {
    flex-direction: row;
    padding: 0;
  }

  .afb-popover[data-compact="true"] .afb-divider,
  .afb-popover[data-compact="true"] .afb-footer,
  .afb-popover[data-compact="true"] .afb-row-secondary,
  .afb-popover[data-compact="true"] .afb-row-actions {
    display: none;
  }

  .afb-popover[data-compact="true"] .afb-row {
    min-height: 30px;
    padding: 4px 8px;
    width: auto;
    flex-shrink: 0;
  }

  .afb-popover[data-compact="true"] .afb-row-icon {
    width: 22px;
    height: 22px;
  }

  /* ==================== CHẾ ĐỘ X-RAY SOI NHẬN DIỆN TRỰC TIẾP TRÊN TRANG ==================== */
  .afb-xray-layer {
    position: fixed;
    inset: 0;
    pointer-events: none;
    z-index: 2147483646;
  }

  .afb-xray-layer[hidden] {
    display: none;
  }

  .afb-xray-banner {
    position: fixed;
    top: 14px;
    left: 50%;
    transform: translateX(-50%);
    display: inline-flex;
    align-items: center;
    gap: 10px;
    max-width: calc(100vw - 24px);
    padding: 8px 10px 8px 14px;
    border-radius: 10px;
    background: #141414;
    color: #ffffff;
    border: 1px solid #2e2e2e;
    box-shadow: var(--afb-shadow);
    pointer-events: auto;
    font-size: 13px;
    font-weight: 500;
  }

  .afb-xray-banner-icon {
    display: inline-flex;
    align-items: center;
    color: #d0e4f3;
    flex-shrink: 0;
  }

  .afb-xray-banner-text {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .afb-xray-close-btn {
    height: 28px;
    padding: 0 10px;
    border: 1px solid #3a3a3a;
    border-radius: 6px;
    background: #242424;
    color: #ffffff;
    font-family: inherit;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
    flex-shrink: 0;
    transition: background-color 120ms ease;
  }

  .afb-xray-close-btn:hover {
    background: #363636;
  }

  .afb-xray-box {
    position: fixed;
    pointer-events: none;
    border-radius: 6px;
    border: 1.5px solid #141414;
    background: rgba(208, 228, 243, 0.14);
  }

  .afb-xray-box[data-tone="sandbox"] {
    border-color: #1d4ed8;
    background: rgba(208, 228, 243, 0.2);
  }

  .afb-xray-box[data-tone="blocked"] {
    border-style: dashed;
    border-color: #b42318;
    background: rgba(251, 228, 230, 0.22);
  }

  .afb-xray-box[data-tone="unknown"] {
    border-style: dashed;
    border-color: #737373;
    background: rgba(243, 243, 243, 0.16);
  }

  .afb-xray-tag {
    position: fixed;
    pointer-events: auto;
    height: 20px;
    padding: 0 7px;
    border-radius: 5px;
    border: 1px solid #141414;
    background: #ddf5e5;
    color: #141414;
    font-family: inherit;
    font-size: 11px;
    font-weight: 600;
    line-height: 18px;
    white-space: nowrap;
    cursor: pointer;
    transition: background-color 110ms ease, color 110ms ease;
  }

  .afb-xray-tag[data-tone="sandbox"] {
    background: #d0e4f3;
    border-color: #1d4ed8;
    color: #141414;
  }

  .afb-xray-tag[data-tone="blocked"] {
    background: #fbe4e6;
    border-color: #b42318;
    color: #7a271a;
  }

  .afb-xray-tag[data-tone="unknown"] {
    background: #f3f3f3;
    border-color: #737373;
    color: #141414;
  }

  .afb-xray-tag:hover {
    background: #141414;
    color: #ffffff;
  }

  .afb-xray-bind-menu {
    position: fixed;
    width: 280px;
    padding: 8px;
    border-radius: 10px;
    background: var(--afb-surface-overlay);
    border: 1px solid var(--afb-border-strong);
    box-shadow: var(--afb-shadow);
    pointer-events: auto;
    z-index: 2147483647;
  }

  .afb-xray-bind-menu[hidden] {
    display: none;
  }

  .afb-xray-bind-head {
    font-size: 12px;
    font-weight: 600;
    color: var(--afb-text);
    margin-bottom: 8px;
  }

  .afb-xray-bind-grid {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
  }

  .afb-xray-bind-chip {
    height: 26px;
    padding: 0 8px;
    border-radius: 6px;
    border: 1px solid var(--afb-border-strong);
    background: var(--afb-bg-subtle);
    color: var(--afb-text);
    font-family: inherit;
    font-size: 11.5px;
    font-weight: 500;
    cursor: pointer;
    transition: background-color 110ms ease, color 110ms ease, border-color 110ms ease;
  }

  .afb-xray-bind-chip:hover {
    background: var(--afb-accent);
    color: var(--afb-surface);
    border-color: var(--afb-accent);
  }

  .afb-xray-bind-clear {
    background: transparent;
    border-style: dashed;
    color: var(--afb-text-muted);
  }

  @media (prefers-reduced-motion: reduce) {
    .afb-popover,
    .afb-trigger,
    .afb-toast,
    .afb-preview-cell {
      transition: opacity 120ms ease;
      transform: none !important;
    }
  }
`;
