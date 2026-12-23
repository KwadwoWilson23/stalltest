/** The opening: one clawback, two vaults. Replays a real run, or performs a live one. */
import recorded from './recorded.json';
import { Vault } from './vault.js';

const EXPLORER = 'https://stellar.expert/explorer/testnet';
const $ = (id) => document.getElementById(id);
const IDS = ['fragile', 'resilient'];

/** Each press plays readings up to `until` (exclusive). The first two are Alice's and Bob's deposits. */
const STEPS = [
  { until: 2, caption: 'Alice and Bob have put 100 into each vault. Both vaults hold exactly what they owe.', button: 'Claw back 40%' },
  { until: 3, caption: 'The issuer took 80 out of each. The resilient vault lowered both claims. The fragile one still promises 200.', button: 'Carol deposits 100' },
  { until: 4, caption: 'Carol joins after the loss, so none of it should be hers.', button: 'Everyone withdraws' },
  { until: 7, caption: 'In the fragile vault, Alice and Bob left with 200, and 80 of it was Carol’s. She asked for her 100 and was refused.', button: 'Start again' },
];

export function story() {
  const vaults = Object.fromEntries(IDS.map((id) => [id, new Vault($(id), `${id === 'fragile' ? 'Fragile' : 'Resilient'} vault`)]));
  const next = $('next');
  const live = $('live');
  let step;
  let busy = false;

  const link = (id, contractId) => `<a href="${EXPLORER}/contract/${contractId}">${id} contract</a>`;
  const source = (text, ids) => { $('source').innerHTML = `${text} ${link('Fragile', ids.fragile)}, ${link('resilient', ids.resilient)}.`; };

  async function play(from, to, animate) {
    for (let i = from; i < to; i++) {
      await Promise.all(IDS.map((id) => vaults[id].apply(recorded.contracts[id].story.readings[i], { animate })));
    }
  }

  async function go(index) {
    busy = true;
    next.disabled = true;
    if (index === 0) IDS.forEach((id) => vaults[id].reset());
    else $('caption').textContent = STEPS[index].caption;
    await play(index === 0 ? 0 : STEPS[index - 1].until, STEPS[index].until, index !== 0);
    $('caption').textContent = STEPS[index].caption;
    next.textContent = STEPS[index].button;
    step = index;
    next.disabled = false;
    busy = false;
  }

  function showRecorded() {
    source(`Replaying a real testnet run from ${recorded.date}:`, Object.fromEntries(IDS.map((id) => [id, recorded.contracts[id].story.contractId])));
    return go(0);
  }

  next.addEventListener('click', () => !busy && (step + 1 < STEPS.length ? go(step + 1) : showRecorded()));

  live.addEventListener('click', async () => {
    if (busy) return;
    busy = true;
    next.disabled = live.disabled = true;
    IDS.forEach((id) => vaults[id].reset());
    const started = Date.now();
    let what = 'Creating throwaway accounts';
    const tick = () => { $('caption').textContent = `${what}… ${Math.round((Date.now() - started) / 1000)}s`; };
    $('caption').setAttribute('aria-live', 'off'); // a running clock should not be read out every second
    $('source').textContent = 'Live on Stellar testnet. Takes about a minute.';
    tick();
    const clock = setInterval(tick, 1000);
    try {
      const { test } = await import('./engine.js');
      const reports = await Promise.all(IDS.map(async (id) => {
        let queue = Promise.resolve();
        let last;
        const report = await test(id, {
          only: ['late-deposit'],
          onStep: (_, { label }) => { what = SETUP[label] ?? what; },
          onReading: (reading) => {
            last = reading;
            what = describe(reading.action);
            queue = queue.then(() => vaults[id].apply(reading));
          },
        });
        await queue;
        if (report.results[0].error) throw new Error(report.results[0].error);
        return { id, contractId: report.results[0].contractId, carol: Math.round(last.wallets.carol - 900) };
      }));
      $('caption').textContent = `Carol got back ${reports.map((r) => `${r.carol} from the ${r.id} vault`).join(' and ')}. Your browser just did that with real testnet transactions, in ${Math.round((Date.now() - started) / 1000)} seconds.`;
      source('Check them yourself:', Object.fromEntries(reports.map((r) => [r.id, r.contractId])));
    } catch (error) {
      $('caption').textContent = `The live run stopped: ${error.message}. Testnet may be busy. The recorded run still works.`;
      $('source').textContent = '';
    } finally {
      clearInterval(clock);
      $('caption').setAttribute('aria-live', 'polite');
      step = STEPS.length - 1;
      next.textContent = 'Replay the recorded run';
      next.disabled = live.disabled = false;
      busy = false;
    }
  });

  showRecorded();
}

/** What comes next after each setup transaction (labels from src/testnet.js). */
const SETUP = {
  'issue asset and fund users': 'Creating a token the issuer can claw back',
  'deploy asset contract': 'Deploying both vaults',
  'deploy contract under test': 'Alice deposits',
};
const NAMES = { alice: 'Alice', bob: 'Bob', carol: 'Carol' };
const describe = ({ type, who }) => (type === 'clawback' ? 'The issuer claws back 80' : `${NAMES[who]} ${type === 'deposit' ? 'deposits' : 'withdraws'}`);
