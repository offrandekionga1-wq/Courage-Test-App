// Graphiques SVG légers (sans dépendance). Chaque marque porte data-tip pour l'info-bulle au toucher.
import { esc } from './util.js';

const W = 340; // largeur logique ; le SVG s'adapte à la largeur de l'écran

/** Graduations rondes : renvoie { max, step, n } */
function ticks(v, target = 4) {
  if (!(v > 0)) return { max: 1, step: 0.25, n: 4 };
  const raw = v / target;
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  let step = 10 * p;
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= raw) { step = m * p; break; }
  const n = Math.max(1, Math.ceil(v / step - 1e-9));
  return { max: n * step, step, n };
}
function niceMax(v) {
  return ticks(v).max;
}

/** Barre à coin arrondi en haut seulement (extrémité de la donnée), ancrée sur la base */
function topRoundedRect(x, y, w, h, r) {
  if (h <= 0) return '';
  r = Math.min(r, w / 2, h);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}

/**
 * Barres verticales, empilées si plusieurs séries.
 * opts: { labels, series:[{name,color,values}], fmt, axisFmt, height, labelEvery, highlight, tipTitle }
 */
export function barChart(opts) {
  const { labels, series, fmt = String, axisFmt = fmt, height = 170, highlight = -1, tipTitle = (i) => labels[i] } = opts;
  const n = labels.length;
  const padL = 34, padB = 20, padT = 8;
  const ih = height - padB - padT, iw = W - padL - 4;
  const totals = labels.map((_, i) => series.reduce((s, se) => s + (se.values[i] || 0), 0));
  const TU = opts.tickUnit || 1, T0 = ticks(Math.max(...totals, 0) / TU), T = { max: T0.max * TU, step: T0.step * TU, n: T0.n };
  const max = T.max;
  const slot = iw / n;
  const bw = Math.max(3, Math.min(26, slot * 0.62));
  const labelEvery = opts.labelEvery || (n > 16 ? Math.ceil(n / 8) : 1);
  let g = '';
  // grille
  for (let k = 0; k <= T.n; k++) {
    const v = T.step * k, y = padT + ih - (v / max) * ih;
    g += `<line x1="${padL}" x2="${W - 2}" y1="${y}" y2="${y}" class="grid${k === 0 ? ' base' : ''}"/>`;
    g += `<text x="${padL - 6}" y="${y + 3}" class="ax" text-anchor="end">${esc(axisFmt(v))}</text>`;
  }
  for (let i = 0; i < n; i++) {
    const cx = padL + slot * i + slot / 2;
    const x = cx - bw / 2;
    let y0 = padT + ih;
    const segs = series.map((se) => ({ se, v: se.values[i] || 0 })).filter((s) => s.v > 0);
    segs.forEach((s, j) => {
      const h = (s.v / max) * ih;
      const top = j === segs.length - 1;
      const gap = j > 0 ? 1.5 : 0; // séparation de 2px entre segments
      const yy = y0 - h;
      if (top) g += `<path d="${topRoundedRect(x, yy, bw, h - gap, 3)}" fill="${s.se.color}" class="mk${highlight >= 0 && i !== highlight ? ' dim' : ''}"/>`;
      else g += `<rect x="${x}" y="${yy}" width="${bw}" height="${Math.max(0, h - gap)}" fill="${s.se.color}" class="mk${highlight >= 0 && i !== highlight ? ' dim' : ''}"/>`;
      y0 = yy;
    });
    if (i % labelEvery === 0 || i === n - 1)
      g += `<text x="${cx}" y="${height - 5}" class="ax${i === highlight ? ' hl' : ''}" text-anchor="middle">${esc(labels[i])}</text>`;
    // zone de toucher plus large que la barre
    const lines = series.filter((se) => (se.values[i] || 0) > 0).map((se) => `${se.color}|${se.name}|${fmt(se.values[i])}`);
    const tip = JSON.stringify({ t: tipTitle(i), total: series.length > 1 ? fmt(totals[i]) : null, l: lines });
    g += `<rect x="${padL + slot * i}" y="${padT}" width="${slot}" height="${ih}" class="hit" data-tip='${esc(tip)}'/>`;
  }
  return `<svg class="chart" viewBox="0 0 ${W} ${height}" preserveAspectRatio="none" style="aspect-ratio:${W}/${height}">${g}</svg>`;
}

/**
 * Barres groupées (ex. revenus / dépenses côte à côte).
 */
