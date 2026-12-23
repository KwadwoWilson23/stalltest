/** Everything that touches the disk. The rest of the engine also runs in a browser. */
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { parseConfig } from './config.js';
import { fetchMainnetWasm, isMainnet } from './wasm.js';

/** Load and validate a config file. Paths in it are relative to the file. */
export async function loadConfig(path) {
  let json;
  try {
    json = JSON.parse(await readFile(path, 'utf8'));
  } catch (e) {
    throw new Error(`Cannot read config ${path}: ${e.message}`);
  }
  const config = parseConfig(json, path);
  return isMainnet(config.wasm) ? config : { ...config, wasm: resolve(dirname(path), config.wasm) };
}

/** Read a contract from disk, or download it if the source is on mainnet. */
export async function loadWasm(source) {
  if (isMainnet(source)) return fetchMainnetWasm(source);
  return readFile(source).catch(() => {
    throw new Error(`Cannot read contract ${source}. Build it first.`);
  });
}
