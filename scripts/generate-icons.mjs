import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

/**
 * Tạo bảng tra cứu CRC32 chuẩn PNG nhằm tránh phụ thuộc vào thư viện native như canvas/sharp trên Windows.
 * Giữ quá trình build sạch, nhanh và hoạt động đồng nhất trên mọi môi trường Node.
 */
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let c = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) {
    c = CRC_TABLE[(c ^ buffer[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const typeBytes = Buffer.from(type, 'ascii');
  const lengthBytes = Buffer.alloc(4);
  lengthBytes.writeUInt32BE(data.length, 0);

  const crcInput = Buffer.concat([typeBytes, data]);
  const crcBytes = Buffer.alloc(4);
  crcBytes.writeUInt32BE(crc32(crcInput), 0);

  return Buffer.concat([lengthBytes, typeBytes, data, crcBytes]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // 8-bit mỗi kênh
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (stride + 1)] = 0; // Filter type None
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }

  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

/**
 * Khoảng cách có dấu (SDF) của hình chữ nhật bo góc giúp khử răng cưa mượt ở mọi kích thước icon từ 16px tới 128px.
 */
function sdRoundedBox(px, py, cx, cy, halfW, halfH, radius) {
  const qx = Math.abs(px - cx) - (halfW - radius);
  const qy = Math.abs(py - cy) - (halfH - radius);
  const outside = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
  const inside = Math.min(Math.max(qx, qy), 0);
  return outside + inside - radius;
}

function clamp01(value) {
  return Math.max(0, Math.min(1, value));
}

function blendPixel(buf, offset, r, g, b, alpha) {
  const a = clamp01(alpha);
  if (a <= 0) return;
  const dstR = buf[offset];
  const dstG = buf[offset + 1];
  const dstB = buf[offset + 2];
  const dstA = buf[offset + 3] / 255;

  const outA = a + dstA * (1 - a);
  if (outA <= 0) return;

  buf[offset] = Math.round((r * a + dstR * dstA * (1 - a)) / outA);
  buf[offset + 1] = Math.round((g * a + dstG * dstA * (1 - a)) / outA);
  buf[offset + 2] = Math.round((b * a + dstB * dstA * (1 - a)) / outA);
  buf[offset + 3] = Math.round(outA * 255);
}

function renderIconRgba(size) {
  const buf = Buffer.alloc(size * size * 4);
  const s = size;
  const aa = 1.0;

  // Màu nhận diện Jet Ink #141414 từ Credor Ref với 3 thanh gợi ý trắng / cát #f2e0b5 / xanh #d0e4f3
  const bgR = 0x14;
  const bgG = 0x14;
  const bgB = 0x14;

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const px = x + 0.5;
      const py = y + 0.5;
      const offset = (y * size + x) * 4;

      // Nền hình vuông bo góc kiến trúc sắc nét
      const dBg = sdRoundedBox(px, py, s * 0.5, s * 0.5, s * 0.45, s * 0.45, s * 0.18);
      const bgAlpha = clamp01(0.5 - dBg / aa);
      blendPixel(buf, offset, bgR, bgG, bgB, bgAlpha);

      // Thanh input trên (trắng tinh) đại diện ô đang focus
      const dTopBar = sdRoundedBox(px, py, s * 0.5, s * 0.34, s * 0.28, s * 0.08, s * 0.035);
      const topAlpha = clamp01(0.5 - dTopBar / aa);
      blendPixel(buf, offset, 255, 255, 255, topAlpha);

      // Chấm nhận diện màu hồng pastel #f1c4ef trong thanh đầu
      const dDot = Math.hypot(px - s * 0.31, py - s * 0.34) - s * 0.038;
      const dotAlpha = clamp01(0.5 - dDot / aa);
      blendPixel(buf, offset, 0xf1, 0xc4, 0xef, dotAlpha);

      // Thanh gợi ý thứ 2 màu cát ấm #f2e0b5
      const dMidBar = sdRoundedBox(px, py, s * 0.44, s * 0.55, s * 0.22, s * 0.055, s * 0.025);
      const midAlpha = clamp01(0.5 - dMidBar / aa);
      blendPixel(buf, offset, 0xf2, 0xe0, 0xb5, midAlpha);

      // Thanh gợi ý thứ 3 màu xanh pastel #d0e4f3
      const dBotBar = sdRoundedBox(px, py, s * 0.39, s * 0.70, s * 0.17, s * 0.05, s * 0.025);
      const botAlpha = clamp01(0.5 - dBotBar / aa);
      blendPixel(buf, offset, 0xd0, 0xe4, 0xf3, botAlpha);
    }
  }

  return buf;
}

export function generateIcons(outputDir) {
  fs.mkdirSync(outputDir, { recursive: true });
  const sizes = [16, 32, 48, 128];
  for (const size of sizes) {
    const rgba = renderIconRgba(size);
    const png = encodePng(size, size, rgba);
    fs.writeFileSync(path.join(outputDir, `icon-${size}.png`), png);
  }
}

if (import.meta.url === `file://${process.argv[1].replace(/\\/g, '/')}`) {
  const out = path.resolve(process.cwd(), 'dist', 'icons');
  generateIcons(out);
  console.log('Generated icons in', out);
}
