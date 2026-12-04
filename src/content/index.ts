import { isElementFillable } from '../detector/fieldClassifier.js';
import {
  captureFilledFieldsFromContainer,
  findPrimaryFormOnPage,
  scanFormAroundElement,
} from '../detector/formScanner.js';
import {
  applyFillAssignments,
  buildPaymentCardAssignments,
  buildProfileAssignments,
  buildSampleAssignments,
} from '../filler/domFiller.js';
import { getOrCreateStickySamplePersona } from '../shared/generator.js';
import { buildPresetSandboxCard } from '../shared/paymentGenerator.js';
import {
  isDomainDisabled,
  isDomainMatchedForProfile,
  loadState,
  normalizeDomain,
  saveState,
  setDomainDisabled,
  subscribeStateChange,
} from '../shared/storage.js';
import type {
  CardBrand,
  CustomFieldRule,
  ExtensionMessage,
  ExtensionState,
  FillableElement,
  PageStatusResponse,
  Profile,
} from '../shared/types.js';
import { AutofillPopoverUI } from './popoverUI.js';

declare global {
  interface Window {
    __AFB_CONTENT_MOUNTED__?: boolean;
    __AFB_PLAYGROUND_HOOK__?: {
      onFill?: (count: number, source: string) => void;
      onCapture?: (profileName: string, count: number) => void;
    };
  }
}

/**
 * Lấy phần tử thật nhận sự kiện xuyên qua Open Shadow DOM (hỗ trợ Web Components hiện đại).
 */
function resolveEventTargetElement(event: Event): Element | null {
  if (typeof event.composedPath === 'function') {
    const first = event.composedPath()[0];
    if (first instanceof Element) return first;
  }
  return event.target instanceof Element ? event.target : null;
}

/**
 * Khởi chạy bộ máy Auto-Fill Blanket trên trang hiện tại.
 * Bảo vệ bằng cờ __AFB_CONTENT_MOUNTED__ để tránh nạp trùng 2 lần nếu người dùng vừa cài Extension
 * vừa mở trực tiếp trang Playground đi kèm script.
 */
