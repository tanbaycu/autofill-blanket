import {
  buildDomainEmailAlias,
  extractDomainSlug,
  generateStrongPassword,
  removeVietnameseDiacritics,
} from './generator.js';
import { buildPresetSandboxCard } from './paymentGenerator.js';
import { tr } from './i18n.js';
import type { Profile, SamplePersona, SampleSettings, UILanguage } from './types.js';

function randomInt(maxExclusive: number): number {
  if (maxExclusive <= 1) return 0;
  const buf = new Uint32Array(1);
  globalThis.crypto.getRandomValues(buf);
  return buf[0] % maxExclusive;
}

function randomDigits(length: number): string {
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += String(randomInt(10));
  }
  return out;
}

function randomLowerAlpha(length: number): string {
  const chars = 'abcdefghijklmnopqrstuvwxyz';
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += chars[randomInt(chars.length)];
  }
  return out;
}

function generateUuidV4(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return `${randomLowerAlpha(8)}-${randomDigits(4)}-4${randomDigits(3)}-a${randomDigits(3)}-${randomLowerAlpha(12)}`;
}

function generateRandomVnPhone(): string {
  const prefixes = ['090', '091', '093', '096', '097', '098', '032', '035', '038', '070', '079', '083', '086'];
  const prefix = prefixes[randomInt(prefixes.length)];
  return `${prefix}${randomDigits(7)}`;
}

function generateRandomVnTaxId(): string {
  const head = randomInt(2) === 0 ? '0' : '8';
  return `${head}${randomDigits(9)}`;
}

function generateRandomVnCccd(): string {
  const provinces = ['001', '031', '048', '079', '092'];
  const prov = provinces[randomInt(provinces.length)];
  const centuryGender = randomInt(2) === 0 ? '0' : '1';
  const birthYear = String(85 + randomInt(15)).padStart(2, '0');
  return `${prov}${centuryGender}${birthYear}${randomDigits(6)}`;
}

function formatOffsetDate(daysOffset: number, iso: boolean): string {
  const clamped = Math.max(-3650, Math.min(3650, daysOffset));
  const target = new Date(Date.now() + clamped * 86_400_000);
  const dd = String(target.getDate()).padStart(2, '0');
  const mm = String(target.getMonth() + 1).padStart(2, '0');
  const yyyy = String(target.getFullYear());
  return iso ? `${yyyy}-${mm}-${dd}` : `${dd}/${mm}/${yyyy}`;
}

/**
 * Mở rộng các biến động (Dynamic Template Macros) trong giá trị hồ sơ hoặc trường tùy chỉnh:
 * - `{{domain}}`: tên miền rút gọn (vd: all4vn, github, shopee)
 * - `{{host}}`: hostname đã bỏ tiền tố www.
 * - `{{rand4}}` / `{{rand6}}`: dãy số ngẫu nhiên (chống trùng tài khoản khi QA test)
 * - `{{alpha4}}`: 4 chữ cái thường ngẫu nhiên
 * - `{{date}}`: ngày hiện tại DD/MM/YYYY
 * - `{{iso_date}}`: ngày hiện tại YYYY-MM-DD
 * - `{{plus_days:N}}`: ngày cách hôm nay N ngày dạng ISO YYYY-MM-DD (hỗ trợ số âm/dương)
 * - `{{date_plus:N}}`: ngày cách hôm nay N ngày dạng DD/MM/YYYY
 * - `{{phone_vn}}`: số điện thoại di động Việt Nam 10 số hợp lệ ngẫu nhiên
 * - `{{tax_vn}}`: mã số thuế 10 số ngẫu nhiên
 * - `{{cccd_vn}}`: số CCCD 12 số hợp lệ ngẫu nhiên
 * - `{{timestamp}}`: Unix timestamp (giây)
 * - `{{uuid}}`: UUID v4 chuẩn
 */
