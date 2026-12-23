import assert from 'node:assert/strict';
import { test } from 'node:test';
import { run } from '../src/runner.js';
import { fmt } from '../src/scenarios.js';
import { fakeWorld } from './fake-world.js';

const failing = (report) => report.results.filter((r) => r.status === 'fail').map((r) => r.id);

test('a correct vault passes everything', async () => {
  const report = await run(fakeWorld());
  assert.equal(report.verdict, 'pass');
  assert.equal(report.results.length, 7);
});

const clawbacks = ['partial-clawback', 'late-deposit', 'total-clawback'];
for (const [bugs, expected] of [
  [['fixedBooks'], clawbacks],
  [['swallowsFailedTransfer'], ['freeze-contract', 'freeze-user']],
  [['frozenUserBlocksAll'], ['freeze-user']],
  // Crediting a deposit that never arrived only shows if the books are fixed too.
  [['fixedBooks', 'creditsWithoutTokens'], ['allowlist', ...clawbacks]],
]) {
  test(`catches ${bugs.join(' + ')}, and only where it matters`, async () => {
    const report = await run(fakeWorld(Object.fromEntries(bugs.map((b) => [b, true]))));
    assert.equal(report.verdict, 'fail');
    assert.deepEqual(failing(report), expected);
  });
}

test('refusing deposits after a wipe-out is acceptable', async () => {
  assert.equal((await run(fakeWorld({ stuckAfterWipe: true }))).verdict, 'pass');
});

test('a broken baseline makes the run inconclusive', async () => {
  const report = await run(fakeWorld({ withdrawAlwaysFails: true }));
  assert.equal(report.trusted, false);
  assert.equal(report.verdict, 'error');
});

test('a network failure is never reported as a contract failure', async () => {
  const report = await run(fakeWorld({ throwsNetworkError: true }));
  assert.equal(report.verdict, 'error');
  assert.deepEqual(failing(report), []);
});

test('--only runs just the chosen scenarios', async () => {
  const report = await run(fakeWorld(), { only: ['late-deposit'] });
  assert.deepEqual(report.results.map((r) => r.id), ['late-deposit']);
});

test('amounts are formatted exactly', () => {
  assert.deepEqual([0n, 1n, 10000000n, 1205000000n, -5000000n].map(fmt), ['0', '0.0000001', '1', '120.5', '-0.5']);
});
