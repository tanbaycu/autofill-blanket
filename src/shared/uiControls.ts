import { matchesSelectOption } from '../filler/valueFormatter.js';
import type { ExtensionSettings, FieldKind } from './types.js';

interface AvatarPalette {
  lightBg: string;
  lightText: string;
  lightRing: string;
  darkBg: string;
  darkText: string;
  darkRing: string;
}

/**
 * 6 sắc pastel hài hòa với bảng màu Credor Ref (#f1c4ef, #f2e0b5, #d0e4f3) kết hợp chữ #141414 (>11:1).
 * Không dùng đỏ/rose vì dành riêng cho cảnh báo và hành động nguy hiểm.
 */
const AVATAR_TONES: readonly AvatarPalette[] = [
  {
    lightBg: '#f1c4ef',
    lightText: '#141414',
    lightRing: '#e2a8df',
    darkBg: '#3d253c',
    darkText: '#f5d0f3',
    darkRing: '#5a3859',
  },
  {
    lightBg: '#f2e0b5',
    lightText: '#141414',
    lightRing: '#e0c992',
    darkBg: '#3b3321',
    darkText: '#f6e6be',
    darkRing: '#574b31',
  },
  {
    lightBg: '#d0e4f3',
    lightText: '#141414',
    lightRing: '#b4d1e8',
    darkBg: '#1f303d',
    darkText: '#d6e9f8',
    darkRing: '#30495d',
  },
  {
    lightBg: '#d8f3dc',
    lightText: '#141414',
    lightRing: '#b7e4be',
    darkBg: '#1d3627',
    darkText: '#d8f3dc',
    darkRing: '#2d523c',
  },
  {
    lightBg: '#fde2d2',
    lightText: '#141414',
    lightRing: '#f2c8b0',
    darkBg: '#3b2820',
    darkText: '#fde2d2',
    darkRing: '#593d31',
  },
  {
    lightBg: '#e5e5e5',
    lightText: '#141414',
    lightRing: '#cfcfcf',
    darkBg: '#2c2c2c',
    darkText: '#f3f3f3',
    darkRing: '#444444',
  },
];

export function getAvatarToneIndex(seed: string): number {
  if (seed === 'profile-personal') return 0;
  if (seed === 'profile-work') return 1;
  if (seed === 'profile-quick') return 2;
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  return Math.abs(hash) % AVATAR_TONES.length;
}

/**
 * Chọn đúng 3 sắc pastel đặc trưng của Credor (#f1c4ef, #f2e0b5, #d0e4f3) cho 3 hồ sơ đầu tiên
 * và tự xoay vòng mượt với mọi hồ sơ bổ sung.
 */
export function getAvatarTone(seed: string): AvatarPalette {
  return AVATAR_TONES[getAvatarToneIndex(seed)];
}

export function getVietnameseInitial(name: string, fallback = ''): string {
  const source = name.trim() || fallback.trim() || 'H';
  return source.charAt(0).toLocaleUpperCase('vi');
}

export function isDarkActive(): boolean {
  return document.documentElement.classList.contains('dark');
}

/**
 * Tạo phần tử Avatar hình tròn chữ cái đầu, dùng data-avatar-tone để CSS tự lật màu Dark Mode tức thì (M32).
 */
export function createAvatarElement(
  seed: string,
  name: string,
  fallback = '',
  sizeVariant: 'sm' | 'md' | 'lg' = 'md',
): HTMLSpanElement {
  const span = document.createElement('span');
  const sizeClass =
    sizeVariant === 'sm' ? 'ui-avatar ui-avatar-sm' : sizeVariant === 'lg' ? 'ui-avatar ui-avatar-lg' : 'ui-avatar';
  span.className = sizeClass;
  span.setAttribute('aria-hidden', 'true');
  span.dataset.avatarSeed = seed;
  span.dataset.avatarTone = String(getAvatarToneIndex(seed));
  span.textContent = getVietnameseInitial(name, fallback);
  return span;
}

