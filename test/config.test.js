import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fill } from '../src/config.js';
import { loadConfig } from '../src/files.js';
import { toHtml } from '../src/report.js';

const call = { fn: 'f' };

async function load(t, content) {
  const dir = await mkdtemp(join(tmpdir(), 'stall-'));
  t.after(() => rm(dir, { recursive: true }));
  const path = join(dir, 'c.json');
  await writeFile(path, content);
  return { dir, config: await loadConfig(path) };
}

test('resolves the wasm path from the config file and defaults position to claim', async (t) => {
  const { dir, config } = await load(t, JSON.stringify({ wasm: './a.wasm', deposit: call, withdraw: call, claim: { fn: 'g' } }));
  assert.equal(config.wasm, join(dir, 'a.wasm'));
  assert.equal(config.position.fn, 'g');
});

test('explains what is wrong with a bad config', async (t) => {
  await assert.rejects(load(t, '{'), /Cannot read config/);
  await assert.rejects(load(t, '{}'), /"wasm" must be/);
  await assert.rejects(load(t, JSON.stringify({ wasm: 'a', deposit: call, withdraw: {}, claim: call })), /"withdraw" needs a "fn"/);
});

test('a claim priced from shares needs a position', async (t) => {
  const claim = { fn: 'price', args: { shares: '$position' }, index: 0 };
  const base = { wasm: 'a', deposit: call, withdraw: call, claim };
  await assert.rejects(load(t, JSON.stringify(base)), /"position" is required/);
  await assert.rejects(load(t, JSON.stringify({ ...base, position: claim })), /"position" cannot use/);
  assert.equal((await load(t, JSON.stringify({ ...base, position: call }))).config.claim.index, 0);
});

test('fills nested placeholders and rejects unknown ones', () => {
  assert.deepEqual(fill({ a: ['$user', 1], b: { c: '$amount' } }, { user: 'G', amount: 5n }), { a: ['G', 1], b: { c: 5n } });
  assert.throws(() => fill('$nope', {}), /Unknown or unavailable placeholder/);
});

test('the HTML report escapes untrusted text', () => {
  const html = toHtml([{ name: '<script>x</script>', report: { verdict: 'pass', trusted: true, results: [] } }]);
  assert.ok(!html.includes('<script>'));
});
