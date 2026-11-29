// Composants d'interface partagés : feuilles (bottom sheets), segments, notifications, montants.
import { S } from './store.js';
import { esc } from './util.js';
import { icon } from './icons.js';

/* ---------- Monnaie ---------- */

export function money(v, opts = {}) {
  const cur = S.settings.currency || 'FCFA';
  const neg = v < 0;
  const abs = Math.abs(v);
  const dec = cur === 'FCFA' || cur === 'CDF' ? 0 : abs % 1 ? 2 : 0;
  let s = abs.toLocaleString('fr-FR', { minimumFractionDigits: dec, maximumFractionDigits: dec }).replace(/ | /g, ' ');
  if (opts.compact && abs >= 1000) {
    if (abs >= 1e9) s = (abs / 1e9).toLocaleString('fr-FR', { maximumFractionDigits: 1 }) + ' Md';
    else if (abs >= 1e6) s = (abs / 1e6).toLocaleString('fr-FR', { maximumFractionDigits: 1 }) + ' M';
    else s = (abs / 1e3).toLocaleString('fr-FR', { maximumFractionDigits: abs >= 1e4 ? 0 : 1 }) + ' k';
  }
  const sign = neg ? '−' : opts.sign && v > 0 ? '+' : '';
  if (opts.bare) return sign + s;
  const sym = { EUR: '€', USD: '$' }[cur];
  return sym ? `${sign}${s} ${sym}` : `${sign}${s} ${cur}`;
}
export function parseAmount(str) {
  if (typeof str === 'number') return str;
  const s = String(str || '').replace(/[\s   ]/g, '').replace(',', '.').replace(/[^0-9.\-]/g, '');
  const v = parseFloat(s);
  return isFinite(v) ? v : 0;
}

/* ---------- Segments ---------- */

export function seg(name, options, value, cls = '') {
  return `<div class="seg ${cls}" data-seg="${name}">${options
    .map(([v, l]) => `<button class="${v === value ? 'on' : ''}" data-v="${esc(v)}">${esc(l)}</button>`)
    .join('')}</div>`;
}

export function periodNav(label, sub = '', canNext = true) {
  return `<div class="pnav">
    <button class="ibtn" data-act="prev" aria-label="Précédent">${icon('left', 20)}</button>
    <div class="pl"><b>${esc(label)}</b>${sub ? `<span>${esc(sub)}</span>` : ''}</div>
    <button class="ibtn" data-act="next" aria-label="Suivant" ${canNext ? '' : 'disabled'}>${icon('right', 20)}</button>
  </div>`;
}

/* ---------- Feuilles ---------- */

const stack = [];
export function sheetOpen() {
  return stack.length > 0;
}

/**
 * Ouvre une feuille. html = contenu ; mount(el, close) branche les événements.
 */
export function openSheet(title, html, mount, opts = {}) {
  const wrap = document.createElement('div');
  wrap.className = 'sheet-wrap';
  wrap.innerHTML = `<div class="sheet-bg"></div>
  <div class="sheet ${opts.full ? 'full' : ''}" role="dialog" aria-label="${esc(title)}">
    <div class="grab"></div>
    <header><h2>${esc(title)}</h2>${opts.headRight || ''}<button class="ibtn close" aria-label="Fermer">${icon('x', 20)}</button></header>
    <div class="sheet-body">${html}</div>
  </div>`;
  document.body.appendChild(wrap);
  requestAnimationFrame(() => wrap.classList.add('on'));
  const close = () => {
    const i = stack.indexOf(close);
    if (i >= 0) stack.splice(i, 1);
    wrap.classList.remove('on');
    setTimeout(() => wrap.remove(), 220);
    opts.onClose && opts.onClose();
  };
  stack.push(close);
  wrap.querySelector('.sheet-bg').addEventListener('click', close);
  wrap.querySelector('.close').addEventListener('click', close);
  mount && mount(wrap.querySelector('.sheet'), close);
  return close;
}
export function closeTopSheet() {
  const c = stack[stack.length - 1];
  if (c) c();
  return !!c;
}

export function confirmSheet(title, text, okLabel, onOk, danger = true) {
  openSheet(
    title,
    `<p class="muted">${esc(text)}</p><div class="row-btns"><button class="btn ghost" data-x>Annuler</button><button class="btn ${danger ? 'danger' : 'primary'}" data-ok>${esc(okLabel)}</button></div>`,
    (el, close) => {
      el.querySelector('[data-x]').onclick = close;
      el.querySelector('[data-ok]').onclick = () => {
        close();
        onOk();
      };
    }
  );
}

/* ---------- Message bref ---------- */

let toastT;
export function toast(msg) {
  let t = document.querySelector('.toast');
  if (!t) {
    t = document.createElement('div');
    t.className = 'toast';
    document.body.appendChild(t);
  }
  t.textContent = msg;
  t.classList.add('on');
  clearTimeout(toastT);
  toastT = setTimeout(() => t.classList.remove('on'), 2200);
}

/* ---------- Divers ---------- */

export function dot(color) {
  return `<i class="dot" style="background:${color}"></i>`;
}

export function chips(name, items, value) {
  return `<div class="chips" data-chips="${name}">${items
    .map((c) => `<button type="button" class="chip ${c.id === value ? 'on' : ''}" data-v="${esc(c.id)}">${dot(c.color)}${esc(c.name)}</button>`)
    .join('')}</div>`;
}
export function bindChips(root, name, onPick) {
  const box = root.querySelector(`[data-chips="${name}"]`);
  if (!box) return;
  box.addEventListener('click', (e) => {
    const b = e.target.closest('.chip');
    if (!b) return;
    box.querySelectorAll('.chip').forEach((x) => x.classList.toggle('on', x === b));
    onPick(b.dataset.v);
  });
}
export function bindSeg(root, name, onPick) {
  const box = root.querySelector(`[data-seg="${name}"]`);
  if (!box) return;
  box.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    box.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
    onPick(b.dataset.v);
  });
}

export function empty(ic, title, text, action = '') {
  return `<div class="empty">${icon(ic, 28)}<b>${esc(title)}</b><p>${esc(text)}</p>${action}</div>`;
}

export function deltaBadge(d, invert = false) {
  if (d == null || !isFinite(d)) return '';
  const good = invert ? d < 0 : d > 0;
  const cls = d === 0 ? 'flat' : good ? 'up' : 'down';
  return `<span class="delta ${cls}">${d > 0 ? '+' : d < 0 ? '−' : ''}${Math.abs(d)} %</span>`;
}
