import { generateSamplePersona } from '../shared/generator.js';
import { applySelectorTranslations, POPUP_TRANSLATIONS, tr } from '../shared/i18n.js';
import { expandDynamicMacros } from '../shared/macroEngine.js';
import { buildPresetSandboxCard } from '../shared/paymentGenerator.js';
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
const popupLangToggleBtn = document.getElementById('popup-lang-toggle') as HTMLButtonElement;
const siteSwitchBtn = document.getElementById('site-enabled') as HTMLButtonElement;
const siteAutoLoadSwitchBtn = document.getElementById('site-autoload-enabled') as HTMLButtonElement;
const siteHostnameEl = document.getElementById('site-hostname') as HTMLSpanElement;
const siteBadgeEl = document.getElementById('site-badge') as HTMLSpanElement;
const siteStatusEl = document.getElementById('site-status') as HTMLSpanElement;
const fillDefaultBtn = document.getElementById('btn-fill-default') as HTMLButtonElement;
const fillSampleBtn = document.getElementById('btn-fill-sample') as HTMLButtonElement;
const aiFillBtn = document.getElementById('btn-ai-fill') as HTMLButtonElement;
const aiFillLabelEl = document.getElementById('btn-ai-fill-label') as HTMLSpanElement;
const toggleXrayBtn = document.getElementById('btn-toggle-xray') as HTMLButtonElement;
const toggleXrayLabelEl = document.getElementById('btn-toggle-xray-label') as HTMLSpanElement;
const captureFormBtn = document.getElementById('btn-capture-form') as HTMLButtonElement;
const profileListEl = document.getElementById('profile-list') as HTMLDivElement;
const profileCountEl = document.getElementById('profile-count') as HTMLSpanElement;
const quickCopyChipsEl = document.getElementById('quick-copy-chips') as HTMLDivElement;
const openStudioBtn = document.getElementById('btn-open-studio') as HTMLButtonElement;
const regionPills = Array.from(document.querySelectorAll<HTMLButtonElement>('.region-pill'));

let state: ExtensionState;
let activeTabId: number | null = null;
let currentHostname = '';
let pageHasPaymentFields = false;
let lastPageStatus: PageStatusResponse | null = null;
let isSupportedWebTab = true;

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
  const lang = state.settings.uiLanguage;
  if (!isSupportedWebTab) {
    siteBadgeEl.className = 'ui-badge ui-badge-neutral';
    siteBadgeEl.textContent = tr(lang, 'Không hỗ trợ', 'Unsupported');
    return;
  }
  if (!state.settings.enabled) {
    siteBadgeEl.className = 'ui-badge ui-badge-neutral';
    siteBadgeEl.textContent = tr(lang, 'Đã tắt', 'Off');
    return;
  }
  if (isActiveOnSite) {
    siteBadgeEl.className = 'ui-badge ui-badge-success';
    siteBadgeEl.textContent = tr(lang, 'Đang bật', 'Active');
  } else {
    siteBadgeEl.className = 'ui-badge ui-badge-neutral';
    siteBadgeEl.textContent = tr(lang, 'Tạm tắt', 'Muted');
  }
}

function syncPopupSiteText(): void {
  const lang = state.settings.uiLanguage;
  if (!isSupportedWebTab) {
    siteHostnameEl.textContent = tr(lang, 'Trang hệ thống trình duyệt', 'Browser internal page');
    siteStatusEl.textContent = tr(
      lang,
      'Chỉ hoạt động trên trang web http/https',
      'Available on http/https websites only',
    );
    return;
  }
  if (activeTabId === null) {
    siteStatusEl.textContent = tr(
      lang,
      'Phát hiện 4 ô có thể điền (chế độ xem trước)',
      '4 fillable fields detected (preview mode)',
    );
    return;
  }
  if (lastPageStatus) {
    if (lastPageStatus.xrayActive) {
      toggleXrayLabelEl.textContent = tr(
        lang,
        'Tắt chế độ soi X-Ray trên trang',
        'Disable page X-Ray inspector',
      );
    }
    if (lastPageStatus.fillableCount > 0) {
      siteStatusEl.textContent = pageHasPaymentFields
        ? tr(
            lang,
            `Phát hiện ${lastPageStatus.fillableCount} ô (gồm thẻ kiểm thử FakeXYZ)`,
            `${lastPageStatus.fillableCount} fields detected (incl. FakeXYZ cards)`,
          )
        : tr(
            lang,
            `Phát hiện ${lastPageStatus.fillableCount} ô có thể điền`,
            `${lastPageStatus.fillableCount} fillable fields detected`,
          );
    } else {
      siteStatusEl.textContent = tr(
        lang,
        'Chưa thấy biểu mẫu hiển thị',
        'No visible form detected yet',
      );
    }
  } else {
    siteStatusEl.textContent = tr(
      lang,
      'Tải lại trang để kích hoạt tiện ích',
      'Reload page to activate extension',
    );
  }
}

