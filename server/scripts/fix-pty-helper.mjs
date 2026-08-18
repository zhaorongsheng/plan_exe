// node-pty 的 prebuild 在部分平台下 spawn-helper 缺少可执行位，导致
// "posix_spawnp failed"。此脚本在 install 后补上执行权限。安全幂等。
import { chmodSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const prebuilds = join(__dirname, '..', 'node_modules', 'node-pty', 'prebuilds');
const targets = ['darwin-x64', 'darwin-arm64', 'linux-x64', 'linux-arm64'];

for (const t of targets) {
  const helper = join(prebuilds, t, 'spawn-helper');
  if (existsSync(helper)) {
    try {
      chmodSync(helper, 0o755);
    } catch {
      /* ignore */
    }
  }
}
