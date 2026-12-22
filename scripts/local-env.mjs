import { fileURLToPath } from 'node:url';

export function loadLocalEnv() {
  try {
    process.loadEnvFile?.(fileURLToPath(new URL('../.env', import.meta.url)));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}
