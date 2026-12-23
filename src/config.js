import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { MAINNET } from './wasm.js';

const REQUIRED = ['deposit', 'withdraw', 'claim'];

/** Load and validate a config file. Paths in it are relative to the file. */
export async function loadConfig(path) {
  let config;
  try {
    config = JSON.parse(await readFile(path, 'utf8'));
  } catch (e) {
    throw new Error(`Cannot read config ${path}: ${e.message}`);
  }
  if (typeof config.wasm !== 'string') throw new Error(`${path}: "wasm" must be a path to a .wasm file or "mainnet:<contract ID or hash>"`);
  for (const name of REQUIRED) requireCall(path, name, config[name]);
  for (const name of ['init', 'position']) if (config[name]) requireCall(path, name, config[name]);
  if (config.position && usesPosition(config.position)) throw new Error(`${path}: "position" cannot use "$position"`);
  if (!config.position && usesPosition(config.claim)) throw new Error(`${path}: "claim" uses "$position", so "position" is required`);
  return {
    name: config.name ?? config.wasm,
    constructorArgs: config.constructorArgs ?? null,
    init: config.init,
    deposit: config.deposit,
    withdraw: config.withdraw,
    claim: config.claim,
    // What `withdraw` is given to take everything out: shares, or the claim itself.
    position: config.position ?? config.claim,
    wasm: config.wasm.startsWith(MAINNET) ? config.wasm : resolve(dirname(path), config.wasm),
  };
}

function requireCall(path, name, call) {
  if (typeof call?.fn !== 'string') throw new Error(`${path}: "${name}" needs a "fn" (contract function name)`);
}

/** Whether a call needs the user's position, such as their shares, as input. */
export const usesPosition = (call) => JSON.stringify(call.args ?? {}).includes('"$position"');

/** Replace placeholders such as "$token" and "$user" anywhere in the arguments. */
export function fill(template, values) {
  if (typeof template === 'string' && template.startsWith('$')) {
    const key = template.slice(1);
    if (!(key in values)) throw new Error(`Unknown or unavailable placeholder "${template}"`);
    return values[key];
  }
  if (Array.isArray(template)) return template.map((t) => fill(t, values));
  if (template && typeof template === 'object') {
    return Object.fromEntries(Object.entries(template).map(([k, v]) => [k, fill(v, values)]));
  }
  return template;
}
