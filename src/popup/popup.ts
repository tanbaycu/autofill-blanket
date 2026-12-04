import { generateSamplePersona } from '../shared/generator.js';
import {
  isAutoFillOnLoadEnabled,
  isDomainDisabled,
  isDomainMatchedForProfile,
  loadState,
  normalizeDomain,
  saveState,
  setDomainAutoFillOnLoad,
  setDomainDisabled,
} from '../shared/storage.js';
import type {
  ExtensionMessage,
  ExtensionState,
  PageStatusResponse,
  SampleLocale,
} from '../shared/types.js';
import {
  applyDocumentTheme,
  bindSwitch,
  createAvatarElement,
  createSmartEmailElement,
  initScrollbarAutohide,
} from '../shared/uiControls.js';

const globalSwitchBtn = document.getElementById('global-enabled') as HTMLButtonElement;
const siteSwitchBtn = document.getElementById('site-enabled') as HTMLButtonElement;
const siteAutoLoadSwitchBtn = document.getElementById('site-autoload-enabled') as HTMLButtonElement;
const siteHostnameEl = document.getElementById('site-hostname') as HTMLSpanElement;
const siteBadgeEl = document.getElementById('site-badge') as HTMLSpanElement;
const siteStatusEl = document.getElementById('site-status') as HTMLSpanElement;
const fillDefaultBtn = document.getElementById('btn-fill-default') as HTMLButtonElement;
const fillSampleBtn = document.getElementById('btn-fill-sample') as HTMLButtonElement;
const aiFillBtn = document.getElementById('btn-ai-fill') as HTMLButtonElement;
const aiFillLabelEl = document.getElementById('btn-ai-fill-label') as HTMLSpanElement;
const captureFormBtn = document.getElementById('btn-capture-form') as HTMLButtonElement;
const profileListEl = document.getElementById('profile-list') as HTMLDivElement;
const profileCountEl = document.getElementById('profile-count') as HTMLSpanElement;
const openStudioBtn = document.getElementById('btn-open-studio') as HTMLButtonElement;
const regionPills = Array.from(document.querySelectorAll<HTMLButtonElement>('.region-pill'));

let state: ExtensionState;
let activeTabId: number | null = null;
let currentHostname = '';
let pageHasPaymentFields = false;

const CHECK_ICON_SVG =
  '<svg class="profile-row-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>';

async function sendTabMessage<T>(message: ExtensionMessage): Promise<T | null> {
  if (activeTabId === null || typeof chrome === 'undefined' || !chrome.tabs?.sendMessage) {
    return null;
  }
  try {
    return (await chrome.tabs.sendMessage(activeTabId, message)) as T;
  } catch {
    return null;
  }
}

function syncSiteBadge(isActiveOnSite: boolean): void {
  if (!state.settings.enabled) {
    siteBadgeEl.className = 'ui-badge ui-badge-neutral';
    siteBadgeEl.textContent = 'Đã tắt';
    return;
  }
  if (isActiveOnSite) {
    siteBadgeEl.className = 'ui-badge ui-badge-success';
    siteBadgeEl.textContent = 'Đang bật';
  } else {
    siteBadgeEl.className = 'ui-badge ui-badge-neutral';
    siteBadgeEl.textContent = 'Tạm tắt';
  }
}

function renderProfiles(): void {
  profileCountEl.textContent = String(state.profiles.length);
  const fragment = document.createDocumentFragment();

  for (const profile of state.profiles) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'profile-row';
    btn.setAttribute('role', 'radio');
    btn.setAttribute('aria-checked', String(profile.isDefault));

    const avatar = createAvatarElement(
      profile.id,
      profile.fields.fullName || profile.name,
      profile.fields.email || profile.name,
      'sm',
    );

    const info = document.createElement('div');
    info.className = 'profile-row-info';

    const nameLine = document.createElement('div');
    nameLine.className = 'profile-row-name-line';

    const name = document.createElement('div');
    name.className = 'profile-row-name';
    name.textContent = profile.name;
    nameLine.appendChild(name);

    if (currentHostname && isDomainMatchedForProfile(profile, currentHostname)) {
      const tag = document.createElement('span');
      tag.className = 'profile-domain-tag';
      tag.textContent = 'Theo trang';
      nameLine.appendChild(tag);
    }

    const emailText = profile.fields.email || profile.fields.username || 'Chưa có thông tin';
    const sub = createSmartEmailElement(emailText);

    info.append(nameLine, sub);
    btn.append(avatar, info);
    btn.insertAdjacentHTML('beforeend', CHECK_ICON_SVG);

    btn.addEventListener('click', async () => {
      state.profiles = state.profiles.map((p) => ({
        ...p,
        isDefault: p.id === profile.id,
      }));
      state = await saveState(state);
      renderProfiles();
    });

    fragment.appendChild(btn);
  }

  profileListEl.replaceChildren(fragment);
}

function syncRegionPills(): void {
  const activeLocale = state.sampleSettings.locale === 'en' ? 'us' : state.sampleSettings.locale;
  for (const pill of regionPills) {
    pill.setAttribute('aria-checked', String(pill.dataset.locale === activeLocale));
  }
  aiFillLabelEl.textContent = state.aiSettings.enabled
    ? `Điền bằng AI Vision (${state.aiSettings.model})`
    : 'Cấu hình AI Vision (Đọc giao diện)';
}

