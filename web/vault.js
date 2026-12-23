/**
 * Draws one vault as a stack of coins. Every coin is 10 tokens and keeps the
 * colour of whoever put it in, so you can see whose money leaves with whom.
 * Dashed outlines are tokens the contract still promises but does not hold.
 */
const NS = 'http://www.w3.org/2000/svg';
const COIN = 10;
const PLACES = ['issuer', 'alice', 'bob', 'carol'];
const NAMES = { issuer: 'Issuer', alice: 'Alice', bob: 'Bob', carol: 'Carol' };

const STACK = { x: 170, y: 446, step: 13, scale: 1 };
const tray = (i) => ({ x: 46 + i * 83, y: 560, step: 5.6, scale: 0.5 });

const el = (name, attrs = {}, text) => {
  const node = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  if (text !== undefined) node.textContent = text;
  return node;
};
const coins = (tokens) => Math.round(tokens / COIN);
const show = (tokens) => String(Math.round(tokens * 100) / 100);
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export class Vault {
  #homes = Object.fromEntries(['stack', ...PLACES].map((p) => [p, []]));
  #wallets = null;
  #paid = { issuer: 0, alice: 0, bob: 0, carol: 0 };

  constructor(figure, name) {
    this.name = name;
    this.svg = el('svg', { viewBox: '0 0 340 620', role: 'img' });
    figure.prepend(this.svg);
    this.#drawRack();
    this.ghostLayer = this.svg.appendChild(el('g'));
    this.coinLayer = this.svg.appendChild(el('g'));
    this.holds = this.#marker('Holds', 'start', 14, 104);
    this.owes = this.#marker('Owes', 'end', 326, 236);
    this.gap = this.owes.group.appendChild(el('text', { class: 'gap', x: 326, y: 23, 'text-anchor': 'end' }));
    this.reset();
  }

  #drawRack() {
    const rack = el('g', { class: 'rack' });
    rack.append(el('rect', { class: 'tube', x: 98, y: 14, width: 144, height: 446, rx: 12 }));
    for (let i = 5; i <= 30; i += 5) {
      const y = STACK.y - i * STACK.step;
      rack.append(el('line', { x1: 98, x2: i % 10 ? 106 : 112, y1: y, y2: y }), el('line', { x1: 242, x2: i % 10 ? 234 : 228, y1: y, y2: y }));
    }
    rack.append(el('rect', { class: 'foot', x: 84, y: 454, width: 172, height: 14, rx: 4 }));
    this.svg.append(rack);
    this.totals = {};
    PLACES.forEach((place, i) => {
      const { x, y } = tray(i);
      const group = el('g', { class: `tray ${place}` });
      group.append(el('rect', { x: x - 34, y: y + 5, width: 68, height: 5, rx: 2.5 }), el('text', { x, y: y + 30, 'text-anchor': 'middle' }, NAMES[place]));
      this.totals[place] = group.appendChild(el('text', { class: 'total', x, y: y + 54, 'text-anchor': 'middle' }));
      this.svg.append(group);
    });
  }

  #marker(label, anchor, x, edge) {
    const group = el('g', { class: 'marker' });
    group.append(
      el('line', { x1: x, x2: edge, y1: 0, y2: 0 }),
      el('text', { x, y: -36, 'text-anchor': anchor }, label),
    );
    const value = group.appendChild(el('text', { class: 'value', x, y: -9, 'text-anchor': anchor }));
    this.svg.append(group);
    return { group, value };
  }

  /** Carol waits with 100. Alice and Bob start with 100 each, not yet deposited. */
  reset() {
    this.coinLayer.replaceChildren();
    for (const home of Object.values(this.#homes)) home.length = 0;
    for (const who of ['alice', 'bob', 'carol']) {
      for (let i = 0; i < 10; i++) {
        const node = this.#coin(who);
        this.#homes[who].push({ who, node });
        this.coinLayer.append(node);
      }
    }
    this.#paid = { issuer: 0, alice: 100, bob: 100, carol: 100 };
    this.#wallets = null;
    this.#settle(false);
    this.#label(0, 0);
    this.#total();
  }

  #coin(who) {
    const g = el('g', { class: `coin ${who}` });
    g.append(
      el('path', { class: 'side', d: 'M-58 -11V0C-58 9 -32 16 0 16S58 9 58 0V-11Z' }),
      el('path', { class: 'ridges', d: 'M-57.7 -7.9V0.6M-56.0 -5.4V3.1M-52.8 -2.9V5.6M-48.2 -0.6V7.9M-42.3 1.4V9.9M-35.3 3.2V11.7M-27.3 4.6V13.1M-18.6 5.7V14.2M-9.4 6.3V14.8M0.0 6.5V15.0M9.4 6.3V14.8M18.6 5.7V14.2M27.3 4.6V13.1M35.3 3.2V11.7M42.3 1.4V9.9M48.2 -0.6V7.9M52.8 -2.9V5.6M56.0 -5.4V3.1M57.7 -7.9V0.6' }),
      el('ellipse', { class: 'face', cy: -11, rx: 58, ry: 15 }),
      el('ellipse', { class: 'edge', cy: -11, rx: 57.2, ry: 14.4 }),
      el('ellipse', { class: 'rim', cy: -11, rx: 47, ry: 11.2 }),
    );
    return g;
  }

  /** Apply one ledger reading (see observe.js). Resolves when the coins land. */
  async apply(reading, { animate = true } = {}) {
    const { action, wallets, claims, held } = reading;
    const stack = this.#homes.stack;
    const moved = [];
    const move = (coin, to) => {
      this.#homes[to].push(coin);
      moved.push(coin);
    };
    if (action.type === 'deposit' && reading.ok) {
      for (const coin of this.#homes[action.who].splice(-coins(action.amount))) move(coin, 'stack');
    } else if (action.type === 'clawback') {
      for (const coin of stack.splice(-coins(action.amount)).reverse()) move(coin, 'issuer');
      this.#paid.issuer += action.amount;
    } else if (action.type === 'withdraw') {
      // Tokens are interchangeable: people leave with their own first, then whatever is there.
      const before = this.#wallets?.[action.who] ?? wallets[action.who];
      let wanted = coins(wallets[action.who] - before);
      for (const own of [true, false]) {
        for (let i = 0; i < stack.length && wanted > 0; ) {
          if ((stack[i].who === action.who) !== own) { i++; continue; }
          move(stack.splice(i, 1)[0], action.who);
          wanted--;
        }
      }
    }
    // Wallets start at 1000 on testnet; the page shows the 100 in play.
    for (const who of Object.keys(wallets)) this.#paid[who] = wallets[who] - 900;
    this.#wallets = wallets;
    const owed = Object.values(claims).reduce((sum, c) => sum + (c ?? 0), 0);
    const landing = this.#settle(animate, moved);
    this.#label(held, owed);
    this.svg.setAttribute('aria-label', `${this.name}: holds ${show(held)}, owes ${show(owed)}. Alice has ${show(this.#paid.alice)}, Bob ${show(this.#paid.bob)}, Carol ${show(this.#paid.carol)}, issuer took ${show(this.#paid.issuer)}.`);
    await landing;
    this.#total();
    if (action.type === 'withdraw' && !reading.ok) this.#refuse(action.who, claims[action.who] ?? 0);
  }

  #settle(animate, moved = []) {
    const waits = [];
    for (const [place, home] of Object.entries(this.#homes)) {
      const spot = place === 'stack' ? STACK : tray(PLACES.indexOf(place));
      home.forEach((coin, i) => {
        const to = { x: spot.x, y: spot.y - i * spot.step, s: spot.scale };
        const from = coin.at;
        coin.at = to;
        const end = `translate(${to.x}px, ${to.y}px) scale(${to.s})`;
        coin.node.style.transform = end;
        const order = moved.indexOf(coin);
        if (order >= 0) this.coinLayer.append(coin.node);
        if (!animate || calm() || !from || (from.x === to.x && from.y === to.y)) return;
        const start = `translate(${from.x}px, ${from.y}px) scale(${from.s})`;
        const keyframes = order < 0
          ? [{ transform: start }, { transform: end }]
          : [
              { transform: start, easing: 'cubic-bezier(.3,0,.5,1)' },
              { transform: `translate(${from.x + (to.x - from.x) * 0.5}px, ${Math.min(from.y, to.y) - 46}px) scale(${(from.s + to.s) / 2})`, offset: 0.45, easing: 'cubic-bezier(.5,0,.8,.6)' },
              { transform: end },
            ];
        const options = order < 0
          ? { duration: 260, delay: 180 + moved.length * 45, easing: 'cubic-bezier(.5,0,.8,.6)', fill: 'backwards' }
          : { duration: 520, delay: order * 55, fill: 'backwards' };
        waits.push(coin.node.animate(keyframes, options).finished.catch(() => {}));
      });
    }
    return Promise.all(waits);
  }

  #total() {
    for (const place of PLACES) this.totals[place].textContent = show(this.#paid[place]);
  }

  /** Outline, in someone's tray, the stack they were promised and never got. */
  #refuse(who, claim) {
    const { x, y, step, scale } = tray(PLACES.indexOf(who));
    const top = y - (coins(claim) - 1) * step - 11 * scale;
    const [rx, ry] = [57 * scale, 15 * scale];
    this.ghostLayer.append(
      el('ellipse', { class: 'ghost refused', cx: x, cy: top, rx, ry }),
      el('path', { class: 'ghost refused', d: `M${x - rx} ${top}V${y}A${rx} ${ry} 0 0 0 ${x + rx} ${y}V${top}` }),
    );
  }

  #label(held, owed) {
    const at = (tokens) => STACK.y - 2 - (tokens / COIN) * STACK.step;
    for (const [marker, tokens] of [[this.holds, held], [this.owes, owed]]) {
      marker.group.style.transform = `translateY(${at(tokens)}px)`;
      marker.value.textContent = show(tokens);
    }
    const missing = Math.max(0, coins(owed) - coins(held));
    this.svg.classList.toggle('short', missing > 0);
    if (missing) this.gap.textContent = `${show(owed - held)} short`;
    this.ghostLayer.replaceChildren();
    for (let i = 0; i < missing; i++) {
      const y = STACK.y - (coins(held) + i) * STACK.step;
      const ghost = el('ellipse', { class: 'ghost', cx: STACK.x, cy: y - 11, rx: 57, ry: 14 });
      ghost.style.animationDelay = `${300 + i * 40}ms`;
      this.ghostLayer.append(ghost);
    }
  }
}
