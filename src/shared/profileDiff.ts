import { isDomainMatchedForProfile, normalizeDomain } from './storage.js';
import type { Profile, StandardFieldKind } from './types.js';

export type ProfileSubmitDiffResult =
  | { action: 'none' }
  | {
      action: 'update';
      targetProfile: Profile;
      mergedFields: Partial<Record<StandardFieldKind, string>>;
      changedCount: number;
    }
  | {
      action: 'create';
      fields: Partial<Record<StandardFieldKind, string>>;
      fieldCount: number;
      suggestedName: string;
    };

function normVal(raw: string | undefined): string {
  return (raw ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
}

/**
 * Đối chiếu dữ liệu người dùng vừa nhập tay khi bấm Gửi biểu mẫu (`submit`) với toàn bộ hồ sơ đã lưu:
 * - Trả về `none` nếu có ít hơn 2 trường hoặc toàn bộ trường đã khớp hệt một hồ sơ sẵn có (không làm phiền).
 * - Trả về `update` nếu khớp định danh (email / username / tên miền + tên) với một hồ sơ nhưng có thêm trường mới hoặc cập nhật.
 * - Trả về `create` nếu là danh tính mới hoàn toàn chưa lưu bao giờ.
 */
export function evaluateSubmittedFieldsDiff(
  capturedRaw: Partial<Record<StandardFieldKind, string>>,
  profiles: readonly Profile[],
  hostname: string,
): ProfileSubmitDiffResult {
  const captured: Partial<Record<StandardFieldKind, string>> = {};
  for (const [k, v] of Object.entries(capturedRaw)) {
    if (typeof v === 'string' && v.trim().length > 0) {
      captured[k as StandardFieldKind] = v.trim();
    }
  }

  const keys = Object.keys(captured) as StandardFieldKind[];
  if (keys.length < 2) {
    return { action: 'none' };
  }

  const capEmail = normVal(captured.email);
  const capUser = normVal(captured.username);
  const capName = normVal(captured.fullName);
  const capPhone = normVal(captured.phone).replace(/[\s.-]+/g, '');

  // Tìm hồ sơ khớp định danh mạnh nhất
  const matchedProfile =
    (capEmail && profiles.find((p) => normVal(p.fields.email) === capEmail)) ||
    (capUser && profiles.find((p) => normVal(p.fields.username) === capUser)) ||
    profiles.find((p) => {
      if (!isDomainMatchedForProfile(p, hostname)) return false;
      if (capName && normVal(p.fields.fullName) === capName) return true;
      if (capPhone && normVal(p.fields.phone).replace(/[\s.-]+/g, '') === capPhone) return true;
      return false;
    }) ||
    null;

  if (matchedProfile) {
    let changedCount = 0;
    const mergedFields: Partial<Record<StandardFieldKind, string>> = {
      ...matchedProfile.fields,
    };

    for (const key of keys) {
      const nextVal = captured[key]!;
      const prevVal = matchedProfile.fields[key]?.trim() ?? '';
      if (normVal(nextVal) !== normVal(prevVal)) {
        mergedFields[key] = nextVal;
        changedCount += 1;
      }
    }

    if (changedCount === 0) {
      return { action: 'none' };
    }

    return {
      action: 'update',
      targetProfile: matchedProfile,
      mergedFields,
      changedCount,
    };
  }

  // Không khớp hồ sơ nào: chỉ đề nghị tạo mới khi có ít nhất một định danh hữu ích
  const hasAnchorIdentity = Boolean(
    captured.email || captured.username || captured.phone || captured.taxId || captured.fullName,
  );
  if (!hasAnchorIdentity) {
    return { action: 'none' };
  }

  const cleanHost = normalizeDomain(hostname);
  const isLocal = !cleanHost || cleanHost === 'localhost' || /^\d+\.\d+\.\d+\.\d+$/.test(cleanHost);
  const suggestedName =
    captured.fullName ||
    (isLocal ? `Hồ sơ lưu nhanh #${profiles.length + 1}` : `Hồ sơ ${cleanHost}`);

  return {
    action: 'create',
    fields: captured,
    fieldCount: keys.length,
    suggestedName,
  };
}