async function init(): Promise<void> {
  initScrollbarAutohide();
  state = await loadState();
  applyDocumentTheme(state.settings.theme);
  syncRegionPills();

  for (const pill of regionPills) {
    pill.addEventListener('click', async () => {
      const nextLocale = pill.dataset.locale as SampleLocale | undefined;
      if (!nextLocale) return;
      state.sampleSettings.locale = nextLocale;
      state = await saveState(state);
      syncRegionPills();
    });
  }

  const globalSwitch = bindSwitch(globalSwitchBtn, state.settings.enabled, async (checked) => {
    state.settings.enabled = checked;
    state = await saveState(state);
    syncSiteBadge(checked && !isDomainDisabled(state, currentHostname));
  });

  const siteSwitch = bindSwitch(siteSwitchBtn, true, async (checked) => {
    if (!currentHostname) return;
    state = await setDomainDisabled(currentHostname, !checked);
    syncSiteBadge(checked);
  });

  const siteAutoLoadSwitch = bindSwitch(siteAutoLoadSwitchBtn, false, async (checked) => {
    if (!currentHostname) return;
    state = await setDomainAutoFillOnLoad(currentHostname, checked);
  });

  renderProfiles();

  if (typeof chrome !== 'undefined' && chrome.tabs?.query) {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.id && tab.url && /^https?:\/\//i.test(tab.url)) {
      activeTabId = tab.id;
      currentHostname = normalizeDomain(new URL(tab.url).hostname);
      const isEnabledOnSite = !isDomainDisabled(state, currentHostname);
      siteHostnameEl.textContent = currentHostname;
      siteSwitch.setChecked(isEnabledOnSite);
      siteAutoLoadSwitch.setChecked(isAutoFillOnLoadEnabled(state, currentHostname));
      syncSiteBadge(isEnabledOnSite);

      const pageStatus = await sendTabMessage<PageStatusResponse>({ type: 'GET_PAGE_STATUS' });
      if (pageStatus) {
        pageHasPaymentFields = Boolean(pageStatus.hasPaymentFields);
        if (pageStatus.fillableCount > 0) {
          siteStatusEl.textContent = pageHasPaymentFields
            ? `Phát hiện ${pageStatus.fillableCount} ô (gồm thẻ kiểm thử FakeXYZ)`
            : `Phát hiện ${pageStatus.fillableCount} ô có thể điền`;
        } else {
          siteStatusEl.textContent = 'Chưa thấy biểu mẫu hiển thị';
        }
      } else {
        siteStatusEl.textContent = 'Tải lại trang để kích hoạt tiện ích';
      }
    } else {
      siteHostnameEl.textContent = 'Trang hệ thống trình duyệt';
      siteStatusEl.textContent = 'Chỉ hoạt động trên trang web http/https';
      siteBadgeEl.className = 'ui-badge ui-badge-neutral';
      siteBadgeEl.textContent = 'Không hỗ trợ';
      siteSwitchBtn.disabled = true;
      siteAutoLoadSwitchBtn.disabled = true;
      fillDefaultBtn.disabled = true;
      fillSampleBtn.disabled = true;
      captureFormBtn.disabled = true;
    }
  } else {
    currentHostname = 'all4vn.id.vn';
    siteHostnameEl.textContent = currentHostname;
    siteStatusEl.textContent = 'Phát hiện 4 ô có thể điền (chế độ xem trước)';
    siteAutoLoadSwitch.setChecked(isAutoFillOnLoadEnabled(state, currentHostname));
    syncSiteBadge(state.settings.enabled);
    renderProfiles();
  }

  globalSwitch.setChecked(state.settings.enabled);

  fillDefaultBtn.addEventListener('click', async () => {
    const defaultProfile =
      state.profiles.find((p) => isDomainMatchedForProfile(p, currentHostname)) ??
      state.profiles.find((p) => p.isDefault) ??
      state.profiles[0];
    await sendTabMessage({
      type: 'FILL_ACTIVE_FORM',
      profileId: defaultProfile?.id,
    });
    window.close();
  });

  fillSampleBtn.addEventListener('click', async () => {
    const samplePayload = generateSamplePersona(currentHostname, state.sampleSettings);
    await sendTabMessage({ type: 'FILL_SAMPLE_FORM', samplePayload });
    window.close();
  });

  aiFillBtn.addEventListener('click', async () => {
    if (!state.aiSettings.enabled) {
      if (typeof chrome !== 'undefined' && chrome.tabs?.create) {
        const url = chrome.runtime.getURL('options.html#ai');
        void chrome.tabs.create({ url });
      } else {
        window.open('./options.html#ai', '_blank');
      }
      window.close();
      return;
    }
    await sendTabMessage({ type: 'AI_FILL_TRIGGER' });
    window.close();
  });

  captureFormBtn.addEventListener('click', async () => {
    const res = await sendTabMessage<{ saved?: boolean; count?: number; name?: string }>({
      type: 'CAPTURE_ACTIVE_FORM',
    });
    if (res?.saved) {
      state = await loadState();
      renderProfiles();
      siteStatusEl.textContent = `Đã lưu "${res.name}" (${res.count} trường)`;
    } else if (!activeTabId) {
      siteStatusEl.textContent = 'Mở trên trang web có biểu mẫu để lưu nhanh hồ sơ';
    }
  });

  openStudioBtn.addEventListener('click', () => {
    if (typeof chrome !== 'undefined' && chrome.runtime?.openOptionsPage) {
      void chrome.runtime.openOptionsPage();
    } else {
      window.open('./options.html', '_blank');
    }
  });
}

void init();
