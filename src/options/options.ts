import { classifyElement, extractElementSignals, isElementFillable } from '../detector/fieldClassifier.js';
import { isExplicitNewPasswordSignal } from '../detector/fieldPatterns.js';
import { DEFAULT_STATE, FIELD_LABELS_VI } from '../shared/constants.js';
import { buildDomainEmailAlias, generateSamplePersona } from '../shared/generator.js';
import {
  loadState,
  normalizeDomain,
  normalizeState,
  saveState,
  subscribeStateChange,
} from '../shared/storage.js';
import type {
  CardBrand,
  CustomFieldRule,
  ExtensionSettings,
  ExtensionState,
  Profile,
  SampleLocale,
  StandardFieldKind,
} from '../shared/types.js';
import {
  applyDocumentTheme,
  attachPasswordEyeButton,
  bindSwitch,
  createAvatarElement,
  createCustomSelect,
  createQuantityStepper,
  initScrollbarAutohide,
  isDarkActive,
  openConfirmDialog,
  type CustomSelectController,
} from '../shared/uiControls.js';
import {
  type PlaygroundFormId,
  type RenderedPlaygroundHandle,
  renderPlaygroundForm,
} from './playgroundForms.js';

const TAB_TITLES: Record<string, string> = {
  playground: 'Phòng thử nghiệm',
  profiles: 'Hồ sơ cá nhân',
  samples: 'Dữ liệu mẫu',
  domains: 'Ngoại lệ & Sao lưu',
};

const SUN_ICON_SVG =
  '<circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />';
const MOON_ICON_SVG = '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />';

const TX_FIELD_ICONS: Record<string, string> = {
  username:
    '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M5 20a7 7 0 0 1 14 0"/></svg>',
  email:
    '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/></svg>',
  password:
    '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect width="18" height="11" x="3" y="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>',
  skip:
    '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10"/><path d="m9 12 2 2 4-4"/></svg>',
  default:
    '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6"/><path d="M8 13h8"/><path d="M8 17h5"/></svg>',
};

let state: ExtensionState;
let selectedProfileId = '';
let activeTab = 'playground';
let activePlaygroundForm: PlaygroundFormId = 'register';
let playgroundHandle: RenderedPlaygroundHandle | null = null;
let expandedDiagFieldName: string | null = null;

// Shell, Sidebar & Header DOM
const pageHeadingEl = document.getElementById('page-heading') as HTMLHeadingElement;
const sidebarProfileCountEl = document.getElementById('sidebar-profile-count') as HTMLSpanElement;
const sidebarExportBtn = document.getElementById('btn-sidebar-export') as HTMLButtonElement;
const sidebarGuideBtn = document.getElementById('btn-sidebar-guide') as HTMLButtonElement;

const headerResetBtn = document.getElementById('btn-header-reset') as HTMLButtonElement;
const headerThemeBtn = document.getElementById('btn-theme-toggle') as HTMLButtonElement;
const themeToggleIcon = document.getElementById('theme-toggle-icon') as unknown as SVGSVGElement;
const headerSampleBtn = document.getElementById('btn-header-sample') as HTMLButtonElement;
const headerProfileBtn = document.getElementById('btn-header-profile') as HTMLButtonElement;
const headerProfileAvatarSlot = document.getElementById('header-profile-avatar') as HTMLSpanElement;

const allNavButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-tab]'));
const viewPanels = Array.from(document.querySelectorAll<HTMLElement>('.view-panel'));
const themeButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('.theme-btn'));

// Credor Hero & Playground DOM
const heroMetricValueEl = document.getElementById('hero-metric-value') as HTMLDivElement;
const heroAddBtn = document.getElementById('btn-hero-add') as HTMLButtonElement;
const heroSampleBtn = document.getElementById('btn-hero-sample') as HTMLButtonElement;
const heroFillBtn = document.getElementById('btn-hero-fill') as HTMLButtonElement;
const heroPastelCardsEl = document.getElementById('hero-pastel-cards') as HTMLDivElement;

const playgroundMount = document.getElementById('playground-form-mount') as HTMLDivElement;
const pgTelemetryEl = document.getElementById('pg-telemetry-summary') as HTMLParagraphElement;
const pgInspectorList = document.getElementById('pg-inspector-list') as HTMLUListElement;
const capturePlaygroundBtn = document.getElementById('btn-capture-playground') as HTMLButtonElement;
const resetPlaygroundBtn = document.getElementById('btn-reset-playground') as HTMLButtonElement;
const railFillBtn = document.getElementById('btn-rail-fill') as HTMLButtonElement;
const railPwdLenEl = document.getElementById('rail-pwd-len') as HTMLSpanElement;
const railAliasStatusEl = document.getElementById('rail-alias-status') as HTMLSpanElement;
const pgSegButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('.pg-seg-btn'));

// Profile Editor DOM
const profileStripEl = document.getElementById('studio-profile-list') as HTMLDivElement;
const addProfileBtn = document.getElementById('btn-add-profile') as HTMLButtonElement;
const editorAvatarSlot = document.getElementById('editor-avatar-slot') as HTMLSpanElement;
const editorTitleDisplay = document.getElementById('editor-title-display') as HTMLHeadingElement;
const editorSubtitleDisplay = document.getElementById('editor-subtitle-display') as HTMLParagraphElement;
const editNameInput = document.getElementById('edit-profile-name') as HTMLInputElement;
const editSubtitleInput = document.getElementById('edit-profile-subtitle') as HTMLInputElement;
const editDomainsInput = document.getElementById('edit-profile-domains') as HTMLInputElement;
const fillProfileSampleBtn = document.getElementById('btn-fill-profile-sample') as HTMLButtonElement;
const setDefaultBtn = document.getElementById('btn-set-default') as HTMLButtonElement;
const duplicateProfileBtn = document.getElementById('btn-duplicate-profile') as HTMLButtonElement;
const deleteProfileBtn = document.getElementById('btn-delete-profile') as HTMLButtonElement;
const pfPasswordInput = document.getElementById('pf-password') as HTMLInputElement;
const togglePwdBtn = document.getElementById('btn-toggle-pwd') as HTMLButtonElement;
const addCustomFieldBtn = document.getElementById('btn-add-custom-field') as HTMLButtonElement;
const customFieldsListEl = document.getElementById('custom-fields-list') as HTMLDivElement;
const saveProfileBtn = document.getElementById('btn-save-profile') as HTMLButtonElement;
const profileSaveStatusEl = document.getElementById('profile-save-status') as HTMLSpanElement;
const profileFieldInputs = Array.from(
  document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('#panel-profiles [data-field]'),
);

