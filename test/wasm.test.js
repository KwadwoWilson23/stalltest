import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadWasm } from '../src/files.js';
import { wasmHash } from '../src/wasm.js';

test('hashes code the way Stellar does', () => {
  assert.equal(wasmHash(Buffer.from('')), 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
});

test('explains bad sources without using the network', async () => {
  await assert.rejects(loadWasm('/nope.wasm'), /Build it first/);
  await assert.rejects(loadWasm('mainnet:nope'), /neither a contract ID nor a wasm hash/);
});
