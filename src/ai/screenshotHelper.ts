/**
 * Chụp ảnh vùng hiển thị hiện tại của tab trình duyệt (dành cho Background Service Worker MV3)
 * và thu gọn kích thước tối đa 1280px dạng JPEG chất lượng 0.72 để gửi Vision nhanh, tiết kiệm token.
 */
export async function captureCompressedTabScreenshot(
  windowId?: number,
  maxWidth = 1280,
  jpegQuality = 0.72,
): Promise<string | null> {
  if (typeof chrome === 'undefined' || !chrome.tabs?.captureVisibleTab) {
    return null;
  }

  try {
    const rawDataUrl =
      windowId !== undefined
        ? await chrome.tabs.captureVisibleTab(windowId, {
            format: 'jpeg',
            quality: Math.round(jpegQuality * 100),
          })
        : await chrome.tabs.captureVisibleTab({
            format: 'jpeg',
            quality: Math.round(jpegQuality * 100),
          });

    if (!rawDataUrl) return null;
    if (typeof createImageBitmap === 'undefined' || typeof OffscreenCanvas === 'undefined') {
      return rawDataUrl;
    }

    const blob = await (await fetch(rawDataUrl)).blob();
    const bitmap = await createImageBitmap(blob);
    try {
      if (bitmap.width <= maxWidth) {
        return rawDataUrl;
      }
      const scale = maxWidth / bitmap.width;
      const targetW = Math.round(bitmap.width * scale);
      const targetH = Math.round(bitmap.height * scale);
      const canvas = new OffscreenCanvas(targetW, targetH);
      const ctx = canvas.getContext('2d');
      if (!ctx) return rawDataUrl;
      ctx.drawImage(bitmap, 0, 0, targetW, targetH);
      const resizedBlob = await canvas.convertToBlob({ type: 'image/jpeg', quality: jpegQuality });
      const buffer = await resizedBlob.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      let binary = '';
      const chunkSize = 0x8000;
      for (let i = 0; i < bytes.length; i += chunkSize) {
        binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
      }
      return `data:image/jpeg;base64,${btoa(binary)}`;
    } finally {
      bitmap.close();
    }
  } catch {
    // Một số trang đặc biệt hoặc khi tab không ở trạng thái active sẽ không cho chụp ảnh -> fallback sang DOM context
    return null;
  }
}