// Samples & Settings DOM
const cfgBaseEmail = document.getElementById('cfg-base-email') as HTMLInputElement;
const cfgAliasPreview = document.getElementById('cfg-alias-preview') as HTMLParagraphElement;
const cfgPwdQtyMount = document.getElementById('cfg-pwd-qty-mount') as HTMLDivElement;
const cfgLocaleMount = document.getElementById('cfg-locale-mount') as HTMLDivElement;
const cfgPaymentSandboxBtn = document.getElementById('cfg-payment-sandbox') as HTMLButtonElement;
const cfgCardBrandMount = document.getElementById('cfg-card-brand-mount') as HTMLDivElement;
const cfgSymbolsBtn = document.getElementById('cfg-symbols') as HTMLButtonElement;
const cfgCopyPwdBtn = document.getElementById('cfg-copy-pwd') as HTMLButtonElement;
const cfgAutoPopupBtn = document.getElementById('cfg-auto-popup') as HTMLButtonElement;
const cfgInlineIconBtn = document.getElementById('cfg-inline-icon') as HTMLButtonElement;
const cfgFillModeMount = document.getElementById('cfg-fill-mode-mount') as HTMLDivElement;
const settingsStatusEl = document.getElementById('settings-save-status') as HTMLParagraphElement;
const rerollPreviewBtn = document.getElementById('btn-reroll-preview') as HTMLButtonElement;
const samplePreviewCard = document.getElementById('sample-preview-card') as HTMLDivElement;

// Domains & Backup DOM
const domainInput = document.getElementById('domain-input') as HTMLInputElement;
const addDomainBtn = document.getElementById('btn-add-domain') as HTMLButtonElement;
const domainsListEl = document.getElementById('disabled-domains-list') as HTMLDivElement;
const exportJsonBtn = document.getElementById('btn-export-json') as HTMLButtonElement;
const importJsonBtn = document.getElementById('btn-import-json') as HTMLButtonElement;
const resetAllBtn = document.getElementById('btn-reset-all') as HTMLButtonElement;
const backupStatusEl = document.getElementById('backup-status') as HTMLParagraphElement;
const installGuideBox = document.getElementById('install-guide-box') as HTMLDivElement;

let localeSelectCtrl: CustomSelectController | null = null;
let cardBrandSelectCtrl: CustomSelectController | null = null;
let fillModeSelectCtrl: CustomSelectController | null = null;
let pwdQtyCtrl: { root: HTMLDivElement; setValue: (v: number) => void } | null = null;
let paymentSandboxSwitchCtrl: { setChecked: (next: boolean) => void } | null = null;
let symbolsSwitchCtrl: { setChecked: (next: boolean) => void } | null = null;
let copyPwdSwitchCtrl: { setChecked: (next: boolean) => void } | null = null;
let autoPopupSwitchCtrl: { setChecked: (next: boolean) => void } | null = null;
let inlineIconSwitchCtrl: { setChecked: (next: boolean) => void } | null = null;

function countProfileFilledFields(profile: Profile): number {
  const stdCount = Object.values(profile.fields).filter((val) => typeof val === 'string' && val.trim().length > 0).length;
  return stdCount + profile.customFields.filter((cf) => cf.value.trim().length > 0).length;
}

function switchTab(tabId: string): void {
  activeTab = tabId;
  pageHeadingEl.textContent = TAB_TITLES[tabId] ?? 'Auto-Fill Blanket';
  for (const btn of allNavButtons) {
    if (btn.dataset.tab === tabId) {
      btn.setAttribute('aria-current', 'page');
    } else {
      btn.removeAttribute('aria-current');
    }
  }
  for (const panel of viewPanels) {
    panel.hidden = panel.dataset.panel !== tabId;
  }
}

function getSelectedProfile(): Profile {
  return (
    state.profiles.find((p) => p.id === selectedProfileId) ??
    state.profiles.find((p) => p.isDefault) ??
    state.profiles[0]
  );
}

function getDefaultProfile(): Profile {
  return state.profiles.find((p) => p.isDefault) ?? state.profiles[0];
}

function syncThemeSwitcherUI(theme: ExtensionSettings['theme']): void {
  for (const btn of themeButtons) {
    btn.setAttribute('aria-checked', String(btn.dataset.themeChoice === theme));
  }
  applyDocumentTheme(theme);
  const darkNow = isDarkActive();
  themeToggleIcon.innerHTML = darkNow ? SUN_ICON_SVG : MOON_ICON_SVG;
  headerThemeBtn.title = darkNow ? 'Chuyển sang giao diện Sáng' : 'Chuyển sang giao diện Tối';
  headerThemeBtn.setAttribute('aria-label', headerThemeBtn.title);
}

function syncHeaderAndHeroMetrics(): void {
  const def = getDefaultProfile();
  sidebarProfileCountEl.textContent = String(state.profiles.length);

  if (def) {
    const fieldCount = countProfileFilledFields(def);
    heroMetricValueEl.textContent = `${state.profiles.length} hồ sơ · ${fieldCount} trường`;
    const av = createAvatarElement(
      def.id,
      def.fields.fullName || def.name,
      def.fields.email || def.name,
      'sm',
    );
    headerProfileAvatarSlot.replaceChildren(av);
    headerProfileBtn.title = `Hồ sơ mặc định: ${def.name}`;
  }

  railPwdLenEl.textContent = `${state.sampleSettings.passwordLength} ký tự`;
  const hasAlias = Boolean(buildDomainEmailAlias(state.sampleSettings.baseEmailForAlias, 'all4vn.id.vn'));
  railAliasStatusEl.textContent = hasAlias ? 'Sẵn sàng' : 'Chưa đặt';
}

