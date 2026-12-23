/**
 * Loads the same engine the command line uses and runs it in the browser. This
 * module brings in the Stellar SDK, so the page imports it only when needed.
 */
import './shim.js';
import { parseConfig } from '../src/config.js';
import { run } from '../src/runner.js';
import { testnet } from '../src/testnet.js';
import { fetchMainnetWasm, isMainnet } from '../src/wasm.js';
import fragileWasm from '../fixtures/fragile_vault.wasm?url';
import resilientWasm from '../fixtures/resilient_vault.wasm?url';
import openzeppelinWasm from '../examples/openzeppelin_vault.wasm?url';
import { configs } from './configs.js';
import { observe } from './observe.js';

const FILES = { fragile: fragileWasm, resilient: resilientWasm, openzeppelin: openzeppelinWasm };

async function bytes(id, config, file) {
  if (isMainnet(config.wasm)) return fetchMainnetWasm(config.wasm);
  if (file) return new Uint8Array(await file.arrayBuffer());
  if (!FILES[id]) throw new Error('Choose a .wasm file, or set "wasm" to mainnet:<contract ID>.');
  const response = await fetch(FILES[id]);
  if (!response.ok) throw new Error('Could not download the sample contract.');
  return new Uint8Array(await response.arrayBuffer());
}

/**
 * @param {string} id  a key of `configs`, or "own"
 * @param {object} options  runner options, plus `custom` ({config, file}) and
 *   `onReading`, which gets the ledger state after each action
 */
export async function test(id, { custom, onReading, ...options } = {}) {
  const config = parseConfig(custom?.config ?? configs[id]);
  const create = await testnet(config, await bytes(id, config, custom?.file));
  return run(onReading ? async (o) => observe(await create(o), onReading) : create, options);
}
