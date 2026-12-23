import { readFile } from 'node:fs/promises';
import { StrKey, hash, rpc } from '@stellar/stellar-sdk';

const MAINNET_RPC_URL = process.env.STALL_MAINNET_RPC_URL ?? 'https://mainnet.sorobanrpc.com';
export const MAINNET = 'mainnet:';

/**
 * Read a contract from disk, or download code that is live on mainnet given
 * `mainnet:<contract ID or wasm hash>`. Mainnet is only ever read from.
 */
export async function loadWasm(source) {
  if (!source.startsWith(MAINNET)) {
    return readFile(source).catch(() => {
      throw new Error(`Cannot read contract ${source}. Build it first.`);
    });
  }
  const id = source.slice(MAINNET.length);
  const server = new rpc.Server(MAINNET_RPC_URL);
  if (StrKey.isValidContract(id)) return Buffer.from(await server.getContractWasmByContractId(id));
  if (!/^[0-9a-f]{64}$/.test(id)) throw new Error(`"${id}" is neither a contract ID nor a wasm hash`);
  const wasm = Buffer.from(await server.getContractWasmByHash(id, 'hex'));
  if (wasmHash(wasm) !== id) throw new Error(`${MAINNET_RPC_URL} returned code that does not match hash ${id}`);
  return wasm;
}

export const wasmHash = (wasm) => Buffer.from(hash(wasm)).toString('hex');