/**
 * Dựng thẻ hồ sơ Pastel phẳng theo 3 sắc đặc trưng Credor Ref (#f1c4ef, #f2e0b5, #d0e4f3).
 * Chữ chính #141414 và chữ phụ #424242 đảm bảo tương phản >= 6.6:1 trên cả 3 nền pastel.
 */
function buildPastelProfileCard(
  profile: Profile,
  index: number,
  isSelected: boolean,
  roleType: 'radio' | 'option',
  onClick: () => void,
): HTMLButtonElement {
  const card = document.createElement('button');
  card.type = 'button';
  card.className = 'pastel-card';
  card.dataset.tone = String(index % 4);
  card.setAttribute('role', roleType);
  if (roleType === 'radio') {
    card.setAttribute('aria-checked', String(isSelected));
  } else {
    card.setAttribute('aria-selected', String(isSelected));
  }

  const top = document.createElement('div');
  top.className = 'pastel-card-top';

  const roleLabel = document.createElement('span');
  roleLabel.className = 'pastel-card-role';
  roleLabel.textContent = profile.name;
  roleLabel.title = profile.name;
  top.appendChild(roleLabel);

  if (profile.isDefault) {
    const tag = document.createElement('span');
    tag.className = 'pastel-card-tag';
    tag.textContent = 'Mặc định';
    top.appendChild(tag);
  }

  const mid = document.createElement('div');
  mid.className = 'pastel-card-mid';

  const prefix = document.createElement('span');
  prefix.className = 'pastel-card-prefix';
  prefix.textContent = '@';

  const handle = document.createElement('span');
  handle.className = 'pastel-card-handle';
  const rawHandle = profile.fields.username || profile.fields.email?.split('@')[0] || 'hoso';
  handle.textContent = rawHandle;
  handle.title = `@${rawHandle}`;
  mid.append(prefix, handle);

  const bottom = document.createElement('div');
  bottom.className = 'pastel-card-bottom';

  const fullName = document.createElement('span');
  fullName.className = 'pastel-card-fullname';
  fullName.textContent = profile.fields.fullName || profile.subtitle || 'Hồ sơ cá nhân';
  fullName.title = fullName.textContent;

  const meta = document.createElement('span');
  meta.className = 'pastel-card-meta';
  const count = countProfileFilledFields(profile);
  const emailDisplay = profile.fields.email || `${count} trường dữ liệu`;
  meta.textContent = emailDisplay;
  meta.title = emailDisplay;

  bottom.append(fullName, meta);
  card.append(top, mid, bottom);
  card.addEventListener('click', onClick);
  return card;
}

function renderHeroPastelCards(): void {
  const frag = document.createDocumentFragment();
  // Hiển thị tối đa 3 thẻ nổi bật trên Hero đúng nhịp điệu 3 thẻ của Credor Bank
  const featured = state.profiles.slice(0, 3);
  featured.forEach((profile, idx) => {
    const card = buildPastelProfileCard(profile, idx, profile.isDefault, 'radio', async () => {
      state.profiles = state.profiles.map((p) => ({
        ...p,
        isDefault: p.id === profile.id,
      }));
      selectedProfileId = profile.id;
      state = await saveState(state);
      renderAllProfileViews();
    });
    frag.appendChild(card);
  });
  heroPastelCardsEl.replaceChildren(frag);
}

function renderProfileStrip(): void {
  const active = getSelectedProfile();
  selectedProfileId = active.id;

  const frag = document.createDocumentFragment();
  state.profiles.forEach((profile, idx) => {
    const card = buildPastelProfileCard(profile, idx, profile.id === active.id, 'option', () => {
      selectedProfileId = profile.id;
      renderProfileStrip();
      renderProfileEditor();
    });
    frag.appendChild(card);
  });
  profileStripEl.replaceChildren(frag);
}

function renderAllProfileViews(): void {
  syncHeaderAndHeroMetrics();
  renderHeroPastelCards();
  renderProfileStrip();
  renderProfileEditor();
}

function pickFieldIcon(name: string, mode: 'autofill' | 'skip'): string {
  if (mode === 'skip') return TX_FIELD_ICONS.skip;
  if (name.includes('email')) return TX_FIELD_ICONS.email;
  if (name.includes('pass')) return TX_FIELD_ICONS.password;
  if (name.includes('user') || name.includes('name')) return TX_FIELD_ICONS.username;
  return TX_FIELD_ICONS.default;
}

function collectStudioCustomRules(): CustomFieldRule[] {
  const map = new Map<string, CustomFieldRule>();
  for (const profile of state.profiles) {
    for (const rule of profile.customFields) {
      if (!map.has(rule.id)) map.set(rule.id, rule);
    }
  }
  return Array.from(map.values());
}

/**
 * Render cột Nhận diện trực tiếp bên phải theo nhịp Transactions trong Credor Bank:
 * - Chạy bộ phân loại thật (`classifyElement`) trên từng ô của biểu mẫu đang mở.
 * - Bấm vào bất kỳ dòng nào để mở rộng hộp chẩn đoán tín hiệu (Loại trường, Độ tin cậy %, Quy tắc khớp).
 */