export function expandDynamicMacros(rawValue: string, hostname = ''): string {
  if (!rawValue || !rawValue.includes('{{')) {
    return rawValue;
  }

  const now = new Date();
  const dd = String(now.getDate()).padStart(2, '0');
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const yyyy = String(now.getFullYear());
  const cleanHost = hostname.trim().toLowerCase().replace(/^www\./, '') || 'localhost';
  const domainSlug = extractDomainSlug(cleanHost) || 'local';

  return rawValue.replace(
    /\{\{\s*(domain|host|rand4|rand6|alpha4|date|iso_date|timestamp|uuid|phone_vn|tax_vn|cccd_vn|plus_days|date_plus)(?:\s*:\s*(-?\d+))?\s*\}\}/gi,
    (_full, token: string, param?: string) => {
      switch (token.toLowerCase()) {
        case 'domain':
          return domainSlug;
        case 'host':
          return cleanHost;
        case 'rand4':
          return randomDigits(4);
        case 'rand6':
          return randomDigits(6);
        case 'alpha4':
          return randomLowerAlpha(4);
        case 'date':
          return `${dd}/${mm}/${yyyy}`;
        case 'iso_date':
          return `${yyyy}-${mm}-${dd}`;
        case 'plus_days':
          return formatOffsetDate(Number.parseInt(param ?? '0', 10) || 0, true);
        case 'date_plus':
          return formatOffsetDate(Number.parseInt(param ?? '0', 10) || 0, false);
        case 'phone_vn':
          return generateRandomVnPhone();
        case 'tax_vn':
          return generateRandomVnTaxId();
        case 'cccd_vn':
          return generateRandomVnCccd();
        case 'timestamp':
          return String(Math.floor(now.getTime() / 1000));
        case 'uuid':
          return generateUuidV4();
        default:
          return _full;
      }
    },
  );
}

export interface SlashTriggerMatch {
  prefixBefore: string;
  query: string;
}

/**
 * Phát hiện cú pháp gọi bảng chèn nhanh `//` ở đầu ô nhập hoặc ngay sau khoảng trắng.
 * Được thiết kế an toàn tuyệt đối để KHÔNG khớp nhầm đường dẫn URL (`https://`, `http://`).
 */
export function extractSlashTrigger(rawValue: string): SlashTriggerMatch | null {
  if (!rawValue || !rawValue.includes('//')) return null;
  const match = /^([\s\S]*?(?:^|\s))\/\/([a-zA-Z0-9_-]*)$/.exec(rawValue);
  if (!match) return null;
  return {
    prefixBefore: match[1] ?? '',
    query: (match[2] ?? '').toLowerCase(),
  };
}

export interface QuickSlashItem {
  id: string;
  slashKey: string;
  label: string;
  value: string;
  maskedPreview: string;
  isMono?: boolean;
  isPassword?: boolean;
  keywords: string;
}

/**
 * Tạo danh sách lệnh chèn nhanh cho Slash Command Palette (`//` hoặc `Alt+K`),
 * cho phép chèn tức thì mọi dữ liệu hồ sơ, biến động, alias email hoặc thẻ Luhn vào BẤT KỲ ô nào trên web.
 */