function bootstrapContentEngine(): void {
  if (window.__AFB_CONTENT_MOUNTED__) {
    return;
  }
  window.__AFB_CONTENT_MOUNTED__ = true;

  let state: ExtensionState | null = null;
  let activeElement: FillableElement | null = null;
  let rafId: number | null = null;

  const ui = new AutofillPopoverUI({
    onOpenOptions: () => {
      if (typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
        chrome.runtime.sendMessage({ type: 'OPEN_OPTIONS' }).catch(() => {
          // Bỏ qua khi đang mở trực tiếp trong trang Studio
        });
      }
    },
    onDisableDomain: () => {
      const host = window.location.hostname;
      setDomainDisabled(host, true).then((updated) => {
        state = updated;
        ui.detach();
        ui.showToast(`Đã tạm tắt gợi ý tự động trên ${host || 'trang này'}`);
      });
    },
    onCaptureForm: (container) => {
      void captureFormAsProfile(container);
    },
    onFillCommitted: (count, sourceLabel) => {
      window.__AFB_PLAYGROUND_HOOK__?.onFill?.(count, sourceLabel);
    },
  });

  function collectAllCustomFields(current: ExtensionState): CustomFieldRule[] {
    const map = new Map<string, CustomFieldRule>();
    for (const profile of current.profiles) {
      for (const rule of profile.customFields) {
        if (!map.has(rule.id)) {
          map.set(rule.id, rule);
        }
      }
    }
    return Array.from(map.values());
  }

  function canRunOnCurrentPage(): boolean {
    if (!state || !state.settings.enabled) return false;
    return !isDomainDisabled(state, window.location.hostname);
  }

  function getClassifyOptions(): { enablePaymentSandbox: boolean } {
    return {
      enablePaymentSandbox: state?.sampleSettings.enablePaymentSandbox !== false,
    };
  }

  function handleFocusOrActivate(target: Element | null, forceOpen: boolean): void {
    if (!state || !canRunOnCurrentPage()) {
      ui.detach();
      return;
    }

    if (!isElementFillable(target)) {
      return;
    }

    // Không tự gắn gợi ý lên các ô cấu hình bên trong khu vực quản trị Studio (chỉ chạy trong Playground hoặc trang web thường)
    if (target.closest('[data-afb-ignore="true"]')) {
      ui.detach();
      return;
    }

    const form = scanFormAroundElement(target, collectAllCustomFields(state), getClassifyOptions());
    if (!form) {
      activeElement = null;
      ui.detach();
      return;
    }

    activeElement = target;
    const shouldAutoOpen = forceOpen || state.settings.autoPopupOnFocus;
    ui.attachToForm(form, state, shouldAutoOpen);
  }

  function scheduleReposition(): void {
    if (rafId !== null) return;
    rafId = requestAnimationFrame(() => {
      rafId = null;
      // Gỡ nút trigger và popover ngay khi ô nhập bị ẩn (chuyển tab / đóng modal) hoặc rời khỏi DOM
      if (activeElement && (!activeElement.isConnected || !isElementFillable(activeElement))) {
        activeElement = null;
        ui.detach();
        return;
      }
      ui.reposition();
    });
  }

  async function captureFormAsProfile(
    explicitContainer?: HTMLElement,
    customName?: string,
  ): Promise<{ saved: boolean; count: number; name?: string }> {
    if (!state) return { saved: false, count: 0 };
    const form = explicitContainer
      ? null
      : findPrimaryFormOnPage(collectAllCustomFields(state));
    const targetContainer = explicitContainer ?? form?.container;
    if (!targetContainer) {
      ui.showToast('Không tìm thấy biểu mẫu đang nhập để lưu thành hồ sơ');
      return { saved: false, count: 0 };
    }

    const fields = captureFilledFieldsFromContainer(targetContainer, collectAllCustomFields(state));
    const count = Object.keys(fields).length;
    if (count === 0) {
      ui.showToast('Biểu mẫu đang trống, hãy nhập ít nhất 1 ô trước khi lưu');
      return { saved: false, count: 0 };
    }

    const cleanHost = normalizeDomain(window.location.hostname);
    const isLocalHost = !cleanHost || cleanHost === 'localhost' || /^\d+\.\d+\.\d+\.\d+$/.test(cleanHost);
    const profileName =
      customName?.trim() ||
      (isLocalHost ? `Hồ sơ lưu nhanh #${state.profiles.length + 1}` : `Hồ sơ ${cleanHost}`);

    const newProfile: Profile = {
      id: `profile-${Date.now()}`,
      name: profileName,
      subtitle: isLocalHost ? 'Lưu nhanh từ biểu mẫu đang nhập' : `Lưu nhanh từ ${cleanHost}`,
      isDefault: false,
      preferredDomains: isLocalHost ? [] : [cleanHost],
      fields,
      customFields: [],
      updatedAt: Date.now(),
    };

    const nextState: ExtensionState = {
      ...state,
      profiles: [...state.profiles, newProfile],
    };
    state = await saveState(nextState);
    ui.showToast(`Đã lưu "${newProfile.name}" (${count} trường)`);
    window.__AFB_PLAYGROUND_HOOK__?.onCapture?.(newProfile.name, count);
    return { saved: true, count, name: newProfile.name };
  }

  function fillFormProgrammatically(
    mode: 'profile' | 'sample' | 'payment',
    profileId?: string,
    cardBrand?: CardBrand,
  ): number {
    if (!state) return 0;
    const form = findPrimaryFormOnPage(collectAllCustomFields(state), getClassifyOptions());
    if (!form) {
      ui.showToast('Không tìm thấy biểu mẫu phù hợp trên trang này');
      return 0;
    }

    if (mode === 'payment') {
      const sample = getOrCreateStickySamplePersona(window.location.hostname, state.sampleSettings, false);
      const card = cardBrand
        ? buildPresetSandboxCard(cardBrand, sample.fields.fullName)
        : sample.paymentCard;
      const assignments = buildPaymentCardAssignments(form, card, sample, 'form');
      if (assignments.length === 0) {
        ui.showToast('Chưa thấy ô thẻ thanh toán trên biểu mẫu này');
        return 0;
      }
      const snapshot = applyFillAssignments(assignments);
      ui.closePopover();
      ui.showToast(`Đã điền ${assignments.length} ô thẻ FakeXYZ (${card.label})`, snapshot);
      window.__AFB_PLAYGROUND_HOOK__?.onFill?.(assignments.length, `FakeXYZ ${card.label}`);
      return assignments.length;
    }

    if (mode === 'sample') {
      const sample = getOrCreateStickySamplePersona(window.location.hostname, state.sampleSettings, true);
      const assignments = buildSampleAssignments(form, sample, 'form', false);
      if (assignments.length === 0) return 0;
      const snapshot = applyFillAssignments(assignments);
      ui.closePopover();
      ui.showToast(`Đã điền ${assignments.length} ô dữ liệu mẫu FakeXYZ`, snapshot);
      window.__AFB_PLAYGROUND_HOOK__?.onFill?.(assignments.length, 'Dữ liệu mẫu FakeXYZ');
      return assignments.length;
    }

    const hostname = window.location.hostname;
    const profile =
      state.profiles.find((p) => p.id === profileId) ??
      state.profiles.find((p) => isDomainMatchedForProfile(p, hostname)) ??
      state.profiles.find((p) => p.isDefault) ??
      state.profiles[0];
    if (!profile) return 0;

    const assignments = buildProfileAssignments(form, profile, 'form');
    if (assignments.length === 0) {
      ui.showToast(`Hồ sơ "${profile.name}" chưa có dữ liệu khớp biểu mẫu này`);
      return 0;
    }
    const snapshot = applyFillAssignments(assignments);
    ui.closePopover();
    ui.showToast(`Đã điền ${assignments.length} ô từ "${profile.name}"`, snapshot);
    window.__AFB_PLAYGROUND_HOOK__?.onFill?.(assignments.length, profile.name);
    return assignments.length;
  }

  // Lắng nghe focusin ở pha capture (hỗ trợ Open Shadow DOM qua composedPath)
  document.addEventListener(
    'focusin',
    (event) => {
      if (ui.containsEventTarget(event)) return;
      handleFocusOrActivate(resolveEventTargetElement(event), false);
    },
    true,
  );

  // Mở lại menu nếu người dùng bấm lại vào ô input vốn đã đang focus
  document.addEventListener(
    'click',
    (event) => {
      if (ui.containsEventTarget(event)) return;
      const target = resolveEventTargetElement(event);
      if (target && target === activeElement && !ui.isOpen() && state?.settings.autoPopupOnFocus) {
        handleFocusOrActivate(target, true);
      }
    },
    true,
  );

  // Lọc gợi ý mượt theo nội dung đang gõ
  document.addEventListener(
    'input',
    (event) => {
      if (!state || !canRunOnCurrentPage()) return;
      const target = resolveEventTargetElement(event);
      if (!target || target !== activeElement || !isElementFillable(target)) return;
      const form = scanFormAroundElement(target, collectAllCustomFields(state), getClassifyOptions());
      if (!form) {
        ui.closePopover();
        return;
      }
      if (ui.isOpen() || state.settings.autoPopupOnFocus) {
        ui.openPopover(form, state, true);
      }
    },
    true,
  );

  document.addEventListener(
    'keydown',
    (event) => {
      if (ui.isOpen()) {
        ui.handleKeyDown(event);
      }
    },
    true,
  );

  document.addEventListener(
    'pointerdown',
    (event) => {
      if (ui.containsEventTarget(event)) return;
      const target = event.target as Node | null;
      if (activeElement && target && (target === activeElement || activeElement.contains(target))) {
        return;
      }
      ui.closePopover();
    },
    true,
  );

  window.addEventListener('scroll', scheduleReposition, true);
  window.addEventListener('resize', scheduleReposition);

  // Theo dõi khi modal đóng, tab bị ẩn (thuộc tính hidden/style) hoặc ô đang focus biến mất khỏi DOM
  const observer = new MutationObserver(() => {
    if (activeElement && (!activeElement.isConnected || !isElementFillable(activeElement))) {
      activeElement = null;
      ui.detach();
    } else if (ui.isOpen()) {
      scheduleReposition();
    }
  });
  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['hidden', 'style', 'class'],
  });

  // Ẩn nút trigger sạch sẽ khi người dùng bấm ra khỏi ô nhập sang vùng khác (như chuyển tab sidebar)
  document.addEventListener(
    'focusout',
    () => {
      window.setTimeout(() => {
        if (!activeElement) return;
        const currentFocus = document.activeElement;
        if (currentFocus !== activeElement && !ui.isOpen()) {
          activeElement = null;
          ui.detach();
        }
      }, 60);
    },
    true,
  );

  // Nạp dữ liệu cấu hình và đồng bộ thời gian thực
  loadState().then((loaded) => {
    state = loaded;
    ui.applyTheme(loaded.settings.theme);
    if (document.activeElement && isElementFillable(document.activeElement)) {
      handleFocusOrActivate(document.activeElement, false);
    }
  });

  subscribeStateChange((nextState) => {
    state = nextState;
    ui.applyTheme(nextState.settings.theme);
    if (!canRunOnCurrentPage()) {
      ui.detach();
    }
  });

  // Cho phép các nút điền nhanh và lưu hồ sơ trong Studio Playground kích hoạt cùng bộ máy thật
  window.addEventListener('afb:studio-fill', (event) => {
    const detail = (
      event as CustomEvent<{ mode?: 'profile' | 'sample' | 'payment'; profileId?: string; brand?: CardBrand }>
    ).detail;
    if (!detail) return;
    const fillMode =
      detail.mode === 'sample' ? 'sample' : detail.mode === 'payment' ? 'payment' : 'profile';
    fillFormProgrammatically(fillMode, detail.profileId, detail.brand);
  });

  window.addEventListener('afb:studio-capture', (event) => {
    const detail = (event as CustomEvent<{ container?: HTMLElement; profileName?: string }>).detail;
    void captureFormAsProfile(detail?.container, detail?.profileName);
  });

  // Nhận lệnh từ Toolbar Popup hoặc Background Service Worker (phím tắt Alt+Shift+F, menu chuột phải)
  if (typeof chrome !== 'undefined' && chrome.runtime?.onMessage) {
    chrome.runtime.onMessage.addListener((message: ExtensionMessage, _sender, sendResponse) => {
      if (!message || typeof message !== 'object') return undefined;

      if (message.type === 'FILL_ACTIVE_FORM') {
        const filled = fillFormProgrammatically('profile', message.profileId);
        sendResponse({ ok: true, filled });
        return false;
      }

      if (message.type === 'FILL_SAMPLE_FORM') {
        const filled = fillFormProgrammatically('sample');
        sendResponse({ ok: true, filled });
        return false;
      }

      if (message.type === 'FILL_PAYMENT_CARD') {
        const filled = fillFormProgrammatically('payment', undefined, message.brand);
        sendResponse({ ok: true, filled });
        return false;
      }

      if (message.type === 'CAPTURE_ACTIVE_FORM') {
        void captureFormAsProfile(undefined, message.profileName).then((res) => sendResponse(res));
        return true;
      }

      if (message.type === 'TOGGLE_POPOVER') {
        if (ui.isOpen()) {
          ui.closePopover();
        } else if (activeElement && state) {
          handleFocusOrActivate(activeElement, true);
        } else {
          fillFormProgrammatically('profile');
        }
        sendResponse({ ok: true });
        return false;
      }

      if (message.type === 'GET_PAGE_STATUS') {
        const form = state
          ? findPrimaryFormOnPage(collectAllCustomFields(state), getClassifyOptions())
          : null;
        const response: PageStatusResponse = {
          hostname: window.location.hostname,
          fillableCount: form ? form.fields.length : 0,
          isDisabledOnDomain: state ? isDomainDisabled(state, window.location.hostname) : false,
        };
        sendResponse(response);
        return false;
      }

      return undefined;
    });
  }
}

bootstrapContentEngine();
