// Temps d'écran : applications les plus utilisées par jour, semaine, mois.
import { S } from '../store.js';
import {
  ymd, parseYmd, today, addDays, addMonths, startOfWeek, startOfMonth, daysInMonth, sameDay, fmtMs, fmtHours, weekLabel,
  monthLabel, fmtDateLong, DAYS_LETTER, esc, cap, pct, delta, weekNumber, fmtDateShort,
} from '../util.js';
import { icon } from '../icons.js';
import { seg, periodNav, bindSeg, dot, deltaBadge, empty, openSheet, toast } from '../ui.js';
import { barChart, segBar } from '../charts.js';
import { U, isNative, isDemo, usageGranted, openUsageSettings, refreshUsage, appIcon, appLabel } from '../native.js';

const st = { mode: 'day', cur: today(), granted: null, loading: false };

const CAT_ORDER = ['Social', 'Vidéo', 'Jeux', 'Productivité', 'Audio', 'Photo', 'Actualités', 'Cartes', 'Accessibilité', 'Autre'];
const CAT_COLORS = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263', '#6f7685', '#8a8f98'];
const catColor = (c) => CAT_COLORS[Math.max(0, CAT_ORDER.indexOf(c))] || '#8a8f98';

function rangeOf(mode, cur) {
  if (mode === 'day') return [cur, cur];
  if (mode === 'week') {
    const a = startOfWeek(cur, S.settings.weekStart);
    return [a, addDays(a, 6)];
  }
  const a = startOfMonth(cur);
  return [a, addDays(a, daysInMonth(a) - 1)];
}

function aggregate(from, to) {
  const apps = new Map();
  let total = 0, unlocks = 0, nDays = 0, approx = false;
  const perDay = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const day = U.days[ymd(d)];
    perDay.push({ d, day });
    if (!day) continue;
    nDays++;
    total += day.total;
    unlocks += day.unlocks || 0;
    approx = approx || day.approx;
    for (const [p, [ms, l]] of Object.entries(day.apps)) {
      const a = apps.get(p) || { pkg: p, ms: 0, launches: 0 };
      a.ms += ms;
      a.launches += l || 0;
      apps.set(p, a);
    }
  }
  return { apps: [...apps.values()].sort((a, b) => b.ms - a.ms), total, unlocks, nDays, perDay, approx };
}

function appIconHtml(pkg, size = 36) {
  const src = appIcon(pkg);
  if (src) return `<img class="appic" src="${src}" width="${size}" height="${size}" alt="">`;
  const l = appLabel(pkg);
  return `<span class="appic ph" style="width:${size}px;height:${size}px">${esc(l.slice(0, 1).toUpperCase())}</span>`;
}

export async function render(el) {
  if (st.granted === null) st.granted = await usageGranted();
  if (!isNative && !isDemo) {
    el.innerHTML = `<header class="top"><div><h1>Temps d'écran</h1></div></header>
    ${empty('phone', 'Disponible sur le téléphone', "Le temps passé dans chaque application est lu par l'application Android, sans connexion internet.")}`;
    return;
  }
  if (!st.granted) {
    el.innerHTML = `<header class="top"><div><h1>Temps d'écran</h1></div></header>
    <section class="card perm">
      ${icon('shield', 28)}
      <h3>Autoriser l'accès aux données d'utilisation</h3>
      <p class="muted">Android demande une autorisation pour connaître le temps passé dans chaque application. Les données restent sur ton téléphone : Cadence ne se connecte à aucun serveur.</p>
      <ol class="steps"><li>Touche <b>Ouvrir les réglages</b></li><li>Choisis <b>Cadence</b> dans la liste</li><li>Active <b>Autoriser l'accès aux données d'utilisation</b>, puis reviens ici</li></ol>
      <button class="btn primary block" data-act="perm">Ouvrir les réglages</button>
      <button class="btn ghost block" data-act="recheck">J'ai autorisé l'accès</button>
    </section>`;
    el.querySelector('[data-act="perm"]').onclick = () => openUsageSettings();
    el.querySelector('[data-act="recheck"]').onclick = async () => {
      st.granted = await usageGranted();
      if (!st.granted) toast("L'accès n'est pas encore autorisé");
      else load(el, true);
      render(el);
    };
    return;
  }
  if (!Object.keys(U.days).length && !st.loading) {
    load(el, true);
  }
  draw(el);
}

