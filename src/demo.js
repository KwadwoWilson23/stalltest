/** Run every scenario against both sample vaults and write demo-report.html. */
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { loadConfig, loadWasm } from './files.js';
import { toHtml, toText } from './report.js';
import { run } from './runner.js';
import { testnet } from './testnet.js';

const OUTPUT = 'demo-report.html';
const EXPECTED = { fragile: 'fail', resilient: 'pass' };

console.log('Running both sample vaults on Stellar testnet. This takes a minute or two…');
const reports = await Promise.all(
  Object.keys(EXPECTED).map(async (vault) => {
    const config = await loadConfig(fileURLToPath(new URL(`../fixtures/${vault}.json`, import.meta.url)));
    return { vault, name: config.name, report: await run(await testnet(config, await loadWasm(config.wasm))) };
  }),
);
for (const { name, report } of reports) console.log(toText(name, report));
await writeFile(OUTPUT, toHtml(reports));
console.log(`\nFull report with transaction links: ${OUTPUT}`);

const surprise = reports.filter(({ vault, report }) => report.verdict !== EXPECTED[vault]);
if (surprise.length) {
  console.error(`Unexpected verdict for: ${surprise.map((r) => r.name).join(', ')}`);
  process.exitCode = 1;
}
