# Working on Stall Test

- Run the demo: `npm ci && npm run demo` (Node 22.12+, internet, no keys or environment variables). Exit code 0 means both sample vaults got their expected verdicts.
- Offline tests: `npm test`. Contract tests: `cargo test`.
- After changing a contract, run `stellar contract build` and copy the `.wasm` files to `fixtures/`.
- Keep Stellar code out of `src/scenarios.js`. A new scenario needs a bug in `test/fake-world.js` that proves it can fail.
- A `World` returns `{ ok: false }` only when the contract rejected a call. Anything else that goes wrong must throw.