function renderInspector(): void {
  if (!playgroundHandle) return;
  const values = playgroundHandle.getValues();
  const customRules = collectStudioCustomRules();
  const frag = document.createDocumentFragment();

  const allFillableInForm = Array.from(
    playgroundHandle.formEl.querySelectorAll('input, textarea, select, button[role="combobox"][data-afb-field]'),
  ).filter(isElementFillable);
  const hasNewPasswordInForm = allFillableInForm.some((el) =>
    isExplicitNewPasswordSignal(extractElementSignals(el, false, false)),
  );

  let seenPassword = false;

  playgroundHandle.fieldsMeta.forEach((meta, idx) => {
    const raw = (values[meta.name] ?? '').trim();
    const fieldEl = playgroundHandle?.getFieldElement(meta.name) ?? null;
    const liveDiag =
      fieldEl && isElementFillable(fieldEl)
        ? classifyElement(fieldEl, customRules, seenPassword, hasNewPasswordInForm, {
            enablePaymentSandbox: state.sampleSettings.enablePaymentSandbox,
          })
        : null;
    if (liveDiag?.kind === 'password') {
      seenPassword = true;
    }

    const li = document.createElement('li');
    li.className = 'tx-item';

    const isExpanded = expandedDiagFieldName === meta.name;

    const rowBtn = document.createElement('button');
    rowBtn.type = 'button';
    rowBtn.className = 'tx-row';
    rowBtn.setAttribute('aria-expanded', String(isExpanded));

    const icon = document.createElement('span');
    icon.className = 'tx-icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.dataset.kind = meta.mode === 'skip' ? 'skip' : `fill-${idx % 4}`;
    icon.innerHTML = pickFieldIcon(meta.name, meta.mode);

    const body = document.createElement('div');
    body.className = 'tx-body';

    const titleLine = document.createElement('div');
    titleLine.className = 'tx-title-line';

    const name = document.createElement('span');
    name.className = 'inspector-name';
    name.textContent = meta.label;
    name.title = meta.label;

    const arrow = document.createElement('span');
    arrow.className = 'tx-arrow';
    arrow.setAttribute('aria-hidden', 'true');
    if (meta.mode === 'skip') {
      arrow.textContent = '—';
    } else {
      arrow.textContent = raw ? '↙' : '↗';
      if (raw) arrow.dataset.filled = 'true';
    }
    titleLine.append(name, arrow);

    const val = document.createElement('span');
    val.className = 'inspector-val';
    if (!raw) {
      val.textContent = meta.mode === 'skip' ? meta.reason : 'Đang trống';
    } else if (meta.isPassword) {
      val.textContent = '•'.repeat(Math.min(12, Math.max(8, raw.length)));
    } else {
      val.textContent = raw;
      val.title = raw;
    }

    body.append(titleLine, val);

    const status = document.createElement('span');
    status.className = 'tx-status';
    if (meta.mode === 'skip') {
      status.dataset.state = raw ? 'warn' : 'skip';
      status.textContent = raw ? 'Tự nhập' : 'Bỏ qua';
    } else if (raw) {
      status.dataset.state = 'filled';
      status.textContent = '+Đã điền';
    } else {
      status.dataset.state = 'ready';
      status.textContent = 'Sẵn sàng';
    }
    status.title = status.textContent;

    rowBtn.append(icon, body, status);

    const diagBox = document.createElement('div');
    diagBox.className = 'tx-diag';
    diagBox.hidden = !isExpanded;
    if (liveDiag) {
      const kindText =
        liveDiag.kind === 'excluded'
          ? 'Loại trừ bảo mật (excluded)'
          : liveDiag.kind === 'unknown'
            ? 'Không xác định'
            : `${FIELD_LABELS_VI[liveDiag.kind]} (${liveDiag.kind})`;
      const confPct = Math.round(liveDiag.confidence * 100);
      diagBox.innerHTML = `
        <span><strong>Phân loại:</strong> ${kindText} · <strong>${confPct}%</strong></span>
        <span><strong>Lý do:</strong> ${liveDiag.reason}</span>
      `;
    } else {
      diagBox.textContent = `Quy tắc: ${meta.reason}`;
    }

    rowBtn.addEventListener('click', () => {
      expandedDiagFieldName = expandedDiagFieldName === meta.name ? null : meta.name;
      renderInspector();
    });

    li.append(rowBtn, diagBox);
    frag.appendChild(li);
  });

  pgInspectorList.replaceChildren(frag);
}

function mountPlayground(formId: PlaygroundFormId): void {
  playgroundHandle?.destroy();
  activePlaygroundForm = formId;
  expandedDiagFieldName = null;
  playgroundHandle = renderPlaygroundForm(playgroundMount, formId, () => {
    renderInspector();
  });
  renderInspector();
}

function triggerStudioQuickFill(mode: 'profile' | 'sample' | 'payment'): void {
  if (activeTab !== 'playground') {
    switchTab('playground');
  }
  const effectiveMode =
    mode === 'profile' && activePlaygroundForm === 'payment_sandbox' ? 'payment' : mode;
  const def = getDefaultProfile();
  window.dispatchEvent(
    new CustomEvent('afb:studio-fill', {
      detail: { mode: effectiveMode, profileId: def?.id },
    }),
  );
}

function renderCustomFieldsEditor(rules: CustomFieldRule[]): void {
  if (rules.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'band-sub';
    empty.textContent = 'Chưa có trường tùy chỉnh nào trong hồ sơ này.';
    customFieldsListEl.replaceChildren(empty);
    return;
  }

  const frag = document.createDocumentFragment();
  rules.forEach((rule, idx) => {
    const row = document.createElement('div');
    row.className = 'custom-field-row';
    row.dataset.ruleId = rule.id;

    const labelInput = document.createElement('input');
    labelInput.type = 'text';
    labelInput.className = 'ui-input';
    labelInput.placeholder = 'Tên trường (vd: Mã sinh viên)';
    labelInput.setAttribute('aria-label', 'Tên trường tùy chỉnh');
    labelInput.value = rule.label;
    labelInput.dataset.cfPart = 'label';

    const kwInput = document.createElement('input');
    kwInput.type = 'text';
    kwInput.className = 'ui-input';
    kwInput.placeholder = 'Từ khóa cách bằng dấu phẩy';
    kwInput.setAttribute('aria-label', 'Từ khóa khớp nhãn');
    kwInput.value = rule.keywords.join(', ');
    kwInput.dataset.cfPart = 'keywords';

    const valInput = document.createElement('input');
    valInput.type = 'text';
    valInput.className = 'ui-input';
    valInput.placeholder = 'Giá trị tự điền';
    valInput.setAttribute('aria-label', 'Giá trị tự điền');
    valInput.value = rule.value;
    valInput.dataset.cfPart = 'value';

    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'ui-btn ui-btn-danger';
    removeBtn.textContent = 'Xoá';
    removeBtn.addEventListener('click', () => {
      const profile = getSelectedProfile();
      profile.customFields.splice(idx, 1);
      renderCustomFieldsEditor(profile.customFields);
      profileSaveStatusEl.textContent = 'Có thay đổi chưa lưu';
    });

    row.append(labelInput, kwInput, valInput, removeBtn);
    frag.appendChild(row);
  });

  customFieldsListEl.replaceChildren(frag);
}

