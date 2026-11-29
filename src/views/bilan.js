// Bilan du temps : où est passé le temps, prévu contre réalisé, régularité.
import { S, cat, occurrences } from '../store.js';
import {
  ymd, today, addDays, addMonths, startOfWeek, startOfMonth, daysInMonth, fmtDur, fmtHours, weekLabel, monthLabel,
  DAYS_LETTER, DAYS_SHORT, esc, sum, pct, delta, weekNumber, fmtDateShort, cap, fmtDateLong,
} from '../util.js';
import { icon } from '../icons.js';
import { seg, periodNav, bindSeg, dot, deltaBadge, empty } from '../ui.js';
import { barChart, segBar, heatmap } from '../charts.js';

const st = { mode: 'week', cur: today() };

function range(mode, cur) {
  if (mode === 'week') {
    const a = startOfWeek(cur, S.settings.weekStart);
    return [a, addDays(a, 6)];
  }
  const a = startOfMonth(cur);
  return [a, addDays(a, daysInMonth(a) - 1)];
}

export function render(el) {
  const [from, to] = range(st.mode, st.cur);
  const prevCur = st.mode === 'week' ? addDays(from, -7) : addMonths(from, -1);
  const [pf, pt] = range(st.mode, prevCur);
  const t = today();
  const occ = occurrences(from, to);
  const prev = occurrences(pf, pt);
  const tk = ymd(t);
  const done = occ.filter((o) => o.status === 'done');
  const missed = occ.filter((o) => o.status === 'missed');
  const pastPlanned = occ.filter((o) => o.key <= tk);
  const doneMin = sum(done, (o) => o.dur);
  const prevDone = sum(prev.filter((o) => o.status === 'done'), (o) => o.dur);
  const rate = pct(done.length, pastPlanned.length);
  const nDays = Math.max(1, Math.min(Math.round((Math.min(+to, +t) - +from) / 86400000) + 1, Math.round((+to - +from) / 86400000) + 1));
  const label = st.mode === 'week' ? weekLabel(from) : monthLabel(from);
  const sub = st.mode === 'week' ? `Semaine ${weekNumber(from)}` : '';

  // Par catégorie
  const byCat = new Map(), byCatPrev = new Map(), byCatPlan = new Map();
  for (const o of done) byCat.set(o.cat, (byCat.get(o.cat) || 0) + o.dur);
  for (const o of prev) if (o.status === 'done') byCatPrev.set(o.cat, (byCatPrev.get(o.cat) || 0) + o.dur);
  for (const o of occ) byCatPlan.set(o.cat, (byCatPlan.get(o.cat) || 0) + o.dur);
  const cats = [...new Set([...byCat.keys(), ...byCatPlan.keys()])]
    .map((id) => ({ id, c: cat(id), done: byCat.get(id) || 0, plan: byCatPlan.get(id) || 0, prev: byCatPrev.get(id) || 0 }))
    .sort((a, b) => b.done - a.done || b.plan - a.plan);
  const topCat = cats[0] && cats[0].done ? cats[0] : null;

  // Par jour, empilé par catégorie (ordre fixe des catégories)
  const days = [];
  for (let d = from; d <= to; d = addDays(d, 1)) days.push(d);
  const order = S.categories.map((c) => c.id).filter((id) => byCat.has(id));
  for (const id of byCat.keys()) if (!order.includes(id)) order.push(id);
  const series = order.map((id) => ({
    name: cat(id).name,
    color: cat(id).color,
    values: days.map((d) => sum(done.filter((o) => o.key === ymd(d) && o.cat === id), (o) => o.dur)),
  }));
  const labels = days.map((d) => (st.mode === 'week' ? DAYS_LETTER[d.getDay()] : String(d.getDate())));
  const hiIdx = days.findIndex((d) => ymd(d) === tk);

  // Ce que j'ai fait (par intitulé)
  const byTitle = new Map();
  for (const o of done) {
    const k = (o.ev.title || cat(o.cat).name).trim();
    const cur = byTitle.get(k) || { min: 0, n: 0, cat: o.cat };
    cur.min += o.dur;
    cur.n++;
    byTitle.set(k, cur);
  }
  const titles = [...byTitle.entries()].sort((a, b) => b[1].min - a[1].min).slice(0, 8);

  // Carte de chaleur jour de semaine × heure
  const hs = S.settings.dayStart, he = S.settings.dayEnd;
  const cols = [];
  for (let h = hs; h < he; h++) cols.push(String(h));
  const wdOrder = [0, 1, 2, 3, 4, 5, 6].map((i) => (S.settings.weekStart + i) % 7);
  const heat = wdOrder.map(() => cols.map(() => 0));
  for (const o of done) {
    const r = wdOrder.indexOf(o.date.getDay());
    for (let m = o.start; m < o.end; m += 15) {
      const c = Math.floor(m / 60) - hs;
      if (c >= 0 && c < cols.length) heat[r][c] += 15;
    }
  }

  el.innerHTML = `
  <header class="top"><div><h1>Bilan du temps</h1><span class="sub">Ce que tu as réellement fait</span></div></header>
  ${seg('mode', [['week', 'Semaine'], ['month', 'Mois']], st.mode)}
  ${periodNav(label, sub, +to < +t)}
  ${!occ.length ? empty('chart', 'Rien sur cette période', 'Planifie des activités ou suis-les en direct depuis le Planning, puis marque-les « Fait » : elles apparaîtront ici.') : `
  <div class="kpis">
    <div class="kpi"><small>Temps réalisé</small><b>${fmtDur(doneMin)}</b>${deltaBadge(delta(doneMin, prevDone))}</div>
    <div class="kpi"><small>Réalisation</small><b>${rate} %</b><span>${done.length} faites · ${missed.length} manquées</span></div>
    <div class="kpi"><small>Moyenne par jour</small><b>${fmtDur(doneMin / nDays)}</b><span>sur ${nDays} jour${nDays > 1 ? 's' : ''}</span></div>
    <div class="kpi"><small>Dominante</small><b class="ell">${topCat ? esc(topCat.c.name) : '—'}</b><span>${topCat ? pct(topCat.done, doneMin) + ' % du temps' : ''}</span></div>
  </div>

  <section class="card">
    <h3>Temps réalisé par jour</h3>
    ${doneMin ? barChart({ labels, series, fmt: (v) => fmtDur(v), axisFmt: (v) => fmtHours(v), tickUnit: 60, highlight: st.mode === 'week' ? hiIdx : -1, tipTitle: (i) => cap(fmtDateLong(days[i])) }) : `<p class="muted">Aucune activité marquée « Fait » pour l'instant.</p>`}
    ${series.length > 1 ? `<div class="legend">${series.map((s) => `<span>${dot(s.color)}${esc(s.name)}</span>`).join('')}</div>` : ''}
  </section>

  <section class="card">
    <h3>Où est passé ton temps</h3>
    ${doneMin ? segBar(cats.filter((c) => c.done).map((c) => ({ name: c.c.name, color: c.c.color, value: c.done })), (v) => fmtDur(v)) : ''}
    <div class="rows">${cats
      .map(
        (c) => `<div class="crow">
        ${dot(c.c.color)}
        <div class="cn"><b>${esc(c.c.name)}</b><span>${fmtDur(c.done)} réalisé${c.plan ? ' sur ' + fmtDur(c.plan) + ' prévu' : ''}</span>
          <div class="pbar"><i style="width:${Math.min(100, pct(c.done, c.plan || c.done))}%;background:${c.c.color}"></i></div></div>
        <div class="cv"><b>${doneMin ? pct(c.done, doneMin) : 0} %</b>${deltaBadge(delta(c.done, c.prev))}</div>
      </div>`
      )
      .join('')}</div>
  </section>

  ${titles.length ? `<section class="card">
    <h3>Ce que tu as fait</h3>
    <div class="rows">${titles.map(([k, v]) => `<div class="kv">${dot(cat(v.cat).color)}<span class="ell">${esc(k)}</span><small>${v.n}×</small><b>${fmtDur(v.min)}</b></div>`).join('')}</div>
  </section>` : ''}

  ${doneMin ? `<section class="card">
    <h3>Tes heures actives</h3>
    <p class="muted sm">Moments de la semaine où tu réalises tes activités.</p>
    ${heatmap({ rows: wdOrder.map((d) => DAYS_SHORT[d].replace('.', '')), cols, values: heat, fmt: (v) => fmtDur(v), title: (r, c) => `${cap(DAYS_SHORT[wdOrder[r]])} ${cols[c]} h` })}
  </section>` : ''}
  `}`;

  bindSeg(el, 'mode', (v) => {
    st.mode = v;
    render(el);
  });
  el.querySelector('[data-act="prev"]').onclick = () => {
    st.cur = st.mode === 'week' ? addDays(from, -7) : addMonths(from, -1);
    render(el);
  };
  el.querySelector('[data-act="next"]').onclick = () => {
    st.cur = st.mode === 'week' ? addDays(from, 7) : addMonths(from, 1);
    render(el);
  };
}
