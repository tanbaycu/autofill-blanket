import { applyFillAssignments } from '../filler/domFiller.js';
import type {
  DetectedField,
  FieldKind,
  FillAssignment,
  FillSnapshotItem,
  FillableElement,
} from '../shared/types.js';
import type { AIFillSuggestionItem } from './types.js';

export * from './aiClient.js';
export * from './contextExtractor.js';
export * from './promptBuilder.js';
export * from './screenshotHelper.js';
export * from './types.js';

const KNOWN_FIELD_KINDS = new Set<string>([
  'username',
  'email',
  'password',
  'fullName',
  'firstName',
  'lastName',
  'gender',
  'phone',
  'birthDate',
  'birthDay',
  'birthMonth',
  'birthYear',
  'company',
  'jobTitle',
  'taxId',
  'identityId',
  'address',
  'district',
  'ward',
  'city',
  'country',
  'postalCode',
  'website',
  'bio',
  'cardNumber',
  'cardHolder',
  'cardExpiry',
  'cardExpiryMonth',
  'cardExpiryYear',
  'cardCvc',
  'currentPassword',
  'confirmPassword',
  'loginIdentifier',
  'custom',
]);

/**
 * Áp dụng danh sách gợi ý đã kiểm định từ AI Vision vào DOM qua đúng bộ điền `applyFillAssignments`
 * (kế thừa trọn vẹn React/Vue tracking, khớp `<select>` thông minh, Async Cascading Select và Hoàn tác 1 chạm).
 */
export function applyAIFillSuggestions(
  elementMap: ReadonlyMap<
    string,
    { element: FillableElement; heuristicKind: string; label: string }
  >,
  suggestions: readonly AIFillSuggestionItem[],
  onCascadeSettled?: (count: number) => void,
): { appliedCount: number; snapshot: FillSnapshotItem[] } {
  const assignments: FillAssignment[] = [];

  for (const item of suggestions) {
    const entry = elementMap.get(item.fieldId);
    if (!entry || !entry.element.isConnected) continue;

    const kind: FieldKind = KNOWN_FIELD_KINDS.has(entry.heuristicKind)
      ? (entry.heuristicKind as FieldKind)
      : 'custom';

    const field: DetectedField = {
      element: entry.element,
      kind,
      labelText: item.detectedPurpose || entry.label,
      confidence: item.confidence,
      reason: `AI Vision · ${item.detectedPurpose}`,
    };

    assignments.push({
      field,
      value: item.value,
      maskedPreview: item.value,
    });
  }

  if (assignments.length === 0) {
    return { appliedCount: 0, snapshot: [] };
  }

  const snapshot = applyFillAssignments(assignments, { onCascadeSettled });
  return { appliedCount: assignments.length, snapshot };
}
