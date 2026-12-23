const EXPLORER = 'https://stellar.expert/explorer/testnet';
const MARK = { pass: 'PASS', fail: 'FAIL', error: 'ERROR' };

const VERDICT = {
  pass: 'Survived every issuer action tested.',
  fail: 'This contract breaks when the asset issuer uses its powers.',
  error: 'Inconclusive: some scenarios could not be carried out.',
};
const UNTRUSTED = 'Inconclusive: normal deposits and withdrawals do not work, so check the config first.';

export const summary = (report) => (report.trusted ? VERDICT[report.verdict] : UNTRUSTED);

export function toText(name, report, { hashes = false } = {}) {
  const lines = [`\n${name}`];
  for (const r of report.results) {
    lines.push(`\n  ${MARK[r.status].padEnd(5)} ${r.title}`);
    for (const c of r.checks) lines.push(`        ${c.pass ? '✓' : '✗'} ${c.name}: ${c.detail}`);
    if (r.error) lines.push(`        ! ${r.error}`);
    if (hashes) for (const t of r.transactions) lines.push(`          ${t.hash ?? 'rejected in simulation'}  ${t.label}`);
  }
  lines.push(`\n  ${MARK[report.verdict]}  ${summary(report)}`);
  return lines.join('\n');
}

const escape = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const transaction = (t) =>
  `<li>${escape(t.label)} ${t.hash ? `<a href="${EXPLORER}/tx/${escape(t.hash)}">${escape(t.hash.slice(0, 10))}…</a>` : '<em>rejected in simulation, not sent</em>'}</li>`;

const scenario = (r) => `<section class="${r.status}">
<h3><b>${MARK[r.status]}</b> ${escape(r.title)}</h3>
<ul>${r.checks.map((c) => `<li class="${c.pass ? 'ok' : 'bad'}">${escape(c.name)}<span>${escape(c.detail)}</span></li>`).join('')}</ul>
${r.error ? `<p>${escape(r.error)}</p>` : ''}
<details><summary>${r.transactions.length} steps on testnet</summary>
${r.contractId ? `<p>Contract <a href="${EXPLORER}/contract/${escape(r.contractId)}">${escape(r.contractId)}</a></p>` : ''}
<ol>${r.transactions.map(transaction).join('')}</ol></details>
</section>`;

/** A self-contained page: no scripts and nothing loaded from elsewhere. */
export function toHtml(reports, when = new Date()) {
  const contracts = reports.map(({ name, report }) => `<article><h2>${escape(name)}</h2>
<p class="verdict ${report.verdict}">${escape(summary(report))}</p>${report.results.map(scenario).join('\n')}</article>`);
  return `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Stall Test report</title>
<style>
:root{color-scheme:light dark;--pass:light-dark(#176b3a,#6fd397);--fail:light-dark(#b3261e,#ff9d94);--error:light-dark(#7a5200,#f0c060);--line:light-dark(#ddd,#3a3a3a)}
body{font:16px/1.5 system-ui,sans-serif;max-width:1100px;margin:auto;padding:2rem 1rem}
main{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,440px),1fr));gap:2.5rem}
h1,h2,h3{line-height:1.25}h3{font-size:1rem;margin:0 0 .5rem}
section{border-top:1px solid var(--line);padding:1rem 0}
ul{list-style:none;padding:0;margin:0}li span{display:block;opacity:.75;font-size:.9rem;padding-left:1.3rem}
.ok::before{content:"✓ ";color:var(--pass)}.bad::before{content:"✗ ";color:var(--fail)}
.pass b,.verdict.pass{color:var(--pass)}.fail b,.verdict.fail{color:var(--fail)}.error b,.verdict.error{color:var(--error)}
.verdict{font-weight:600}details{margin-top:.75rem;font-size:.9rem}a{color:inherit;overflow-wrap:anywhere}
</style>
<h1>Stall Test report</h1>
<p>What happens to a contract when the issuer of the asset it holds freezes or claws back tokens. Run on Stellar testnet, ${escape(when.toISOString().slice(0, 16).replace('T', ' '))} UTC.</p>
<main>${contracts.join('\n')}</main></html>
`;
}
