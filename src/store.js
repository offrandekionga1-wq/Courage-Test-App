// Données locales (hors ligne) : planning, catégories, finances, réglages.
import { uid, ymd, parseYmd, addDays, toMin, today, startOfWeek } from './util.js';

const KEY = 'cadence.data.v1';

// Palette catégorielle validée (fond sombre) : ordre fixe, gris pour « Autre »
// 32 couleurs : la palette de base (8 teintes) puis des variantes claires, profondes et complémentaires
export const ACTIVITY_COLORS = [
  '#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263',
  '#6fb3ff', '#ff9a5c', '#3fd6b4', '#f2c94c', '#ff8cc0', '#7ed957', '#c4b5ff', '#ff9e9e',
  '#1d5fb8', '#b5471a', '#00796b', '#9c6b00', '#a8306a', '#2e7d32', '#6a4fc9', '#b83b3b',
  '#22b8cf', '#c77dff', '#a3a948', '#b9925a', '#7a5c45', '#8a8f98', '#5d6470', '#d5d9e0',
];

/** Donne une couleur différente à chaque catégorie d'une liste (garde la première de chaque doublon) */
export function uniqueColors(list) {
  const used = new Set();
  let changed = 0;
  for (const c of list) {
    const k = (c.color || '').toLowerCase();
    if (k && !used.has(k)) {
      used.add(k);
      continue;
    }
    const free = ACTIVITY_COLORS.find((x) => !used.has(x));
    if (!free) break;
    c.color = free;
    used.add(free);
    changed++;
  }
  return changed;
}

function defaults() {
  return {
    version: 1,
    settings: {
      name: '',
      currency: 'FCFA',
      weekStart: 1,
      dayStart: 6,
      dayEnd: 24,
      defaultRemind: 10,
    },
    categories: [
      { id: 'travail', name: 'Travail', color: '#338ced' },
      { id: 'dev', name: 'Développement', color: '#e76624' },
      { id: 'art', name: 'Dessin & animation', color: '#00a888' },
      { id: 'ecriture', name: 'Écriture', color: '#d28e05' },
      { id: 'etudes', name: 'Études', color: '#e24d8b' },
      { id: 'sport', name: 'Sport', color: '#0aac23' },
      { id: 'social', name: 'Famille & amis', color: '#9887ef' },
      { id: 'taches', name: 'Courses & tâches', color: '#eb6263' },
      { id: 'trajets', name: 'Trajets', color: '#8a8f98' },
      { id: 'repos', name: 'Repos', color: '#5d6470' },
    ],
    events: [],
    timer: null,
    accounts: [
      { id: 'banque', name: 'Banque', type: 'bank', initial: 0 },
      { id: 'especes', name: 'Espèces', type: 'cash', initial: 0 },
      { id: 'momo', name: 'Mobile Money', type: 'mobile', initial: 0 },
      { id: 'epargne', name: 'Épargne', type: 'savings', initial: 0 },
    ],
    expenseCats: [
      { id: 'alim', name: 'Alimentation', color: '#338ced' },
      { id: 'transport', name: 'Transport', color: '#e76624' },
      { id: 'logement', name: 'Logement', color: '#00a888' },
      { id: 'factures', name: 'Factures', color: '#d28e05' },
      { id: 'tel', name: 'Téléphone & internet', color: '#e24d8b' },
      { id: 'sante', name: 'Santé', color: '#0aac23' },
      { id: 'materiel', name: 'Matériel & logiciels', color: '#9887ef' },
      { id: 'loisirs', name: 'Loisirs', color: '#eb6263' },
      { id: 'shopping', name: 'Vêtements & achats', color: '#6f7685' },
      { id: 'famille', name: 'Famille & dons', color: '#5d6470' },
      { id: 'autre', name: 'Autre', color: '#8a8f98' },
    ],
    incomeCats: [
      { id: 'salaire', name: 'Salaire', color: '#0aac23' },
      { id: 'ventes', name: 'Ventes', color: '#338ced' },
      { id: 'prestations', name: 'Prestations', color: '#00a888' },
      { id: 'cadeau', name: 'Cadeau', color: '#e24d8b' },
      { id: 'autre-r', name: 'Autre', color: '#8a8f98' },
    ],
    incomePlan: [],
    transactions: [],
    meta: { created: Date.now(), lastBackup: 0 },
  };
}

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const d = JSON.parse(raw);
      const def = defaults();
      for (const k of Object.keys(def)) if (d[k] === undefined) d[k] = def[k];
      d.settings = { ...def.settings, ...d.settings };
      return d;
    }
  } catch (e) {
    console.error('Lecture des données impossible', e);
  }
  return defaults();
}