function applyPopupLanguage(): void {
  const lang = state.settings.uiLanguage;
  document.documentElement.lang = lang;
  popupLangToggleBtn.textContent = lang === 'en' ? 'VI' : 'EN';
  applySelectorTranslations(document, lang, POPUP_TRANSLATIONS);
  syncRegionPills();
  syncSiteBadge(state.settings.enabled && !isDomainDisabled(state, currentHostname));
  syncPopupSiteText();
  renderProfiles();
}

function renderQuickCopyVault(): void {
  const lang = state.settings.uiLanguage;
  const activeProfile =
    state.profiles.find((p) => isDomainMatchedForProfile(p, currentHostname)) ??
    state.profiles.find((p) => p.isDefault) ??
    state.profiles[0];
  const expand = (val?: string) => expandDynamicMacros((val ?? '').trim(), currentHostname);

  const entries: Array<{ label: string; value: string }> = [];
  if (activeProfile) {
    const email = expand(activeProfile.fields.email);
    const phone = expand(activeProfile.fields.phone);
    const fullAddr = [
      expand(activeProfile.fields.address),
      expand(activeProfile.fields.ward),
      expand(activeProfile.fields.district),
      expand(activeProfile.fields.city),
    ]
      .filter(Boolean)
      .join(', ');
    const taxId = expand(activeProfile.fields.taxId);
    const identityId = expand(activeProfile.fields.identityId);

    if (email) entries.push({ label: 'Email', value: email });
    if (phone) entries.push({ label: tr(lang, 'SĐT', 'Phone'), value: phone });
    if (fullAddr) entries.push({ label: tr(lang, 'Địa chỉ', 'Address'), value: fullAddr });
    if (taxId) entries.push({ label: tr(lang, 'MST', 'Tax ID'), value: taxId });
    if (identityId) entries.push({ label: tr(lang, 'CCCD', 'ID No.'), value: identityId });
  }
  if (state.sampleSettings.enablePaymentSandbox) {
    const visa = buildPresetSandboxCard('visa', activeProfile?.fields.fullName);
    entries.push({ label: tr(lang, 'Thẻ 4242', 'Card 4242'), value: visa.formattedNumber });
  }

  const frag = document.createDocumentFragment();
  for (const item of entries) {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'quick-copy-chip';
    chip.textContent = item.label;
    chip.title = `${tr(lang, 'Sao chép', 'Copy')}: ${item.value}`;
    chip.addEventListener('click', () => {
      if (navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(item.value).catch(() => {});
      }
      chip.dataset.copied = 'true';
      chip.textContent = tr(lang, 'Đã chép', 'Copied');
      window.setTimeout(() => {
        delete chip.dataset.copied;
        chip.textContent = item.label;
      }, 1100);
    });
    frag.appendChild(chip);
  }
  quickCopyChipsEl.replaceChildren(frag);
}

