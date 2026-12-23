# Stall Test

**Freeze it, claw it back, see what breaks.**

**Try it: [stalltest.vercel.app](https://stalltest.vercel.app)** runs the same tests on Stellar testnet from your browser. No wallet, nothing to install.

Many assets on Stellar let their issuer freeze a balance or take it back, including a balance held by a smart contract. Stall Test deploys your contract to testnet, plays the part of that issuer, and reports whether your users could still get their fair share out.

**Who it is for:** teams building vaults, lending pools, escrows or other contracts that hold stablecoins or tokenized funds, and the auditors who review them.

## Why it matters

These issuer powers are switched on for real assets that contracts already hold. Mainnet figures from Horizon, 23 December 2026:

| Asset | Tokens held in contracts | Can freeze | Can claw back |
|---|---|---|---|
| USDC | 143.4M | yes | no |
| PYUSD | 88.8M | yes | yes |
| USDT0 | 8.2M | yes | yes |
| USDY | 3.2M | yes | yes |
| USTRY | 1.1M | yes | yes |

A vault that only remembers what people deposited keeps promising the full amount after a clawback. The first users out are paid in full with everyone else's money, and the last get nothing. Ordinary tests miss this because test tokens are never clawed back.

Other tools rate the *asset*. Stall Test tests *your contract*.

## How to run

You need Node.js 22.12 or later and an internet connection. You do not need Rust, a wallet, keys or environment variables: accounts are created and funded on testnet for each run.

```bash
npm ci
npm run demo
```

The demo takes a minute or two. It runs every scenario against two sample vaults and writes `demo-report.html`, which links every transaction. Expect `fragile-vault` to FAIL three scenarios and `resilient-vault` to PASS all seven.

To run the website yourself: `cd web && npm ci && npm run dev`, after the `npm ci` above.

Offline tests: `npm test`. Contract tests: `cargo test`.

## Evidence on testnet

[docs/sample-report.html](docs/sample-report.html) is a saved run with every contract ID and transaction. The key result, where a new user deposits 100 after a 40% clawback:

| Vault | Contract | Clawback | New user deposits 100 | New user gets back |
|---|---|---|---|---|
| `fragile-vault` | [`CA4Y5L…ZKYJ`](https://stellar.expert/explorer/testnet/contract/CA4Y5LW6AV4VJXTGQLLXBPKPWAOKPDY6LJPF6I7NCCXL5NNWI46WZKYJ) | [transaction](https://stellar.expert/explorer/testnet/tx/871deecd535ca4a13da77af60312a9cd04aacd113c7d9929535368515c865a09) | [transaction](https://stellar.expert/explorer/testnet/tx/78ddd0509a0b26ba65cb20a5d5154100c93bf0d7fda58942e5ca088f1202c2df) | **0**, rejected in simulation |
| `resilient-vault` | [`CBFBXZ…EAHA`](https://stellar.expert/explorer/testnet/contract/CBFBXZ4ISBK7HN5PIOLP4C7JWUS7RURXLK7QEENECRQ3HPSYXEWFEAHA) | [transaction](https://stellar.expert/explorer/testnet/tx/a184d3798d90f3b78ec2dcecee3a4857664ff65b87982ae67ac09f146d6c2204) | [transaction](https://stellar.expert/explorer/testnet/tx/bcbb8da0d4ed29fd4facdf9f36c18f9ea3c332a29908c9f49b924c3c23e360c8) | **100**, [transaction](https://stellar.expert/explorer/testnet/tx/dc2b5dbc3618a3dc58bfef4be7f1618d725e5439c46ac40d61f3f134d1f35992) |

Testnet is reset from time to time. If these links stop working, `npm run demo` produces new ones.

## Results on real vaults

| Contract | Code tested | Result | Saved run |
|---|---|---|---|
| [OpenZeppelin](https://github.com/OpenZeppelin/stellar-contracts) `fungible-vault` example | built from source, library 0.8.0 | survived all seven | [report](docs/openzeppelin-vault.html) |
| [DeFindex](https://docs.defindex.io/contract-deployments/index.md) vault | the bytecode live on mainnet | survived all seven | [report](docs/defindex-vault.html) |

Both price shares from the tokens they really hold, which is the pattern `resilient-vault` demonstrates. After a total clawback the DeFindex vault refuses new deposits, so a newcomer cannot lose money.

The DeFindex run covers a vault holding its own funds, with no strategies attached. Money placed in strategies was not tested. Fresh copies were deployed to testnet with a test asset; nobody's live contract was touched. These results are not endorsements or audits by, or of, either project.

Run them yourself:

```bash
node src/cli.js examples/openzeppelin-vault.json
node src/cli.js examples/defindex-vault.json
```

## Scenarios

| ID | What the issuer does | What must hold |
|---|---|---|
| `baseline` | nothing | deposits come back in full |
| `freeze-contract` | freezes the contract, then unfreezes it | claims survive, and withdrawals resume |
| `freeze-user` | freezes one user | other users can still leave |
| `allowlist` | has not approved the contract yet | no claim is created without tokens |
| `partial-clawback` | takes back 40% | the loss is shared fairly, whoever leaves first |
| `late-deposit` | takes back 40%, then someone new deposits | the newcomer does not pay for the old loss |
| `total-clawback` | takes back everything, then someone new deposits | the newcomer can get their money out |

"Shared fairly" means in proportion to deposits. If your contract deliberately does something else, such as a junior tranche taking losses first, expect `partial-clawback` to fail and judge that result yourself.

## Test your own contract

Describe how to call it in a JSON file. `wasm` is a path relative to that file, or `mainnet:<contract ID or wasm hash>` to test code that is already live. Mainnet is only read from.

```json
{
  "name": "my-vault",
  "wasm": "./my_vault.wasm",
  "constructorArgs": { "token": "$token" },
  "deposit": { "fn": "deposit", "args": { "from": "$user", "amount": "$amount" } },
  "withdraw": { "fn": "withdraw", "args": { "from": "$user", "shares": "$amount" } },
  "claim": { "fn": "claim_of", "args": { "user": "$user" } },
  "position": { "fn": "shares_of", "args": { "user": "$user" } }
}
```

- `claim`: read-only function returning the tokens a user is owed now.
- `position` (optional): read-only function returning what `withdraw` needs to take everything out, such as shares. Defaults to `claim`.
- `init` (optional): a function the issuer account calls once after deployment.
- `index` (optional, on `claim` or `position`): which item to read when the function returns a list.
- Placeholders: `$token`, `$user`, `$amount`, `$position` (only in `claim`, for contracts that price a number of shares), and `$admin` (the issuer account; only in `constructorArgs` and `init`).

```bash
node src/cli.js my-vault.json --html report.html
```

`--only <ids>` runs some scenarios, `--json <file>` saves the data, `--hashes` prints transactions. Set `STALL_RPC_URL` to use another testnet RPC server, and `STALL_MAINNET_RPC_URL` for the one `mainnet:` code is read from.

Exit codes suit CI: `0` survived, `1` the contract broke, `2` inconclusive. A network failure is always `2`, never `1`.

## How it works

Each scenario gets its own asset, users and contract instance, so scenarios run at the same time without affecting each other. Verdicts come from tokens that actually reached users' wallets and from what the contract says it owes.

- [src/scenarios.js](src/scenarios.js): the scenarios, with no Stellar code in them
- [src/testnet.js](src/testnet.js): carries them out on testnet
- [test/fake-world.js](test/fake-world.js): an in-memory version with switchable bugs, used to prove that each scenario catches the mistake it is meant to catch
- [src/files.js](src/files.js) and [src/wasm.js](src/wasm.js): load code from disk or mainnet
- [web/](web): the website. It runs the same `src/` engine in the browser, and [web/observe.js](web/observe.js) reads the ledger after every action so the coins show real balances. The opening replays a real run saved by `npm run record`
- [contracts/](contracts): the two sample vaults. The prebuilt files in `fixtures/` come from `stellar contract build` (Stellar CLI 30.0.1, Rust 1.100.1)

## Limits

- It always deploys a fresh copy to testnet. With `mainnet:` it tests the live code, but not the live contract's settings, balances or connected contracts.
- It fits contracts with one asset, a deposit, a withdrawal and a readable claim. Contracts that need oracles, several assets or time delays need a wrapper.
- `deposit` and `withdraw` must need only the user's own signature.
- Calls that fail in simulation are reported as rejected and are not sent, so they have no transaction hash.
- Passing means these seven situations were survived. It is not an audit. `resilient-vault` is a teaching sample and is unaudited.

## License

MIT
