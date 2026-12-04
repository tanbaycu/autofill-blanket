import { DEFAULT_STATE, STATE_VERSION, STORAGE_KEY } from './constants.js';
import type { ExtensionState, Profile, SiteFieldBinding, StandardFieldKind } from './types.js';

const LOCAL_CHANGE_EVENT = 'afb-local-storage-state-changed';

function hasChromeStorage(): boolean {
  return (
    typeof chrome !== 'undefined' &&
    typeof chrome.storage !== 'undefined' &&
    typeof chrome.storage.local !== 'undefined'
  );
}

const LEGACY_MODEL_UPGRADES: Record<string, string> = {
  'gemini-2.5-flash': 'gemini-3-flash-preview',
  'gemini-2.0-flash': 'gemini-3-flash-preview',
  'gpt-4o-mini': 'gpt-5-mini',
  'llama3.2-vision': 'qwen3-vl:8b',
};

function migrateLegacyModelId(rawModel: string | undefined): string {
  const clean = typeof rawModel === 'string' ? rawModel.trim() : '';
  if (!clean) return DEFAULT_STATE.aiSettings.model;
  return LEGACY_MODEL_UPGRADES[clean.toLowerCase()] ?? clean;
}

/**
 * Chuẩn hóa dữ liệu đọc từ bộ nhớ nhằm đảm bảo tương thích ngược khi nâng cấp cấu trúc state
 * và tránh lỗi runtime nếu người dùng nhập file JSON thiếu trường phụ.
 */
