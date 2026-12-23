import { fileURLToPath } from 'node:url';

export function loadLocalEnv(keyNames = []) {
  const unsetKeys = keyNames.filter(name => process.env[name] === undefined);
  // Node 保留已設定的變數，因此先載入優先使用的檔案。
  for (const filename of ['TaiwanGlance.env', '.env']) {
    try {
      process.loadEnvFile?.(fileURLToPath(new URL(`../${filename}`, import.meta.url)));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  return new Set(unsetKeys.filter(name => process.env[name] !== undefined));
}