function renderProfileEditor(): void {
  const profile = getSelectedProfile();
  editorAvatarSlot.replaceChildren(
    createAvatarElement(
      profile.id,
      profile.fields.fullName || profile.name,
      profile.fields.email || profile.name,
      'lg',
    ),
  );
  editorTitleDisplay.textContent = profile.name;
  editorSubtitleDisplay.textContent = profile.subtitle || 'Hồ sơ cá nhân hóa';

  editNameInput.value = profile.name;
  editSubtitleInput.value = profile.subtitle;
  editDomainsInput.value = (profile.preferredDomains ?? []).join(', ');

  setDefaultBtn.disabled = profile.isDefault;
  setDefaultBtn.textContent = profile.isDefault ? 'Đang mặc định' : 'Đặt mặc định';
  deleteProfileBtn.disabled = state.profiles.length <= 1;

  for (const input of profileFieldInputs) {
    const key = input.dataset.field as StandardFieldKind;
    input.value = profile.fields[key] ?? '';
  }

  renderCustomFieldsEditor(profile.customFields);
  profileSaveStatusEl.textContent = 'Đã đồng bộ cục bộ';
}

function readEditorIntoSelectedProfile(): Profile {
  const profile = getSelectedProfile();
  profile.name = editNameInput.value.trim() || 'Hồ sơ chưa đặt tên';
  profile.subtitle = editSubtitleInput.value.trim();
  profile.preferredDomains = editDomainsInput.value
    .split(',')
    .map((d) => normalizeDomain(d.replace(/^https?:\/\//i, '').split('/')[0]))
    .filter(Boolean);

  for (const input of profileFieldInputs) {
    const key = input.dataset.field as StandardFieldKind;
    profile.fields[key] = input.value.trim();
  }

  const rows = Array.from(customFieldsListEl.querySelectorAll<HTMLDivElement>('.custom-field-row'));
  profile.customFields = rows
    .map((row, idx) => {
      const label =
        row.querySelector<HTMLInputElement>('[data-cf-part="label"]')?.value.trim() ?? '';
      const rawKeywords =
        row.querySelector<HTMLInputElement>('[data-cf-part="keywords"]')?.value ?? '';
      const value =
        row.querySelector<HTMLInputElement>('[data-cf-part="value"]')?.value.trim() ?? '';
      const keywords = rawKeywords
        .split(',')
        .map((k) => k.trim())
        .filter(Boolean);
      return {
        id: row.dataset.ruleId || `cf-${Date.now()}-${idx}`,
        label: label || `Trường ${idx + 1}`,
        keywords,
        value,
      };
    })
    .filter((rule) => rule.keywords.length > 0 || rule.value.length > 0);

  profile.updatedAt = Date.now();
  return profile;
}

function updateAliasPreviewHint(): void {
  const alias = buildDomainEmailAlias(cfgBaseEmail.value, 'all4vn.id.vn');
  cfgAliasPreview.textContent = alias
    ? `Ví dụ trên all4vn.id.vn: ${alias}`
    : 'Nhập địa chỉ email hợp lệ để bật gợi ý email alias theo từng trang.';
}

function renderSamplePreview(): void {
  const persona = generateSamplePersona('all4vn.id.vn', state.sampleSettings);
  const items: Array<[string, string, boolean?]> = [
    ['Họ và tên', persona.fields.fullName],
    ['Tên người dùng', persona.fields.username, true],
    ['Email ngẫu nhiên', persona.fields.email],
    ['Email alias (all4vn.id.vn)', persona.aliasEmail ?? 'Chưa cấu hình email gốc'],
    ['Mật khẩu mạnh', persona.fields.password, true],
    ['Số điện thoại', persona.fields.phone, true],
    ['Địa chỉ & Quốc gia', `${persona.fields.address}, ${persona.fields.city}, ${persona.fields.country} (${persona.fields.postalCode})`],
    ['Công ty · Chức danh', `${persona.fields.company} — ${persona.fields.jobTitle}`],
    ['Thẻ Luhn Sandbox', `${persona.paymentCard.formattedNumber} (${persona.paymentCard.label})`, true],
    ['Hạn thẻ · CVV · Chủ thẻ', `${persona.paymentCard.expiryFormatted} · CVV ${persona.paymentCard.cvc} · ${persona.paymentCard.cardHolder}`, true],
    ['Mã số thuế (MST)', persona.fields.taxId, true],
    ['Số CCCD / Định danh', persona.fields.identityId, true],
  ];

  const frag = document.createDocumentFragment();
  for (const [k, v, mono] of items) {
    const box = document.createElement('div');
    box.className = 'sample-kv';
    const label = document.createElement('span');
    label.className = 'sample-k';
    label.textContent = k;
    const val = document.createElement('span');
    val.className = mono ? 'sample-v sample-v-mono' : 'sample-v';
    val.textContent = v;
    box.append(label, val);
    frag.appendChild(box);
  }
  samplePreviewCard.replaceChildren(frag);
}

function syncSampleControlsFromState(): void {
  cfgBaseEmail.value = state.sampleSettings.baseEmailForAlias;
  updateAliasPreviewHint();
  pwdQtyCtrl?.setValue(state.sampleSettings.passwordLength);
  localeSelectCtrl?.setValue(state.sampleSettings.locale === 'en' ? 'us' : state.sampleSettings.locale);
  paymentSandboxSwitchCtrl?.setChecked(state.sampleSettings.enablePaymentSandbox);
  cardBrandSelectCtrl?.setValue(state.sampleSettings.defaultCardBrand);
  symbolsSwitchCtrl?.setChecked(state.sampleSettings.includeSymbols);
  copyPwdSwitchCtrl?.setChecked(state.sampleSettings.autoCopyGeneratedPassword);
  autoPopupSwitchCtrl?.setChecked(state.settings.autoPopupOnFocus);
  inlineIconSwitchCtrl?.setChecked(state.settings.showInlineIcon);
  fillModeSelectCtrl?.setValue(state.settings.fillModeDefault);
}

function renderDisabledDomains(): void {
  const domains = state.settings.disabledDomains;
  if (domains.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'empty-line';
    empty.textContent = 'Chưa có trang web nào bị tạm tắt tự động gợi ý.';
    domainsListEl.replaceChildren(empty);
    return;
  }

  const frag = document.createDocumentFragment();
  for (const domain of domains) {
    const row = document.createElement('div');
    row.className = 'domain-row';

    const label = document.createElement('span');
    label.className = 'domain-name';
    label.textContent = domain;

    const enableBtn = document.createElement('button');
    enableBtn.type = 'button';
    enableBtn.className = 'ui-btn ui-btn-outline btn-compact';
    enableBtn.textContent = 'Bật lại';
    enableBtn.addEventListener('click', async () => {
      state.settings.disabledDomains = state.settings.disabledDomains.filter((d) => d !== domain);
      state = await saveState(state);
      renderDisabledDomains();
    });

    row.append(label, enableBtn);
    frag.appendChild(row);
  }
  domainsListEl.replaceChildren(frag);
}

function triggerJsonExport(): void {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `auto-fill-blanket-backup-${new Date().toISOString().slice(0, 10)}.json`;
  link.click();
  URL.revokeObjectURL(url);
  backupStatusEl.textContent = 'Đã tải xuống tệp sao lưu JSON.';
}

async function createAndOpenNewProfile(): Promise<void> {
  const newProfile: Profile = {
    id: `profile-${Date.now()}`,
    name: `Hồ sơ mới ${state.profiles.length + 1}`,
    subtitle: 'Hồ sơ cá nhân hóa',
    isDefault: false,
    fields: {},
    customFields: [],
    updatedAt: Date.now(),
  };
  state.profiles.push(newProfile);
  selectedProfileId = newProfile.id;
  state = await saveState(state);
  renderAllProfileViews();
  switchTab('profiles');
  editNameInput.focus();
}

async function persistSettings(message = 'Đã lưu thay đổi.'): Promise<void> {
  state = await saveState(state);
  settingsStatusEl.textContent = message;
  syncHeaderAndHeroMetrics();
  renderSamplePreview();
}

async function init(): Promise<void> {
  initScrollbarAutohide();
  state = await loadState();
  syncThemeSwitcherUI(state.settings.theme);

  // Khởi tạo các linh kiện custom (không dùng <select>, <input type="range">, checkbox gốc)
  attachPasswordEyeButton(pfPasswordInput, togglePwdBtn);

  pwdQtyCtrl = createQuantityStepper({
    id: 'cfg-pwd-len-input',
    min: 8,
    max: 24,
    value: state.sampleSettings.passwordLength,
    ariaLabel: 'Độ dài mật khẩu mạnh',
    onChange: (nextLen) => {
      state.sampleSettings.passwordLength = nextLen;
      void persistSettings(`Đã cập nhật độ dài mật khẩu: ${nextLen} ký tự.`);
    },
  });
  cfgPwdQtyMount.appendChild(pwdQtyCtrl.root);

  localeSelectCtrl = createCustomSelect({
    id: 'cfg-locale-trigger',
    ariaLabel: 'Khu vực FakeXYZ và mã ZIP',
    value: state.sampleSettings.locale === 'en' ? 'us' : state.sampleSettings.locale,
    options: [
      { value: 'vi', label: 'Việt Nam (VN · 700000)' },
      { value: 'us', label: 'Hoa Kỳ — Tax-Free ZIP (US)' },
      { value: 'uk', label: 'Vương quốc Anh (UK · SW1A)' },
      { value: 'jp', label: 'Nhật Bản (JP · 100-0001)' },
    ],
    onChange: (val) => {
      state.sampleSettings.locale = (['vi', 'us', 'uk', 'jp'].includes(val) ? val : 'vi') as SampleLocale;
      void persistSettings();
    },
  });
  cfgLocaleMount.appendChild(localeSelectCtrl.root);

  paymentSandboxSwitchCtrl = bindSwitch(
    cfgPaymentSandboxBtn,
    state.sampleSettings.enablePaymentSandbox,
    (checked) => {
      state.sampleSettings.enablePaymentSandbox = checked;
      void persistSettings(
        checked
          ? 'Đã bật chế độ thẻ kiểm thử Sandbox / FakeXYZ.'
          : 'Đã tắt điền thẻ kiểm thử (chặn toàn bộ ô thẻ).',
      );
      renderInspector();
    },
  );

  cardBrandSelectCtrl = createCustomSelect({
    id: 'cfg-card-brand-trigger',
    ariaLabel: 'Mạng thẻ kiểm thử mặc định',
    value: state.sampleSettings.defaultCardBrand,
    options: [
      { value: 'visa', label: 'Visa (4242 · 16 số)' },
      { value: 'mastercard', label: 'Mastercard (5555 · 16 số)' },
      { value: 'amex', label: 'American Express (3782 · 15 số)' },
      { value: 'jcb', label: 'JCB (3566 · 16 số)' },
    ],
    onChange: (val) => {
      state.sampleSettings.defaultCardBrand = (
        ['visa', 'mastercard', 'amex', 'jcb'].includes(val) ? val : 'visa'
      ) as CardBrand;
      void persistSettings();
    },
  });
  cfgCardBrandMount.appendChild(cardBrandSelectCtrl.root);

  fillModeSelectCtrl = createCustomSelect({
    id: 'cfg-fill-mode-trigger',
    ariaLabel: 'Hành động mặc định khi chọn dòng gợi ý',
    value: state.settings.fillModeDefault,
    options: [
      { value: 'form', label: 'Điền cả biểu mẫu' },
      { value: 'field', label: 'Chỉ điền ô đang chọn' },
    ],
    onChange: (val) => {
      state.settings.fillModeDefault = val === 'field' ? 'field' : 'form';
      void persistSettings();
    },
  });
  cfgFillModeMount.appendChild(fillModeSelectCtrl.root);

  symbolsSwitchCtrl = bindSwitch(cfgSymbolsBtn, state.sampleSettings.includeSymbols, (checked) => {
    state.sampleSettings.includeSymbols = checked;
    void persistSettings();
  });
  copyPwdSwitchCtrl = bindSwitch(
    cfgCopyPwdBtn,
    state.sampleSettings.autoCopyGeneratedPassword,
    (checked) => {
      state.sampleSettings.autoCopyGeneratedPassword = checked;
      void persistSettings();
    },
  );
  autoPopupSwitchCtrl = bindSwitch(
    cfgAutoPopupBtn,
    state.settings.autoPopupOnFocus,
    (checked) => {
      state.settings.autoPopupOnFocus = checked;
      void persistSettings();
    },
  );
  inlineIconSwitchCtrl = bindSwitch(
    cfgInlineIconBtn,
    state.settings.showInlineIcon,
    (checked) => {
      state.settings.showInlineIcon = checked;
      void persistSettings();
    },
  );

  // Render toàn bộ dữ liệu lần đầu
  renderAllProfileViews();
  syncSampleControlsFromState();
  renderSamplePreview();
  renderDisabledDomains();
  mountPlayground(activePlaygroundForm);

  // Cầu nối nhận phản hồi trực tiếp khi content.js điền hoặc lưu hồ sơ từ Phòng thử nghiệm
  window.__AFB_PLAYGROUND_HOOK__ = {
    onFill: (count: number, source: string) => {
      pgTelemetryEl.textContent = `Vừa điền ${count} ô từ "${source}". Các ô OTP, CVV, PIN được giữ nguyên an toàn.`;
      renderInspector();
    },
    onCapture: (profileName: string, count: number) => {
      pgTelemetryEl.textContent = `Đã lưu nhanh hồ sơ "${profileName}" (${count} trường) vào danh sách hồ sơ.`;
      void loadState().then((fresh) => {
        state = fresh;
        renderAllProfileViews();
      });
    },
  };

  // Điều hướng Sidebar & Bottom Tabbar
  allNavButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetTab = btn.dataset.tab ?? 'playground';
      switchTab(targetTab);
    });
  });

  sidebarExportBtn.addEventListener('click', triggerJsonExport);
  sidebarGuideBtn.addEventListener('click', () => {
    switchTab('domains');
    installGuideBox.scrollIntoView({ behavior: 'smooth', block: 'center' });
  });

  // Thanh Header Credor (Reset, Theme Toggle, Quick Sample, Avatar)
  const resetActiveForm = () => {
    if (activeTab !== 'playground') switchTab('playground');
    mountPlayground(activePlaygroundForm);
    pgTelemetryEl.textContent = 'Đã làm mới toàn bộ ô về trạng thái trống.';
  };

  headerResetBtn.addEventListener('click', resetActiveForm);
  resetPlaygroundBtn.addEventListener('click', resetActiveForm);
  capturePlaygroundBtn.addEventListener('click', () => {
    if (!playgroundHandle) return;
    window.dispatchEvent(
      new CustomEvent('afb:studio-capture', {
        detail: { container: playgroundHandle.formEl },
      }),
    );
  });

  headerThemeBtn.addEventListener('click', async () => {
    const nextTheme: ExtensionSettings['theme'] = isDarkActive() ? 'light' : 'dark';
    state.settings.theme = nextTheme;
    syncThemeSwitcherUI(nextTheme);
    state = await saveState(state);
  });

  headerSampleBtn.addEventListener('click', () => triggerStudioQuickFill('sample'));
  headerProfileBtn.addEventListener('click', () => {
    const def = getDefaultProfile();
    if (def) selectedProfileId = def.id;
    switchTab('profiles');
    renderProfileStrip();
    renderProfileEditor();
  });

  // 3 nút tròn Hero (+, ⇄, ↗) và CTA cột phải
  heroAddBtn.addEventListener('click', () => void createAndOpenNewProfile());
  heroSampleBtn.addEventListener('click', () => triggerStudioQuickFill('sample'));
  heroFillBtn.addEventListener('click', () => triggerStudioQuickFill('profile'));
  railFillBtn.addEventListener('click', () => triggerStudioQuickFill('profile'));

  // Đổi giao diện Sáng / Tối / Hệ thống trong tab Cài đặt
  themeButtons.forEach((btn) => {
    btn.addEventListener('click', async () => {
      const choice = btn.dataset.themeChoice as ExtensionSettings['theme'];
      state.settings.theme = choice === 'light' || choice === 'dark' ? choice : 'system';
      syncThemeSwitcherUI(state.settings.theme);
      state = await saveState(state);
    });
  });

  // Chuyển mẫu biểu mẫu (My stocks tiles)
  pgSegButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const formId = (btn.dataset.formId as PlaygroundFormId) ?? 'register';
      pgSegButtons.forEach((item) => item.setAttribute('aria-selected', String(item === btn)));
      mountPlayground(formId);
      pgTelemetryEl.textContent = 'Nhấn vào bất kỳ ô nhập nào để bật menu gợi ý và xem trước đa trường.';
    });
  });

  // Hồ sơ cá nhân CRUD
  addProfileBtn.addEventListener('click', () => void createAndOpenNewProfile());

  fillProfileSampleBtn.addEventListener('click', () => {
    const sample = generateSamplePersona('example.vn', state.sampleSettings);
    for (const input of profileFieldInputs) {
      const key = input.dataset.field as StandardFieldKind;
      if (sample.fields[key]) {
        input.value = sample.fields[key];
      }
    }
    profileSaveStatusEl.textContent = 'Đã điền dữ liệu mẫu — bấm Lưu thay đổi để áp dụng';
  });

  setDefaultBtn.addEventListener('click', async () => {
    const active = getSelectedProfile();
    state.profiles = state.profiles.map((p) => ({
      ...p,
      isDefault: p.id === active.id,
    }));
    state = await saveState(state);
    renderAllProfileViews();
  });

  duplicateProfileBtn.addEventListener('click', async () => {
    const current = readEditorIntoSelectedProfile();
    const copy: Profile = structuredClone(current);
    copy.id = `profile-${Date.now()}`;
    copy.name = `${current.name} (Bản sao)`;
    copy.isDefault = false;
    copy.updatedAt = Date.now();
    state.profiles.push(copy);
    selectedProfileId = copy.id;
    state = await saveState(state);
    renderAllProfileViews();
  });

  deleteProfileBtn.addEventListener('click', () => {
    if (state.profiles.length <= 1) return;
    const active = getSelectedProfile();
    openConfirmDialog({
      title: 'Xoá hồ sơ này?',
      targetName: active.name,
      consequence: 'cùng toàn bộ thông tin và trường tùy chỉnh bên trong sẽ bị xoá vĩnh viễn.',
      confirmLabel: 'Xoá hồ sơ',
      onConfirm: async () => {
        state.profiles = state.profiles.filter((p) => p.id !== active.id);
        if (!state.profiles.some((p) => p.isDefault)) {
          state.profiles[0].isDefault = true;
        }
        selectedProfileId = state.profiles[0].id;
        state = await saveState(state);
        renderAllProfileViews();
      },
    });
  });

  addCustomFieldBtn.addEventListener('click', () => {
    const profile = readEditorIntoSelectedProfile();
    profile.customFields.push({
      id: `cf-${Date.now()}`,
      label: '',
      keywords: [],
      value: '',
    });
    renderCustomFieldsEditor(profile.customFields);
    profileSaveStatusEl.textContent = 'Có thay đổi chưa lưu';
  });

  saveProfileBtn.addEventListener('click', async () => {
    readEditorIntoSelectedProfile();
    state = await saveState(state);
    renderAllProfileViews();
    profileSaveStatusEl.textContent = 'Đã lưu và đồng bộ tới mọi tab';
  });

  [editNameInput, editSubtitleInput, editDomainsInput, ...profileFieldInputs].forEach((el) => {
    el.addEventListener('input', () => {
      profileSaveStatusEl.textContent = 'Có thay đổi chưa lưu';
    });
  });

  // Dữ liệu mẫu
  cfgBaseEmail.addEventListener('input', updateAliasPreviewHint);
  cfgBaseEmail.addEventListener('blur', () => {
    state.sampleSettings.baseEmailForAlias = cfgBaseEmail.value.trim();
    void persistSettings('Đã lưu email gốc tạo alias.');
  });

  rerollPreviewBtn.addEventListener('click', renderSamplePreview);

  // Ngoại lệ & Sao lưu
  addDomainBtn.addEventListener('click', async () => {
    const clean = normalizeDomain(domainInput.value.replace(/^https?:\/\//i, '').split('/')[0]);
    if (!clean) return;
    if (!state.settings.disabledDomains.includes(clean)) {
      state.settings.disabledDomains = [...state.settings.disabledDomains, clean].sort();
      state = await saveState(state);
      renderDisabledDomains();
    }
    domainInput.value = '';
  });

  exportJsonBtn.addEventListener('click', triggerJsonExport);

  // Tạo input file động trong bộ nhớ khi bấm để không giữ control gốc trên DOM (checklist.md)
  importJsonBtn.addEventListener('click', () => {
    const picker = document.createElement('input');
    picker.type = 'file';
    picker.accept = 'application/json';
    picker.addEventListener('change', async () => {
      const file = picker.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        const parsed = normalizeState(JSON.parse(text));
        state = await saveState(parsed);
        selectedProfileId = state.profiles[0].id;
        syncThemeSwitcherUI(state.settings.theme);
        renderAllProfileViews();
        syncSampleControlsFromState();
        renderSamplePreview();
        renderDisabledDomains();
        backupStatusEl.textContent = `Đã nhập thành công ${state.profiles.length} hồ sơ.`;
      } catch {
        backupStatusEl.textContent = 'Tệp JSON không hợp lệ hoặc bị hỏng cấu trúc.';
      }
    });
    picker.click();
  });

  resetAllBtn.addEventListener('click', () => {
    openConfirmDialog({
      title: 'Khôi phục mặc định?',
      targetName: `${state.profiles.length} hồ sơ hiện có`,
      consequence: 'cùng danh sách tên miền ngoại lệ sẽ bị thay thế bằng bộ dữ liệu mặc định ban đầu.',
      confirmLabel: 'Khôi phục mặc định',
      onConfirm: async () => {
        state = await saveState(structuredClone(DEFAULT_STATE));
        selectedProfileId = state.profiles[0].id;
        syncThemeSwitcherUI(state.settings.theme);
        renderAllProfileViews();
        syncSampleControlsFromState();
        renderSamplePreview();
        renderDisabledDomains();
        backupStatusEl.textContent = 'Đã khôi phục toàn bộ cấu hình về mặc định.';
      },
    });
  });

  // Lắng nghe thay đổi theme hệ điều hành khi đang ở chế độ "Hệ thống"
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (state.settings.theme === 'system') {
      syncThemeSwitcherUI('system');
    }
  });

  subscribeStateChange((nextState) => {
    state = nextState;
    syncThemeSwitcherUI(state.settings.theme);
    renderDisabledDomains();
    syncSampleControlsFromState();
    syncHeaderAndHeroMetrics();
    renderHeroPastelCards();
    if (activeTab !== 'profiles') {
      renderProfileStrip();
    }
  });
}

void init();