export function normalizeState(raw: unknown): ExtensionState {
  if (!raw || typeof raw !== 'object') {
    return structuredClone(DEFAULT_STATE);
  }

  const candidate = raw as Partial<ExtensionState>;
  const profiles: Profile[] =
    Array.isArray(candidate.profiles) && candidate.profiles.length > 0
      ? candidate.profiles.map((p, idx) => ({
          id: typeof p?.id === 'string' && p.id.trim() ? p.id : `profile-${idx + 1}`,
          name: typeof p?.name === 'string' && p.name.trim() ? p.name : `Hồ sơ ${idx + 1}`,
          subtitle: typeof p?.subtitle === 'string' ? p.subtitle : '',
          isDefault: Boolean(p?.isDefault),
          preferredDomains: Array.isArray(p?.preferredDomains)
            ? Array.from(
                new Set(
                  p.preferredDomains
                    .filter((d): d is string => typeof d === 'string')
                    .map(normalizeDomain)
                    .filter(Boolean),
                ),
              )
            : [],
          fields: p?.fields && typeof p.fields === 'object' ? { ...p.fields } : {},
          customFields: Array.isArray(p?.customFields)
            ? p.customFields.filter(
                (cf) => cf && typeof cf.label === 'string' && Array.isArray(cf.keywords),
              )
            : [],
          updatedAt: typeof p?.updatedAt === 'number' ? p.updatedAt : Date.now(),
        }))
      : structuredClone(DEFAULT_STATE.profiles);

  // Bảo đảm luôn có đúng một hồ sơ mặc định để phím tắt và nút điền nhanh hoạt động nhất quán
  if (!profiles.some((p) => p.isDefault)) {
    profiles[0].isDefault = true;
  }

  return {
    version: STATE_VERSION,
    profiles,
    sampleSettings: {
      ...DEFAULT_STATE.sampleSettings,
      ...(candidate.sampleSettings ?? {}),
      locale:
        candidate.sampleSettings?.locale === 'en'
          ? 'us'
          : candidate.sampleSettings?.locale &&
              ['vi', 'us', 'uk', 'jp'].includes(candidate.sampleSettings.locale)
            ? candidate.sampleSettings.locale
            : DEFAULT_STATE.sampleSettings.locale,
      enablePaymentSandbox:
        typeof candidate.sampleSettings?.enablePaymentSandbox === 'boolean'
          ? candidate.sampleSettings.enablePaymentSandbox
          : DEFAULT_STATE.sampleSettings.enablePaymentSandbox,
      defaultCardBrand:
        candidate.sampleSettings?.defaultCardBrand &&
        ['visa', 'mastercard', 'amex', 'jcb'].includes(candidate.sampleSettings.defaultCardBrand)
          ? candidate.sampleSettings.defaultCardBrand
          : DEFAULT_STATE.sampleSettings.defaultCardBrand,
      passwordLength: Math.min(
        32,
        Math.max(8, Number(candidate.sampleSettings?.passwordLength ?? DEFAULT_STATE.sampleSettings.passwordLength)),
      ),
    },
    aiSettings: {
      ...DEFAULT_STATE.aiSettings,
      ...(candidate.aiSettings ?? {}),
      enabled: Boolean(candidate.aiSettings?.enabled ?? DEFAULT_STATE.aiSettings.enabled),
      provider:
        candidate.aiSettings?.provider === 'openai' || candidate.aiSettings?.provider === 'gemini'
          ? candidate.aiSettings.provider
          : DEFAULT_STATE.aiSettings.provider,
      apiKey: typeof candidate.aiSettings?.apiKey === 'string' ? candidate.aiSettings.apiKey.trim() : '',
      baseUrl:
        typeof candidate.aiSettings?.baseUrl === 'string' && candidate.aiSettings.baseUrl.trim()
          ? candidate.aiSettings.baseUrl.trim()
          : DEFAULT_STATE.aiSettings.baseUrl,
      model: migrateLegacyModelId(candidate.aiSettings?.model),
      captureScreenshot:
        typeof candidate.aiSettings?.captureScreenshot === 'boolean'
          ? candidate.aiSettings.captureScreenshot
          : DEFAULT_STATE.aiSettings.captureScreenshot,
      includeProfileContext:
        typeof candidate.aiSettings?.includeProfileContext === 'boolean'
          ? candidate.aiSettings.includeProfileContext
          : DEFAULT_STATE.aiSettings.includeProfileContext,
      customInstruction:
        typeof candidate.aiSettings?.customInstruction === 'string'
          ? candidate.aiSettings.customInstruction
          : '',
    },
    settings: {
      ...DEFAULT_STATE.settings,
      ...(candidate.settings ?? {}),
      preserveExistingValues:
        typeof candidate.settings?.preserveExistingValues === 'boolean'
          ? candidate.settings.preserveExistingValues
          : DEFAULT_STATE.settings.preserveExistingValues,
      promptSaveOnSubmit:
        typeof candidate.settings?.promptSaveOnSubmit === 'boolean'
          ? candidate.settings.promptSaveOnSubmit
          : DEFAULT_STATE.settings.promptSaveOnSubmit,
      uiLanguage: candidate.settings?.uiLanguage === 'en' ? 'en' : 'vi',
      disabledDomains: Array.isArray(candidate.settings?.disabledDomains)
        ? Array.from(new Set(candidate.settings.disabledDomains.map(normalizeDomain).filter(Boolean)))
        : [],
      autoFillDomains: Array.isArray(candidate.settings?.autoFillDomains)
        ? Array.from(new Set(candidate.settings.autoFillDomains.map(normalizeDomain).filter(Boolean)))
        : [],
      siteBindings: Array.isArray(candidate.settings?.siteBindings)
        ? candidate.settings.siteBindings
            .filter(
              (b): b is SiteFieldBinding =>
                Boolean(
                  b &&
                    typeof b.hostname === 'string' &&
                    typeof b.selectorKey === 'string' &&
                    typeof b.targetKind === 'string' &&
                    b.hostname.trim() &&
                    b.selectorKey.trim(),
                ),
            )
            .map((b, idx) => ({
              id: typeof b.id === 'string' && b.id.trim() ? b.id : `bind-${idx + 1}`,
              hostname: normalizeDomain(b.hostname),
              selectorKey: b.selectorKey.trim(),
              fieldLabel: typeof b.fieldLabel === 'string' ? b.fieldLabel.trim() : b.selectorKey.trim(),
              targetKind: b.targetKind as StandardFieldKind,
              createdAt: typeof b.createdAt === 'number' ? b.createdAt : Date.now(),
            }))
        : [],
    },
  };
}

export function normalizeDomain(hostname: string): string {
  return hostname.trim().toLowerCase().replace(/^www\./, '');
}

export function isDomainDisabled(state: ExtensionState, hostname: string): boolean {
  const clean = normalizeDomain(hostname);
  if (!clean) return false;
  return state.settings.disabledDomains.some((domain) => domain === clean);
}

export function isAutoFillOnLoadEnabled(state: ExtensionState, hostname: string): boolean {
  const clean = normalizeDomain(hostname);
  if (!clean) return false;
  return state.settings.autoFillDomains.some((domain) => domain === clean);
}

/**
 * Kiểm tra hồ sơ có được ghim ưu tiên cho tên miền hiện tại (khớp chính xác hoặc tên miền con,
 * ví dụ: app.github.com khớp với github.com).
 */
