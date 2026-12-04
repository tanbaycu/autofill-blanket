import {
  captureCompressedTabScreenshot,
  requestAIFillPlan,
  testAIConnection,
} from '../ai/index.js';
import { getFieldLabel, tr } from '../shared/i18n.js';
import { generateSamplePersona } from '../shared/generator.js';
import { buildScenarioSandboxCard, generateLuhnSandboxCard } from '../shared/paymentGenerator.js';
import { isDomainMatchedForProfile, loadState, subscribeStateChange } from '../shared/storage.js';
import type {
  ExtensionMessage,
  ExtensionState,
  PaymentScenarioId,
  StandardFieldKind,
} from '../shared/types.js';

const MENU_ROOT = 'afb-root';
const MENU_PROFILES_PARENT = 'afb-profiles-parent';
const MENU_PROFILE_PREFIX = 'afb-profile:';
const MENU_FILL_SAMPLE = 'afb-fill-sample';
const MENU_FILL_AI = 'afb-fill-ai';
const MENU_CARDS_PARENT = 'afb-cards-parent';
const MENU_CARD_PREFIX = 'afb-card:';
const MENU_CARD_RANDOM = 'afb-card-random';
const MENU_BIND_PARENT = 'afb-bind-parent';
const MENU_BIND_PREFIX = 'afb-bind:';
const MENU_TOGGLE_XRAY = 'afb-toggle-xray';
const MENU_CLEAR_FORM = 'afb-clear-form';
const MENU_CAPTURE = 'afb-capture';
const MENU_OPEN_STUDIO = 'afb-open-studio';

