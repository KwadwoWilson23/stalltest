/**
 * Wrap a World so that after every action we read back what the ledger really
 * says and report it. The page draws these readings and nothing else.
 *
 * @typedef {object} Reading
 * @property {{type: string, who?: string, amount?: number, on?: boolean}} action
 * @property {boolean} ok        false when the contract rejected the call
 * @property {string} [hash]     transaction hash, absent when never sent
 * @property {number} held       tokens the contract holds
 * @property {Record<string, number>} wallets
 * @property {Record<string, number|null>} claims  null when the contract cannot price it
 */
export const USERS = ['alice', 'bob', 'carol'];

const tokens = (stroops) => Number(stroops) / 1e7;

const ACTIONS = {
  deposit: (who, amount) => ({ type: 'deposit', who, amount: tokens(amount) }),
  withdrawAll: (who) => ({ type: 'withdraw', who }),
  clawback: (amount) => ({ type: 'clawback', amount: tokens(amount) }),
  setAuthorized: (who, on) => ({ type: 'authorize', who, on }),
};

export function observe(world, emit) {
  const read = async () => {
    const [held, wallets, claims] = await Promise.all([
      world.held(),
      Promise.all(USERS.map((u) => world.wallet(u))),
      Promise.all(USERS.map((u) => world.claim(u).catch(() => null))),
    ]);
    const byUser = (values) => Object.fromEntries(USERS.map((u, i) => [u, values[i] === null ? null : tokens(values[i])]));
    return { held: tokens(held), wallets: byUser(wallets), claims: byUser(claims) };
  };

  return new Proxy(world, {
    get(target, key) {
      const value = target[key];
      if (typeof value !== 'function') return value;
      if (!(key in ACTIONS)) return value.bind(target);
      return async (...args) => {
        const outcome = await value.apply(target, args);
        const last = target.log?.at(-1);
        emit({ action: ACTIONS[key](...args), ok: outcome?.ok ?? true, hash: last?.hash, ...(await read()) });
        return outcome;
      };
    },
  });
}
