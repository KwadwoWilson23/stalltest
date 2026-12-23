/**
 * An in-memory token and vault. `bugs` switches on one specific mistake at a
 * time, so the tests can show that each scenario catches the bug it is for.
 */
export function fakeWorld(bugs = {}) {
  return async ({ authRequired = false } = {}) => {
    const wallets = { alice: 1000_0000000n, bob: 1000_0000000n, carol: 1000_0000000n };
    const frozen = new Set(authRequired ? ['target'] : []);
    const shares = {};
    let held = 0n;
    const supply = () => Object.values(shares).reduce((a, b) => a + b, 0n);
    const claim = (who) => {
      const s = shares[who] ?? 0n;
      return bugs.fixedBooks ? s : (s * (held + 1n)) / (supply() + 1000n);
    };
    const blocked = (who) => frozen.has('target') || frozen.has(who);
    const reject = (error) => ({ ok: false, error });

    return {
      async deposit(who, amount) {
        if (bugs.throwsNetworkError) throw new Error('connection reset');
        if (blocked(who) && !bugs.creditsWithoutTokens) return reject('deauthorized');
        if (bugs.stuckAfterWipe && held === 0n && supply() > 0n) return reject('division by zero');
        const minted = bugs.fixedBooks ? amount : (amount * (supply() + 1000n)) / (held + 1n);
        shares[who] = (shares[who] ?? 0n) + minted;
        if (!blocked(who)) {
          wallets[who] -= amount;
          held += amount;
        }
        return { ok: true };
      },
      async withdrawAll(who) {
        const amount = claim(who);
        if (bugs.frozenUserBlocksAll && frozen.size) return reject('deauthorized');
        if (blocked(who)) {
          if (!bugs.swallowsFailedTransfer) return reject('deauthorized');
          shares[who] = 0n;
          return { ok: true };
        }
        if (bugs.withdrawAlwaysFails || amount > held) return reject('balance');
        shares[who] = 0n;
        held -= amount;
        wallets[who] += amount;
        return { ok: true };
      },
      claim: async (who) => claim(who),
      wallet: async (who) => wallets[who],
      held: async () => held,
      setAuthorized: async (who, on) => void (on ? frozen.delete(who) : frozen.add(who)),
      clawback: async (amount) => void (held -= amount),
    };
  };
}