export function paintAvatarElement(el: HTMLElement): void {
  const seed = el.dataset.avatarSeed ?? 'default';
  el.dataset.avatarTone = String(getAvatarToneIndex(seed));
}

export function repaintAllAvatars(): void {
  document.querySelectorAll<HTMLElement>('[data-avatar-seed]').forEach(paintAvatarElement);
}

/**
 * Tách email thành 2 span: phần trước @ tự cắt bằng ellipsis, phần @domain giữ nguyên không bị cắt mất tên miền (overlay.md).
 */
export function createSmartEmailElement(email: string): HTMLSpanElement {
  const wrap = document.createElement('span');
  wrap.className = 'ui-email-smart';
  wrap.title = email;

  const atIdx = email.indexOf('@');
  if (atIdx <= 0) {
    const plain = document.createElement('span');
    plain.className = 'ui-email-local';
    plain.textContent = email;
    wrap.appendChild(plain);
    return wrap;
  }

  const localSpan = document.createElement('span');
  localSpan.className = 'ui-email-local';
  localSpan.textContent = email.slice(0, atIdx);

  const domainSpan = document.createElement('span');
  domainSpan.className = 'ui-email-domain';
  domainSpan.textContent = email.slice(atIdx);

  wrap.append(localSpan, domainSpan);
  return wrap;
}

/**
 * Đồng bộ chế độ Sáng / Tối / Hệ thống lên class .dark của tài liệu và cập nhật lại toàn bộ Avatar.
 */
export function applyDocumentTheme(theme: ExtensionSettings['theme']): void {
  const prefersDark =
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-color-scheme: dark)').matches;
  const shouldDark = theme === 'dark' || (theme === 'system' && prefersDark);
  document.documentElement.classList.toggle('dark', shouldDark);
  repaintAllAvatars();
}

/**
 * Gắn class .is-scrolling lên đúng vùng đang cuộn để thanh cuộn 4px đậm lên khi cuộn và tự ẩn khi dừng (I18).
 */
export function initScrollbarAutohide(): void {
  const timers = new WeakMap<EventTarget, number>();
  window.addEventListener(
    'scroll',
    (event) => {
      const target = event.target === document ? document.documentElement : (event.target as HTMLElement | null);
      if (!target || !target.classList) return;
      target.classList.add('is-scrolling');
      const existing = timers.get(target);
      if (existing !== undefined) window.clearTimeout(existing);
      const next = window.setTimeout(() => {
        target.classList.remove('is-scrolling');
      }, 650);
      timers.set(target, next);
    },
    true,
  );
}

export interface SelectOptionItem {
  value: string;
  label: string;
}

export interface CustomSelectController {
  root: HTMLDivElement;
  trigger: HTMLButtonElement;
  getValue: () => string;
  setValue: (nextValue: string, emit?: boolean) => void;
  setOptions: (nextOptions: readonly SelectOptionItem[], nextPlaceholder?: string) => void;
  destroy: () => void;
}

const CHEVRON_DOWN_SVG =
  '<svg class="ui-select-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';

const CHECK_SVG =
  '<svg class="ui-select-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>';

/**
 * Dựng Custom Select Combobox thay thế hoàn toàn thẻ <select> gốc của trình duyệt (checklist.md dòng 94).
 * Portal danh sách ra document.body và tính tọa độ sau khi gán bề rộng nút để không lệch ở lần mở đầu (overlay.md).
 */