export function isDomainMatchedForProfile(profile: Profile, hostname: string): boolean {
  const clean = normalizeDomain(hostname);
  if (!clean || !Array.isArray(profile.preferredDomains) || profile.preferredDomains.length === 0) {
    return false;
  }
  return profile.preferredDomains.some((rawDomain) => {
    const target = normalizeDomain(rawDomain);
    if (!target) return false;
    return clean === target || clean.endsWith(`.${target}`);
  });
}

/**
 * Đọc trạng thái thống nhất: ưu tiên chrome.storage.local trong Extension,
 * tự động fallback sang localStorage khi người dùng mở trang Playground trực tiếp qua HTTP.
 */
export async function loadState(): Promise<ExtensionState> {
  if (hasChromeStorage()) {
    try {
      const result = await chrome.storage.local.get(STORAGE_KEY);
      if (result && result[STORAGE_KEY]) {
        return normalizeState(result[STORAGE_KEY]);
      }
      const initial = structuredClone(DEFAULT_STATE);
      await chrome.storage.local.set({ [STORAGE_KEY]: initial });
      return initial;
    } catch {
      return structuredClone(DEFAULT_STATE);
    }
  }

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const initial = structuredClone(DEFAULT_STATE);
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(initial));
      return initial;
    }
    return normalizeState(JSON.parse(raw));
  } catch {
    return structuredClone(DEFAULT_STATE);
  }
}

export async function saveState(state: ExtensionState): Promise<ExtensionState> {
  const normalized = normalizeState(state);

  if (hasChromeStorage()) {
    await chrome.storage.local.set({ [STORAGE_KEY]: normalized });
    return normalized;
  }

  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
    window.dispatchEvent(new CustomEvent(LOCAL_CHANGE_EVENT, { detail: normalized }));
  } catch {
    // Bỏ qua nếu môi trường chặn localStorage (ví dụ iframe sandbox nghiêm ngặt)
  }
  return normalized;
}

export async function setDomainDisabled(hostname: string, disabled: boolean): Promise<ExtensionState> {
  const state = await loadState();
  const clean = normalizeDomain(hostname);
  if (!clean) return state;

  const set = new Set(state.settings.disabledDomains);
  if (disabled) {
    set.add(clean);
  } else {
    set.delete(clean);
  }
  state.settings.disabledDomains = Array.from(set).sort();
  return saveState(state);
}

export async function setDomainAutoFillOnLoad(hostname: string, enabled: boolean): Promise<ExtensionState> {
  const state = await loadState();
  const clean = normalizeDomain(hostname);
  if (!clean) return state;

  const set = new Set(state.settings.autoFillDomains);
  if (enabled) {
    set.add(clean);
  } else {
    set.delete(clean);
  }
  state.settings.autoFillDomains = Array.from(set).sort();
  return saveState(state);
}

/**
 * Đăng ký lắng nghe thay đổi state để đồng bộ tức thì giữa trang Studio, Popup và Content Script trên mọi tab.
 */
export function subscribeStateChange(listener: (state: ExtensionState) => void): () => void {
  const cleanups: Array<() => void> = [];

  if (hasChromeStorage() && chrome.storage.onChanged) {
    const onChromeChanged = (
      changes: Record<string, chrome.storage.StorageChange>,
      areaName: string,
    ) => {
      if (areaName === 'local' && changes[STORAGE_KEY]?.newValue) {
        listener(normalizeState(changes[STORAGE_KEY].newValue));
      }
    };
    chrome.storage.onChanged.addListener(onChromeChanged);
    cleanups.push(() => chrome.storage.onChanged.removeListener(onChromeChanged));
  }

  if (typeof window !== 'undefined') {
    const onLocalCustom = (event: Event) => {
      const custom = event as CustomEvent<ExtensionState>;
      if (custom.detail) {
        listener(normalizeState(custom.detail));
      }
    };
    const onStorageEvent = (event: StorageEvent) => {
      if (event.key === STORAGE_KEY && event.newValue) {
        try {
          listener(normalizeState(JSON.parse(event.newValue)));
        } catch {
          // Bỏ qua dữ liệu không hợp lệ
        }
      }
    };
    window.addEventListener(LOCAL_CHANGE_EVENT, onLocalCustom);
    window.addEventListener('storage', onStorageEvent);
    cleanups.push(() => {
      window.removeEventListener(LOCAL_CHANGE_EVENT, onLocalCustom);
      window.removeEventListener('storage', onStorageEvent);
    });
  }

  return () => {
    for (const fn of cleanups) fn();
  };
}
