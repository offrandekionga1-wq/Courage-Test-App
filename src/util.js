// Dates, formats et petits outils partagés

export const DAYS_SHORT = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];
export const DAYS_LETTER = ['D', 'L', 'M', 'M', 'J', 'V', 'S'];
export const DAYS_LONG = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
export const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
export const MONTHS_SHORT = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];

const pad = (n) => String(n).padStart(2, '0');

export function ymd(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
export function parseYmd(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}
export function today() {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}
export function addDays(d, n) {
  const r = new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  return r;
}
export function addMonths(d, n) {
  return new Date(d.getFullYear(), d.getMonth() + n, 1);
}
export function startOfWeek(d, weekStart = 1) {
  const diff = (d.getDay() - weekStart + 7) % 7;
  return addDays(d, -diff);
}
export function startOfMonth(d) {
  return new Date(d.getFullYear(), d.getMonth(), 1);
}
export function daysInMonth(d) {
  return new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
}
export function sameDay(a, b) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}
export function dayRange(from, count) {
  const out = [];
  for (let i = 0; i < count; i++) out.push(addDays(from, i));
  return out;
}
export function toMin(hhmm) {
  if (!hhmm) return 0;
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + (m || 0);
}
export function fromMin(min) {
  min = Math.max(0, Math.min(24 * 60 - 1, Math.round(min)));
  return `${pad(Math.floor(min / 60))}:${pad(min % 60)}`;
}
export function nowMin() {
  const d = new Date();
  return d.getHours() * 60 + d.getMinutes();
}

/** 3 h 25 · 45 min · 0 min */
export function fmtDur(min, opts = {}) {
  min = Math.round(min);
  if (min <= 0) return opts.zero ?? '0 min';
  const h = Math.floor(min / 60), m = min % 60;
  if (!h) return `${m} min`;
  if (!m) return `${h} h`;
  return `${h} h ${pad(m)}`;
}
export function fmtMs(ms, opts) {
  return fmtDur(ms / 60000, opts);
}
/** Heures décimales pour les axes : 2,5 h */
export function fmtHours(min) {
  const h = min / 60;
  return (h >= 10 ? Math.round(h) : Math.round(h * 10) / 10).toLocaleString('fr-FR') + ' h';
}

export function fmtDateLong(d) {
  return `${DAYS_LONG[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`;
}
export function fmtDateShort(d) {
  return `${d.getDate()} ${MONTHS_SHORT[d.getMonth()]}`;
}
export function cap(s) {
  return s ? s[0].toUpperCase() + s.slice(1) : s;
}

export function weekLabel(from) {
  const to = addDays(from, 6);
  if (from.getMonth() === to.getMonth()) return `${from.getDate()} – ${to.getDate()} ${MONTHS[to.getMonth()]}`;
  return `${fmtDateShort(from)} – ${fmtDateShort(to)}`;
}
export function monthLabel(d) {
  return `${cap(MONTHS[d.getMonth()])} ${d.getFullYear()}`;
}

/** ISO week number */
export function weekNumber(d) {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  return Math.ceil(((t - y0) / 86400000 + 1) / 7);
}

export function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function pct(a, b) {
  if (!b) return 0;
  return Math.round((a / b) * 100);
}

export function sum(arr, f = (x) => x) {
  let s = 0;
  for (const x of arr) s += f(x) || 0;
  return s;
}

export function groupSum(arr, key, val) {
  const m = new Map();
  for (const x of arr) {
    const k = key(x);
    m.set(k, (m.get(k) || 0) + (val(x) || 0));
  }
  return m;
}

/** Variation en % entre deux périodes, null si non comparable */
export function delta(cur, prev) {
  if (!prev) return null;
  return Math.round(((cur - prev) / prev) * 100);
}
