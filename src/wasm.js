import { StrKey, hash, rpc } from '@stellar/stellar-sdk';

const MAINNET_RPC_URL = globalThis.process?.env?.STALL_MAINNET_RPC_URL ?? 'https://mainnet.sorobanrpc.com';
const MAINNET = 'mainnet:';

export const isMainnet = (source) => source.startsWith(MAINNET);

/**
 * Download code that is live on mainnet, given `mainnet:<contract ID or wasm
 * hash>`. Mainnet is only ever read from.
 */
export async function fetchMainnetWasm(source) {
  const id = source.slice(MAINNET.length);
  const server = new rpc.Server(MAINNET_RPC_URL);
  if (StrKey.isValidContract(id)) return server.getContractWasmByContractId(id);
  if (!/^[0-9a-f]{64}$/.test(id)) throw new Error(`"${id}" is neither a contract ID nor a wasm hash`);
  const wasm = await server.getContractWasmByHash(id, 'hex');
  if (wasmHash(wasm) !== id) throw new Error(`${MAINNET_RPC_URL} returned code that does not match hash ${id}`);
  return wasm;
}

export const wasmHash = (wasm) => Array.from(hash(wasm), (b) => b.toString(16).padStart(2, '0')).join('');
