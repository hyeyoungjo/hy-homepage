// Client side of /admin: token gate, range controls, and drawing the dashboard.
import type { Compared, Dashboard, DataSource, RangeKind, Row } from './types';
import { TokenRejected } from './goatcounter';
import { periodLabel } from './period';

const TOKEN_KEY = 'gc-token';
const LIST_SHORT = 6;

const $ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document) =>
  root.querySelector(sel) as T;

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const nf = new Intl.NumberFormat('en');
const fmtDay = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' });
const fmtMonth = new Intl.DateTimeFormat('en', { month: 'short' });

/** "↗ 18%" with a spoken version for screen readers. Meaning never relies on colour. */
function change({ now, prev }: Compared): string {
  if (prev === 0) {
    return now > 0 ? `<span class="chg">new</span>` : `<span class="chg chg--flat">–</span>`;
  }
  const pct = Math.round(((now - prev) / prev) * 100);
  const [arrow, word] = pct > 0 ? ['↗', 'up'] : pct < 0 ? ['↘', 'down'] : ['→', 'no change'];
  const text = pct === 0 ? '0%' : `${Math.abs(pct)}%`;
  return `<span class="chg"><span aria-hidden="true">${arrow} ${text}</span><span class="sr-only">${word}${pct ? ` ${Math.abs(pct)}%` : ''}</span></span>`;
}

// ---------- chart ----------

// Drawn at the container's real width so labels stay 12px on any screen.
let W = 960;
let H = 260;
const PAD = { top: 16, right: 8, bottom: 28, left: 40 };

function niceMax(v: number): number {
  if (v <= 0) return 10;
  const p = 10 ** Math.floor(Math.log10(v));
  return Math.ceil(v / p / (v / p > 5 ? 2 : 1)) * p * (v / p > 5 ? 2 : 1);
}