export function createCustomSelect(config: {
  id: string;
  options: readonly SelectOptionItem[];
  value: string;
  placeholder?: string;
  ariaLabel?: string;
  afbFieldName?: string;
  onChange?: (value: string) => void;
}): CustomSelectController {
  const root = document.createElement('div');
  root.className = 'ui-select-root';

  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.id = config.id;
  trigger.className = 'ui-select-trigger';
  trigger.setAttribute('role', 'combobox');
  trigger.setAttribute('aria-haspopup', 'listbox');
  trigger.setAttribute('aria-expanded', 'false');
  if (config.ariaLabel) trigger.setAttribute('aria-label', config.ariaLabel);
  if (config.afbFieldName) {
    trigger.dataset.afbField = config.afbFieldName;
    trigger.setAttribute('name', config.afbFieldName);
  }

  const valueSpan = document.createElement('span');
  valueSpan.className = 'ui-select-value';
  trigger.appendChild(valueSpan);
  trigger.insertAdjacentHTML('beforeend', CHEVRON_DOWN_SVG);
  root.appendChild(trigger);

  let currentOptions: SelectOptionItem[] = [...config.options];
  let currentPlaceholder = config.placeholder ?? 'Chọn một mục';
  let optionsVersion = 0;
  let currentValue = config.value;
  let isOpen = false;
  let highlightedIndex = 0;
  let menuEl: HTMLDivElement | null = null;
  trigger.dataset.optionsVersion = '0';

  function renderTriggerLabel(): void {
    const matched = currentOptions.find((opt) => opt.value === currentValue);
    if (matched) {
      valueSpan.textContent = matched.label;
      delete trigger.dataset.placeholder;
      trigger.dataset.value = matched.value;
    } else {
      valueSpan.textContent = currentPlaceholder;
      trigger.dataset.placeholder = 'true';
      trigger.dataset.value = '';
    }
  }

  function closeMenu(returnFocus = false): void {
    if (!isOpen) return;
    isOpen = false;
    trigger.setAttribute('aria-expanded', 'false');
    if (menuEl) {
      const targetMenu = menuEl;
      delete targetMenu.dataset.open;
      window.setTimeout(() => targetMenu.remove(), 140);
      menuEl = null;
    }
    window.removeEventListener('pointerdown', onOutsidePointer, true);
    window.removeEventListener('resize', repositionMenu);
    window.removeEventListener('scroll', repositionMenu, true);
    if (returnFocus) trigger.focus();
  }

  function repositionMenu(): void {
    if (!menuEl || !isOpen) return;
    const rect = trigger.getBoundingClientRect();
    const width = Math.max(Math.round(rect.width), 180);
    menuEl.style.width = `${width}px`;

    const menuHeight = menuEl.offsetHeight || 200;
    const spaceBelow = window.innerHeight - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const flipTop = spaceBelow < menuHeight && spaceAbove > spaceBelow;

    const top = flipTop
      ? Math.max(12, Math.round(rect.top - menuHeight - 6))
      : Math.min(Math.round(rect.bottom + 6), Math.max(12, window.innerHeight - menuHeight - 12));
    const left = Math.min(Math.max(12, Math.round(rect.left)), Math.max(12, window.innerWidth - width - 12));

    menuEl.style.left = `${left}px`;
    menuEl.style.top = `${top}px`;
    menuEl.dataset.placement = flipTop ? 'top' : 'bottom';
  }

  function onOutsidePointer(event: PointerEvent): void {
    const target = event.target as Node | null;
    if (!target) return;
    if (trigger.contains(target) || menuEl?.contains(target)) return;
    closeMenu(false);
  }

  function syncHighlight(): void {
    if (!menuEl) return;
    const items = menuEl.querySelectorAll<HTMLButtonElement>('.ui-select-option');
    items.forEach((btn, idx) => {
      btn.dataset.highlighted = String(idx === highlightedIndex);
      if (idx === highlightedIndex) {
        btn.scrollIntoView({ block: 'nearest' });
      }
    });
  }

  function selectByIndex(idx: number): void {
    const item = currentOptions[idx];
    if (!item) return;
    setValue(item.value, true);
    closeMenu(true);
  }

  function openMenu(): void {
    if (isOpen || currentOptions.length === 0) return;
    isOpen = true;
    trigger.setAttribute('aria-expanded', 'true');

    const selectedIdx = currentOptions.findIndex((o) => o.value === currentValue);
    highlightedIndex = selectedIdx >= 0 ? selectedIdx : 0;

    menuEl = document.createElement('div');
    menuEl.className = 'ui-select-menu';
    menuEl.setAttribute('role', 'listbox');

    currentOptions.forEach((opt, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ui-select-option';
      btn.setAttribute('role', 'option');
      btn.setAttribute('aria-selected', String(opt.value === currentValue));
      btn.dataset.highlighted = String(idx === highlightedIndex);

      const text = document.createElement('span');
      text.textContent = opt.label;
      btn.appendChild(text);
      btn.insertAdjacentHTML('beforeend', CHECK_SVG);

      btn.addEventListener('mouseenter', () => {
        highlightedIndex = idx;
        syncHighlight();
      });
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        selectByIndex(idx);
      });
      menuEl?.appendChild(btn);
    });

    document.body.appendChild(menuEl);
    repositionMenu();
    requestAnimationFrame(() => {
      if (menuEl && isOpen) menuEl.dataset.open = 'true';
    });

    window.addEventListener('pointerdown', onOutsidePointer, true);
    window.addEventListener('resize', repositionMenu);
    window.addEventListener('scroll', repositionMenu, true);
  }

  function setValue(nextValue: string, emit = false): void {
    currentValue = nextValue;
    renderTriggerLabel();
    if (emit) {
      config.onChange?.(currentValue);
      trigger.dispatchEvent(new Event('change', { bubbles: true }));
    }
  }

  function setOptions(nextOptions: readonly SelectOptionItem[], nextPlaceholder?: string): void {
    currentOptions = [...nextOptions];
    if (typeof nextPlaceholder === 'string') {
      currentPlaceholder = nextPlaceholder;
    }
    if (currentValue && !currentOptions.some((o) => o.value === currentValue)) {
      currentValue = '';
    }
    if (isOpen) {
      closeMenu(false);
    }
    renderTriggerLabel();
    optionsVersion += 1;
    trigger.dataset.optionsVersion = String(optionsVersion);
  }

  // Cho phép domFiller cập nhật giá trị Custom Select qua sự kiện tùy biến (hỗ trợ chuẩn hóa ISO, tháng/năm, địa danh VN)
  trigger.addEventListener('afb:set-value', (event) => {
    const custom = event as CustomEvent<string | { value: string; kind?: FieldKind }>;
    const rawDetail = custom.detail;
    const target =
      typeof rawDetail === 'string'
        ? rawDetail.trim()
        : rawDetail && typeof rawDetail.value === 'string'
          ? rawDetail.value.trim()
          : '';
    const fieldKind =
      rawDetail && typeof rawDetail === 'object' ? rawDetail.kind : undefined;

    if (!target) {
      setValue('', true);
      trigger.dataset.afbMatched = 'true';
      return;
    }

    const hit = currentOptions.find((opt) =>
      matchesSelectOption(opt.value, opt.label, target, fieldKind),
    );
    if (hit) {
      setValue(hit.value, true);
      trigger.dataset.afbMatched = 'true';
    } else {
      trigger.dataset.afbMatched = 'false';
    }
  });

  trigger.addEventListener('click', () => {
    if (isOpen) {
      closeMenu(false);
    } else {
      openMenu();
    }
  });

  trigger.addEventListener('keydown', (e) => {
    if (!isOpen && (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      openMenu();
      return;
    }
    if (!isOpen) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (currentOptions.length > 0) {
        highlightedIndex = (highlightedIndex + 1) % currentOptions.length;
        syncHighlight();
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (currentOptions.length > 0) {
        highlightedIndex = (highlightedIndex - 1 + currentOptions.length) % currentOptions.length;
        syncHighlight();
      }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      selectByIndex(highlightedIndex);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      closeMenu(true);
    }
  });

  renderTriggerLabel();

  return {
    root,
    trigger,
    getValue: () => currentValue,
    setValue,
    setOptions,
    destroy: () => closeMenu(false),
  };
}