export function groupedBars(opts) {
  const { labels, series, fmt = String, axisFmt = fmt, height = 170, tipTitle = (i) => labels[i] } = opts;
  const n = labels.length;
  const padL = 40, padB = 20, padT = 8;
  const ih = height - padB - padT, iw = W - padL - 4;
  const T = ticks(Math.max(...series.flatMap((s) => s.values), 0));
  const max = T.max;
  const slot = iw / n;
  const groupW = Math.min(34, slot * 0.72);
  const bw = (groupW - 2 * (series.length - 1)) / series.length;
  const labelEvery = opts.labelEvery || (n > 16 ? Math.ceil(n / 8) : 1);
  let g = '';
  for (let k = 0; k <= T.n; k++) {
    const v = T.step * k, y = padT + ih - (v / max) * ih;
    g += `<line x1="${padL}" x2="${W - 2}" y1="${y}" y2="${y}" class="grid${k === 0 ? ' base' : ''}"/>`;
    g += `<text x="${padL - 6}" y="${y + 3}" class="ax" text-anchor="end">${esc(axisFmt(v))}</text>`;
  }
  for (let i = 0; i < n; i++) {
    const cx = padL + slot * i + slot / 2;
    let x = cx - groupW / 2;
    for (const se of series) {
      const v = se.values[i] || 0;
      const h = (v / max) * ih;
      if (h > 0) g += `<path d="${topRoundedRect(x, padT + ih - h, bw, h, 3)}" fill="${se.color}" class="mk"/>`;
      x += bw + 2;
    }
    if (i % labelEvery === 0 || i === n - 1) g += `<text x="${cx}" y="${height - 5}" class="ax" text-anchor="middle">${esc(labels[i])}</text>`;
    const tip = JSON.stringify({ t: tipTitle(i), l: series.map((se) => `${se.color}|${se.name}|${fmt(se.values[i] || 0)}`) });
    g += `<rect x="${padL + slot * i}" y="${padT}" width="${slot}" height="${ih}" class="hit" data-tip='${esc(tip)}'/>`;
  }
  return `<svg class="chart" viewBox="0 0 ${W} ${height}" preserveAspectRatio="none" style="aspect-ratio:${W}/${height}">${g}</svg>`;
}

/**
 * Courbe (une ou plusieurs séries, un seul axe).
 */
export function lineChart(opts) {
  const { labels, series, fmt = String, axisFmt = fmt, height = 160, tipTitle = (i) => labels[i] } = opts;
  const n = labels.length;
  const padL = 44, padB = 20, padT = 10;
  const ih = height - padB - padT, iw = W - padL - 8;
  const all = series.flatMap((s) => s.values.filter((v) => v != null));
  const lo = Math.min(0, ...all), hi = Math.max(...all, 1);
  const T = ticks(hi - lo);
  const min = lo < 0 ? -Math.ceil(-lo / T.step) * T.step : 0;
  const max = min + Math.ceil((hi - min) / T.step - 1e-9) * T.step;
  const nT = Math.round((max - min) / T.step);
  const X = (i) => padL + (n === 1 ? iw / 2 : (iw * i) / (n - 1));
  const Y = (v) => padT + ih - ((v - min) / (max - min)) * ih;
  const labelEvery = opts.labelEvery || (n > 12 ? Math.ceil(n / 6) : 1);
  let g = '';
  for (let k = 0; k <= nT; k++) {
    const v = min + T.step * k, y = Y(v);
    g += `<line x1="${padL}" x2="${W - 2}" y1="${y}" y2="${y}" class="grid${Math.abs(v) < 1e-9 ? ' base' : ''}"/>`;
    g += `<text x="${padL - 6}" y="${y + 3}" class="ax" text-anchor="end">${esc(axisFmt(v))}</text>`;
  }
  for (const se of series) {
    let d = '', area = '';
    se.values.forEach((v, i) => {
      if (v == null) return;
      d += `${d ? 'L' : 'M'}${X(i).toFixed(1)},${Y(v).toFixed(1)}`;
    });
    if (se.area && d) {
      const first = se.values.findIndex((v) => v != null);
      const last = se.values.length - 1 - [...se.values].reverse().findIndex((v) => v != null);
      area = `<path d="${d}L${X(last)},${Y(Math.max(min, 0))}L${X(first)},${Y(Math.max(min, 0))}Z" fill="${se.color}" opacity=".12"/>`;
    }
    g += area + `<path d="${d}" fill="none" stroke="${se.color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`;
    const li = se.values.length - 1 - [...se.values].reverse().findIndex((v) => v != null);
    if (li >= 0 && li < se.values.length) g += `<circle cx="${X(li)}" cy="${Y(se.values[li])}" r="4" fill="${se.color}" stroke="var(--card)" stroke-width="2"/>`;
  }
  for (let i = 0; i < n; i++) {
    if (i % labelEvery === 0 || i === n - 1) g += `<text x="${X(i)}" y="${height - 5}" class="ax" text-anchor="middle">${esc(labels[i])}</text>`;
    const w = n === 1 ? iw : iw / (n - 1);
    const tip = JSON.stringify({ t: tipTitle(i), l: series.filter((se) => se.values[i] != null).map((se) => `${se.color}|${se.name}|${fmt(se.values[i])}`) });
    g += `<rect x="${X(i) - w / 2}" y="${padT}" width="${w}" height="${ih}" class="hit" data-x="${X(i)}" data-tip='${esc(tip)}'/>`;
  }
  return `<svg class="chart" viewBox="0 0 ${W} ${height}" preserveAspectRatio="none" style="aspect-ratio:${W}/${height}">${g}</svg>`;
}

