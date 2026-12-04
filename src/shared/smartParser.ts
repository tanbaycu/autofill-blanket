import type { Profile, StandardFieldKind } from './types.js';

export interface SmartPasteParseResult {
  fields: Partial<Record<StandardFieldKind, string>>;
  detectedCount: number;
  suggestedName?: string;
}

export const SMART_PASTE_DEMO_SAMPLE = [
  'Trần Quốc Tuấn - Senior QA Lead @ Công ty TNHH CloudViet',
  'Email: quoctuan.qa@cloudviet.vn | SĐT: 0978 412 639 | Ngày sinh: 22/08/1995',
  'MST: 0316849201 | CCCD: 079095018273',
  'Đ/c: 85 Cách Mạng Tháng 8, Phường Bến Thành, Quận 1, TP. Hồ Chí Minh',
  'Website: https://github.com/quoctuan-qa',
].join('\n');

function splitNameParts(fullName: string): { firstName: string; lastName: string } {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return { firstName: parts[0] ?? '', lastName: '' };
  return {
    lastName: parts[0],
    firstName: parts.slice(1).join(' '),
  };
}

function cleanFieldValue(raw: string): string {
  return raw.replace(/^[\s:|\-–—]+|[\s,|;]+$/g, '').trim();
}

/**
 * Bóc tách văn bản thô (chữ ký email, tin nhắn Zalo, CV, thông tin xuất hóa đơn VAT)
 * thành các trường Hồ sơ chuẩn 100% offline trong vài mili-giây.
 */