/**
 * Gắn logic điều khiển cho nút Công tắc chuẩn role="switch" (24x44px, có hiệu lực ngay).
 */
export function bindSwitch(
  button: HTMLButtonElement,
  initialChecked: boolean,
  onChange: (checked: boolean) => void,
): { setChecked: (next: boolean) => void } {
  const setChecked = (next: boolean) => {
    button.setAttribute('aria-checked', String(next));
  };
  setChecked(initialChecked);
  button.addEventListener('click', () => {
    if (button.disabled) return;
    const next = button.getAttribute('aria-checked') !== 'true';
    setChecked(next);
    onChange(next);
  });
  return { setChecked };
}

/**
 * Ô nhập số lượng − / + chuẩn quantity-input.md (thay thế hoàn toàn <input type="range"> gốc).
 */
export function createQuantityStepper(config: {
  id: string;
  min: number;
  max: number;
  value: number;
  ariaLabel: string;
  onChange: (nextValue: number) => void;
}): { root: HTMLDivElement; setValue: (v: number) => void } {
  const root = document.createElement('div');
  root.className = 'ui-qty';

  const decBtn = document.createElement('button');
  decBtn.type = 'button';
  decBtn.className = 'ui-qty-btn';
  decBtn.tabIndex = -1;
  decBtn.setAttribute('aria-label', 'Giảm giá trị');
  decBtn.setAttribute('aria-controls', config.id);
  decBtn.innerHTML =
    '<span class="ui-qty-btn-inner"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M5 12h14"/></svg></span>';

  const input = document.createElement('input');
  input.id = config.id;
  input.type = 'text';
  input.inputMode = 'numeric';
  input.className = 'ui-qty-input';
  input.setAttribute('role', 'spinbutton');
  input.setAttribute('aria-label', config.ariaLabel);
  input.setAttribute('aria-valuemin', String(config.min));
  input.setAttribute('aria-valuemax', String(config.max));
  input.autocomplete = 'off';
  input.maxLength = String(config.max).length + 1;

  const incBtn = document.createElement('button');
  incBtn.type = 'button';
  incBtn.className = 'ui-qty-btn';
  incBtn.tabIndex = -1;
  incBtn.setAttribute('aria-label', 'Tăng giá trị');
  incBtn.setAttribute('aria-controls', config.id);
  incBtn.innerHTML =
    '<span class="ui-qty-btn-inner"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M5 12h14"/><path d="M12 5v14"/></svg></span>';

  let current = Math.min(config.max, Math.max(config.min, config.value));

  function syncUI(): void {
    input.value = String(current);
    input.setAttribute('aria-valuenow', String(current));
    decBtn.disabled = current <= config.min;
    incBtn.disabled = current >= config.max;
  }

  function commitValue(raw: number): void {
    const clamped = Math.min(config.max, Math.max(config.min, Math.round(raw)));
    const changed = clamped !== current;
    current = clamped;
    syncUI();
    if (changed) config.onChange(current);
  }

  // Chặn mousedown để không làm mất tiêu điểm trên ô số hoặc bật bàn phím di động ngoài ý muốn
  decBtn.addEventListener('mousedown', (e) => e.preventDefault());
  incBtn.addEventListener('mousedown', (e) => e.preventDefault());

  decBtn.addEventListener('click', () => {
    const parsed = parseInt(input.value, 10);
    commitValue((Number.isNaN(parsed) ? current : parsed) - 1);
  });

  incBtn.addEventListener('click', () => {
    const parsed = parseInt(input.value, 10);
    commitValue((Number.isNaN(parsed) ? current : parsed) + 1);
  });

  input.addEventListener('blur', () => {
    const parsed = parseInt(input.value.trim(), 10);
    if (Number.isNaN(parsed)) {
      syncUI();
      return;
    }
    commitValue(parsed);
  });

  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      commitValue(current + 1);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      commitValue(current - 1);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      input.blur();
    }
  });

  syncUI();
  root.append(decBtn, input, incBtn);

  return {
    root,
    setValue: (v: number) => {
      current = Math.min(config.max, Math.max(config.min, Math.round(v)));
      syncUI();
    },
  };
}

