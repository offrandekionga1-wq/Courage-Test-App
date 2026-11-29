import '@fontsource-variable/inter';
import './styles.css';
import { S, save, onChange, newEvent, newTx } from './store.js';
import { icon } from './icons.js';
import { installTooltips } from './charts.js';
import { closeTopSheet, sheetOpen } from './ui.js';
import { onBack, exitApp, onResume, isDemo, scheduleReminders, refreshUsage, isNative } from './native.js';
import { ymd, today, addDays, fromMin } from './util.js';
import * as planning from './views/planning.js';
import * as bilan from './views/bilan.js';
import * as ecran from './views/ecran.js';
import * as finances from './views/finances.js';
import * as reglages from './views/reglages.js';

const TABS = [
  ['planning', 'Planning', 'calendar', planning],
  ['bilan', 'Bilan', 'chart', bilan],
  ['ecran', 'Écran', 'phone', ecran],
  ['finances', 'Finances', 'wallet', finances],
  ['reglages', 'Réglages', 'settings', reglages],
];

let current = localStorage.getItem('cadence.tab') || 'planning';
const history = [];

document.body.innerHTML = `
  <main class="view"></main>
  <nav class="tabs">${TABS.map(([id, l, ic]) => `<button data-tab="${id}">${icon(ic, 22)}<span>${l}</span></button>`).join('')}</nav>`;
const view = document.querySelector('.view');
const hideTip = installTooltips(document.body);

function show(id, push = true) {
  if (push && id !== current) history.push(current);
  current = id;
  localStorage.setItem('cadence.tab', id);
  document.querySelectorAll('.tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === id));
  hideTip();
  view.scrollTop = 0;
  draw();
}
function draw() {
  const t = TABS.find((x) => x[0] === current) || TABS[0];
  const st = view.scrollTop;
  view.dataset.screen = t[0];
  const r = t[3].render(view);
  if (r && r.then) r.then(() => (view.scrollTop = st));
  else view.scrollTop = st;
}

document.querySelector('.tabs').addEventListener('click', (e) => {
  const b = e.target.closest('[data-tab]');
  if (b) show(b.dataset.tab);
});

onChange(() => draw());

onBack(() => {
  if (closeTopSheet()) return;
  if (history.length) return show(history.pop(), false);
  exitApp();
});
onResume(() => {
  if (current === 'ecran') ecran.onResume(view);
  else refreshUsage().catch(() => {});
  if (current === 'planning') draw();
  scheduleReminders();
});

if (isDemo && !S.events.length) seedDemo();
show(current, false);
scheduleReminders();
if (isNative) setTimeout(() => refreshUsage().catch(() => {}), 1500);

/* Données d'exemple pour l'aperçu dans un navigateur (?demo) */
function seedDemo() {
  const t = today();
  const plan = [
    ['Réveil, sport', 'sport', 6 * 60 + 30, 7 * 60 + 15],
    ['Backend PAYÉ PAYÉ', 'dev', 8 * 60, 11 * 60 + 30],
    ['Déjeuner', 'repos', 12 * 60, 13 * 60],
    ['Planche webtoon', 'art', 14 * 60, 16 * 60 + 30],
    ['Courses', 'taches', 17 * 60, 18 * 60],
    ['Écriture chapitre', 'ecriture', 20 * 60, 21 * 60 + 30],
  ];
  for (let i = -24; i <= 6; i++) {
    const d = addDays(t, i);
    plan.forEach(([title, cat, s, e], j) => {
      if ((i + j) % 4 === 3 && j !== 1) return;
      const past = i < 0 || (i === 0 && e < 15 * 60);
      newEvent({ title, cat, date: ymd(d), start: fromMin(s), end: fromMin(e), status: past ? ((i * 7 + j) % 6 === 0 ? 'missed' : 'done') : 'planned', remind: 0 });
    });
  }
  S.events.forEach((e) => (e.created = 0));
  S.accounts[0].initial = 350000;
  S.accounts[1].initial = 45000;
  S.accounts[2].initial = 82000;
  S.accounts[3].initial = 500000;
  S.incomePlan = [{ id: 'p1', name: 'Salaire', amount: 450000, freq: 'month' }, { id: 'p2', name: 'Prestations graphisme', amount: 25000, freq: 'week' }];
  const exp = [['alim', 'Marché', 6500], ['transport', 'Taxi', 2000], ['tel', 'Forfait internet', 10000], ['loisirs', 'Sortie', 8000], ['materiel', 'Tablette graphique (acompte)', 60000], ['factures', 'Électricité', 18000], ['alim', 'Restaurant', 7500], ['shopping', 'Chaussures', 25000]];
  for (let i = -150; i <= 0; i++) {
    const d = ymd(addDays(t, i));
    const dd = addDays(t, i);
    if (dd.getDate() === 28) newTx({ type: 'income', amount: 450000, account: 'banque', cat: 'salaire', date: d, note: 'Salaire' });
    if (dd.getDay() === 5) newTx({ type: 'income', amount: 15000 + ((i * 37) % 4) * 5000, account: 'momo', cat: 'prestations', date: d, note: 'Client illustration' });
    if (dd.getDay() === 0) newTx({ type: 'transfer', amount: 20000, account: 'banque', to: 'epargne', date: d, note: 'Mise de côté' });
    const k = Math.abs(i * 13) % exp.length;
    const [cat, note, amt] = exp[k];
    if (i % 2 === 0 || cat === 'alim') newTx({ type: 'expense', amount: amt, account: k % 3 === 0 ? 'especes' : k % 3 === 1 ? 'momo' : 'banque', cat, date: d, note });
    if (i % 3 === 0) newTx({ type: 'expense', amount: 3000, account: 'especes', cat: 'alim', date: d, note: 'Pain, eau' });
  }
  save();
}
