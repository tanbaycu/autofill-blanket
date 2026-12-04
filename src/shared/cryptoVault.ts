import { normalizeDomain, normalizeState } from './storage.js';
import type { ExtensionState, Profile, StandardFieldKind } from './types.js';

export const VAULT_FORMAT = 'afb-encrypted-vault' as const;
const VAULT_KDF_ITERATIONS = 150_000;

export interface EncryptedVaultEnvelope {
  format: typeof VAULT_FORMAT;
  version: 1;
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  saltBase64: string;
  ivBase64: string;
  cipherBase64: string;
  exportedAt: string;
}

export interface StateMergeReport {
  state: ExtensionState;
  addedProfiles: number;
  updatedProfiles: number;
  addedBindings: number;
}

function bytesToBase64(bytes: Uint8Array): string {
  if (typeof btoa === 'function') {
    let binary = '';
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
      binary += String.fromCharCode(...slice);
    }
    return btoa(binary);
  }
  const Buf = (globalThis as { Buffer?: typeof Buffer }).Buffer;
  if (Buf) {
    return Buf.from(bytes).toString('base64');
  }
  throw new Error('Môi trường hiện tại không hỗ trợ mã hóa Base64.');
}

function base64ToBytes(base64: string): Uint8Array {
  if (typeof atob === 'function') {
    const binary = atob(base64);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      out[i] = binary.charCodeAt(i);
    }
    return out;
  }
  const Buf = (globalThis as { Buffer?: typeof Buffer }).Buffer;
  if (Buf) {
    return new Uint8Array(Buf.from(base64, 'base64'));
  }
  throw new Error('Môi trường hiện tại không hỗ trợ giải mã Base64.');
}

async function deriveAesGcmKey(
  passphrase: string,
  salt: Uint8Array,
  iterations: number,
  usages: KeyUsage[],
): Promise<CryptoKey> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error('Trình duyệt hiện tại không hỗ trợ Web Crypto API (crypto.subtle).');
  }
  const encoder = new TextEncoder();
  const baseKey = await subtle.importKey(
    'raw',
    encoder.encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  return subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt as BufferSource,
      iterations,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    usages,
  );
}

/**
 * Kiểm tra đối tượng JSON có phải phong bì Vault mã hóa AES-256-GCM hợp lệ của Auto-Fill Blanket không.
 */
export function isEncryptedVaultPayload(raw: unknown): raw is EncryptedVaultEnvelope {
  if (!raw || typeof raw !== 'object') return false;
  const candidate = raw as Partial<EncryptedVaultEnvelope>;
  return (
    candidate.format === VAULT_FORMAT &&
    candidate.version === 1 &&
    typeof candidate.saltBase64 === 'string' &&
    candidate.saltBase64.length > 0 &&
    typeof candidate.ivBase64 === 'string' &&
    candidate.ivBase64.length > 0 &&
    typeof candidate.cipherBase64 === 'string' &&
    candidate.cipherBase64.length > 0
  );
}

/**
 * Mã hóa toàn bộ cấu hình & hồ sơ thành gói Vault chuẩn AES-256-GCM (PBKDF2 SHA-256 150.000 vòng)
 * giúp sao lưu an toàn cả mật khẩu, CCCD và API Key AI mà không lộ văn bản thuần.
 */
export async function encryptStateToVault(
  state: ExtensionState,
  passphrase: string,
  includeApiKey = true,
): Promise<EncryptedVaultEnvelope> {
  const cleanPass = passphrase.trim();
  if (cleanPass.length < 4) {
    throw new Error('Mật khẩu mã hóa cần tối thiểu 4 ký tự.');
  }

  const normalized = normalizeState(state);
  const payloadState: ExtensionState = includeApiKey
    ? normalized
    : {
        ...normalized,
        aiSettings: {
          ...normalized.aiSettings,
          apiKey: '',
        },
      };

  const salt = new Uint8Array(16);
  const iv = new Uint8Array(12);
  globalThis.crypto.getRandomValues(salt);
  globalThis.crypto.getRandomValues(iv);

  const key = await deriveAesGcmKey(cleanPass, salt, VAULT_KDF_ITERATIONS, ['encrypt']);
  const plaintext = new TextEncoder().encode(JSON.stringify(payloadState));
  const cipherBuffer = await globalThis.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    key,
    plaintext,
  );

  return {
    format: VAULT_FORMAT,
    version: 1,
    kdf: 'PBKDF2-SHA256',
    iterations: VAULT_KDF_ITERATIONS,
    saltBase64: bytesToBase64(salt),
    ivBase64: bytesToBase64(iv),
    cipherBase64: bytesToBase64(new Uint8Array(cipherBuffer)),
    exportedAt: new Date().toISOString(),
  };
}

/**
 * Giải mã phong bì Vault AES-256-GCM và chuẩn hóa trạng thái ExtensionState.
 */
