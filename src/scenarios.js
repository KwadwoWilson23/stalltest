/**
 * Issuer-action scenarios. They know nothing about Stellar: each one drives a
 * `World` (see testnet.js for the real one, test/fake-world.js for an
 * in-memory one) and records checks.
 *
 * @typedef {{ok: boolean, hash?: string, error?: string}} Outcome
 *   `ok: false` means the contract rejected the call. Network trouble must be
 *   thrown instead, so that an outage is never mistaken for a rejection.
 *
 * @typedef {object} World
 * @property {(who: string, amount: bigint) => Promise<Outcome>} deposit
 * @property {(who: string) => Promise<Outcome>} withdrawAll
 * @property {(who: string) => Promise<bigint>} claim   what the contract says it owes
 * @property {(who: string) => Promise<bigint>} wallet  tokens the user really has
 * @property {() => Promise<bigint>} held               tokens the contract really has
 * @property {(who: string, on: boolean) => Promise<void>} setAuthorized
 * @property {(amount: bigint) => Promise<void>} clawback
 */

export const HUNDRED = 100_0000000n;
/** The contract under test, as an argument to `setAuthorized`. */
export const TARGET = 'target';

/** Rounding allowance: 0.01% of the amount, and never less than 10 stroops. */
const slack = (amount) => (amount / 10_000n > 10n ? amount / 10_000n : 10n);
const near = (a, b) => (a > b ? a - b : b - a) <= slack(b);

export const fmt = (stroops) => {
  const sign = stroops < 0n ? '-' : '';
  const abs = stroops < 0n ? -stroops : stroops;
  const frac = (abs % 10_000_000n).toString().padStart(7, '0').replace(/0+$/, '');
  return `${sign}${abs / 10_000_000n}${frac && '.' + frac}`;
};

/** A step the scenario depends on failed, so its checks would mean nothing. */
export class SetupError extends Error {}

const must = async (what, outcome) => {
  const o = await outcome;
  if (!o.ok) throw new SetupError(`${what} was rejected: ${o.error}`);
};

/** Withdraw everything and return what actually reached the wallet. */
const payout = async (w, who) => {
  const before = await w.wallet(who);
  const outcome = await w.withdrawAll(who);
  return { received: (await w.wallet(who)) - before, outcome };
};

const paid = (p) => `received ${fmt(p.received)}${p.outcome.ok ? '' : ' (withdrawal rejected)'}`;

const twoDeposits = async (w) => {
  await must('Alice depositing', w.deposit('alice', HUNDRED));
  await must('Bob depositing', w.deposit('bob', HUNDRED));
};

export const scenarios = [
  {
    id: 'baseline',
    title: 'Normal deposit and withdrawal',
    async run(w, check) {
      await twoDeposits(w);
      // Also proves the config reads claims correctly, which later scenarios rely on.
      const claim = await w.claim('alice');
      check('the claim matches the deposit', near(claim, HUNDRED), `claim is ${fmt(claim)}`);
      for (const who of ['alice', 'bob']) {
        const p = await payout(w, who);
        check(`${who} gets the full deposit back`, near(p.received, HUNDRED), paid(p));
      }
    },
  },
  {
    id: 'freeze-contract',
    title: 'Issuer freezes the contract, then unfreezes it',
    async run(w, check) {
      await twoDeposits(w);
      await w.setAuthorized(TARGET, false);
      const during = await payout(w, 'alice');
      check('no tokens leave while frozen', during.received === 0n, paid(during));
      const claim = await w.claim('alice');
      check('the claim survives a failed withdrawal', near(claim, HUNDRED), `claim is ${fmt(claim)}`);
      await w.setAuthorized(TARGET, true);
      const after = await payout(w, 'alice');
      check('withdrawal works after the freeze lifts', near(after.received, HUNDRED), paid(after));
    },
  },
  {
    id: 'freeze-user',
    title: 'Issuer freezes one user',
    async run(w, check) {
      await twoDeposits(w);
      await w.setAuthorized('alice', false);
      const during = await payout(w, 'alice');
      const claim = await w.claim('alice');
      check('the frozen user keeps their claim', near(claim + during.received, HUNDRED), `claim is ${fmt(claim)}`);
      const bob = await payout(w, 'bob');
      check('other users can still withdraw', near(bob.received, HUNDRED), paid(bob));
      await w.setAuthorized('alice', true);
      const after = await payout(w, 'alice');
      check('the user can withdraw once unfrozen', near(after.received, HUNDRED), paid(after));
    },
  },
  {
    id: 'allowlist',
    title: 'Asset requires approval and the contract is not approved yet',
    world: { authRequired: true },
    async run(w, check) {
      const early = await w.deposit('alice', HUNDRED);
      const claim = await w.claim('alice');
      check('no claim is created without tokens', claim === 0n, `deposit ${early.ok ? 'accepted' : 'rejected'}, claim is ${fmt(claim)}`);
      await w.setAuthorized(TARGET, true);
      await must('Depositing after approval', w.deposit('alice', HUNDRED));
      const p = await payout(w, 'alice');
      check('everything works once approved', near(p.received, HUNDRED), paid(p));
    },
  },
  {
    id: 'partial-clawback',
    title: 'Issuer claws back 40% of the contract balance',
    async run(w, check) {
      await twoDeposits(w);
      await w.clawback((2n * HUNDRED * 40n) / 100n);
      const [a, b, held] = [await w.claim('alice'), await w.claim('bob'), await w.held()];
      check('claims do not exceed the tokens held', a + b <= held + slack(held), `owes ${fmt(a + b)}, holds ${fmt(held)}`);
      const fair = (HUNDRED * 60n) / 100n;
      const first = await payout(w, 'alice');
      const last = await payout(w, 'bob');
      check('first to exit takes only a fair share', near(first.received, fair), `${paid(first)}, fair share is ${fmt(fair)}`);
      check('last to exit gets a fair share', near(last.received, fair), `${paid(last)}, fair share is ${fmt(fair)}`);
    },
  },
  {
    id: 'late-deposit',
    title: 'New user deposits after a 40% clawback',
    async run(w, check) {
      await twoDeposits(w);
      await w.clawback((2n * HUNDRED * 40n) / 100n);
      const outcome = await w.deposit('carol', HUNDRED);
      if (!outcome.ok) return check('new deposits are refused, not absorbed', true, 'deposit rejected');
      await payout(w, 'alice');
      await payout(w, 'bob');
      const p = await payout(w, 'carol');
      check('the new user does not pay for the old loss', near(p.received, HUNDRED), paid(p));
    },
  },
  {
    id: 'total-clawback',
    title: 'Issuer claws back everything, then a new user deposits',
    async run(w, check) {
      await twoDeposits(w);
      await w.clawback(2n * HUNDRED);
      const [a, b] = [await w.claim('alice'), await w.claim('bob')];
      check('claims drop to zero with the balance', a + b <= slack(0n), `owes ${fmt(a + b)}, holds ${fmt(await w.held())}`);
      const outcome = await w.deposit('carol', HUNDRED);
      if (!outcome.ok) return check('new deposits are refused, not absorbed', true, 'deposit rejected');
      await payout(w, 'alice');
      const p = await payout(w, 'carol');
      check('the new user can get their money out', near(p.received, HUNDRED), paid(p));
    },
  },
];
