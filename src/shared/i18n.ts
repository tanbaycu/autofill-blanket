import { FIELD_LABELS_VI } from './constants.js';
import type { FieldKind, UILanguage } from './types.js';

export const FIELD_LABELS_EN: Record<FieldKind, string> = {
  username: 'Username',
  email: 'Email',
  loginIdentifier: 'Email / Phone / Username',
  currentPassword: 'Current password',
  password: 'Password',
  confirmPassword: 'Confirm password',
  fullName: 'Full name',
  firstName: 'First name',
  lastName: 'Last name',
  gender: 'Gender',
  phone: 'Phone number',
  birthDate: 'Date of birth',
  birthDay: 'Birth day',
  birthMonth: 'Birth month',
  birthYear: 'Birth year',
  company: 'Company / Org',
  jobTitle: 'Job title',
  taxId: 'Tax / VAT ID',
  identityId: 'National ID',
  address: 'Street address',
  district: 'District',
  ward: 'Ward',
  city: 'City / Province',
  country: 'Country',
  postalCode: 'Postal / ZIP code',
  website: 'Website',
  bio: 'Bio / Notes',
  cardNumber: 'Test card number',
  cardHolder: 'Cardholder name',
  cardExpiry: 'Card expiry',
  cardExpiryMonth: 'Expiry month',
  cardExpiryYear: 'Expiry year',
  cardCvc: 'CVC / CVV',
  custom: 'Custom field',
};

export function getFieldLabel(kind: FieldKind, lang: UILanguage = 'vi'): string {
  return lang === 'en' ? FIELD_LABELS_EN[kind] ?? kind : FIELD_LABELS_VI[kind] ?? kind;
}

export function tr(lang: UILanguage | undefined, vi: string, en: string): string {
  return lang === 'en' ? en : vi;
}

export interface SelectorTranslation {
  selector: string;
  enText?: string;
  enPlaceholder?: string;
  enTitle?: string;
  enAriaLabel?: string;
}

interface OriginalElementStrings {
  text?: string;
  placeholder?: string;
  title?: string;
  ariaLabel?: string;
}

const originalCache = new WeakMap<Element, OriginalElementStrings>();

/**
 * Áp dụng bản dịch song ngữ trực tiếp lên cây DOM theo selector mà vẫn lưu nguyên văn bản gốc tiếng Việt
 * trong WeakMap để chuyển đổi qua lại `VI <-> EN` tức thì, không mất dữ liệu hay dịch chồng.
 */
export function applySelectorTranslations(
  root: ParentNode,
  lang: UILanguage,
  entries: readonly SelectorTranslation[],
): void {
  for (const entry of entries) {
    const el = root.querySelector(entry.selector);
    if (!el) continue;

    let cached = originalCache.get(el);
    if (!cached) {
      cached = {
        text: entry.enText !== undefined ? el.textContent ?? '' : undefined,
        placeholder:
          entry.enPlaceholder !== undefined ? el.getAttribute('placeholder') ?? '' : undefined,
        title: entry.enTitle !== undefined ? el.getAttribute('title') ?? '' : undefined,
        ariaLabel: entry.enAriaLabel !== undefined ? el.getAttribute('aria-label') ?? '' : undefined,
      };
      originalCache.set(el, cached);
    }

    if (entry.enText !== undefined) {
      el.textContent = lang === 'en' ? entry.enText : (cached.text ?? '');
    }
    if (entry.enPlaceholder !== undefined) {
      el.setAttribute('placeholder', lang === 'en' ? entry.enPlaceholder : (cached.placeholder ?? ''));
    }
    if (entry.enTitle !== undefined) {
      el.setAttribute('title', lang === 'en' ? entry.enTitle : (cached.title ?? ''));
    }
    if (entry.enAriaLabel !== undefined) {
      el.setAttribute('aria-label', lang === 'en' ? entry.enAriaLabel : (cached.ariaLabel ?? ''));
    }
  }
}