export const S = load();

const listeners = new Set();
export function onChange(fn) {
  listeners.add(fn);
}
export function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(S));
  } catch (e) {
    console.error(e);
  }
  for (const fn of listeners) fn();
}

export function replaceAll(data) {
  const def = defaults();
  for (const k of Object.keys(S)) delete S[k];
  Object.assign(S, def, data);
  S.settings = { ...def.settings, ...(data.settings || {}) };
  save();
}
export function resetAll() {
  replaceAll(defaults());
}

/* ---------- Catégories ---------- */

export function cat(id) {
  return S.categories.find((c) => c.id === id) || { id, name: 'Sans catégorie', color: '#5A6170' };
}
export function txCat(id) {
  return S.expenseCats.find((c) => c.id === id) || S.incomeCats.find((c) => c.id === id) || { id, name: 'Autre', color: '#8A93A3' };
}
export function account(id) {
  return S.accounts.find((a) => a.id === id) || { id, name: 'Compte supprimé', type: 'other', initial: 0 };
}

/* ---------- Planning ---------- */

export const REPEATS = [
  ['none', 'Une fois'],
  ['daily', 'Tous les jours'],
  ['weekdays', 'Du lundi au vendredi'],
  ['weekly', 'Chaque semaine (même jour)'],
  ['days', 'Certains jours de la semaine'],
];

function occursOn(ev, date) {
  const key = ymd(date);
  if (key < ev.date) return false;
  if (ev.until && key > ev.until) return false;
  if (ev.skip && ev.skip.includes(key)) return false;
  const every = Math.max(1, Number(ev.every) || 1);
  const start = parseYmd(ev.date);
  switch (ev.repeat) {
    case 'daily':
      return Math.round((date - start) / 86400000) % every === 0;
    case 'weekdays': {
      const d = date.getDay();
      return d >= 1 && d <= 5;
    }
    case 'weekly':
    case 'days': {
      const days = ev.repeat === 'weekly' || !ev.days || !ev.days.length ? [start.getDay()] : ev.days;
      if (!days.includes(date.getDay())) return false;
      if (every === 1) return true;
      const ws = S.settings.weekStart;
      const weeks = Math.round((startOfWeek(date, ws) - startOfWeek(start, ws)) / (7 * 86400000));
      return weeks % every === 0;
    }
    default:
      return key === ev.date;
  }
}

/** Description lisible de la répétition */
export function repeatLabel(ev) {
  const every = Math.max(1, Number(ev.every) || 1);
  const names = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];
  switch (ev.repeat) {
    case 'daily':
      return every === 1 ? 'Tous les jours' : `Tous les ${every} jours`;
    case 'weekdays':
      return 'Du lundi au vendredi';
    case 'weekly':
    case 'days': {
      const ws = S.settings.weekStart;
      const days = (ev.repeat === 'weekly' || !ev.days?.length ? [parseYmd(ev.date).getDay()] : ev.days).slice().sort((a, b) => ((a - ws + 7) % 7) - ((b - ws + 7) % 7));
      const w = every === 1 ? 'Chaque semaine' : `Toutes les ${every} semaines`;
      return `${w} : ${days.map((d) => names[d]).join(', ')}`;
    }
    default:
      return 'Une fois';
  }
}

export function statusOf(ev, key) {
  if (!ev.repeat || ev.repeat === 'none') return ev.status || 'planned';
  return (ev.occ && ev.occ[key]) || 'planned';
}

/** Occurrences entre deux dates (incluses), triées */
export function occurrences(from, to) {
  const out = [];
  const days = [];
  for (let d = from; d <= to; d = addDays(d, 1)) days.push(d);
  for (const ev of S.events) {
    for (const d of days) {
      if (!occursOn(ev, d)) continue;
      const key = ymd(d);
      const s = toMin(ev.start);
      let e = toMin(ev.end);
      if (e <= s) e = 24 * 60;
      out.push({ ev, key, date: d, start: s, end: e, dur: e - s, status: statusOf(ev, key), cat: ev.cat });
    }
  }
  out.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : a.start - b.start));
  return out;
}

