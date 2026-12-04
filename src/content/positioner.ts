import type { FillableElement } from '../shared/types.js';

export interface PopoverCoordinates {
  left: number;
  top: number;
  width: number;
  placement: 'bottom' | 'top';
}

export interface TriggerCoordinates {
  left: number;
  top: number;
  visible: boolean;
}

const VIEWPORT_MARGIN = 12;
const POPOVER_GAP = 6;
const MIN_POPOVER_WIDTH = 304;
const MAX_POPOVER_WIDTH = 376;

/**
 * Tính tọa độ neo cho Popover dưới ô input (hoặc lật lên trên nếu không đủ không gian dưới),
 * đồng thời kẹp gọn trong khung nhìn viewport để không bao giờ bị cắt chữ trên màn hình nhỏ.
 */
export function computePopoverCoordinates(
  anchor: FillableElement,
  measuredHeight: number,
): PopoverCoordinates {
  const rect = anchor.getBoundingClientRect();
  const vw = window.innerWidth;
  const vh = window.innerHeight;

  const targetWidth = Math.min(
    MAX_POPOVER_WIDTH,
    Math.max(MIN_POPOVER_WIDTH, Math.round(rect.width)),
    Math.max(260, vw - VIEWPORT_MARGIN * 2),
  );

  const estimatedHeight = Math.max(120, measuredHeight || 220);
  const spaceBelow = vh - rect.bottom - VIEWPORT_MARGIN;
  const spaceAbove = rect.top - VIEWPORT_MARGIN;

  let placement: 'bottom' | 'top' = 'bottom';
  let top = rect.bottom + POPOVER_GAP;

  if (spaceBelow < estimatedHeight && spaceAbove > spaceBelow) {
    placement = 'top';
    top = Math.max(VIEWPORT_MARGIN, rect.top - POPOVER_GAP - estimatedHeight);
  } else {
    top = Math.min(top, Math.max(VIEWPORT_MARGIN, vh - estimatedHeight - VIEWPORT_MARGIN));
  }

  const maxLeft = Math.max(VIEWPORT_MARGIN, vw - targetWidth - VIEWPORT_MARGIN);
  const left = Math.min(Math.max(VIEWPORT_MARGIN, rect.left), maxLeft);

  return {
    left: Math.round(left),
    top: Math.round(top),
    width: Math.round(targetWidth),
    placement,
  };
}

/**
 * Tính vị trí nút biểu tượng nhỏ nổi trong mép phải của ô input đang focus.
 * Với ô password hoặc date, tự động lùi thêm 30px sang trái để không đè lên icon con mắt/lịch mặc định của trình duyệt.
 */
export function computeTriggerCoordinates(anchor: FillableElement): TriggerCoordinates {
  const rect = anchor.getBoundingClientRect();
  const vw = window.innerWidth;
  const vh = window.innerHeight;

  const isInViewport =
    rect.width >= 60 &&
    rect.height >= 24 &&
    rect.bottom > 0 &&
    rect.top < vh &&
    rect.right > 0 &&
    rect.left < vw;

  if (!isInViewport) {
    return { left: 0, top: 0, visible: false };
  }

  const isNativeIconInput =
    anchor instanceof HTMLInputElement &&
    (anchor.type === 'password' || anchor.type === 'date' || anchor.type === 'number');
  const hasInsideEyeButton = Boolean(anchor.parentElement?.querySelector('.ui-pwd-eye'));
  const rightInset = isNativeIconInput || hasInsideEyeButton ? 44 : 8;
  const buttonSize = 26;

  const left = Math.max(rect.left + 4, rect.right - rightInset - buttonSize);
  const top = rect.top + (rect.height - buttonSize) / 2;

  return {
    left: Math.round(left),
    top: Math.round(top),
    visible: true,
  };
}
