import { scenarios } from './scenarios.js';

/**
 * Run scenarios concurrently, each in its own world with its own asset,
 * accounts and contract instance, so they cannot affect one another.
 *
 * Status is `pass`, `fail` (the contract broke) or `error` (the scenario could
 * not be carried out, so nothing is claimed about the contract).
 *
 * @param {(options: object) => Promise<import('./scenarios.js').World & {log?: object[], contractId?: string}>} createWorld
 * @param {object} [options]
 * @param {string[]} [options.only]  scenario ids to run
 * @param {(id: string, step: object) => void} [options.onStep]  called after each transaction
 * @param {(result: object) => void} [options.onDone]  called after each scenario
 */
export async function run(createWorld, { only, onStep = () => {}, onDone = () => {} } = {}) {
  const chosen = only ? scenarios.filter((s) => only.includes(s.id)) : scenarios;
  const results = await Promise.all(
    chosen.map(async ({ id, title, world: options = {}, run: scenario }) => {
      const checks = [];
      let world;
      let error;
      try {
        world = await createWorld({ ...options, onStep: (step) => onStep(id, step) });
        await scenario(world, (name, pass, detail) => checks.push({ name, pass, detail }));
      } catch (e) {
        error = e.message;
      }
      const status = error ? 'error' : checks.every((c) => c.pass) ? 'pass' : 'fail';
      const result = { id, title, status, checks, error, contractId: world?.contractId, transactions: world?.log ?? [] };
      onDone(result);
      return result;
    }),
  );

  // If plain deposits and withdrawals do not work, the config is wrong or the
  // contract is broken anyway. Other results would be misleading.
  const baseline = results.find((r) => r.id === 'baseline');
  const trusted = !baseline || baseline.status === 'pass';
  const has = (status) => results.some((r) => r.status === status);
  const verdict = !trusted || has('error') ? 'error' : has('fail') ? 'fail' : 'pass';
  return { verdict, trusted, results };
}