const EYE_OPEN_SVG =
  '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>';
const EYE_OFF_SVG =
  '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/><path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61"/><line x1="2" x2="22" y1="2" y2="22"/></svg>';

/**
 * Gắn nút mắt ẩn/hiện mật khẩu nằm gọn bên trong ô mật khẩu (chuẩn input.md I27).
 */
export function attachPasswordEyeButton(input: HTMLInputElement, button: HTMLButtonElement): void {
  const render = () => {
    const visible = input.type === 'text';
    button.innerHTML = visible ? EYE_OFF_SVG : EYE_OPEN_SVG;
    button.setAttribute('aria-label', visible ? 'Ẩn mật khẩu' : 'Hiện mật khẩu');
  };
  render();
  button.addEventListener('click', () => {
    input.type = input.type === 'password' ? 'text' : 'password';
    render();
  });
}

/**
 * Hộp xác nhận hành động nguy hiểm chuẩn overlay.md:
 * - Icon tròn đỏ mờ 40px cùng hàng câu hỏi.
 * - Tên đối tượng in đậm, không cắt chữ.
 * - Nút Huỷ (secondary) nhận tiêu điểm mặc định để tránh bấm nhầm Enter.
 * - Nút hành động nền đỏ mờ chỉ chữ, lặp lại động từ + đối tượng (I1, I4).
 */
