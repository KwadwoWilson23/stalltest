/**
 * Run all four contracts on testnet and save what happened, so the page can
 * show real results before a visitor runs anything: `npm run record`.
 */
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { loadConfig, loadWasm } from '../src/files.js';
import { run } from '../src/runner.js';
import { testnet } from '../src/testnet.js';
import { observe } from './observe.js';

const CONTRACTS = {
  fragile: '../fixtures/fragile.json',
  resilient: '../fixtures/resilient.json',
  openzeppelin: '../examples/openzeppelin-vault.json',
  defindex: '../examples/defindex-vault.json',
};
/** The scenario the opening of the page replays. */
const STORY = 'late-deposit';

const entries = await Promise.all(
  Object.entries(CONTRACTS).map(async ([id, path]) => {
    const config = await loadConfig(fileURLToPath(new URL(path, import.meta.url)));
    const create = await testnet(config, await loadWasm(config.wasm));
    const readings = [];
    const isStory = (id === 'fragile' || id === 'resilient') && STORY;
    const story = isStory && (await run(async (o) => observe(await create(o), (r) => readings.push(r)), { only: [STORY] }));
    const report = await run(create);
    if (report.verdict === 'error') throw new Error(`${id} was inconclusive: ${JSON.stringify(report.results.map((r) => r.error))}`);
    return [id, {
      verdict: report.verdict,
      results: Object.fromEntries(report.results.map((r) => [r.id, { status: r.status, contractId: r.contractId }])),
      ...(story && { story: { contractId: story.results[0].contractId, readings } }),
    }];
  }),
);
const recorded = { date: new Date().toISOString().slice(0, 10), contracts: Object.fromEntries(entries) };
await writeFile(new URL('./recorded.json', import.meta.url), JSON.stringify(recorded, null, 1) + '\n');
for (const [id, c] of entries) console.log(id, c.verdict);
