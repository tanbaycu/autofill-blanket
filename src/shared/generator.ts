import { generateLuhnSandboxCard } from './paymentGenerator.js';
import type { SamplePersona, SampleSettings } from './types.js';

const VI_LAST_NAMES = [
  'Nguyễn',
  'Trần',
  'Lê',
  'Phạm',
  'Hoàng',
  'Huỳnh',
  'Phan',
  'Vũ',
  'Đặng',
  'Bùi',
  'Đỗ',
  'Ngô',
];

const VI_FIRST_NAMES = [
  'Minh Khôi',
  'Gia Hưng',
  'Khánh Linh',
  'Thu Hà',
  'Quốc Bảo',
  'Ngọc Anh',
  'Thanh Tùng',
  'Phương Thảo',
  'Đức Anh',
  'Hoài Nam',
  'Mai Chi',
  'Tuấn Kiệt',
];

const EN_FIRST_NAMES = [
  'Daniel',
  'Hannah',
  'Lucas',
  'Claire',
  'Nathan',
  'Maya',
  'Ethan',
  'Nora',
];

const EN_LAST_NAMES = [
  'Carter',
  'Bennett',
  'Brooks',
  'Hayes',
  'Foster',
  'Morgan',
  'Reed',
  'Parker',
];

const VI_STREETS = [
  'Nguyễn Thị Minh Khai',
  'Lê Lợi',
  'Hai Bà Trưng',
  'Xuân Thủy',
  'Trần Hưng Đạo',
  'Nguyễn Văn Linh',
  'Phan Xích Long',
  'Võ Văn Tần',
];

const VI_CITIES: Array<{
  city: string;
  district: string;
  ward: string;
  postalCode: string;
  provinceCode: string;
}> = [
  { city: 'TP. Hồ Chí Minh', district: 'Quận 1', ward: 'Phường Bến Nghé', postalCode: '700000', provinceCode: '079' },
  { city: 'Hà Nội', district: 'Quận Cầu Giấy', ward: 'Phường Dịch Vọng Hậu', postalCode: '100000', provinceCode: '001' },
  { city: 'Đà Nẵng', district: 'Quận Hải Châu', ward: 'Phường Thạch Thang', postalCode: '550000', provinceCode: '048' },
  { city: 'Cần Thơ', district: 'Quận Ninh Kiều', ward: 'Phường Tân An', postalCode: '900000', provinceCode: '092' },
  { city: 'Hải Phòng', district: 'Quận Ngô Quyền', ward: 'Phường Máy Tơ', postalCode: '180000', provinceCode: '031' },
];

const VI_PHONE_PREFIXES = ['090', '091', '093', '096', '097', '098', '035', '038', '086'];

const SAMPLE_COMPANIES_VI = [
  'Công ty Giải pháp Số An Khang',
  'Xưởng Thiết kế Bắc Nam',
  'Công ty Công nghệ Minh Việt',
  'Văn phòng Dữ liệu Trực tuyến',
];

const SAMPLE_COMPANIES_EN = [
  'Northstar Digital Labs',
  'Clearline Systems',
  'Harbor Point Studio',
  'Redwood Commerce',
];

const SAMPLE_JOB_TITLES_VI = [
  'Kỹ sư Phần mềm',
  'Chuyên viên Sản phẩm',
  'Trưởng nhóm Vận hành',
  'Thiết kế Giao diện UI/UX',
];

const SAMPLE_JOB_TITLES_EN = [
  'Software Engineer',
  'Product Manager',
  'Operations Lead',
  'Product Designer',
];

const SAMPLE_BIOS_VI = [
  'Giao giờ hành chính, vui lòng gọi trước 15 phút.',
  'Cần xuất hóa đơn điện tử về email đã đăng ký.',
  'Liên hệ qua email hoặc số điện thoại giờ làm việc.',
];

const SAMPLE_BIOS_EN = [
  'Please call 15 minutes before delivery.',
  'Send digital invoice to the registered billing email.',
  'Available for follow-up via email during business hours.',
];

function randomInt(maxExclusive: number): number {
  if (maxExclusive <= 1) return 0;
  const buf = new Uint32Array(1);
  globalThis.crypto.getRandomValues(buf);
  return buf[0] % maxExclusive;
}