export function openConfirmDialog(options: {
  title: string;
  targetName: string;
  consequence: string;
  confirmLabel: string;
  onConfirm: () => void;
}): void {
  const previousFocus = document.activeElement as HTMLElement | null;

  const backdrop = document.createElement('div');
  backdrop.className = 'ui-dialog-backdrop';

  const dialog = document.createElement('div');
  dialog.className = 'ui-dialog';
  dialog.setAttribute('role', 'alertdialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-labelledby', 'ui-confirm-title');
  dialog.setAttribute('aria-describedby', 'ui-confirm-desc');

  const grid = document.createElement('div');
  grid.className = 'ui-dialog-grid';

  const iconWrap = document.createElement('div');
  iconWrap.className = 'ui-dialog-icon';
  iconWrap.innerHTML =
    '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg>';

  const titleEl = document.createElement('h2');
  titleEl.id = 'ui-confirm-title';
  titleEl.className = 'ui-dialog-title';
  titleEl.textContent = options.title;

  const body = document.createElement('div');
  body.className = 'ui-dialog-body';
  const desc = document.createElement('p');
  desc.id = 'ui-confirm-desc';
  desc.className = 'ui-dialog-desc';

  const strong = document.createElement('strong');
  strong.textContent = options.targetName;
  desc.append(strong, document.createTextNode(` ${options.consequence}`));
  body.appendChild(desc);

  grid.append(iconWrap, titleEl, body);

  const actions = document.createElement('div');
  actions.className = 'ui-dialog-actions';

  const cancelBtn = document.createElement('button');
  cancelBtn.type = 'button';
  cancelBtn.className = 'ui-btn ui-btn-secondary';
  cancelBtn.textContent = 'Huỷ';

  const confirmBtn = document.createElement('button');
  confirmBtn.type = 'button';
  confirmBtn.className = 'ui-btn ui-btn-danger';
  confirmBtn.textContent = options.confirmLabel;

  function close(): void {
    delete backdrop.dataset.open;
    window.removeEventListener('keydown', onKeyDown);
    window.setTimeout(() => {
      backdrop.remove();
      if (previousFocus && previousFocus.isConnected) {
        previousFocus.focus();
      }
    }, 150);
  }

  function onKeyDown(e: KeyboardEvent): void {
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
    }
  }

  cancelBtn.addEventListener('click', close);
  confirmBtn.addEventListener('click', () => {
    close();
    options.onConfirm();
  });

  actions.append(cancelBtn, confirmBtn);
  dialog.append(grid, actions);
  backdrop.appendChild(dialog);
  document.body.appendChild(backdrop);

  window.addEventListener('keydown', onKeyDown);
  requestAnimationFrame(() => {
    backdrop.dataset.open = 'true';
    cancelBtn.focus();
  });
}
