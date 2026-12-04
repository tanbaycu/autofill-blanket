import { readElementValue } from '../detector/fieldClassifier.js';
import {
  applyFillAssignments,
  applyGenderRadioInContainer,
  buildPaymentCardAssignments,
  buildProfileAssignments,
  buildSampleAssignments,
  buildStrongPasswordAssignments,
  filterEmptyFieldAssignments,
  isPaymentFieldKind,
  restoreFillSnapshot,
} from '../filler/domFiller.js';
import { formatPhoneForElement } from '../filler/valueFormatter.js';
import {
  buildDomainEmailAlias,
  generateStrongPassword,
  getOrCreateStickySamplePersona,
  removeVietnameseDiacritics,
} from '../shared/generator.js';
import { buildPresetSandboxCard, buildScenarioSandboxCard } from '../shared/paymentGenerator.js';
import { tr } from '../shared/i18n.js';
import { buildQuickSlashItems, type SlashTriggerMatch } from '../shared/macroEngine.js';
import { isDomainMatchedForProfile } from '../shared/storage.js';
import type {
  DetectedField,
  DetectedForm,
  ExtensionState,
  FillAssignment,
  FillSnapshotItem,
  FillableElement,
  SamplePersona,
} from '../shared/types.js';
import { getAvatarTone, getVietnameseInitial } from '../shared/uiControls.js';
import { ICONS } from './icons.js';
import { computePopoverCoordinates, computeTriggerCoordinates } from './positioner.js';
import { PreviewOverlay } from './previewOverlay.js';
import { SHADOW_STYLES } from './styles.js';
import { XrayOverlay, type XrayScanContext } from './xrayOverlay.js';

interface SuggestionOption {
  id: string;
  section: 'profile' | 'sample';
  avatarSeed?: string;
  avatarName?: string;
  avatarFallback?: string;
  iconSvg?: string;
  primaryText: string;
  primaryMono?: boolean;
  secondaryLabel: string;
  secondaryMeta?: string;
  secondaryEmail?: string;
  fullAssignments: FillAssignment[];
  singleAssignments: FillAssignment[];
  canRefreshSample?: boolean;
  copyPasswordValue?: string;
  genderValue?: string;
}

export interface FillCommitMeta {
  mode: 'profile' | 'sample';
  profileId?: string;
  elements: FillableElement[];
}

export interface PopoverCallbacks {
  onOpenOptions: (tab?: string) => void;
  onDisableDomain: () => void;
  onCaptureForm?: (container: HTMLElement) => void;
  onClearForm?: (form: DetectedForm) => void;
  onTriggerAIFill?: (container: HTMLElement) => void;
  onFillCommitted?: (count: number, sourceLabel: string, meta?: FillCommitMeta) => void;
}

/**
 * Quản lý giao diện nổi trong Shadow DOM theo chuẩn overlay.md + Google Autofill:
 * - Avatar 6 sắc pastel cố định theo id hồ sơ để phân biệt tức thì.
 * - Cắt email giữ nguyên phần @domain.
 * - Phím tắt mảnh không bọc khung viền thừa, toast trượt vào/ra mượt có Hoàn tác + nút Đóng.
 */
export class AutofillPopoverUI {
  private readonly host: HTMLDivElement;
  private readonly shadow: ShadowRoot;
  private readonly layer: HTMLDivElement;
  private readonly triggerBtn: HTMLButtonElement;
  private readonly popoverEl: HTMLDivElement;
  private readonly listEl: HTMLDivElement;
  private readonly footerEl: HTMLDivElement;
  private readonly toastEl: HTMLDivElement;
  private readonly preview: PreviewOverlay;
  private readonly xray: XrayOverlay;

  private readonly callbacks: PopoverCallbacks;
  private currentState: ExtensionState | null = null;
  private currentForm: DetectedForm | null = null;
  private currentSample: SamplePersona | null = null;
  private generatedPasswordCache = '';
  private options: SuggestionOption[] = [];
  private activeIndex = 0;
  private isPopoverOpen = false;
  private closeTimer: number | null = null;
  private toastTimer: number | null = null;
  private lastSnapshot: FillSnapshotItem[] = [];