async function load(el, force) {
  st.loading = true;
  draw(el);
  try {
    await refreshUsage(force);
  } catch (e) {
    toast('Lecture impossible : ' + (e.message || e));
  }
  st.loading = false;
  if (document.body.contains(el)) draw(el);
}

/** Appelé au retour dans l'application */
export async function onResume(el) {
  const was = st.granted;
  st.granted = await usageGranted();
  if (st.granted && (!was || Date.now() - (U.last || 0) > 60000)) await load(el, true);
  else if (was !== st.granted) render(el);
}

function draw(el) {
  const t = today();
  const [from, to] = rangeOf(st.mode, st.cur);
  const prevCur = st.mode === 'day' ? addDays(from, -1) : st.mode === 'week' ? addDays(from, -7) : addMonths(from, -1);
  const [pf, pt] = rangeOf(st.mode, prevCur);
  const A = aggregate(from, to);
  const P = aggregate(pf, pt);
  const label = st.mode === 'day' ? cap(fmtDateLong(from)) : st.mode === 'week' ? weekLabel(from) : monthLabel(from);
  const sub = st.mode === 'day' ? (sameDay(from, t) ? "Aujourd'hui" : sameDay(from, addDays(t, -1)) ? 'Hier' : '') : st.mode === 'week' ? `Semaine ${weekNumber(from)}` : '';
  const avg = A.nDays ? A.total / A.nDays : 0;
  const pAvg = P.nDays ? P.total / P.nDays : 0;
  const last = U.last ? new Date(U.last).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : null;

  // Moyenne des 7 jours précédents pour la vue jour
  let avg7 = 0, n7 = 0;
  const isToday = st.mode === 'day' && sameDay(from, t);
  const now = new Date(), hNow = now.getHours(), fNow = now.getMinutes() / 60;
  for (let i = 1; i <= 7; i++) {
    const d = U.days[ymd(addDays(from, -i))];
    if (!d) continue;
    // Aujourd'hui : comparaison à la même heure les jours précédents
    if (isToday && d.hours) avg7 += d.hours.slice(0, hNow).reduce((s, v) => s + v, 0) + (d.hours[hNow] || 0) * fNow;
    else avg7 += d.total;
    n7++;
  }
  avg7 = n7 ? avg7 / n7 : 0;

  // Graphique
  let chart = '';
  if (st.mode === 'day') {
    const day = U.days[ymd(from)];
    const hours = day?.hours || new Array(24).fill(0);
    chart = barChart({
      labels: hours.map((_, i) => (i % 6 === 0 ? `${i} h` : '')),
      series: [{ name: "Temps d'écran", color: '#338ced', values: hours.map((h) => h / 60000) }],
      fmt: (v) => fmtMs(v * 60000),
      axisFmt: (v) => `${Math.round(v)} min`,
      labelEvery: 1,
      tipTitle: (i) => `${i} h – ${i + 1} h`,
      height: 150,
    });
  } else {
    chart = barChart({
      labels: A.perDay.map(({ d }) => (st.mode === 'week' ? DAYS_LETTER[d.getDay()] : String(d.getDate()))),
      series: [{ name: "Temps d'écran", color: '#338ced', values: A.perDay.map(({ day }) => (day ? day.total / 60000 : 0)) }],
      fmt: (v) => fmtMs(v * 60000),
      axisFmt: (v) => fmtHours(v),
      tickUnit: 60,
      highlight: st.mode === 'week' ? A.perDay.findIndex(({ d }) => sameDay(d, t)) : -1,
      tipTitle: (i) => cap(fmtDateLong(A.perDay[i].d)),
    });
  }

  // Par type d'application
  const byCat = new Map();
  for (const a of A.apps) {
    const c = U.meta[a.pkg]?.category || 'Autre';
    byCat.set(c, (byCat.get(c) || 0) + a.ms);
  }
  const cats = [...byCat.entries()].sort((a, b) => CAT_ORDER.indexOf(a[0]) - CAT_ORDER.indexOf(b[0]));
  const catsBySize = [...cats].sort((a, b) => b[1] - a[1]);
  const maxApp = A.apps[0]?.ms || 1;
  const prevApps = new Map(P.apps.map((a) => [a.pkg, a.ms]));

  el.innerHTML = `
  <header class="top">
    <div><h1>Temps d'écran</h1><span class="sub">${st.loading ? 'Lecture du journal…' : last ? `Mis à jour à ${last}` : ''}</span></div>
    <button class="ibtn ${st.loading ? 'spin' : ''}" data-act="refresh" aria-label="Actualiser">${icon('refresh', 20)}</button>
  </header>
  ${seg('mode', [['day', 'Jour'], ['week', 'Semaine'], ['month', 'Mois']], st.mode)}
  ${periodNav(label, sub, +to < +t)}
  ${!A.nDays ? empty('hourglass', 'Pas de données pour cette période', "Android ne conserve le détail que quelques jours : ouvre Cadence au moins une fois par semaine pour garder tout l'historique.") : `
  <div class="kpis">
    <div class="kpi wide"><small>${st.mode === 'day' ? "Temps d'écran" : 'Total sur la période'}</small><b class="big">${fmtMs(A.total)}</b>
      ${st.mode === 'day' ? (avg7 ? `<span>${deltaBadge(delta(A.total, avg7), true)} par rapport à ta moyenne${isToday ? ' à cette heure' : ''} (${fmtMs(avg7)})</span>` : '') : `<span>${deltaBadge(delta(avg, pAvg), true)} par jour, par rapport à la période précédente</span>`}</div>
    ${st.mode !== 'day' ? `<div class="kpi"><small>Moyenne par jour</small><b>${fmtMs(avg)}</b></div>` : `<div class="kpi"><small>Applications</small><b>${A.apps.length}</b></div>`}
    <div class="kpi"><small>Déverrouillages</small><b>${st.mode === 'day' ? A.unlocks : Math.round(A.unlocks / A.nDays)}</b><span>${st.mode === 'day' ? '' : 'par jour'}</span></div>
  </div>
  ${A.approx ? `<p class="hint">${icon('info', 14)} Certains jours anciens sont estimés à partir des statistiques résumées d'Android.</p>` : ''}

  <section class="card">
    <h3>${st.mode === 'day' ? 'Au fil de la journée' : 'Par jour'}</h3>
    ${chart}
  </section>

  <section class="card">
    <h3>Applications les plus utilisées</h3>
    <div class="apps">${A.apps
      .slice(0, st.showAll ? 200 : 10)
      .map(
        (a, i) => `<button class="app" data-pkg="${esc(a.pkg)}">
        <span class="rk">${i + 1}</span>
        ${appIconHtml(a.pkg)}
        <div class="an"><b>${esc(appLabel(a.pkg))}</b><div class="pbar"><i style="width:${(a.ms / maxApp) * 100}%"></i></div>
          <span>${esc(U.meta[a.pkg]?.category || 'Autre')} · ${a.launches} ouverture${a.launches > 1 ? 's' : ''}</span></div>
        <div class="av"><b>${fmtMs(a.ms)}</b><span>${pct(a.ms, A.total)} %</span></div>
      </button>`
      )
      .join('')}</div>
    ${A.apps.length > 10 ? `<button class="btn ghost block" data-act="all">${st.showAll ? 'Réduire' : `Voir les ${A.apps.length} applications`}</button>` : ''}
  </section>

  ${cats.length > 1 ? `<section class="card">
    <h3>Par type d'application</h3>
    ${segBar(cats.map(([c, ms]) => ({ name: c, color: catColor(c), value: ms })), fmtMs)}
    <div class="rows">${catsBySize.map(([c, ms]) => `<div class="kv">${dot(catColor(c))}<span>${esc(c)}</span><small>${pct(ms, A.total)} %</small><b>${fmtMs(ms)}</b></div>`).join('')}</div>
  </section>` : ''}
  `}`;

  bindSeg(el, 'mode', (v) => {
    st.mode = v;
    draw(el);
  });
  el.querySelector('[data-act="prev"]').onclick = () => {
    st.cur = st.mode === 'day' ? addDays(from, -1) : st.mode === 'week' ? addDays(from, -7) : addMonths(from, -1);
    draw(el);
  };
  el.querySelector('[data-act="next"]').onclick = () => {
    st.cur = st.mode === 'day' ? addDays(from, 1) : st.mode === 'week' ? addDays(from, 7) : addMonths(from, 1);
    draw(el);
  };
  el.querySelector('[data-act="refresh"]').onclick = () => !st.loading && load(el, true);
  const all = el.querySelector('[data-act="all"]');
  if (all) all.onclick = () => ((st.showAll = !st.showAll), draw(el));
  el.querySelectorAll('[data-pkg]').forEach((b) => (b.onclick = () => appSheet(b.dataset.pkg, from, to, prevApps.get(b.dataset.pkg) || 0)));
}

