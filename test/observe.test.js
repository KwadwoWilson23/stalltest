import assert from 'node:assert/strict';
import { test } from 'node:test';
import { run } from '../src/runner.js';
import { observe } from '../web/observe.js';
import { fakeWorld } from './fake-world.js';

async function watch(bugs) {
  const readings = [];
  const create = fakeWorld(bugs);
  const report = await run(async (o) => observe(await create(o), (r) => readings.push(r)), { only: ['late-deposit'] });
  return { report, readings, last: readings.at(-1) };
}

test('the page sees every action and the ledger after it', async () => {
  const { report, readings } = await watch();
  assert.equal(report.results[0].status, 'pass');
  assert.deepEqual(readings.map((r) => r.action.type), ['deposit', 'deposit', 'clawback', 'deposit', 'withdraw', 'withdraw', 'withdraw']);
  assert.equal(readings[2].held, 120);
});

test('the page shows a refused withdrawal as refused, with nothing paid', async () => {
  const { report, last } = await watch({ fixedBooks: true });
  assert.equal(report.results[0].status, 'fail');
  assert.equal(last.ok, false);
  assert.equal(last.wallets.carol, 900);
  assert.equal(last.claims.carol, 100);
});
