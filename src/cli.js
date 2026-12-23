#!/usr/bin/env node
import { writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { loadConfig, loadWasm } from './files.js';
import { toHtml, toText } from './report.js';
import { run } from './runner.js';
import { scenarios } from './scenarios.js';
import { testnet } from './testnet.js';

const USAGE = `Usage: stall-test <config.json> [options]

Deploys your contract to Stellar testnet and acts as a hostile asset issuer.

  --only <ids>    comma-separated scenarios to run
  --json <file>   write the full report as JSON
  --html <file>   write the full report as a web page
  --hashes        print transaction hashes
  --list          list scenarios
  --help          show this help

Exit codes: 0 survived, 1 contract broke, 2 inconclusive or usage error`;

const EXIT = { pass: 0, fail: 1, error: 2 };

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      only: { type: 'string' },
      json: { type: 'string' },
      html: { type: 'string' },
      hashes: { type: 'boolean' },
      list: { type: 'boolean' },
      help: { type: 'boolean' },
    },
  });
  if (values.help) return console.log(USAGE);
  if (values.list) return scenarios.forEach((s) => console.log(`${s.id.padEnd(18)}${s.title}`));
  if (positionals.length !== 1) throw new Error(`Expected one config file.\n\n${USAGE}`);

  const only = values.only?.split(',').map((s) => s.trim());
  const unknown = only?.filter((id) => !scenarios.some((s) => s.id === id));
  if (unknown?.length) throw new Error(`Unknown scenario: ${unknown.join(', ')}. Use --list to see them.`);

  const config = await loadConfig(positionals[0]);
  console.error(`Testing ${config.name} on Stellar testnet…`);
  const report = await run(await testnet(config, await loadWasm(config.wasm)), {
    only,
    onDone: (r) => console.error(`  ${r.id}: ${r.status}`),
  });
  console.log(toText(config.name, report, { hashes: values.hashes }));
  if (values.json) await writeFile(values.json, JSON.stringify({ name: config.name, ...report }, null, 2) + '\n');
  if (values.html) await writeFile(values.html, toHtml([{ name: config.name, report }]));
  process.exitCode = EXIT[report.verdict];
}

main().catch((e) => {
  console.error(e.message);
  process.exitCode = 2;
});
