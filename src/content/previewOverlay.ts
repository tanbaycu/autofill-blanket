import type { FillAssignment } from '../shared/types.js';

/**
 * Lớp phủ xem trước đa trường theo phong cách Chrome Autofill:
 * Khi người dùng di chuột hoặc di chuyển phím mũi tên qua một dòng gợi ý,
 * tất cả ô hợp lệ sẽ hiển thị trước giá trị trên nền xanh nhạt #e8f0fe trong Shadow DOM
 * mà KHÔNG sửa đổi DOM thật hay làm kích hoạt sớm thông báo lỗi validation của React/Vue.
 */
export class PreviewOverlay {
  private readonly container: HTMLDivElement;
  private activeAssignments: FillAssignment[] = [];

  constructor(parentLayer: HTMLElement) {
    this.container = document.createElement('div');
    this.container.className = 'afb-preview-layer';
    this.container.setAttribute('aria-hidden', 'true');
    parentLayer.appendChild(this.container);
  }

  public show(assignments: readonly FillAssignment[]): void {
    this.activeAssignments = [...assignments];
    this.render();
  }

  public reposition(): void {
    if (this.activeAssignments.length === 0) return;
    this.render();
  }

  public clear(): void {
    if (this.activeAssignments.length === 0 && this.container.childElementCount === 0) {
      return;
    }
    this.activeAssignments = [];
    this.container.replaceChildren();
  }

  private render(): void {
    const fragment = document.createDocumentFragment();
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    for (const item of this.activeAssignments) {
      const el = item.field.element;
      if (!el.isConnected) continue;

      const rect = el.getBoundingClientRect();
      if (rect.width < 20 || rect.height < 16 || rect.bottom < 0 || rect.top > vh || rect.right < 0 || rect.left > vw) {
        continue;
      }

      const computed = window.getComputedStyle(el);
      const cell = document.createElement('div');
      cell.className = 'afb-preview-cell';
      cell.dataset.visible = 'true';

      const inset = 1;
      cell.style.left = `${Math.round(rect.left + inset)}px`;
      cell.style.top = `${Math.round(rect.top + inset)}px`;
      cell.style.width = `${Math.max(0, Math.round(rect.width - inset * 2))}px`;
      cell.style.height = `${Math.max(0, Math.round(rect.height - inset * 2))}px`;
      cell.style.borderRadius = computed.borderRadius || '6px';
      cell.style.paddingLeft = computed.paddingLeft || '12px';
      cell.style.paddingRight = '34px';
      cell.style.fontSize = computed.fontSize || '14px';
      cell.style.fontFamily = computed.fontFamily || 'inherit';
      cell.style.fontWeight = computed.fontWeight || '400';

      cell.textContent = item.maskedPreview;
      fragment.appendChild(cell);
    }

    this.container.replaceChildren(fragment);
  }
}