/** Barre segmentée 100 % (répartition) */
export function segBar(items, fmt = String) {
  const total = items.reduce((s, x) => s + x.value, 0) || 1;
  return `<div class="segbar">${items
    .filter((x) => x.value > 0)
    .map((x) => {
      const tip = JSON.stringify({ t: x.name, l: [`${x.color}|${Math.round((x.value / total) * 100)} %|${fmt(x.value)}`] });
      return `<span style="flex:${x.value};background:${x.color}" data-tip='${esc(tip)}'></span>`;
    })
    .join('')}</div>`;
}

/** Carte de chaleur : lignes × colonnes, rampe séquentielle bleue */
const RAMP = ['#1c2430', '#0f4a96', '#1757ac', '#2370cd', '#338ced', '#6aabf1', '#9dc8f7'];
export function heatmap({ rows, cols, values, fmt = String, colLabelEvery = 3, title = (r, c) => `${rows[r]} ${cols[c]}` }) {
  const max = Math.max(...values.flat(), 0);
  const padL = 26, padB = 16, cell = (W - padL) / cols.length, ch = 15;
  const height = rows.length * ch + padB;
  let g = '';
  values.forEach((row, r) => {
    g += `<text x="${padL - 6}" y="${r * ch + ch / 2 + 3}" class="ax" text-anchor="end">${esc(rows[r])}</text>`;
    row.forEach((v, c) => {
      const k = v <= 0 || !max ? 0 : 1 + Math.min(RAMP.length - 2, Math.floor((v / max) * (RAMP.length - 1)));
      const tip = JSON.stringify({ t: title(r, c), l: [`${RAMP[k]}|Temps|${fmt(v)}`] });
      g += `<rect x="${padL + c * cell + 1}" y="${r * ch + 1}" width="${cell - 2}" height="${ch - 2}" rx="2" fill="${RAMP[k]}" data-tip='${esc(tip)}' class="cell"/>`;
    });
  });
  cols.forEach((c, i) => {
    if (i % colLabelEvery === 0) g += `<text x="${padL + i * cell + cell / 2}" y="${height - 3}" class="ax" text-anchor="middle">${esc(c)}</text>`;
  });
  return `<svg class="chart" viewBox="0 0 ${W} ${height}" preserveAspectRatio="none" style="aspect-ratio:${W}/${height}">${g}</svg>
  <div class="ramp"><span>Moins</span>${RAMP.slice(1).map((c) => `<i style="background:${c}"></i>`).join('')}<span>Plus</span></div>`;
}

/** Info-bulle partagée (toucher ou survol) */
export function installTooltips(root) {
  const tip = document.createElement('div');
  tip.className = 'tip';
  document.body.appendChild(tip);
  let shownFor = null;
  const hide = () => {
    tip.classList.remove('on');
    if (shownFor) shownFor.classList.remove('act');
    shownFor = null;
  };
  root.addEventListener('click', (e) => {
    const el = e.target.closest('[data-tip]');
    if (!el) return hide();
    e.stopPropagation();
    if (shownFor === el) return hide();
    hide();
    let d;
    try {
      d = JSON.parse(el.dataset.tip);
    } catch {
      return;
    }
    tip.innerHTML =
      `<b>${esc(d.t)}</b>` +
      (d.l || [])
        .map((s) => {
          const [c, n, v] = s.split('|');
          return `<div><i style="background:${c}"></i><span>${esc(n)}</span><em>${esc(v)}</em></div>`;
        })
        .join('') +
      (d.total ? `<div class="tt"><span>Total</span><em>${esc(d.total)}</em></div>` : '');
    tip.classList.add('on');
    const r = el.getBoundingClientRect();
    const tw = tip.offsetWidth, th = tip.offsetHeight;
    let x = r.left + r.width / 2 - tw / 2;
    x = Math.max(8, Math.min(window.innerWidth - tw - 8, x));
    let y = r.top - th - 8;
    if (y < 8) y = r.bottom + 8;
    tip.style.transform = `translate(${x}px, ${y}px)`;
    shownFor = el;
    el.classList.add('act');
  });
  document.addEventListener('scroll', hide, true);
  return hide;
}
