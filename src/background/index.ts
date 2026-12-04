import { loadState } from '../shared/storage.js';
import type { ExtensionMessage } from '../shared/types.js';

const MENU_FILL_DEFAULT = 'afb-fill-default';
const MENU_FILL_SAMPLE = 'afb-fill-sample';
const MENU_OPEN_STUDIO = 'afb-open-studio';

function setupContextMenus(): void {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: MENU_FILL_DEFAULT,
      title: 'Điền biểu mẫu bằng hồ sơ mặc định',
      contexts: ['editable', 'page'],
    });
    chrome.contextMenus.create({
      id: MENU_FILL_SAMPLE,
      title: 'Điền dữ liệu mẫu ngẫu nhiên',
      contexts: ['editable', 'page'],
    });
    chrome.contextMenus.create({
      id: MENU_OPEN_STUDIO,
      title: 'Mở Auto-Fill Blanket Studio',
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

chrome.runtime.onInstalled.addListener(() => {
  void loadState();
  setupContextMenus();
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === MENU_OPEN_STUDIO) {
    void chrome.runtime.openOptionsPage();
    return;
  }
  if (!tab?.id) return;

  if (info.menuItemId === MENU_FILL_DEFAULT) {
    void sendToTab(tab.id, { type: 'FILL_ACTIVE_FORM' });
  } else if (info.menuItemId === MENU_FILL_SAMPLE) {
    void sendToTab(tab.id, { type: 'FILL_SAMPLE_FORM' });
  }
});

chrome.commands.onCommand.addListener(async (command) => {
  if (command !== 'fill-active-form') return;
  const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (activeTab?.id) {
    await sendToTab(activeTab.id, { type: 'TOGGLE_POPOVER' });
  }
});

chrome.runtime.onMessage.addListener((message: ExtensionMessage) => {
  if (message && message.type === 'OPEN_OPTIONS') {
    void chrome.runtime.openOptionsPage();
  }
});
