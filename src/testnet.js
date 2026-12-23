import * as sdk from '@stellar/stellar-sdk';
import { fill, usesPosition } from './config.js';
import { HUNDRED, TARGET, fmt } from './scenarios.js';
import { wasmHash } from './wasm.js';

const { Asset, Keypair, Networks, Operation, TransactionBuilder, contract, rpc } = sdk;

const RPC_URL = globalThis.process?.env?.STALL_RPC_URL ?? 'https://soroban-testnet.stellar.org';
const PASSPHRASE = Networks.TESTNET;
const FEE = '1000000';
const USERS = ['alice', 'bob', 'carol'];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Upload the contract once and return a factory of isolated testnet worlds.
 * Every key is generated here, used for one run and never stored.
 */
export async function testnet(config, wasm) {
  const server = new rpc.Server(RPC_URL);
  const uploader = Keypair.random();
  await server.fundAddress(uploader.publicKey());
  await submit(server, [uploader], [Operation.uploadContractWasm({ wasm })], { soroban: true });
  return (options) => TestnetWorld.create(server, config, wasmHash(wasm), options);
}

/** Build, sign, send and wait for one transaction. Throws unless it succeeds. */
async function submit(server, signers, operations, { soroban = false } = {}) {
  const account = await server.getAccount(signers[0].publicKey());
  const builder = new TransactionBuilder(account, { fee: FEE, networkPassphrase: PASSPHRASE }).setTimeout(60);
  operations.forEach((op) => builder.addOperation(op));
  let tx = builder.build();
  if (soroban) tx = await server.prepareTransaction(tx);
  signers.forEach((s) => tx.sign(s));
  const sent = await server.sendTransaction(tx);
  if (sent.status !== 'PENDING') throw new Error(`Network did not accept transaction ${sent.hash}: ${sent.status}`);
  const done = await server.pollTransaction(sent.hash, { attempts: 40, sleepStrategy: () => 1000 });
  if (done.status !== 'SUCCESS') throw new Error(`Transaction ${sent.hash} ended as ${done.status}`);
  return { hash: sent.hash, ledger: done.ledger };
}

/** Shorten a simulation error to the line that says what went wrong. */
const brief = (error) => String(error).split('\n')[0].slice(0, 160);

/** @implements {import('./scenarios.js').World} */
class TestnetWorld {
  /** Everything this world did, for the report. */
  log = [];
  /** Last ledger we changed. Reads must be at least this fresh. */
  #ledger = 0;
  #clients = new Map();

  static async create(server, config, codeHash, { authRequired = false, onStep = () => {} }) {
    const w = new TestnetWorld();
    w.onStep = onStep;
    w.server = server;
    w.config = config;
    w.keys = Object.fromEntries(['issuer', ...USERS].map((n) => [n, Keypair.random()]));
    const issuer = w.keys.issuer.publicKey();
    w.asset = new Asset('STALL', issuer);
    w.token = w.asset.contractId(PASSPHRASE);

    await server.fundAddress(issuer);
    await w.#issueAsset(authRequired);
    await w.#deploy(codeHash);
    return w;
  }

