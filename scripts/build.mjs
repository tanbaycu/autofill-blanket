import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';
import { generateIcons } from './generate-icons.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist');

async function build() {
  fs.rmSync(distDir, { recursive: true, force: true });
  fs.mkdirSync(distDir, { recursive: true });

  const commonConfig = {
    bundle: true,
    target: 'chrome114',
    sourcemap: false,
    minify: false,
    logLevel: 'info',
  };

  /**
   * Đóng gói đồng thời JS và CSS bằng esbuild:
   * - content.js bắt buộc dạng IIFE để Manifest V3 nạp trực tiếp trên mọi frame.
   * - popup.css và options.css được bundle để dùng chung một nguồn token duy nhất (src/shared/uiTokens.css).
   */
  await Promise.all([
    esbuild.build({
      ...commonConfig,
      entryPoints: [path.join(rootDir, 'src/content/index.ts')],
      outfile: path.join(distDir, 'content.js'),
      format: 'iife',
    }),
    esbuild.build({
      ...commonConfig,
      entryPoints: [path.join(rootDir, 'src/background/index.ts')],
      outfile: path.join(distDir, 'background.js'),
      format: 'esm',
    }),
    esbuild.build({
      ...commonConfig,
      entryPoints: [path.join(rootDir, 'src/popup/popup.ts')],
      outfile: path.join(distDir, 'popup.js'),
      format: 'esm',
    }),
    esbuild.build({
      ...commonConfig,
      entryPoints: [path.join(rootDir, 'src/options/options.ts')],
      outfile: path.join(distDir, 'options.js'),
      format: 'esm',
    }),
    esbuild.build({
      entryPoints: [path.join(rootDir, 'src/popup/popup.css')],
      outfile: path.join(distDir, 'popup.css'),
      bundle: true,
      logLevel: 'info',
    }),
    esbuild.build({
      entryPoints: [path.join(rootDir, 'src/options/options.css')],
      outfile: path.join(distDir, 'options.css'),
      bundle: true,
      logLevel: 'info',
    }),
  ]);

  const staticFiles = [
    ['public/manifest.json', 'manifest.json'],
    ['src/popup/popup.html', 'popup.html'],
    ['src/options/options.html', 'options.html'],
  ];

  for (const [srcRel, distRel] of staticFiles) {
    fs.copyFileSync(path.join(rootDir, srcRel), path.join(distDir, distRel));
  }

  const localesSrc = path.join(rootDir, 'public/_locales');
  if (fs.existsSync(localesSrc)) {
    fs.cpSync(localesSrc, path.join(distDir, '_locales'), { recursive: true });
  }

  generateIcons(path.join(distDir, 'icons'));
  console.log('Build Autofill Blanket thành công tại:', distDir);
}

build().catch((error) => {
  console.error('Lỗi khi build extension:', error);
  process.exit(1);
});