function appSheet(pkg, from, to, prevMs) {
  // Toujours au moins 7 jours pour la courbe de l'application
  let a = from;
  if ((to - from) / 86400000 < 6) a = addDays(to, -6);
  const days = [];
  for (let d = a; d <= to; d = addDays(d, 1)) days.push(d);
  const vals = days.map((d) => (U.days[ymd(d)]?.apps[pkg]?.[0] || 0) / 60000);
  const launches = days.map((d) => U.days[ymd(d)]?.apps[pkg]?.[1] || 0);
  const total = vals.reduce((s, v) => s + v, 0);
  const withData = days.filter((d) => U.days[ymd(d)]).length || 1;
  const meta = U.meta[pkg] || {};
  openSheet(
    appLabel(pkg),
    `<div class="apphead">${appIconHtml(pkg, 48)}<div><b>${esc(appLabel(pkg))}</b><span>${esc(meta.category || 'Autre')} · ${esc(pkg)}</span></div></div>
    <div class="kpis">
      <div class="kpi"><small>${days.length} derniers jours</small><b>${fmtMs(total * 60000)}</b></div>
      <div class="kpi"><small>Moyenne par jour</small><b>${fmtMs((total / withData) * 60000)}</b></div>
      <div class="kpi"><small>Ouvertures</small><b>${launches.reduce((s, v) => s + v, 0)}</b></div>
      <div class="kpi"><small>Session moyenne</small><b>${fmtMs((total * 60000) / Math.max(1, launches.reduce((s, v) => s + v, 0)))}</b></div>
    </div>
    <section class="card flat">${barChart({
      labels: days.map((d) => (days.length <= 7 ? DAYS_LETTER[d.getDay()] : String(d.getDate()))),
      series: [{ name: appLabel(pkg), color: '#338ced', values: vals }],
      fmt: (v) => fmtMs(v * 60000),
      axisFmt: (v) => (v >= 60 ? fmtHours(v) : `${Math.round(v)} min`),
      tickUnit: Math.max(...vals) > 90 ? 60 : 1,
      tipTitle: (i) => cap(fmtDateLong(days[i])),
    })}</section>`
  );
}
