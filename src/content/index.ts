import {
  applyAIFillSuggestions,
  extractFormAIContext,
  requestAIFillPlan,
  type AIFillPlanResponse,
} from '../ai/index.js';
import {
  computeElementSelectorKey,
  isElementFillable,
  readElementValue,
} from '../detector/fieldClassifier.js';
import {
  captureFilledFieldsFromContainer,
  findPrimaryFormOnPage,
  resolveFormContainer,
  scanFormAroundElement,
} from '../detector/formScanner.js';
import {
  applyFillAssignments,
  applyGenderRadioInContainer,
  buildPaymentCardAssignments,
  buildProfileAssignments,
  buildSampleAssignments,
  clearDetectedFormFields,
  filterEmptyFieldAssignments,
  isPaymentFieldKind,
} from '../filler/domFiller.js';
import { getFieldLabel, tr } from '../shared/i18n.js';
import { getOrCreateStickySamplePersona, removeVietnameseDiacritics } from '../shared/generator.js';
import { extractSlashTrigger } from '../shared/macroEngine.js';
import { buildPresetSandboxCard, buildScenarioSandboxCard } from '../shared/paymentGenerator.js';
import { evaluateSubmittedFieldsDiff } from '../shared/profileDiff.js';
import {
  isAutoFillOnLoadEnabled,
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
  PaymentScenarioId,
  Profile,
  SamplePersona,
  SandboxPaymentCard,
  SiteFieldBinding,
  StandardFieldKind,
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

  const isSubFrame = window !== window.top;
  let state: ExtensionState | null = null;
  let activeElement: FillableElement | null = null;
  let lastContextElement: FillableElement | null = null;
  let hasRunAutoLoadFill = false;
  let rafId: number | null = null;
  let badgeTimerId: number | null = null;
  let multiStepTimerId: number | null = null;
  let lastBadgeSignature = '';
  let lastPromptedStepSignature = '';
  let lastSubmitPromptAt = 0;

  interface ActiveFillSession {
    mode: 'profile' | 'sample';
    profileId?: string;
    label: string;
    filledElements: WeakSet<Element>;
    timestamp: number;
  }
  let lastFillSession: ActiveFillSession | null = null;

  const recordFillSession = (
    mode: 'profile' | 'sample',
    label: string,
    elements: readonly FillableElement[],
    profileId?: string,
  ): void => {
    if (isSubFrame || elements.length < 2) return;
    const set = new WeakSet<Element>();
    for (const el of elements) set.add(el);
    lastFillSession = {
      mode,
      profileId,
      label,
      filledElements: set,
      timestamp: Date.now(),
    };
    lastPromptedStepSignature = '';
  };

  const ui = new AutofillPopoverUI({
    onOpenOptions: (tab) => {
      if (typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
        chrome.runtime.sendMessage({ type: 'OPEN_OPTIONS', tab }).catch(() => {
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
    onClearForm: (form) => {
      clearFormWithUndo(form);
    },
    onTriggerAIFill: (container) => {
      void fillFormWithAI(container);
    },
    onFillCommitted: (count, sourceLabel, meta) => {
      if (meta && meta.elements.length >= 2) {
        recordFillSession(meta.mode, sourceLabel, meta.elements, meta.profileId);
      }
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

  function getClassifyOptions(): {
    enablePaymentSandbox: boolean;
    hostname: string;
    siteBindings: readonly SiteFieldBinding[];
  } {
    return {
      enablePaymentSandbox: state?.sampleSettings.enablePaymentSandbox !== false,
      hostname: window.location.hostname,
      siteBindings: state?.settings.siteBindings ?? [],
    };
  }

  function openQuickSlashOnElement(target: FillableElement | null): boolean {
    if (!state || !target || !isElementFillable(target)) return false;
    if (target.closest('[data-afb-ignore="true"]')) return false;
    activeElement = target;
    const currentVal = readElementValue(target);
    const detectedSlash = extractSlashTrigger(currentVal);
    const slashInfo = detectedSlash ?? {
      prefixBefore:
        (target instanceof HTMLTextAreaElement || !(target instanceof HTMLInputElement)) &&
        currentVal.trim()
          ? `${currentVal.trimEnd()} `
          : '',
      query: '',
    };
    ui.openSlashPalette(target, state, slashInfo);
    return true;
  }

  function clearFormWithUndo(explicitForm?: ReturnType<typeof findPrimaryFormOnPage>): number {
    if (!state) return 0;
    const targetForm =
      explicitForm ?? findPrimaryFormOnPage(collectAllCustomFields(state), getClassifyOptions());
    if (!targetForm) {
      if (!isSubFrame) {
        ui.showToast('Không tìm thấy biểu mẫu đang mở để xoá trắng');
      }
      return 0;
    }
    const snapshot = clearDetectedFormFields(targetForm);
    if (snapshot.length === 0) {
      if (!isSubFrame) {
        ui.showToast('Biểu mẫu hiện đang trống sẵn');
      }
      return 0;
    }
    ui.closePopover();
    if (!isSubFrame) {
      ui.showToast(
        tr(
          state.settings.uiLanguage,
          `Đã xoá trắng ${snapshot.length} ô`,
          `Cleared ${snapshot.length} fields`,
        ),
        snapshot,
      );
    }
    window.__AFB_PLAYGROUND_HOOK__?.onFill?.(0, 'Xoá trắng biểu mẫu');
    return snapshot.length;
  }

  async function bindSpecificElementToKind(
    candidate: FillableElement | null,
    targetKind: StandardFieldKind | 'clear',
    reopenPopover = true,
  ): Promise<void> {
    if (!state) return;
    if (!candidate) {
      ui.showToast('Hãy nhấp chuột phải trực tiếp vào ô nhập cần gán trường');
      return;
    }

    const hostname = normalizeDomain(window.location.hostname) || 'local';
    const selectorKey = computeElementSelectorKey(candidate);
    const nextBindings = state.settings.siteBindings.filter(
      (b) => !(normalizeDomain(b.hostname) === hostname && b.selectorKey === selectorKey),
    );

    if (targetKind === 'clear') {
      state.settings.siteBindings = nextBindings;
      state = await saveState(state);
      ui.showToast(`Đã gỡ gán thủ công trên ô ${selectorKey}`);
      if (ui.isXrayActive()) {
        ui.refreshXray(buildXrayContext());
      }
      return;
    }

    const lang = state.settings.uiLanguage;
    const label = getFieldLabel(targetKind, lang);
    nextBindings.push({
      id: `bind-${Date.now()}`,
      hostname,
      selectorKey,
      fieldLabel: label,
      targetKind,
      createdAt: Date.now(),
    });
    state.settings.siteBindings = nextBindings;
    state = await saveState(state);
    ui.showToast(
      tr(lang, `Đã nhớ ô này là "${label}" trên ${hostname}`, `Bound input to "${label}" on ${hostname}`),
    );
    if (ui.isXrayActive()) {
      ui.refreshXray(buildXrayContext());
    } else if (reopenPopover) {
      handleFocusOrActivate(candidate, true);
    }
  }

  function buildXrayContext() {
    return {
      lang: state?.settings.uiLanguage ?? 'vi',
      customFields: state ? collectAllCustomFields(state) : [],
      options: getClassifyOptions(),
      onBindField: (el: FillableElement, kind: StandardFieldKind | 'clear') => {
        void bindSpecificElementToKind(el, kind, false);
      },
    };
  }

  function toggleXrayInspector(): boolean {
    if (isSubFrame || !state) return false;
    if (ui.isXrayActive()) {
      ui.closeXray();
      return false;
    }
    ui.openXray(buildXrayContext());
    return true;
  }

  async function bindContextElementToKind(targetKind: StandardFieldKind | 'clear'): Promise<void> {
    const candidate =
      (lastContextElement && lastContextElement.isConnected ? lastContextElement : null) ??
      (activeElement && activeElement.isConnected ? activeElement : null) ??
      (isElementFillable(document.activeElement) ? document.activeElement : null);
    await bindSpecificElementToKind(candidate, targetKind, true);
  }

  /**
   * Kiểm tra xem trang SPA vừa chuyển sang bước biểu mẫu mới (Multi-Step Wizard / Modal)
   * trong vòng 90 giây sau khi người dùng vừa điền bước trước hay không.
   */
  function scheduleMultiStepCheck(): void {
    if (isSubFrame || !lastFillSession || !state || !canRunOnCurrentPage()) return;
    if (document.getElementById('panel-playground')) return;
    if (Date.now() - lastFillSession.timestamp > 90_000) {
      lastFillSession = null;
      return;
    }
    if (multiStepTimerId !== null) window.clearTimeout(multiStepTimerId);
    multiStepTimerId = window.setTimeout(() => {
      multiStepTimerId = null;
      if (!lastFillSession || !state || !canRunOnCurrentPage()) return;
      if (Date.now() - lastFillSession.timestamp > 90_000) {
        lastFillSession = null;
        return;
      }

      const form = findPrimaryFormOnPage(collectAllCustomFields(state), getClassifyOptions());
      if (!form || form.fields.length < 2) return;

      const hasOverlap = form.fields.some((f) => lastFillSession?.filledElements.has(f.element));
      if (hasOverlap) return;

      const emptyFields = form.fields.filter((f) => !readElementValue(f.element).trim());
      if (emptyFields.length < 2) return;

      const stepSig = emptyFields
        .map((f) => computeElementSelectorKey(f.element))
        .sort()
        .join('|');
      if (stepSig === lastPromptedStepSignature) return;
      lastPromptedStepSignature = stepSig;

      const session = lastFillSession;
      if (isAutoFillOnLoadEnabled(state, window.location.hostname)) {
        const filled = fillFormProgrammatically(session.mode, session.profileId);
        if (filled > 0) {
          ui.showToast(`Tự điền tiếp bước mới (${filled} ô · ${session.label})`);
        }
        return;
      }

      ui.showActionToast(
        `Phát hiện bước tiếp theo (${emptyFields.length} ô trống)`,
        `Điền tiếp "${session.label}"`,
        () => {
          fillFormProgrammatically(session.mode, session.profileId);
        },
        7200,
      );
    }, 420);
  }

  function evaluateAndPromptSubmittedFields(
    captured: Partial<Record<StandardFieldKind, string>>,
  ): void {
    if (isSubFrame || !state || !state.settings.promptSaveOnSubmit || !canRunOnCurrentPage()) {
      return;
    }
    const now = Date.now();
    if (now - lastSubmitPromptAt < 1500) return;

    const diff = evaluateSubmittedFieldsDiff(captured, state.profiles, window.location.hostname);
    if (diff.action === 'none') return;
    lastSubmitPromptAt = now;

    const lang = state.settings.uiLanguage;
    if (diff.action === 'update') {
      const targetId = diff.targetProfile.id;
      const targetName = diff.targetProfile.name;
      const merged = diff.mergedFields;
      ui.showActionToast(
        tr(lang, `Phát hiện ${diff.changedCount} thông tin mới`, `Detected ${diff.changedCount} updated fields`),
        tr(lang, `Cập nhật "${targetName}"`, `Update "${targetName}"`),
        () => {
          if (!state) return;
          const nextProfiles = state.profiles.map((p) =>
            p.id === targetId ? { ...p, fields: merged, updatedAt: Date.now() } : p,
          );
          void saveState({ ...state, profiles: nextProfiles }).then((saved) => {
            state = saved;
            ui.showToast(
              tr(
                saved.settings.uiLanguage,
                `Đã cập nhật ${diff.changedCount} trường vào "${targetName}"`,
                `Updated ${diff.changedCount} fields in "${targetName}"`,
              ),
            );
          });
        },
      );
    } else if (diff.action === 'create') {
      const cleanHost = normalizeDomain(window.location.hostname);
      const isLocal = !cleanHost || cleanHost === 'localhost' || /^\d+\.\d+\.\d+\.\d+$/.test(cleanHost);
      ui.showActionToast(
        tr(
          lang,
          `Lưu ${diff.fieldCount} trường vừa nhập thành hồ sơ?`,
          `Save ${diff.fieldCount} submitted fields as a new profile?`,
        ),
        tr(lang, 'Lưu hồ sơ mới', 'Save new profile'),
        () => {
          if (!state) return;
          const created: Profile = {
            id: `profile-sub-${Date.now()}`,
            name: diff.suggestedName,
            subtitle: isLocal ? 'Tự lưu sau khi gửi biểu mẫu' : `Tự lưu từ ${cleanHost}`,
            isDefault: false,
            preferredDomains: isLocal ? [] : [cleanHost],
            fields: diff.fields,
            customFields: [],
            updatedAt: Date.now(),
          };
          void saveState({ ...state, profiles: [...state.profiles, created] }).then((saved) => {
            state = saved;
            ui.showToast(`Đã lưu hồ sơ "${created.name}" (${diff.fieldCount} trường)`);
            window.__AFB_PLAYGROUND_HOOK__?.onCapture?.(created.name, diff.fieldCount);
          });
        },
      );
    }
  }

  function runAutoFillOnPageLoadIfEnabled(): void {
    if (hasRunAutoLoadFill || isSubFrame || !state || !canRunOnCurrentPage()) return;
    if (!isAutoFillOnLoadEnabled(state, window.location.hostname)) return;
    hasRunAutoLoadFill = true;

    window.setTimeout(() => {
      if (!state || !canRunOnCurrentPage()) return;
      const form = findPrimaryFormOnPage(collectAllCustomFields(state), getClassifyOptions());
      if (!form) return;

      const hostname = window.location.hostname;
      const profile =
        state.profiles.find((p) => isDomainMatchedForProfile(p, hostname)) ??
        state.profiles.find((p) => p.isDefault) ??
        state.profiles[0];
      if (!profile) return;

      // Chỉ điền các ô đang trống để không ghi đè nội dung người dùng đã nhập sẵn
      const allAssignments = buildProfileAssignments(form, profile, 'form', hostname);
      const emptyOnly = filterEmptyFieldAssignments(allAssignments);
      if (emptyOnly.length === 0) return;

      const snapshot = applyFillAssignments(emptyOnly);
      const radioSnap = applyGenderRadioInContainer(form.container, profile.fields.gender);
      if (radioSnap.length > 0) snapshot.push(...radioSnap);
      ui.showToast(`Tự động điền ${emptyOnly.length} ô khi mở trang (${profile.name})`, snapshot);
    }, 320);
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

  function reportPageBadge(): void {
    if (isSubFrame || !state || typeof chrome === 'undefined' || !chrome.runtime?.sendMessage) {
      return;
    }
    if (!canRunOnCurrentPage()) {
      if (lastBadgeSignature !== '0:false') {
        lastBadgeSignature = '0:false';
        chrome.runtime
          .sendMessage({ type: 'UPDATE_BADGE', fillableCount: 0, hasPaymentFields: false })
          .catch(() => {});
      }
      return;
    }
    const form = findPrimaryFormOnPage(collectAllCustomFields(state), getClassifyOptions());
    const fillableCount = form ? form.fields.length : 0;
    const hasPaymentFields = Boolean(form && form.fields.some((f) => isPaymentFieldKind(f.kind)));
    const sig = `${fillableCount}:${hasPaymentFields}`;
    if (sig === lastBadgeSignature) return;
    lastBadgeSignature = sig;
    chrome.runtime
      .sendMessage({ type: 'UPDATE_BADGE', fillableCount, hasPaymentFields })
      .catch(() => {});
  }

  function scheduleBadgeReport(): void {
    if (isSubFrame || typeof chrome === 'undefined' || !chrome.runtime?.sendMessage) return;
    if (badgeTimerId !== null) window.clearTimeout(badgeTimerId);
    badgeTimerId = window.setTimeout(() => {
      badgeTimerId = null;
      reportPageBadge();
    }, 320);
  }

  async function fillFormWithAI(explicitContainer?: HTMLElement): Promise<number> {
    if (!state || isSubFrame) return 0;

    if (!state.aiSettings.enabled) {
      ui.showToast('AI Vision đang tắt — mở tab AI Vision trong Studio để bật và nhập API Key');
      return 0;
    }

    const fallbackForm = findPrimaryFormOnPage(collectAllCustomFields(state), getClassifyOptions());
    const targetAnchor =
      explicitContainer ??
      (activeElement && activeElement.isConnected ? activeElement : null) ??
      fallbackForm?.container ??
      document.querySelector<HTMLElement>('form, .afb-form-scope, [role="dialog"]');

    if (!targetAnchor) {
      ui.showToast('Không tìm thấy biểu mẫu phù hợp để AI Vision phân tích');
      return 0;
    }

    const extracted = extractFormAIContext(
      targetAnchor,
      collectAllCustomFields(state),
      getClassifyOptions(),
    );
    if (extracted.snapshot.fields.length === 0) {
      ui.showToast('Biểu mẫu không có trường hợp lệ nào cần AI điền');
      return 0;
    }

    // Ẩn tạm lớp overlay Extension trong 1 khung hình để ảnh chụp giao diện (Vision) sạch 100% không bị che
    ui.closePopover();
    ui.setLayerVisible(false);
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));

    let response: AIFillPlanResponse | null = null;
    const hostname = window.location.hostname;
    const activeProfile =
      state.profiles.find((p) => isDomainMatchedForProfile(p, hostname)) ??
      state.profiles.find((p) => p.isDefault) ??
      state.profiles[0] ??
      null;

    // Hiện toast trạng thái ngay sau khi captureVisibleTab đã chụp xong (~120ms) để người dùng thấy tiến trình
    const pendingToastTimer = window.setTimeout(() => {
      ui.setLayerVisible(true);
      ui.showToast(
        state?.aiSettings.captureScreenshot
          ? `AI Vision (${state.aiSettings.model}) đang đọc ảnh giao diện & ngữ cảnh...`
          : `AI (${state?.aiSettings.model ?? 'LLM'}) đang phân tích ngữ cảnh biểu mẫu...`,
      );
    }, 120);

    try {
      if (typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
        response = (await chrome.runtime.sendMessage({
          type: 'AI_FILL_REQUEST',
          snapshot: extracted.snapshot,
          profileId: activeProfile?.id,
        })) as AIFillPlanResponse | null;
      } else {
        // Chạy trực tiếp khi mở Studio qua HTTP xem trước mà không có Service Worker
        const sandboxCard = state.sampleSettings.enablePaymentSandbox
          ? buildPresetSandboxCard(state.sampleSettings.defaultCardBrand, activeProfile?.fields.fullName)
          : null;
        response = await requestAIFillPlan(
          state.aiSettings,
          extracted.snapshot,
          {
            profile: activeProfile,
            includeProfileContext: state.aiSettings.includeProfileContext,
            locale: state.sampleSettings.locale,
            customInstruction: state.aiSettings.customInstruction,
            sandboxCard,
            enablePaymentSandbox: state.sampleSettings.enablePaymentSandbox,
          },
          null,
        );
      }
    } catch (err) {
      response = {
        ok: false,
        suggestions: [],
        usedVision: false,
        provider: state.aiSettings.provider,
        model: state.aiSettings.model,
        latencyMs: 0,
        error: err instanceof Error ? err.message : 'Lỗi kết nối AI Vision.',
      };
    } finally {
      window.clearTimeout(pendingToastTimer);
      ui.setLayerVisible(true);
    }

    if (!response || !response.ok) {
      ui.showToast(response?.error || 'AI Vision chưa thể phân tích biểu mẫu này');
      return 0;
    }

    const { appliedCount, snapshot } = applyAIFillSuggestions(
      extracted.elementMap,
      response.suggestions,
      () => {
        window.__AFB_PLAYGROUND_HOOK__?.onFill?.(
          response?.suggestions.length ?? 0,
          `AI Vision (${response?.model ?? 'AI'})`,
        );
      },
    );

    if (appliedCount === 0) {
      ui.showToast('AI không trả về giá trị phù hợp cho biểu mẫu này');
      return 0;
    }

    const modeTag = response.usedVision ? 'Vision + DOM' : 'DOM Context';
    ui.showToast(`AI đã điền ${appliedCount} ô (${modeTag} · ${response.latencyMs}ms)`, snapshot);
    window.__AFB_PLAYGROUND_HOOK__?.onFill?.(appliedCount, `AI ${modeTag}`);
    return appliedCount;
  }

  function fillFormProgrammatically(
    mode: 'profile' | 'sample' | 'payment',
    profileId?: string,
    cardBrand?: CardBrand,
    coordinated?: {
      scenario?: PaymentScenarioId;
      cardPayload?: SandboxPaymentCard;
      samplePayload?: SamplePersona;
    },
  ): number {
    if (!state) return 0;
    const form = findPrimaryFormOnPage(collectAllCustomFields(state), getClassifyOptions());
    if (!form) {
      if (!isSubFrame) {
        ui.showToast('Không tìm thấy biểu mẫu phù hợp trên trang này');
      }
      return 0;
    }

    if (mode === 'payment') {
      const sample =
        coordinated?.samplePayload ??
        getOrCreateStickySamplePersona(window.location.hostname, state.sampleSettings, false);
      const card =
        coordinated?.cardPayload ??
        (coordinated?.scenario
          ? buildScenarioSandboxCard(coordinated.scenario, sample.fields.fullName)
          : cardBrand
            ? buildPresetSandboxCard(cardBrand, sample.fields.fullName)
            : sample.paymentCard);
      const assignments = buildPaymentCardAssignments(form, card, sample, 'form');
      if (assignments.length === 0) {
        if (!isSubFrame) {
          ui.showToast('Chưa thấy ô thẻ thanh toán trên biểu mẫu này');
        }
        return 0;
      }
      const snapshot = applyFillAssignments(assignments, {
        onCascadeSettled: () => {
          window.__AFB_PLAYGROUND_HOOK__?.onFill?.(assignments.length, `FakeXYZ ${card.label}`);
        },
      });
      ui.closePopover();
      if (!isSubFrame) {
        ui.showToast(`Đã điền ${assignments.length} ô thẻ FakeXYZ (${card.label})`, snapshot);
      }
      window.__AFB_PLAYGROUND_HOOK__?.onFill?.(assignments.length, `FakeXYZ ${card.label}`);
      return assignments.length;
    }

    if (mode === 'sample') {
      const sample =
        coordinated?.samplePayload ??
        getOrCreateStickySamplePersona(window.location.hostname, state.sampleSettings, true);
      const assignments = buildSampleAssignments(form, sample, 'form', false);
      if (assignments.length === 0) return 0;
      const snapshot = applyFillAssignments(assignments, {
        onCascadeSettled: () => {
          window.__AFB_PLAYGROUND_HOOK__?.onFill?.(assignments.length, 'Dữ liệu mẫu FakeXYZ');
        },
      });
      recordFillSession(
        'sample',
        'Dữ liệu mẫu FakeXYZ',
        assignments.map((a) => a.field.element),
      );
      ui.closePopover();
      if (!isSubFrame) {
        ui.showToast(`Đã điền ${assignments.length} ô dữ liệu mẫu FakeXYZ`, snapshot);
      }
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

    const rawAssignments = buildProfileAssignments(form, profile, 'form', hostname);
    const assignments = state.settings.preserveExistingValues
      ? filterEmptyFieldAssignments(rawAssignments)
      : rawAssignments;
    if (assignments.length === 0) {
      if (!isSubFrame) {
        ui.showToast(
          rawAssignments.length > 0
            ? 'Các ô trong biểu mẫu đều đã có dữ liệu (đang bật giữ nguyên ô đã nhập)'
            : `Hồ sơ "${profile.name}" chưa có dữ liệu khớp biểu mẫu này`,
        );
      }
      return 0;
    }
    const snapshot = applyFillAssignments(assignments, {
      onCascadeSettled: () => {
        window.__AFB_PLAYGROUND_HOOK__?.onFill?.(assignments.length, profile.name);
      },
    });
    const radioSnap = applyGenderRadioInContainer(form.container, profile.fields.gender);
    if (radioSnap.length > 0) snapshot.push(...radioSnap);
    recordFillSession(
      'profile',
      profile.name,
      assignments.map((a) => a.field.element),
      profile.id,
    );
    ui.closePopover();
    if (!isSubFrame) {
      ui.showToast(
        tr(
          state.settings.uiLanguage,
          `Đã điền ${assignments.length} ô từ "${profile.name}"`,
          `Filled ${assignments.length} fields from "${profile.name}"`,
        ),
        snapshot,
      );
    }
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

  // Mở lại menu nếu người dùng bấm lại vào ô input vốn đã đang focus,
  // đồng thời hỗ trợ SPA Soft-Submit Detector cho các nút bấm không nằm trong thẻ <form> truyền thống
  const SPA_SUBMIT_TEXT_RE =
    /^(?:dang ky|hoan tat|luu thong tin|xac nhan|tiep tuc|gui don|gui thong tin|sign up|register|complete|continue|submit|save profile)\b/i;

  document.addEventListener(
    'click',
    (event) => {
      if (ui.containsEventTarget(event)) return;
      const target = resolveEventTargetElement(event);
      if (target && target === activeElement && !ui.isOpen() && state?.settings.autoPopupOnFocus) {
        handleFocusOrActivate(target, true);
        return;
      }

      if (isSubFrame || !state || !state.settings.promptSaveOnSubmit || !canRunOnCurrentPage()) {
        return;
      }
      const btn = target?.closest<HTMLElement>('button, [role="button"]');
      if (!btn || btn.closest('[data-afb-ignore="true"]')) return;
      // Nút submit gốc trong <form> đã được bắt bởi sự kiện submit chính thức
      if (btn instanceof HTMLButtonElement && btn.type === 'submit' && btn.closest('form')) {
        return;
      }
      const labelNorm = removeVietnameseDiacritics(btn.textContent ?? '').trim();
      if (!labelNorm || labelNorm.length > 40 || !SPA_SUBMIT_TEXT_RE.test(labelNorm)) {
        return;
      }
      const scope =
        btn.closest<HTMLElement>('form, [role="dialog"], [aria-modal="true"], .afb-form-scope, .modal') ??
        (activeElement && activeElement.isConnected ? resolveFormContainer(activeElement) : null);
      if (!scope) return;
      const captured = captureFilledFieldsFromContainer(scope, collectAllCustomFields(state));
      evaluateAndPromptSubmittedFields(captured);
    },
    true,
  );

  // Lưu phần tử vừa chuột phải (hỗ trợ xuyên Shadow DOM) phục vụ tính năng "Gán ô đang chọn với trường"
  document.addEventListener(
    'contextmenu',
    (event) => {
      const target = resolveEventTargetElement(event);
      if (isElementFillable(target) && !target.closest('[data-afb-ignore="true"]')) {
        lastContextElement = target;
      }
    },
    true,
  );

  // Lọc gợi ý mượt theo nội dung đang gõ + kích hoạt tức thì Slash Command Palette (`//`) trên MỌI ô nhập
  document.addEventListener(
    'input',
    (event) => {
      if (!state || !canRunOnCurrentPage()) return;
      const target = resolveEventTargetElement(event);
      if (!target || !isElementFillable(target)) return;
      if (target.closest('[data-afb-ignore="true"]')) return;

      const currentVal = readElementValue(target);
      const slashTrigger = extractSlashTrigger(currentVal);
      if (slashTrigger) {
        activeElement = target;
        ui.openSlashPalette(target, state, slashTrigger);
        return;
      }

      if (target !== activeElement) return;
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
      // Phím tắt nội trang Alt+Shift+I bật/tắt chế độ X-Ray soi nhận diện các trường trên trang
      if (event.altKey && event.shiftKey && !event.ctrlKey && !event.metaKey && event.key.toLowerCase() === 'i') {
        if (!isSubFrame && state) {
          event.preventDefault();
          toggleXrayInspector();
          return;
        }
      }
      // Phím tắt nội trang Alt+K bật bảng chèn nhanh Slash Palette ngay cả khi không bấm từ Background command
      if (event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey && event.key.toLowerCase() === 'k') {
        const target = resolveEventTargetElement(event) ?? document.activeElement;
        if (isElementFillable(target) && !target.closest('[data-afb-ignore="true"]')) {
          event.preventDefault();
          openQuickSlashOnElement(target);
          return;
        }
      }
      if (ui.isOpen() || ui.isXrayActive()) {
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

  // Theo dõi khi modal đóng, tab bị ẩn (thuộc tính hidden/style), bước mới SPA mount hoặc ô đang focus biến mất
  const observer = new MutationObserver(() => {
    if (activeElement && (!activeElement.isConnected || !isElementFillable(activeElement))) {
      activeElement = null;
      ui.detach();
    } else if (ui.isOpen() || ui.isXrayActive()) {
      scheduleReposition();
    }
    scheduleBadgeReport();
    scheduleMultiStepCheck();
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

  // Lắng nghe submit biểu mẫu để phát hiện thông tin mới / cập nhật và hiện thanh hỏi lưu 1 chạm (kiểu Chrome)
  document.addEventListener(
    'submit',
    (event) => {
      if (isSubFrame || !state || !state.settings.promptSaveOnSubmit || !canRunOnCurrentPage()) {
        return;
      }
      const targetForm = event.target instanceof HTMLFormElement ? event.target : null;
      if (!targetForm || targetForm.closest('[data-afb-ignore="true"]')) return;

      const captured = captureFilledFieldsFromContainer(targetForm, collectAllCustomFields(state));
      evaluateAndPromptSubmittedFields(captured);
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
    scheduleBadgeReport();
    runAutoFillOnPageLoadIfEnabled();
  });

  subscribeStateChange((nextState) => {
    state = nextState;
    ui.applyTheme(nextState.settings.theme);
    if (!canRunOnCurrentPage()) {
      ui.detach();
    }
    scheduleBadgeReport();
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

  window.addEventListener('afb:studio-ai-fill', (event) => {
    const detail = (event as CustomEvent<{ container?: HTMLElement }>).detail;
    void fillFormWithAI(detail?.container);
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
        const filled = fillFormProgrammatically('sample', undefined, undefined, {
          samplePayload: message.samplePayload,
        });
        sendResponse({ ok: true, filled });
        return false;
      }

      if (message.type === 'FILL_PAYMENT_CARD') {
        const filled = fillFormProgrammatically('payment', undefined, message.brand, {
          scenario: message.scenario,
          cardPayload: message.cardPayload,
          samplePayload: message.samplePayload,
        });
        sendResponse({ ok: true, filled });
        return false;
      }

      if (message.type === 'AI_FILL_TRIGGER') {
        if (isSubFrame) return undefined;
        void fillFormWithAI().then((filled) => sendResponse({ ok: filled > 0, filled }));
        return true;
      }

      if (message.type === 'OPEN_SLASH_PALETTE') {
        const focused =
          (activeElement && activeElement.isConnected ? activeElement : null) ??
          (isElementFillable(document.activeElement) ? document.activeElement : null);
        const opened = openQuickSlashOnElement(focused);
        if (!opened && !isSubFrame) {
          ui.showToast('Đặt con trỏ vào bất kỳ ô nhập nào rồi bấm Alt+K hoặc gõ //');
        }
        sendResponse({ ok: opened });
        return false;
      }

      if (message.type === 'BIND_CONTEXT_FIELD') {
        void bindContextElementToKind(message.targetKind).then(() => sendResponse({ ok: true }));
        return true;
      }

      if (message.type === 'CLEAR_ACTIVE_FORM') {
        const cleared = clearFormWithUndo();
        sendResponse({ ok: cleared > 0, cleared });
        return false;
      }

      if (message.type === 'TOGGLE_XRAY_MODE') {
        if (isSubFrame) return undefined;
        const active = toggleXrayInspector();
        sendResponse({ ok: true, active });
        return false;
      }

      if (message.type === 'CAPTURE_ACTIVE_FORM') {
        if (isSubFrame) return undefined;
        void captureFormAsProfile(undefined, message.profileName).then((res) => sendResponse(res));
        return true;
      }

      if (message.type === 'TOGGLE_POPOVER') {
        if (ui.isOpen()) {
          ui.closePopover();
        } else if (activeElement && state) {
          handleFocusOrActivate(activeElement, true);
        } else if (!isSubFrame) {
          fillFormProgrammatically('profile');
        }
        sendResponse({ ok: true });
        return false;
      }

      if (message.type === 'GET_PAGE_STATUS') {
        if (isSubFrame) return undefined;
        const form = state
          ? findPrimaryFormOnPage(collectAllCustomFields(state), getClassifyOptions())
          : null;
        const response: PageStatusResponse = {
          hostname: window.location.hostname,
          fillableCount: form ? form.fields.length : 0,
          hasPaymentFields: Boolean(form && form.fields.some((f) => isPaymentFieldKind(f.kind))),
          isDisabledOnDomain: state ? isDomainDisabled(state, window.location.hostname) : false,
          xrayActive: ui.isXrayActive(),
        };
        sendResponse(response);
        return false;
      }

      return undefined;
    });
  }
}

bootstrapContentEngine();