export async function decryptVaultToState(
  envelope: EncryptedVaultEnvelope,
  passphrase: string,
): Promise<ExtensionState> {
  const cleanPass = passphrase.trim();
  if (!cleanPass) {
    throw new Error('Vui lòng nhập mật khẩu giải mã cho tệp Vault này.');
  }

  try {
    const salt = base64ToBytes(envelope.saltBase64);
    const iv = base64ToBytes(envelope.ivBase64);
    const ciphertext = base64ToBytes(envelope.cipherBase64);
    const iterations =
      typeof envelope.iterations === 'number' && envelope.iterations >= 10_000
        ? envelope.iterations
        : VAULT_KDF_ITERATIONS;

    const key = await deriveAesGcmKey(cleanPass, salt, iterations, ['decrypt']);
    const plainBuffer = await globalThis.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv as BufferSource },
      key,
      ciphertext as BufferSource,
    );
    const text = new TextDecoder().decode(plainBuffer);
    return normalizeState(JSON.parse(text));
  } catch {
    throw new Error('Mật khẩu giải mã không đúng hoặc tệp Vault đã bị hỏng.');
  }
}

function normalizeMatchName(raw: string): string {
  return raw.trim().toLowerCase().replace(/\s+/g, ' ');
}

function normalizeMatchEmail(raw: string | undefined): string {
  return (raw ?? '').trim().toLowerCase();
}

/**
 * Gộp thông minh tệp sao lưu nhập vào trạng thái hiện có (không ghi đè mất hồ sơ cũ):
 * - Hồ sơ trùng `id` hoặc trùng cặp `(tên + email)` sẽ được bổ sung các trường còn thiếu, tên miền ưu tiên và trường tùy chỉnh mới.
 * - Hồ sơ mới hoàn toàn sẽ được thêm vào danh sách (`isDefault: false` để giữ nguyên hồ sơ mặc định hiện tại).
 * - Gộp tập hợp `disabledDomains`, `autoFillDomains`, và `siteBindings` không trùng lặp.
 */
export function mergeExtensionStates(
  current: ExtensionState,
  incoming: ExtensionState,
): StateMergeReport {
  const base = normalizeState(current);
  const inc = normalizeState(incoming);

  const mergedProfiles: Profile[] = structuredClone(base.profiles);
  const existingIds = new Set(mergedProfiles.map((p) => p.id));
  let addedProfiles = 0;
  let updatedProfiles = 0;

  for (const incomingProfile of inc.profiles) {
    const incName = normalizeMatchName(incomingProfile.name);
    const incEmail = normalizeMatchEmail(incomingProfile.fields.email);

    const matched = mergedProfiles.find((existing) => {
      if (existing.id === incomingProfile.id) return true;
      if (incName && incEmail) {
        return (
          normalizeMatchName(existing.name) === incName &&
          normalizeMatchEmail(existing.fields.email) === incEmail
        );
      }
      return false;
    });

    if (matched) {
      let changed = false;
      for (const [key, val] of Object.entries(incomingProfile.fields) as Array<
        [StandardFieldKind, string | undefined]
      >) {
        const cleanVal = (val ?? '').trim();
        if (cleanVal && !(matched.fields[key] ?? '').trim()) {
          matched.fields[key] = cleanVal;
          changed = true;
        }
      }

      const existingDomains = new Set((matched.preferredDomains ?? []).map(normalizeDomain));
      for (const d of incomingProfile.preferredDomains ?? []) {
        const cleanDomain = normalizeDomain(d);
        if (cleanDomain && !existingDomains.has(cleanDomain)) {
          existingDomains.add(cleanDomain);
          changed = true;
        }
      }
      matched.preferredDomains = Array.from(existingDomains);

      for (const cf of incomingProfile.customFields) {
        const cfLabel = normalizeMatchName(cf.label);
        const dup = matched.customFields.some(
          (item) => item.id === cf.id || (cfLabel && normalizeMatchName(item.label) === cfLabel),
        );
        if (!dup) {
          matched.customFields.push(structuredClone(cf));
          changed = true;
        }
      }

      if (changed) {
        matched.updatedAt = Date.now();
        updatedProfiles += 1;
      }
    } else {
      const cloned = structuredClone(incomingProfile);
      cloned.isDefault = false;
      if (existingIds.has(cloned.id)) {
        cloned.id = `${cloned.id}-imp-${Date.now()}-${addedProfiles + 1}`;
      }
      existingIds.add(cloned.id);
      mergedProfiles.push(cloned);
      addedProfiles += 1;
    }
  }

  const disabledDomains = Array.from(
    new Set([...base.settings.disabledDomains, ...inc.settings.disabledDomains]),
  ).sort();

  const autoFillDomains = Array.from(
    new Set([...base.settings.autoFillDomains, ...inc.settings.autoFillDomains]),
  ).sort();

  const mergedBindings = [...base.settings.siteBindings];
  const bindingKeys = new Set(
    mergedBindings.map((b) => `${normalizeDomain(b.hostname)}::${b.selectorKey}`),
  );
  let addedBindings = 0;

  for (const b of inc.settings.siteBindings) {
    const key = `${normalizeDomain(b.hostname)}::${b.selectorKey}`;
    if (!bindingKeys.has(key)) {
      bindingKeys.add(key);
      mergedBindings.push(structuredClone(b));
      addedBindings += 1;
    }
  }

  const nextState = normalizeState({
    ...base,
    profiles: mergedProfiles,
    aiSettings: {
      ...base.aiSettings,
      apiKey: base.aiSettings.apiKey || inc.aiSettings.apiKey,
    },
    settings: {
      ...base.settings,
      disabledDomains,
      autoFillDomains,
      siteBindings: mergedBindings,
    },
  });

  return {
    state: nextState,
    addedProfiles,
    updatedProfiles,
    addedBindings,
  };
}