export function parseRawTextToProfileFields(rawText: string): SmartPasteParseResult {
  const text = rawText.replace(/\r\n/g, '\n').trim();
  if (!text) {
    return { fields: {}, detectedCount: 0 };
  }

  const fields: Partial<Record<StandardFieldKind, string>> = {};
  const lines = text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  // 1) Email & Username suy luận
  const emailMatch = /\b([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})\b/.exec(text);
  if (emailMatch) {
    fields.email = emailMatch[1].trim();
  }

  const explicitUserMatch = /(?:username|tên đăng nhập|tên người dùng|tài khoản)\s*[:\-]\s*([a-zA-Z0-9._-]{3,32})/i.exec(text);
  if (explicitUserMatch) {
    fields.username = explicitUserMatch[1].trim();
  } else if (fields.email) {
    fields.username = fields.email.split('@')[0].replace(/[^a-zA-Z0-9._-]/g, '');
  }

  // 2) Website / GitHub / Portfolio
  const urlMatch = /(https?:\/\/[^\s|,;]+)/i.exec(text);
  if (urlMatch) {
    fields.website = urlMatch[1].replace(/[.,;)]+$/, '');
  }

  // 3) Mã số thuế (10 hoặc 13 chữ số có nhãn)
  const taxMatch = /(?:mst|mã số thuế|tax\s*id|vat(?:\s*id)?)\s*[:\-]?\s*(\d{10}(?:-\d{3})?)/i.exec(text);
  if (taxMatch) {
    fields.taxId = taxMatch[1].trim();
  }

  // 4) Số CCCD / CMND (12 số có nhãn hoặc dãy 12 số chuẩn đầu tỉnh VN)
  const cccdLabelMatch = /(?:cccd|cmnd|căn cước|định danh|identity(?:\s*id)?)\s*[:\-]?\s*(\d{9,12})/i.exec(text);
  if (cccdLabelMatch) {
    fields.identityId = cccdLabelMatch[1].trim();
  } else {
    const cccdStandalone = /\b(0\d{2}[0-3]\d{8})\b/.exec(text);
    if (cccdStandalone) {
      fields.identityId = cccdStandalone[1];
    }
  }

  // 5) Số điện thoại Việt Nam hoặc quốc tế (loại trừ nhầm với MST/CCCD)
  const phoneLabelMatch =
    /(?:sđt|sdt|điện thoại|phone|tel|hotline|mobile)\s*[:\-]?\s*(\+?\d[\d\s.-]{8,14}\d)/i.exec(text);
  if (phoneLabelMatch) {
    fields.phone = phoneLabelMatch[1].replace(/[\s.-]+/g, '');
  } else {
    const vnPhoneMatch = /(?<!\d)((?:\+84|84|0)(?:3|5|7|8|9)\d(?:[\s.-]?\d){7})(?!\d)/.exec(text);
    if (vnPhoneMatch) {
      fields.phone = vnPhoneMatch[1].replace(/[\s.-]+/g, '');
    }
  }

  // 6) Ngày sinh
  const dobLabelMatch =
    /(?:ngày sinh|sinh nhật|dob|birthday|date of birth)\s*[:\-]?\s*(\d{1,2}[/-]\d{1,2}[/-]\d{4}|\d{4}[/-]\d{1,2}[/-]\d{1,2})/i.exec(
      text,
    );
  if (dobLabelMatch) {
    fields.birthDate = dobLabelMatch[1].trim();
  } else {
    const dateStandalone = /\b(\d{2}\/\d{2}\/(?:19|20)\d{2})\b/.exec(text);
    if (dateStandalone) {
      fields.birthDate = dateStandalone[1];
    }
  }

  // 7) Dòng tiêu đề dạng "Họ tên - Chức danh @ Công ty" hoặc nhãn tường minh
  const firstLine = lines[0] ?? '';
  const headlineMatch = /^([^|\-@:]{3,42})\s+[-–—|]\s+([^@|]{2,48})(?:\s*@\s*(.+))?$/.exec(firstLine);
  if (headlineMatch && !/email|sđt|đ\/c|địa chỉ|mst|cccd|http/i.test(firstLine)) {
    const nameCandidate = cleanFieldValue(headlineMatch[1]);
    const roleCandidate = cleanFieldValue(headlineMatch[2]);
    const compCandidate = headlineMatch[3] ? cleanFieldValue(headlineMatch[3]) : '';
    if (nameCandidate) fields.fullName = nameCandidate;
    if (roleCandidate) fields.jobTitle = roleCandidate;
    if (compCandidate) fields.company = compCandidate;
  }

  const nameLabelMatch = /(?:họ và tên|họ tên|full\s*name|tên người nhận)\s*[:\-]\s*([^\n|]+)/i.exec(text);
  if (nameLabelMatch) {
    fields.fullName = cleanFieldValue(nameLabelMatch[1]);
  } else if (!fields.fullName && firstLine.length >= 4 && firstLine.length <= 42 && !/[:@/\d]/.test(firstLine)) {
    fields.fullName = cleanFieldValue(firstLine);
  }

  if (fields.fullName) {
    const { firstName, lastName } = splitNameParts(fields.fullName);
    if (firstName) fields.firstName = firstName;
    if (lastName) fields.lastName = lastName;
  }

  const jobLabelMatch = /(?:chức danh|chức vụ|vị trí|nghề nghiệp|job\s*title|role)\s*[:\-]\s*([^\n|]+)/i.exec(text);
  if (jobLabelMatch) {
    fields.jobTitle = cleanFieldValue(jobLabelMatch[1]);
  }

  const companyLabelMatch = /(?:công ty|đơn vị|tổ chức|company|organization)\s*[:\-]\s*([^\n|]+)/i.exec(text);
  if (companyLabelMatch) {
    fields.company = cleanFieldValue(companyLabelMatch[1]);
  } else if (!fields.company) {
    const vnCompanyMatch = /(Công ty\s+(?:TNHH|CP|Cổ phần)[^\n|,;]+)/i.exec(text);
    if (vnCompanyMatch) {
      fields.company = cleanFieldValue(vnCompanyMatch[1]);
    }
  }

  // 8) Địa chỉ 3 cấp Việt Nam (Đ/c: Số nhà, Phường/Xã, Quận/Huyện, Tỉnh/TP)
  const addrLineMatch = /(?:địa chỉ|đ\/c|address)\s*[:\-]\s*([^\n]+)/i.exec(text);
  const addrLine =
    addrLineMatch?.[1]?.trim() ??
    lines.find((line) => /(?:phường|quận|huyện|tp\.|thành phố|tỉnh)/i.test(line) && line.includes(',')) ??
    '';

  if (addrLine) {
    const segments = addrLine
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const remainingStreet: string[] = [];
    for (const seg of segments) {
      if (!fields.ward && /^(?:phường|p\.|xã|thị trấn)(?:\s|$)/i.test(seg)) {
        fields.ward = seg;
      } else if (!fields.district && /^(?:quận|q\.|huyện|thị xã|tp\.\s*thủ đức)(?:\s|$)/i.test(seg)) {
        fields.district = seg;
      } else if (
        !fields.city &&
        (/^(?:tp\.|thành phố|tỉnh)(?:\s|$)/i.test(seg) ||
          /^(?:hà nội|hồ chí minh|đà nẵng|cần thơ|hải phòng)$/i.test(seg))
      ) {
        fields.city = seg;
      } else if (!fields.postalCode && /^\d{5,6}$/.test(seg)) {
        fields.postalCode = seg;
      } else {
        remainingStreet.push(seg);
      }
    }

    if (remainingStreet.length > 0) {
      fields.address = remainingStreet.join(', ');
    }
    if (fields.city || fields.district || fields.ward) {
      fields.country = 'Việt Nam';
    }
  }

  const detectedCount = Object.values(fields).filter((v) => typeof v === 'string' && v.trim().length > 0).length;
  const suggestedName = fields.fullName
    ? fields.company
      ? `${fields.fullName} · ${fields.company.replace(/^Công ty\s+(?:TNHH|CP|Cổ phần)\s+/i, '').slice(0, 20)}`
      : fields.fullName
    : undefined;

  return { fields, detectedCount, suggestedName };
}