function pick<T>(items: readonly T[]): T {
  return items[randomInt(items.length)];
}

/**
 * Chuẩn hóa chuỗi tiếng Việt sang ASCII không dấu (kể cả ký tự đ/Đ),
 * dùng chung cho tạo username, email mẫu và so khớp từ khóa biểu mẫu.
 */
export function removeVietnameseDiacritics(input: string): string {
  return input
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

/**
 * Rút trích tên ngắn gọn của trang web từ hostname để tạo email alias dễ quản lý
 * (ví dụ: all4vn.id.vn -> all4vn, shop.example.co.uk -> example).
 */
export function extractDomainSlug(hostname: string): string {
  const clean = hostname.trim().toLowerCase().replace(/^www\./, '');
  if (!clean || clean === 'localhost' || /^\d+\.\d+\.\d+\.\d+$/.test(clean)) {
    return 'local';
  }
  const parts = clean.split('.').filter(Boolean);
  if (parts.length === 0) return 'site';
  if (parts.length === 1) return parts[0].replace(/[^a-z0-9]/g, '') || 'site';

  // Các hậu tố tên miền cấp 2 phổ biến tại Việt Nam và quốc tế
  const secondLevelSuffixes = new Set(['id', 'com', 'co', 'edu', 'gov', 'org', 'net', 'ac']);
  let label = parts[0];
  if (parts.length >= 3 && secondLevelSuffixes.has(parts[parts.length - 2])) {
    label = parts[parts.length - 3];
  } else if (parts.length >= 2) {
    label = parts[parts.length - 2];
  }
  return label.replace(/[^a-z0-9]/g, '').slice(0, 18) || 'site';
}

/**
 * Tạo địa chỉ email dạng +alias theo tên miền hiện tại (ví dụ: taubaycu+all4vn@gmail.com).
 * Tự loại bỏ tag +cũ nếu email gốc vốn đã có dấu cộng.
 */
export function buildDomainEmailAlias(baseEmail: string, hostname: string): string | null {
  const trimmed = baseEmail.trim();
  const atIndex = trimmed.indexOf('@');
  if (atIndex <= 0 || atIndex === trimmed.length - 1) {
    return null;
  }

  const localPart = trimmed.slice(0, atIndex).split('+')[0];
  const domainPart = trimmed.slice(atIndex + 1);
  if (!localPart || !domainPart.includes('.')) {
    return null;
  }

  const slug = extractDomainSlug(hostname);
  return `${localPart}+${slug}@${domainPart}`;
}

/**
 * Sinh mật khẩu ngẫu nhiên an toàn bằng Web Crypto (crypto.getRandomValues),
 * đảm bảo luôn chứa đủ chữ hoa, chữ thường, chữ số và ký tự đặc biệt dễ gõ.
 */
export function generateStrongPassword(length = 14, includeSymbols = true): string {
  const safeLength = Math.min(32, Math.max(8, Math.floor(length)));
  const lowers = 'abcdefghijkmnopqrstuvwxyz'; // Bỏ chữ l để tránh nhầm với số 1
  const uppers = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // Bỏ chữ I, O để tránh nhầm với 1, 0
  const digits = '23456789';
  const symbols = '!@#$%&*?';

  const requiredSets = includeSymbols
    ? [lowers, uppers, digits, symbols]
    : [lowers, uppers, digits];
  const fullPool = requiredSets.join('');

  const chars: string[] = requiredSets.map((set) => set[randomInt(set.length)]);
  while (chars.length < safeLength) {
    chars.push(fullPool[randomInt(fullPool.length)]);
  }

  // Trộn Fisher-Yates dùng nguồn ngẫu nhiên mật mã học
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = randomInt(i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }

  return chars.join('');
}

const US_LOCATIONS: Array<{
  street: string;
  district: string;
  city: string;
  postalCode: string;
  phoneArea: string;
}> = [
  { street: '1201 N Market St', district: 'Delaware (DE)', city: 'Wilmington', postalCode: '19801', phoneArea: '302' },
  { street: '760 SW 9th Ave', district: 'Oregon (OR)', city: 'Portland', postalCode: '97204', phoneArea: '503' },
  { street: '548 Market St', district: 'California (CA)', city: 'San Francisco', postalCode: '94105', phoneArea: '415' },
  { street: '350 Fifth Ave', district: 'New York (NY)', city: 'New York', postalCode: '10001', phoneArea: '212' },
];

const UK_LOCATIONS: Array<{
  street: string;
  district: string;
  city: string;
  postalCode: string;
}> = [
  { street: '221B Baker Street', district: 'Westminster', city: 'London', postalCode: 'SW1A 1AA' },
  { street: '45 King Street', district: 'City Centre', city: 'Manchester', postalCode: 'M1 1AE' },
];

const JP_LOCATIONS: Array<{
  street: string;
  district: string;
  city: string;
  postalCode: string;
}> = [
  { street: '1-1-1 Marunouchi', district: 'Chiyoda-ku', city: 'Tokyo', postalCode: '100-0001' },
  { street: '2-24-12 Shibuya', district: 'Shibuya-ku', city: 'Tokyo', postalCode: '150-0002' },
];

const JP_FIRST_NAMES = ['Haruto', 'Yuki', 'Ren', 'Aoi', 'Sora', 'Hina'];
const JP_LAST_NAMES = ['Sato', 'Suzuki', 'Takahashi', 'Tanaka', 'Watanabe', 'Ito'];

/**
 * Sinh trọn bộ danh tính mẫu FakeXYZ nhất quán theo 4 khu vực (VN, US Tax-Free, UK, JP)
 * đi kèm thẻ thanh toán kiểm thử Luhn hợp lệ để thử nghiệm cổng thanh toán Sandbox.
 */
export function generateSamplePersona(
  hostname: string,
  settings: SampleSettings,
): SamplePersona {
  const suffixNum = String(10 + randomInt(89));
  const password = generateStrongPassword(settings.passwordLength, settings.includeSymbols);
  const aliasEmail = buildDomainEmailAlias(settings.baseEmailForAlias, hostname);
  const cardBrand = settings.defaultCardBrand ?? 'visa';
  const effectiveLocale = settings.locale === 'en' ? 'us' : settings.locale;

  if (effectiveLocale === 'us' || effectiveLocale === 'uk' || effectiveLocale === 'jp') {
    const firstName = effectiveLocale === 'jp' ? pick(JP_FIRST_NAMES) : pick(EN_FIRST_NAMES);
    const lastName = effectiveLocale === 'jp' ? pick(JP_LAST_NAMES) : pick(EN_LAST_NAMES);
    const fullName = `${firstName} ${lastName}`;
    const handle = `${firstName.toLowerCase()}.${lastName.toLowerCase()}${suffixNum}`;
    const email = `${handle}@example.com`;
    const year = 1991 + randomInt(12);
    const month = String(1 + randomInt(12)).padStart(2, '0');
    const day = String(1 + randomInt(27)).padStart(2, '0');

    let phone = `415555${String(1000 + randomInt(8999))}`;
    let address = '548 Market St';
    let district = 'California (CA)';
    let ward = 'Suite 400';
    let city = 'San Francisco';
    let country = 'United States';
    let postalCode = '94105';
    let taxId = `${10 + randomInt(89)}-${String(1000000 + randomInt(8999999))}`;
    let identityId = `US${String(10000000 + randomInt(89999999))}`;

    if (effectiveLocale === 'us') {
      const us = pick(US_LOCATIONS);
      phone = `${us.phoneArea}555${String(1000 + randomInt(8999))}`;
      address = us.street;
      district = us.district;
      city = us.city;
      country = 'United States';
      postalCode = us.postalCode;
    } else if (effectiveLocale === 'uk') {
      const uk = pick(UK_LOCATIONS);
      phone = `07700900${String(100 + randomInt(899))}`;
      address = uk.street;
      district = uk.district;
      ward = 'Flat 4B';
      city = uk.city;
      country = 'United Kingdom';
      postalCode = uk.postalCode;
      taxId = `GB${String(100000000 + randomInt(899999999))}`;
      identityId = `UK${String(10000000 + randomInt(89999999))}`;
    } else {
      const jp = pick(JP_LOCATIONS);
      phone = `090${String(10000000 + randomInt(89999999))}`;
      address = jp.street;
      district = jp.district;
      ward = '3F';
      city = jp.city;
      country = 'Japan';
      postalCode = jp.postalCode;
      taxId = `T${String(1000000000000 + randomInt(899999999999))}`;
      identityId = `JP${String(10000000 + randomInt(89999999))}`;
    }

    const paymentCard = generateLuhnSandboxCard(cardBrand, fullName);

    return {
      id: `sample-${Date.now()}-${suffixNum}`,
      displayName: fullName,
      aliasEmail,
      paymentCard,
      fields: {
        fullName,
        firstName,
        lastName,
        gender: randomInt(2) === 0 ? 'Male' : 'Female',
        username: handle.replace('.', ''),
        email,
        password,
        phone,
        birthDate: `${year}-${month}-${day}`,
        company: pick(SAMPLE_COMPANIES_EN),
        jobTitle: pick(SAMPLE_JOB_TITLES_EN),
        taxId,
        identityId,
        address,
        district,
        ward,
        city,
        country,
        postalCode,
        website: `https://${handle.replace('.', '')}.dev`,
        bio: pick(SAMPLE_BIOS_EN),
      },
    };
  }

  const lastName = pick(VI_LAST_NAMES);
  const firstName = pick(VI_FIRST_NAMES);
  const fullName = `${lastName} ${firstName}`;
  const asciiFirst = removeVietnameseDiacritics(firstName).toLowerCase().replace(/\s+/g, '');
  const asciiLast = removeVietnameseDiacritics(lastName).toLowerCase().replace(/\s+/g, '');
  const username = `${asciiFirst}${suffixNum}`;
  const email = `${asciiFirst}.${asciiLast}${suffixNum}@gmail.com`;

  const phonePrefix = pick(VI_PHONE_PREFIXES);
  const phoneTail = String(1000000 + randomInt(8999999));
  const phone = `${phonePrefix}${phoneTail}`;

  const loc = pick(VI_CITIES);
  const streetNo = 12 + randomInt(240);
  const street = pick(VI_STREETS);
  const year = 1993 + randomInt(11);
  const month = String(1 + randomInt(12)).padStart(2, '0');
  const day = String(1 + randomInt(27)).padStart(2, '0');
  const yearTail = String(year).slice(-2);
  const identityId = `${loc.provinceCode}${randomInt(2)}${yearTail}${String(100000 + randomInt(899999))}`;
  const taxId = `${loc.provinceCode.slice(1)}${String(10000000 + randomInt(89999999))}`;
  const paymentCard = generateLuhnSandboxCard(cardBrand, fullName);

  return {
    id: `sample-${Date.now()}-${suffixNum}`,
    displayName: fullName,
    aliasEmail,
    paymentCard,
    fields: {
      fullName,
      firstName,
      lastName,
      gender: randomInt(2) === 0 ? 'Nam' : 'Nữ',
      username,
      email,
      password,
      phone,
      birthDate: `${day}/${month}/${year}`,
      company: pick(SAMPLE_COMPANIES_VI),
      jobTitle: pick(SAMPLE_JOB_TITLES_VI),
      taxId,
      identityId,
      address: `${streetNo} ${street}`,
      district: loc.district,
      ward: loc.ward,
      city: loc.city,
      country: 'Việt Nam',
      postalCode: loc.postalCode,
      website: `https://${username}.vn`,
      bio: pick(SAMPLE_BIOS_VI),
    },
  };
}

/**
 * Bộ nhớ đệm danh tính mẫu gắn theo hostname + khu vực + mạng thẻ trong suốt phiên làm việc.
 */
const stickyPersonaCache = new Map<string, SamplePersona>();

export function getOrCreateStickySamplePersona(
  hostname: string,
  settings: SampleSettings,
  forceReroll = false,
): SamplePersona {
  const key = `${hostname.trim().toLowerCase() || 'local'}::${settings.locale}::${settings.defaultCardBrand ?? 'visa'}::${settings.baseEmailForAlias.trim().toLowerCase()}`;
  if (!forceReroll) {
    const cached = stickyPersonaCache.get(key);
    if (cached) return cached;
  }
  const fresh = generateSamplePersona(hostname, settings);
  stickyPersonaCache.set(key, fresh);
  return fresh;
}

export function clearStickySampleCache(): void {
  stickyPersonaCache.clear();
}