export function buildQuickSlashItems(
  profile: Profile | undefined,
  sample: SamplePersona,
  settings: SampleSettings,
  hostname: string,
  lang: UILanguage = 'vi',
): QuickSlashItem[] {
  const items: QuickSlashItem[] = [];
  const expand = (val?: string) => expandDynamicMacros((val ?? '').trim(), hostname);

  const pushItem = (
    slashKey: string,
    label: string,
    value: string,
    opts?: { isMono?: boolean; isPassword?: boolean; extraKw?: string },
  ) => {
    const clean = value.trim();
    if (!clean) return;
    items.push({
      id: `slash:${slashKey}:${items.length}`,
      slashKey,
      label,
      value: clean,
      maskedPreview: opts?.isPassword ? '•'.repeat(Math.min(12, Math.max(8, clean.length))) : clean,
      isMono: opts?.isMono,
      isPassword: opts?.isPassword,
      keywords: removeVietnameseDiacritics(`${slashKey} ${label} ${opts?.extraKw ?? ''} ${opts?.isPassword ? '' : clean}`).toLowerCase(),
    });
  };

  if (profile) {
    pushItem('email', tr(lang, 'Email hồ sơ', 'Profile email'), expand(profile.fields.email), { extraKw: 'mail thu' });
    pushItem('name', tr(lang, 'Họ và tên', 'Full name'), expand(profile.fields.fullName), { extraKw: 'ho ten fullname' });
    pushItem('user', tr(lang, 'Tên người dùng', 'Username'), expand(profile.fields.username), { isMono: true, extraKw: 'username handle' });
    pushItem('phone', tr(lang, 'Số điện thoại', 'Phone number'), expand(profile.fields.phone), { isMono: true, extraKw: 'sdt tel mobile' });
    pushItem('addr', tr(lang, 'Địa chỉ đầy đủ', 'Full address'), [
      expand(profile.fields.address),
      expand(profile.fields.ward),
      expand(profile.fields.district),
      expand(profile.fields.city),
    ].filter(Boolean).join(', '), { extraKw: 'address dia chi nha' });
    pushItem('city', tr(lang, 'Tỉnh / Thành phố', 'City / Province'), expand(profile.fields.city), { extraKw: 'tinh thanh pho' });
    pushItem('tax', tr(lang, 'Mã số thuế (MST)', 'Tax / VAT ID'), expand(profile.fields.taxId), { isMono: true, extraKw: 'mst vat' });
    pushItem('cccd', tr(lang, 'Số CCCD / Định danh', 'National ID'), expand(profile.fields.identityId), { isMono: true, extraKw: 'cmnd identity' });
    pushItem('company', tr(lang, 'Công ty / Tổ chức', 'Company / Org'), expand(profile.fields.company), { extraKw: 'cong ty org' });
    pushItem('dob', tr(lang, 'Ngày sinh', 'Date of birth'), expand(profile.fields.birthDate), { isMono: true, extraKw: 'ngay sinh birthday' });
    pushItem('web', tr(lang, 'Trang web / Portfolio', 'Website / Portfolio'), expand(profile.fields.website), { isMono: true, extraKw: 'url link' });
    pushItem('bio', tr(lang, 'Ghi chú / Giới thiệu', 'Bio / Delivery note'), expand(profile.fields.bio), { extraKw: 'note ghi chu' });

    for (const cf of profile.customFields) {
      const val = expand(cf.value);
      if (!val) continue;
      const slug = removeVietnameseDiacritics(cf.label || 'custom')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '')
        .slice(0, 12) || 'custom';
      pushItem(slug, cf.label || tr(lang, 'Trường tùy chỉnh', 'Custom field'), val, {
        extraKw: cf.keywords.join(' '),
      });
    }
  }

  const aliasEmail = buildDomainEmailAlias(settings.baseEmailForAlias, hostname);
  if (aliasEmail) {
    pushItem('alias', tr(lang, 'Email alias theo trang này', 'Domain +alias email'), aliasEmail, { isMono: true, extraKw: 'email domain' });
  }

  const strongPwd = generateStrongPassword(settings.passwordLength, settings.includeSymbols);
  pushItem(
    'pass',
    tr(
      lang,
      `Mật khẩu mạnh mới (${settings.passwordLength} ký tự)`,
      `New strong password (${settings.passwordLength} chars)`,
    ),
    strongPwd,
    {
      isMono: true,
      isPassword: true,
      extraKw: 'password mat khau strong',
    },
  );

  if (settings.enablePaymentSandbox) {
    const visa = buildPresetSandboxCard('visa', profile?.fields.fullName || sample.fields.fullName);
    pushItem('visa', tr(lang, 'Thẻ Visa Sandbox 4242', 'Visa Sandbox 4242 Card'), visa.formattedNumber, {
      isMono: true,
      extraKw: 'card the thanh toan stripe',
    });
    pushItem('luhn', tr(lang, `Thẻ FakeXYZ ${sample.paymentCard.label}`, `FakeXYZ ${sample.paymentCard.label}`), sample.paymentCard.formattedNumber, {
      isMono: true,
      extraKw: 'card fakexyz sandbox',
    });
  }

  pushItem('zip', tr(lang, 'Mã bưu chính / ZIP FakeXYZ', 'FakeXYZ Postal / ZIP Code'), sample.fields.postalCode, {
    isMono: true,
    extraKw: 'postal billing',
  });
  pushItem('phone_rand', tr(lang, 'SĐT Việt Nam ngẫu nhiên mới', 'Random VN mobile number'), generateRandomVnPhone(), {
    isMono: true,
    extraKw: 'sdt phone random qa vn',
  });
  pushItem('cccd_rand', tr(lang, 'Số CCCD 12 số ngẫu nhiên', 'Random 12-digit VN ID'), generateRandomVnCccd(), {
    isMono: true,
    extraKw: 'cccd cmnd identity random qa',
  });
  pushItem('tax_rand', tr(lang, 'Mã số thuế 10 số ngẫu nhiên', 'Random 10-digit Tax ID'), generateRandomVnTaxId(), {
    isMono: true,
    extraKw: 'mst tax vat random qa',
  });
  pushItem('date', tr(lang, 'Ngày hôm nay (ISO)', 'Today (ISO date)'), expandDynamicMacros('{{iso_date}}', hostname), {
    isMono: true,
    extraKw: 'today ngay hom nay',
  });
  pushItem('next7d', tr(lang, 'Ngày hẹn +7 ngày (ISO)', 'Due date +7 days (ISO)'), expandDynamicMacros('{{plus_days:7}}', hostname), {
    isMono: true,
    extraKw: 'future booking deadline next week',
  });
  pushItem('uuid', tr(lang, 'UUID v4 ngẫu nhiên', 'Random UUID v4'), generateUuidV4(), {
    isMono: true,
    extraKw: 'guid id random',
  });

  return items;
}