function chart(d: Dashboard, width: number): string {
  W = Math.max(280, Math.round(width));
  H = W < 600 ? 200 : 260;
  const pts = d.series;
  const max = niceMax(Math.max(1, ...pts.map((p) => Math.max(p.now, p.prev))));
  const iw = W - PAD.left - PAD.right;
  const ih = H - PAD.top - PAD.bottom;
  const x = (i: number) => PAD.left + (pts.length === 1 ? iw / 2 : (i / (pts.length - 1)) * iw);
  const y = (v: number) => PAD.top + ih - (v / max) * ih;
  const line = (k: 'now' | 'prev') => pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p[k]).toFixed(1)}`).join('');
  const area = `${line('now')}L${x(pts.length - 1)},${y(0)}L${x(0)},${y(0)}Z`;
  const label = (dt: Date) => (d.range === 'month' ? fmtDay.format(dt) : fmtMonth.format(dt));
  const every = d.range === 'month' ? (W < 600 ? 10 : 7) : W < 600 ? 3 : 2;
  const xTicks = pts
    .map((p, i) => (i % every === 0 ? `<text x="${x(i)}" y="${H - 6}" text-anchor="middle">${label(p.start)}</text>` : ''))
    .join('');
  const yTicks = [0, max / 2, max]
    .map((v) => `<line x1="${PAD.left}" x2="${W - PAD.right}" y1="${y(v)}" y2="${y(v)}" class="grid"/><text x="${PAD.left - 8}" y="${y(v) + 4}" text-anchor="end">${nf.format(v)}</text>`)
    .join('');
  const unit = d.range === 'month' ? 'day' : 'month';
  return `
    <svg viewBox="0 0 ${W} ${H}" class="chart__svg" role="img" aria-labelledby="chart-title">
      <title id="chart-title">Visitors per ${unit}, with the previous period as a dashed line</title>
      ${yTicks}
      <path d="${area}" class="chart__area"/>
      <path d="${line('prev')}" class="chart__prev"/>
      <path d="${line('now')}" class="chart__now"/>
      ${xTicks}
    </svg>
    <p class="chart__key"><span class="key key--now"></span>This period <span class="key key--prev"></span>Period before</p>
    <details class="chart__table">
      <summary>Show as a table</summary>
      <table>
        <thead><tr><th scope="col">${unit === 'day' ? 'Day' : 'Month'}</th><th scope="col">Visitors</th><th scope="col">Period before</th></tr></thead>
        <tbody>${pts.map((p) => `<tr><th scope="row">${label(p.start)}</th><td>${nf.format(p.now)}</td><td>${nf.format(p.prev)}</td></tr>`).join('')}</tbody>
      </table>
    </details>`;
}

// ---------- lists ----------

function list(rows: { label: string; sub?: string; now: number; prev?: number }[], id: string, emptyText: string): string {
  if (!rows.length) return `<p class="empty">${emptyText}</p>`;
  const max = Math.max(...rows.map((r) => r.now), 1);
  const items = rows
    .map(
      (r, i) => `<li class="bar-row" ${i >= LIST_SHORT ? 'data-extra hidden' : ''} style="--w:${((r.now / max) * 100).toFixed(1)}%">
        <span class="bar-row__label">${esc(r.label)}${r.sub ? `<span class="bar-row__sub">, ${esc(r.sub)}</span>` : ''}</span>
        <span class="bar-row__num">${nf.format(r.now)}</span>
        ${r.prev === undefined ? '' : `<span class="bar-row__chg">${change({ now: r.now, prev: r.prev })}</span>`}
      </li>`,
    )
    .join('');
  const more =
    rows.length > LIST_SHORT
      ? `<button type="button" class="link-btn" data-more="${id}" data-count="${rows.length}" aria-expanded="false">Show all ${rows.length}</button>`
      : '';
  return `<ol class="bars" id="${id}">${items}</ol>${more}`;
}

// ---------- map ----------

function paintMap(countries: Row[]) {
  const max = Math.max(1, ...countries.map((c) => c.now));
  const byCode = new Map(countries.map((c) => [c.key, c]));
  document.querySelectorAll<SVGPathElement>('.map path').forEach((p) => {
    const c = byCode.get(p.dataset.code ?? '');
    // Square-root scale so one big country does not wash out the rest.
    p.dataset.level = c && c.now > 0 ? String(Math.max(1, Math.ceil(Math.sqrt(c.now / max) * 5))) : '0';
    const t = p.querySelector('title')!;
    t.textContent = c ? `${c.label}: ${nf.format(c.now)} visitors` : p.dataset.name ?? '';
  });
}

// ---------- page ----------

export interface Setup {
  /** Sample data: any token is accepted except the word "bad". */
  demo: boolean;
  source(token: string): DataSource;
  checkToken(token: string): Promise<void>;
}

export function start(setup: Setup) {
  let source: DataSource | null = null;
  let renderId = 0;
  let regionsKey = '';
  const gate = $('#gate');
  const board = $('#board');
  const state = { range: 'month' as RangeKind, offset: 0, data: null as Dashboard | null };

  function showGate(note = '') {
    board.hidden = true;
    gate.hidden = false;
    $('#gate-note').textContent = note;
    $<HTMLInputElement>('#token').focus();
  }

  function showBoard(token: string) {
    source = setup.source(token);
    state.data = null;
    gate.hidden = true;
    board.hidden = false;
    render();
  }

  $<HTMLFormElement>('#gate-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = $<HTMLInputElement>('#token');
    const err = $('#token-error');
    const value = input.value.trim();
    if (!value) {
      err.textContent = 'Paste the token first.';
      input.setAttribute('aria-invalid', 'true');
      return;
    }
    const submit = $<HTMLButtonElement>('#gate-form button[type="submit"]');
    submit.disabled = true;
    err.textContent = '';
    $('#gate-note').textContent = 'Checking the token…';
    try {
      if (setup.demo) {
        if (value === 'bad') throw new TokenRejected('');
      } else {
        await setup.checkToken(value);
      }
    } catch (x) {
      $('#gate-note').textContent = '';
      err.textContent =
        x instanceof TokenRejected
          ? 'GoatCounter rejected this token. Check that it has the “Read statistics” permission.'
          : (x as Error).message;
      input.setAttribute('aria-invalid', 'true');
      return;
    } finally {
      submit.disabled = false;
    }
    input.removeAttribute('aria-invalid');
    localStorage.setItem(TOKEN_KEY, value);
    showBoard(value);
  });

  $('#forget').addEventListener('click', () => {
    localStorage.removeItem(TOKEN_KEY);
    $<HTMLInputElement>('#token').value = '';
    showGate('Token removed from this browser.');
  });

  document.querySelectorAll<HTMLButtonElement>('[data-range]').forEach((b) =>
    b.addEventListener('click', () => {
      state.range = b.dataset.range as RangeKind;
      state.offset = 0;
      render();
    }),
  );
  $('#prev').addEventListener('click', () => {
    state.offset -= 1;
    render();
  });
  $('#next').addEventListener('click', () => {
    if (state.offset < 0) state.offset += 1;
    render();
  });
  $('#retry').addEventListener('click', () => render());

  // "Show all" buttons
  board.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-more]');
    if (!b) return;
    const open = b.getAttribute('aria-expanded') !== 'true';
    $(`#${b.dataset.more}`).querySelectorAll<HTMLElement>('[data-extra]').forEach((li) => (li.hidden = !open));
    b.setAttribute('aria-expanded', String(open));
    b.textContent = open ? 'Show fewer' : `Show all ${b.dataset.count}`;
  });

  // Location tabs (Map · Countries · Regions), arrow keys move between them.
  const tabs = [...document.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
  const select = (t: HTMLButtonElement) => {
    tabs.forEach((x) => {
      const on = x === t;
      x.setAttribute('aria-selected', String(on));
      x.tabIndex = on ? 0 : -1;
      $(`#${x.getAttribute('aria-controls')}`).hidden = !on;
    });
  };
  tabs.forEach((t, i) => {
    t.addEventListener('click', () => {
      select(t);
      loadRegions();
    });
    t.addEventListener('keydown', (e) => {
      const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (!d) return;
      const n = tabs[(i + d + tabs.length) % tabs.length];
      select(n);
      n.focus();
      loadRegions();
    });
  });

  /** Regions cost one request per country, so they load only when their tab is open. */
  async function loadRegions() {
    const d = state.data;
    if (!d || !source || $('#panel-regions').hidden) return;
    const key = `${d.range}:${state.offset}`;
    if (regionsKey === key) return;
    regionsKey = key;
    const el = $('#regions');
    el.innerHTML = `<p class="empty" role="status">Loading regions…</p>`;
    try {
      const rs = await source.regions(d.range, state.offset, d.countries);
      if (regionsKey !== key) return;
      el.innerHTML = list(rs.map((r) => ({ label: r.label, sub: r.country, now: r.now })), 'region-list', 'No regions in this period.');
    } catch (x) {
      regionsKey = '';
      el.innerHTML = `<p class="empty">${esc((x as Error).message)}</p>`;
    }
  }

  async function render() {
    if (!source) return;
    const id = ++renderId;
    document.querySelectorAll<HTMLButtonElement>('[data-range]').forEach((b) =>
      b.setAttribute('aria-pressed', String(b.dataset.range === state.range)),
    );
    $<HTMLButtonElement>('#next').disabled = state.offset === 0;
    board.setAttribute('aria-busy', 'true');
    board.classList.add('is-loading');
    $('#error').hidden = true;
    try {
      const d = await source.load(state.range, state.offset);
      if (id !== renderId) return; // a newer click already took over
      state.data = d;
      draw(d);
    } catch (err) {
      if (id !== renderId) return;
      if (err instanceof TokenRejected) {
        localStorage.removeItem(TOKEN_KEY);
        showGate('GoatCounter no longer accepts the saved token. Paste a new one.');
        return;
      }
      $('#error-text').textContent = (err as Error).message;
      $('#error').hidden = false;
      if (!state.data) board.classList.add('is-empty-error');
    } finally {
      if (id === renderId) {
        board.removeAttribute('aria-busy');
        board.classList.remove('is-loading');
      }
    }
  }

  function drawChart() {
    const d = state.data;
    if (!d) return;
    const el = $('#chart');
    const open = el.querySelector('details')?.open ?? false;
    el.innerHTML = d.visitors.now === 0 ? `<p class="empty">No visits in this period yet.</p>` : chart(d, el.clientWidth);
    const det = el.querySelector('details');
    if (det) det.open = open;
  }

  let resizeTimer = 0;
  let lastWidth = 0;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => {
      const w = $('#chart').clientWidth;
      if (w !== lastWidth) {
        lastWidth = w;
        drawChart();
      }
    }, 150);
  });

  function draw(d: Dashboard) {
    board.classList.remove('is-empty-error');
    const unit = d.range === 'month' ? '30 days' : '12 months';
    $('#period').textContent = periodLabel(d.range, d.period);
    $('#versus').textContent = `Compared with ${periodLabel(d.range, d.previous)}, the ${unit} before.`;
    $('#visitors').innerHTML = `<span class="stat__num">${nf.format(d.visitors.now)}</span>${change(d.visitors)}`;
    drawChart();
    $('#pages').innerHTML = list(d.pages.map((r) => ({ ...r, label: r.key })), 'pages-list', 'No pages visited in this period.');
    $('#referrers').innerHTML = list(d.referrers, 'ref-list', 'No referrers in this period.');
    $('#countries').innerHTML = list(d.countries, 'country-list', 'No locations in this period.');
    $('#map-top').innerHTML = list(d.countries.slice(0, 5), 'map-top-list', 'No locations in this period.');
    paintMap(d.countries);
    regionsKey = '';
    loadRegions();
  }

  $('#sample-note').hidden = !setup.demo;
  const saved = localStorage.getItem(TOKEN_KEY);
  if (saved) showBoard(saved);
  else showGate();
}
