import {
  classifyElement,
  extractElementSignals,
  isElementFillable,
} from '../detector/fieldClassifier.js';
import { type ClassifyOptions, isExplicitNewPasswordSignal } from '../detector/fieldPatterns.js';
import { queryFillableDeep } from '../detector/formScanner.js';
import { isPaymentFieldKind } from '../filler/domFiller.js';
import { getFieldLabel, tr } from '../shared/i18n.js';
import type {
  CustomFieldRule,
  FillableElement,
  StandardFieldKind,
  UILanguage,
} from '../shared/types.js';
import { ICONS } from './icons.js';

const XRAY_BINDABLE_KINDS: readonly StandardFieldKind[] = [
  'fullName',
  'email',
  'username',
  'phone',
  'address',
  'city',
  'district',
  'ward',
  'taxId',
  'identityId',
  'company',
  'jobTitle',
  'bio',
];

const EXTRA_KIND_LABELS: Record<string, string> = {
  currentPassword: 'Mật khẩu cũ',
  confirmPassword: 'Xác nhận MK',
  loginIdentifier: 'Email / SĐT / Tài khoản',
  birthDay: 'Ngày sinh (Ngày)',
  birthMonth: 'Ngày sinh (Tháng)',
  birthYear: 'Ngày sinh (Năm)',
  cardNumber: 'Số thẻ Sandbox',
  cardHolder: 'Chủ thẻ Sandbox',
  cardExpiry: 'Hạn thẻ Sandbox',
  cardExpiryMonth: 'Tháng hết hạn',
  cardExpiryYear: 'Năm hết hạn',
  cardCvc: 'Mã CVV Sandbox',
  custom: 'Trường tùy chỉnh',
};

export interface XrayScanContext {
  lang?: UILanguage;
  customFields: readonly CustomFieldRule[];
  options: ClassifyOptions;
  onBindField: (element: FillableElement, targetKind: StandardFieldKind | 'clear') => void;
  onClose?: () => void;
}

interface ScannedXrayItem {
  element: FillableElement;
  tone: 'ready' | 'sandbox' | 'blocked' | 'unknown';
  badgeText: string;
  titleText: string;
  isShadowDom: boolean;
}

/**
 * Chế độ soi nhận diện trực tiếp trên trang web (Page X-Ray Inspector · Alt+Shift+I):
 * - Vẽ khung & nhãn phân loại ngay trên mọi ô nhập liệu (bao gồm cả ô bên trong Open Shadow DOM)
 *   bằng Shadow DOM cô lập chuẩn Credor Bank Paper Unified.
 * - Nhấn trực tiếp vào bất kỳ nhãn nào để gán lại loại trường (`siteBindings`) trong 1 chạm.
 */
export class XrayOverlay {
  private readonly layer: HTMLDivElement;
  private readonly itemsHost: HTMLDivElement;
  private readonly bannerEl: HTMLDivElement;
  private readonly bindMenuEl: HTMLDivElement;

  private active = false;
  private scanCtx: XrayScanContext | null = null;
  private openBindTarget: FillableElement | null = null;

  constructor(parentLayer: HTMLElement) {
    this.layer = document.createElement('div');
    this.layer.className = 'afb-xray-layer';
    this.layer.hidden = true;

    this.itemsHost = document.createElement('div');
    this.itemsHost.className = 'afb-xray-items';
    this.layer.appendChild(this.itemsHost);

    this.bannerEl = document.createElement('div');
    this.bannerEl.className = 'afb-xray-banner';
    this.bannerEl.setAttribute('role', 'status');
    this.layer.appendChild(this.bannerEl);

    this.bindMenuEl = document.createElement('div');
    this.bindMenuEl.className = 'afb-xray-bind-menu';
    this.bindMenuEl.setAttribute('role', 'menu');
    this.bindMenuEl.hidden = true;
    this.layer.appendChild(this.bindMenuEl);

    parentLayer.appendChild(this.layer);
  }

  public isActive(): boolean {
    return this.active;
  }

  public open(ctx: XrayScanContext): number {
    this.scanCtx = ctx;
    this.active = true;
    this.openBindTarget = null;
    this.bindMenuEl.hidden = true;
    this.layer.hidden = false;
    return this.render();
  }