const BINDABLE_FIELD_KINDS: readonly StandardFieldKind[] = [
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

const CARD_MENU_ITEMS: ReadonlyArray<{ id: PaymentScenarioId; title: string; separatorBefore?: boolean }> = [
  { id: 'visa', title: 'Visa 4242 · Thành công' },
  { id: 'mastercard', title: 'Mastercard 5555 · Thành công' },
  { id: 'amex', title: 'Amex 15 số · Thành công' },
  { id: 'jcb', title: 'JCB 3566 · Thành công' },
  { id: 'declined', title: 'Visa Từ chối (Declined)', separatorBefore: true },
  { id: 'insufficient', title: 'Visa Thiếu số dư (Insufficient)' },
  { id: 'auth3ds', title: 'Visa Yêu cầu 3D Secure (3DS)' },
  { id: 'expired', title: 'Visa Thẻ hết hạn (Expired)' },
];

let menuRebuildSeq = 0;

function extractTabHostname(tab?: chrome.tabs.Tab): string {
  if (!tab?.url) return '';
  try {
    return new URL(tab.url).hostname;
  } catch {
    return '';
  }
}

async function setupContextMenus(stateArg?: ExtensionState): Promise<void> {
  const seq = ++menuRebuildSeq;
  const state = stateArg ?? (await loadState());
  if (seq !== menuRebuildSeq) return;

  chrome.contextMenus.removeAll(() => {
    if (seq !== menuRebuildSeq) return;
    const lang = state.settings.uiLanguage;

    chrome.contextMenus.create({
      id: MENU_ROOT,
      title: 'Autofill Blanket',
      contexts: ['editable', 'page'],
    });

    chrome.contextMenus.create({
      id: MENU_PROFILES_PARENT,
      parentId: MENU_ROOT,
      title: tr(lang, 'Điền bằng hồ sơ cá nhân', 'Fill with saved profile'),
      contexts: ['editable', 'page'],
    });

    for (const profile of state.profiles.slice(0, 12)) {
      chrome.contextMenus.create({
        id: `${MENU_PROFILE_PREFIX}${profile.id}`,
        parentId: MENU_PROFILES_PARENT,
        title: profile.isDefault
          ? tr(lang, `${profile.name} (Mặc định)`, `${profile.name} (Default)`)
          : profile.name,
        contexts: ['editable', 'page'],
      });
    }

    chrome.contextMenus.create({
      id: MENU_FILL_SAMPLE,
      parentId: MENU_ROOT,
      title: tr(lang, 'Điền dữ liệu mẫu FakeXYZ (Alt+Shift+X)', 'Fill FakeXYZ sample (Alt+Shift+X)'),
      contexts: ['editable', 'page'],
    });

    chrome.contextMenus.create({
      id: MENU_FILL_AI,
      parentId: MENU_ROOT,
      title: state.aiSettings.enabled
        ? tr(
            lang,
            `Điền thông minh bằng AI Vision (${state.aiSettings.model})`,
            `Smart fill with AI Vision (${state.aiSettings.model})`,
          )
        : tr(
            lang,
            'Điền thông minh bằng AI Vision (Cấu hình trong Studio)',
            'Smart fill with AI Vision (Configure in Studio)',
          ),
      contexts: ['editable', 'page'],
    });

    if (state.sampleSettings.enablePaymentSandbox) {
      chrome.contextMenus.create({
        id: MENU_CARDS_PARENT,
        parentId: MENU_ROOT,
        title: tr(lang, 'Điền thẻ kiểm thử FakeXYZ', 'Fill FakeXYZ sandbox card'),
        contexts: ['editable', 'page'],
      });

      for (const item of CARD_MENU_ITEMS) {
        if (item.separatorBefore) {
          chrome.contextMenus.create({
            id: `afb-sep-${item.id}`,
            parentId: MENU_CARDS_PARENT,
            type: 'separator',
            contexts: ['editable', 'page'],
          });
        }
        chrome.contextMenus.create({
          id: `${MENU_CARD_PREFIX}${item.id}`,
          parentId: MENU_CARDS_PARENT,
          title: item.title,
          contexts: ['editable', 'page'],
        });
      }

      chrome.contextMenus.create({
        id: 'afb-sep-random-card',
        parentId: MENU_CARDS_PARENT,
        type: 'separator',
        contexts: ['editable', 'page'],
      });
      chrome.contextMenus.create({
        id: MENU_CARD_RANDOM,
        parentId: MENU_CARDS_PARENT,
        title: tr(lang, 'Sinh thẻ Luhn ngẫu nhiên + ZIP', 'Generate random Luhn card + ZIP'),
        contexts: ['editable', 'page'],
      });
    }

    chrome.contextMenus.create({
      id: MENU_BIND_PARENT,
      parentId: MENU_ROOT,
      title: tr(lang, 'Gán ô đang chọn với trường', 'Bind field to type'),
      contexts: ['editable'],
    });

    for (const kind of BINDABLE_FIELD_KINDS) {
      chrome.contextMenus.create({
        id: `${MENU_BIND_PREFIX}${kind}`,
        parentId: MENU_BIND_PARENT,
        title: getFieldLabel(kind, lang),
        contexts: ['editable'],
      });
    }

    chrome.contextMenus.create({
      id: 'afb-sep-bind-clear',
      parentId: MENU_BIND_PARENT,
      type: 'separator',
      contexts: ['editable'],
    });
    chrome.contextMenus.create({
      id: `${MENU_BIND_PREFIX}clear`,
      parentId: MENU_BIND_PARENT,
      title: tr(lang, 'Gỡ gán thủ công trên ô này', 'Clear manual field binding'),
      contexts: ['editable'],
    });

    chrome.contextMenus.create({
      id: 'afb-sep-bottom',
      parentId: MENU_ROOT,
      type: 'separator',
      contexts: ['editable', 'page'],
    });

    chrome.contextMenus.create({
      id: MENU_TOGGLE_XRAY,
      parentId: MENU_ROOT,
      title: tr(lang, 'Soi nhận diện trường trên trang (Alt+Shift+I)', 'Inspect page fields with X-Ray (Alt+Shift+I)'),
      contexts: ['editable', 'page'],
    });

    chrome.contextMenus.create({
      id: MENU_CLEAR_FORM,
      parentId: MENU_ROOT,
      title: tr(lang, 'Xoá trắng biểu mẫu hiện tại', 'Clear current form'),
      contexts: ['editable', 'page'],
    });

    chrome.contextMenus.create({
      id: MENU_CAPTURE,
      parentId: MENU_ROOT,
      title: tr(lang, 'Lưu biểu mẫu đang nhập thành hồ sơ', 'Save current form as profile'),
      contexts: ['editable', 'page'],
    });

    chrome.contextMenus.create({
      id: MENU_OPEN_STUDIO,
      parentId: MENU_ROOT,
      title: tr(lang, 'Mở Autofill Blanket Studio', 'Open Autofill Blanket Studio'),
      contexts: ['editable', 'page'],
    });
  });
}

async function sendToTab(tabId: number, message: ExtensionMessage): Promise<void> {
  try {
    await chrome.tabs.sendMessage(tabId, message);
  } catch {
    // Trang hệ thống (chrome://, edge://, Chrome Web Store) không cho phép nạp content script
  }
}

/**
 * Phát cùng một danh tính/thẻ kiểm thử FakeXYZ đồng nhất tới toàn bộ frame trên tab
 * (giúp Stripe Elements / Braintree / Adyen chia tách nhiều iframe nhận khớp 100% cùng một thẻ).
 */
async function broadcastCoordinatedSample(tab: chrome.tabs.Tab): Promise<void> {
  if (!tab.id) return;
  const state = await loadState();
  const hostname = extractTabHostname(tab);
  const samplePayload = generateSamplePersona(hostname, state.sampleSettings);
  await sendToTab(tab.id, { type: 'FILL_SAMPLE_FORM', samplePayload });
}

async function broadcastCoordinatedCard(
  tab: chrome.tabs.Tab,
  scenario?: PaymentScenarioId,
): Promise<void> {
  if (!tab.id) return;
  const state = await loadState();
  const hostname = extractTabHostname(tab);
  const samplePayload = generateSamplePersona(hostname, state.sampleSettings);
  const defaultProfile = state.profiles.find((p) => p.isDefault) ?? state.profiles[0];
  const holderName =
    state.sampleSettings.locale === 'vi'
      ? defaultProfile?.fields.fullName || samplePayload.fields.fullName
      : samplePayload.fields.fullName;

  const cardPayload = scenario
    ? buildScenarioSandboxCard(scenario, holderName)
    : generateLuhnSandboxCard(state.sampleSettings.defaultCardBrand, holderName);

  await sendToTab(tab.id, {
    type: 'FILL_PAYMENT_CARD',
    scenario,
    cardPayload,
    samplePayload,
  });
}

chrome.runtime.onInstalled.addListener(() => {
  void loadState().then((s) => setupContextMenus(s));
});

chrome.runtime.onStartup.addListener(() => {
  void loadState().then((s) => setupContextMenus(s));
});

subscribeStateChange((nextState) => {
  void setupContextMenus(nextState);
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  const menuId = String(info.menuItemId);
  if (menuId === MENU_OPEN_STUDIO) {
    void chrome.runtime.openOptionsPage();
    return;
  }
  if (!tab?.id) return;

  if (menuId.startsWith(MENU_PROFILE_PREFIX)) {
    const profileId = menuId.slice(MENU_PROFILE_PREFIX.length);
    void sendToTab(tab.id, { type: 'FILL_ACTIVE_FORM', profileId });
    return;
  }

  if (menuId === MENU_FILL_SAMPLE) {
    void broadcastCoordinatedSample(tab);
    return;
  }

  if (menuId === MENU_FILL_AI) {
    void sendToTab(tab.id, { type: 'AI_FILL_TRIGGER' });
    return;
  }

  if (menuId === MENU_CARD_RANDOM) {
    void broadcastCoordinatedCard(tab);
    return;
  }

  if (menuId.startsWith(MENU_CARD_PREFIX)) {
    const scenario = menuId.slice(MENU_CARD_PREFIX.length) as PaymentScenarioId;
    void broadcastCoordinatedCard(tab, scenario);
    return;
  }

  if (menuId.startsWith(MENU_BIND_PREFIX)) {
    const targetKind = menuId.slice(MENU_BIND_PREFIX.length) as StandardFieldKind | 'clear';
    void sendToTab(tab.id, { type: 'BIND_CONTEXT_FIELD', targetKind });
    return;
  }

  if (menuId === MENU_TOGGLE_XRAY) {
    void sendToTab(tab.id, { type: 'TOGGLE_XRAY_MODE' });
    return;
  }

  if (menuId === MENU_CLEAR_FORM) {
    void sendToTab(tab.id, { type: 'CLEAR_ACTIVE_FORM' });
    return;
  }

  if (menuId === MENU_CAPTURE) {
    void sendToTab(tab.id, { type: 'CAPTURE_ACTIVE_FORM' });
  }
});

chrome.commands.onCommand.addListener(async (command) => {
  const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!activeTab?.id) return;

  if (command === 'fill-active-form') {
    await sendToTab(activeTab.id, { type: 'TOGGLE_POPOVER' });
  } else if (command === 'fill-fakexyz-form') {
    await broadcastCoordinatedSample(activeTab);
  } else if (command === 'open-quick-palette') {
    await sendToTab(activeTab.id, { type: 'OPEN_SLASH_PALETTE' });
  } else if (command === 'toggle-xray-inspector') {
    await sendToTab(activeTab.id, { type: 'TOGGLE_XRAY_MODE' });
  }
});