function renderProfiles(): void {
  profileCountEl.textContent = String(state.profiles.length);
  const fragment = document.createDocumentFragment();

  for (const profile of state.profiles) {
    const isPinned = Boolean(currentHostname && isDomainMatchedForProfile(profile, currentHostname));
    const btn = document.createElement('div');
    btn.className = 'profile-row';
    btn.setAttribute('role', 'radio');
    btn.setAttribute('tabindex', '0');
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

    const emailText = profile.fields.email || profile.fields.username || 'Chưa có thông tin';
    const sub = createSmartEmailElement(emailText);

    info.append(nameLine, sub);
    btn.append(avatar, info);

    if (currentHostname) {
      const lang = state.settings.uiLanguage;
      const pinBtn = document.createElement('button');
      pinBtn.type = 'button';
      pinBtn.className = 'profile-pin-btn';
      pinBtn.setAttribute('aria-pressed', String(isPinned));
      pinBtn.title = isPinned
        ? tr(lang, `Bỏ ghim khỏi ${currentHostname}`, `Unpin from ${currentHostname}`)
        : tr(lang, `Ghim ưu tiên hồ sơ này trên ${currentHostname}`, `Pin this profile to ${currentHostname}`);
      pinBtn.textContent = isPinned ? tr(lang, 'Đã ghim', 'Pinned') : tr(lang, 'Ghim', 'Pin');
      pinBtn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const cleanHost = normalizeDomain(currentHostname);
        const existing = new Set((profile.preferredDomains ?? []).map(normalizeDomain));
        if (isPinned) {
          existing.delete(cleanHost);
        } else {
          existing.add(cleanHost);
        }
        state.profiles = state.profiles.map((p) =>
          p.id === profile.id ? { ...p, preferredDomains: Array.from(existing) } : p,
        );
        state = await saveState(state);
        renderProfiles();
      });
      btn.appendChild(pinBtn);
    }

    btn.insertAdjacentHTML('beforeend', CHECK_ICON_SVG);

    const selectProfile = async () => {
      state.profiles = state.profiles.map((p) => ({
        ...p,
        isDefault: p.id === profile.id,
      }));
      state = await saveState(state);
      renderProfiles();
    };

    btn.addEventListener('click', () => {
      void selectProfile();
    });
    btn.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        void selectProfile();
      }
    });

    fragment.appendChild(btn);
  }

  profileListEl.replaceChildren(fragment);
  renderQuickCopyVault();
}

function syncRegionPills(): void {
  const lang = state.settings.uiLanguage;
  const activeLocale = state.sampleSettings.locale === 'en' ? 'us' : state.sampleSettings.locale;
  for (const pill of regionPills) {
    pill.setAttribute('aria-checked', String(pill.dataset.locale === activeLocale));
  }
  aiFillLabelEl.textContent = state.aiSettings.enabled
    ? tr(
        lang,
        `Điền bằng AI Vision (${state.aiSettings.model})`,
        `Fill with AI Vision (${state.aiSettings.model})`,
      )
    : tr(lang, 'Cấu hình AI Vision (Đọc giao diện)', 'Configure AI Vision (Page Context)');
}

async function init(): Promise<void> {
  initScrollbarAutohide();
  state = await loadState();
  applyDocumentTheme(state.settings.theme);

  popupLangToggleBtn.addEventListener('click', async () => {
    state.settings.uiLanguage = state.settings.uiLanguage === 'en' ? 'vi' : 'en';
    state = await saveState(state);
    applyPopupLanguage();
  });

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
      renderProfiles();

      const pageStatus = await sendTabMessage<PageStatusResponse>({ type: 'GET_PAGE_STATUS' });
      lastPageStatus = pageStatus;
      pageHasPaymentFields = Boolean(pageStatus?.hasPaymentFields);
      applyPopupLanguage();
    } else {
      isSupportedWebTab = false;
      siteSwitchBtn.disabled = true;
      siteAutoLoadSwitchBtn.disabled = true;
      fillDefaultBtn.disabled = true;
      fillSampleBtn.disabled = true;
      toggleXrayBtn.disabled = true;
      captureFormBtn.disabled = true;
      applyPopupLanguage();
    }
  } else {
    currentHostname = 'all4vn.id.vn';
    siteHostnameEl.textContent = currentHostname;
    siteAutoLoadSwitch.setChecked(isAutoFillOnLoadEnabled(state, currentHostname));
    applyPopupLanguage();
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

  toggleXrayBtn.addEventListener('click', async () => {
    await sendTabMessage({ type: 'TOGGLE_XRAY_MODE' });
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
