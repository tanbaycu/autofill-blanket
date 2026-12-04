import {
  buildDomainEmailAlias,
  extractDomainSlug,
  generateStrongPassword,
  removeVietnameseDiacritics,
} from './generator.js';
import { buildPresetSandboxCard } from './paymentGenerator.js';
import type { Profile, SamplePersona, SampleSettings } from './types.js';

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

/**
 * Mở rộng các biến động (Dynamic Template Macros) trong giá trị hồ sơ hoặc trường tùy chỉnh:
 * - `{{domain}}`: tên miền rút gọn (vd: all4vn, github, shopee)
 * - `{{host}}`: hostname đã bỏ tiền tố www.
 * - `{{rand4}}` / `{{rand6}}`: dãy số ngẫu nhiên (chống trùng tài khoản khi QA test)
 * - `{{alpha4}}`: 4 chữ cái thường ngẫu nhiên
 * - `{{date}}`: ngày hiện tại DD/MM/YYYY
 * - `{{iso_date}}`: ngày hiện tại YYYY-MM-DD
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
    /\{\{\s*(domain|host|rand4|rand6|alpha4|date|iso_date|timestamp|uuid)\s*\}\}/gi,
    (_full, token: string) => {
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
    pushItem('email', 'Email hồ sơ', expand(profile.fields.email), { extraKw: 'mail thu' });
    pushItem('name', 'Họ và tên', expand(profile.fields.fullName), { extraKw: 'ho ten fullname' });
    pushItem('user', 'Tên người dùng', expand(profile.fields.username), { isMono: true, extraKw: 'username handle' });
    pushItem('phone', 'Số điện thoại', expand(profile.fields.phone), { isMono: true, extraKw: 'sdt tel mobile' });
    pushItem('addr', 'Địa chỉ đầy đủ', [
      expand(profile.fields.address),
      expand(profile.fields.ward),
      expand(profile.fields.district),
      expand(profile.fields.city),
    ].filter(Boolean).join(', '), { extraKw: 'address dia chi nha' });
    pushItem('city', 'Tỉnh / Thành phố', expand(profile.fields.city), { extraKw: 'tinh thanh pho' });
    pushItem('tax', 'Mã số thuế (MST)', expand(profile.fields.taxId), { isMono: true, extraKw: 'mst vat' });
    pushItem('cccd', 'Số CCCD / Định danh', expand(profile.fields.identityId), { isMono: true, extraKw: 'cmnd identity' });
    pushItem('company', 'Công ty / Tổ chức', expand(profile.fields.company), { extraKw: 'cong ty org' });
    pushItem('dob', 'Ngày sinh', expand(profile.fields.birthDate), { isMono: true, extraKw: 'ngay sinh birthday' });
    pushItem('web', 'Trang web / Portfolio', expand(profile.fields.website), { isMono: true, extraKw: 'url link' });
    pushItem('bio', 'Ghi chú / Giới thiệu', expand(profile.fields.bio), { extraKw: 'note ghi chu' });

    for (const cf of profile.customFields) {
      const val = expand(cf.value);
      if (!val) continue;
      const slug = removeVietnameseDiacritics(cf.label || 'custom')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '')
        .slice(0, 12) || 'custom';
      pushItem(slug, cf.label || 'Trường tùy chỉnh', val, {
        extraKw: cf.keywords.join(' '),
      });
    }
  }

  const aliasEmail = buildDomainEmailAlias(settings.baseEmailForAlias, hostname);
  if (aliasEmail) {
    pushItem('alias', 'Email alias theo trang này', aliasEmail, { isMono: true, extraKw: 'email domain' });
  }

  const strongPwd = generateStrongPassword(settings.passwordLength, settings.includeSymbols);
  pushItem('pass', `Mật khẩu mạnh mới (${settings.passwordLength} ký tự)`, strongPwd, {
    isMono: true,
    isPassword: true,
    extraKw: 'password mat khau strong',
  });

  if (settings.enablePaymentSandbox) {
    const visa = buildPresetSandboxCard('visa', profile?.fields.fullName || sample.fields.fullName);
    pushItem('visa', 'Thẻ Visa Sandbox 4242', visa.formattedNumber, {
      isMono: true,
      extraKw: 'card the thanh toan stripe',
    });
    pushItem('luhn', `Thẻ FakeXYZ ${sample.paymentCard.label}`, sample.paymentCard.formattedNumber, {
      isMono: true,
      extraKw: 'card fakexyz sandbox',
    });
  }

  pushItem('zip', 'Mã bưu chính / ZIP FakeXYZ', sample.fields.postalCode, {
    isMono: true,
    extraKw: 'postal billing',
  });
  pushItem('date', 'Ngày hôm nay (ISO)', expandDynamicMacros('{{iso_date}}', hostname), {
    isMono: true,
    extraKw: 'today ngay hom nay',
  });
  pushItem('uuid', 'UUID v4 ngẫu nhiên', generateUuidV4(), {
    isMono: true,
    extraKw: 'guid id random',
  });

  return items;
}