chrome.runtime.onMessage.addListener((message: ExtensionMessage, sender, sendResponse) => {
  if (!message || typeof message !== 'object') return undefined;

  if (message.type === 'OPEN_OPTIONS') {
    if (message.tab && chrome.tabs?.create) {
      const targetUrl = chrome.runtime.getURL(`options.html#${encodeURIComponent(message.tab)}`);
      void chrome.tabs.create({ url: targetUrl });
    } else {
      void chrome.runtime.openOptionsPage();
    }
    return false;
  }

  if (message.type === 'UPDATE_BADGE' && sender.tab?.id !== undefined && chrome.action?.setBadgeText) {
    const tabId = sender.tab.id;
    const text = message.fillableCount > 0 ? String(Math.min(99, message.fillableCount)) : '';
    void chrome.action.setBadgeText({ tabId, text });
    if (text) {
      void chrome.action.setBadgeBackgroundColor({ tabId, color: '#141414' });
      if (chrome.action.setBadgeTextColor) {
        void chrome.action.setBadgeTextColor({ tabId, color: '#ffffff' });
      }
    }
    return false;
  }

  if (message.type === 'AI_TEST_CONNECTION') {
    void testAIConnection(message.aiSettings).then((res) => sendResponse(res));
    return true;
  }

  if (message.type === 'AI_FILL_REQUEST') {
    void (async () => {
      const state = await loadState();
      const hostname = message.snapshot.hostname || extractTabHostname(sender.tab);
      const profile =
        state.profiles.find((p) => p.id === message.profileId) ??
        state.profiles.find((p) => isDomainMatchedForProfile(p, hostname)) ??
        state.profiles.find((p) => p.isDefault) ??
        state.profiles[0] ??
        null;

      const screenshotDataUrl = state.aiSettings.captureScreenshot
        ? await captureCompressedTabScreenshot(sender.tab?.windowId)
        : null;

      const sandboxCard = state.sampleSettings.enablePaymentSandbox
        ? generateLuhnSandboxCard(
            state.sampleSettings.defaultCardBrand,
            profile?.fields.fullName || 'NGUYEN MINH KHOI',
          )
        : null;

      const result = await requestAIFillPlan(
        state.aiSettings,
        message.snapshot,
        {
          profile,
          includeProfileContext: state.aiSettings.includeProfileContext,
          locale: state.sampleSettings.locale,
          customInstruction: state.aiSettings.customInstruction,
          sandboxCard,
          enablePaymentSandbox: state.sampleSettings.enablePaymentSandbox,
        },
        screenshotDataUrl,
      );
      sendResponse(result);
    })();
    return true;
  }

  return undefined;
});