export function setStatus(ev, key, status) {
  if (!ev.repeat || ev.repeat === 'none') ev.status = status;
  else {
    ev.occ = ev.occ || {};
    if (status === 'planned') delete ev.occ[key];
    else ev.occ[key] = status;
  }
}

/** Activités passées des 14 derniers jours encore « prévues » (à confirmer) */
export function pendingReview() {
  const t = today();
  const from = addDays(t, -14);
  const nm = new Date().getHours() * 60 + new Date().getMinutes();
  const tk = ymd(t);
  return occurrences(from, t).filter((o) => o.status === 'planned' && (o.key < tk || o.end <= nm) && (o.ev.repeat === 'none' || o.key >= ymd(new Date(o.ev.created || 0))));
}

export function newEvent(p) {
  const ev = {
    id: uid(),
    title: p.title || '',
    cat: p.cat || S.categories[0]?.id,
    date: p.date,
    start: p.start,
    end: p.end,
    repeat: p.repeat || 'none',
    days: p.days,
    every: p.every,
    until: p.until,
    remind: p.remind ?? 0,
    notes: p.notes || '',
    status: p.status || 'planned',
    created: Date.now(),
  };
  S.events.push(ev);
  return ev;
}

/* ---------- Finances ---------- */

export const ACCOUNT_TYPES = [
  ['bank', 'Banque'],
  ['cash', 'Espèces'],
  ['mobile', 'Mobile Money'],
  ['savings', 'Épargne'],
  ['other', 'Autre'],
];

/** Effet d'une transaction sur un compte */
function effect(tx, accId) {
  switch (tx.type) {
    case 'income':
      return tx.account === accId ? tx.amount : 0;
    case 'expense':
      return tx.account === accId ? -tx.amount : 0;
    case 'transfer':
      return (tx.to === accId ? tx.amount : 0) - (tx.account === accId ? tx.amount : 0);
    case 'adjust':
      return tx.account === accId ? tx.amount : 0;
    default:
      return 0;
  }
}

export function balance(accId, untilKey) {
  const a = account(accId);
  let b = Number(a.initial) || 0;
  for (const tx of S.transactions) {
    if (untilKey && tx.date > untilKey) continue;
    b += effect(tx, accId);
  }
  return b;
}
export function totalBalance(untilKey) {
  return S.accounts.reduce((s, a) => s + balance(a.id, untilKey), 0);
}
export function savingsBalance(untilKey) {
  return S.accounts.filter((a) => a.type === 'savings').reduce((s, a) => s + balance(a.id, untilKey), 0);
}

export function txIn(fromKey, toKey) {
  return S.transactions.filter((t) => t.date >= fromKey && t.date <= toKey);
}

/** Bilan d'une période */
export function finStats(fromKey, toKey) {
  const txs = txIn(fromKey, toKey);
  const savingIds = new Set(S.accounts.filter((a) => a.type === 'savings').map((a) => a.id));
  let income = 0, expense = 0, saved = 0;
  const byExp = new Map(), byInc = new Map();
  for (const t of txs) {
    if (t.type === 'income') {
      income += t.amount;
      byInc.set(t.cat, (byInc.get(t.cat) || 0) + t.amount);
      if (savingIds.has(t.account)) saved += t.amount;
    } else if (t.type === 'expense') {
      expense += t.amount;
      byExp.set(t.cat, (byExp.get(t.cat) || 0) + t.amount);
      if (savingIds.has(t.account)) saved -= t.amount;
    } else if (t.type === 'transfer') {
      if (savingIds.has(t.to) && !savingIds.has(t.account)) saved += t.amount;
      if (savingIds.has(t.account) && !savingIds.has(t.to)) saved -= t.amount;
    }
  }
  return { txs, income, expense, net: income - expense, saved, byExp, byInc };
}

export function plannedMonthlyIncome() {
  return S.incomePlan.reduce((s, p) => s + (p.freq === 'week' ? (p.amount * 52) / 12 : p.amount), 0);
}

export function newTx(p) {
  const tx = { id: uid(), type: p.type, amount: Math.abs(Number(p.amount) || 0), account: p.account, to: p.to, cat: p.cat, date: p.date || ymd(new Date()), note: p.note || '', created: Date.now() };
  if (p.type === 'adjust') tx.amount = Number(p.amount) || 0;
  S.transactions.push(tx);
  return tx;
}