  constructor(callbacks: PopoverCallbacks) {
    this.callbacks = callbacks;

    this.host = document.createElement('div');
    this.host.id = 'afb-extension-root';
    this.host.style.cssText =
      'position: fixed !important; inset: 0 !important; pointer-events: none !important; z-index: 2147483647 !important;';

    this.shadow = this.host.attachShadow({ mode: 'open' });

    const styleEl = document.createElement('style');
    styleEl.textContent = SHADOW_STYLES;
    this.shadow.appendChild(styleEl);

    this.layer = document.createElement('div');
    this.layer.className = 'afb-layer';
    this.layer.dataset.theme = 'light';
    this.shadow.appendChild(this.layer);

    this.preview = new PreviewOverlay(this.layer);
    this.xray = new XrayOverlay(this.layer);

    this.triggerBtn = document.createElement('button');
    this.triggerBtn.type = 'button';
    this.triggerBtn.className = 'afb-trigger';
    this.triggerBtn.title = 'Mở gợi ý điền Auto-Fill Blanket';
    this.triggerBtn.setAttribute('aria-label', 'Mở gợi ý điền biểu mẫu');
    this.triggerBtn.innerHTML = ICONS.brandMark;
    this.triggerBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (this.isPopoverOpen) {
        this.closePopover();
      } else if (this.currentForm && this.currentState) {
        this.openPopover(this.currentForm, this.currentState, false);
      }
    });
    this.layer.appendChild(this.triggerBtn);

    this.popoverEl = document.createElement('div');
    this.popoverEl.className = 'afb-popover';
    this.popoverEl.setAttribute('role', 'listbox');
    this.popoverEl.setAttribute('aria-label', 'Gợi ý điền biểu mẫu');
    this.popoverEl.hidden = true;

    // Chặn pointerdown làm mất focus ô nhập trước khi thực thi click trên dòng gợi ý
    this.popoverEl.addEventListener('pointerdown', (e) => {
      e.preventDefault();
    });

    this.listEl = document.createElement('div');
    this.listEl.className = 'afb-list';
    this.popoverEl.appendChild(this.listEl);

    this.footerEl = document.createElement('div');
    this.footerEl.className = 'afb-footer';
    this.popoverEl.appendChild(this.footerEl);
    this.renderFooter();

    this.layer.appendChild(this.popoverEl);

    this.toastEl = document.createElement('div');
    this.toastEl.className = 'afb-toast';
    this.toastEl.setAttribute('role', 'status');
    this.toastEl.setAttribute('aria-live', 'polite');
    this.toastEl.hidden = true;
    this.layer.appendChild(this.toastEl);

    document.documentElement.appendChild(this.host);
  }

  public isOpen(): boolean {
    return this.isPopoverOpen;
  }

  public isXrayActive(): boolean {
    return this.xray.isActive();
  }

  public openXray(ctx: XrayScanContext): number {
    this.closePopover();
    return this.xray.open(ctx);
  }

  public closeXray(): void {
    this.xray.close();
  }

  public refreshXray(ctx?: XrayScanContext): number {
    return this.xray.refresh(ctx);
  }

  public setLayerVisible(visible: boolean): void {
    this.host.style.visibility = visible ? 'visible' : 'hidden';
  }

  public containsEventTarget(event: Event): boolean {
    const path = event.composedPath();
    return path.includes(this.host) || path.includes(this.popoverEl) || path.includes(this.triggerBtn);
  }

  public applyTheme(theme: ExtensionState['settings']['theme']): void {
    this.layer.dataset.theme = theme;
    if (this.isPopoverOpen) {
      this.renderRows();
    }
  }

  private isDarkSurface(): boolean {
    const theme = this.layer.dataset.theme;
    if (theme === 'dark') return true;
    if (theme === 'light') return false;
    return (
      document.documentElement.classList.contains('dark') ||
      window.matchMedia('(prefers-color-scheme: dark)').matches
    );
  }

  public attachToForm(form: DetectedForm, state: ExtensionState, autoOpen: boolean): void {
    this.currentForm = form;
    this.currentState = state;
    this.applyTheme(state.settings.theme);

    if (!this.currentSample) {
      this.currentSample = getOrCreateStickySamplePersona(window.location.hostname, state.sampleSettings, false);
    }
    if (!this.generatedPasswordCache) {
      this.generatedPasswordCache = generateStrongPassword(
        state.sampleSettings.passwordLength,
        state.sampleSettings.includeSymbols,
      );
    }

    this.updateTriggerPosition(state.settings.showInlineIcon);

    if (autoOpen) {
      this.openPopover(form, state, false);
    } else if (this.isPopoverOpen) {
      this.openPopover(form, state, true);
    }
  }

  public openPopover(form: DetectedForm, state: ExtensionState, filterByTypedValue: boolean): void {
    this.currentForm = form;
    this.currentState = state;
    this.applyTheme(state.settings.theme);

    if (!this.currentSample) {
      this.currentSample = getOrCreateStickySamplePersona(window.location.hostname, state.sampleSettings, false);
    }
    if (!this.generatedPasswordCache) {
      this.generatedPasswordCache = generateStrongPassword(
        state.sampleSettings.passwordLength,
        state.sampleSettings.includeSymbols,
      );
    }

    const rawVal = readElementValue(form.activeField.element);
    const filterText = filterByTypedValue ? rawVal.trim() : '';
    this.options = this.buildSuggestionOptions(form, state, filterText);

    if (this.options.length === 0) {
      this.closePopover();
      return;
    }

    if (this.closeTimer !== null) {
      window.clearTimeout(this.closeTimer);
      this.closeTimer = null;
    }

    this.activeIndex = 0;
    this.isPopoverOpen = true;
    this.triggerBtn.dataset.active = 'true';
    this.popoverEl.hidden = false;
    delete this.popoverEl.dataset.closing;
    delete this.popoverEl.dataset.nav;

    const isCrampedIframe = window !== window.top && window.innerHeight < 180;
    if (isCrampedIframe) {
      this.popoverEl.dataset.compact = 'true';
    } else {
      delete this.popoverEl.dataset.compact;
    }

    const filledNow = this.countNonEmptyFormFields(form);
    this.renderRows();
    this.renderFooter(filledNow >= 2, filledNow >= 1 && form.fields.length >= 2);
    this.reposition();

    requestAnimationFrame(() => {
      if (this.isPopoverOpen) {
        this.popoverEl.dataset.open = 'true';
        this.updateHoverPreview();
      }
    });
  }

  /**
   * Mở bảng chèn nhanh Slash Command Palette (`//` hoặc `Alt+K`) trên BẤT KỲ ô nhập liệu nào
   * (kể cả ô `unknown`, khung chat, quản trị nội bộ không theo chuẩn HTML).
   */
  public openSlashPalette(
    targetEl: FillableElement,
    state: ExtensionState,
    slashInfo: SlashTriggerMatch,
  ): void {
    const syntheticField: DetectedField = {
      element: targetEl,
      kind: 'custom',
      labelText: 'Chèn nhanh //',
      confidence: 1,
      reason: 'Slash Palette',
    };
    const syntheticForm: DetectedForm = {
      container: targetEl.parentElement ?? document.body,
      activeField: syntheticField,
      fields: [syntheticField],
    };

    this.currentForm = syntheticForm;
    this.currentState = state;
    this.applyTheme(state.settings.theme);

    const hostname = window.location.hostname;
    if (!this.currentSample) {
      this.currentSample = getOrCreateStickySamplePersona(hostname, state.sampleSettings, false);
    }

    const activeProfile =
      state.profiles.find((p) => isDomainMatchedForProfile(p, hostname)) ??
      state.profiles.find((p) => p.isDefault) ??
      state.profiles[0];

    const allSlashItems = buildQuickSlashItems(
      activeProfile,
      this.currentSample,
      state.sampleSettings,
      hostname,
      state.settings.uiLanguage,
    );

    const q = removeVietnameseDiacritics(slashInfo.query).toLowerCase().trim();
    const filtered = q
      ? allSlashItems.filter((item) => item.keywords.includes(q))
      : allSlashItems;

    this.options = filtered.slice(0, 10).map((item, idx) => {
      const nextVal = `${slashInfo.prefixBefore}${item.value}`;
      const assignment: FillAssignment = {
        field: syntheticField,
        value: nextVal,
        maskedPreview: item.maskedPreview,
      };
      return {
        id: item.id,
        section: idx < 6 ? 'profile' : 'sample',
        iconSvg: item.isPassword
          ? ICONS.shieldCheck
          : item.slashKey === 'visa' || item.slashKey === 'luhn'
            ? ICONS.creditCard
            : ICONS.tag,
        primaryText: item.maskedPreview,
        primaryMono: item.isMono,
        secondaryLabel: `//${item.slashKey} · ${item.label}`,
        fullAssignments: [assignment],
        singleAssignments: [assignment],
        copyPasswordValue: item.isPassword ? item.value : undefined,
      };
    });

    if (this.options.length === 0) {
      this.closePopover();
      return;
    }

    if (this.closeTimer !== null) {
      window.clearTimeout(this.closeTimer);
      this.closeTimer = null;
    }

    this.activeIndex = 0;
    this.isPopoverOpen = true;
    this.triggerBtn.dataset.active = 'true';
    this.popoverEl.hidden = false;
    delete this.popoverEl.dataset.closing;
    delete this.popoverEl.dataset.nav;
    delete this.popoverEl.dataset.compact;

    this.renderRows();
    this.renderFooter(false);
    this.reposition();

    requestAnimationFrame(() => {
      if (this.isPopoverOpen) {
        this.popoverEl.dataset.open = 'true';
        this.preview.clear();
      }
    });
  }

  public closePopover(): void {
    if (!this.isPopoverOpen) return;
    this.isPopoverOpen = false;
    this.triggerBtn.dataset.active = 'false';
    this.preview.clear();

    delete this.popoverEl.dataset.open;
    this.popoverEl.dataset.closing = 'true';

    if (this.closeTimer !== null) {
      window.clearTimeout(this.closeTimer);
    }
    this.closeTimer = window.setTimeout(() => {
      if (!this.isPopoverOpen) {
        this.popoverEl.hidden = true;
        delete this.popoverEl.dataset.closing;
      }
      this.closeTimer = null;
    }, 120);
  }

  public detach(): void {
    this.closePopover();
    this.triggerBtn.dataset.visible = 'false';
    this.currentForm = null;
  }

  public reposition(): void {
    if (this.xray.isActive()) {
      this.xray.reposition();
    }
    if (!this.currentForm || !this.currentState) return;
    this.updateTriggerPosition(this.currentState.settings.showInlineIcon);

    if (!this.isPopoverOpen || this.popoverEl.hidden) return;
    const coords = computePopoverCoordinates(this.currentForm.activeField.element, 0);
    // Gán chiều rộng trước khi đo chiều cao thực tế để tránh lệch tọa độ lật lên ở lần mở đầu (overlay.md)
    this.popoverEl.style.width = `${coords.width}px`;
    const measuredHeight = this.popoverEl.offsetHeight || 220;
    const exactCoords = computePopoverCoordinates(this.currentForm.activeField.element, measuredHeight);

    this.popoverEl.style.left = `${exactCoords.left}px`;
    this.popoverEl.style.top = `${exactCoords.top}px`;
    this.popoverEl.dataset.placement = exactCoords.placement;
    this.preview.reposition();
  }

  public handleKeyDown(event: KeyboardEvent): boolean {
    if (event.key === 'Escape' && this.xray.isActive()) {
      event.preventDefault();
      event.stopPropagation();
      this.xray.close();
      return true;
    }

    if (!this.isPopoverOpen || this.options.length === 0) {
      return false;
    }

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      this.popoverEl.dataset.nav = 'keyboard';
      this.activeIndex = (this.activeIndex + 1) % this.options.length;
      this.syncActiveRowState();
      return true;
    }

    if (event.key === 'ArrowUp') {
      event.preventDefault();
      this.popoverEl.dataset.nav = 'keyboard';
      this.activeIndex = (this.activeIndex - 1 + this.options.length) % this.options.length;
      this.syncActiveRowState();
      return true;
    }

    if (event.key === 'Enter') {
      event.preventDefault();
      const option = this.options[this.activeIndex];
      if (option) {
        const useSingle =
          event.shiftKey || this.currentState?.settings.fillModeDefault === 'field';
        const onlyEmpty = event.altKey;
        this.commitOption(option, useSingle, onlyEmpty);
      }
      return true;
    }

    // Alt+1 .. Alt+9 chọn nhanh dòng gợi ý tương ứng không cần di chuyển chuột
    if (event.altKey && !event.ctrlKey && !event.metaKey && /^[1-9]$/.test(event.key)) {
      const idx = Number(event.key) - 1;
      const option = this.options[idx];
      if (option) {
        event.preventDefault();
        const useSingle = this.currentState?.settings.fillModeDefault === 'field';
        this.commitOption(option, useSingle, false);
        return true;
      }
    }

    // Ctrl+C / Cmd+C khi không bôi đen chữ: chép nhanh giá trị dòng đang highlight
    if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 'c') {
      const activeEl = this.currentForm?.activeField.element;
      const hasTextSelection =
        activeEl instanceof HTMLInputElement || activeEl instanceof HTMLTextAreaElement
          ? (activeEl.selectionStart ?? 0) !== (activeEl.selectionEnd ?? 0)
          : (window.getSelection()?.toString().length ?? 0) > 0;
      const option = this.options[this.activeIndex];
      const copyVal =
        option?.singleAssignments[0]?.value ?? option?.fullAssignments[0]?.value ?? '';
      if (!hasTextSelection && copyVal && navigator.clipboard?.writeText) {
        event.preventDefault();
        navigator.clipboard.writeText(copyVal).catch(() => {});
        const lang = this.currentState?.settings.uiLanguage;
        this.showToast(
          tr(
            lang,
            `Đã sao chép "${option.secondaryLabel}" vào bộ nhớ tạm`,
            `Copied "${option.secondaryLabel}" to clipboard`,
          ),
        );
        return true;
      }
    }

    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.closePopover();
      return true;
    }

    return false;
  }

  /**
   * Hiển thị Toast kèm nút hành động 1 chạm (dùng cho gợi ý Lưu/Cập nhật hồ sơ sau khi gửi biểu mẫu).
   */
  public showActionToast(
    message: string,
    actionLabel: string,
    onAction: () => void,
    durationMs = 6800,
  ): void {
    this.lastSnapshot = [];
    this.toastEl.replaceChildren();

    const label = document.createElement('span');
    label.textContent = message;
    this.toastEl.appendChild(label);

    const actions = document.createElement('div');
    actions.className = 'afb-toast-actions';

    const actionBtn = document.createElement('button');
    actionBtn.type = 'button';
    actionBtn.className = 'afb-toast-undo';
    actionBtn.textContent = actionLabel;
    actionBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.hideToast();
      onAction();
    });
    actions.appendChild(actionBtn);

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'afb-toast-close';
    closeBtn.setAttribute('aria-label', 'Đóng thông báo');
    closeBtn.innerHTML = ICONS.close;
    closeBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.hideToast();
    });
    actions.appendChild(closeBtn);

    this.toastEl.appendChild(actions);
    this.toastEl.hidden = false;

    requestAnimationFrame(() => {
      this.toastEl.dataset.visible = 'true';
    });

    if (this.toastTimer !== null) {
      window.clearTimeout(this.toastTimer);
    }
    this.toastTimer = window.setTimeout(() => this.hideToast(), durationMs);
  }

  public showToast(message: string, snapshot?: FillSnapshotItem[]): void {
    this.lastSnapshot = snapshot && snapshot.length > 0 ? [...snapshot] : [];
    this.toastEl.replaceChildren();

    const label = document.createElement('span');
    label.textContent = message;
    this.toastEl.appendChild(label);

    const actions = document.createElement('div');
    actions.className = 'afb-toast-actions';

    if (this.lastSnapshot.length > 0) {
      const undoBtn = document.createElement('button');
      undoBtn.type = 'button';
      undoBtn.className = 'afb-toast-undo';
      undoBtn.textContent = tr(this.currentState?.settings.uiLanguage, 'Hoàn tác', 'Undo');
      undoBtn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        restoreFillSnapshot(this.lastSnapshot);
        this.lastSnapshot = [];
        this.hideToast();
      });
      actions.appendChild(undoBtn);
    }

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'afb-toast-close';
    closeBtn.setAttribute('aria-label', 'Đóng thông báo');
    closeBtn.innerHTML = ICONS.close;
    closeBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.hideToast();
    });
    actions.appendChild(closeBtn);

    this.toastEl.appendChild(actions);
    this.toastEl.hidden = false;

    requestAnimationFrame(() => {
      this.toastEl.dataset.visible = 'true';
    });

    if (this.toastTimer !== null) {
      window.clearTimeout(this.toastTimer);
    }
    this.toastTimer = window.setTimeout(() => this.hideToast(), 4500);
  }

  private hideToast(): void {
    delete this.toastEl.dataset.visible;
    window.setTimeout(() => {
      if (!this.toastEl.dataset.visible) {
        this.toastEl.hidden = true;
      }
    }, 210);
  }

  private updateTriggerPosition(enabled: boolean): void {
    if (!enabled || !this.currentForm) {
      this.triggerBtn.dataset.visible = 'false';
      return;
    }
    const coords = computeTriggerCoordinates(this.currentForm.activeField.element);
    if (!coords.visible) {
      this.triggerBtn.dataset.visible = 'false';
      return;
    }
    this.triggerBtn.style.left = `${coords.left}px`;
    this.triggerBtn.style.top = `${coords.top}px`;
    this.triggerBtn.dataset.visible = 'true';
  }

  private countNonEmptyFormFields(form: DetectedForm): number {
    let count = 0;
    for (const f of form.fields) {
      if (readElementValue(f.element).trim().length > 0) count += 1;
    }
    return count;
  }

  private buildSuggestionOptions(
    form: DetectedForm,
    state: ExtensionState,
    filterText: string,
  ): SuggestionOption[] {
    const activeKind = form.activeField.kind;
    const hostname = window.location.hostname;
    const normalizedFilter = removeVietnameseDiacritics(filterText).toLowerCase();
    const results: SuggestionOption[] = [];

    // Ưu tiên hồ sơ khớp tên miền trang web hiện tại (preferredDomains), kế tiếp đến hồ sơ mặc định
    const sortedProfiles = [...state.profiles].sort((a, b) => {
      const aMatch = Number(isDomainMatchedForProfile(a, hostname));
      const bMatch = Number(isDomainMatchedForProfile(b, hostname));
      if (aMatch !== bMatch) return bMatch - aMatch;
      return Number(b.isDefault) - Number(a.isDefault);
    });

    const sample =
      this.currentSample ??
      getOrCreateStickySamplePersona(hostname, state.sampleSettings, false);
    this.currentSample = sample;

    // Khi ô đang focus thuộc nhóm thanh toán thẻ và bật Sandbox: hiển thị RIÊNG bộ thẻ kiểm thử FakeXYZ / Luhn
    // (đặt trước vòng lặp hồ sơ cá nhân để không bao giờ gợi ý nhầm hồ sơ cá nhân vào ô thẻ)
    if (isPaymentFieldKind(activeKind) && state.sampleSettings.enablePaymentSandbox) {
      const topProfile = sortedProfiles[0];
      const holderName =
        state.sampleSettings.locale === 'vi'
          ? topProfile?.fields.fullName || sample.fields.fullName
          : sample.fields.fullName;

      const presets = [
        buildPresetSandboxCard('visa', holderName),
        buildPresetSandboxCard('mastercard', holderName),
        buildPresetSandboxCard('amex', holderName),
      ];

      for (const presetCard of presets) {
        const fullPay = buildPaymentCardAssignments(form, presetCard, sample, 'form');
        const singlePay = buildPaymentCardAssignments(form, presetCard, sample, 'field');
        if (singlePay.length === 0 && fullPay.length === 0) continue;
        const primaryItem = singlePay[0] ?? fullPay[0];
        results.push({
          id: `payment:preset:${presetCard.brand}`,
          section: 'profile',
          iconSvg: ICONS.creditCard,
          primaryText: primaryItem.maskedPreview,
          primaryMono: activeKind !== 'cardHolder',
          secondaryLabel: `${presetCard.label} · ${presetCard.expiryFormatted} · CVV ${presetCard.cvc}`,
          secondaryMeta: fullPay.length > 1 ? `Điền ${fullPay.length} ô` : undefined,
          fullAssignments: fullPay,
          singleAssignments: singlePay.length > 0 ? singlePay : fullPay,
        });
      }

      const luhnCard = sample.paymentCard;
      const fullLuhn = buildPaymentCardAssignments(form, luhnCard, sample, 'form');
      const singleLuhn = buildPaymentCardAssignments(form, luhnCard, sample, 'field');
      if (fullLuhn.length > 0) {
        const primaryLuhn = singleLuhn[0] ?? fullLuhn[0];
        results.push({
          id: 'sample:payment-luhn',
          section: 'sample',
          iconSvg: ICONS.shuffle,
          primaryText: primaryLuhn.maskedPreview,
          primaryMono: activeKind !== 'cardHolder',
          secondaryLabel: `FakeXYZ ${luhnCard.label} + ZIP ${sample.fields.postalCode}`,
          secondaryMeta: fullLuhn.length > 1 ? `Điền ${fullLuhn.length} ô` : undefined,
          fullAssignments: fullLuhn,
          singleAssignments: singleLuhn.length > 0 ? singleLuhn : fullLuhn,
          canRefreshSample: true,
        });
      }

      // Bộ thẻ kịch bản lỗi & 3D Secure chuẩn cổng thanh toán Sandbox (Stripe / Adyen / Braintree)
      const edgeScenarios: Array<{
        card: ReturnType<typeof buildScenarioSandboxCard>;
        icon: string;
      }> = [
        { card: buildScenarioSandboxCard('declined', holderName), icon: ICONS.shieldAlert },
        { card: buildScenarioSandboxCard('auth3ds', holderName), icon: ICONS.shieldCheck },
      ];

      for (const item of edgeScenarios) {
        const fullEdge = buildPaymentCardAssignments(form, item.card, sample, 'form');
        const singleEdge = buildPaymentCardAssignments(form, item.card, sample, 'field');
        if (fullEdge.length === 0 && singleEdge.length === 0) continue;
        const primaryEdge = singleEdge[0] ?? fullEdge[0];
        results.push({
          id: `payment:scenario:${item.card.scenarioId}`,
          section: 'sample',
          iconSvg: item.icon,
          primaryText: primaryEdge.maskedPreview,
          primaryMono: activeKind !== 'cardHolder',
          secondaryLabel: `${item.card.label} · CVV ${item.card.cvc}`,
          secondaryMeta: fullEdge.length > 1 ? `Điền ${fullEdge.length} ô` : undefined,
          fullAssignments: fullEdge,
          singleAssignments: singleEdge.length > 0 ? singleEdge : fullEdge,
        });
      }

      return results;
    }

    const isPwdKind =
      activeKind === 'password' || activeKind === 'confirmPassword' || activeKind === 'currentPassword';

    const exactProfileValueMatch =
      normalizedFilter.length > 0 &&
      sortedProfiles.some((profile) => {
        const single = buildProfileAssignments(form, profile, 'field')[0];
        return (
          single &&
          removeVietnameseDiacritics(single.value).toLowerCase() === normalizedFilter
        );
      });

    for (const profile of sortedProfiles) {
      const fullAssignments = buildProfileAssignments(form, profile, 'form');
      const singleAssignments = buildProfileAssignments(form, profile, 'field');
      if (singleAssignments.length === 0 && fullAssignments.length === 0) continue;

      const primaryAssignment = singleAssignments[0] ?? fullAssignments[0];
      const rawValue = primaryAssignment.value;

      if (normalizedFilter && !exactProfileValueMatch && !isPwdKind) {
        const matchHaystack = removeVietnameseDiacritics(`${rawValue} ${profile.name}`).toLowerCase();
        if (!matchHaystack.includes(normalizedFilter)) {
          continue;
        }
      }

      const filledCount = fullAssignments.length;
      const domainMatched = isDomainMatchedForProfile(profile, hostname);
      const countMeta = filledCount > 1 ? `Điền ${filledCount} ô` : undefined;
      const metaLabel = domainMatched
        ? countMeta
          ? `Theo trang · ${countMeta}`
          : 'Ưu tiên trang này'
        : countMeta;

      results.push({
        id: `profile:${profile.id}`,
        section: 'profile',
        avatarSeed: profile.id,
        avatarName: profile.fields.fullName || profile.name,
        avatarFallback: profile.fields.email || profile.name,
        primaryText: primaryAssignment.maskedPreview,
        primaryMono: isPwdKind,
        secondaryLabel: profile.name,
        secondaryMeta: metaLabel,
        secondaryEmail: !metaLabel && activeKind !== 'email' ? profile.fields.email : undefined,
        fullAssignments,
        singleAssignments: singleAssignments.length > 0 ? singleAssignments : fullAssignments,
        genderValue: profile.fields.gender,
      });
    }

    const aliasEmail = buildDomainEmailAlias(
      state.sampleSettings.baseEmailForAlias,
      hostname,
    );
    if ((activeKind === 'email' || activeKind === 'loginIdentifier') && aliasEmail) {
      const aliasSingle: FillAssignment[] = [
        {
          field: form.activeField,
          value: aliasEmail,
          maskedPreview: aliasEmail,
        },
      ];
      results.push({
        id: 'sample:alias-email',
        section: 'sample',
        iconSvg: ICONS.atSign,
        primaryText: aliasEmail,
        secondaryLabel: 'Email alias theo trang này',
        fullAssignments: aliasSingle,
        singleAssignments: aliasSingle,
      });
    }

    if (activeKind === 'password' || activeKind === 'confirmPassword') {
      const strongPwd =
        this.generatedPasswordCache ||
        generateStrongPassword(
          state.sampleSettings.passwordLength,
          state.sampleSettings.includeSymbols,
        );
      this.generatedPasswordCache = strongPwd;
      const topProfile = sortedProfiles[0];
      const pwdAssignments = buildStrongPasswordAssignments(
        form,
        strongPwd,
        topProfile?.fields.password,
      );
      const syncedNewCount = pwdAssignments.filter(
        (a) => a.field.kind === 'password' || a.field.kind === 'confirmPassword',
      ).length;
      const hasCurrentAuto = pwdAssignments.some((a) => a.field.kind === 'currentPassword');
      const pwdMeta = hasCurrentAuto
        ? 'Giữ MK cũ · Khớp MK mới'
        : syncedNewCount > 1
          ? `Khớp ${syncedNewCount} ô`
          : undefined;

      results.push({
        id: 'sample:strong-password',
        section: 'sample',
        iconSvg: ICONS.shieldCheck,
        primaryText: strongPwd,
        primaryMono: true,
        secondaryLabel: 'Đề xuất mật khẩu mạnh',
        secondaryMeta: pwdMeta,
        fullAssignments: pwdAssignments,
        singleAssignments: [
          {
            field: form.activeField,
            value: strongPwd,
            maskedPreview: '•'.repeat(Math.min(12, strongPwd.length)),
          },
        ],
        canRefreshSample: true,
        copyPasswordValue: strongPwd,
      });
    }

    if (activeKind === 'phone') {
      const formattedSamplePhone = formatPhoneForElement(sample.fields.phone, form.activeField.element);
      const phoneSingle: FillAssignment[] = [
        {
          field: form.activeField,
          value: formattedSamplePhone,
          maskedPreview: formattedSamplePhone,
        },
      ];
      results.push({
        id: 'sample:phone',
        section: 'sample',
        iconSvg: ICONS.phone,
        primaryText: formattedSamplePhone,
        primaryMono: true,
        secondaryLabel: 'Số điện thoại mẫu hợp lệ',
        fullAssignments: phoneSingle,
        singleAssignments: phoneSingle,
        canRefreshSample: true,
      });
    }

    if (activeKind === 'taxId' || activeKind === 'identityId') {
      const val = activeKind === 'taxId' ? sample.fields.taxId : sample.fields.identityId;
      const idSingle: FillAssignment[] = [
        {
          field: form.activeField,
          value: val,
          maskedPreview: val,
        },
      ];
      results.push({
        id: `sample:${activeKind}`,
        section: 'sample',
        iconSvg: ICONS.idCard,
        primaryText: val,
        primaryMono: true,
        secondaryLabel: activeKind === 'taxId' ? 'Mã số thuế mẫu kiểm thử' : 'Số CCCD mẫu kiểm thử',
        fullAssignments: idSingle,
        singleAssignments: idSingle,
        canRefreshSample: true,
      });
    }

    const sampleFull = buildSampleAssignments(form, sample, 'form', false);
    const sampleSingle = buildSampleAssignments(form, sample, 'field', false);
    if (sampleFull.length > 0 && (!normalizedFilter || exactProfileValueMatch || results.length === 0)) {
      const primaryItem = sampleSingle[0] ?? sampleFull[0];
      results.push({
        id: 'sample:persona',
        section: 'sample',
        iconSvg: ICONS.shuffle,
        primaryText: primaryItem.maskedPreview,
        primaryMono: isPwdKind,
        secondaryLabel: 'Dữ liệu mẫu ngẫu nhiên',
        secondaryMeta: sampleFull.length > 1 ? `Điền ${sampleFull.length} ô` : undefined,
        fullAssignments: sampleFull,
        singleAssignments: sampleSingle.length > 0 ? sampleSingle : sampleFull,
        canRefreshSample: true,
        copyPasswordValue: sampleFull.find((a) => a.field.kind === 'password')?.value,
        genderValue: sample.fields.gender,
      });
    }

    // Khi bật AI Vision & không ở trong iframe thanh toán hẹp: hiển thị dòng điền bằng AI hiểu ngữ cảnh + ảnh chụp giao diện
    if (state.aiSettings.enabled && !(window !== window.top && window.innerHeight < 180)) {
      const aiModel = state.aiSettings.model.trim() || 'AI';
      results.push({
        id: 'ai:vision-fill',
        section: 'sample',
        iconSvg: ICONS.sparkles,
        primaryText: 'Điền thông minh bằng AI Vision',
        secondaryLabel: state.aiSettings.captureScreenshot
          ? `Đọc ảnh giao diện & ngữ cảnh · ${aiModel}`
          : `Đọc ngữ cảnh biểu mẫu · ${aiModel}`,
        secondaryMeta: 'Đa trường',
        fullAssignments: [],
        singleAssignments: [],
      });
    }

    return results;
  }

  private renderRows(): void {
    const profileOptions = this.options.filter((o) => o.section === 'profile');
    const sampleOptions = this.options.filter((o) => o.section === 'sample');
    const isDark = this.isDarkSurface();

    const fragment = document.createDocumentFragment();
    let globalIdx = 0;

    const appendGroup = (items: SuggestionOption[]) => {
      if (items.length === 0) return;
      const group = document.createElement('div');
      group.className = 'afb-group';

      for (const opt of items) {
        const idx = globalIdx;
        globalIdx += 1;

        const row = document.createElement('div');
        row.className = 'afb-row';
        row.setAttribute('role', 'option');
        row.dataset.index = String(idx);
        row.dataset.active = String(idx === this.activeIndex);
        row.setAttribute('aria-selected', String(idx === this.activeIndex));

        if (opt.avatarSeed) {
          const av = document.createElement('div');
          av.className = 'afb-row-avatar';
          av.setAttribute('aria-hidden', 'true');
          const tone = getAvatarTone(opt.avatarSeed);
          av.style.background = isDark ? tone.darkBg : tone.lightBg;
          av.style.color = isDark ? tone.darkText : tone.lightText;
          av.style.boxShadow = `0 0 0 1px ${isDark ? tone.darkRing : tone.lightRing}`;
          av.textContent = getVietnameseInitial(opt.avatarName ?? '', opt.avatarFallback ?? '');
          row.appendChild(av);
        } else {
          const iconWrap = document.createElement('div');
          iconWrap.className = 'afb-row-icon';
          iconWrap.innerHTML = opt.iconSvg ?? ICONS.shuffle;
          row.appendChild(iconWrap);
        }

        const content = document.createElement('div');
        content.className = 'afb-row-content';

        const primary = document.createElement('div');
        primary.className = 'afb-row-primary';
        if (opt.primaryMono) primary.dataset.mono = 'true';
        primary.textContent = opt.primaryText;

        const secondary = document.createElement('div');
        secondary.className = 'afb-row-secondary';

        const labelSpan = document.createElement('span');
        labelSpan.className = 'afb-sec-trunc';
        labelSpan.textContent = opt.secondaryLabel;
        secondary.appendChild(labelSpan);

        if (opt.secondaryMeta) {
          const dot = document.createElement('span');
          dot.className = 'afb-sec-keep';
          dot.textContent = `· ${opt.secondaryMeta}`;
          secondary.appendChild(dot);
        } else if (opt.secondaryEmail) {
          const atIdx = opt.secondaryEmail.indexOf('@');
          const dot = document.createElement('span');
          dot.className = 'afb-sec-keep';
          dot.textContent = '·';
          secondary.appendChild(dot);
          if (atIdx > 0) {
            const loc = document.createElement('span');
            loc.className = 'afb-sec-trunc';
            loc.textContent = opt.secondaryEmail.slice(0, atIdx);
            const dom = document.createElement('span');
            dom.className = 'afb-sec-keep';
            dom.textContent = opt.secondaryEmail.slice(atIdx);
            secondary.append(loc, dom);
          } else {
            const em = document.createElement('span');
            em.className = 'afb-sec-trunc';
            em.textContent = opt.secondaryEmail;
            secondary.appendChild(em);
          }
        }

        content.append(primary, secondary);

        const actions = document.createElement('div');
        actions.className = 'afb-row-actions';

        if (opt.canRefreshSample) {
          const rerollBtn = document.createElement('button');
          rerollBtn.type = 'button';
          rerollBtn.className = 'afb-mini-btn';
          rerollBtn.dataset.iconOnly = 'true';
          rerollBtn.title = 'Tạo dữ liệu mẫu khác';
          rerollBtn.setAttribute('aria-label', 'Tạo dữ liệu mẫu khác');
          rerollBtn.innerHTML = ICONS.refresh;
          rerollBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            this.rerollSample(opt.id);
          });
          actions.appendChild(rerollBtn);
        }

        if (opt.fullAssignments.length > 1) {
          const lang = this.currentState?.settings.uiLanguage;
          const emptyCount = filterEmptyFieldAssignments(opt.fullAssignments).length;
          const hasPartial = emptyCount > 0 && emptyCount < opt.fullAssignments.length;
          if (hasPartial) {
            const emptyOnlyBtn = document.createElement('button');
            emptyOnlyBtn.type = 'button';
            emptyOnlyBtn.className = 'afb-mini-btn';
            emptyOnlyBtn.title = tr(
              lang,
              `Chỉ điền ${emptyCount} ô đang trống (Alt+Enter)`,
              `Fill only ${emptyCount} empty fields (Alt+Enter)`,
            );
            emptyOnlyBtn.textContent = tr(lang, 'Trống', 'Empty');
            emptyOnlyBtn.addEventListener('click', (e) => {
              e.stopPropagation();
              this.commitOption(opt, false, true);
            });
            actions.appendChild(emptyOnlyBtn);
          }

          const singleBtn = document.createElement('button');
          singleBtn.type = 'button';
          singleBtn.className = 'afb-mini-btn';
          singleBtn.title = tr(
            lang,
            'Chỉ điền ô đang chọn (Shift+Enter)',
            'Fill active field only (Shift+Enter)',
          );
          singleBtn.textContent = tr(lang, '1 ô', '1 field');
          singleBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            this.commitOption(opt, true, false);
          });
          actions.appendChild(singleBtn);
        }

        const shortcut = document.createElement('span');
        shortcut.className = 'afb-shortcut';
        shortcut.textContent = idx === this.activeIndex ? '↵' : '';
        actions.appendChild(shortcut);

        row.append(content, actions);

        row.addEventListener('mouseenter', () => {
          delete this.popoverEl.dataset.nav;
          if (this.activeIndex !== idx) {
            this.activeIndex = idx;
            this.syncActiveRowState();
          }
        });

        row.addEventListener('click', () => {
          const defaultSingle = this.currentState?.settings.fillModeDefault === 'field';
          this.commitOption(opt, defaultSingle);
        });

        group.appendChild(row);
      }

      fragment.appendChild(group);
    };

    appendGroup(profileOptions);
    if (profileOptions.length > 0 && sampleOptions.length > 0) {
      const divider = document.createElement('div');
      divider.className = 'afb-divider';
      divider.setAttribute('role', 'separator');
      fragment.appendChild(divider);
    }
    appendGroup(sampleOptions);

    this.listEl.replaceChildren(fragment);
  }

  private renderFooter(canCapture = false, canClear = false): void {
    const lang = this.currentState?.settings.uiLanguage;
    const leftBox = document.createElement('div');
    leftBox.style.cssText = 'display: flex; align-items: center; gap: 2px; min-width: 0;';

    const manageBtn = document.createElement('button');
    manageBtn.type = 'button';
    manageBtn.className = 'afb-footer-btn';
    manageBtn.innerHTML = `${ICONS.settings}<span>${tr(lang, 'Quản lý', 'Manage')}</span>`;
    manageBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.closePopover();
      this.callbacks.onOpenOptions();
    });
    leftBox.appendChild(manageBtn);

    if (canCapture && this.callbacks.onCaptureForm && this.currentForm) {
      const containerRef = this.currentForm.container;
      const captureBtn = document.createElement('button');
      captureBtn.type = 'button';
      captureBtn.className = 'afb-footer-btn';
      captureBtn.title = tr(
        lang,
        'Lưu các ô đã nhập trong biểu mẫu này thành hồ sơ mới',
        'Save typed values from this form as a new profile',
      );
      captureBtn.innerHTML = `${ICONS.bookmarkPlus}<span>${tr(lang, 'Lưu hồ sơ', 'Save')}</span>`;
      captureBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.closePopover();
        this.callbacks.onCaptureForm?.(containerRef);
      });
      leftBox.appendChild(captureBtn);
    }

    if (canClear && this.callbacks.onClearForm && this.currentForm) {
      const formRef = this.currentForm;
      const clearBtn = document.createElement('button');
      clearBtn.type = 'button';
      clearBtn.className = 'afb-footer-btn';
      clearBtn.title = tr(
        lang,
        'Xoá trắng các ô trong biểu mẫu này (hỗ trợ Hoàn tác)',
        'Clear all filled fields in this form (Undo supported)',
      );
      clearBtn.innerHTML = `${ICONS.eraser}<span>${tr(lang, 'Xoá trắng', 'Clear')}</span>`;
      clearBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.closePopover();
        this.callbacks.onClearForm?.(formRef);
      });
      leftBox.appendChild(clearBtn);
    }

    const rightBox = document.createElement('div');
    rightBox.className = 'afb-footer-right';

    const pauseBtn = document.createElement('button');
    pauseBtn.type = 'button';
    pauseBtn.className = 'afb-footer-btn';
    pauseBtn.dataset.iconOnly = 'true';
    pauseBtn.title = tr(lang, 'Tạm tắt gợi ý tự động trên trang này', 'Mute autofill on this site');
    pauseBtn.setAttribute(
      'aria-label',
      tr(lang, 'Tạm tắt gợi ý tự động trên trang này', 'Mute autofill on this site'),
    );
    pauseBtn.innerHTML = ICONS.eyeOff;
    pauseBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.closePopover();
      this.callbacks.onDisableDomain();
    });

    const escHint = document.createElement('span');
    escHint.className = 'afb-shortcut';
    escHint.textContent = 'Esc';

    rightBox.append(pauseBtn, escHint);
    this.footerEl.replaceChildren(leftBox, rightBox);
  }

  private syncActiveRowState(): void {
    const rows = this.listEl.querySelectorAll<HTMLDivElement>('.afb-row');
    rows.forEach((row) => {
      const idx = Number(row.dataset.index);
      const isActive = idx === this.activeIndex;
      row.dataset.active = String(isActive);
      row.setAttribute('aria-selected', String(isActive));
      const shortcut = row.querySelector<HTMLElement>('.afb-shortcut');
      if (shortcut) {
        shortcut.textContent = isActive ? '↵' : '';
      }
      if (isActive) {
        row.scrollIntoView({ block: 'nearest' });
      }
    });
    this.updateHoverPreview();
  }

  private updateHoverPreview(): void {
    if (!this.isPopoverOpen) {
      this.preview.clear();
      return;
    }
    const opt = this.options[this.activeIndex];
    if (!opt) {
      this.preview.clear();
      return;
    }
    const useSingle = this.currentState?.settings.fillModeDefault === 'field';
    this.preview.show(useSingle ? opt.singleAssignments : opt.fullAssignments);
  }

  private rerollSample(targetOptionId: string): void {
    if (!this.currentForm || !this.currentState) return;
    if (targetOptionId === 'sample:strong-password') {
      this.generatedPasswordCache = generateStrongPassword(
        this.currentState.sampleSettings.passwordLength,
        this.currentState.sampleSettings.includeSymbols,
      );
    } else {
      this.currentSample = getOrCreateStickySamplePersona(
        window.location.hostname,
        this.currentState.sampleSettings,
        true,
      );
    }

    const previousIndex = this.activeIndex;
    this.options = this.buildSuggestionOptions(this.currentForm, this.currentState, '');
    this.activeIndex = Math.min(previousIndex, Math.max(0, this.options.length - 1));
    this.renderRows();
    this.updateHoverPreview();
  }

  private commitOption(
    option: SuggestionOption,
    singleFieldOnly: boolean,
    onlyEmpty = false,
  ): void {
    if (option.id === 'ai:vision-fill') {
      const container = this.currentForm?.container;
      this.closePopover();
      if (container) {
        this.callbacks.onTriggerAIFill?.(container);
      }
      return;
    }

    const baseAssignments = singleFieldOnly ? option.singleAssignments : option.fullAssignments;
    const shouldKeepExisting =
      onlyEmpty || (!singleFieldOnly && Boolean(this.currentState?.settings.preserveExistingValues));
    const assignments = shouldKeepExisting
      ? filterEmptyFieldAssignments(baseAssignments)
      : baseAssignments;

    if (assignments.length === 0) {
      this.closePopover();
      if (shouldKeepExisting && baseAssignments.length > 0) {
        this.showToast('Tất cả các ô trong biểu mẫu đã có dữ liệu (giữ nguyên an toàn)');
      }
      return;
    }

    const snapshot = applyFillAssignments(assignments, {
      onCascadeSettled: () => {
        const commitMeta: FillCommitMeta = {
      mode: option.section === 'profile' ? 'profile' : 'sample',
      profileId: option.id.startsWith('profile:') ? option.id.slice('profile:'.length) : undefined,
      elements: assignments.map((a) => a.field.element),
    };
    this.callbacks.onFillCommitted?.(assignments.length, option.secondaryLabel, commitMeta);
      },
    });

    if (!singleFieldOnly && option.genderValue && this.currentForm?.container) {
      const radioSnap = applyGenderRadioInContainer(this.currentForm.container, option.genderValue);
      if (radioSnap.length > 0) {
        snapshot.push(...radioSnap);
      }
    }

    this.closePopover();

    if (option.section === 'sample' && this.currentState) {
      if (option.id === 'sample:strong-password') {
        this.generatedPasswordCache = generateStrongPassword(
          this.currentState.sampleSettings.passwordLength,
          this.currentState.sampleSettings.includeSymbols,
        );
      } else if (option.id === 'sample:persona') {
        this.currentSample = getOrCreateStickySamplePersona(
          window.location.hostname,
          this.currentState.sampleSettings,
          false,
        );
      }
    }

    let copiedPassword = false;
    if (
      option.copyPasswordValue &&
      this.currentState?.sampleSettings.autoCopyGeneratedPassword &&
      navigator.clipboard?.writeText
    ) {
      navigator.clipboard.writeText(option.copyPasswordValue).catch(() => {
        // Bỏ qua nếu ngữ cảnh không cho phép Clipboard API
      });
      copiedPassword = true;
    }

    const lang = this.currentState?.settings.uiLanguage;
    const countLabel = shouldKeepExisting
      ? tr(lang, `Đã điền ${assignments.length} ô trống`, `Filled ${assignments.length} empty fields`)
      : tr(lang, `Đã điền ${assignments.length} ô`, `Filled ${assignments.length} fields`);
    const toastText = copiedPassword
      ? tr(lang, `${countLabel} · Đã sao chép mật khẩu`, `${countLabel} · Password copied`)
      : countLabel;
    this.showToast(toastText, snapshot);

    const commitMeta: FillCommitMeta = {
      mode: option.section === 'profile' ? 'profile' : 'sample',
      profileId: option.id.startsWith('profile:') ? option.id.slice('profile:'.length) : undefined,
      elements: assignments.map((a) => a.field.element),
    };
    this.callbacks.onFillCommitted?.(assignments.length, option.secondaryLabel, commitMeta);
  }
}
