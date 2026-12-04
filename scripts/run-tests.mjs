import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const tmpDir = path.join(rootDir, '.tmp-tests');
const testsDir = path.join(rootDir, 'tests');

/**
 * Biên dịch các file kiểm thử TypeScript bằng esbuild có sẵn rồi chạy qua node --test chuẩn của Node 24,
 * giúp giữ devDependencies tối giản không cần thêm test runner hay tsx.
 */
async function runTests() {
  fs.rmSync(tmpDir, { recursive: true, force: true });
  fs.mkdirSync(tmpDir, { recursive: true });

  const entries = fs
    .readdirSync(testsDir)
    .filter((file) => file.endsWith('.test.ts'))
    .map((file) => path.join(testsDir, file));

  if (entries.length === 0) {
    console.log('Không tìm thấy file test nào.');
    return;
  }

  const outFiles = [];
  for (const entry of entries) {
    const outFile = path.join(tmpDir, `${path.basename(entry, '.ts')}.mjs`);
    await esbuild.build({
      entryPoints: [entry],
      outfile: outFile,
      bundle: true,
      platform: 'node',
      format: 'esm',
      target: 'node22',
    });
    outFiles.push(outFile);
  }

  const result = spawnSync(process.execPath, ['--test', ...outFiles], {
    stdio: 'inherit',
  });

  fs.rmSync(tmpDir, { recursive: true, force: true });
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

runTests().catch((error) => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
  console.error('Lỗi khi chạy kiểm thử:', error);
  process.exit(1);
});