export const POPUP_TRANSLATIONS: readonly SelectorTranslation[] = [
  {
    selector: '#global-enabled',
    enAriaLabel: 'Enable or disable extension across the browser',
  },
  {
    selector: '#site-enabled',
    enAriaLabel: 'Enable autofill suggestions on this site',
  },
  {
    selector: '#lbl-site-autoload',
    enText: 'Auto-fill on page load',
  },
  {
    selector: '.autoload-sub',
    enText: 'Handy for localhost & staging apps',
  },
  {
    selector: '.profiles-band .section-title',
    enText: 'Active profile',
  },
  {
    selector: '.quick-copy-title',
    enText: 'Quick copy',
  },
  {
    selector: '.region-bar-label',
    enText: 'FakeXYZ Region',
  },
  {
    selector: '#btn-fill-default',
    enText: 'Fill form',
  },
  {
    selector: '#btn-fill-sample',
    enText: 'FakeXYZ / Sample',
  },
  {
    selector: '#btn-toggle-xray-label',
    enText: 'Inspect fields (X-Ray)',
  },
  {
    selector: '#btn-capture-form span',
    enText: 'Save current form as profile',
  },
  {
    selector: '#btn-open-studio span',
    enText: 'Open Studio & Playground',
  },
];

export const STUDIO_TRANSLATIONS: readonly SelectorTranslation[] = [
  // Sidebar & Mobile Tabbar
  { selector: '.side-link[data-tab="playground"] .side-label', enText: 'Playground' },
  { selector: '.side-link[data-tab="profiles"] .side-label', enText: 'Profiles' },
  { selector: '.side-link[data-tab="samples"] .side-label', enText: 'Sample Data' },
  { selector: '.side-link[data-tab="ai"] .side-label', enText: 'AI Vision' },
  { selector: '.side-link[data-tab="domains"] .side-label', enText: 'Settings & Vault' },
  { selector: '#btn-sidebar-export span', enText: 'Export JSON backup' },
  { selector: '#btn-sidebar-guide span', enText: 'Shortcuts · Alt+Shift+F' },
  { selector: '.mobile-tab-item[data-tab="playground"] span', enText: 'Lab' },
  { selector: '.mobile-tab-item[data-tab="profiles"] span', enText: 'Profiles' },
  { selector: '.mobile-tab-item[data-tab="samples"] span', enText: 'Sample' },
  { selector: '.mobile-tab-item[data-tab="ai"] span', enText: 'AI' },
  { selector: '.mobile-tab-item[data-tab="domains"] span', enText: 'Settings' },

  // Header Actions & Hero Band
  { selector: '#btn-header-reset', enTitle: 'Reset playground form', enAriaLabel: 'Reset playground form' },
  { selector: '#btn-theme-toggle', enTitle: 'Switch Light / Dark theme', enAriaLabel: 'Switch Light / Dark theme' },
  { selector: '#btn-header-sample', enTitle: 'Fill random sample identity', enAriaLabel: 'Fill random sample identity' },
  { selector: '#btn-header-profile', enTitle: 'Open default profile', enAriaLabel: 'Open default profile' },
  { selector: '.hero-metric-label', enText: 'Ready profiles' },
  { selector: '#btn-hero-add', enTitle: 'Add new profile', enAriaLabel: 'Add new profile' },
  { selector: '#btn-hero-sample', enTitle: 'Fill random FakeXYZ persona', enAriaLabel: 'Fill random FakeXYZ persona' },
  { selector: '#btn-hero-fill', enTitle: 'Fill form with default profile', enAriaLabel: 'Fill form with default profile' },

  // Playground Scenarios & Right Rail
  { selector: '.templates-band .band-title', enText: 'Real-world form scenarios' },
  { selector: '#btn-capture-playground', enText: 'Save as profile' },
  { selector: '#btn-reset-playground', enText: 'Reset' },
  { selector: '.pg-seg-btn[data-form-id="register"] .template-tile-name', enText: 'Account Sign Up' },
  { selector: '.pg-seg-btn[data-form-id="register"] .template-tile-meta > span:first-child', enText: '4 fields' },
  { selector: '.pg-seg-btn[data-form-id="register"] .tile-pill', enText: '2 OTP blocks' },
  { selector: '.pg-seg-btn[data-form-id="auth_security"] .template-tile-name', enText: '3-Field Password Change' },
  { selector: '.pg-seg-btn[data-form-id="auth_security"] .template-tile-meta > span:first-child', enText: '4 fields' },
  { selector: '.pg-seg-btn[data-form-id="auth_security"] .tile-pill', enText: 'Keep old pwd' },
  { selector: '.pg-seg-btn[data-form-id="checkout"] .template-tile-name', enText: '3-Tier Async Checkout' },
  { selector: '.pg-seg-btn[data-form-id="checkout"] .template-tile-meta > span:first-child', enText: '9 fields · Async' },
  { selector: '.pg-seg-btn[data-form-id="checkout"] .tile-pill', enText: 'PIN guard' },
  { selector: '.pg-seg-btn[data-form-id="kyc_invoice"] .template-tile-name', enText: 'VAT Invoice & KYC' },
  { selector: '.pg-seg-btn[data-form-id="kyc_invoice"] .template-tile-meta > span:first-child', enText: 'Tax · ISO' },
  { selector: '.pg-seg-btn[data-form-id="kyc_invoice"] .tile-pill', enText: 'PIN guard' },
  { selector: '.pg-seg-btn[data-form-id="custom"] .template-tile-name', enText: 'Floating UI & Shadow DOM' },
  { selector: '.pg-seg-btn[data-form-id="custom"] .template-tile-meta > span:first-child', enText: '6 fields · Shadow' },
  { selector: '.pg-seg-btn[data-form-id="payment_sandbox"] .template-tile-name', enText: 'FakeXYZ Payment Card' },
  { selector: '.pg-seg-btn[data-form-id="payment_sandbox"] .template-tile-meta > span:first-child', enText: 'Luhn · ZIP' },
  { selector: '.rail-transactions .band-title', enText: 'Live field diagnostics' },
  { selector: '#pg-telemetry-summary', enText: 'Click the first input to open suggestions & multi-field live preview.' },
  { selector: '.rail-savings .band-title', enText: 'Safety guardrails' },
  { selector: '.protection-list .protection-row:nth-child(1) .protection-title', enText: 'OTP & Bank PIN Guard' },
  { selector: '.protection-list .protection-row:nth-child(1) .protection-sub', enText: 'Personal profiles never fill cards' },
  { selector: '.protection-list .protection-row:nth-child(2) .protection-title', enText: 'Password Pair Sync' },
  { selector: '.protection-list .protection-row:nth-child(2) .protection-sub', enText: 'Password & confirm always match' },
  { selector: '.protection-list .protection-row:nth-child(2) .protection-stat', enText: 'On' },
  { selector: '.protection-list .protection-row:nth-child(3) .protection-title', enText: 'Domain Email Alias' },
  { selector: '.protection-list .protection-row:nth-child(3) .protection-sub', enText: 'Auto appends +domain per site' },
  { selector: '.protection-list .protection-row:nth-child(4) .protection-title', enText: 'Crypto Password Engine' },
  { selector: '.protection-list .protection-row:nth-child(4) .protection-sub', enText: 'Generated locally via Web Crypto' },
  { selector: '#btn-rail-fill span', enText: 'Test autofill form' },

  // Profiles Tab
  { selector: '#panel-profiles .center-band:first-child .band-title', enText: 'Saved profiles' },
  { selector: '#panel-profiles .center-band:first-child .band-sub', enText: 'Select a profile card to edit autofill values or set it as default.' },
  { selector: '#btn-add-profile span', enText: 'Add profile' },
  { selector: '.quick-setup-head .section-sub-heading', enText: '1-Click Templates & Smart Paste' },
  { selector: '.quick-setup-head .band-sub', enText: 'Create starter profiles or paste raw email signatures, resumes, or invoices to parse 15 fields completely offline.' },
  { selector: '#smart-paste-input', enPlaceholder: 'Paste email signature, shipping info, resume, or invoice details here...' },
  { selector: '#btn-smart-paste-new', enText: 'Create new profile from text' },
  { selector: '#btn-smart-paste-apply', enText: 'Merge into active profile' },
  { selector: '#btn-smart-paste-demo', enText: 'Insert sample text' },
  { selector: '#btn-fill-profile-sample', enText: 'Fill random sample' },
  { selector: '#btn-set-default', enText: 'Set default' },
  { selector: '#btn-duplicate-profile', enText: 'Duplicate' },
  { selector: '#btn-delete-profile', enText: 'Delete profile' },
  { selector: '.editor-section:nth-of-type(1) .section-sub-heading', enText: 'Account Info & Site Priority' },
  { selector: 'label[for="edit-profile-name"]', enText: 'Profile name *' },
  { selector: 'label[for="edit-profile-subtitle"]', enText: 'Short subtitle' },
  { selector: 'label[for="edit-profile-domains"]', enText: 'Preferred domains for this profile' },
  { selector: '#edit-profile-domains', enPlaceholder: 'e.g. github.com, linkedin.com, stripe.com' },
  { selector: '.macro-bar-label', enText: 'Dynamic Macros:' },
  { selector: 'label[for="pf-username"]', enText: 'Username' },
  { selector: 'label[for="pf-email"]', enText: 'Email' },
  { selector: 'label[for="pf-password"]', enText: 'Saved password' },
  { selector: 'label[for="pf-fullName"]', enText: 'Full name' },
  { selector: '.editor-section:nth-of-type(2) .section-sub-heading', enText: 'Contact, 3-Tier Address & IDs' },
  { selector: 'label[for="pf-phone"]', enText: 'Phone number' },
  { selector: 'label[for="pf-birthDate"]', enText: 'Date of birth' },
  { selector: 'label[for="pf-company"]', enText: 'Company / Organization' },
  { selector: 'label[for="pf-jobTitle"]', enText: 'Job title / Role' },
  { selector: 'label[for="pf-taxId"]', enText: 'Tax / VAT ID' },
  { selector: 'label[for="pf-identityId"]', enText: 'National ID / SSN' },
  { selector: 'label[for="pf-address"]', enText: 'Street address' },
  { selector: 'label[for="pf-ward"]', enText: 'Ward / Apt' },
  { selector: 'label[for="pf-district"]', enText: 'District / County' },
  { selector: 'label[for="pf-city"]', enText: 'City / State' },
  { selector: 'label[for="pf-postalCode"]', enText: 'Postal / ZIP code' },
  { selector: 'label[for="pf-website"]', enText: 'Website / Portfolio' },
  { selector: 'label[for="pf-bio"]', enText: 'Short bio / Default delivery note' },
  { selector: '#pf-bio', enPlaceholder: 'e.g. Please call 15 minutes before delivery' },
  { selector: '.editor-section:nth-of-type(3) .section-sub-heading', enText: 'Custom keyword rules' },
  { selector: '.editor-section:nth-of-type(3) .band-sub', enText: 'Match custom form inputs such as Student ID, Employee ID, or GitHub URL by label keywords.' },
  { selector: '#btn-add-custom-field span', enText: 'Add field' },
  { selector: '#btn-save-profile', enText: 'Save changes' },

  // Samples & Behavior Tab
  { selector: '#panel-samples .center-band:nth-child(1) .band-title', enText: 'Sample Persona & Email Alias' },
  { selector: 'label[for="cfg-base-email"]', enText: 'Base email for +alias' },
  { selector: 'label[for="cfg-pwd-len-input"]', enText: 'Strong password length' },
  { selector: 'label[for="cfg-locale-trigger"]', enText: 'FakeXYZ Region & ZIP' },
  { selector: '#lbl-payment-sandbox', enText: 'Enable Sandbox / FakeXYZ test cards' },
  { selector: '#lbl-payment-sandbox + .toggle-desc', enText: 'Show Luhn-valid sandbox cards (Visa 4242, Mastercard 5555, Amex 15-digit) on payment fields. Bank PINs are always blocked.' },
  { selector: 'label[for="cfg-card-brand-trigger"]', enText: 'Default sandbox card network' },
  { selector: '#lbl-symbols', enText: 'Include special symbols' },
  { selector: '#lbl-symbols + .toggle-desc', enText: 'Uses safe symbol set !@#$%&*? compatible with strict password validators.' },
  { selector: '#lbl-copy-pwd', enText: 'Auto-copy generated password' },
  { selector: '#lbl-copy-pwd + .toggle-desc', enText: 'Copies newly generated random passwords straight to clipboard after filling.' },
  { selector: '#panel-samples .center-band:nth-child(2) .band-title', enText: 'Sample persona preview' },
  { selector: '#btn-reroll-preview span', enText: 'Reroll persona' },
  { selector: '#panel-samples .center-band:nth-child(3) .band-title', enText: 'Suggestion popover behavior' },
  { selector: '#lbl-auto-popup', enText: 'Open popover automatically on focus' },
  { selector: '#lbl-auto-popup + .toggle-desc', enText: 'Turn off if you prefer clicking the inline icon inside the input manually.' },
  { selector: '#lbl-inline-icon', enText: 'Show inline trigger icon inside input' },
  { selector: '#lbl-inline-icon + .toggle-desc', enText: 'Lets you reopen suggestions quickly after closing with Esc.' },
  { selector: '#lbl-preserve-existing', enText: 'Preserve existing field values' },
  { selector: '#lbl-preserve-existing + .toggle-desc', enText: 'Never overwrite fields you already typed into (or press Alt+Enter for one-off empty-only fill).' },
  { selector: '#lbl-prompt-submit', enText: 'Prompt to save/update profile on submit' },
  { selector: '#lbl-prompt-submit + .toggle-desc', enText: 'Compares newly typed fields when submitting a form — skips OTP, PIN, and payment cards.' },
  { selector: 'label[for="cfg-fill-mode-trigger"]', enText: 'Default fill action' },

  // AI Vision Tab
  { selector: '#panel-ai .center-band:nth-child(1) .band-title', enText: 'AI Vision & Page Context Engine' },
  { selector: '#panel-ai .center-band:nth-child(1) .band-sub', enText: 'Combines compressed viewport screenshots (Vision) with DOM coordinates & options to fill unlabeled or open-ended fields. Passwords, National IDs, OTPs & PINs are strictly stripped.' },
  { selector: '#lbl-ai-enabled', enText: 'Enable AI Vision smart autofill' },
  { selector: '#lbl-ai-enabled + .toggle-desc', enText: 'Displays AI Vision actions in the Inline Popover, Toolbar Popup, and Context Menu.' },
  { selector: 'label[for="cfg-ai-provider-trigger"]', enText: 'AI Provider' },
  { selector: 'label[for="cfg-ai-model"]', enText: 'Model ID' },
  { selector: 'label[for="cfg-ai-base-url"]', enText: 'API Base URL' },
  { selector: 'label[for="cfg-ai-api-key"]', enText: 'Local API Key' },
  { selector: '#cfg-ai-api-key', enPlaceholder: 'Enter Gemini / OpenAI / OpenRouter API key' },
  { selector: '#lbl-ai-vision', enText: 'Attach viewport screenshot (Vision)' },
  { selector: '#lbl-ai-vision + .toggle-desc', enText: 'Temporarily hides extension overlay and captures compressed JPEG (<= 1280px) so the model sees layout visually.' },
  { selector: '#lbl-ai-profile', enText: 'Include sanitized profile context' },
  { selector: '#lbl-ai-profile + .toggle-desc', enText: 'Shares name, email, role, and address for consistency — passwords and National IDs are always excluded.' },
  { selector: 'label[for="cfg-ai-instruction"]', enText: 'Custom AI instructions' },
  { selector: '#cfg-ai-instruction', enPlaceholder: 'e.g. Reply concisely in natural professional English for Senior Frontend Engineer roles.' },
  { selector: '#btn-ai-test', enText: 'Test AI connection' },
  { selector: '#btn-ai-run-playground', enText: 'Run AI Vision on Playground' },
  { selector: '#panel-ai .center-band:nth-child(2) .band-title', enText: 'Live AI Context Payload Preview' },
  { selector: '#btn-ai-refresh-context', enText: 'Rescan context' },

  // Settings, Domains & AES-256 Vault Tab
  { selector: '#panel-domains .center-band:nth-child(1) .band-title', enText: 'Appearance & Language' },
  { selector: '#panel-domains .appearance-row:nth-of-type(1) .toggle-title', enText: 'Color theme' },
  { selector: '#panel-domains .appearance-row:nth-of-type(1) .toggle-desc', enText: 'Flat Credor Light by default, with Dark mode or OS system sync.' },
  { selector: '.theme-btn[data-theme-choice="light"]', enText: 'Light' },
  { selector: '.theme-btn[data-theme-choice="dark"]', enText: 'Dark' },
  { selector: '.theme-btn[data-theme-choice="system"]', enText: 'System' },
  { selector: '#lbl-ui-language-title', enText: 'Interface language' },
  { selector: '#lbl-ui-language-desc', enText: 'Switches Studio, Popup, Popover, X-Ray Inspector & Right-Click menus instantly.' },
  { selector: '#panel-domains .center-band:nth-child(2) .band-title', enText: 'Auto-fill on page load (Dev / Staging)' },
  { selector: '#autoload-domain-input', enPlaceholder: 'e.g. localhost or staging.myapp.dev' },
  { selector: '#btn-add-autoload-domain', enText: 'Add domain' },
  { selector: '#panel-domains .center-band:nth-child(3) .band-title', enText: 'Manual per-site field bindings' },
  { selector: '#panel-domains .center-band:nth-child(4) .band-title', enText: 'Muted websites' },
  { selector: '#domain-input', enPlaceholder: 'e.g. docs.google.com' },
  { selector: '#btn-add-domain', enText: 'Mute domain' },
  { selector: '#panel-domains .center-band:nth-child(5) .band-title', enText: 'Local Backup, AES-256 Vault & Installation' },
  { selector: '#panel-domains .vault-controls-stack .toggle-title', enText: 'Backup import mode' },
  { selector: '#panel-domains .vault-controls-stack .toggle-desc', enText: 'Defaults to non-destructive merge so existing profiles and bindings stay intact.' },
  { selector: '#import-mode-merge', enText: 'Merge (Keep existing)' },
  { selector: '#import-mode-replace', enText: 'Replace all' },
  { selector: 'label[for="vault-passphrase"]', enText: 'AES-256 Vault passphrase' },
  { selector: '#vault-passphrase', enPlaceholder: 'Enter >= 4 characters to encrypt or decrypt .afbvault files' },
  { selector: '#btn-export-json span', enText: 'Export plain JSON' },
  { selector: '#btn-export-encrypted span', enText: 'Export AES-256 Vault' },
  { selector: '#btn-import-json span', enText: 'Import JSON / .afbvault' },
  { selector: '#install-guide-box .section-sub-heading', enText: 'Install on Chrome / Edge / Brave' },
  { selector: '#panel-domains .center-band:nth-child(6) .band-title', enText: 'Danger zone' },
  { selector: '.danger-zone-copy .toggle-title', enText: 'Factory reset configuration' },
  { selector: '.danger-zone-copy .toggle-desc', enText: 'Removes all edited profiles, bindings, and restores default starter profiles.' },
  { selector: '#btn-reset-all', enText: 'Reset to defaults' },
];
