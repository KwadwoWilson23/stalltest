/** Run every scenario against a chosen contract and show each step as it happens. */
import { scenarios } from '../src/scenarios.js';
import { configs } from './configs.js';

const EXPLORER = 'https://stellar.expert/explorer/testnet';
const $ = (id) => document.getElementById(id);
const VERDICT = {
  pass: 'It survived every issuer action.',
  fail: 'It breaks when the issuer uses its powers.',
  error: 'Inconclusive. Some scenarios could not be carried out.',
};
const WORD = { waiting: 'Waiting', running: 'Running', pass: 'Holds', fail: 'Breaks', error: 'Unclear' };

/** Build DOM nodes. Text is always set as text, since configs and errors are untrusted. */
const h = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};

export function bench() {
  const form = $('bench-form');
  const own = $('own');
  const chosen = () => form.elements.contract.value;
  $('config').value = JSON.stringify({ ...configs.fragile, name: 'my-vault', wasm: './my_vault.wasm' }, null, 2);

  form.addEventListener('change', () => { own.hidden = chosen() !== 'own'; });
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const id = chosen();
    let custom;
    if (id === 'own') {
      try {
        custom = { config: JSON.parse($('config').value), file: $('wasm').files[0] };
      } catch (error) {
        $('status').textContent = `The config is not valid JSON: ${error.message}`;
        return $('config').focus();
      }
    }
    const rows = Object.fromEntries(scenarios.map((s) => [s.id, new Row(s)]));
    $('runs').replaceChildren(...Object.values(rows).map((r) => r.node));
    form.classList.add('running');
    $('run').disabled = true;
    const started = Date.now();
    const tick = () => { $('status').textContent = `Running on testnet, ${Math.round((Date.now() - started) / 1000)}s`; };
    tick();
    const clock = setInterval(tick, 1000);
    try {
      const { test } = await import('./engine.js');
      const report = await test(id, { custom, onStep: (scenario, step) => rows[scenario].step(step), onDone: (result) => rows[result.id].done(result) });
      clearInterval(clock);
      $('status').textContent = report.trusted ? VERDICT[report.verdict] : 'Normal deposits and withdrawals do not work, so check the config first.';
    } catch (error) {
      clearInterval(clock);
      $('runs').replaceChildren();
      $('status').textContent = `The run could not start: ${error.message}`;
    } finally {
      form.classList.remove('running');
      $('run').disabled = false;
    }
  });
}

class Row {
  constructor({ title }) {
    this.badge = h('span', { className: 'badge', textContent: WORD.waiting });
    this.latest = h('p', { className: 'latest' });
    this.steps = h('ol');
    this.count = h('summary', { textContent: 'No transactions yet' });
    this.node = h('li', { className: 'waiting' }, this.badge, h('div', {}, h('h3', { textContent: title }), this.latest, h('details', {}, this.count, this.steps)));
    this.total = 0;
  }

  step({ label, hash, rejected }) {
    this.node.className = 'running';
    this.badge.textContent = WORD.running;
    this.latest.textContent = label;
    this.count.textContent = `${++this.total} ${this.total === 1 ? 'step' : 'steps'}`;
    const proof = hash ? h('a', { href: `${EXPLORER}/tx/${hash}`, textContent: 'view transaction' }) : 'refused by the contract';
    this.steps.append(h('li', {}, `${label}${rejected && hash ? ' (failed)' : ''}, `, proof));
  }

  done({ status, checks, error }) {
    this.node.className = status;
    this.badge.textContent = WORD[status];
    const list = h('ul', { className: 'checks' }, ...checks.map((c) => h('li', { className: c.pass ? 'ok' : 'bad' }, h('b', { textContent: c.name }), `: ${c.detail}`)));
    this.latest.replaceWith(error ? h('p', { className: 'latest', textContent: error }) : list);
  }
}