export interface StarterProfileTemplate {
  id: string;
  chipLabel: string;
  createProfile: (baseAliasEmail: string) => Profile;
}

/**
 * 4 bộ hồ sơ khởi tạo tức thì 1 chạm cho các kịch bản vận hành thực tế phổ biến nhất.
 */
export const STARTER_PROFILE_TEMPLATES: readonly StarterProfileTemplate[] = [
  {
    id: 'qa-macro',
    chipLabel: '+ QA Macro động',
    createProfile: (baseAliasEmail) => {
      const cleanBase = baseAliasEmail.includes('@') ? baseAliasEmail : 'qa.tester@gmail.com';
      const [localPart, domainPart] = cleanBase.split('@');
      return {
        id: `profile-qa-${Date.now()}`,
        name: 'QA Automation (Macro động)',
        subtitle: 'Tự động sinh tài khoản không trùng theo tên miền & số ngẫu nhiên',
        isDefault: false,
        preferredDomains: ['localhost', '127.0.0.1'],
        fields: {
          fullName: 'QA Tester {{rand4}}',
          firstName: 'Tester {{rand4}}',
          lastName: 'QA',
          gender: 'Nam',
          username: 'qa_{{domain}}_{{rand4}}',
          email: `${localPart.split('+')[0]}+{{domain}}_{{rand4}}@${domainPart}`,
          password: 'Qa#{{rand4}}Auto!26',
          phone: '091234{{rand4}}',
          birthDate: '15/05/1998',
          company: 'QA Lab {{domain}}',
          jobTitle: 'Automation QA Engineer',
          address: '100 Test Street',
          district: 'Quận 1',
          ward: 'Phường Bến Nghé',
          city: 'TP. Hồ Chí Minh',
          country: 'Việt Nam',
          postalCode: '700000',
          website: 'https://{{host}}',
          bio: 'Kiểm thử tự động ngày {{iso_date}} · Mã phiên {{alpha4}}',
        },
        customFields: [
          {
            id: `cf-qa-ref-${Date.now()}`,
            label: 'Mã phiên kiểm thử',
            keywords: ['test id', 'mã phiên', 'reference', 'ticket'],
            value: 'QA-{{domain}}-{{rand4}}',
          },
        ],
        updatedAt: Date.now(),
      };
    },
  },
  {
    id: 'vat-b2b',
    chipLabel: '+ Hóa đơn VAT',
    createProfile: () => ({
      id: `profile-vat-${Date.now()}`,
      name: 'Xuất Hóa đơn VAT & B2B',
      subtitle: 'Bộ thông tin doanh nghiệp xuất hóa đơn GTGT nhanh',
      isDefault: false,
      preferredDomains: [],
      fields: {
        fullName: 'Phạm Hoàng Nam',
        firstName: 'Hoàng Nam',
        lastName: 'Phạm',
        gender: 'Nam',
        username: 'ketoan.namph',
        email: 'hoadon@minhkhanh-tech.vn',
        phone: '0904882190',
        company: 'Công ty TNHH Giải pháp Công nghệ Minh Khánh',
        jobTitle: 'Kế toán trưởng',
        taxId: '0316928475',
        address: '245 Điện Biên Phủ',
        district: 'Quận 3',
        ward: 'Phường Võ Thị Sáu',
        city: 'TP. Hồ Chí Minh',
        country: 'Việt Nam',
        postalCode: '700000',
        website: 'https://minhkhanh-tech.vn',
        bio: 'Vui lòng gửi hóa đơn VAT điện tử về email kế toán đã đăng ký.',
      },
      customFields: [],
      updatedAt: Date.now(),
    }),
  },
  {
    id: 'it-candidate',
    chipLabel: '+ Ứng viên IT',
    createProfile: () => ({
      id: `profile-it-${Date.now()}`,
      name: 'Ứng viên IT / Tuyển dụng',
      subtitle: 'Sẵn sàng link GitHub, Portfolio, LinkedIn cho form ứng tuyển',
      isDefault: false,
      preferredDomains: ['topcv.vn', 'itviec.com', 'linkedin.com'],
      fields: {
        fullName: 'Đặng Minh Khôi',
        firstName: 'Minh Khôi',
        lastName: 'Đặng',
        gender: 'Nam',
        username: 'minhkhoi.dev',
        email: 'minhkhoi.dev@gmail.com',
        phone: '0938124590',
        birthDate: '10/09/1999',
        company: 'Independent Product Studio',
        jobTitle: 'Senior Frontend Engineer',
        address: '56 Nguyễn Đình Chiểu',
        district: 'Quận 1',
        ward: 'Phường Đa Kao',
        city: 'TP. Hồ Chí Minh',
        country: 'Việt Nam',
        postalCode: '700000',
        website: 'https://minhkhoi.dev',
        bio: '5+ năm kinh nghiệm TypeScript, React, Next.js và tối ưu hiệu năng giao diện web.',
      },
      customFields: [
        {
          id: `cf-it-gh-${Date.now()}`,
          label: 'GitHub',
          keywords: ['github', 'git profile'],
          value: 'https://github.com/minhkhoi-dev',
        },
        {
          id: `cf-it-li-${Date.now() + 1}`,
          label: 'LinkedIn',
          keywords: ['linkedin'],
          value: 'https://linkedin.com/in/minhkhoi-dev',
        },
        {
          id: `cf-it-sal-${Date.now() + 2}`,
          label: 'Mức lương mong muốn',
          keywords: ['mức lương', 'expected salary', 'salary'],
          value: '40 - 50 triệu VND (thương lượng)',
        },
      ],
      updatedAt: Date.now(),
    }),
  },
  {
    id: 'us-taxfree',
    chipLabel: '+ US Tax-Free 19801',
    createProfile: () => ({
      id: `profile-us-${Date.now()}`,
      name: 'US SaaS Trial (Delaware 19801)',
      subtitle: 'Địa chỉ bang miễn thuế Hoa Kỳ cho biểu mẫu thanh toán quốc tế',
      isDefault: false,
      preferredDomains: ['stripe.com', 'vercel.com'],
      fields: {
        fullName: 'Ethan Parker',
        firstName: 'Ethan',
        lastName: 'Parker',
        gender: 'Male',
        username: 'ethanparker_{{rand4}}',
        email: 'ethan.parker+{{domain}}@example.com',
        phone: '+1 302 555 0194',
        birthDate: '1996-04-18',
        company: 'Northstar Digital Labs',
        jobTitle: 'Product Engineer',
        address: '1209 Orange Street',
        district: 'Delaware',
        ward: 'Suite 400',
        city: 'Wilmington',
        country: 'United States',
        postalCode: '19801',
        website: 'https://northstarlabs.dev',
        bio: 'Sandbox billing profile for Delaware tax-free checkout verification.',
      },
      customFields: [],
      updatedAt: Date.now(),
    }),
  },
];
