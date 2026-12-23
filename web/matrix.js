/** The table of recorded results: every scenario against every contract. */
import recorded from './recorded.json';
import { scenarios } from '../src/scenarios.js';

const EXPLORER = 'https://stellar.expert/explorer/testnet';
const COLUMNS = {
  fragile: ['Fragile sample', 'reports/sample-report.html'],
  resilient: ['Resilient sample', 'reports/sample-report.html'],
  openzeppelin: ['OpenZeppelin example', 'reports/openzeppelin-vault.html'],
  defindex: ['DeFindex mainnet code', 'reports/defindex-vault.html'],
};
const WORD = { pass: 'Holds', fail: 'Breaks', error: 'Unclear' };

export function matrix() {
  const ids = Object.keys(COLUMNS);
  const cell = (id, scenario) => {
    const { status, contractId } = recorded.contracts[id].results[scenario];
    return `<td class="${status}"><a href="${EXPLORER}/contract/${contractId}">${WORD[status]}</a></td>`;
  };
  document.getElementById('matrix').innerHTML = `
    <thead><tr><th scope="col">What the issuer does</th>${ids.map((id) => `<th scope="col">${COLUMNS[id][0]}</th>`).join('')}</tr></thead>
    <tbody>${scenarios.map((s) => `<tr><th scope="row">${s.title}</th>${ids.map((id) => cell(id, s.id)).join('')}</tr>`).join('')}</tbody>
    <tfoot><tr><th scope="row">Full report</th>${ids.map((id) => `<td><a href="${COLUMNS[id][1]}">Read<span class="sr"> the ${COLUMNS[id][0]} report</span></a></td>`).join('')}</tr></tfoot>`;
  document.getElementById('recorded').textContent = `Run on testnet on ${recorded.date}. Each result links to the contract it was tested on.`;
}