  /** An asset with every issuer power switched on, and 1000 tokens per user. */
  async #issueAsset(authRequired) {
    const { issuer, ...users } = this.keys;
    const flags = sdk.AuthRevocableFlag | sdk.AuthClawbackEnabledFlag | (authRequired ? sdk.AuthRequiredFlag : 0);
    const operations = [Operation.setOptions({ setFlags: flags })];
    for (const key of Object.values(users)) {
      const id = key.publicKey();
      operations.push(
        Operation.createAccount({ destination: id, startingBalance: '100' }),
        Operation.changeTrust({ asset: this.asset, source: id }),
        Operation.setTrustLineFlags({ trustor: id, asset: this.asset, flags: { authorized: true } }),
        Operation.payment({ destination: id, asset: this.asset, amount: fmt(10n * HUNDRED) }),
      );
    }
    this.#record('issue asset and fund users', await submit(this.server, [issuer, ...Object.values(users)], operations));
    const wrap = Operation.createStellarAssetContract({ asset: this.asset });
    this.#record('deploy asset contract', await submit(this.server, [issuer], [wrap], { soroban: true }));
  }

  async #deploy(codeHash) {
    const values = { token: this.token, admin: this.keys.issuer.publicKey() };
    const args = this.config.constructorArgs && fill(this.config.constructorArgs, values);
    const tx = await contract.Client.deploy(args, { ...this.#options('issuer'), wasmHash: codeHash });
    const outcome = await this.#send('deploy contract under test', tx);
    if (!outcome.ok) throw new Error(`Deploying the contract failed: ${outcome.error}`);
    this.contractId = outcome.value.options.contractId;
    if (this.config.init) {
      const { fn, args: template } = this.config.init;
      const init = await this.#invoke('initialise contract', this.contractId, 'issuer', fn, fill(template ?? {}, values));
      if (!init.ok) throw new Error(`"init" was rejected: ${init.error}`);
    }
  }

  deposit(who, amount) {
    return this.#target(`${who} deposits ${fmt(amount)}`, who, this.config.deposit, { amount });
  }

  async withdrawAll(who) {
    const amount = await this.#position(who);
    if (amount <= 0n) return { ok: false, error: 'nothing left to withdraw' };
    return this.#target(`${who} withdraws everything`, who, this.config.withdraw, { amount });
  }

  async claim(who) {
    const { claim } = this.config;
    if (!usesPosition(claim)) return this.#view(this.contractId, who, claim);
    // Some contracts refuse to price zero shares. Holding nothing means owed nothing.
    const position = await this.#position(who);
    return position === 0n ? 0n : this.#view(this.contractId, who, claim, { position });
  }

  #position(who) {
    return this.#view(this.contractId, who, this.config.position);
  }

  wallet(who) {
    return this.#balance(this.keys[who].publicKey());
  }

  held() {
    return this.#balance(this.contractId);
  }

  async setAuthorized(who, on) {
    const id = this.#address(who);
    await this.#issuer(`issuer ${on ? 'authorizes' : 'freezes'} ${who}`, 'set_authorized', { id, authorize: on });
  }

  async clawback(amount) {
    await this.#issuer(`issuer claws back ${fmt(amount)}`, 'clawback', { from: this.contractId, amount });
  }

  #address(who) {
    return who === TARGET ? this.contractId : this.keys[who].publicKey();
  }

  #balance(id) {
    return this.#view(this.token, 'issuer', { fn: 'balance', args: { id: '$account' } }, { account: id });
  }

  async #issuer(label, fn, args) {
    const outcome = await this.#invoke(label, this.token, 'issuer', fn, args);
    if (!outcome.ok) throw new Error(`${label} failed: ${outcome.error}`);
  }

  #target(label, who, { fn, args }, values) {
    const user = this.keys[who].publicKey();
    return this.#invoke(label, this.contractId, who, fn, fill(args ?? {}, { user, token: this.token, ...values }));
  }

  /** Read a number without sending a transaction. */
  async #view(contractId, who, { fn, args, index }, values = {}) {
    const user = this.keys[who].publicKey();
    const tx = await this.#simulate(contractId, who, fn, fill(args ?? {}, { user, token: this.token, ...values }));
    if (rpc.Api.isSimulationError(tx.simulation)) throw new Error(`Reading ${fn} failed: ${brief(tx.simulation.error)}`);
    const result = unwrap(tx.result);
    const value = index === undefined ? result : result?.[index];
    if (typeof value !== 'bigint' && typeof value !== 'number') throw new Error(`${fn} must return an integer`);
    return BigInt(value);
  }

  async #invoke(label, contractId, who, fn, args) {
    return this.#send(label, await this.#simulate(contractId, who, fn, args));
  }

  /** Simulate against a ledger that already includes our last transaction. */
  async #simulate(contractId, who, fn, args) {
    const client = await this.#client(contractId, who);
    if (typeof client[fn] !== 'function') throw new Error(`The contract has no function "${fn}"`);
    for (let attempt = 0; attempt < 20; attempt++) {
      const tx = await client[fn](args);
      if (tx.simulation.latestLedger >= this.#ledger) return tx;
      await sleep(1000);
    }
    throw new Error(`${RPC_URL} is lagging behind the network`);
  }

  async #send(label, tx) {
    if (rpc.Api.isSimulationError(tx.simulation)) {
      const error = brief(tx.simulation.error);
      this.#note({ label, rejected: error });
      return { ok: false, error };
    }
    const sent = await tx.signAndSend({ force: true });
    const response = sent.getTransactionResponse;
    const hash = sent.sendTransactionResponse?.hash;
    if (response?.status === 'FAILED') {
      const error = 'failed on-chain';
      this.#record(label, { hash, ledger: response.ledger }, error);
      return { ok: false, hash, error };
    }
    if (response?.status !== 'SUCCESS') throw new Error(`${label}: no result for transaction ${hash}`);
    this.#record(label, { hash, ledger: response.ledger });
    return { ok: true, hash, value: sent.result };
  }

  #record(label, { hash, ledger }, rejected) {
    this.#ledger = Math.max(this.#ledger, ledger);
    this.#note({ label, hash, ...(rejected && { rejected }) });
  }

  #note(step) {
    this.log.push(step);
    this.onStep(step);
  }

  #options(who) {
    const key = this.keys[who];
    return {
      rpcUrl: RPC_URL,
      networkPassphrase: PASSPHRASE,
      publicKey: key.publicKey(),
      ...contract.basicNodeSigner(key, PASSPHRASE),
    };
  }

  #client(contractId, who) {
    const id = `${contractId}:${who}`;
    if (!this.#clients.has(id)) this.#clients.set(id, contract.Client.from({ ...this.#options(who), contractId }));
    return this.#clients.get(id);
  }
}

/** Contract functions returning `Result` decode to an Ok/Err wrapper. */
const unwrap = (value) => (typeof value?.unwrap === 'function' ? value.unwrap() : value);