  public close(): void {
    if (!this.active) return;
    this.active = false;
    this.openBindTarget = null;
    this.bindMenuEl.hidden = true;
    this.layer.hidden = true;
    this.itemsHost.replaceChildren();
    this.bannerEl.replaceChildren();
    this.scanCtx?.onClose?.();
  }

  public refresh(ctx?: XrayScanContext): number {
    if (!this.active) return 0;
    if (ctx) this.scanCtx = ctx;
    this.openBindTarget = null;
    this.bindMenuEl.hidden = true;
    return this.render();
  }

  public reposition(): void {
    if (!this.active) return;
    this.render();
  }

  private render(): number {
    if (!this.active || !this.scanCtx) return 0;

    const rawElements = queryFillableDeep(document, { skipIgnored: true }).filter(
      (el): el is FillableElement => isElementFillable(el),
    );

    const hasNewPwd = rawElements.some((el) =>
      isExplicitNewPasswordSignal(extractElementSignals(el, false, false)),
    );

    const items: ScannedXrayItem[] = [];
    let seenPassword = false;
    let readyCount = 0;
    let blockedCount = 0;

    const lang: UILanguage = this.scanCtx.lang ?? 'vi';
    for (const el of rawElements) {
      const result = classifyElement(
        el,
        this.scanCtx.customFields,
        seenPassword,
        hasNewPwd,
        this.scanCtx.options,
      );
      if (result.kind === 'password') seenPassword = true;

      const isShadowDom =
        typeof ShadowRoot !== 'undefined' && el.getRootNode() instanceof ShadowRoot;

      if (result.kind === 'excluded') {
        blockedCount += 1;
        items.push({
          element: el,
          tone: 'blocked',
          badgeText: tr(
            lang,
            `Chặn cứng · ${result.reason.slice(0, 26)}`,
            `Blocked · Security Guard`,
          ),
          titleText: result.reason,
          isShadowDom,
        });
      } else if (result.kind === 'unknown') {
        items.push({
          element: el,
          tone: 'unknown',
          badgeText: isShadowDom
            ? tr(lang, 'Chưa rõ · Shadow · Gán tay', 'Unknown · Shadow · Bind')
            : tr(lang, 'Chưa rõ · Nhấn để gán', 'Unknown · Click to bind'),
          titleText: tr(
            lang,
            'Nhấn để gán thủ công loại trường cho ô này',
            'Click to manually bind this input to a field type',
          ),
          isShadowDom,
        });
      } else {
        readyCount += 1;
        const kindLabel =
          getFieldLabel(result.kind, lang) ||
          EXTRA_KIND_LABELS[result.kind] ||
          result.kind;
        const isSandbox = isPaymentFieldKind(result.kind);
        const isManual = result.reason.startsWith('Đã gán trực tiếp');
        const suffix = isManual
          ? tr(lang, 'Gán tay', 'Manual')
          : isShadowDom
            ? 'Shadow DOM'
            : `${Math.round(result.confidence * 100)}%`;

        items.push({
          element: el,
          tone: isSandbox ? 'sandbox' : 'ready',
          badgeText: `${kindLabel} · ${suffix}`,
          titleText: tr(
            lang,
            `${kindLabel} (${result.reason}) — Nhấn để gán lại trường`,
            `${kindLabel} — Click to re-bind field type`,
          ),
          isShadowDom,
        });
      }
    }

    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const frag = document.createDocumentFragment();

    for (const item of items) {
      const rect = item.element.getBoundingClientRect();
      if (
        rect.width < 20 ||
        rect.height < 16 ||
        rect.bottom < 0 ||
        rect.top > vh ||
        rect.right < 0 ||
        rect.left > vw
      ) {
        continue;
      }

      const box = document.createElement('div');
      box.className = 'afb-xray-box';
      box.dataset.tone = item.tone;
      box.style.left = `${Math.round(rect.left)}px`;
      box.style.top = `${Math.round(rect.top)}px`;
      box.style.width = `${Math.round(rect.width)}px`;
      box.style.height = `${Math.round(rect.height)}px`;

      const tagBtn = document.createElement('button');
      tagBtn.type = 'button';
      tagBtn.className = 'afb-xray-tag';
      tagBtn.dataset.tone = item.tone;
      tagBtn.title = item.titleText;
      tagBtn.textContent = item.badgeText;
      tagBtn.style.left = `${Math.max(4, Math.min(vw - 180, Math.round(rect.left)))}px`;
      tagBtn.style.top = `${Math.max(4, Math.round(rect.top) - 22)}px`;
      tagBtn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
      });
      tagBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.openBindMenuFor(item.element, tagBtn.getBoundingClientRect());
      });

      frag.append(box, tagBtn);
    }

    this.itemsHost.replaceChildren(frag);
    this.renderBanner(readyCount, blockedCount, items.length);
    return items.length;
  }

  private renderBanner(readyCount: number, blockedCount: number, totalCount: number): void {
    const lang: UILanguage = this.scanCtx?.lang ?? 'vi';
    const icon = document.createElement('span');
    icon.className = 'afb-xray-banner-icon';
    icon.innerHTML = ICONS.scan;

    const text = document.createElement('span');
    text.className = 'afb-xray-banner-text';
    text.textContent =
      totalCount === 0
        ? tr(
            lang,
            'X-Ray: Chưa thấy ô nhập liệu nào hiển thị trên trang này',
            'X-Ray: No visible form inputs found on this page',
          )
        : tr(
            lang,
            `X-Ray: ${readyCount} ô điền · ${blockedCount} ô chặn bảo mật — Nhấn vào nhãn ô để gán lại · Esc để tắt`,
            `X-Ray: ${readyCount} fillable · ${blockedCount} blocked — Click any badge to re-bind · Esc to close`,
          );

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'afb-xray-close-btn';
    closeBtn.textContent = tr(lang, 'Đóng X-Ray', 'Close X-Ray');
    closeBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
    });
    closeBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.close();
    });

    this.bannerEl.replaceChildren(icon, text, closeBtn);
  }

  private openBindMenuFor(target: FillableElement, anchorRect: DOMRect): void {
    if (!this.scanCtx) return;
    if (this.openBindTarget === target && !this.bindMenuEl.hidden) {
      this.bindMenuEl.hidden = true;
      this.openBindTarget = null;
      return;
    }

    const lang: UILanguage = this.scanCtx.lang ?? 'vi';
    this.openBindTarget = target;
    const frag = document.createDocumentFragment();

    const heading = document.createElement('div');
    heading.className = 'afb-xray-bind-head';
    heading.textContent = tr(lang, 'Gán nhanh loại trường cho ô này', 'Bind field type for this input');
    frag.appendChild(heading);

    const grid = document.createElement('div');
    grid.className = 'afb-xray-bind-grid';

    for (const kind of XRAY_BINDABLE_KINDS) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'afb-xray-bind-chip';
      chip.textContent = getFieldLabel(kind, lang);
      chip.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
      });
      chip.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.bindMenuEl.hidden = true;
        this.openBindTarget = null;
        this.scanCtx?.onBindField(target, kind);
      });
      grid.appendChild(chip);
    }

    const clearChip = document.createElement('button');
    clearChip.type = 'button';
    clearChip.className = 'afb-xray-bind-chip afb-xray-bind-clear';
    clearChip.textContent = tr(lang, 'Gỡ gán tay', 'Clear binding');
    clearChip.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
    });
    clearChip.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.bindMenuEl.hidden = true;
      this.openBindTarget = null;
      this.scanCtx?.onBindField(target, 'clear');
    });
    grid.appendChild(clearChip);

    frag.appendChild(grid);
    this.bindMenuEl.replaceChildren(frag);
    this.bindMenuEl.hidden = false;

    const menuWidth = 280;
    const left = Math.max(8, Math.min(window.innerWidth - menuWidth - 8, Math.round(anchorRect.left)));
    const top = Math.max(58, Math.min(window.innerHeight - 240, Math.round(anchorRect.bottom + 6)));
    this.bindMenuEl.style.left = `${left}px`;
    this.bindMenuEl.style.top = `${top}px`;
  }
}
